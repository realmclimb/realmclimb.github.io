import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tracks } from '../../animation/weapon_tracks.mjs'
import { playback } from '../../animation/weapon_play.mjs'
import { MODE, strikeClip } from '../../game/strike_times.mjs'
const T = createRequire(import.meta.url)('three')
const V = (...a) => new T.Vector3(...a)
// 由遊戲角色在父骨下的靜止位置取得，單位為公尺。
const offsets = {
  m: [[.034252,.008604,.004389],[-.003643,.110425,.001565],[0,.184395,0],[0,.173045,0],
    [-.0382,.011221,.004668],[-.003643,.105345,-.001565],[0,.184395,0],[0,.173045,0]],
  f: [[.037309,-.002925,-.002796],[-.004694,.090277,.00203],[0,.188979,-.000001],[0,.170826,0],
    [-.043479,.00193,-.003258],[-.004694,.08572,-.00203],[0,.18898,0],[0,.170825,0]],
}
function rig(sex) {
  const b = { Spine2: new T.Bone() }, sword = new T.Group(), fingers = [0, 0]
  let j = 0
  for (const side of ['Left','Right']) {
    let parent = b.Spine2
    for (const part of ['Shoulder','Arm','ForeArm','Hand']) {
      const child = b[side + part] = new T.Bone()
      parent.add(child)
      child.position.fromArray(offsets[sex][j++])
      parent = child
    }
  }
  b.Spine2.add(sword)
  const name = 'gs' + sex, bin = readFileSync(new URL('../../weapons/' + name + '.bin', import.meta.url))
  const data = Float32Array.from(new Int16Array(new Uint8Array(bin).buffer), v => v / 16000)
  const play = playback(T, {...tracks[name], data, width:41}, b, [sword], fingers.map((_,i) => v => { fingers[i] = v }))
  const go = (name, time, dt) => {
    const duration = name === "MH_A1" ? .5 : 1
    play(1, name, { time: time * duration, getClip: () => ({ duration }) }, dt)
    b.Spine2.updateMatrixWorld(true)
    const pt = V(.046,.084,-.017).applyMatrix4(b.LeftHand.matrixWorld)
    const at = V(0,0,-.133).applyMatrix4(sword.matrixWorld)
    const id = sex + ' ' + name + ' ' + time
    assert.ok(fingers[1] > .99 || time < .3, id + ' 右手鬆開')
    if (fingers[0] > .99) assert.ok(at.distanceTo(pt) < .002,      // 待機、走路是單手扛肩，左手握住時才量掌心
      id + ' 左掌偏離 ' + at.distanceTo(pt))
    for (const bone of [b.LeftHand, b.RightHand]) {
      const z = V(0,0,1).applyQuaternion(bone.quaternion)
      const y = V(0,1,0).applyQuaternion(bone.quaternion)
      const x = V(-z.z,0,z.x).normalize()
      assert.ok(Math.abs(Math.asin(z.y)) <= Math.PI / 9 + 2e-4, id + ' 尺偏')
      assert.ok(Math.abs(Math.atan2(y.dot(x), y.dot(x.cross(z)))) <= Math.PI / 9 + 1e-6, id + ' 掌屈')
    }
    return sword
  }
  go.left = () => fingers[0]
  return go
}

for (const sex of Object.keys(offsets)) {
  for (const fps of [30, 60, 120]) test(sex + ' 雙手劍起停、轉向中斷和連擊握距與手腕限制 ' + fps + ' fps', () => {
    const play = rig(sex)
    const seq = ['Idle','MH_WALK','MH_RUN','Idle','MH_RUN','MH_WALK','MH_RUN','Sword_Idle','MH_A1','MH_A2','MH_A3','MH_HV','Sword_Block','Sword_BlockHit']
    for (const [idx,name] of seq.entries()) {
      const n = idx === 4 ? Math.round(.16 * fps) : fps
      for (let i = 0; i < n; i++) play(name, i / (fps - 1), 1 / fps)
      // 待機、走路左手放開，其餘兩手都握住
      if (idx !== 4) assert.equal(play.left() > .99, !/^(Idle|MH_WALK)$/.test(name), sex + ' ' + name + ' 左手 ' + play.left())
    }
  })
  test(sex + ' 八種落腳相位的急停出刀、三連擊收勢與再起跑', () => {
    // 60 fps，量胸骨座標下的劍轉角與劍尖位移。統計交接前 12 格，換邊則取 36 格。
    const seq = [['Idle',24],['MH_RUN',45],['MH_A1',24],['MH_A2',23],['MH_A3',38],['Sword_Idle',34],['MH_RUN',52],['Idle',30]]
    const peak = seq.map(() => [0, 0])
    for (let l = 0; l < 8; l++) {
      const play = rig(sex)
      let q, pt
      for (const [j,[name,count]] of seq.entries()) {
        for (let i = 0; i < count; i++) {
          const sword = play(name, name === 'MH_RUN' ? (i / 38 + l / 8) % 1 : i / count, 1 / 60)
          const v = sword.quaternion.clone(), tip = V(0,0,1.38).applyQuaternion(v).add(sword.position)
          if (q && i < (name === 'MH_RUN' || name === 'Idle' ? 36 : 12)) {
            peak[j][0] = Math.max(peak[j][0], v.angleTo(q) * 180 / Math.PI)
            peak[j][1] = Math.max(peak[j][1], tip.distanceTo(pt) * 100)
          }
          q = v
          pt = tip
        }
      }
    }
    console.log(sex, peak.map(([a,x],i) => seq[i][0] + ' ' + a.toFixed(1) + '° ' + x.toFixed(1) + 'cm').join(' / '))
    for (const [j,limit] of [[1,23],[2,31],[3,43],[4,20],[5,9],[6,16],[7,22]]) {
      assert.ok(peak[j][0] < limit, seq[j][0] + ' 單格轉角 ' + peak[j][0])
    }
  })
}

for (const sex of Object.keys(offsets)) {
  test(sex + ' 由跑步急停接三刀與重擊，判傷時已回到原片握姿', () => {
    for (const fps of [30, 60, 120]) {
      const play = rig(sex)
      play('MH_RUN', .35, 1 / fps)
      for (const [name, hit, duration] of [
        ['MH_A1', .188, .5], ['MH_A2', .26, .4667], ['MH_A3', .336, .7333], ['MH_HV', .657, 1.1333]
      ]) {
        for (let i = 1; i / fps < hit; i++) play(name, i / fps / duration, 1 / fps)
        const actual = play(name, hit / duration, hit - (Math.ceil(hit * fps) - 1) / fps)
        const direct = rig(sex)(name, hit / duration, 1 / fps)
        // 劍會在手裡繞自己的長軸轉，讓刃口朝前：只比劍身的方向
        assert.ok(V(0,0,1).applyQuaternion(actual.quaternion).angleTo(V(0,0,1).applyQuaternion(direct.quaternion)) < 1e-5, name + ' 劍向')
        assert.ok(actual.position.distanceTo(direct.position) < 1e-5, name + ' 握點')
      }
    }
  })
}

for (const sex of Object.keys(offsets)) test(sex + ' 起跑途中出刀不翻腕，低幀率仍能接上', () => {
  for (const fps of [30, 60, 120]) {
    for (const start of ['Idle', 'Sword_Idle', 'MH_WALK']) {
      for (let frame = 1; frame <= Math.ceil(.6 * fps); frame += Math.max(1, fps / 60)) {
        const play = rig(sex)
        let q = play(start, .1, 1 / fps).quaternion.clone()
        for (let i = 0; i < frame; i++) q.copy(play('MH_RUN', i / (fps * .6333), 1 / fps).quaternion)
        for (let i = 0; i <= .188 * fps; i++) {
          const next = play('MH_A1', i / (fps * .5), 1 / fps).quaternion
          const step = q.angleTo(next) * 180 / Math.PI
          assert.ok(step < (fps === 30 ? 74 : fps === 60 ? 35 : 21), [fps, start, frame, i, step].join(' '))
          q.copy(next)
        }
      }
    }
  }
})

for (const sex of Object.keys(offsets)) test(sex + ' 從扛肩起跑、停步、出招，左手沿路伸過去握柄，不瞬間貼上', () => {
  const b = { Spine2: new T.Bone() }, sword = new T.Group(), name = 'gs' + sex
  let j = 0
  for (const side of ['Left', 'Right']) { let parent = b.Spine2; for (const part of ['Shoulder', 'Arm', 'ForeArm', 'Hand']) { const c = b[side + part] = new T.Bone(); parent.add(c); c.position.fromArray(offsets[sex][j++]); parent = c } }
  b.Spine2.add(sword)
  const data = Float32Array.from(new Int16Array(new Uint8Array(readFileSync(new URL('../../weapons/' + name + '.bin', import.meta.url))).buffer), (v) => v / 16000)
  for (const next of ['Idle', 'MH_A1', 'MH_HV', 'Sword_Block', '1H_Melee_Attack_Chop', 'Dodge_Forward']) for (const cut of [3, 9, 15, 24, 45, 60]) {
    const close = [0, 0], play = playback(T, { ...tracks[name], body: null, data, width: 41 }, b, [sword], close.map((_, i) => (v) => { close[i] = v }))
    let old
    const go = (n, i, dur) => {
      play(1, n, { time: (i / 60) % dur, getClip: () => ({ duration: dur }) }, 1 / 60); b.Spine2.updateMatrixWorld(true)
      const p = V(.046, .084, -.017).applyMatrix4(b.LeftHand.matrixWorld)
      if (old) assert.ok(p.distanceTo(old) < .24, [sex, next, cut, n, i, '左掌單格 ' + p.distanceTo(old).toFixed(3)].join(' '))
      return old = p
    }
    for (let i = 0; i < 10; i++) go('Idle', i, 1.87)
    for (let i = 0; i < cut; i++) go('MH_RUN', i, .6333)
    const dur = { MH_A1: .5, Idle: 1.87, MH_HV: 1.13, Sword_Block: 1.83, Dodge_Forward: 1.13 }[next] || .63
    let p; for (let i = 0; i < 40 && i / 60 < dur; i++) p = go(next, i, dur)
    if (next === 'Idle') for (let i = 0; i < 40; i++) p = go('Idle', 40 + i, dur)
    if (next === 'Idle') { assert.ok(close[0] < .5 && close[1] > .99, [cut, '停下後單手扛肩', ...close].join(' ')); continue }
    const off = V(0, 0, -.133).applyMatrix4(sword.matrixWorld).distanceTo(p); assert.ok(off < .004 && close[0] > .99, [next, cut, '最後有握住', off, close[0]].join(' '))
  }
})

// 真遊戲錄下的胸口（架勢起手、60 格、攻速 1）：[片段秒, 位置 xyz, 方向 xyzw]。劍尖的揮動有一大半來自扭腰，只看手臂量不出刃口朝哪
const chest = {
  甲: [[0.014,-0.006,1.079,0.068,0.252,-0.275,0.033,0.927],[0.028,-0.002,1.08,0.058,0.216,-0.148,0.008,0.965],[0.043,0.001,1.082,0.043,0.178,-0.024,-0.015,0.984],[0.057,0.002,1.083,0.025,0.139,0.09,-0.036,0.986],[0.071,-0.003,1.081,0.017,0.127,0.124,-0.031,0.984],[0.085,-0.007,1.077,0.013,0.124,0.121,-0.021,0.985],[0.1,-0.01,1.073,0.009,0.125,0.108,-0.014,0.986],[0.114,-0.012,1.068,0.006,0.129,0.064,-0.008,0.99],[0.128,-0.013,1.063,0.005,0.138,0.01,-0.003,0.99],[0.142,-0.013,1.057,0.005,0.153,-0.063,-0.001,0.986],[0.157,-0.015,1.05,0.008,0.172,-0.141,0,0.975],[0.171,-0.017,1.042,0.012,0.196,-0.208,0,0.958],[0.185,-0.022,1.032,0.018,0.227,-0.267,0.003,0.937],[0.188,-0.025,1.029,0.02,0.236,-0.283,0.003,0.93],[0.208,-0.035,1.016,0.019,0.258,-0.328,0.023,0.909],[0.228,-0.05,1,0.017,0.289,-0.395,0.049,0.871],[0.248,-0.066,0.985,0.014,0.321,-0.469,0.079,0.819],[0.269,-0.082,0.971,0.008,0.347,-0.544,0.107,0.757],[0.289,-0.092,0.958,0.007,0.37,-0.579,0.117,0.717]],
  乙: [[0.014,-0.006,1.079,0.068,0.252,-0.275,0.033,0.927],[0.028,-0.002,1.08,0.058,0.216,-0.148,0.008,0.965],[0.043,0.001,1.082,0.043,0.178,-0.024,-0.015,0.984],[0.057,0.002,1.083,0.025,0.139,0.09,-0.036,0.986],[0.071,-0.003,1.081,0.017,0.127,0.124,-0.031,0.984],[0.085,-0.007,1.077,0.013,0.124,0.121,-0.021,0.985],[0.1,-0.01,1.073,0.009,0.125,0.108,-0.014,0.986],[0.114,-0.012,1.068,0.006,0.129,0.064,-0.008,0.99],[0.128,-0.013,1.063,0.005,0.138,0.01,-0.003,0.99],[0.142,-0.013,1.057,0.005,0.153,-0.063,-0.001,0.986],[0.157,-0.015,1.05,0.008,0.172,-0.141,0,0.975],[0.171,-0.017,1.042,0.012,0.196,-0.208,0,0.958],[0.185,-0.022,1.032,0.018,0.227,-0.267,0.003,0.937],[0.203,-0.03,1.02,0.017,0.244,-0.306,0.019,0.92],[0.222,-0.042,1.007,0.017,0.269,-0.355,0.043,0.894],[0.241,-0.057,0.993,0.014,0.297,-0.425,0.07,0.852],[0.26,-0.073,0.979,0.01,0.326,-0.501,0.099,0.796],[0.279,-0.086,0.965,0.007,0.353,-0.557,0.115,0.743],[0.298,-0.096,0.952,0.008,0.375,-0.585,0.123,0.709]],
}
test('m 第一刀刃口對著揮動方向（現在是' + MODE + '案；RC_STRIKE=甲 或 乙 可指定）', () => {
  const play = rig('m'), rows = chest[MODE], hit = strikeClip('MH_A1', 'gs', 'm', .188), seen = []
  for (let i = 0; i < 40; i++) play('Sword_Idle', i / 60, 1 / 60)
  let before = null, bad = ''
  rows.forEach(([time, x, y, z, ...q], i) => {
    const sword = play('MH_A1', time / .5, 1 / 60), body = new T.Matrix4().compose(V(x, y, z), new T.Quaternion(...q), V(1, 1, 1))
    const m = body.multiply(new T.Matrix4().compose(sword.position, sword.quaternion, V(1, 1, 1))), tip = V(0, 0, 1.02).applyMatrix4(m), ax = [V(), V(), V()]
    m.extractBasis(...ax)
    if (before) {
      const v = tip.clone().sub(before).multiplyScalar(60), side = Math.abs(v.dot(ax[1])), edge = Math.abs(v.dot(ax[0])), speed = Math.hypot(side, edge), angle = Math.atan2(side, edge) * 180 / Math.PI
      seen.push([time, speed, angle])
      // 判定前一格到掃完；劍尖每秒不到 4 公尺的慢格不算
      if (rows[i + 1]?.[0] >= hit && time < .285 && speed > 4 && angle > 30) bad += ' ' + time + ' 秒 ' + angle.toFixed(0) + ' 度'
    }
    before = tip
  })
  assert.equal(bad, '', '刃口歪掉：' + bad)
  const at = seen.find((q) => q[0] >= hit - .002)
  if (MODE === '乙') assert.ok(at[1] > .8 * Math.max(...seen.filter((q) => q[0] > .2).map((q) => q[1])), '判定那一格劍不夠快 ' + at[1])
})

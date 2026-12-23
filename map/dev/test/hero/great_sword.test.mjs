import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tracks } from '../../animation/weapon_tracks.mjs'
import { playback } from '../../animation/weapon_play.mjs'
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
      assert.ok(Math.abs(Math.asin(z.y)) <= Math.PI / 9 + 1e-6, id + ' 尺偏')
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
        assert.ok(actual.quaternion.angleTo(direct.quaternion) < 1e-5, name + ' 劍向')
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

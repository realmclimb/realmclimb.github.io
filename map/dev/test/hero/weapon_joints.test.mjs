/* 武器姿勢的人體範圍：直接讀遊戲載入的資料檔，逐格算手肘與手腕角度。超過就是脫臼。
   角度定義同 weapons/pose/arm.py：肘彎 0＝伸直；尺偏＝往小指側折；掌屈＝往掌心折。 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tracks } from '../../animation/weapon_tracks.mjs'
import { pick, playback, FADE } from '../../animation/weapon_play.mjs'
import { bowstring } from '../../animation/weapon_bow.mjs'
const T = createRequire(import.meta.url)('three'), V = (...a) => new T.Vector3(...a), deg = (r) => (r * 180) / Math.PI
const sets = Object.entries(tracks).filter(([, t]) => t.pose === 2)
const HINGE = { m: [0.8, 0, -0.6], f: [0.9314, 0, -0.364] }
const LOOP = /^(up|dn):(Idle|Sword_Idle|MH_WALK|MH_RUN)$/, SEC = { Idle: 1.87, Sword_Idle: 1.67, MH_WALK: 1.03, MH_RUN: 0.63 }
const read = (name) => Float32Array.from(new Int16Array(new Uint8Array(readFileSync(new URL('../../weapons/' + name + '.bin', import.meta.url))).buffer), (v) => v / 16000)
const quat = (d, o) => new T.Quaternion().fromArray(d, o).normalize()
function angles(d, row, sex, side) {
  const o = row + (side < 0 ? 16 : 0), fore = quat(d, o + 8), hand = quat(d, o + 12)
  const h = V(...HINGE[sex]); h.z *= side
  const crease = h.clone().normalize().cross(V(0, 1, 0)), y = V(0, 1, 0).applyQuaternion(fore)
  const f = V(0, 1, 0), th = V(0, 0, 1).applyQuaternion(hand), y2 = V(0, 1, 0).applyQuaternion(hand), D = Math.asin(T.MathUtils.clamp(th.dot(f), -1, 1))
  const t = th.clone().addScaledVector(f, -th.dot(f)).normalize(), ny = f.clone().multiplyScalar(Math.cos(D)).addScaledVector(t, -Math.sin(D)), palm = th.clone().cross(ny).multiplyScalar(-side)
  return { 肘彎: deg(Math.atan2(y.dot(crease), y.y)), 尺偏: deg(D), 掌屈: deg(Math.atan2(y2.dot(palm), y2.dot(ny))) }
}
test('雙手劍、雙刀、劍盾、弓、法杖已換成 Blender 重擺的資料，男女都有', () => { for (const n of ['gsm', 'gsf', 'twm', 'twf', 'shm', 'shf', 'bom', 'bof', 'stm', 'stf']) assert.equal(tracks[n].pose, 2, n) })
for (const [name, t] of sets) {
  const d = read(name), width = 34 + 7 * t.gear.length, sex = name[2]
  test(name + ' 每一格的手肘、手腕都在人體範圍內（肘不反折、腕不脫臼）', () => {
    for (const [key, [s, n]] of Object.entries(t.ranges)) for (let i = 0; i <= n; i++) for (const side of [1, -1]) {
      const a = angles(d, (s + i) * width, sex, side), id = `${key} 第 ${i} 格${side > 0 ? '左' : '右'}手 ${JSON.stringify(a)}`, calm = LOOP.test(key)
      if (t.ranges.pivot) assert.ok(Math.max(Math.abs(a.尺偏), Math.abs(a.掌屈)) <= 20, id)
      assert.ok(a.肘彎 > -6 && a.肘彎 < 148, id); assert.ok(a.尺偏 > (calm ? -22 : -31) && a.尺偏 < (calm ? 40 : 49), id); assert.ok(Math.abs(a.掌屈) < 62, id)
    }
  })
  test(name + ' 站、走、跑的手臂轉動平順，頭尾接得起來', () => {
    for (const [key, [s, n]] of Object.entries(t.ranges)) {
      if (!LOOP.test(key)) continue
      const step = SEC[key.slice(3)] / n
      for (let j = 0; j < 8; j++) {
        for (let i = 0; i < n; i++) { const w = quat(d, (s + i) * width + 4 * j).angleTo(quat(d, (s + i + 1) * width + 4 * j)) / step; assert.ok(w < 22, `${key} 第 ${i} 格骨頭 ${j} 每秒 ${w.toFixed(1)} 弧度`) }
        assert.ok(quat(d, s * width + 4 * j).angleTo(quat(d, (s + n) * width + 4 * j)) < 0.02, key + ' 頭尾')
      }
    }
  })
}
/* 劍盾、弓、法杖：製作人 12-23 要求手腕打直。拔收那一瞬間（握柄在背後）放寬到日常上限 */
for (const [name, t] of sets) {
  if (!/^(sh|bo|st)/.test(name)) continue
  const d = read(name), width = 34 + 7 * t.gear.length
  test(name + ' 握著武器的手，手腕折角都在正負 23 度內', () => {
    for (const [key, [s, n]] of Object.entries(t.ranges)) {
      if (!key.startsWith('up:')) continue
      for (const side of new Set(t.hand.filter(Boolean))) for (let i = 0; i <= n; i++) {
        const a = angles(d, (s + i) * width, name[2], side === 'L' ? 1 : -1)
        assert.ok(Math.abs(a.尺偏) < 23 && Math.abs(a.掌屈) < 23, `${key} 第 ${i} 格 ${side} ${JSON.stringify(a)}`)
      }
    }
  })
}
/* 播放器：用一副簡單骨架驗證交接 */
function rig() {
  const root = new T.Group(), chest = new T.Bone(), bones = { Spine2: chest }; root.add(chest); chest.position.y = 1
  for (const [s, x] of [['Left', 1], ['Right', -1]]) { let p = chest; for (const [k, y] of [['Shoulder', 0.02], ['Arm', 0.12], ['ForeArm', 0.18], ['Hand', 0.17]]) { const b = new T.Bone(); b.position.set(k === 'Shoulder' ? 0.03 * x : 0, y, 0); p.add(b); bones[s + k] = b; p = b } }
  return { root, bones }
}
const act = (time, dur) => ({ time, getClip: () => ({ duration: dur }) })
for (const [name, t] of sets) test(name + ' 播放器：每格握著的武器都黏在手上；拔收、突然出招時武器不跳', () => {
  const { root, bones } = rig(), objects = t.gear.map(() => new T.Group()), close = [0, 0]; objects.forEach((o) => bones.Spine2.add(o))
  const play = playback(T, { data: read(name), width: 34 + 7 * t.gear.length, ...t }, bones, objects, [(v) => (close[0] = v), (v) => (close[1] = v)]), at = () => { root.updateMatrixWorld(true); return objects.map((o) => o.getWorldPosition(V())) }
  let last = null, clock = 0, top = 0
  const go = (n, p, dur, sec) => { for (let k = 0; k < sec * 60; k++) { clock += 1 / 60; play(typeof p === 'function' ? p(k / (sec * 60)) : p, n, act(clock % dur, dur), 1 / 60); const now = at(); if (last) now.forEach((v, i) => (top = Math.max(top, v.distanceTo(last[i])))); last = now } }
  go('MH_IDLE0', 0, 1.87, 1); go('MH_WALK', 0, 1.03, 1); go('MH_IDLE0', (u) => u, 1.87, 0.8); go('MH_IDLE0', 1, 1.87, 0.5); go('MH_RUN', 1, 0.63, 1); go('沒擺過的動作', 1, 1, 0.5)
  t.hand.forEach((s, i) => { if (!s) return; const h = bones[s === 'L' ? 'LeftHand' : 'RightHand'], g = V().fromArray(t.grip[i]).applyMatrix4(h.matrixWorld); assert.ok(g.distanceTo(objects[i].getWorldPosition(V())) < 1e-4, '預設握法跟著手') })
  assert.ok(close.every((c) => c >= 0 && c <= 1)); go('MH_IDLE0', (u) => 1 - u, 1.87, 0.8); go('MH_IDLE0', 0, 1.87, 0.3); assert.ok(top < 0.2, '單格最大位移 ' + top.toFixed(3) + ' 公尺')
  /* 沒拔就直接出招：武器在交接時間內移到手上，不是瞬間換位 */
  last = at(); const a = last[0].clone(); clock = 0; play(1, 'MH_A1', act(0.01, 0.5), 1 / 60); const first = at()[0].distanceTo(a); for (let k = 0; k < Math.ceil(FADE * 60) + 1; k++) play(1, 'MH_A1', act(0.01, 0.5), 1 / 60); assert.ok(first < at()[0].distanceTo(a) * 0.3 + 0.02, '第一格 ' + first)
})
test('段名對應：同一支片段的不同叫法找到同一段；沒有的回空字串，照原動作', () => {
  const r = { 'up:Sword_Idle': 1, 'dn:MH_WALK': 1 }; assert.deepEqual(pick(r, 1, 'MH_IDLE', 1, 2), ['up:Sword_Idle', 0.5]); assert.deepEqual(pick(r, 1, 'constructor', 1, 2), ['', 0.5]); assert.deepEqual(pick(r, 0.4, 'x', 1, 2), ['draw', 0.4]); assert.equal(pick(r, 0, 'MH_WALK', 0, 1)[0], 'dn:MH_WALK')
})

// skill_back.py 的反扣採局部 X 軸，右手與左手都在第 9 格到 -110°。
function backGrip(bind, frame) {
  const keys = [[0, 0], [2, 6], [7, 106], [9, 110], [14, 24], [16, 4], [17, 0]]
  const end = keys.findIndex(([f]) => f >= frame)
  if (end <= 0) return bind
  const [a, from] = keys[end - 1], [b, to] = keys[end]
  const angle = from + (to - from) * (frame - a) / (b - a)
  return bind.multiply(new T.Quaternion().setFromAxisAngle(V(1, 0, 0), -angle * Math.PI / 180))
}
for (const name of ['twm', 'twf']) test(name + ' 雙刀握把、肘角與腕角（含每格間的四元數內插）', () => {
  const t = tracks[name], data = read(name), width = 48
  assert.equal(t.pose, 2)
  assert.deepEqual(pick(t.ranges, 1, 'U_Block', 0, 1), ['up:Sword_Block', 0])
  const frame = new Float32Array(width)
  for (const [key, [s, n]] of Object.entries(t.ranges)) {
    const elbows = [[], []]
    for (let i = 0; i <= n * 4; i++) {
      const j = Math.min(n - 1, Math.floor(i / 4)), at = (s + j) * width
      for (let k = 0; k < 32; k += 4) {
        quat(data, at + k).slerp(quat(data, at + width + k), i / 4 - j).toArray(frame, k)
      }
      for (const side of [1, -1]) {
        const a = angles(frame, 0, name[2], side)
        assert.ok(Math.max(Math.abs(a.尺偏), Math.abs(a.掌屈)) <= 20,
          key + ' ' + i / 4 + ' ' + JSON.stringify(a))
        elbows[side < 0 ? 1 : 0].push(a.肘彎)
      }
      if (!key.startsWith('up:')) continue
      for (const k of [0, 1]) {
        assert.equal(data[at + 32 + k], 1, key + ' 握緊')
        const offset = at + 34 + 7 * k
        assert.ok(V().fromArray(data, offset).distanceTo(V().fromArray(t.grip[k])) < .0001)
        // 走、跑時左刀拖在身後，握把在掌裡多斜 16 度；背襲有指定反扣，其餘維持基本握法
        const more = k && /RUN|WALK/.test(key) ? 16 * Math.PI / 180 : 0
        const bind = quat(t.grip[k], 3), expected = key === 'up:TW_BACK' ? backGrip(bind, j) : bind
        assert.ok(Math.abs(quat(data, offset + 3).angleTo(expected) - more) < .0003, key + ' ' + j + ' 刀 ' + k)
      }
    }
    if (!/^up:MH_(RUN|WALK)$/.test(key)) continue
    // 右刀在前、左刀在後：右肘一直比左肘彎，兩肘都跟著步伐擺動，不會鎖死
    const [left, right] = elbows.map((l) => [Math.min(...l), Math.max(...l)])
    assert.ok(right[0] > left[1] + 5, key + ' 右肘比左肘彎 ' + JSON.stringify({ left, right }))
    for (const [lo, hi] of [left, right]) assert.ok(lo > 5 && hi < 75 && hi - lo > 5 && hi - lo < 25, key + ' 肘角擺幅 ' + JSON.stringify([lo, hi]))
  }
})

for (const name of ['twm','twf']) test(name + ' 待機走跑雙向切換在各步相皆連續', () => {
  const clip = { ...tracks[name], data: read(name), width: 48 }
  const rates = { Idle: 1, MH_WALK: 1.682, MH_RUN: 1.9136 }
  for (const src of Object.keys(rates)) for (const dst of Object.keys(rates)) {
    if (src === dst) continue
    for (let j = 0; j < 40; ++j) {
      const { root, bones } = rig()
      const parts = clip.gear.map(() => new T.Group())
      parts.forEach(o => bones.Spine2.add(o))
      const play = playback(T, clip, bones, parts, [() => {}, () => {}])
      let prev
      for (let i = 0; i < 16; ++i) {
        const key = i ? dst : src, dur = SEC[key]
        play(1, key, act((j / 40 * dur + i * rates[key] / 60) % dur, dur), 1 / 60)
        root.updateMatrixWorld(true)
        const now = parts.map(o => o.getWorldPosition(V()))
        if (prev) now.forEach((v,k) => assert.ok(v.distanceTo(prev[k]) < .146,
          src + ' → ' + dst + ' 步相 ' + j + '/40 第 ' + i + ' 格'))
        prev = now
      }
    }
  }
})

for (const name of ['bom', 'bof']) test(name + ' 弓弦：搭箭時弦的中點、箭尾、右手勾弦處在同一點；放箭後弦彈直、箭離弦飛出', () => {
  const t = tracks[name], { root, bones } = rig(), objects = t.gear.map(() => new T.Group()); objects[0].add(bowstring(T)); objects.forEach((o) => bones.Spine2.add(o))
  const play = playback(T, { data: read(name), width: 34 + 7 * t.gear.length, ...t }, bones, objects, [() => {}, () => {}]), cord = objects[0].getObjectByName('bowString'), hook = V(-0.046, 0.092, 0.004), hit = 0.188, dur = 0.5
  for (let k = 0; k < 30; k++) play(1, 'Sword_Idle', act(0.5, 1.67), 1 / 60)
  const mid = () => { root.updateMatrixWorld(true); const m = cord.children[0]; return V(0, -0.5, 0).applyMatrix4(m.matrixWorld) }, hand = () => hook.clone().applyMatrix4(bones.RightHand.matrixWorld)
  assert.ok(objects[2].visible); assert.ok(mid().distanceTo(hand()) < 1e-3, '待機時弦在手上 ' + mid().distanceTo(hand())); assert.ok(objects[2].getWorldPosition(V()).distanceTo(hand()) < 1e-3, '箭尾在手上')
  let far = 0, last = null; for (let s = 0; s < dur; s += 1 / 120) { play(1, 'MH_A1', act(s, dur), 1 / 120); if (s > hit - 0.02 && s < hit + 0.06 && objects[2].visible) far = Math.max(far, objects[2].getWorldPosition(V()).distanceTo(objects[0].getWorldPosition(V()))); if (s > hit + 0.05 && !last) last = objects[0].worldToLocal(mid()) }
  assert.ok(far > 0.6, '箭飛離弓 ' + far); assert.ok(Math.abs(last.x) < 0.01 && Math.abs(last.z + 0.1945) < 0.03, '弦彈直')
  play(1, 'MH_WALK', act(0.2, 1), 1 / 60); assert.equal(objects[2].visible, false)
})
/* Astra 12-23 退件的六點：都直接用遊戲載入的資料檔與播放器，每秒 60 格 */
function stage(name) {
  const t = tracks[name], { root, bones } = rig(), objects = t.gear.map(() => new T.Group()); if (t.show) objects[0].add(bowstring(T)); objects.forEach((o) => bones.Spine2.add(o)); const close = [0, 0]
  return { t, root, bones, objects, close, play: playback(T, { data: read(name), width: 34 + 7 * t.gear.length, ...t }, bones, objects, [(v) => (close[0] = v), (v) => (close[1] = v)]) }
}
for (const name of ['shm', 'shf', 'bom', 'bof', 'stm', 'stf']) test(name + ' 拔出、收起時武器不會在一格內翻面', () => {
  const { t, root, objects, play } = stage(name); for (const back of [0, 1]) { let last = null; for (let i = 0; i <= 28; i++) { play(back ? 1 - i / 28 : i / 28, 'Idle', act(0.3, 1.87), 1 / 60); root.updateMatrixWorld(true); const now = objects.map((o) => o.getWorldQuaternion(new T.Quaternion())); if (last) now.forEach((q, j) => { if (t.gear[j] !== 'arrow') assert.ok(deg(q.angleTo(last[j])) < 50, `${back ? '收' : '拔'} 第 ${i} 格 ${t.gear[j]} 轉 ${deg(q.angleTo(last[j])).toFixed(0)} 度`) }); last = now } }
})
for (const name of ['bom', 'bof']) test(name + ' 任何動作接到搭箭，弦一離開原位就和箭尾、指腹在同一點', () => {
  const { t, root, bones, objects, play } = stage(name), cord = objects[0].getObjectByName('bowString'), hook = V(-0.046, 0.092, 0.004); let n = 0
  for (const from of ['MH_RUN', 'MH_WALK', 'Idle', 'MH_A2', 'Dodge_Forward', 'Sword_Block', 'MH_A3']) for (const to of ['Sword_Idle', 'MH_A1', 'MH_HV']) {
    for (let k = 0; k < 24; k++) play(1, from, act(0.02 * k, 0.8), 1 / 60)
    for (let k = 0; k < 40; k++) {
      play(1, to, act(k / 60, 1.67), 1 / 60); root.updateMatrixWorld(true); const mid = V(0, -0.5, 0).applyMatrix4(cord.children[0].matrixWorld), home = V(0, 0, -0.1945).applyMatrix4(objects[0].matrixWorld)
      if (mid.distanceTo(home) > 0.035) { n++; assert.ok(objects[2].visible); assert.ok(mid.distanceTo(objects[2].getWorldPosition(V())) < 0.002, `${from}→${to} 第 ${k} 格 弦離箭尾`); assert.ok(mid.distanceTo(hook.clone().applyMatrix4(bones.RightHand.matrixWorld)) < 0.002, '弦離手') }
    }
  }
  assert.ok(n > 100, '有拉到弦 ' + n)
})
for (const name of ['stm', 'stf']) test(name + ' 左手只要握緊就在杖上（含交接）', () => {
  const { t, root, bones, objects, close, play } = stage(name), palm = V(0.046, 0.084, -0.017)
  const off = () => { root.updateMatrixWorld(true); const p = palm.clone().applyMatrix4(bones.LeftHand.matrixWorld).applyMatrix4(objects[0].matrixWorld.clone().invert()); return Math.hypot(p.x, p.y) }
  assert.ok(t.both && t.both['up:MH_A2'], '有雙手握的格數')
  for (const [a, b] of [['MH_A2', 'MH_A3'], ['MH_A2', 'Sword_Idle'], ['MH_RUN', 'MH_A1'], ['MH_WALK', 'Sword_Idle'], ['Sword_Block', 'MH_A2'], ['MH_A3', 'Sword_Idle']]) for (const [c, len] of [[a, 28], [b, 30]]) for (let k = 0; k < len; k++) { play(1, c, act(k / 60, 0.5), 1 / 60); if (close[0] > 0.9 && t.both['up:' + c]) assert.ok(off() < 0.035, `${a}→${b} ${c} 第 ${k} 格 離杖 ${(off() * 100).toFixed(1)} 公分`) }
})
for (const name of ['stm', 'stf']) test(name + ' 走路時杖尾著地就釘在世界座標同一點，不拖地', () => {
  const { root, objects, play } = stage(name), tail = () => { root.updateMatrixWorld(true); return V(0, 0, -0.566).applyMatrix4(objects[0].matrixWorld) }
  let from = null, slid = 0
  for (let k = 0; k < 110; k++) {
    const u = (k * 0.0261) % 1
    root.position.z += 2.6 / 60; root.updateMatrixWorld(true); play(1, 'MH_WALK', act(u, 1), 1 / 60)
    if (k < 40 || u < 0.28 || u > 0.55) { from = null; continue }
    const p = tail(); from = from || p; slid = Math.max(slid, Math.hypot(p.x - from.x, p.z - from.z))
  }
  assert.ok(slid < 0.01, `杖尾在地上滑了 ${(slid * 100).toFixed(1)} 公分`)
})

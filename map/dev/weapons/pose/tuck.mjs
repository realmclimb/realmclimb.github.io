// 把「讓開」烘進姿勢：用遊戲實錄的身體（tour.py），在每一格把手臂擺到資料裡的姿勢，量武器要繞肩膀轉開多少，
// 沿著動作時間抹平再量，來回幾輪，乘回 .bin 的上臂。動作播到一半不必臨時讓開，就不會一格彈一下；weapon_hold.mjs 的 clear() 只剩換動作的途中要管。
// 用法：node tuck.mjs 錄影目錄 shm [--dry] [--only=up:MH_KICK,…]。bake.py 重新匯出之後要再跑一次。
import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { readFileSync, writeFileSync } from 'node:fs'
import { BODY_WIDTH, playback } from '../../animation/weapon_play.mjs'
import { tracks } from '../../animation/weapon_tracks.mjs'
import { SHAPE } from '../../animation/weapon_hold.mjs'
import { bowstring } from '../../animation/weapon_bow.mjs'
const T = createRequire(import.meta.url)('three'), [src, name] = process.argv.slice(2), t = tracks[name], file = new URL(`../${name}.bin`, import.meta.url)
const D = JSON.parse(readFileSync(`${src}/${name}.tour.json`)), all = new Float32Array(new Uint8Array(readFileSync(`${src}/${name}.tour.bin`)).buffer), short = (b) => b.replace('mixamorig', ''), names = D.bones.map(short), nb = names.length
const raw = new Int16Array(new Uint8Array(readFileSync(file)).buffer), data = Float32Array.from(raw, (v) => v / 16000), width = 34 + 7 * t.gear.length, size = Math.max(...Object.values(t.ranges).map(([a, n]) => a + n + 1))
const hero = new T.Group(), B = {}, parent = Object.fromEntries(D.bones.map((b, i) => [short(b), short(D.parents[i])])); names.forEach((n) => (B[n] = new T.Bone())); names.forEach((n) => (B[parent[n]] || hero).add(B[n]))
const objs = t.gear.map(() => new T.Group()); objs.forEach((o) => B.Spine2.add(o)); if (t.show) objs[0].add(bowstring(T))
if (t.gear[1] === 'shield') { const s = new T.Group(); s.name = 'shieldStrap'; objs[1].add(s) }
const snap = [], m = new T.Matrix4(), p = new T.Vector3(), q = new T.Quaternion(), s = new T.Vector3(), W = {}, SAME = { MH_IDLE0: 'Idle', MH_IDLE: 'Sword_Idle', Dodge_Right: 'Dodge_Left' }, ROUNDS = 20, side = { L: 0, R: 1 }
const ONLY = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',') // 只重烘幾段：先把那幾段換回原始匯出
const LOOP = /Idle$|WALK$|RUN$|Walking|Strafe|Sword_Block$/, vec = (q) => { const k = q.w < 0 ? -1 : 1, l = Math.hypot(q.x, q.y, q.z); return l < 1e-7 ? [0, 0, 0] : [q.x, q.y, q.z].map((v) => (v / l) * k * 2 * Math.atan2(l, Math.abs(q.w))) }, quat = (d, o) => { const l = Math.hypot(...d); return l < 1e-7 ? o.set(0, 0, 0, 1) : o.setFromAxisAngle(new T.Vector3(...d).divideScalar(l), l) }
const play = playback(T, { data, width, ...t, body: t.body && { at: size * width, ranges: t.body } }, B, objs, [() => {}, () => {}], 0), path = {}
let row = 0, key = ''
play.touch.instant = true
play.touch.probe = (arms, k) => { snap[k] = [1, 5].map((j) => arms[j].quaternion.clone()) }
play.touch.seed = (on, want) => { if (!on) return want.set(0, 0, 0, 1); const up = B[on === 'L' ? 'LeftShoulder' : 'RightShoulder'].getWorldQuaternion(new T.Quaternion()); quat(path[key][side[on]][row], q); want.copy(up).multiply(q).multiply(up.invert()) }
// 哪些格要量：剛換到站走跑時身體還在上一個動作，那段歸 clear() 管；出招頭 0.08 秒也還在交接
const frames = []; { let last = '', since = 0
  for (let i = 0; i < D.tags.length; i++) {
    const o = i * D.per + nb * 32 + D.gear.length * 16 + 16, [dt, prog, time, dur, rate] = all.subarray(o, o + 5), n = D.tags[i][1], k = prog <= 0 ? '' : prog < 1 ? 'draw' : 'up:' + (SAME[n] || n); since = k === last ? since + dt : 0; last = k
    if (!k || !t.ranges[k] || (ONLY && !ONLY.includes(k)) || (k !== 'draw' && since < (LOOP.test(k) ? 0.35 : /Slice|JUMP_|TURN/.test(k) ? 0 : 0.08))) continue
    const count = t.ranges[k][1]; path[k] ??= [0, 1].map(() => Array.from({ length: count + 1 }, () => [0, 0, 0])); frames.push({ i, n, k, act: { time, timeScale: rate, getClip: () => ({ duration: dur }) }, prog, row: Math.round(count * (k === 'draw' ? prog : Math.min(1, time / dur))) })
  } }
const busy = {}, bell = (w) => { const g = [-3, -2, -1, 0, 1, 2, 3].map((x) => Math.exp((-x * x) / w)), s = g.reduce((a, b) => a + b); return g.map((v) => v / s) }
let G = bell(3)
const smooth = (l, loop) => l.map((_, i) => [0, 1, 2].map((k) => G.reduce((a, g, j) => { const x = i + j - 3, n = l.length - 1; return a + g * l[loop ? ((x % n) + n) % n : Math.max(0, Math.min(n, x))][k] }, 0)))
for (let round = 0; round < ROUNDS; round++) {
  // 一輪：從目前的路線出發，把還碰到的推開 → 抹平。來回幾次，整段會收斂到同一側，不會這格往左下一格往右
  const got = {}; if (round > ROUNDS * 0.6) G = bell(0.7) // 最後幾輪抹得窄一點，身體一兩格內就變的地方才跟得上
  for (const f of frames) {
    if (round > 1 && !busy[f.k]) continue
    const r = all.subarray(f.i * D.per, (f.i + 1) * D.per); m.fromArray(r, nb * 32 + D.gear.length * 16).decompose(hero.position, hero.quaternion, hero.scale)
    names.forEach((b, j) => { (W[b] ??= new T.Matrix4()).fromArray(r, j * 16) })
    for (const b of names) (W[parent[b]] ? m.copy(W[parent[b]]).invert().multiply(W[b]) : m.copy(W[b])).decompose(B[b].position, B[b].quaternion, B[b].scale)
    hero.updateMatrixWorld(true); key = f.k; row = f.row; play(f.prog, f.n, f.act, 1 / 60)
    snap[0].forEach((a, j) => { const d = vec(snap[1][j].clone().multiply(a.clone().invert())), was = path[key][j][row], off = Math.hypot(...d.map((v, k) => v - was[k])), l = (got[key] ??= [{}, {}])[j]; if (!l[row] || off > l[row].off) l[row] = { d, off } })
  }
  for (const k in got) for (const j of [0, 1]) {
    const l = path[k][j], n = l.length, loop = LOOP.test(k), g = got[k][j], seen = Object.keys(g).map(Number), worst = Math.max(...seen.map((r) => g[r].off)); if (worst > 0.005) busy[k] = true
    if (!Math.max(...seen.map((r) => Math.hypot(...g[r].d)))) continue
    const next = l.map((d, i) => { if (g[i]) return g[i].d.map((v, x) => v + (v - d[x]) * 0.35); const a = seen.filter((r) => r < i).at(-1), b = seen.find((r) => r > i); return a === undefined ? g[b].d : b === undefined ? g[a].d : g[a].d.map((v, x) => v + ((g[b].d[x] - v) * (i - a)) / (b - a)) })
    path[k][j] = smooth(next, loop).map((d) => { const l = Math.hypot(...d); return l > 0.9 ? d.map((v) => (v * 0.9) / l) : d })
    if (loop) path[k][j][n - 1] = [...path[k][j][0]]
    if (k === 'draw') { const g0 = t.hold.draw.find(Boolean)[0]; path[k][j] = path[k][j].map((d, i) => d.map((v) => v * T.MathUtils.smoothstep(i, g0, g0 + 7))) }
    if (round === ROUNDS - 1 && process.argv.includes('-v') && worst > 0.03) console.log('還不夠', k, '左右'[j], (worst * 57.3).toFixed(0) + '°', seen.filter((r) => g[r].off > 0.03).join(','))
  }
}
const out = Int16Array.from(raw), note = []
for (const [k, both] of Object.entries(path)) both.forEach((l, j) => {
  const big = Math.max(...l.map((d) => Math.hypot(...d))); if (big < 0.005) return
  note.push(`${k}${'左右'[j]}${(big * 57.3).toFixed(0)}°`)
  l.forEach((d, i) => { const at = (t.ranges[k][0] + i) * width + 4 * (j ? 5 : 1); quat(d, q).multiply(new T.Quaternion().fromArray(data, at).normalize()).toArray().forEach((v, x) => (out[at + x] = Math.round(v * 16000))) })
})
// 拔收途中握著的武器貼到自己的前臂：在手裡轉幾度讓開（剛握住那一格不動，接得上背後的位置）
t.gear.forEach((g, gi) => {
  const h = t.hold.draw[gi], pts = SHAPE[g]; if ((ONLY && !ONLY.includes('draw')) || !h || !pts || g === 'shield') return
  const [from, n] = t.ranges.draw, j = h[1] === 'L' ? 0 : 1, hand = B[(j ? 'Right' : 'Left') + 'Hand'], turn = [], len = hand.position.length()
  for (let i = 0; i <= n; i++) {
    const at = (from + i) * width, o = at + 34 + 7 * gi, end = hand.position.clone().multiplyScalar(-0.88).applyQuaternion(q.fromArray(data, at + 16 * j + 12).normalize().invert()), a = end.clone().multiplyScalar(0.25), d = end.clone().sub(a), w = new T.Quaternion(), hold = new T.Quaternion().fromArray(data, o + 3).normalize(), c = new T.Vector3().fromArray(data, o)
    for (let it = 0; it < 12 && i > h[0]; it++) {
      let deep = 0.001, step = null, arm = null
      for (const [x, y, z, r, rim] of pts) { if (rim) continue; const v = new T.Vector3(x, y, z).applyQuaternion(hold).applyQuaternion(w), e = v.clone().add(c), l = e.clone().sub(a), k = T.MathUtils.clamp(l.dot(d) / d.lengthSq(), 0, 1); l.addScaledVector(d, -k); const over = r + 0.05 - l.length(); if (over > deep && v.length() > 0.12) { deep = over; step = l.setLength(over); arm = v } }
      if (!step) break
      const axis = arm.clone().cross(step); w.premultiply(new T.Quaternion().setFromAxisAngle(axis.clone().normalize(), Math.min(0.1, axis.length() / arm.lengthSq())))
    }
    const v = vec(w), l = Math.hypot(...v); turn.push(l > 0.21 ? v.map((x) => (x * 0.21) / l) : v)
  }
  G = bell(3); const soft = smooth(turn, false).map((v, i) => v.map((x) => x * T.MathUtils.smoothstep(i, h[0], h[0] + 2)))
  soft.forEach((v, i) => { if (i <= h[0]) return; const o = (from + i) * width + 37 + 7 * gi; quat(v, q).multiply(new T.Quaternion().fromArray(data, o).normalize()).toArray().forEach((x, k) => (out[o + k] = Math.round(x * 16000))) })
  const big = Math.max(...soft.map((v) => Math.hypot(...v))); if (big > 0.005) note.push(`拔收 ${g} 在手裡轉 ${(big * 57.3).toFixed(0)}°`); void len
})
console.log(name, '烘進讓開量', note.length, '段', note.join('、')); void BODY_WIDTH
if (!process.argv.includes('--dry')) {
  const pay = Buffer.from(out.buffer), v = createHash('sha256').update(pay).digest('hex').slice(0, 10), path = new URL('../../animation/weapon_tracks.mjs', import.meta.url), text = readFileSync(path, 'utf8'); writeFileSync(file, pay)
  if (text.split(t.v).length !== 2) throw Error('版本字串不唯一'); writeFileSync(path, text.replace(t.v, v))
}

// 野豬走、小跑、奔跑、站姿的底稿：node boar_export.mjs 輸出.json（先寫進 c/boar_meshy.json，再交給 stride.py 重烘落蹄）
// 身體起伏、頭頸尾照原本近景解算器（mob_motion.mjs）等速走一整圈的樣子錄下來；腿之後由 stride.py 在 Blender 裡排成等速貼地。
// 這樣轉身、繞圈、後退才能和灰狼共用「每隻腳自己踏完一步」的步態（gait_v2.mjs），不必再每格硬解。
import { readFileSync, writeFileSync } from 'node:fs'
import { stage, THREE as T } from '../../test/mob/stage.mjs'
// 片段 → [速度 公尺／秒, 一步週期 秒]。0＝站姿
const PLAN = { B_stand: [0, 1.6667], B_step: [1.1, 0.95], B_trot: [2.6, 0.62], B_gallop: [5.4, 0.47] }
const S = await stage(), m = await S.spawn('boar'), r = m.rig, model = m.g.children[0], skin = r.skin, { bones, boneInverses } = skin.skeleton
const { position: P, skinIndex: I, skinWeight: W } = skin.geometry.attributes
const root = bones.find((b) => b.name === 'root')
const legs = ['frontHorselinkL', 'frontHorselinkR', 'rearHorselinkL', 'rearHorselinkR'].map((n) => {
  const end = bones.find((b) => b.name === n), own = new Set(); end.traverse((o) => own.add(bones.indexOf(o)))
  const ids = []
  for (let i = 0; i < P.count; i++) { let k = 4 * i; for (let j = k + 1; j < 4 * i + 4; j++) if (W.array[j] > W.array[k]) k = j; if (own.has(I.array[k])) ids.push(i) }
  return { n, hip: end.parent.parent, knee: end.parent, end, toe: end.children[0]?.children[0] || end.children[0], ids }
})
const p = new T.Vector3(), q = new T.Vector3(), v = new T.Vector3(), rest = bones.map((b) => b.position.clone())
const vertex = (i) => { p.fromBufferAttribute(P, i).applyMatrix4(skin.bindMatrix); v.setScalar(0); let s = 0; for (let j = 4 * i; j < 4 * i + 4; j++) { const w = W.array[j]; if (!w) continue; q.copy(p).applyMatrix4(boneInverses[I.array[j]]).applyMatrix4(bones[I.array[j]].matrixWorld); v.addScaledVector(q, w); s += w } return v.divideScalar(s) }
const file = new URL('../../../c/boar_meshy.json', import.meta.url), J = JSON.parse(readFileSync(file, 'utf8')), data = {}
const round = (a, n = 5) => a.map((x) => +x.toFixed(n))
for (const [name, [V, D]] of Object.entries(PLAN)) {
  model.position.set(0, 0, 0); m.g.position.set(0, 0, 0); m.g.rotation.set(0, 0, 0); r.mob.reset()
  // 解算器的步頻由速度決定。每圈格數取整，dt 配合它自己的週期，錄下來再縮放成想要的週期
  const { cadence } = await import('../mob_motion.mjs')
  const N = Math.round(D * 60), dt = V ? 1 / cadence(true, V) / N : D / N, rows = [], quat = bones.map(() => []), at = []
  for (let f = -4 * N; f <= N; f++) {
    m.g.position.z += V * dt
    m.g.position.y = 0 // 解算器奔跑騰空時會把整隻往下沉，每格從站面重算
    r.mob.update(dt, V * dt, null, 0, () => 0)
    if (f < 0) continue
    m.g.updateMatrixWorld(true)
    const here = root.getWorldPosition(new T.Vector3())
    here.z -= m.g.position.z
    const keep = { m: model.position.clone(), z: m.g.position.z, b: bones.map((b) => b.position.clone()) }
    m.g.position.set(0, 0, 0); model.position.set(0, 0, 0)
    bones.forEach((b, i) => { if (b !== root) b.position.copy(rest[i]) })
    m.g.updateMatrixWorld(true)
    root.position.copy(root.parent.worldToLocal(here))
    m.g.updateMatrixWorld(true)
    at.push(root.position.toArray())
    bones.forEach((b, i) => { const a = quat[i], l = a.length, w = b.quaternion.clone().normalize(); if (l && a[l - 4] * w.x + a[l - 3] * w.y + a[l - 2] * w.z + a[l - 1] * w.w < 0) w.set(-w.x, -w.y, -w.z, -w.w); a.push(...w.toArray()) })
    rows.push(legs.map((l) => { const pos = (b) => b.getWorldPosition(new T.Vector3()).toArray(), rot = (b) => b.getWorldQuaternion(new T.Quaternion()).toArray(); let low = 1e9, z = 0, c = 0; const pts = l.ids.map((i) => vertex(i).clone()); for (const u of pts) low = Math.min(low, u.y); for (const u of pts) if (u.y < low + 0.02) (z += u.z), c++; return { hip: pos(l.hip), knee: pos(l.knee), end: pos(l.end), up: rot(l.hip.parent), qh: rot(l.hip), qk: rot(l.knee), qe: rot(l.end), toe: pos(l.toe), low, z: z / c } }))
    model.position.copy(keep.m); m.g.position.z = keep.z; bones.forEach((b, i) => b.position.copy(keep.b[i]))
  }
  // 頭尾差一點點沒接上就平均攤掉
  const close = (a, n) => { const e = a.length / n - 1; for (let k = 0; k < n; k++) { const gap = a[e * n + k] - a[k]; for (let f = 0; f <= e; f++) a[f * n + k] -= (gap * (f / e)) } return a }
  const times = round(Array.from({ length: N + 1 }, (_, i) => (D * i) / N))
  J[name] = { name, uuid: 'boar-' + name, duration: D, tracks: [{ name: 'root.position', type: 'vector', times, values: round(close(at.flat(), 3)) }, ...bones.map((b, i) => ({ name: b.name + '.quaternion', type: 'quaternion', times, values: round(close(quat[i], 4)) }))] }
  if (V) data[name] = { duration: D, rows }
}
writeFileSync(file, JSON.stringify(J))
writeFileSync(process.argv[2], JSON.stringify({ sp: 'boar', scale: root.parent.getWorldScale(new T.Vector3()).y, legs: legs.map((l) => ({ hip: l.hip.name, knee: l.knee.name, end: l.end.name })), data }))
process.exit()

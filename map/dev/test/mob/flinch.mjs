// 受擊反應量測：同一段動作跑兩次，一次不挨打、一次第 0 格挨一刀，兩次相減就是身體的反應。
// node flinch.mjs [物種,…]
import { stage, THREE as T } from './stage.mjs'
import { motionV2 } from '../../animation/motion_v2.mjs'
import { marshMob, meter } from './boss_close/landing.mjs'

export const FORCE = { 輕擊: 0.45, 重擊: 0.85 }
export async function take(sp, { state = '站著', from = 'front', k = 0, stag = 0, frames = 45, see, hz = 60 } = {}) {
  let seed = 44
  const random = Math.random
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  try {
    const S = await stage(), motion = motionV2(T), show = motion.wildlife.show, scene = new T.Scene()
    S.env.motion = motion
    motion.wildlife.show = (a, b, c, d, e) => show(a, b, c, d, e, { scene: () => scene, rich: () => true, surface: () => 'grass' })
    const m = sp === 'marsh' ? (await marshMob(S, true)).m : await S.spawn(sp), c = m.cb, skin = m.g.getObjectByProperty('isSkinnedMesh', true)
    if (sp === 'lynx') m.look = { head: m.g.getObjectByName('head'), base: new T.Quaternion(), rot: new T.Quaternion(), parent: new T.Quaternion(), euler: new T.Euler() }
    const find = (...n) => n.map((x) => skin.skeleton.bones.find((b) => b.name === x)).find(Boolean), P = S.P, dt = 1 / hz
    const chest = find('chest', 'spine_04'), head = find('head'), read = meter(() => 0), rows = [], at = (b) => new T.Vector3().setFromMatrixPosition(b.matrixWorld)
    S.env.window.RC_SAFE = false
    Object.assign(c, { agg: true, st: 'chase', cd: 99, introT: 0, noRespawn: true })
    const near = () => { P.X = m.X + Math.sin(m.head) * (state === '追跑' ? 12 : 2.4); P.Y = m.Y + Math.cos(m.head) * (state === '追跑' ? 12 : 2.4) }
    for (let i = 0; i < 50; i++) { near(); c.cd = 99; S.tick(dt) }
    if (state === '出招') {
      const mv = Object.keys(c.moves)[0]
      S.start(m, mv)
      for (let i = 0; i < 6; i++) S.tick(dt)
    }
    // 受力方向：從玩家指向野獸
    const a = m.head + { front: Math.PI, back: 0, left: Math.PI / 2, right: -Math.PI / 2 }[from], ux = Math.sin(a), uy = Math.cos(a)
    let old = null
    for (let i = 0; i < frames; i++) {
      if (state !== '出招') near(), (c.cd = 99)
      if (i === 5 && k) { // 和 feelHit 同一組欄位
        const f = k / Math.sqrt(c.mass || 1) * (state === '出招' ? 0.4 : 1)
        Object.assign(c, { rcP: Math.max(c.rcP || 0, f * 0.76), rcV: f * 9, rcX: ux, rcY: uy, hitN: (c.hitN || 0) + 1, hitK: f, flash: 0.6 })
        if (stag) S.mobStagger(m, stag)
      }
      S.tick(dt)
      m.g.updateMatrixWorld(true)
      const q = skin.skeleton.bones.slice(1).map((b) => b.quaternion.clone())
      let turn = 0
      if (old) q.forEach((x, j) => (turn = Math.max(turn, x.angleTo(old[j]) * 57.3)))
      old = q
      rows.push({ i, chest: at(chest), head: at(head), feet: read(skin), turn, X: m.X, Y: m.Y, st: c.st, t: c.t, u: [ux, uy] })
      see?.(skin, rows.at(-1))
    }
    return rows
  } finally { Math.random = random }
}
export function compare(A, B) {
  const [ux, uy] = B[0].u, along = (k) => B.map((r, i) => r[k].clone().sub(A[i][k])).map((v) => [v.x * ux - v.z * uy, v.length()])
  const chest = along('chest'), head = along('head'), size = (l) => l.map((v) => v[1])
  const foot = (rows) => Math.max(0, ...rows.flatMap((r) => r.feet.map((f) => f.mm || 0)))
  const step = (l) => Math.max(...l.slice(1).map((v, i) => Math.abs(v - l[i]))), ends = (l) => Math.max(...l.slice(-3))
  return {
    胸: Math.max(...chest.map((v) => v[0])) * 100, 頭: Math.max(...size(head)) * 100, 頭最快單格: step(size(head)) * 100, 收尾差: Math.max(ends(size(chest)), ends(size(head))) * 100,
    腳滑原: foot(A), 腳滑: foot(B), 轉角原: Math.max(...A.map((r) => r.turn)), 轉角: Math.max(...B.map((r) => r.turn)), 同步: A.every((r, i) => r.X === B[i].X && r.Y === B[i].Y && r.st === B[i].st && r.t === B[i].t),
  }
}
if (process.argv[1]?.endsWith('flinch.mjs')) {
  for (const sp of (process.argv[2] || 'wolf,boar,deer,ibex,lynx,marsh').split(',')) for (const state of ['站著', '追跑', '出招']) {
    const base = await take(sp, { state })
    for (const from of ['front', 'left', 'back']) for (const [n, k] of Object.entries(FORCE)) {
      const r = compare(base, await take(sp, { state, from, k }))
      console.log(sp, state, from, n, Object.entries(r).map(([a, b]) => a + (typeof b === 'number' ? b.toFixed(1) : b)).join(' '))
    }
  }
}

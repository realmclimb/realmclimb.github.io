// 邊界情況的逐格量測：不同格率、低畫質、走過近景層的遠近邊界、三段出招各插硬直與死亡。
// 每格記：貼地的掌滑多少（毫米）、最低的掌離地、髖胸上下位移、腿骨轉角。只跑正式模組，不改判定。
import { stage, THREE as T } from './stage.mjs'
import { motionV2 } from '../../animation/motion_v2.mjs'
import { marshMob, meter } from './boss_close/landing.mjs'

export const NAME = { wolf: '灰狼', boar: '野豬', deer: '野鹿', ibex: '岩羊', lynx: '夜鉤猞', marsh: '沼背獸' }
export async function scene(sp, { hz = 60, rich = true, ground = () => 0, ...real } = {}, run) {
  const random = Math.random
  let seed = 44
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  try {
    const S = await stage({ ground, ...real }), motion = motionV2(T), show = motion.wildlife.show, sc = new T.Scene()
    S.env.motion = motion
    motion.wildlife.show = (a, b, c, d, e, _, real) => show(a, b, c, d, e, { scene: () => sc, rich: () => rich, surface: () => 'grass' }, real)
    S.env.window.RC_SAFE = false
    const m = sp === 'marsh' ? (await marshMob(S, true)).m : await S.spawn(sp), c = m.cb, dt = 1 / hz
    const skin = m.g.getObjectByProperty('isSkinnedMesh', true), bones = skin.skeleton.bones, read = meter((x, z) => ground(x, z))
    if (sp === 'lynx') m.look = { head: m.g.getObjectByName('head'), base: new T.Quaternion(), rot: new T.Quaternion(), parent: new T.Quaternion(), euler: new T.Euler() }
    Object.assign(c, { agg: true, st: 'chase', cd: 99, introT: 0, noRespawn: true })
    const legs = bones.filter((b) => /^(front|rear|clav)/.test(b.name)), hip = bones.find((b) => /^hips/i.test(b.name)) || bones[0], v = new T.Vector3()
    let old, y0, x0, z0
    const o = {
      S, m, c, skin, dt, dist: 3, sc,
      // move(o, dt)：由測試直接擺位置與朝向，交給正式的動作層去跟
      drive(move) { m.net = move ? { seen: true, follow: true, solo: () => false, view(q) { move(q, dt); S.locoAnim(q) } } : null },
      tick() {
        S.P.X = m.X + Math.sin(m.head) * o.dist
        S.P.Y = m.Y + Math.cos(m.head) * o.dist
        if (m.net) Object.assign(c, { agg: true, st: 'chase', cd: 99, introT: 0 })
        S.tick(dt)
        m.g.updateMatrixWorld(true)
        const feet = read(skin), q = legs.map((b) => b.quaternion.clone()), y = v.setFromMatrixPosition(hip.matrixWorld).y * 1000, x = (v.x - m.X) * 1000, z = (v.z + m.Y) * 1000 // 髖部相對戰鬥位置
        const r = { st: c.st, t: c.t, feet, slip: Math.max(0, ...feet.map((f) => f.mm || 0)), low: Math.min(...feet.map((f) => f.low)), turn: old ? Math.max(...q.map((x, i) => x.angleTo(old[i]) * 57.3)) : 0, dy: y0 === undefined ? 0 : y - y0, hop: y0 === undefined ? 0 : Math.hypot(x - x0, z - z0) }
        old = q
        y0 = y
        x0 = x
        z0 = z
        return r
      },
    }
    return await run(o)
  } finally { Math.random = random }
}
// 走、跑、停下、轉身輪流來
export const roam = (sp) => {
  const fast = sp === 'marsh' ? 2.5 : 4.2
  let t = 0
  return (o, dt) => {
    t += dt
    const u = t % 5, v = u < 1 ? 0 : u < 2.6 ? 1.5 : u < 4 ? fast : 0, was = o.v1 || 0
    o.v1 = was + Math.max(-9 * dt, Math.min(7 * dt, v - was))
    o.head += Math.sin(t * 1.3) * (u > 4 ? 2.4 : 0.7) * dt
    o.X += Math.sin(o.head) * o.v1 * dt
    o.Y += Math.cos(o.head) * o.v1 * dt
  }
}

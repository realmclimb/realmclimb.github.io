// 首領登場落地、上岸的單掌滑移（毫米）。量法和 docs/boss_close 相同：同一塊皮連兩格都在地面上下 25 毫米內，每掌至少三點取平均。
// node landing.mjs [lynx|marsh] [--frames]
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { stage, THREE as T } from '../stage.mjs'
import { motionV2 } from '../../../animation/motion_v2.mjs'

const root = new URL('../../../../', import.meta.url), text = (n) => fs.readFileSync(new URL(n, root), 'utf8')
const FEET = [['front', 'L'], ['front', 'R'], ['rear', 'L'], ['rear', 'R']].map(([a, s]) => new RegExp('^' + a + '(Toe|Foot|Horselink).*' + s + '(_|$)|^' + a + '(Toe|Foot|Horselink).*' + s + '$'))
export function meter(ground) {
  let last = null, feet, geoLast
  const p = new T.Vector3(), q = new T.Vector3()
  return (skin, cut) => {
    const geo = skin.geometry, { position, skinIndex, skinWeight } = geo.attributes, { bones, boneInverses } = skin.skeleton
    const morph = geo.morphAttributes.position?.[0], k = skin.morphTargetInfluences?.[0] || 0
    const nw = skinWeight.normalized ? (skinWeight.array instanceof Uint8Array ? 255 : 65535) : 1
    if (geoLast !== geo) {
      geoLast = geo
      feet = FEET.map(() => [])
      for (let i = 0; i < position.count; i++) {
        let b = 4 * i
        for (let j = b + 1; j < 4 * i + 4; j++) if (skinWeight.array[j] > skinWeight.array[b]) b = j
        const n = bones[skinIndex.array[b]].name, f = FEET.findIndex((re) => re.test(n))
        if (f >= 0) feet[f].push(i)
      }
    }
    const pal = bones.map((b, i) => new T.Matrix4().multiplyMatrices(b.matrixWorld, boneInverses[i])), now = new Map()
    let turn = 0
    const out = feet.map((ids) => {
      let s = 0, n = 0, low = Infinity
      for (const i of ids) {
        p.fromBufferAttribute(position, i)
        if (morph && k) p.addScaledVector(q.fromBufferAttribute(morph, i), k)
        p.applyMatrix4(skin.bindMatrix)
        let x = 0, y = 0, z = 0
        for (let j = 4 * i; j < 4 * i + 4; j++) {
          const w = skinWeight.array[j] / nw
          if (!w) continue
          q.copy(p).applyMatrix4(pal[skinIndex.array[j]])
          x += q.x * w; y += q.y * w; z += q.z * w
        }
        const h = y - ground(x, z), o = last?.get(i)
        low = Math.min(low, h)
        now.set(i, [x, z, h])
        if (!cut && o && Math.abs(h) < 0.025 && Math.abs(o[2]) < 0.025) (s += Math.hypot(x - o[0], z - o[1])), n++
      }
      return { mm: n >= 3 ? (s / n) * 1000 : null, low: low * 1000 }
    })
    last = now
    return out
  }
}
export async function lynxIntro({ rich = true, after = 60, side = 0, hz = 60, see } = {}) {
  let seed = 44
  const random = Math.random
  Math.random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  try {
    const S = await stage(), scene = new T.Scene(), motion = motionV2(T), show = motion.wildlife.show
    S.env.motion = motion
    motion.wildlife.show = (...a) => show(...a, { scene: () => scene, rich: () => rich, surface: () => 'grass' })
    const m = await S.spawn('lynx'), c = m.cb, skin = m.g.getObjectByProperty('isSkinnedMesh', true), read = meter(() => 0), rows = []
    m.look = { head: m.g.getObjectByName('head'), base: new T.Quaternion(), rot: new T.Quaternion(), parent: new T.Quaternion(), euler: new T.Euler() }
    Object.assign(c, { noRespawn: true, introT: 2.9, show: 'roar', showT: 0, cd: 99 })
    m.restFor = m.t = 999
    let old = null
    for (let i = 0; i < ((174 + after) * hz) / 60; i++) {
      const face = side ? side : m.head // side：玩家站在側面，登場時身體會轉過去
      S.P.X = m.X + Math.sin(face) * 9; S.P.Y = m.Y + Math.cos(face) * 9
      if (i >= 2.9 * hz) c.cd = 99
      S.tick(1 / hz)
      m.g.updateMatrixWorld(true)
      const feet = read(skin), q = skin.skeleton.bones.slice(1).map((b) => b.quaternion.clone())
      let turn = 0, who = ''
      if (old) q.forEach((x, k) => { const a = x.angleTo(old[k]) * 57.3; if (a > turn) (turn = a), (who = skin.skeleton.bones[k + 1].name) })
      old = q
      const pt = new T.Vector3().setFromMatrixPosition(m.g.getObjectByName('chest').matrixWorld)
      rows.push({ i, intro: c.introT, feet, turn, who, y: pt.y * 1000, root: m.g.position.toArray() })
      see?.(skin, rows.at(-1))
    }
    return rows
  } finally { Math.random = random }
}
// 照正式接法建一隻沼背獸。live：放進舞台的野獸清單，照常追人、出招
export async function marshMob(S, live = false) {
  const api = await import(new URL('dev/game/marsh_motion.mjs', root)), html = text('index.html'), at = html.indexOf('MOBCB.marsh=Object.assign')
  new Function('MOBCB', html.slice(at, html.indexOf('});', at) + 3))(S.MOBCB)
  const raw = JSON.parse(text('g/marsh.json'))
  delete raw.images; delete raw.textures; raw.materials = [{}]
  const ctx = { THREE: T, scene: new T.Scene(), SPEC: S.SPEC, MOBCB: S.MOBCB, prepModel: S.prepModel, gridH: () => 0, waterAt: () => -100, loadGLB: () => new Promise((ok, no) => new T.GLTFLoader().parse(JSON.stringify(raw), '', ok, no)), loadJSON: async (p) => JSON.parse(text(p)) }
  const marsh = await api.marshModel(ctx)
  if (!live) return { m: { ...marsh, marsh, sp: 'marsh' }, api, ctx }
  const { g, k, mix, acts, spec } = marsh
  S.MOBCB.marsh.moves = marsh.combat.moves
  const m = { g, mix, acts, spec, marsh, sp: 'marsh', X: 600, Y: 550, y: 0, hx: 600, hy: 550, rad: 8, head: 0, st: 'idle', t: 1, v: spec.v * k, r: Math.max(0.4, spec.len * 0.3), o: true, rig: null, hide: false }
  S.MOBS.push(m)
  S.mobInit(m)
  m.cb.noRespawn = 1
  S.mobAnim(m, m.cb.idle, 0.3)
  return { m, api, ctx }
}
// change(i)：第 i 格的潮位，用來測演出途中換潮
export async function marshShore(tide, see, change) {
  const S = await stage(), motion = motionV2(T), { m, api, ctx } = await marshMob(S)
  const { banks: a, site } = JSON.parse(text('dev/test/perf/marsh_ground.json'))
  // 擺放照遊戲用雙線性高度，量測照畫面上的三角地表
  const cell = (x, y) => { const i = (x - 665) / 2.5, j = (y - 662.5) / 2.5, u = Math.floor(i), v = Math.floor(j); return [u, v, i - u, j - v] }
  const gridH = (x, y) => { const [u, v, s, t] = cell(x, y); return (1 - t) * ((1 - s) * a[v][u] + s * a[v][u + 1]) + t * ((1 - s) * a[v + 1][u] + s * a[v + 1][u + 1]) }
  const seen = (x, y) => { const [u, v, s, t] = cell(x, y); return s + t <= 1 ? (1 - s - t) * a[v][u] + s * a[v][u + 1] + t * a[v + 1][u] : (s + t - 1) * a[v + 1][u + 1] + (1 - t) * a[v][u + 1] + (1 - s) * a[v + 1][u] }
  const level = (t) => site[['low', 'mid', 'high'].indexOf(t)][1]
  let w = level(tide)
  const actor = motion.wildlife.prepareShore(m, tide, () => api.riseActor({ THREE: T, scene: ctx.scene, gridH, waterAt: () => w }, m))
  const g = actor.g, read = meter((x, z) => seen(x + 600, 550 - z)), rows = [], skin = g.getObjectByProperty('isSkinnedMesh', true)
  let old = null
  for (let i = 0; i <= 120; i++) {
    if (change) w = level(change(i))
    actor.sample(i / 60)
    g.updateMatrixWorld(true)
    const feet = read(skin), q = skin.skeleton.bones.slice(1).map((b) => b.quaternion.clone())
    let turn = 0
    if (old) q.forEach((v, k) => (turn = Math.max(turn, v.angleTo(old[k]) * 57.3)))
    old = q
    rows.push({ i, feet, turn, y: g.position.y * 1000, root: g.position.toArray() })
    see?.(skin, rows.at(-1))
  }
  return rows
}
export const worst = (rows) => Math.max(0, ...rows.flatMap((r) => r.feet.map((f) => f.mm || 0)))
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const all = { 夜鉤猞登場: () => lynxIntro(), 夜鉤猞登場_低畫質: () => lynxIntro({ rich: false }), 夜鉤猞登場_玩家在側面: () => lynxIntro({ side: 1 }), 沼背獸上岸_低潮: () => marshShore('low'), 沼背獸上岸_中潮: () => marshShore('mid'), 沼背獸上岸_高潮: () => marshShore('high') }
  for (const [k, f] of Object.entries(all)) {
    if (process.argv[2] && !process.argv[2].startsWith('--') && !k.includes(process.argv[2])) continue
    const rows = await f(), l = rows.flatMap((r) => r.feet.map((f) => f.mm).filter((v) => v !== null))
    console.log(k, '最大', worst(rows).toFixed(1), '毫米，超過 30 的', l.filter((v) => v > 30).length, '筆／', l.length, '單格最大轉角', Math.max(...rows.map((r) => r.turn)).toFixed(1), '最低點', Math.min(...rows.flatMap((r) => r.feet.map((f) => f.low))).toFixed(0))
    if (process.argv.includes('--frames')) for (const r of rows) if (r.feet.some((f) => f.mm > 15)) console.log(' ', r.i, r.intro?.toFixed(2) ?? '', r.feet.map((f) => (f.mm === null ? '－' : f.mm.toFixed(0)) + '(' + f.low.toFixed(0) + ')').join(' '), '胸', r.y.toFixed(0), '轉', r.turn.toFixed(0), r.who || '')
  }
}

// 撲擊外形量測（製作人 12-22 17:22：「灰狼在撲擊的時候怎麼變那麼詭異」——整隻直立、脖子胸毛被往上拉長）。
// 整招逐格量：頸部與胸口蒙皮每條邊相對綁定姿勢的伸長倍率、軀幹仰角（髖到胸相對水平，前高為正；綁定姿勢的角度先扣掉）。
//   node map/dev/test/mob/leap_shape.mjs [--all]
import { stage, probe, THREE as T } from './stage.mjs'

export const LEAPS = [['wolf', 'wolf_bite', 4.6], ['wolf', 'wolf_leap', 8], ['lynx', 'tiger_lunge', 6], ['lynx', 'tiger_pounce', 10]]

export function shape(m, p) {
  const { skin, bones } = p,
    pos = skin.geometry.attributes.position,
    index = skin.geometry.index,
    near = (n) => /^(neck|chest|spine_0[34]|head$)/.test(n),
    nor = skin.geometry.attributes.normal,
    // 喉嚨、胸毛那一面：綁定姿勢下皮膚朝下或朝前（背上的鬃毛在低頭時本來就會攤開，不列入）
    under = (i) => nor.getY(i) / Math.hypot(nor.getX(i), nor.getY(i), nor.getZ(i)) < 0.1
  // 太短的邊（體長千分之八以下）一點點擠壓倍率就很大，肉眼看不到，不列入
  const box = new T.Box3().setFromBufferAttribute(pos).getSize(new T.Vector3()),
    min = 0.008 * Math.max(box.x, box.y, box.z)
  const a = new T.Vector3(), b = new T.Vector3(), edges = new Map()
  for (let i = 0; i < index.count; i += 3)
    for (const [u, v] of [[0, 1], [1, 2], [2, 0]]) {
      let x = index.getX(i + u), y = index.getX(i + v)
      if (x > y) [x, y] = [y, x]
      const k = x * pos.count + y
      if (edges.has(k) || !near(p.names[x]) || !near(p.names[y]) || !under(x) || !under(y)) continue
      const d = a.fromBufferAttribute(pos, x).distanceTo(b.fromBufferAttribute(pos, y))
      if (d > min) edges.set(k, [x, y, d])
    }
  const list = [...edges.values()],
    ids = [...new Set(list.flatMap((e) => [e[0], e[1]]))]
  const hips = bones.find((o) => o.name === 'hips'), chest = bones.find((o) => o.name === 'chest'), head = bones.find((o) => o.name === 'head')
  const bind = (o) => new T.Vector3().setFromMatrixPosition(skin.skeleton.boneInverses[bones.indexOf(o)].clone().invert())
  const angle = (h, c) => (Math.atan2(c.y - h.y, Math.hypot(c.x - h.x, c.z - h.z)) * 180) / Math.PI
  const level = angle(bind(hips), bind(chest)),
    scale = m.g.scale.x * m.g.children[0].scale.x
  let still = null
  // extra：再和站著不動時比。綁定姿勢頭朝前平伸，光是站著，喉嚨褶皺處的邊就已經拉到近兩倍；看得出「被拉長」的是超出站姿的部分
  return (stand = false) => {
    const at = new Map(ids.map((i) => [i, p.vertex(i)])),
      r = list.map(([x, y, d]) => at.get(x).distanceTo(at.get(y)) / d / scale)
    if (stand) still = r.slice()
    const extra = r.map((v, i) => v / Math.max(1, still?.[i] || 1)).sort((x, y) => x - y)
    let top = 0
    for (let i = 1; i < r.length; i++) if (r[i] > r[top]) top = i
    const s = r.slice().sort((x, y) => x - y)
    return {
      stretch: r[top], extra: extra[Math.floor(extra.length * 0.99)],
      // 整片：拉得最長的四分之一平均。單一條邊是下巴褶子裡的小三角，整片才是畫面上看到的「胸毛被拉長」
      wide: extra.slice(Math.floor(extra.length * 0.75)).reduce((x, v) => x + v, 0) / Math.ceil(extra.length * 0.25), p99: s[Math.floor(s.length * 0.99)], mid: s[s.length >> 1], on: p.names[list[top][0]],
      neck: angle(chest.getWorldPosition(new T.Vector3()), head.getWorldPosition(new T.Vector3())),
      // 臉的仰角：頭骨到口鼻。仰過頭從玩家這邊只看得到下巴
      face: angle(head.getWorldPosition(new T.Vector3()), p.read().at.snout),
      pitch: angle(hips.getWorldPosition(new T.Vector3()), chest.getWorldPosition(new T.Vector3())) - level,
    }
  }
}

export async function leap(sp, mv, dist, side = 0) {
  const S = await stage(), m = await S.spawn(sp), c = m.cb, read = shape(m, probe(m)), rows = []
  const aim = () => {
    S.P.X = m.X + Math.sin(m.head + side) * dist
    S.P.Y = m.Y + Math.cos(m.head + side) * dist
  }
  // 先站定量一次站姿，再出招
  S.env.window.RC_SAFE = true
  Object.assign(m, { st: 'idle', t: 99, restFor: 99 })
  for (let i = 0; i < 40; i++) (aim(), S.tick())
  const rest = read(true)
  S.env.window.RC_SAFE = false
  Object.assign(c, { agg: true, st: 'chase' })
  for (let i = 0; i < 10; i++) ((c.cd = 99), aim(), S.tick())
  S.start(m, mv)
  for (let i = 0; i < 150; i++) {
    c.cd = 99
    S.tick()
    if (c.st === 'chase') break
    rows.push({ i, st: c.st, t: c.t, hit: c.hitDone, ...read() })
  }
  return { rest, rows }
}

if (process.argv[1]?.endsWith('leap_shape.mjs'))
  for (const [sp, mv, d] of LEAPS) {
    const { rest, rows } = await leap(sp, mv, d),
      top = (k) => rows.reduce((x, y) => (y[k] > x[k] ? y : x)),
      s = top('stretch'), n = top('p99'), x = top('extra'), f = top('wide'), k = top('neck'), u = top('face'), q = top('pitch'), low = rows.reduce((x, y) => (y.pitch < x.pitch ? y : x))
    console.log(`${mv}｜站姿 伸長 ${rest.stretch.toFixed(2)}（99% ${rest.p99.toFixed(2)}）仰角 ${rest.pitch.toFixed(0)}°｜最大伸長 ${s.stretch.toFixed(2)} 第${s.i}格 ${s.st}${s.t.toFixed(2)} ${s.on}｜99% 伸長 ${n.p99.toFixed(2)} 第${n.i}格｜比站姿多拉長 ${x.extra.toFixed(2)} 第${x.i}格 ${x.st}${x.t.toFixed(2)}｜整片拉長 ${f.wide.toFixed(2)} 第${f.i}格 ${f.st}${f.t.toFixed(2)}｜頸最高 ${k.neck.toFixed(0)}° 第${k.i}格｜臉最仰 ${u.face.toFixed(0)}° 第${u.i}格｜軀幹最大仰角 ${q.pitch.toFixed(0)}° 第${q.i}格 ${q.st}${q.t.toFixed(2)}｜最低 ${low.pitch.toFixed(0)}° 第${low.i}格｜共 ${rows.length} 格`)
    if (process.argv.includes('--all')) for (const r of rows) console.log(r.i, r.st, r.t.toFixed(2), r.hit ? '判傷後' : '', r.stretch.toFixed(2), r.p99.toFixed(2), r.extra.toFixed(2), '整片', r.wide.toFixed(2), '頸', r.neck.toFixed(0), '軀幹', r.pitch.toFixed(0))
  }

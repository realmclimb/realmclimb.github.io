// 碰撞量測的共用底：載入正式擺放程式，收集玩家看得到的實體三角面（地圖座標），查「角色腳上某段高度內，最近的三角面有多遠」。
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { existsSync, readFileSync } from 'node:fs'
import { loadWorld } from '../../test/audit/world.mjs'

export const BAND = [.05, 1.70]   // 檢查腳上這一段
const here = path.dirname(fileURLToPath(import.meta.url))
export const MAP = path.join(here, '../../..')
export const MODELS = process.env.MODELS || path.join(MAP, 'm')

export async function open({ map = MAP, models = MODELS } = {}) {
  process.on('unhandledRejection', () => {})   // 離線不載入的模組
  const w = await loadWorld({ map, models })
  w.lib = await import(pathToFileURL(path.join(map, 'dev/render/cliff.mjs')).href)
  w.models = models
  w.plans = await w.cliffPlans(w.lib)
  const base = await import(pathToFileURL(path.join(map, 'dev/render/bridge_base.mjs')).href)
  w.base = { ...base, bump: base.relief(new Uint8Array(readFileSync(path.join(map, 'dev/render/bridge_stone.bin'))), 256, 130) }
  w.bridgeBars(base)
  return w
}

const coords = g => { const p = g.attributes.position, o = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { o[i * 3] = p.getX(i); o[i * 3 + 1] = p.getY(i); o[i * 3 + 2] = p.getZ(i) } return o }
const index = g => g.index ? g.index.array : Uint32Array.from({ length: g.attributes.position.count }, (_, i) => i)
export const seeded = (x, y) => { const s = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453; return s - Math.floor(s) }

// 每件東西一筆 {key,id,x,y}；三角面依序存 9 個數（X,Y,高）。只留角色碰得到的高度。only：只收這些模型
// box：只留這個範圍內的三角面，整張圖分塊量才不會吃光記憶體
export async function collect(w, { only, box = [0, 0, 1200, 1100], near: high = () => true } = {}) {
  const { THREE: T, scene } = w, items = [], tri = [], own = [], M = new T.Matrix4(), v = new T.Vector3(), cache = new Map()
  let buf = new Float32Array(9 * 200000), who = new Uint32Array(200000), n = 0
  // 一公尺格：附近能站的最低、最高處
  const hi = new Map()
  const range = (x, y) => {
    const k = Math.floor(x) * 4096 + Math.floor(y); let r = hi.get(k)
    if (!r) {
      let a = 1e9, b = -1e9
      for (const dx of [-1.2, .5, 2.2]) for (const dy of [-1.2, .5, 2.2]) { const X = Math.floor(x) + dx, Y = Math.floor(y) + dy, g = w.gridH(X, Y); a = Math.min(a, g); b = Math.max(b, g, w.walkTop(X, Y, 999), w.waterAt(X, Y) + .9) }
      hi.set(k, r = [a - .2, b + 2.6])
    }
    return r
  }
  const add = (key, p, ix, m, x, y, bend) => {
    if (only && !only(key, x, y)) return
    // 整件在範圍外就不展開頂點
    let bb = p.box; if (!bb) { bb = p.box = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9]; for (let i = 0; i < p.length; i++) { const k = i % 3; bb[k] = Math.min(bb[k], p[i]); bb[k + 3] = Math.max(bb[k + 3], p[i]) } }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; const slack = bend ? 12 : 0
    for (let k = 0; k < 8; k++) { v.set(bb[k & 1 ? 3 : 0], bb[k & 2 ? 4 : 1], bb[k & 4 ? 5 : 2]).applyMatrix4(m); x0 = Math.min(x0, v.x + 600); x1 = Math.max(x1, v.x + 600); y0 = Math.min(y0, 550 - v.z); y1 = Math.max(y1, 550 - v.z) }
    if (x1 + slack < box[0] || y1 + slack < box[1] || x0 - slack > box[2] || y0 - slack > box[3]) return
    const id = items.length, o = new Float32Array(p.length), from = n
    for (let i = 0; i < p.length; i += 3) { v.set(p[i], p[i + 1], p[i + 2]).applyMatrix4(m); if (bend) bend(v, p[i], p[i + 1], p[i + 2]); o[i] = v.x + 600; o[i + 1] = 550 - v.z; o[i + 2] = v.y }
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] * 3, b = ix[t + 1] * 3, c = ix[t + 2] * 3, lo = Math.min(o[a + 2], o[b + 2], o[c + 2]), top = Math.max(o[a + 2], o[b + 2], o[c + 2])
      const x0 = Math.min(o[a], o[b], o[c]), x1 = Math.max(o[a], o[b], o[c]), y0 = Math.min(o[a + 1], o[b + 1], o[c + 1]), y1 = Math.max(o[a + 1], o[b + 1], o[c + 1])
      if (!(x1 - x0 < 80 && y1 - y0 < 80 && top - lo < 200) || x1 < box[0] || y1 < box[1] || x0 > box[2] || y0 > box[3]) continue   // 山幕、天幕與壞座標
      let hit = false
      for (let i = x0; !hit; i = Math.min(x1, i + 1)) { for (let j = y0; !hit; j = Math.min(y1, j + 1)) { const r = range(i, j); if (lo < r[1] && top > r[0]) hit = true; if (j >= y1) break } if (i >= x1) break }
      if (!hit) continue
      if (n >= who.length) { const q = new Float32Array(buf.length * 2); q.set(buf); buf = q; const u = new Uint32Array(who.length * 2); u.set(who); who = u }
      buf.set([o[a], o[a + 1], o[a + 2], o[b], o[b + 1], o[b + 2], o[c], o[c + 1], o[c + 2]], n * 9); who[n++] = id
    }
    items.push({ key, id, x, y, n: n - from })
  }
  const geo = g => { let s = cache.get(g); if (!s) cache.set(g, s = [coords(g), index(g)]); return s }
  const mesh = (key, g, m, x, y, bend) => add(key, ...geo(g), m, x ?? m.elements[12] + 600, y ?? 550 - m.elements[14], bend)
  scene.updateMatrixWorld(true)
  const taken = new Set([...w.bridgeOld, ...w.rockLevels.map(r => r.near)]), got = new Map()
  // 高模讀完就丟，不進頁面的模型快取
  const fine = async n => {
    if (!got.has(n)) { const f = path.join(w.models, n + '.json'); if (existsSync(f)) { const r = (await globalThis.__w.model('m/' + n + '.json', readFileSync(f, 'utf8'))).scene; r.updateMatrixWorld(true); if (got.size > 6) got.clear(); got.set(n, r) } else got.set(n, null) }
    return got.get(n)
  }
  const seenRoot = new Set()
  for (const f of w.FOOT) {
    if (!f.tpl) continue
    f.root.traverse(o => taken.add(o))
    if (seenRoot.has(f.root)) continue   // 拱門兩隻腳各登記一筆，模型只有一個
    seenRoot.add(f.root)
    const X = f.root.position.x + 600, Y = 550 - f.root.position.z, S = f.tpl.userData.bb.getSize(new T.Vector3()), R = Math.hypot(S.x, S.z) / 2 * f.root.scale.x
    if (only && !only(f.asset, X, Y) || X + R < box[0] || Y + R < box[1] || X - R > box[2] || Y - R > box[3]) continue
    const mid = f.tpl.isObject3D ? f.tpl : await w.mdl(f.asset), bb = f.tpl.userData.bb
    // 走近看到的是高模
    const near = high(f.asset) && await fine(f.asset + 'n') || mid
    const off = new T.Matrix4().makeTranslation(-(bb.min.x + bb.max.x) / 2, -bb.min.y, -(bb.min.z + bb.max.z) / 2)
    near.updateMatrixWorld(true)
    near.traverse(o => { if (o.isMesh) mesh(f.asset || '?', o.geometry, M.copy(f.root.matrixWorld).multiply(off).multiply(o.matrixWorld), X, Y) })
  }
  for (const W of [w.WALLM, w.TOWERM, ...w.BRM]) {
    if (!W) continue
    const key = W === w.WALLM ? 'WL1' : W === w.TOWERM ? 'TW1' : W.ims[1].name || (W.ims[1].userData.loc.elements.every((e, i) => e === (i % 5 ? 0 : 1)) ? 'BR1' : 'DK1')
    for (const im of W.ims) taken.add(im)
    for (const s of W.segs) mesh(key, W.ims[0].geometry, M.multiplyMatrices(s.M, W.ims[0].userData.loc), s.X, s.Y)
  }
  const planted = new Set()
  for (const set of [...Object.values(w.s1M), ...Object.values(w.cvM)]) for (const o of Object.values(set)) if (o?.isMesh) planted.add(o)
  for (const o of [...Object.values(w.treeFar), ...Object.values(w.treeNear)]) planted.add(o)
  const batch = new Map()
  for (const { tpl } of w.batches) tpl.traverse(o => { if (o.isMesh) batch.set(o.geometry.index, tpl.userData.asset) })
  const src = new Map(w.scenerySets.map(s => [s.im, s.src])), rocks = new Map(w.rockLevels.map(r => [r.im, r.near?.geometry || r.high])), I = new T.Matrix4()   // 散石照近看的 RK1～3 量   // 散石照近看的 RK1～3 量
  const seen = o => { for (; o; o = o.parent) if (!o.visible) return false; return true }
  scene.traverse(o => {
    if (!o.isMesh || taken.has(o) || planted.has(o) || !seen(o)) return
    const g = o.geometry
    if (!g?.attributes?.position || o.material?.isShaderMaterial || o.material?.transparent) return
    if (o.isInstancedMesh) {
      const a = src.get(o) || o.instanceMatrix.array.slice(0, o.count * 16)
      if (g.attributes.position.count < 4 || a.length > 16 * 4000) return
      for (let i = 0; i < a.length / 16; i++) { I.fromArray(a, i * 16); mesh(rocks.has(o) ? 'rock' : batch.get(g.index) || o.name || '實例', rocks.get(o) || g, M.multiplyMatrices(o.matrixWorld, I)) }
    } else if (/^(Box|Cylinder|Cone)/.test(g.type) || o.name) mesh(o.name || g.type, g, o.matrixWorld)
    else { let p = o; while (p && !p.userData.asset) p = p.parent; if (p || o.parent !== scene) mesh(p?.userData.asset || '群組', g, o.matrixWorld) }
  })
  await cliffs(w, mesh)
  bases(w, mesh, box)
  return { items, V: buf.subarray(0, n * 9), who: who.subarray(0, n), n }
}

// 橋底的石砌橋台、引道與木排架：和頁面用同一個產生程式
function bases(w, mesh, box) {
  const T = w.THREE, C = new T.Matrix4().makeTranslation(0, 0, 0), wet = (x, y) => { const t = w.tide; w.setTide('high', true); const a = w.waterAt(x, y); w.setTide(t, true); return a > w.gridH(x, y) ? a : -1e9 }
  for (const p of w.BRPLAN) {
    if (p.at[0] + p.reach + 25 < box[0] || p.at[0] - p.reach - 25 > box[2] || p.at[1] + p.reach + 25 < box[1] || p.at[1] - p.reach - 25 > box[3]) continue
    p.made ??= w.base.assemble(p, w.base.bump, { ground: w.gridH, wet, fine: true })
    for (const [k, s] of [['橋底石牆', p.made.stone], ['橋底木架', p.made.timber]]) if (s.idx.length) {
      p[k] ??= (() => { const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(new Float32Array(s.pos), 3)); g.setIndex(new T.BufferAttribute(new Uint32Array(s.idx), 1)); return g })()
      mesh(k, p[k], C, p.at[0], p.at[1])
    }
  }
}

// 惠斯崖（著色器會把岩塊貼到崖面上，照同一條式子算）、界門谷
async function cliffs(w, mesh) {
  const T = w.THREE, plans = w.plans, sc = await w.mdl('CW1')
  let me; sc.updateMatrixWorld(true); sc.traverse(o => { if (o.isMesh && !me) me = o })
  const g = new T.BufferGeometry(); g.setAttribute('position', new T.BufferAttribute(coords(me.geometry), 3)); g.setIndex(me.geometry.index); g.applyMatrix4(me.matrixWorld)
  g.computeBoundingBox(); const size = g.boundingBox.getSize(new T.Vector3()); g.center().scale(1 / size.x, 1 / size.y, 1 / size.z)
  const unit = async n => { const r = await w.mdl(n), o = new T.BufferGeometry(); let k; r.updateMatrixWorld(true); r.traverse(c => { if (c.isMesh && !k) k = c }); o.setAttribute('position', new T.BufferAttribute(coords(k.geometry), 3)); o.setIndex(k.geometry.index); o.applyMatrix4(k.matrixWorld); o.computeBoundingBox(); const z = o.boundingBox.getSize(new T.Vector3()); return o.center().scale(1 / z.x, 1 / z.y, 1 / z.z) }
  const M = new T.Matrix4(), q = new T.Quaternion(), e = new T.Euler(0, 0, 0, 'YXZ'), F = plans.cliffs.field
  const mix = (a, b, t) => a + (b - a) * t, ss = (a, b, t) => { t = Math.max(0, Math.min(1, (t - a) / (b - a))); return t * t * (3 - 2 * t) }
  const field = (px, py) => {   // 線性取樣，邊緣夾住
    const fx = Math.max(0, Math.min(F.width - 1.001, (px + 330) * 2)), fy = Math.max(0, Math.min(F.height - 1.001, py * 2)), i = fx | 0, j = fy | 0, a = fx - i, b = fy - j, at = (u, v, c) => F.data[((j + v) * F.width + i + u) * 4 + c]
    return [0, 1, 2, 3].map(c => mix(mix(at(0, 0, c), at(1, 0, c), a), mix(at(0, 1, c), at(1, 1, c), a), b) / 255)
  }
  // 崖腳：每塊最低 4% 收進山體裡（cliffFoot），往上漸漸回到原位
  const anchor = y => 1 - ss(-.46, -.32, y), feet = s => s.foot ??= w.lib.cliffFoot(s, w), I = new T.Matrix4(), t = new T.Vector3()
  const foot = (s, p, m, x, y) => { const k = anchor(y); if (!k) return; t.copy(p).applyMatrix4(I.copy(m).invert()); const f = feet(s); t.set(mix(t.x, x, k), mix(t.y, f[0], k), mix(t.z, f[1], k)); p.copy(t).applyMatrix4(m) }
  for (const s of plans.cliffs.slots) {
    M.makeScale(s.w * (s.mirror ? -1 : 1), s.h, s.depth).setPosition(s.x - 600, s.z, 550 - s.y)
    mesh('惠斯崖', g, M, s.x, s.y, (p, lx, ly) => {
      const x = p.x, y = p.y
      p.x += .55 * Math.sin(y * .27 + x * .09) + .24 * Math.sin(y * .51 - x * .22); p.y += 1.25 * Math.sin(x * .206 + y * .115) + .65 * Math.sin(x * .411 - y * .223) + .42 * Math.cos(x * .62)
      const f = field(p.x, p.y), qx = p.x, qy = p.y
      p.y += Math.min(0, f[3] * 127.5 - p.y)
      const ground = -300 - (f[0] * 256 + f[1]) * (255 / 512)
      let inset = mix(2.6, -1.05 + .19 * Math.sin(qx * .49 - qy * .28) + .21 * Math.cos(qx * .32 + qy * .42), ss(0, .8, f[2]))
      const rise = ss(20, 36, qy), wa = qx * .113 + Math.sin(qy * .055 + qx * .021) * 1.4, wb = qx * .047 + 1.7 + qy * .018
      const fold = (2.3 * (.5 + .5 * Math.sin(wa)) + 3.1 * (.5 + .5 * Math.sin(wb))) * rise
      inset -= w.lib.ropeFold ? w.lib.ropeFold(fold, qx + 600, qy) : fold
      p.z += ground - inset - (550 - s.y)
      foot(s, p, M, lx, ly)
    })
  }
  const far = plans.valley.slots.some(s => s.farOnly) && await unit('CW1f')   // 谷口有幾塊只畫遠模
  for (const s of plans.valley.slots) {
    e.set(-s.lean, (s.yaw ?? -s.side * Math.PI / 2) + s.turn, 0)
    M.compose(new T.Vector3(s.x - 600, s.z, 550 - s.y), q.setFromEuler(e), new T.Vector3(s.w * (s.mirror ? -1 : 1), s.h, s.depth))
    mesh('界門谷岩壁', s.farOnly ? far : g, M, s.x, s.y, (p, lx, ly) => foot(s, p, M, lx, ly))
  }
  // 谷口半埋的散石（cliff.mjs 的 talus，同一條擺放式）
  const rk = {}
  for (const s of w.lib.talusPlan?.() || []) { rk[s.rk] ??= await unit('RK' + s.rk); M.compose(new T.Vector3(s.x - 600, s.z, 550 - s.y), q.setFromEuler(e.set(-s.lean, s.a, 0)), new T.Vector3(s.w, s.h, s.depth)); mesh('谷口散石', rk[s.rk], M, s.x, s.y) }
}

// 空間索引：25 公分一格
export class Near {
  constructor({ V, who, n, items }) {
    this.V = V; this.who = who; this.items = items; this.C = .25; this.NX = 4880; this.NY = 4480
    const { C, NX, NY } = this, count = new Uint32Array(NX * NY + 1), box = t => { const i = t * 9, k = a => Math.min(V[i + a], V[i + a + 3], V[i + a + 6]), m = a => Math.max(V[i + a], V[i + a + 3], V[i + a + 6]); return [Math.max(0, Math.floor(k(0) / C)), Math.min(NX - 1, Math.floor(m(0) / C)), Math.max(0, Math.floor(k(1) / C)), Math.min(NY - 1, Math.floor(m(1) / C))] }
    for (let t = 0; t < n; t++) { const [a, b, c, d] = box(t); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) count[j * NX + i + 1]++ }
    for (let k = 1; k < count.length; k++) count[k] += count[k - 1]
    this.start = count; const at = count.slice(), list = this.list = new Uint32Array(count[count.length - 1])
    for (let t = 0; t < n; t++) { const [a, b, c, d] = box(t); for (let j = c; j <= d; j++) for (let i = a; i <= b; i++) list[at[j * NX + i]++] = t }
    this.mark = new Uint32Array(n); this.stamp = 0; this.P = new Float64Array(24); this.Q = new Float64Array(24)
  }
  // 平面上到 h+lo～h+hi 這段三角面的最近距離；R 以外不找。結果的 item 放在 this.hit
  dist(x, y, h, R = 2.5, lo = BAND[0], hi = BAND[1]) {
    const { C, NX, NY, V, who, start, list, mark } = this, st = ++this.stamp, z0 = h + lo, z1 = h + hi, ci = Math.floor(x / C), cj = Math.floor(y / C)
    let best = R, hit = -1
    for (let ring = 0; ring <= Math.ceil(best / C); ring++) for (let j = Math.max(0, cj - ring); j <= Math.min(NY - 1, cj + ring); j++) for (let i = ci - ring; i <= ci + ring; i += Math.abs(j - cj) === ring || !ring ? 1 : 2 * ring) {
      if (i < 0 || i >= NX) continue
      for (let k = start[j * NX + i]; k < start[j * NX + i + 1]; k++) {
        const t = list[k]; if (mark[t] === st) continue; mark[t] = st
        const o = t * 9, a = V[o + 2], b = V[o + 5], c = V[o + 8]
        if (a < z0 && b < z0 && c < z0 || a > z1 && b > z1 && c > z1) continue
        // 外框就比目前最近的還遠，不必細算
        const x0 = V[o], x1 = V[o + 3], x2 = V[o + 6], y0 = V[o + 1], y1 = V[o + 4], y2 = V[o + 7]
        const ex = Math.max(Math.min(x0, x1, x2) - x, x - Math.max(x0, x1, x2), 0), ey = Math.max(Math.min(y0, y1, y2) - y, y - Math.max(y0, y1, y2), 0)
        if (ex * ex + ey * ey >= best * best) continue
        const d = this.clip(o, x, y, z0, z1)
        if (d < best) { best = d; hit = t; if (!d) { this.hit = who[t]; this.top = Math.max(a, b, c); return 0 } }
      }
    }
    this.hit = hit < 0 ? -1 : who[hit]; if (hit >= 0) this.top = Math.max(V[hit * 9 + 2], V[hit * 9 + 5], V[hit * 9 + 8]); return best
  }
  clip(o, x, y, z0, z1) {
    const V = this.V; let P = this.P, Q = this.Q, n = 3
    for (let i = 0; i < 9; i++) P[i] = V[o + i]
    for (const [z, s] of [[z0, 1], [z1, -1]]) {
      let m = 0
      for (let i = 0; i < n; i++) {
        const a = i * 3, b = (i + 1) % n * 3, da = (P[a + 2] - z) * s, db = (P[b + 2] - z) * s
        if (da >= 0) { Q[m * 3] = P[a]; Q[m * 3 + 1] = P[a + 1]; Q[m * 3 + 2] = P[a + 2]; m++ }
        if (da >= 0 !== db >= 0) { const u = da / (da - db); for (let k = 0; k < 3; k++) Q[m * 3 + k] = P[a + k] + (P[b + k] - P[a + k]) * u; m++ }
      }
      [P, Q] = [Q, P]; n = m; if (!n) return Infinity
    }
    let best = Infinity, pos = 0, neg = 0
    for (let i = 0; i < n; i++) {
      const a = i * 3, b = (i + 1) % n * 3, ex = P[b] - P[a], ey = P[b + 1] - P[a + 1], dx = x - P[a], dy = y - P[a + 1], l = ex * ex + ey * ey, u = l ? Math.max(0, Math.min(1, (dx * ex + dy * ey) / l)) : 0
      best = Math.min(best, Math.hypot(dx - ex * u, dy - ey * u)); const cr = ex * dy - ey * dx; if (cr > 1e-12) pos++; else if (cr < -1e-12) neg++
    }
    return pos && neg || !(pos + neg) ? best : 0
  }
}

// 擋住角色的是哪些碰撞（和 blocked 同一套條件，另外回報是誰）
export function blockers(w, X, Y, y) {
  const out = [], PR = w.PR, list = w.COLS.get(Math.floor(X / w.CELL) * 1000 + Math.floor(Y / w.CELL)) || []
  if (w.pinHit?.(X, Y, y) > 0) out.push({ site: '細點', x: X, y: Y, top: 99, circle: 1, r: 0 })
  for (const c of list) {
    if (c.tree) { if (w.treeHit(c, X, Y, y)) out.push(c); continue }
    if (c.mesh) { if ([[0, 0], ...(c.pins ? [] : w.MCOFF)].some(([a, b]) => w.mcolBlocks(c, X + a, Y + b, y))) out.push(c); continue }
    if (y >= c.top - .3 || c.bot !== undefined && y + 1.7 < c.bot) continue
    const dx = X - c.x, dy = Y - c.y
    if (c.circle ? Math.hypot(dx, dy) < c.r + PR : Math.abs(dx * c.c + dy * c.s) < c.hl + PR && Math.abs(-dx * c.s + dy * c.c) < c.hw + PR) out.push(c)
  }
  return out
}

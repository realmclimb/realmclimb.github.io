// sink.py 的 Flesh（node 版）：一格的骨架與武器 → 武器插進身體幾毫米；另加手臂（手、前臂、上臂）插進軀幹、頭、腿幾毫米。
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { touch } from './touch.mjs'
// 矩陣一律 16 格、直行優先（與 three 相同）
export const mul = (a, b) => { const o = new Float64Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) o[4 * c + r] = a[r] * b[4 * c] + a[4 + r] * b[4 * c + 1] + a[8 + r] * b[4 * c + 2] + a[12 + r] * b[4 * c + 3]; return o }
export const inv = (m) => { const [a, b, c, , d, e, f, , g, h, i, , x, y, z] = m, A = e * i - f * h, B = f * g - d * i, C = d * h - e * g, D = 1 / (a * A + b * B + c * C), o = [A * D, (c * h - b * i) * D, (b * f - c * e) * D, 0, B * D, (a * i - c * g) * D, (c * d - a * f) * D, 0, C * D, (b * g - a * h) * D, (a * e - b * d) * D, 0]; return Float64Array.from([...o, -(o[0] * x + o[4] * y + o[8] * z), -(o[1] * x + o[5] * y + o[9] * z), -(o[2] * x + o[6] * y + o[10] * z), 1]) }
export const unit = (m) => { const o = Float64Array.from(m); for (let c = 0; c < 3; c++) { const l = Math.hypot(o[4 * c], o[4 * c + 1], o[4 * c + 2]); for (let r = 0; r < 3; r++) o[4 * c + r] /= l } return o }
export const move = (v, m) => { const o = new Float64Array(v.length); for (let i = 0; i < v.length; i += 3) for (let r = 0; r < 3; r++) o[i + r] = m[r] * v[i] + m[4 + r] * v[i + 1] + m[8 + r] * v[i + 2] + m[12 + r]; return o }
export const angle = (a, b) => { let t = 0; for (let c = 0; c < 3; c++) for (let r = 0; r < 3; r++) t += a[4 * c + r] * b[4 * c + r]; return (Math.acos(Math.max(-1, Math.min(1, (t - 1) / 2))) * 180) / Math.PI }
const bare = (b) => b.replace('mixamorig', ''), PARTS = ['身體', '左臂', '右臂', '左掌', '右掌', '腿'], PALM = [0.046, 0.084, -0.017]
export const LIMBS = [['左手', /^LeftHand/], ['左前臂', /^LeftForeArm$/], ['左上臂', /^LeftArm$/], ['右手', /^RightHand/], ['右前臂', /^RightForeArm$/], ['右上臂', /^RightArm$/]], SITES = ['軀幹', '頭', '腿']
const pick = (T, ok) => { const o = []; for (let t = 0; t < T.length; t += 3) if (ok(t / 3)) o.push(T[t], T[t + 1], T[t + 2]); return Int32Array.from(o) }
export class Flesh {
  constructor(src, name, names) {
    this.long = name[0] === 'g'; this.names = names; const ix = Object.fromEntries(names.map((b, i) => [b, i])), d = JSON.parse(gunzipSync(readFileSync(`${src}/${name}.json.gz`))); this.H = ix.Head; this.cloak = []; this.head = []; this.gun = {}; this.cache = {}
    for (const m of [...d.meshes, ...d.cloak]) {
      const f = Int32Array.from(m.idx)
      if (m.si) {
        const v = move(m.pos, m.bind), n = v.length / 3, w = Float64Array.from(m.sw), nm = m.bones.map(bare); for (let i = 0; i < n; i++) { const s = Math.max(1e-9, w[4 * i] + w[4 * i + 1] + w[4 * i + 2] + w[4 * i + 3]); for (let k = 0; k < 4; k++) w[4 * i + k] /= s }
        const e = { v, si: Int32Array.from(m.si), w, bones: nm.map((x) => ix[x]), inv: m.inv.map((i) => inv(unit(inv(i)))), f }; if (m.name !== 'Mesh_0') { this.cloak.push(e); continue }
        this.body = e; const part = (n) => (n.includes('LeftHand') ? 3 : n.includes('RightHand') ? 4 : /Leg|Foot|Toe/.test(n) ? 5 : n === 'LeftArm' || n === 'LeftForeArm' ? 1 : n === 'RightArm' || n === 'RightForeArm' ? 2 : 0), kind = nm.map(part), top = Array.from({ length: n }, (_, i) => { let b = 0; for (let k = 1; k < 4; k++) if (w[4 * i + k] > w[4 * i + b]) b = k; return e.si[4 * i + b] }), tag = top.map((b) => kind[b])
        this.tag = Int32Array.from({ length: f.length / 3 }, (_, t) => { const [a, b, c] = [tag[f[3 * t]], tag[f[3 * t + 1]], tag[f[3 * t + 2]]]; return b === c ? b : a })
        // 手臂六塊：上臂只留幾乎只跟手臂骨走的皮，避開肩膀本來就連著的地方
        const arm = nm.map((n) => /^(Left|Right)(Hand|ForeArm$|Arm$)/.test(n)), other = Array.from({ length: n }, (_, i) => { let s = 0; for (let k = 0; k < 4; k++) if (!arm[e.si[4 * i + k]]) s += w[4 * i + k]; return s }), limb = top.map((b, i) => { const k = LIMBS.findIndex(([, r]) => r.test(nm[b])); return k % 3 === 2 && other[i] >= 0.02 ? -1 : k })
        this.limb = LIMBS.map((_, k) => { const T = pick(f, (t) => limb[f[3 * t]] === k && limb[f[3 * t + 1]] === k && limb[f[3 * t + 2]] === k), at = [...new Set(T)], to = new Map(at.map((v, i) => [v, i])); return { at, T: T.map((v) => to.get(v)) } })
        const keep = []; for (let t = 0; t < this.tag.length; t++) if (this.tag[t] === 0 || this.tag[t] === 5) keep.push(t)
        this.rest = Int32Array.from(keep.flatMap((t) => [f[3 * t], f[3 * t + 1], f[3 * t + 2]])); this.site = Int32Array.from(keep.map((t) => (this.tag[t] === 5 ? 2 : nm[top[f[3 * t + 1]]].startsWith('Head') ? 1 : 0)))
      } else {
        const v = move(m.pos, m.local); if ((m.parent || '').includes('Head')) this.head.push([v, f])
        else if ((m.parent || '').startsWith('trial-') && m.name !== 'shieldStrap') { const k = m.parent.slice(6), a = (this.gun[k] ??= { v: [], t: [] }), n = a.v.length / 3; for (const x of v) a.v.push(x); for (const x of f) a.t.push(x + n) }
      }
    }
    for (const g of Object.values(this.gun)) {      // 表面取樣點：頂點＋長邊每 2 公分一點，8 毫米一格去重
      const v = g.v, E = new Map(), out = []; for (let t = 0; t < g.t.length; t += 3) for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) { const x = Math.min(g.t[t + a], g.t[t + b]), y = Math.max(g.t[t + a], g.t[t + b]); E.set(x * 1e6 + y, [x, y]) }
      for (let i = 0; i < v.length; i += 3) out.push([v[i], v[i + 1], v[i + 2]])
      for (const [, [a, b]] of [...E].sort((p, q) => p[0] - q[0])) { const l = Math.hypot(v[3 * a] - v[3 * b], v[3 * a + 1] - v[3 * b + 1], v[3 * a + 2] - v[3 * b + 2]); if (l > 0.02) { const n = Math.floor(l / 0.02) + 1; for (let i = 1; i < n; i++) { const u = i / n; out.push([0, 1, 2].map((k) => v[3 * a + k] * (1 - u) + v[3 * b + k] * u)) } } }
      const s = new Map(); for (const p of out) { const k = p.map((x) => Math.round(x / 0.008)).join(); if (!s.has(k)) s.set(k, p) } g.v = Float64Array.from(v); g.t = Int32Array.from(g.t); g.s = Float64Array.from([...s.values()].flat()); g.zero = new Int32Array(g.t.length / 3)
    }
  }
  bend(e, W) { const A = e.bones.map((b, i) => mul(W[b], e.inv[i])), n = e.v.length / 3, o = new Float64Array(3 * n); for (let i = 0; i < n; i++) { const x = e.v[3 * i], y = e.v[3 * i + 1], z = e.v[3 * i + 2]; for (let k = 0; k < 4; k++) { const w = e.w[4 * i + k]; if (!w) continue; const m = A[e.si[4 * i + k]]; for (let r = 0; r < 3; r++) o[3 * i + r] += w * (m[r] * x + m[4 + r] * y + m[8 + r] * z + m[12 + r]) } } return o }
  grips(W, iv, S) {
    const out = {}; for (const [k, h, x] of [[3, 'LeftHand', 1], [4, 'RightHand', -1]]) { const p = move([PALM[0] * x, PALM[1], PALM[2]], mul(iv, W[this.names.indexOf(h)])); if (Math.hypot(p[0], p[1]) < 0.05 && p[2] < 0.06 && p[2] > -0.3) out[k] = { p, on: (a, i) => (Math.abs(a[i + 2] - p[2]) < 0.075 || (this.long && a[i + 2] < 0.11)) && Math.hypot(a[i], a[i + 1]) < 0.062 } } return out
  }
  /** W 每根骨頭（已 unit）、G {武器: 矩陣或 null} → {'部位': [毫米, 對數]}（多把武器取最深） */
  measure(W, G, hair = true, B = this.bend(this.body, W)) {
    const out = {}, T = this.body.f, put = (k, d, c, sum) => { const a = out[k] || [0, 0]; out[k] = [Math.max(a[0], d), sum ? a[1] + c : Math.max(a[1], c)] }, soft = hair ? [...this.head.map(([v, t]) => ['頭髮', move(v, W[this.H]), t]), ...this.cloak.map((e) => ['披肩', this.bend(e, W), e.f])] : []
    for (const [g, gun] of Object.entries(this.gun)) {
      if (!G[g]) continue; const iv = inv(G[g]), V = move(B, iv), own = this.grips(W, iv), skip = [0, 1, 2, 3, 4, 5].map((k) => +!!own[k]), { c, d, tip } = touch(V, T, this.tag, 6, gun.v, gun.t, gun.s, skip)
      for (const k of Object.keys(own)) { const p = own[k].p[2], far = (i) => { const z = V[3 * i + 2]; return (Math.abs(z - p) > 0.075 && !(this.long && z < 0.11)) || Math.hypot(V[3 * i], V[3 * i + 1]) > 0.062 }, X = pick(T, (t) => this.tag[t] === +k && (far(T[3 * t]) || far(T[3 * t + 1]) || far(T[3 * t + 2]))); if (X.length && touch(V, X, new Int32Array(X.length / 3).fill(+k), 6, gun.v, gun.t, []).c[k]) c[k] = 1 }
      for (let k = 0; k < 6; k++) {
        if (!c[k]) continue
        if (own[k]) { const s = []; for (let i = 0; i < gun.s.length; i += 3) if (!own[k].on(gun.s, i)) s.push(gun.s[i], gun.s[i + 1], gun.s[i + 2]); const r = touch(V, T, this.tag, 6, gun.v, gun.t, s, [0, 1, 2, 3, 4, 5].map((q) => +(q !== k))); d[k] = r.d[k]; for (let i = 0; i < 3; i++) tip[3 * k + i] = r.tip[3 * k + i] }
        if ((k === 1 || k === 2) && own[k + 2] && Math.hypot(...[0, 1, 2].map((i) => tip[3 * k + i] - own[k + 2].p[i])) < 0.13) continue
        if (d[k] > 0) put(PARTS[k], d[k] * 1000, c[k])
      }
      for (const [k, v, t] of soft) { const r = touch(move(v, iv), t, new Int32Array(t.length / 3), 1, gun.v, gun.t, gun.s); if (r.c[0]) put(k, r.d[0] * 1000, r.c[0], true) }
      for (const [h, o] of Object.entries(this.gun)) if (h > g && G[h]) { const r = touch(move(o.v, mul(iv, G[h])), o.t, o.zero, 1, gun.v, gun.t, gun.s); if (r.c[0]) put('另一把', r.d[0] * 1000, r.c[0]) }
    }
    return out
  }
  /** 手臂對身體：{'左前臂→腿': [毫米, 對數]}。對象是去掉兩臂的皮；直接在世界座標算 */
  arms(W, B = this.bend(this.body, W)) {
    const out = {}; for (let k = 0; k < 6; k++) { const { at, T } = this.limb[k], P = new Float64Array(at.length * 3); at.forEach((v, i) => { P[3 * i] = B[3 * v]; P[3 * i + 1] = B[3 * v + 1]; P[3 * i + 2] = B[3 * v + 2] }); const r = touch(B, this.rest, this.site, 3, P, T, P); for (let s = 0; s < 3; s++) if (r.c[s]) out[`${LIMBS[k][0]}→${SITES[s]}`] = [r.d[s] * 1000, r.c[s]] } return out
  }
}

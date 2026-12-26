// 重做碰撞表：把 index.html 的 SOLID 表裡指定的幾件拿掉，從正式模型的三角面重新產生，再寫回去。
// 用法：MODELS=<模型資料夾> node map/dev/tools/collide/build.mjs FL5,L6G [--reach 走遍結果.bin] [--dry]；散石外形點：build.mjs ROCK
// 量測後還剩的單點：build.mjs SPOT --from 量測結果.json，在陷進去的位置各放一個小擋塊，接在 SOLID.SPOT 後面
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { open, collect, Near, MAP } from './solid.mjs'
import { reach } from './reach.mjs'
import { field, boxes, outside, plugs, prune, without, insert, hollow, rims } from './gen.mjs'

// box＝範圍，key＝哪些模型，skip＝這些位置不算（水門走道兩側另有整條直的護欄），slab＝上下可能有另一層人走（盒子只擋自己這一層）
export const SITES = {
  FL5: { box: [720, 445, 750, 485], key: k => k === 'FL5' },
  L6G: { box: [885, 1070, 965, 1099], key: k => /^L6[GDE]$/.test(k) },
  WG: { box: [598, 580, 706, 604], key: k => /^WG/.test(k), opt: { slab: true }, skip: (x, y, h) => h > 7 && Math.abs(y - 592) < 1.6 },
  VAL: { box: [762, 915, 1092, 1099], key: k => /界門谷岩壁|惠斯崖/.test(k), opt: { slab: true }, plug: 1 },
  CLF: { box: [262, 820, 520, 975], key: k => /界門谷岩壁|惠斯崖/.test(k), opt: { slab: true }, plug: 1 },
  CLG: { box: [512, 820, 770, 975], key: k => /界門谷岩壁|惠斯崖/.test(k), opt: { slab: true, tol: .13 }, plug: 1 },
}
// 只重做一塊：keep 範圍裡崖壁各表（VAL、CL 開頭）的舊盒子一起清掉。VALF 是谷口到葛雷高地的山路（12-26 順成緩坡、換過岩塊），CLR 是惠斯崖攀繩點（12-26 補滿、繩後壓平）
SITES.CLR = { box: [422, 880, 488, 936], keep: [434, 894, 476, 922], key: k => /界門谷岩壁|惠斯崖|谷口散石/.test(k), opt: { slab: true, tol: .13 }, plug: 1 }
const CLIFFS = /^(VAL|CL[A-G])$/
SITES.VALF = { box: [756, 922, 888, 1032], keep: [768, 934, 872, 1020], key: k => /界門谷岩壁|惠斯崖|谷口散石/.test(k), opt: { slab: true, tol: .13 }, plug: 1 }
const inKeep = (S, q) => q.x > S.keep[0] && q.x < S.keep[2] && q.y > S.keep[1] && q.y < S.keep[3]
// 岩殼後面的空洞，放在崖面盒子之後做；四塊分開量才不會吃光記憶體
for (const [n, b] of Object.entries({ CLA: [262, 820, 520, 975], CLB: [520, 820, 765, 975], CLC: [765, 900, 940, 1099], CLD: [940, 900, 1092, 1099] })) SITES[n] = { box: b, key: k => /界門谷岩壁|惠斯崖|谷口散石/.test(k), hollow: 1, ray: n < 'CLC' }   // 界門谷兩側都是岩壁，看下坡方向會把對面的牆當成殼，封住山徑
// 巨倒木：a 同 index.html 的 LOGS。站在樹幹上的人不能被側面的盒子擋住，頂面壓在走面下
const log = (g, y0, y1) => {
  const c = Math.cos(g.a), s = Math.sin(g.a), top = (x, y) => g.h + g.k * Math.max(-20.2, Math.min(20.2, (x - g.x) * c + (y - g.y) * s))
  return { box: [g.x - 27, y0, g.x + 27, y1], key: (k, x, y) => k === 'LOG1' && Math.abs(y - g.y) < 9, opt: { slab: true, deep: 1.2 }, fix: q => { const t = top(q.x, q.y); if (q.h0 < t - .9) q.top = Math.min(q.top, t - .22) },
    fill: w => { const o = []; { const u = -21.6, x = g.x + u * c, y = g.y + u * s, t = top(x, y); o.push({ x, y, ang: g.a, hl: 1, hw: 2, top: t + 2, bot: t - .5, h0: t, h1: t }) }   // 翹起的根盤擋住樹幹盡頭
      for (let u = -20.5; u < 20; u++) for (const v of [-1.2, -.6, 0, .6, 1.2]) { const at = d => [g.x + (u + d) * c - v * s, g.y + (u + d) * s + v * c], [x, y] = at(0), t = top(x, y), under = t - (3.8 - (u + 20) / 40 * .65) * .92 + v * v * .35
      if (under - Math.max(w.gridH(...at(-.4)), w.gridH(...at(.4))) < 1.8) o.push({ x, y, ang: g.a, hl: .5, hw: .3, top: t - .22, bot: Math.max(under - .3, w.gridH(x, y) + .5), h0: t - 3, h1: t - 3 }) } return o } }
}
SITES.LOGA = log({ x: 433, y: 710, a: -.175, h: 19.58, k: .0359 }, 700, 721)
SITES.LOGB = log({ x: 441, y: 765, a: Math.PI, h: 19.39, k: .0256 }, 757, 773)
// 沉船：只圍水裡的船身，甲板和船舷在 index.html
SITES.D95 = { box: [605, 730, 631, 754], key: k => k === 'D95', opt: { slab: true, deep: 1.2 }, skip: (x, y, h) => h > 2.99, fix: q => { const u = (q.x - 618) * Math.cos(.5) + (q.y - 742) * Math.sin(.5); q.top = Math.min(q.top, .06 + (u > -2.2 ? 3.4 : 3.4 + (-2.2 - u) * .3)) } }
const HEAD = 'const SOLID='
export function readTable(html) { const l = html.split('\n').find(q => q.startsWith(HEAD)); return JSON.parse(l.slice(HEAD.length).replace(/;?\s*$/, '')) }
export const inside = (nodes, [x0, y0, x1, y1], skip = () => false) => { const o = []; for (let i = 0; i < nodes.length; i += 4) if (nodes[i] >= x0 && nodes[i] <= x1 && nodes[i + 1] >= y0 && nodes[i + 1] <= y1 && !skip(nodes[i], nodes[i + 1], nodes[i + 2])) o.push(nodes[i], nodes[i + 1], nodes[i + 2], nodes[i + 3]); return o }

// 產生一件：回傳碰撞盒，並已放進 w 的碰撞格
export async function make(w, name, all) {
  const S = SITES[name], B = S.box
  without(w, c => c.site === name || S.keep && CLIFFS.test(c.site) && inKeep(S, c))
  if (S.keep) { const a = inside(all, B), seeds = []; for (let i = 0; i < a.length; i += 4) seeds.push([a[i], a[i + 1], a[i + 2], a[i + 3] & 1]); all = reach(w, { seeds, box: B }) }
  if (S.hollow) {
    const soup = await collect(w, { box: [B[0] - 3, B[1] - 3, B[2] + 3, B[3] + 3], only: S.key }), near = new Near(soup), list = [], a = inside(all, B), seeds = []
    for (let i = 0; i < a.length; i += 4) seeds.push([a[i], a[i + 1], a[i + 2], a[i + 3] & 1])
    for (let i = 0; i < 6; i++) { const r = hollow(w, near, reach(w, { seeds, box: B }), B, { shell: S.ray }); console.log('  石頭裡的位置', r.n, '補', r.list.length); if (!r.n) break; for (const q of r.list) insert(w, q.x, q.y, 0, q.hl, q.hw, q.top, q.bot).site = name; list.push(...r.list) }
    const edge = rims(w, near, reach(w, { seeds, box: B })); console.log('  崖頂邊緣補', edge.length); list.push(...edge)
    return { list, near, soup }
  }
  // 人鑽不進去的矮縫（倒木兩頭貼著地面那幾公尺）先填實
  const extra = S.fill ? S.fill(w) : []
  for (const q of extra) insert(w, q.x, q.y, q.ang, q.hl, q.hw, q.top, q.bot).site = name
  const soup = await collect(w, { box: [B[0] - 3, B[1] - 3, B[2] + 3, B[3] + 3], only: S.key }), near = new Near(soup)
  const out = outside(near, S.skip ? inside(all, B, S.skip) : inside(all, B), B), f = field(w, near, out, B, undefined, undefined, S.skip), list = prune(w, boxes(f, near, S.opt))
  if (S.keep) list.splice(0, 1e9, ...list.filter(q => inKeep(S, q)))
  if (S.fix) list.forEach(S.fix)
  list.push(...extra)
  const add = l => { for (const q of l) insert(w, q.x, q.y, q.ang, q.hl, q.hw, q.top, q.bot).site = name }
  add(list)
  if (S.plug) for (let i = 0; i < 4; i++) { const p = plugs(w, out, B); console.log('  出不來的位置', p.n, '補', p.list.length); if (!p.n) break; add(p.list); list.push(...p.list) }
  return { list, field: f, near, seeds: out, soup }
}
// 公分整數；底沒有限制時寫 null
export const pack = list => list.flatMap(q => [Math.round(q.x * 100), Math.round(q.y * 100), Math.round(q.ang * 1000), Math.ceil(q.hl * 100), Math.ceil(q.hw * 100), Math.round(Math.min(99, q.top) * 100), q.bot === undefined ? null : Math.round(q.bot * 100)])

// 陷入 18 公分以上的單點
export const spots = ({ into }) => into.filter(p => !p.low && p.v > .165 && /^(D95|橋底石牆|惠斯崖|P8|P26|LOG1|TW1|A10)$/.test(p.key)).map(p => ({ x: p.x, y: p.y, ang: 0, hl: .02, hw: .02, top: p.h + 2, bot: p.h + .6 }))
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  if (process.argv[2] === 'SPOT') {
    const f = path.join(MAP, 'index.html'), html = readFileSync(f, 'utf8'), T = readTable(html), q = spots(JSON.parse(readFileSync(process.argv[process.argv.indexOf('--from') + 1])))
    T.SPOT = [...(T.SPOT || []), ...pack(q)]; console.log('單點', q.length, '共', T.SPOT.length / 7)
    writeFileSync(f, html.split('\n').map(l => l.startsWith(HEAD) ? HEAD + JSON.stringify(T) + ';' : l).join('\n')); process.exit()
  }
  const arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? undefined : process.argv[i + 1] }, names = process.argv[2].split(',')
  const w = await open(), file = arg('reach'); w.WALKERS.length = 0
  for (const n of names) without(w, c => c.site === n)
  let all
  if (file && existsSync(file)) { const b = readFileSync(file); all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) } else { all = reach(w); if (file) writeFileSync(file, Buffer.from(all.buffer)) }
  // 散石 RK1～3 的外形點：表面每 0.19（模型單位）取一點，百分之一。index.html 的 rockCol 依每顆石頭的擺放切成碰撞盒
  if (names[0] === 'ROCK') {
    const pts = [], V = .19
    for (const n of ['RK1', 'RK2', 'RK3']) {
      const m = await w.mdl(n), v = new w.THREE.Vector3(), cell = new Map(); m.updateMatrixWorld(true)
      m.traverse(o => { if (o.isMesh) { const p = o.geometry.attributes.position; for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); const k = [v.x, v.y, v.z].map(a => Math.round(a / V)).join(), r = v.length(); if (!(cell.get(k)?.r > r)) cell.set(k, { r, q: v.toArray() }) } } })
      pts.push([...cell.values()].flatMap(b => b.q.map(a => Math.round(a * 100)))); console.log(n, cell.size + ' 點')
    }
    const f = path.join(MAP, 'index.html'), html = readFileSync(f, 'utf8')
    writeFileSync(f, html.split('\n').map(l => l.startsWith('const ROCK_PT=') ? 'const ROCK_PT=' + JSON.stringify(pts) + ';' : l).join('\n')); process.exit()
  }
  const made = {}
  for (const n of names) { const t = Date.now(), r = await make(w, n, all); made[n] = pack(r.list); console.log(n, r.soup.n + ' 面', r.list.length + ' 盒', ((Date.now() - t) / 1000).toFixed(0) + ' 秒') }
  if (!process.argv.includes('--dry')) {
    const f = path.join(MAP, 'index.html'), html = readFileSync(f, 'utf8'), T = Object.assign(readTable(html), made)
    for (const n of names) if (SITES[n].keep) for (const k in T) if (CLIFFS.test(k)) { const o = T[k]; T[k] = []; for (let i = 0; i < o.length; i += 7) if (!inKeep(SITES[n], { x: o[i] / 100, y: o[i + 1] / 100 })) T[k].push(...o.slice(i, i + 7)) }
    writeFileSync(f, html.split('\n').map(l => l.startsWith(HEAD) ? HEAD + JSON.stringify(T) + ';' : l).join('\n'))
  }
  process.exit()
}

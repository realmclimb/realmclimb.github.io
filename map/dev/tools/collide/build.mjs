// 重做碰撞表：把 index.html 的 SOLID 表裡指定的幾件拿掉，從正式模型的三角面重新產生，再寫回去。
// 用法：MODELS=<模型資料夾> node map/dev/tools/collide/build.mjs FL5,L6G [--reach 走遍結果.bin] [--dry]
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { open, collect, Near, MAP } from './solid.mjs'
import { reach } from './reach.mjs'
import { field, boxes, outside, plugs, prune, without, insert } from './gen.mjs'

// box＝範圍，key＝哪些模型，skip＝這些位置不算（水門走道兩側另有整條直的護欄），slab＝上下可能有另一層人走（盒子只擋自己這一層）
export const SITES = {
  FL5: { box: [720, 445, 750, 485], key: k => k === 'FL5' },
  L6G: { box: [885, 1070, 965, 1099], key: k => /^L6[GDE]$/.test(k) },
  WG: { box: [598, 580, 706, 604], key: k => /^WG/.test(k), opt: { slab: true }, skip: (x, y, h) => h > 7 && Math.abs(y - 592) < 1.6 },
  VAL: { box: [762, 915, 1092, 1099], key: k => /界門谷岩壁|惠斯崖/.test(k), opt: { slab: true }, plug: 1 },
  CLF: { box: [262, 820, 520, 975], key: k => /界門谷岩壁|惠斯崖/.test(k), opt: { slab: true }, plug: 1 },
  CLG: { box: [512, 820, 770, 975], key: k => /界門谷岩壁|惠斯崖/.test(k), opt: { slab: true }, plug: 1 },
}
const HEAD = 'const SOLID='
export function readTable(html) { const l = html.split('\n').find(q => q.startsWith(HEAD)); return JSON.parse(l.slice(HEAD.length).replace(/;?\s*$/, '')) }
export const inside = (nodes, [x0, y0, x1, y1], skip = () => false) => { const o = []; for (let i = 0; i < nodes.length; i += 4) if (nodes[i] >= x0 && nodes[i] <= x1 && nodes[i + 1] >= y0 && nodes[i + 1] <= y1 && !skip(nodes[i], nodes[i + 1], nodes[i + 2])) o.push(nodes[i], nodes[i + 1], nodes[i + 2], nodes[i + 3]); return o }

// 產生一件：回傳碰撞盒，並已放進 w 的碰撞格
export async function make(w, name, all) {
  const S = SITES[name], B = S.box
  without(w, c => c.site === name)
  const soup = await collect(w, { box: [B[0] - 3, B[1] - 3, B[2] + 3, B[3] + 3], only: S.key }), near = new Near(soup)
  const out = outside(near, S.skip ? inside(all, B, S.skip) : inside(all, B), B), f = field(w, near, out, B, undefined, undefined, S.skip), list = prune(w, boxes(f, near, S.opt))
  const add = l => { for (const q of l) insert(w, q.x, q.y, q.ang, q.hl, q.hw, q.top, q.bot).site = name }
  add(list)
  if (S.plug) for (let i = 0; i < 4; i++) { const p = plugs(w, out, B); console.log('  出不來的位置', p.n, '補', p.list.length); if (!p.n) break; add(p.list); list.push(...p.list) }
  return { list, field: f, near, seeds: out, soup }
}
// 公分整數；底沒有限制時寫 null
export const pack = list => list.flatMap(q => [Math.round(q.x * 100), Math.round(q.y * 100), Math.round(q.ang * 1000), Math.ceil(q.hl * 100), Math.ceil(q.hw * 100), Math.round(Math.min(99, q.top) * 100), q.bot === undefined ? null : Math.round(q.bot * 100)])

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? undefined : process.argv[i + 1] }, names = process.argv[2].split(',')
  const w = await open(), file = arg('reach'); w.WALKERS.length = 0
  for (const n of names) without(w, c => c.site === n)
  let all
  if (file && existsSync(file)) { const b = readFileSync(file); all = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)) } else { all = reach(w); if (file) writeFileSync(file, Buffer.from(all.buffer)) }
  const made = {}
  for (const n of names) { const t = Date.now(), r = await make(w, n, all); made[n] = pack(r.list); console.log(n, r.soup.n + ' 面', r.list.length + ' 盒', ((Date.now() - t) / 1000).toFixed(0) + ' 秒') }
  if (!process.argv.includes('--dry')) {
    const f = path.join(MAP, 'index.html'), html = readFileSync(f, 'utf8'), T = Object.assign(readTable(html), made)
    writeFileSync(f, html.split('\n').map(l => l.startsWith(HEAD) ? HEAD + JSON.stringify(T) + ';' : l).join('\n'))
  }
  process.exit()
}

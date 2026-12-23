// 碰撞與模型面的差距：從走得到的地方朝十六個方向走到被擋住，量角色身體（腳上 0.05～1.70 公尺、半徑 0.35）到三角面的距離。
// 用法：MODELS=<模型資料夾> node map/dev/tools/collide/measure.mjs [--box x0,y0,x1,y1（重走這一塊再量）| --range x0,y0,x1,y1（只量，照走遍結果）] [--reach 走遍結果.bin] [--tide low|mid|high] [--out 結果.json]
// 穿入＝0.35 減去到面的距離；空隙＝被碰撞盒擋下時，到最近的面還差多少。合格：穿入 ≤0.08、空隙 ≤0.40
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { pathToFileURL } from 'node:url'
import { open, collect, Near, blockers } from './solid.mjs'
import { reach, go, put, steep } from './reach.mjs'

export const LIMIT = { into: .08, gap: .40 }, R = .35, KNEE = .62, STEPS = .12
const DIR = Array.from({ length: 16 }, (_, i) => [Math.cos(i * Math.PI / 8), Math.sin(i * Math.PI / 8)])


export function sweep(w, near, nodes, hit) {
  const P = w.P
  for (let n = 0; n < nodes.length; n += 4) {
    const x = nodes[n], y = nodes[n + 1], h = nodes[n + 2], s = nodes[n + 3]
    if (s > 1) continue
    const clear = near.dist(x, y, h, 1.4, -.8, 2.5)   // 走了 u 公尺，離面至少還有 clear−u，不必每一步都查
    if (clear >= .98 && !nearBlock(w, x, y, h)) continue
    for (const [a, b] of DIR) {
      put(w, x, y, h, s)
      let u = 0, stop = false, step = .05
      while (u < .62) {
        const X = P.X, Y = P.Y, H = P.y, S = P.swim
        if (!go(w, a * step, b * step)) { put(w, X, Y, H, S); if (step < .008) { stop = true; break } step /= 2; continue }
        u += step
        if (step === .05 && (clear - Math.hypot(P.X - x, P.Y - y) < R - .05 || Math.abs(P.y - h) > .75)) { const d = near.dist(P.X, P.Y, P.y, R); if (d < R) hit.into(P.X, P.Y, P.y, R - d, near.hit) }
      }
      if (!stop) continue
      const by = blockers(w, P.X + a * .012, P.Y + b * .012, P.y).filter(c => !c.tree)
      const d = near.dist(P.X, P.Y, P.y, 4)
      if (d < R) hit.into(P.X, P.Y, P.y, R - d, near.hit)
      else if (by.length) {
        // 坡上再走一步腳就高（低）一截：石頭差幾公分才到腳底或頭頂的，也算就在旁邊
        const e = d < R + .25 ? d : near.dist(P.X, P.Y, P.y, 4, -.45, 2.15); hit.gap(P.X, P.Y, P.y, Math.max(0, e - R), near.hit, by, a, b)
      }
    }
  }
}
function nearBlock(w, x, y, h) { for (let i = 0; i < 16; i += 2) if (w.blocked(x + DIR[i][0] * .6, y + DIR[i][1] * .6, h, true)) return true; return false }

export async function measure(w, { box = [0, 0, 1200, 1100], nodes, tile = 150, only, log = () => {} } = {}) {
  const into = [], gap = []
  for (let y0 = box[1]; y0 < box[3]; y0 += tile) for (let x0 = box[0]; x0 < box[2]; x0 += tile) {
    const x1 = Math.min(box[2], x0 + tile), y1 = Math.min(box[3], y0 + tile), mine = []
    for (let i = 0; i < nodes.length; i += 4) if (nodes[i] >= x0 && nodes[i] < x1 && nodes[i + 1] >= y0 && nodes[i + 1] < y1) mine.push(nodes[i], nodes[i + 1], nodes[i + 2], nodes[i + 3])
    if (!mine.length) continue
    const soup = await collect(w, { box: [x0 - 6, y0 - 6, x1 + 6, y1 + 6], only }), near = new Near(soup), key = i => i < 0 ? null : soup.items[i]
    sweep(w, near, mine, {
      // 膝蓋以下的（矮階、墩座）抬腳就上得去，另外算；其餘只看 0.62 公尺以上的身體
      into(x, y, h, v, i) {
        if (v <= .05 || steep(w, x, y, h, w.P.swim)) return   // 正在往下滑的陡坡上站不住，一瞬間就過去
        const u = R - near.dist(x, y, h, R, KNEE, 1.7), low = u <= .05
        if (low) { v = R - near.dist(x, y, h, R, STEPS, KNEE); if (v <= .05) return }   // 十二公分以下是石面起伏，踩得過去
        const k = key(near.hit)
        into.push({ x, y, h, v: low ? v : u, key: k.key, mx: k.x, my: k.y, low })
      },
      gap(x, y, h, v, i, by, a, b) { if (v > .25) { const k = key(i); gap.push({ x, y, h, v, key: k?.key, mx: k?.x, my: k?.y, src: by.map(c => c.site ?? c.src), a, b, by: by.map(c => [c.x, c.y].map(q => +q.toFixed(2)).join()) }) } },
    })
    log(x0, y0, mine.length / 4, soup.n, Math.round(process.memoryUsage().rss / 1e6) + 'MB')
  }
  return { into, gap }
}

// 同一件東西、附近的算同一處，只留最糟的一點；膝下和腰上分開算
export function worst(list, r = 3) {
  const out = []
  for (const p of list.sort((a, b) => b.v - a.v)) if (!out.some(q => q.key === p.key && !q.low === !p.low && Math.hypot(q.x - p.x, q.y - p.y) < r)) out.push(p)
  return out
}
export function table({ into, gap }) {
  const T = {}, at = p => `(${p.x.toFixed(3)},${p.y.toFixed(3)})`
  for (const p of into) if (!p.low) { const t = T[p.key] ??= {}; if (!(t.into?.v > p.v)) t.into = p }
  for (const p of into) if (p.low) { const t = T[p.key] ??= {}; if (!(t.low?.v > p.v)) t.low = p }
  for (const p of gap) { const t = T[p.key ?? '看不見的 ' + p.src[0]] ??= {}; if (!(t.gap?.v > p.v)) t.gap = p }
  return Object.entries(T).map(([k, t]) => [k, t.into ? (t.into.v * 100).toFixed(1) + ' ' + at(t.into) : '<5', t.low ? (t.low.v * 100).toFixed(1) + ' ' + at(t.low) : '<5', t.gap ? (t.gap.v * 100).toFixed(1) + ' ' + at(t.gap) + ' 擋住的是 ' + t.gap.src.join('、') : '<25'])
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? undefined : process.argv[i + 1] }
  const w = await open(); if (arg('tide')) w.setTide(arg('tide'), true); w.WALKERS.length = 0
  const box = arg('box')?.split(',').map(Number), file = arg('reach')
  let nodes
  if (file && existsSync(file)) {
    const b = readFileSync(file); nodes = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length))
    // 碰撞改過後，拿舊的走遍結果當起點，在範圍內重走一次
    if (box) { const s = []; for (let i = 0; i < nodes.length; i += 4) if (nodes[i] >= box[0] && nodes[i] <= box[2] && nodes[i + 1] >= box[1] && nodes[i + 1] <= box[3]) s.push(Array.from(nodes.subarray(i, i + 4))); nodes = reach(w, { seeds: s, box }) }
  } else { nodes = reach(w); if (file) writeFileSync(file, Buffer.from(nodes.buffer)) }
  const r = await measure(w, { box: box || arg('range')?.split(',').map(Number), nodes, tile: +arg('tile') || 150, log: (...a) => process.stderr.write(a.join(' ') + '\n') })
  for (const row of table(r)) console.log(row.join(' | '))
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify({ into: worst(r.into, 1.5), gap: worst(r.gap, 1.5) }))
  process.exit()
}

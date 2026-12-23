// 花叢（製作人設定圖，Blender 組成，做法在 dev/tools/flowers）：a 金雀花、b 野玫瑰、c 藍鈴與雛菊。分級與換級同蘆葦。
import { createClumps } from './reeds.mjs'
const PARTS = [['a',0,1104,0,2016],['b',1104,628,2016,1212],['c',1732,460,3228,984],['af',2192,208,4212,312],['bf',2400,228,4524,342],['cf',2628,116,4866,174],['ac',2744,8,5040,12],['bc',2752,8,5052,12],['cc',2760,8,5064,12]]
const VERTS = 2768
export const REACH = [0.89, 0.83, 0.86]
export const RANGE = { low: [8, 22, 70], mid: [12, 34, 105], high: [18, 50, 150], ultra: [26, 70, 200], extreme: [32, 85, 230] }
// 各區長哪幾種、多密：乾坡長金雀花、果園與草原邊長野玫瑰、開闊草地長藍鈴
const MIX = { 2: [0.8, 0, 0.2, 0.34], 4: [0, 0.45, 0.55, 0.3], 8: [0.7, 0, 0.3, 0.26], 9: [0.45, 0.1, 0.45, 0.4], 10: [0.1, 0.5, 0.4, 0.45], 11: [0.12, 0.3, 0.58, 0.5], 12: [0.3, 0.3, 0.4, 0.3] }

// region(x,y) 區號；noise(x,y) 0～1；place(x,y) 可種的地面高度或 null。成片出現，中間留草地；每次都一樣
export function scatter({ width, depth, region, noise, place, extra = [], max = 5200 }) {
  let n = 77123
  const rand = () => (n = (n * 16807) % 2147483647) / 2147483647, out = [], cells = new Map()
  const add = (x, y, kind, size) => {
    if (out.length >= max) return
    const cx = Math.floor(x / 2), cy = Math.floor(y / 2)
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of cells.get((cx + i) * 4096 + cy + j) || []) if (Math.hypot(p[0] - x, p[1] - y) < 0.95) return
    const h = place(x, y)
    if (h === null) return
    const p = [x, y, h, kind, size, rand() * Math.PI * 2], key = cx * 4096 + cy
    if (!cells.has(key)) cells.set(key, [])
    cells.get(key).push(p)
    out.push(p)
  }
  const pick = (m, r) => (r < m[0] ? 0 : r < m[0] + m[1] ? 1 : 2)
  for (const [x, y] of extra) { const m = MIX[region(x, y)]; if (m) add(x, y, pick(m, rand()), 0.8 + rand() * 0.3) }
  const step = 8
  for (let gx = 0; gx < width / step; gx++) for (let gy = 0; gy < depth / step; gy++) {
    const x = (gx + rand()) * step, y = (gy + rand()) * step, r = rand(), k = rand(), m = MIX[region(x, y)]
    if (!m || noise(x, y) < 0.64 - 0.22 * m[3] || r > m[3] * 1.5) continue
    // 一小群同一種為主，夾一兩叢別的
    const kind = pick(m, k), many = 2 + Math.floor(rand() * 5)
    for (let i = 0; i < many; i++) { const a = i * 2.4 + rand(), d = i ? 0.9 + 0.55 * Math.sqrt(i) + rand() * 0.8 : 0; add(x + Math.cos(a) * d, y + Math.sin(a) * d, rand() < 0.82 ? kind : pick(m, rand()), 0.72 + rand() * 0.42) }
  }
  return out
}
export const createFlowers = (T, scene, camera, points) => createClumps(T, scene, camera, points, { bin: new URL('./flower.bin?v=715edf8ff0', import.meta.url).href, image: new URL('./flower.webp?v=c80302dae7', import.meta.url).href, parts: PARTS, verts: VERTS, range: RANGE, name: 'flower', color: 0xb4b0a8, emissive: 0x181816 })

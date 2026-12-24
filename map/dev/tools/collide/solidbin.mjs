// 實心資料檔 dev/game/solid.bin 的讀寫。頁面用 index.html 的 readSolid() 讀，格式要一致。
// [u32 款式 JSON 長度][JSON：各款模型的細點][u32 岩面長度][岩面覆蓋圖：每塊 2 位元組編號＋同值連續][細點：和前一點的差，變長整數，X、Y 兩公分一格、高度加十公尺後一公分一格]
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { MAP } from './solid.mjs'
export const FILE = path.join(MAP, 'dev/game/solid.bin')
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }
// 岩面：Map（塊編號 → 1024 格）
export const packRock = m => { const o = []; for (const [k, a] of [...m].sort((a, b) => a[0] - b[0])) { if (!a.some(v => v)) continue; o.push(k & 255, k >> 8); for (let n = 0; n < 1024;) { let c = 1; while (n + c < 1024 && c < 256 && a[n + c] === a[n]) c++; o.push(a[n], c - 1); n += c } } return Buffer.from(o) }
export function readTable(file = FILE) {
  const b = readFileSync(file), n = b.readUInt32LE(0), T = JSON.parse(b.toString('utf8', 4, 4 + n)), r = b.readUInt32LE(4 + n), rock = b.subarray(8 + n, 8 + n + r), _ = []; let i = 8 + n + r, X = 0, Y = 0, Z = 0
  const v = () => { let s = 0, q = 0, c; do { c = b[i++]; q += (c & 127) * 2 ** s; s += 7 } while (c > 127); return q % 2 ? -(q + 1) / 2 : q / 2 }
  while (i < b.length) { X += v(); Y += v(); Z += v(); _.push(X * 2, Y * 2, Z - 1000) }
  return { T: { ...T, _ }, rock }
}
// T._ 每點三個公分數
export function writeTable(T, rock, file = FILE) {
  const { _, ...models } = T, P = [], o = []; for (let i = 0; i < _.length; i += 3) P.push([Math.round(_[i] / 2), Math.round(_[i + 1] / 2), _[i + 2] + 1000])
  P.sort((a, b) => Math.floor(a[0] / 60) - Math.floor(b[0] / 60) || Math.floor(a[1] / 60) - Math.floor(b[1] / 60) || a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
  const v = n => { let q = n < 0 ? -n * 2 - 1 : n * 2; while (q > 127) { o.push(q % 128 + 128); q = Math.floor(q / 128) } o.push(q) }
  let l = [0, 0, 0]; for (const p of P) { for (let k = 0; k < 3; k++) v(p[k] - l[k]); l = p }
  const j = Buffer.from(JSON.stringify(models)); writeFileSync(file, Buffer.concat([u32(j.length), j, u32(rock.length), rock, Buffer.from(o)]))
  return { points: P.length, bytes: 8 + j.length + rock.length + o.length }
}

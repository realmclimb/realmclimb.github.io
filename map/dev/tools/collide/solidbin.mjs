// 實心資料檔 dev/game/solid.bin 的讀寫。頁面用 index.html 的 readSolid() 讀，格式要一致。
// [u32 款式 JSON 長度][JSON：[款式, 幾個點]…][u32 岩面長度][岩面覆蓋圖：每塊 2 位元組編號＋同值連續][各款細點：模型座標千分之五一格，和前一點的差][u32 崖面層長度][崖面層：每塊 2 位元組編號，每格幾段、每段起訖和前一格的差；0 後面接連續空格數][細點：和前一點的差，變長整數，X、Y 兩公分一格、高度加十公尺後一公分一格]
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { MAP } from './solid.mjs'
export const FILE = path.join(MAP, 'dev/game/solid.bin')
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n); return b }
// 岩面：Map（塊編號 → 1024 格）
export const packRock = m => { const o = []; for (const [k, a] of [...m].sort((a, b) => a[0] - b[0])) { if (!a.some(v => v)) continue; o.push(k & 255, k >> 8); for (let n = 0; n < 1024;) { let c = 1; while (n + c < 1024 && c < 256 && a[n + c] === a[n]) c++; o.push(a[n], c - 1); n += c } } return Buffer.from(o) }
export function readTable(file = FILE) {
  const b = readFileSync(file), n = b.readUInt32LE(0), T = {}, list = JSON.parse(b.toString('utf8', 4, 4 + n)), r = b.readUInt32LE(4 + n), rock = b.subarray(8 + n, 8 + n + r), _ = []; let i = 8 + n + r, X = 0, Y = 0, Z = 0
  const v = () => { let s = 0, q = 0, c; do { c = b[i++]; q += (c & 127) * 2 ** s; s += 7 } while (c > 127); return q % 2 ? -(q + 1) / 2 : q / 2 }
  for (const [k, m] of list) { const p = T[k] = []; for (let q = 0, X = 0, Y = 0, Z = 0; q < m; q++) p.push((X += v()) * 5, (Y += v()) * 5, (Z += v()) * 5) }
  const air = b.readUInt32LE(i), end = i + 4 + air, A = []; i += 4
  while (i < end) { const k = b[i] + b[i + 1] * 256, last = []; i += 2; for (let c = 0; c < 1024;) { const m = b[i++]; if (!m) { c += b[i++] + 1; continue } for (let q = 0; q < m * 2; q++) last[q] = (last[q] || 0) + v(); for (let q = 0; q < m; q++) A.push(Math.floor(k / 140) * 32 + c % 32, k % 140 * 32 + Math.floor(c / 32), last[q * 2], last[q * 2 + 1]); c++ } }
  while (i < b.length) { X += v(); Y += v(); Z += v(); _.push(X * 2, Y * 2, Z - 1000) }
  return { T: { ...T, _, ...A.length && { A } }, rock }
}
// T._ 每點三個公分數
export function writeTable(T, rock, file = FILE) {
  const { _, A = [], ...models } = T, P = [], o = []; for (let i = 0; i < _.length; i += 3) P.push([Math.round(_[i] / 2), Math.round(_[i + 1] / 2), _[i + 2] + 1000])
  P.sort((a, b) => Math.floor(a[0] / 60) - Math.floor(b[0] / 60) || Math.floor(a[1] / 60) - Math.floor(b[1] / 60) || a[0] - b[0] || a[1] - b[1] || a[2] - b[2])
  const v = n => { let q = n < 0 ? -n * 2 - 1 : n * 2; while (q > 127) { o.push(q % 128 + 128); q = Math.floor(q / 128) } o.push(q) }
  const names = Object.keys(models).filter(k => models[k].length).sort(), list = names.map(k => {
    const p = models[k], Q = [], had = new Set(); for (let i = 0; i < p.length; i += 3) { const q = [p[i], p[i + 1], p[i + 2]].map(n => Math.round(n / 5)), s = q.join(); if (!had.has(s)) { had.add(s); Q.push(q) } }
    Q.sort((a, b) => Math.floor(a[0] / 80) - Math.floor(b[0] / 80) || Math.floor(a[1] / 80) - Math.floor(b[1] / 80) || a[2] - b[2] || a[0] - b[0] || a[1] - b[1]); let l = [0, 0, 0]; for (const q of Q) { for (let i = 0; i < 3; i++) v(q[i] - l[i]); l = q } return [k, Q.length] }), shared = o.splice(0)
  // 崖面層：[25 公分格 x, y, 起, 訖（二十公分一階，加十公尺）]，相連或重疊的併成一段
  const cells = new Map(); for (let i = 0; i < A.length; i += 4) { const k = Math.floor(A[i] / 32) * 140 + Math.floor(A[i + 1] / 32), c = A[i + 1] % 32 * 32 + A[i] % 32, m = cells.get(k) || cells.set(k, new Map()).get(k); (m.get(c) || m.set(c, []).get(c)).push([A[i + 2], A[i + 3]]) }
  for (const [k, m] of [...cells].sort((a, b) => a[0] - b[0])) {
    o.push(k & 255, k >> 8); const last = []; let zero = 0; const flush = () => { while (zero) { const n = Math.min(256, zero); o.push(0, n - 1); zero -= n } }
    for (let c = 0; c < 1024; c++) { const q = m.get(c); if (!q) { zero++; continue } flush(); const s = []; for (const [a, b] of q.sort((a, b) => a[0] - b[0])) { const e = s[s.length - 1]; if (e && a <= e[1] + 1) e[1] = Math.max(e[1], b); else s.push([a, b]) } o.push(s.length); s.flat().forEach((n, i) => { v(n - (last[i] || 0)); last[i] = n }) }
    flush()
  }
  const air = o.splice(0)
  let l = [0, 0, 0]; for (const p of P) { for (let k = 0; k < 3; k++) v(p[k] - l[k]); l = p }
  const j = Buffer.from(JSON.stringify(list)); writeFileSync(file, Buffer.concat([u32(j.length), j, u32(rock.length), rock, Buffer.from(shared), u32(air.length), Buffer.from(air), Buffer.from(o)]))
  return { points: P.length, 款式點: list.reduce((a, q) => a + q[1], 0), 位元組: { 全部: 12 + j.length + rock.length + shared.length + air.length + o.length, 岩面: rock.length, 款式: shared.length, 崖面層: air.length, 地圖: o.length } }
}

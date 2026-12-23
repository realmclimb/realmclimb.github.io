// 雙手劍往前翻滾：原本整段把劍豎在身前，頭下腳上那幾格劍尖會插進地下四十幾公分。
// 改成沿換邊那段（pivot，路線已驗過）把劍橫到右側，滾完再走回身前；翻滾的軸就是劍的方向，劍全程離地。
// 用法：node gs_roll.mjs gsm 9（橫到 pivot 的第幾列；可以是小數）。改 pivot 之後要重跑
import { createHash } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
const T = createRequire(import.meta.url)('three'), [name, side] = process.argv.slice(2), file = new URL(`../${name}.bin`, import.meta.url), book = new URL('../../animation/weapon_tracks.mjs', import.meta.url), W = 41
const { tracks } = await import(book), raw = new Int16Array(new Uint8Array(readFileSync(file)).buffer), [from] = tracks[name].ranges.pivot, [at, n] = tracks[name].ranges['up:Dodge_Forward'], S = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * x * (x * (6 * x - 15) + 10) }
const IN = 0.2, OUT = [0.8, 1.04], q = (r, j) => new T.Quaternion().fromArray(raw, (from + r) * W + j).normalize()
for (let i = 0; i <= n; i++) {
  const u = i / n, x = +side * (S(0.2 + 0.8 * (u / IN)) - S((u - OUT[0]) / (OUT[1] - OUT[0]))), r = Math.max(0, Math.min(x, +side)), a = Math.floor(r), f = r - a, o = (at + i) * W
  for (const j of [0, 4, 8, 12, 16, 20, 24, 28, 37]) { const v = q(a, j).slerp(q(a + 1, j), f), p = i ? new T.Quaternion().fromArray(raw, o - W + j) : v; if (v.dot(p) < 0) v.set(-v.x, -v.y, -v.z, -v.w); v.toArray().forEach((y, k) => (raw[o + j + k] = Math.round(y * 16000))) }
  for (const j of [32, 33, 34, 35, 36]) raw[o + j] = Math.round(raw[(from + a) * W + j] * (1 - f) + raw[(from + a + 1) * W + j] * f)
}
const bin = Buffer.from(raw.buffer), v = createHash('sha256').update(bin).digest('hex').slice(0, 10); writeFileSync(file, bin); writeFileSync(book, readFileSync(book, 'utf8').replace(`"v":"${tracks[name].v}"`, `"v":"${v}"`)); console.log(name, v, n + 1, '列')

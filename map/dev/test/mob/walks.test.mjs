// 走路回歸：v0.19.1 走得通的主要道路、山徑、任務路線、NPC 走線、民居門廊（正面、左斜、右斜），一段都不能斷。
// 資料 walks.json 由 dev/tools/collide/walks.mjs 產生。keep＝身體沒有穿過石頭就走得通；through＝舊版穿過看得見的石頭才走得通，直線可以擋，但旁邊要繞得過去
import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { existsSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url)), map = path.join(here, '../../..'), skip = !existsSync(path.join(map, 'm')) && '沒有模型資料夾'
const data = JSON.parse(readFileSync(path.join(here, 'walks.json'), 'utf8'))
let world
const load = async () => world ??= await (async () => { const { open } = await import('../../tools/collide/solid.mjs'), w = await open({ map, models: path.join(map, 'm') }); w.WALKERS.length = 0; return w })()
const run = async pick => {
  const { walk } = await import('../../tools/collide/walks.mjs'), w = await load(), fail = []; let n = 0
  for (const [name, L] of Object.entries(data.keep)) if (pick(name)) for (const s of L) { n++; if (!walk(w, s)[0]) fail.push(`${name} (${s[0]},${s[1]})→(${s[3]},${s[4]}) 停在 (${w.P.X.toFixed(1)},${w.P.Y.toFixed(1)})`) }
  return [n, fail]
}
for (const [title, pick, least] of [
  ['界門谷西側山徑', k => k.startsWith('山徑'), 100],
  ['主要道路與棧道', k => k.startsWith('路線'), 3000],
  ['任務路線與 NPC 走線', k => /^(任務|NPC)/.test(k), 3000],
  ['民居門廊正面、左斜、右斜', k => k.startsWith('門廊'), 150],
]) test(title + '：v0.19.1 走得通的每一段都走得通', { skip, timeout: 600000 }, async () => { const [n, fail] = await run(pick); assert.ok(n >= least, `只測到 ${n} 段`); assert.deepEqual(fail, []) })

test('舊版要穿過石頭的路段，旁邊繞得過去', { skip, timeout: 600000 }, async () => {
  const { reach } = await import('../../tools/collide/reach.mjs'), w = await load(), fail = [], base = k => k.split(' ').slice(0, 2).join(' '), good = {}
  for (const [name, L] of Object.entries(data.keep)) for (const [x0, y0, h] of L) if (!w.blocked(x0, y0, h, true)) (good[base(name)] ??= []).push([x0, y0, h])
  // 連著穿過石頭的幾段算一趟，前後接到同一條路上走得通的點，中間要繞得過去
  const done = new Set()
  for (const [name, L] of Object.entries(data.through)) if (!name.startsWith('門廊')) for (let i = 0; i < L.length;) {
    let j = i; while (j + 1 < L.length && Math.hypot(L[j][3] - L[j + 1][0], L[j][4] - L[j + 1][1]) < .1) j++
    const [x0, y0] = L[i], [, , , x1, y1] = L[j]; i = j + 1
    const close = (x, y) => (good[base(name)] || []).reduce((b, p) => { const d = Math.hypot(p[0] - x, p[1] - y); return d < b[0] ? [d, p] : b }, [25, null])[1], a = close(x0, y0), b = close(x1, y1), k = [a, b].join('|'); if (done.has(k)) continue; done.add(k)
    if (!a || !b) { fail.push(`${name} (${x0},${y0})→(${x1},${y1}) 附近沒有走得通的點`); continue }
    // 路從棧道底下穿過時，走在下面那層也算到了
    const m = 25, N = reach(w, { box: [Math.min(a[0], b[0]) - m, Math.min(a[1], b[1]) - m, Math.max(a[0], b[0]) + m, Math.max(a[1], b[1]) + m], seeds: [0, .5, -.5].flatMap(u => [0, .5, -.5].map(v => [a[0] + u, a[1] + v, a[2]])) }); let d = 99
    for (let i = 0; i < N.length; i += 4) if (Math.abs(N[i + 2] - b[2]) < 1.5 || Math.abs(N[i + 2] - w.gridH(b[0], b[1])) < .5) d = Math.min(d, Math.hypot(N[i] - b[0], N[i + 1] - b[1]))
    if (d > .8) fail.push(`${name} (${a.slice(0, 2)})→(${b.slice(0, 2)}) 最近只到 ${d.toFixed(1)} 公尺`)
  }
  assert.ok(done.size >= 10, `只查到 ${done.size} 趟`)
  assert.deepEqual(fail, [])
})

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
  const { reach } = await import('../../tools/collide/reach.mjs'), w = await load(), fail = [], done = new Set()
  for (const [name, L] of Object.entries(data.through)) if (!name.startsWith('門廊')) for (const [x0, y0, , x1, y1] of L) {
    const k = [x0, y0, x1, y1].map(v => Math.round(v / 6)).join(); if (done.has(k)) continue; done.add(k)
    // 端點可能就在石頭裡，改用八公尺內最近、站得住的地方
    const stand = (x0, y0) => { for (let r = 0; r <= 8; r += .5) for (let a = 0; a < 24; a++) { const x = x0 + r * Math.cos(a * Math.PI / 12), y = y0 + r * Math.sin(a * Math.PI / 12); if (!w.blocked(x, y, w.walkTop(x, y, 999), true) && w.slopeAt(x, y) < 1.1) return [x, y] } }
    const a = stand(x0, y0), b = stand(x1, y1), box = [Math.min(x0, x1) - 18, Math.min(y0, y1) - 18, Math.max(x0, x1) + 18, Math.max(y0, y1) + 18]; let d = 99
    if (a && b) { const N = reach(w, { box, seeds: [[...a, null]], fall: false }); for (let i = 0; i < N.length; i += 4) d = Math.min(d, Math.hypot(N[i] - b[0], N[i + 1] - b[1])) }
    if (d > .8) fail.push(`${name} (${x0},${y0})→(${x1},${y1}) 最近只到 ${d.toFixed(1)} 公尺`)
  }
  assert.deepEqual(fail, [])
})

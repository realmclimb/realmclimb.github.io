// 全圖重算細點，多行程、可中斷續跑。同一個提交、同一份模型，換機器或換幾支一起跑，結果逐位元相同。用法見 README.md
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { cpus, freemem } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { open, collect } from './solid.mjs'

const arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? undefined : process.argv[i + 1] }, here = path.dirname(fileURLToPath(import.meta.url))
const dir = path.resolve(arg('dir') || 'fill_out'), box = (arg('range') || '0,0,1200,1100').split(',').map(Number), T = 40, fr = path.resolve(arg('reach') || path.join(dir, 'reach.bin'))
const jobs = Math.max(1, Math.min(+arg('jobs') || cpus().length - 4, Math.floor(freemem() / 1.2e9) || 1)), run = a => new Promise(ok => spawn(process.execPath, ['--max-old-space-size=2600', path.join(here, 'pins.mjs'), ...a], { stdio: ['ignore', 'ignore', 'inherit'] }).on('exit', ok))
const sha = b => createHash('sha256').update(b).digest('hex'), save = (f, t) => { writeFileSync(f + '.tmp', t); renameSync(f + '.tmp', f) }
mkdirSync(dir, { recursive: true })
if (!existsSync(fr)) { console.log('先走遍全圖，記下走得到的位置'); await run(['--rebuild', '--reach', fr + '.part']); renameSync(fr + '.part', fr) }
const b = readFileSync(fr), n = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), has = new Set(); console.log('走遍', n.length / 4, '雜湊', sha(b))
for (let i = 0; i < n.length; i += 4) for (const a of [-8, 8]) for (const c of [-8, 8]) has.add(Math.floor((n[i] + a) / T) * T + '_' + Math.floor((n[i + 1] + c) / T) * T)
// 只算起點走得到、靠近八公尺內的塊
const tiles = []; for (let y = box[1]; y < box[3]; y += T) for (let x = box[0]; x < box[2]; x += T) if (has.has(x + '_' + y)) tiles.push(x + '_' + y)
// 前四輪：每款模型依序拿第 1～4 棟，只算那一棟的範圍、只放那一款；後面的輪看得到前面放的點，只補缺。最後一輪每一塊都跑
const w = await open(), some = {}, size = {}; for (const m of w.FOOT) if (m.asset && m.root) { size[m.asset] ??= [m.root.scale.x, m.root.scale.y]; (some[m.asset] ??= []).push(m) }
const inBox = m => m.X >= box[0] && m.X < box[2] && m.Y >= box[1] && m.Y < box[3], waves = [[], [], [], []]
for (const a of Object.keys(some).sort()) {
  const list = some[a].filter(inBox).filter(m => { for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) if (has.has(Math.floor(m.X / T + i / 4) * T + '_' + Math.floor(m.Y / T + j / 4) * T)) return true; return false })
  for (const [k, m] of list.slice(0, 4).entries()) {
    const s = await collect(w, { box: [m.X - 40, m.Y - 40, m.X + 40, m.Y + 40], only: q => q === a }), mine = new Set(s.items.filter(it => it.key === a && Math.hypot(it.x - m.X, it.y - m.Y) < .05).map(it => it.id)), r = [m.X - 1, m.Y - 1, m.X + 1, m.Y + 1]
    for (let t = 0; t < s.n; t++) if (mine.has(s.who[t])) for (let i = t * 9; i < t * 9 + 9; i += 3) { r[0] = Math.min(r[0], s.V[i] - 1); r[1] = Math.min(r[1], s.V[i + 1] - 1); r[2] = Math.max(r[2], s.V[i] + 1); r[3] = Math.max(r[3], s.V[i + 1] + 1) }
    waves[k].push({ n: `${a}_${k + 1}`, r: r.map((v, i) => i < 2 ? Math.floor(v + 1e-4) : Math.ceil(v - 1e-4)), own: a })
  }
}
while (waves.length && !waves[waves.length - 1].length) waves.pop()
waves.push(tiles.map(t => { const [x, y] = t.split('_').map(Number); return { n: t, r: [x, y, Math.min(1200, x + T), Math.min(1100, y + T)] } }))
console.log('共', tiles.length, '塊，', waves.length, '輪', waves.map(a => a.length).join('、'), '，', jobs, '支一起跑')
const have = {}, out = []   // 同款在實際尺寸水平一公分、高低五公分內已有點就不再放
const near = (m, q) => { const [a, b] = m === '_' ? [.01, .01] : (size[m] || [1, 1]).map(v => v / 1000), x = q[0] * a, y = q[1] * a, z = q[2] * b, C = have[m] ??= new Map(), cx = Math.floor(x / .01), cy = Math.floor(y / .01); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const p of C.get((cx + i) * 1e6 + cy + j) || []) if ((p[0] - x) ** 2 + (p[1] - y) ** 2 < 1e-4 && Math.abs(p[2] - z) < .05) return true; const k = cx * 1e6 + cy; (C.get(k) || C.set(k, []).get(k)).push([x, y, z]); return false }
for (const [k, list] of waves.entries()) {
  const sub = path.join(dir, 'w' + k), done = () => list.filter(t => existsSync(path.join(sub, t.n + '.json'))).length; mkdirSync(sub, { recursive: true })
  for (let i = 0; i < k; i++) save(path.join(sub, `base${i}.json`), JSON.stringify(out[i]))
  const f = path.join(dir, `jobs${k}.json`); save(f, JSON.stringify(list)); const t0 = Date.now(), d0 = done(), show = () => { const d = done(), m = (Date.now() - t0) / 60000; save(path.join(dir, 'progress.txt'), `第 ${k + 1}/${waves.length} 輪 ${d}/${list.length} 件，已跑 ${m.toFixed(1)} 分，這一輪估還要 ${d > d0 ? ((list.length - d) * m / (d - d0)).toFixed(0) : '?'} 分\n`) }, timer = setInterval(show, 15000)
  for (let r = 0; r < 5 && done() < list.length; r++) await Promise.all(Array.from({ length: Math.min(jobs, list.length - done()) }, () => run(['--space', '--reach', fr, '--dir', sub, '--jobs', f])))   // 有行程中途死掉就再領一次
  clearInterval(timer); show(); if (done() < list.length) { console.log('還有', list.length - done(), '件沒算完，再執行一次同樣的指令會接著做'); process.exit(1) }
  const o = out[k] = {}; for (const t of list) { const p = JSON.parse(readFileSync(path.join(sub, t.n + '.json'))); for (const m of Object.keys(p).sort()) for (let i = 0; i < p[m].length; i += 3) { if (m === 'A') { for (const v of p.A) (o.A ??= []).push(v); break } const q = p[m].slice(i, i + 3); if (!near(m, q)) (o[m] ??= []).push(...q) } }
  console.log('第', k + 1, '輪放', Object.entries(o).reduce((a, [m, v]) => a + (m === 'A' ? 0 : v.length / 3), 0), '點，崖面', (o.A?.length || 0) / 4, '段')
}
const all = {}; for (const o of out) for (const m of Object.keys(o).sort()) { const a = all[m] ??= []; for (const v of o[m]) a.push(v) }
const text = JSON.stringify(all); save(path.join(dir, 'pins.json'), text); console.log('結果', path.join(dir, 'pins.json'), '雜湊', sha(text)); process.exit()

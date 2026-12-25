// 全圖驗收，多行程。Astra 崖緣 10,344 起點×18 向（陸地、游泳各 186,192 次）、全圖新起點五種動作、全圖邊緣掉穿、按住前進的累計倒退。用法見 README.md
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { cpus, freemem } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const arg = k => { const i = process.argv.indexOf('--' + k); return i < 0 ? undefined : process.argv[i + 1] }, here = path.dirname(fileURLToPath(import.meta.url)), dir = path.resolve(arg('dir') || 'accept_out'), reach = path.resolve(arg('reach') || 'reach.bin')
if (!existsSync(reach)) { console.log('要用 --reach 指定全圖重算時產生的 reach.bin'); process.exit(1) }
mkdirSync(dir, { recursive: true })
const jobs = Math.max(1, Math.min(+arg('jobs') || cpus().length - 4, Math.floor(freemem() / 9e8) || 1)), N = 32, seed = arg('seed') || '20261225', cliff = path.join(here, '../../test/collide_audit/cliff.mjs'), Q = []
for (let i = 0; i < N; i++) {
  for (const m of ['', '--swim']) Q.push([`cliff${m}_${i}`, [cliff, '--part', `${i}/${N}`, ...m ? [m] : []]])
  Q.push([`audit_${i}`, [path.join(here, 'audit.mjs'), '--reach', reach, '--n', arg('n') || '10', '--seed', seed, '--part', `${i}/${N}`, '--out', path.join(dir, `audit_${i}.json`)]])
  Q.push([`falls_${i}`, [path.join(here, 'falls.mjs'), '--every', String(N * 10), '--seed', String(i * 10)]])
}
Q.push(['back', [path.join(here, 'back.mjs')]])
const todo = Q.filter(([n]) => !existsSync(path.join(dir, n + '.txt'))), total = Q.length, t0 = Date.now(), failed = [], started = todo.length; let left = started; console.log('共', total, '件，待跑', left, '，', jobs, '支')
const one = ([n, a]) => new Promise(ok => { let o = ''; const p = spawn(process.execPath, ['--max-old-space-size=1800', ...a]); p.stdout.on('data', d => { o += d }); p.stderr.on('data', d => { o += d }); p.on('exit', c => { if (c) failed.push(n + ' 結束碼 ' + c + '\n' + o.slice(-600)); else { const f = path.join(dir, n + '.txt'); writeFileSync(f + '.tmp', o); renameSync(f + '.tmp', f) } left--; const m = (Date.now() - t0) / 6e4, d = started - left; writeFileSync(path.join(dir, 'progress.txt'), `${total - left}/${total} 件，已跑 ${m.toFixed(1)} 分，估還要 ${(left * m / d).toFixed(0)} 分\n`); ok() }) })
await Promise.all(Array.from({ length: jobs }, async () => { while (todo.length) { const j = todo.shift(); await one(j) } }))
if (failed.length) { console.log('沒跑完', failed.length, '件，再執行一次同樣的指令會補跑\n' + failed.slice(0, 3).join('\n')); process.exit(1) }
const read = n => readFileSync(path.join(dir, n + '.txt'), 'utf8'), out = []; let pass = true
for (const m of ['', '--swim']) { let n = 0, bad = 0; const rows = []; for (let i = 0; i < N; i++) { const t = read(`cliff${m}_${i}`); n += +t.match(/'?方向總數'?: (\d+)/)[1]; bad += +t.match(/'?超標方向'?: (\d+)/)[1]; rows.push(...t.split(/\r?\n/).filter(l => /^\d/.test(l))) } pass &&= n === 186192 && !bad; out.push(`Astra 崖緣 ${m ? '正式水陸切換' : '陸地重力'}：${n} 次，超標 ${bad}`, ...rows.slice(0, 30)) }
const T = {}, B = []; let starts = 0; for (let i = 0; i < N; i++) { const j = JSON.parse(readFileSync(path.join(dir, `audit_${i}.json`))); starts += j.starts; B.push(...j.bad); for (const m in j.T) { const t = T[m] ??= { n: 0, over: 0, late: 0, stuck: 0, max: 0, sunk: 0 }; for (const k in t) t[k] = k === 'max' ? Math.max(t.max, j.T[m].max) : t[k] + j.T[m][k] } }
out.push(`全圖新起點：${starts} 個`); for (const m in T) { const t = T[m]; pass &&= !(t.late + t.stuck + t.sunk); out.push(`  ${m} ${t.n} 次：不合格 ${t.late}、卡住 ${t.stuck}、掉到地面下 ${t.sunk}、最深 ${t.max.toFixed(1)}`) } writeFileSync(path.join(dir, 'bad.json'), JSON.stringify(B))
let fn = 0, fb = 0; for (let i = 0; i < N; i++) { const t = read(`falls_${i}`).match(/次 (\d+) 掉穿 (\d+)/); fn += +t[1]; fb += +t[2] } pass &&= !fb; out.push(`邊緣掉穿：${fn} 次，掉穿 ${fb}`)
for (const m of read('back').matchAll(/^(實走地點|歷次清單) (\d+) 次 重複循環 (\d+) 單次超過 0\.6 公尺 (\d+) 合格的單次滑開 (\d+) 合格的繞一次 (\d+)/gm)) { pass &&= m[3] === '0' && m[4] === '0'; out.push(`按住前進 ${m[1]}：${m[2]} 次，重複循環 ${m[3]}，單次超過 0.6 公尺 ${m[4]}（合格的單次滑開 ${m[5]}，合格的繞一次 ${m[6]}）`) }
out.push(pass ? '全部通過' : '有項目沒過')
writeFileSync(path.join(dir, 'result.txt'), out.join('\n') + '\n'); console.log(out.join('\n'))

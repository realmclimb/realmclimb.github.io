// sink.py 的 node 版＋手臂對身體。不需要 C 編譯器，多執行緒。
// 用法：node sink.mjs 錄影目錄 gsm 輸出.json [--to=…] [--from=…] [--arms] [--native] [--jobs=12]；暫存放 POSE_TMP。環境變數照傳給 cross.mjs
// FPS=144：用別的格率播放與量測，輸出的格數一律換算成 60 格
// --native：量錄影原樣（原生片段本身）的手臂對身體，當自然接觸的基準
import { execFileSync } from 'node:child_process'
import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads'
import { Flesh, angle, inv, mul, unit } from './flesh.mjs'
const here = (f) => fileURLToPath(new URL(f, import.meta.url)), r1 = (x) => Math.round(x * 10) / 10
if (isMainThread) {
  const [src, name, out] = process.argv.slice(2), O = (k, d) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? d, tmp = process.env.POSE_TMP || '.', arms = process.argv.includes('--arms'), native = process.argv.includes('--native'), clips = JSON.parse(gunzipSync(readFileSync(`${src}/clips${name[2]}.json.gz`))).clips
  const { tracks } = await import('../../animation/weapon_tracks.mjs'), acts = O('to')?.split(',') || Object.keys(tracks[name].ranges).filter((k) => k.startsWith('up:') && k !== 'up:Death_A').map((k) => k.slice(3)).concat('MH_WALK').filter((k, i, a) => a.indexOf(k) === i), jobs = native ? Object.keys(clips).filter((k) => !clips[k].same) : process.env.FLOW ? [''] : acts, rows = []; let at = 0
  await Promise.all(Array.from({ length: Math.min(+O('jobs', 12), jobs.length) }, () => new Promise((ok, no) => { const w = new Worker(new URL(import.meta.url), { workerData: { src, name, tmp, arms, native, from: O('from') } }), next = () => (at < jobs.length ? w.postMessage(jobs[at++]) : w.terminate().then(ok)); w.on('message', (m) => { if (m !== 'ready') rows.push(...m); next() }); w.on('error', no) })))
  writeFileSync(out, JSON.stringify(rows)); console.log(name, rows.length, '組 →', out)
} else {
  const { src, name, tmp, arms, native, from } = workerData; let F, D0; const FPS = +(process.env.FPS || 60), add = (row, key, o, i) => { for (const [k, [d, c]] of Object.entries(o)) (row[key][k] ??= []).push([r1(d), c, i * 60 / FPS]) }
  parentPort.on('message', (to) => {
    if (native) { D0 ??= JSON.parse(gunzipSync(readFileSync(`${src}/clips${name[2]}.json.gz`))); F ??= new Flesh(src, name, D0.bones.map((b) => b.replace('mixamorig', ''))); const row = { from: '原生', to, arm: {} }; D0.clips[to].frames.forEach((f, i) => add(row, 'arm', F.arms(f.map(unit)), i)); return parentPort.postMessage([row]) }
    const file = `${tmp}/x_${name}_${process.pid}_${to || 'flow'}.json`; execFileSync('node', [here('cross.mjs'), src, name, file, '-', ...(to ? [to] : [])], { stdio: ['ignore', 'ignore', 'inherit'], env: { ...process.env, ...(from ? { FROM: from } : {}) } }); const D = JSON.parse(readFileSync(file)); rmSync(file); F ??= new Flesh(src, name, D.names)
    const C = D.names.indexOf('Spine2'), HAND = ['LeftHand', 'RightHand'].map((h) => D.names.indexOf(h))
    parentPort.postMessage(D.res.map((r) => {
      const row = { from: r.from, to: r.to, deep: {}, arm: {}, gear: [0, 0], hand: [0, 0], slip: 0 }; let last
      r.F.forEach((f, i) => {
        const W = f.W.map(unit), G = Object.fromEntries(D.gear.map((g, k) => [g, f.G[k]])), ch = inv(W[C]), now = [Object.values(G).filter(Boolean).map((m) => mul(ch, unit(m))), HAND.map((h) => mul(ch, W[h]))]
        if (last) for (const [k, j] of [['gear', 0], ['hand', 1]]) for (let q = 0; q < Math.min(now[j].length, last[j].length); q++) { const v = angle(now[j][q], last[j][q]); if (v > row[k][0]) row[k] = [v, i] }
        last = now; const B = F.bend(F.body, W); add(row, 'deep', F.measure(W, G, true, B), i); if (arms) add(row, 'arm', F.arms(W, B), i)
        if (name[0] === 'g' && i > 11) { const a = W[HAND[0]], b = unit(G.sword); row.slip = Math.max(row.slip, (Math.acos(Math.max(-1, Math.min(1, a[8] * b[8] + a[9] * b[9] + a[10] * b[10]))) * 180) / Math.PI) }
      }); return row
    }))
  })
  parentPort.postMessage('ready')
}

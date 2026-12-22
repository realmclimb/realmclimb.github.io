// 12-21 岩羊片段烤製：Meshy 動作＋實驗室招式 → map/c/ibex.json、map/c/ibex_combat.json（已貼地），
// 量測紀錄寫到 map/dev/animation/ibex_ground.json（測試與給 Astra 的交接用）。
// 用法（在 map/ 底下）：node dev/animation/ibex_bake.mjs [--meshy a.glb b.glb …] [--lab ibex_clips.json] [--json ibex_new2.json]
//   --json＝已整理成片段格式的檔（12-22 嗅聞、縮身）。找不到來源的片段沿用 c/ 裡現有的那段，不會被刪掉。
//   需要先有新的 g/ibex.json（dev/build/ibex_model.mjs 產生）。來源檔只讀。
// 量測與貼地規則見 dev/animation/ibex.mjs。
import { readFileSync, writeFileSync, existsSync } from 'node:fs'
import { createRequire } from 'node:module'
import { MESHY_SRC, LAB_SRC, JSON_SRC, BAKE, SURVEY, SEG, parseGlb, meshyClip, gameModel, measure, clipId } from './ibex.mjs'

const MAP = new URL('../../', import.meta.url)
const req = createRequire(import.meta.url)
const THREE = req(process.env.THREE || 'three')
const decoder = req(new URL('cc/meshopt_decoder.js', MAP).pathname)
await decoder.ready

const argv = process.argv.slice(2)
const list = (flag) => {
  const i = argv.indexOf(flag)
  if (i < 0) return null
  const out = []
  for (let k = i + 1; k < argv.length && !argv[k].startsWith('--'); k++) out.push(argv[k])
  return out
}
const meshySrc = list('--meshy') || MESHY_SRC
const labSrc = (list('--lab') || [LAB_SRC])[0]
const given = JSON.parse(readFileSync((list('--json') || [JSON_SRC])[0], 'utf8'))

// 遊戲模型
const gj = JSON.parse(readFileSync(new URL('g/ibex.json', MAP), 'utf8'))
const game = { json: gj, buffers: gj.buffers.map((b) => (b.uri ? readFileSync(new URL('g/' + b.uri, MAP)) : Buffer.alloc(0))) }
const model = gameModel(THREE, game, decoder)
console.log('模型 k＝' + model.k.toFixed(5) + '（身長 1.5 m）')

// 來源片段
const meshy = {}
for (const p of meshySrc) {
  if (!existsSync(p)) {
    console.log('找不到 ' + p + '（略過）')
    continue
  }
  const g = parseGlb(readFileSync(p))
  for (const a of g.json.animations || []) if (!meshy[a.name]) meshy[a.name] = { g, a, p }
}
const lab = JSON.parse(readFileSync(labSrc, 'utf8'))

const r5 = (v) => Math.round(v * 1e5) / 1e5
const sum = (rows) => {
  const a = rows.map((r) => r.low)
  return { min: Math.round(Math.min(...a)), max: Math.round(Math.max(...a)), mean: Math.round(a.reduce((x, y) => x + y, 0) / a.length) }
}

function retime(clip, S) {
  // 片段段落 from[0..3] 伸縮成 off＋to[0..2]
  const [a, b, c, d] = S.from,
    [w, s, r] = S.to
  const map = (t) => (t <= a ? t : t <= b ? a + ((t - a) / (b - a)) * w : t <= c ? a + w + ((t - b) / (c - b)) * s : a + w + s + ((Math.min(t, d) - c) / (d - c)) * r)
  for (const tr of clip.tracks) tr.times = tr.times.map(map)
  clip.duration = map(clip.duration)
}

const kept = (f) => JSON.parse(readFileSync(new URL('c/' + f + '.json', MAP), 'utf8'))
const outs = { ibex: kept('ibex'), ibex_combat: kept('ibex_combat') }
const past = JSON.parse(readFileSync(new URL('dev/animation/ibex_ground.json', MAP), 'utf8'))
const report = { k: model.k, len: 1.5, clips: past.clips, survey: past.survey }
for (const [name, B] of Object.entries(BAKE)) {
  if (B.by) continue
  let clip
  if (B.src) {
    const m = meshy[B.src]
    if (!m) {
      console.log('缺少 Meshy 片段 ' + B.src + '（' + name + ' 不烤）')
      continue
    }
    clip = meshyClip(m.g, m.a, name)
  } else {
    clip = JSON.parse(JSON.stringify(B.json ? given[B.json] : lab[B.lab]))
    clip.name = name
    clip.uuid = clipId(name)
    clip.tracks = clip.tracks.filter((t) => (B.json ? t.name === 'root.position' || t.name.endsWith('.quaternion') : !t.name.endsWith('.scale')))
  }
  if (B.seg) retime(clip, SEG[B.seg])
  const root = clip.tracks.find((t) => t.name === 'root.position')
  const before = measure(THREE, model, clip)
  const n = root.times.length,
    v = root.values
  // 水平根位移：循環片段整段漂移去掉（同野鹿 Sprint），保留每步的左右晃動
  let drift = 0
  if (B.loop) {
    drift = Math.hypot(v[3 * (n - 1)] - v[0], v[3 * (n - 1) + 2] - v[2]) * model.k
    for (let j = 0; j < n; j++) {
      const u = j / (n - 1)
      for (const ax of [0, 2]) v[3 * j + ax] -= u * (v[3 * (n - 1) + ax] - v[ax])
    }
  }
  // 量測時間與 root 關鍵格一一對應（measure 以 root.position 的時間取樣）
  // gait 照野鹿 Sprint：只消除下陷（低於地面的格往上抬），騰空的格保留
  const fix = B.ground === 'gait' ? before.map((r) => Math.min(0, r.low)) : before.map((r) => r.low)
  for (let j = 0; j < n; j++) v[3 * j + 1] -= fix[j] / (1000 * model.k)
  const after = measure(THREE, model, clip)
  // 步速（combat.js STRIDE：1 倍速、身長 1.5 m 時著地的蹄往後掃的速度）：四蹄離地 12 毫米內、且正往後掃的格，
  // 總位移 ÷ 總時間。Meshy 片段著地時蹄會往前拖（腳尖拖地），那幾格不算。
  let disp = 0,
    dur = 0
  if (B.loop)
    for (let j = 1; j < after.length; j++)
      for (let f = 0; f < 4; f++) {
        const d = after[j - 1].fz[f] - after[j].fz[f]
        if (after[j].feet[f] < 12 && after[j - 1].feet[f] < 12 && d > 0) {
          disp += d
          dur += after[j].t - after[j - 1].t
        }
      }
  const stride = dur > 0 ? disp / dur : 0
  const ys = before.map((r, j) => r.t)
  report.clips[name] = {
    src: B.src || (B.json ? 'json:' + B.json : 'lab:' + B.lab),
    ground: B.ground,
    duration: r5(clip.duration),
    frames: n,
    before: sum(before),
    after: sum(after),
    lowBefore: before.map((r) => Math.round(r.low)),
    lowAfter: after.map((r) => Math.round(r.low)),
    feetBefore: before.map((r) => r.feet.map(Math.round)),
    drift: Math.round(drift * 1000),
    stride: r5(stride),
    times: ys.map(r5),
  }
  for (const tr of clip.tracks) {
    tr.times = tr.times.map((t) => Math.round(t * 1e4) / 1e4)
    tr.values = tr.values.map(r5)
  }
  clip.duration = r5(clip.duration)
  outs[B.out][name] = clip
  console.log(name.padEnd(16), ('離地 前 ' + JSON.stringify(report.clips[name].before) + ' 後 ' + JSON.stringify(report.clips[name].after)).padEnd(80), B.loop ? '漂移 ' + report.clips[name].drift + ' mm　步速 ' + stride.toFixed(2) + ' m/s' : '')
}
for (const s of SURVEY) {
  const m = meshy[s]
  if (!m) continue
  const clip = meshyClip(m.g, m.a, s)
  const rows = measure(THREE, model, clip)
  const root = clip.tracks.find((t) => t.name === 'root.position').values
  const ry = root.filter((_, i) => i % 3 === 1)
  report.survey[s] = {
    duration: r5(clip.duration),
    low: sum(rows),
    lowRaw: rows.map((r) => Math.round(r.low)),
    rootRise: Math.round((Math.max(...ry) - Math.min(...ry)) * model.k * 1000),
    drift: Math.round(Math.hypot(root.at(-3) - root[0], root.at(-1) - root[2]) * model.k * 1000),
  }
  console.log(('（只量）' + s).padEnd(22), JSON.stringify(report.survey[s].low), '根骨上下 ' + report.survey[s].rootRise + ' mm　漂移 ' + report.survey[s].drift + ' mm')
}
for (const [f, o] of Object.entries(outs)) writeFileSync(new URL('c/' + f + '.json', MAP), JSON.stringify(o))
writeFileSync(new URL('dev/animation/ibex_ground.json', MAP), JSON.stringify(report))
console.log('已寫 c/ibex.json、c/ibex_combat.json、dev/animation/ibex_ground.json')

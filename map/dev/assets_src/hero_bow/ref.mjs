// 從原始 GLB 取參考樣本（ref_samples.json），讓 hero_bow 測試在沒有原檔的電腦上也能核對轉檔。
// 用法（在 map/ 底下）：node dev/assets_src/hero_bow/ref.mjs 原檔1.glb [原檔2.glb ...]
//   原檔檔名結尾要對得上 bow_cuts.json 的 sources（建模網站下載的檔名前面可以多前綴）。
// 取樣：每段用到的原片，第 f0、f1 格與中間每 10 格；每格一列＝髖部位置 3 個數＋bones 順序的旋轉各 4 個數，5 位小數。
import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { clipFrames, readGlb } from './glb.mjs'

const here = dirname(fileURLToPath(import.meta.url))
export const STEP = 10

export function refFrames(cuts) {
  const want = {}
  for (const s of Object.values(cuts.segments)) {
    const set = (want[s.clip] ||= new Set())
    set.add(s.f0).add(s.f1)
    for (let f = s.f0; f <= s.f1; f += STEP) set.add(f)
  }
  return Object.fromEntries(Object.entries(want).map(([k, v]) => [k, [...v].sort((a, b) => a - b)]))
}

export function sourceOf(cuts, clip) {
  return Object.keys(cuts.sources).find((f) => cuts.sources[f].includes(clip))
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cuts = JSON.parse(readFileSync(join(here, 'bow_cuts.json'), 'utf8'))
  const glbs = {}
  for (const p of process.argv.slice(2)) {
    const src = Object.keys(cuts.sources).find((f) => p.endsWith(f))
    if (!src) throw Error(`${p} 對不上 bow_cuts.json 的 sources`)
    glbs[src] = readGlb(p)
  }
  const out = { 說明: '原始 GLB 的參考樣本（ref.mjs 產生）。clips[片段][格]＝[髖部位置 x,y,z（Meshy 1 m 尺度）, 再依 bones 順序每骨旋轉 x,y,z,w]', bones: null, clips: {} }
  const r5 = (x) => Math.round(x * 1e5) / 1e5
  for (const [clip, frames] of Object.entries(refFrames(cuts))) {
    const src = sourceOf(cuts, clip)
    if (!glbs[src]) throw Error(`缺原檔 ${src}`)
    const fr = clipFrames(glbs[src], clip, frames)
    out.bones ||= Object.keys(fr[frames[0]].q).sort()
    out.clips[clip] = Object.fromEntries(frames.map((f) => [f, fr[f].hips.concat(...out.bones.map((b) => fr[f].q[b])).map(r5)]))
  }
  writeFileSync(join(here, 'ref_samples.json'), JSON.stringify(out))
  console.log('參考樣本', Object.entries(out.clips).map(([k, v]) => `${k} ${Object.keys(v).length} 格`).join('、'))
}

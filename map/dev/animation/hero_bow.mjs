// 12-21 弓箭動作（c/hero_bow.json，dev/assets_src/hero_bow/ 的 g2c.py → bake.py 產生；剪段與招式表在 bow_cuts.json）。
// 目前只有 ?bowlab 檢視工具會載入這支；遊戲本體沒有 import，正式站不會下載。
// 套用方式跟主角劍術 Meshy 動作相同：
// - 男身直接套，髖高乘「身體靜止髖高 ÷ 0.4316」（0.4316＝Meshy 1 m 尺度的靜止髖高）
// - 女身經 hero_retarget.mjs 的 femaleMeshyParser（它自己乘女身髖高倍率），再補 liftF（遊戲公尺；女身最低鞋底對齊男身的差量，各段不同，見 femaleLifts）
export const BOW_FPS = 30
export const MESHY_HIP = 0.4316
const HIPS = 'mixamorigHips.position'

// bow_cuts.json → 各段女身補高（片段沒寫就用最外層的 liftF）
export function femaleLifts(cuts) {
  return Object.fromEntries(Object.entries(cuts.segments).map(([k, s]) => [k, s.liftF ?? cuts.liftF ?? 0]))
}

// 每次呼叫都產生新的片段與軌道，不改共用的 JSON。female 是 femaleMeshyParser 回傳的 parse 函式；liftF 可給數字或 { 段名: 數字 }。
export function bowClips(THREE, json, { sex, hipY, female, liftF = 0 }) {
  if (sex !== 'm' && sex !== 'f') throw Error('bowClips：sex 只能是 m 或 f')
  if (sex === 'm' && !(hipY > 0)) throw Error('bowClips：男身要給靜止髖高 hipY')
  if (sex === 'f' && typeof female !== 'function') throw Error('bowClips：女身要給 femaleMeshyParser')
  const out = {}
  for (const name in json) {
    const clip = sex === 'f' ? female(json[name]) : THREE.AnimationClip.parse(json[name])
    for (const t of clip.tracks) {
      if (t.name !== HIPS) continue
      const v = t.values
      if (sex === 'm') for (let i = 0; i < v.length; i++) v[i] *= hipY / MESHY_HIP
      else {
        const add = typeof liftF === 'number' ? liftF : liftF[name] ?? 0
        for (let i = 1; i < v.length; i += 3) v[i] += add
      }
    }
    out[name] = clip
  }
  return out
}

// 剪出第 f0～f1 格（含頭尾，30 fps）重新取樣成新片段。只有一格的靜止軌照抄。
// 不用 THREE.AnimationUtils.subclip：它會把「只存第 0 格」的靜止軌在 f0>0 時整條丟掉，骨頭就停在上一個動作。
export function cutClip(THREE, clip, f0, f1, name = `${clip.name}[${f0}-${f1}]`) {
  const n = Math.round(f1 - f0)
  if (!(n > 0) || f0 < 0 || f1 / BOW_FPS > clip.duration + 1e-3) throw Error(`${clip.name} 剪段超出範圍：${f0}–${f1}`)
  const times = new Float32Array(n + 1)
  for (let i = 0; i <= n; i++) times[i] = i / BOW_FPS
  const tracks = clip.tracks.map((t) => {
    if (t.times.length === 1) return t.clone()
    const size = t.getValueSize(), values = new Float32Array((n + 1) * size)
    const interp = t.createInterpolant()
    for (let i = 0; i <= n; i++) values.set(interp.evaluate((f0 + i) / BOW_FPS), i * size)
    return new t.constructor(t.name, times.slice(), values)
  })
  return new THREE.AnimationClip(name, n / BOW_FPS, tracks)
}

// 招式（bow_cuts.json 的 moves）→ 每一步的剪好片段。frames＝這一步的格數；release＝這一步裡開手放箭的格（沒有就是 -1）。
export function moveSteps(THREE, clips, cuts, move) {
  return move.steps.map((s) => {
    const seg = cuts.segments[s.seg], src = clips[s.seg]
    if (!seg || !src) throw Error(`${move.id}：找不到片段 ${s.seg}`)
    const whole = s.f0 === 0 && Math.abs(s.f1 / BOW_FPS - src.duration) < 1e-3
    const rel = seg.release == null ? -1 : seg.release - s.f0
    return {
      seg: s.seg, f0: s.f0, f1: s.f1, speed: s.speed || 1, hold: !!s.hold, frames: s.f1 - s.f0,
      src: seg.clip, srcF0: seg.f0 + s.f0, release: rel >= 0 && rel <= s.f1 - s.f0 ? rel : -1,
      clip: whole ? src : cutClip(THREE, src, s.f0, s.f1, `${move.id}:${s.seg}`),
    }
  })
}

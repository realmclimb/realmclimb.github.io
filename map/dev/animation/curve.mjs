// 原片每秒 30 格、格與格之間走直線：腿在鍵上速度突然變，60 Hz 看起來一頓一頓（野鹿角頂單段 198 處、岩羊衝撞 227 處）。
// 載入時整理一次：改走平滑曲線、濾掉比一格還短的抖動，再取成每秒 60 格。片段長度、命中時刻不變，不動檔案。
const STEP = 1 / 120
// 播到一半才換鍵距的片段（對時壓縮過）抖動比較長，多濾一點，單位秒
const WIDE = { deer_charge: 0.026, ibex_ram: 0.024, B_charge: 0.024, boar_charge: 0.02, M_leopard_skill_feipu: 0.022, M_wolf_dead: 0.02, B_wolf_dead: 0.02, D_horse_Sprint: 0.024, I_horse_Sprint: 0.02, I_horse_Canter: 0.02 }
// 在 Blender 重烘過落蹄的走跑（animation/blender/stride.py），腿骨本來就是每秒 60 格，不能再濾，濾了著地段會不等速
const BAKED = /^(D_fawn_walk02|ibex_trot|D_horse_Sprint|I_fawn_walk02|I_horse_Canter|I_horse_Sprint|B_step|B_trot|B_gallop)$/
export function smoothClip(T, clip, sigma = WIDE[clip.name] ?? 0.013) {
  if (!clip || clip.smooth) return clip
  clip.smooth = true
  const span = clip.duration
  // 單次動作（受擊、縮身）頭尾也常是同一個站姿，不能當循環，不然開頭會借到結尾的速度
  const loop = /idle|rest|stand|step|walk|trot|run|gallop|canter|sprint|loop/i.test(clip.name) && clip.tracks.every((t) => {
    const n = t.getValueSize(), v = t.values, k = v.length - n
    if (!t.name.endsWith('quaternion') || k <= 0) return true
    let dot = 0
    for (let j = 0; j < n; j++) dot += v[j] * v[k + j]
    return Math.abs(dot) > 0.9995
  })
  const wide = Math.ceil((2.6 * sigma) / STEP), kernel = []
  let total = 0
  for (let i = -wide; i <= wide; i++) total += kernel[i + wide] = Math.exp(-0.5 * ((i * STEP) / sigma) ** 2)
  for (const track of clip.tracks) {
    const n = track.getValueSize(), { times } = track, quat = n === 4 && track.name.endsWith('quaternion'), count = times.length
    if (count < 4 || !/quaternion$|position$/.test(track.name)) continue
    // 平滑後重新貼地過的身體高度（animation/ground_bake.mjs）照用
    if (track.name === 'root.position' && (count - 1) / (times[count - 1] - times[0]) > 55) continue
    if (BAKED.test(clip.name) && (count - 1) / (times[count - 1] - times[0]) > 55) continue
    const v = Float64Array.from(track.values)
    // 四元數相鄰兩鍵取同一側
    if (quat) for (let i = n; i < v.length; i += n) if (v[i] * v[i - 4] + v[i + 1] * v[i - 3] + v[i + 2] * v[i - 2] + v[i + 3] * v[i - 1] < 0) for (let j = 0; j < 4; j++) v[i + j] = -v[i + j]
    // 幾乎不動的骨頭不用整理
    let move = 0
    for (let i = 2 * n; i < v.length; i += n) for (let j = 0; j < n; j++) move = Math.max(move, Math.abs(v[i + j] - 2 * v[i - n + j] + v[i - 2 * n + j]))
    if (move < (quat ? 0.004 : 0.0015)) continue
    const t0 = times[0], t1 = times[count - 1], closed = loop && quat
    // 頭尾接得起來的循環片段，兩端向另一端借；其他的停在端點
    const flip = closed && v[0] * v[v.length - 4] + v[1] * v[v.length - 3] + v[2] * v[v.length - 2] + v[3] * v[v.length - 1] < 0 ? -1 : 1
    const key = (i, j) => (i < 0 ? (closed ? flip * v[(count - 1 + i) * n + j] : v[j]) : i >= count ? (closed ? flip * v[(i - count + 1) * n + j] : v[(count - 1) * n + j]) : v[i * n + j])
    const at = (i) => (i < 0 ? (closed ? times[count - 1 + i] - t1 + t0 : t0 + i / 30) : i >= count ? (closed ? times[i - count + 1] - t0 + t1 : t1 + (i - count + 1) / 30) : times[i])
    const m = Math.round((t1 - t0) / STEP), fine = new Float64Array((m + 1 + 2 * wide) * n)
    let k = -1
    for (let s = -wide; s <= m + wide; s++) {
      const x = t0 + ((t1 - t0) * s) / m
      if (s === -wide) for (k = -1; k > -count && at(k) > x; k--);
      while (k < count + 2 * wide && at(k + 1) <= x) k++
      const a = at(k - 1), b = at(k), c = at(k + 1), d = at(k + 2), h = Math.max(1e-6, c - b), u = Math.min(1, Math.max(0, (x - b) / h)), u2 = u * u, u3 = u2 * u
      for (let j = 0; j < n; j++) {
        const p0 = key(k - 1, j), p1 = key(k, j), p2 = key(k + 1, j), p3 = key(k + 2, j)
        const m1 = (h * (p2 - p0)) / Math.max(1e-6, c - a), m2 = (h * (p3 - p1)) / Math.max(1e-6, d - b)
        fine[(s + wide) * n + j] = (2 * u3 - 3 * u2 + 1) * p1 + (u3 - 2 * u2 + u) * m1 + (3 * u2 - 2 * u3) * p2 + (u3 - u2) * m2
      }
    }
    const frames = Math.max(1, Math.round((t1 - t0) * 60)), out = new Float32Array((frames + 1) * n), when = new Float32Array(frames + 1)
    for (let f = 0; f <= frames; f++) {
      const c = Math.round((f * m) / frames) + wide
      when[f] = f === frames ? t1 : t0 + ((t1 - t0) * f) / frames
      let len = 0
      for (let j = 0; j < n; j++) {
        let sum = 0
        for (let i = -wide; i <= wide; i++) sum += kernel[i + wide] * fine[(c + i) * n + j]
        out[f * n + j] = sum / total
        len += out[f * n + j] ** 2
      }
      if (quat) for (let j = 0; j < 4; j++) out[f * 4 + j] /= Math.sqrt(len)
    }
    // 不循環的片段頭尾姿勢照舊
    if (!closed) for (let j = 0; j < n; j++) ((out[j] = v[j]), (out[frames * n + j] = v[v.length - n + j]))
    track.times = when
    track.values = out
  }
  return clip
}

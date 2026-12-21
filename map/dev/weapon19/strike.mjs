// 只定義演練節拍，不寫入戰鬥判定。相鄰斬擊在上一刀順勢帶回時接手。
// 片段與全動作長度，單位秒。下方各節點使用正規化的時間。
export const attacks = [
  ['cut1', '第一刀 · 斜斬', 'A1', 1.55],
  ['cut2', '第二刀 · 橫掃', 'A2', 1.55],
  ['cut3', '第三刀 · 直劈', 'A3', 1.84],
  ['chain', '普攻三連', 'A1', 3.2],
  ['charge', '蓄力重擊', 'HV', 3],
  ['bash', '盾擊', 'BLOCKHIT', 1.65],
]
// 手掌相對肩心的位移、偏航、仰角、刃面滾轉。第一刀橫跨身前，第二刀由左往右回掃，末刀立刃後下劈。
const rest = [-0.047, -0.124, 0.365, -0.458, 0.615, 0.45]
const prep1 = [-0.144, -0.018, 0.32, -1.23, 0.68, 0.06],
  end1 = [0.09, -0.185, 0.366, 1.13, -0.31, 0.55]
const prep2 = [0.112, -0.108, 0.343, 1.28, 0.13, 0.01],
  end2 = [-0.152, -0.145, 0.347, -1.31, 0.14, -0.18]
const high = [-0.069, 0.107, 0.338, -0.29, 1.39, 1.51],
  low = [-0.047, -0.246, 0.44, 0, -0.134, 1.4]
const hit1 = [-0.018, -0.107, 0.435, 0, 0.105, 0.7],
  hit2 = [-0.047, -0.096, 0.42, 0, 0.08, -0.08],
  hit3 = [-0.035, -0.082, 0.45, 0, 0.02, 1.54]
const arcs = {
  cut1: [
    [0, ...rest],
    [0.29, ...prep1],
    [0.43, ...hit1],
    [0.59, ...end1],
    [0.72, 0.045, -0.18, 0.35, 0.87, -0.18, 0.65],
    [1, ...rest],
  ],
  cut2: [
    [0, ...rest],
    [0.29, ...prep2],
    [0.42, ...hit2],
    [0.61, ...end2],
    [0.75, -0.12, -0.146, 0.356, -1.06, 0.24, -0.07],
    [1, ...rest],
  ],
  cut3: [
    [0, ...rest],
    [0.33, ...high],
    [0.425, -0.05, 0.093, 0.399, -0.125, 1.04, 1.52],
    [0.52, ...hit3],
    [0.62, ...low],
    [0.73, ...low],
    [1, ...rest],
  ],
  chain: [
    [0, ...rest],
    [0.146, ...prep1],
    [0.218, ...hit1],
    [0.304, ...end1],
    [0.377, ...prep2],
    [0.45, ...hit2],
    [0.524, ...end2],
    [0.61, -0.147, 0.008, 0.31, -0.99, 0.92, 0.56],
    [0.673, ...high],
    [0.752, ...hit3],
    [0.816, ...low],
    [0.87, ...low],
    [1, ...rest],
  ],
  charge: [
    [0, ...rest],
    [0.19, -0.147, 0.05, 0.306, -1, 0.95, 0.9],
    [0.36, -0.135, 0.113, 0.325, -0.66, 1.3, 1.23],
    [0.535, ...high],
    [0.586, -0.06, 0.122, 0.334, -0.23, 1.48, 1.5],
    [0.672, ...hit3],
    [0.742, ...low],
    [0.823, ...low],
    [1, ...rest],
  ],
}
const clipHit = { A1: 0.188 / 0.5, A2: 0.26 / 0.4667, A3: 0.336 / 0.7333, HV: 0.657 / 1.1333 }
const beats = {
  cut1: [['A1', 0.085, 0.43, 0.83]],
  cut2: [['A2', 0.04, 0.42, 0.83]],
  cut3: [['A3', 0.09, 0.52, 0.86]],
  chain: [
    ['A1', 0.055, 0.218, 0.361],
    ['A2', 0.29, 0.45, 0.58],
    ['A3', 0.51, 0.752, 0.923],
  ],
  charge: [['HV', 0.06, 0.672, 0.89]],
  bash: [['BLOCKHIT', 0.31, 0.46, 0.83]],
}
export function attackTurn(id, u, dual, curve, out) {
  curve(arcs[id], u, out)
  return (dual ? 0.26 : 0.18) * out[3] + (dual ? 0.186 : 0.24)
}
export function attackBody(id, u, sample, smooth) {
  const steps = beats[id]
  let weight = 0
  for (let i = 0; i < steps.length; i++) {
    const [clip, a, hit, b] = steps[i]
    if (u < a || u > b) continue
    const f = clipHit[clip] || 0.15
    const w =
      (id === 'bash' ? 1 : 0.43) *
      smooth(a, i ? steps[i - 1][3] : a + 0.105, u) *
      (1 - smooth(steps[i + 1]?.[1] ?? b - 0.13, b, u))
    const phase = u < hit ? (f * (u - a)) / (hit - a) : f + ((1 - f) * (u - hit)) / (b - hit)
    sample(clip, phase, w)
    weight += w
  }
  sample('IDLE', u, 1 - weight)
}
export function attackGrip(p, id, u, curve, smooth, out) {
  if (id === 'bash') {
    const brace = smooth(0.04, 0.26, u) * (1 - smooth(0.66, 0.95, u))
    const lunge = smooth(0.295, 0.445, u) * (1 - smooth(0.48, 0.68, u))
    p.shield.set(
      0.31 - 0.135 * brace - 0.09 * lunge,
      -0.148 + 0.117 * brace,
      0.17 + 0.072 * brace + 0.22 * lunge,
    )
    p.turn = 1.04 - 0.63 * brace - 0.41 * lunge
    p.bank = -0.26 * brace
    p.point.x -= 0.068 * brace
    p.dir.x -= 0.52 * brace
    return
  }
  const keys = arcs[id]
  curve(keys, u, out)
  const [x, y, z, yaw, elev, roll] = out
  const swing = smooth(0.01, 0.19, u) * (1 - smooth(0.78, 0.99, u))
  const a = yaw * (p.dual ? 1 : 0.83),
    e = elev * (p.dual ? 1 : 0.93)
  const dx = Math.sin(a) * Math.cos(e),
    dy = Math.sin(e),
    dz = Math.cos(a) * Math.cos(e)
  if (p.dual) {
    p.point.set(x * 0.67, y - 0.03 * swing, z + 0.054 * swing)
    p.outward = 1.46 * swing * smooth(0.0, 0.52, -dx) * smooth(0.005, 0.085, dy)
    p.point.y -= 0.033 * smooth(0.86, 1.21, elev)
    const drive =
      id === 'cut3' || id === 'chain' || id === 'charge'
        ? smooth(0.36, 1.36, roll) * smooth(0.56, 0.155, dy)
        : 0
    p.point.y += (-0.194 - p.point.y) * drive * 0.68
    p.point.x += (-0.033 - p.point.x) * drive * 0.84
    // 低位時沉肘，讓柄尾從胸口下方通過。
    p.point.y -= 0.042 * swing * (1 - smooth(0.18, 0.45, dy))
    p.dir.set(dx, dy, dz)
    p.front = 0.68 + swing * (-0.29 + 0.31 * smooth(0.45, 1, elev)) - 0.34 * drive
  } else {
    p.point.set(x - 0.156 + 0.12 * smooth(0.5, 1.13, elev), y, z + 0.074 * swing)
    p.point.x -= 0.094 * (1 - swing)
    p.point.y -= 0.08 * (1 - swing)
    p.point.z -= 0.15 * (1 - swing)
    p.dir.set(-0.48 + swing * (dx + 0.48), -0.32 + swing * (dy + 0.32), 1 + swing * (dz - 1))
    p.shield.set(0.317 + 0.103 * swing, -0.163 + 0.04 * swing, 0.164 - 0.14 * swing)
    p.turn += 0.43 * swing
    p.flare = 0.87 * swing * (1 - smooth(0.09, 0.58, dy))
    p.front = 0.18 + 0.1 * swing * smooth(0.21, 1, elev)
  }
  p.edge = 0.45 + swing * (roll - 0.45)
}

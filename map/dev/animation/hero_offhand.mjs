// 舊的單手劍片段，左手肘的方位和人相反：前臂折回上臂、往身後翻上去。
// 左手空著，載入時整條重排一次：上臂揮的方向不變，手肘改往自然那側彎，彎度、扭轉和手腕各有上限。
// 只動這幾段片段的左臂；右手、軀幹、腳與時間都不碰。
const CLIPS = new Set(['1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Slice_Horizontal', '1H_Melee_Attack_Stab', '1H_Melee_Attack_Chop'])
const DEG = Math.PI / 180
const HINGE = 32 * DEG, // 兩套身體手肘平常彎的方位
  SWAY = 45 * DEG,
  ROLL = 70 * DEG,
  WRIST = 26 * DEG
const cap = (x, from, room) => (x <= from ? x : from + room * (1 - Math.exp((from - x) / room)))

export function offhand(T, clip) {
  if (!CLIPS.has(clip.name)) return
  const track = (n) => clip.tracks.find((t) => t.name === 'mixamorigLeft' + n + '.quaternion')
  const arm = track('Arm'), fore = track('ForeArm'), hand = track('Hand')
  if (!arm || !fore || !hand || fore.times.length !== hand.times.length || arm.times.length !== hand.times.length) return
  const up = new T.Vector3(0, 1, 0), dir = new T.Vector3(), q = new T.Quaternion(), swing = q.clone(), roll = q.clone()
  // 拆成「長軸指向哪」和「繞長軸轉多少」
  const split = (v, i) => {
    q.fromArray(v, i).normalize()
    dir.copy(up).applyQuaternion(q)
    swing.setFromUnitVectors(up, dir)
    roll.copy(swing).invert().multiply(q)
    return { bend: Math.acos(Math.min(1, Math.max(-1, dir.y))), way: Math.atan2(dir.x, dir.z), roll: 2 * Math.atan2(roll.y, roll.w) }
  }
  const join = (out, i, bend, way, r) => {
    dir.set(Math.sin(bend) * Math.sin(way), Math.cos(bend), Math.sin(bend) * Math.cos(way))
    swing.setFromUnitVectors(up, dir).multiply(roll.setFromAxisAngle(up, r)).toArray(out, i)
  }
  const n = fore.times.length, keys = []
  for (let k = 0; k < n; k++) {
    const f = split(fore.values, 4 * k), h = split(hand.values, 4 * k)
    keys.push({ bend: cap(f.bend, 95 * DEG, 20 * DEG), way: SWAY * Math.sin(f.way - HINGE), roll: ROLL * Math.sin(f.roll + h.roll),
      x: cap(h.bend, 12 * DEG, WRIST - 12 * DEG) * Math.sin(h.way), z: cap(h.bend, 12 * DEG, WRIST - 12 * DEG) * Math.cos(h.way) })
  }
  // 正弦把轉過頭的角度收回來，不會在 180 度兩側跳號；再和前後兩格平均，手臂才不會忽快忽慢
  const W = [0.06, 0.24, 0.4, 0.24, 0.06]
  const soft = (k, name) => W.reduce((s, w, j) => s + w * keys[Math.min(n - 1, Math.max(0, k + j - 2))][name], 0)
  const upper = Float32Array.from(arm.values), a = Float32Array.from(fore.values), b = Float32Array.from(hand.values)
  for (let k = 0; k < n; k++) {
    // 上臂原本有一格轉三十幾度，同樣和鄰近幾格平均
    q.fromArray(arm.values, 4 * k)
    swing.set(0, 0, 0, 0)
    W.forEach((w, j) => {
      roll.fromArray(arm.values, 4 * Math.min(n - 1, Math.max(0, k + j - 2)))
      const s = roll.dot(q) < 0 ? -w : w
      swing.set(swing.x + s * roll.x, swing.y + s * roll.y, swing.z + s * roll.z, swing.w + s * roll.w)
    })
    swing.normalize().toArray(upper, 4 * k)
    const r = soft(k, 'roll'), x = soft(k, 'x'), z = soft(k, 'z')
    join(a, 4 * k, soft(k, 'bend'), HINGE + soft(k, 'way'), r * 0.6)
    join(b, 4 * k, Math.hypot(x, z), Math.atan2(x, z), r * 0.4)
  }
  arm.values = upper
  fore.values = a
  hand.values = b
}

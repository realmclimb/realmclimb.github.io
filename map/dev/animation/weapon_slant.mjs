// 握柄在掌心裡斜多少（度）：武器資料、手指形狀、播放器共用的唯一定義。不 import 任何東西，各分支放同一份。
// 內部一律是 [第一階, 第二階]：第一階＝平常的斜握，第二階＝刀拖在身後或反手時斜得更多。不是左右手，兩手共用同一組。
// 外面可以給單一數值（只有一階）、[a] 或 [a, b]；0、空值、NaN、負數都當成不斜（null）。
export const SLANT = { tw: [26, 42] }

export function slantOf(value) {
  const list = (Array.isArray(value) ? value : [value]).map(Number).filter((a) => Number.isFinite(a) && a > 0).sort((a, b) => a - b)
  return list.length ? [list[0], list.at(-1)] : null
}

// 實際斜了幾度 → 0～2：0＝與指根平行，1＝第一階，2＝第二階。只有一階時最多到 1
export function leanOf(value, degrees) {
  const pair = slantOf(value)
  if (!pair || !(degrees > 0)) return 0
  const [a, b] = pair
  return degrees <= a ? degrees / a : b > a ? Math.min(2, 1 + (degrees - a) / (b - a)) : 1
}

// 三份手指形狀（不斜、第一階、第二階）在 lean 處的值
export const blend = (flat, first, second, lean) => {
  const x = Math.max(0, Math.min(2, lean || 0))
  return x <= 1 ? flat + x * (first - flat) : first + (x - 1) * (second - first)
}

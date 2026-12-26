// 試用模型與動作共用公尺單位。SH1 原檔包含量化誤差，取實際最大直徑。
export const SHIELD_DIAMETER = 0.6

export function shieldScale(mesh) {
  const geometry = mesh.geometry
  if (!geometry.boundingBox) geometry.computeBoundingBox()
  const { min, max } = geometry.boundingBox
  const diameter = Math.max(
    (max.x - min.x) * Math.abs(mesh.scale.x),
    (max.y - min.y) * Math.abs(mesh.scale.y),
  )
  if (!Number.isFinite(diameter) || diameter <= 0) throw Error('SH1 盾面尺寸錯誤')
  return SHIELD_DIAMETER / diameter
}

// 雙刀放大（製作人 12-23、12-27：太小）。z＝沿刀軸，0 是掌心；刀身寬 1.75 倍、厚 1.7 倍，刀尖到掌心 68 公分（原模型 51），
// 柄加粗到半徑約 2 公分、柄尾略張開，剛好握滿一手。只改外觀，攻擊距離由遊戲規則決定，不看模型。
export const TWIN = { tip: 0.68, half: 0.031 }
const step = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
export function broaden(v) {
  const z = v.z, handle = 1.26 + 0.36 * (1 - step(-0.074, -0.056, z)), up = step(0.088, 0.102, z)
  v.x *= handle + (1.75 - handle) * up
  v.y *= handle + (1.7 - handle) * up
  if (z > 0.1) v.z = 0.1 + (z - 0.1) * 1.418
  return v
}

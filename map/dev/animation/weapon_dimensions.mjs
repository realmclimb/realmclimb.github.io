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

import { fitting } from '../animation/weapon_still/base.mjs'
import { handle, guardSpace } from '../animation/weapon_still/fingers.mjs'
export function still(T, ex, id, back) {
  const scene = fitting(T, ex),
    { model, rig, v, at, pose, hold, basis, rest } = scene
  const { bow, bag, staff, right, left } = rig.gear
  // 原演練的背帶扣環是道具子節點。試裝改用獨立掛具，手持時不能留下背扣。
  for (const obj of Object.values(rig.gear)) for (const child of obj.children.slice(1)) child.visible = false
  const up = v(0, 1, 0),
    front = v(0, 0, 1),
    Z = v(0, 0, 1)
  if (back || id === 'bo') rest(false)
  if (back || id === 'st') rest(true)
  if (id === 'bo') {
    handle(T, bow, 0.02, -0.079, 0.088, true)
    const top = (back ? v(-0.53, 0.848, 0) : v(-0.36, 0.935, 0)).normalize(),
      anchor = back
        ? at(-0.126, -0.14, model.sex === 'm' ? -0.227 : -0.239)
        : at(-0.141, -0.133, model.sex === 'm' ? -0.228 : -0.244)
    pose('bag', bag, anchor, new T.Quaternion().setFromUnitVectors(up, top))
    // QV1 自帶一束箭，袋口封閉。靜態展示不再疊一支 AR1 穿過原箭束。
    // 握把在左掌內，弓弦沿兩端既有弓梢缺口。背弓時向左轉，讓弓臂避開箭袋。
    const h = back ? at(0.065, -0.1, model.sex === 'm' ? -0.214 : -0.202) : at(0.31, -0.168, 0.27)
    const d = back ? v(-0.69, 0.724, -0.17).normalize() : v(0.236, 0.967, 0.054).normalize()
    const rotation = new T.Quaternion().setFromUnitVectors(up, d)
    rotation.multiply(new T.Quaternion().setFromAxisAngle(up, back ? 0.8 : -0.74))
    pose('bow', bow, h, rotation)
    if (!back) hold(true, h, d, v(0.201, -0.152, 0.877))
    const string = ex.player.bow.strings[0]
    string.scale.y = (2 * 0.878 * 1.15) / 1.9
    pose(
      'string',
      string,
      v(0, 0, (-0.322 * 1.15) / 1.9)
        .applyQuaternion(rotation)
        .add(h),
      rotation,
    )
  } else if (id === 'st') {
    handle(T, staff, 0.02, -0.126, 0.187)
    const d = (back ? v(-0.61, 0.792, 0) : v(-0.099, 0.988, 0.119)).normalize()
    const h = back ? at(-0.056, -0.111, model.sex === 'm' ? -0.205 : -0.193) : at(-0.316, -0.183, 0.215)
    pose('staff', staff, h, new T.Quaternion().setFromUnitVectors(Z, d))
    if (!back) hold(false, h, d, v(-0.33, 0.007, 0.829))
  } else {
    for (const s of [-1, 1]) {
      const blade = s > 0 ? left : right
      guardSpace(T, blade, false)
      const h = back
        ? at(s * 0.188, -0.348, model.sex === 'm' ? (s > 0 ? -0.15 : -0.148) : s > 0 ? -0.165 : -0.163)
        : at(s * 0.283, -0.206, 0.261)
      const d = (back ? v(-s * 0.939, 0.34, s > 0 ? -0.09 : -0.279) : v(s * 0.607, 0.756, 0.243)).normalize()
      pose(s > 0 ? 'left' : 'right', blade, h, basis(d, back ? v(0, 0, -1) : front))
      if (!back) hold(s > 0, h, d, v(s * 0.112, -0.427, 0.768), 0.016)
    }
  }
  return scene
}

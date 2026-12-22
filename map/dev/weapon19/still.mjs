import { fitting } from '../animation/weapon_still/base.mjs'
import { handle, guardSpace } from '../animation/weapon_still/fingers.mjs'
export function still(T, ex, id, back, cm = 60) {
  const scene = fitting(T, ex),
    { rig, v, at, pose, hold, basis, rest } = scene
  const { great, blade, shield } = rig,
    dual = id === 'gs'
  const front = v(0, 0, 1),
    up = v(0, 1, 0),
    identity = new T.Quaternion()
  if (![60, 65].includes(cm)) throw Error('請選 60 或 65 公分')
  shield.children[0].scale.setScalar(cm / 190)
  guardSpace(T, great, true)
  handle(T, great, 0.02, -0.219, 0.111)
  handle(T, blade, 0.02, -0.116, 0.069)
  if (back) {
    rest(true)
    rest(false)
    const male = scene.model.sex === 'm'
    const d = dual ? v(0.695, -0.715, 0.032).normalize() : v(0.73, -0.74, 0.04).normalize()
    pose(
      'sword',
      dual ? great : blade,
      dual ? at(-0.224, 0.133, male ? -0.239 : -0.221) : at(-0.287, 0.123, male ? -0.216 : -0.2),
      basis(d, front),
    )
    if (!dual)
      pose(
        'shield',
        shield,
        at(0.136, -0.09, male ? -0.194 : -0.18),
        identity.setFromAxisAngle(up, Math.PI - Math.PI / 18),
      )
  } else if (dual) {
    const h = at(-0.045, -0.128, 0.315),
      d = v(-0.52, 0.838, 0.231).normalize()
    pose('sword', great, h.clone().addScaledVector(d, -0.009), basis(d, v(0, 0, 1)))
    hold(false, h, d, v(0.49, -0.077, 0.98))
    hold(true, h.clone().addScaledVector(d, -0.148), d, v(-0.61, 0.216, 0.824))
  } else {
    const h = at(-0.293, -0.177, 0.213),
      d = v(-0.82, 0.61, 0.155).normalize()
    pose('sword', blade, h.clone().addScaledVector(d, 0.047), basis(d, v(0, 0, 1)))
    hold(false, h, d, v(-0.095, -0.38, 0.92))
    const point = at(-0.012, -0.144, 0.218)
    hold(true, point, up, v(-0.74, 0, 0.84), 0.016, 0.22)
    pose('shield', shield, point.clone().add(v(0, 0, 0.082)), identity)
    // 原盾背的釘皮帶緊貼板面。加裝可折的內握把，背負時收入扣帶。
    const hide = new T.MeshStandardMaterial({ color: 0x572e19, roughness: 0.68 })
    const bronze = new T.MeshStandardMaterial({ color: 0xb88e5b, metalness: 0.5, roughness: 0.4 })
    function bar(name, r, len, dy, dz, cross) {
      const m = new T.Mesh(new T.CylinderGeometry(r, r, len, 32), cross ? bronze : hide)
      m.castShadow = true
      scene.model.hero.add(m)
      pose(
        name,
        m,
        point.clone().add(v(0, dy, dz)),
        cross ? new T.Quaternion().setFromAxisAngle(v(1, 0, 0), Math.PI / 2) : identity,
      )
    }
    bar('grip', 0.016, 0.196, 0.0065, 0, false)
    bar('upper', 0.012, 0.169, 0.098, 0.076, true)
    bar('lower', 0.012, 0.169, -0.085, 0.076, true)
    for (const y of [0.098, -0.085]) {
      const cap = new T.Mesh(new T.SphereGeometry(0.017, 20, 12), bronze)
      cap.position.y = y - 0.0065
      scene.props.grip.add(cap)
    }
    for (let j = -7; j <= 8; j++) {
      const band = new T.Mesh(new T.TorusGeometry(0.0157, 0.0009, 5, 32), hide)
      band.rotation.x = 1.48
      band.position.y = 0.0105 * j
      scene.props.grip.add(band)
    }
  }
  return scene
}

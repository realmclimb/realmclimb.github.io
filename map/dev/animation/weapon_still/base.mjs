import { fingers } from './fingers.mjs'
// 一次性靜態試裝，固定中立站姿。所有位置以雙肩中點為原點，以公尺為單位。
export function fitting(T, ex) {
  const { model, scene, player } = ex,
    { bones, hero, root } = model,
    { rig } = player
  const V = T.Vector3,
    v = (...args) => new V(...args)
  for (const group of scene.children) if (group.children.some((o) => o.isSprite)) group.visible = false
  for (const o of hero.children) o.visible = o === root
  for (const light of scene.children)
    if (light.isLight) light.intensity *= light.isHemisphereLight ? 0.59 : 0.81
  const idle = model.actions.IDLE0
  idle.reset().play()
  idle.time = 0.5
  model.mix.update(0)
  model.X.tick(0)
  hero.updateMatrixWorld(true)
  const body = root.getObjectByName('Mesh_0')
  let floor = Infinity
  const point = v()
  for (let i = 0; i < body.geometry.attributes.position.count; i++) {
    body.boneTransform(i, point)
    floor = Math.min(floor, point.applyMatrix4(body.matrixWorld).y)
  }
  root.position.y -= floor
  hero.updateMatrixWorld(true)
  const make = fingers(T, model),
    R = make('Right', -1),
    L = make('Left', 1)
  rig.R.prepare()
  rig.L.prepare()
  const center = v().lerpVectors(rig.R.shoulder, rig.L.shoulder, 0.5)
  const at = (...a) => v(...a).add(center)
  const props = {},
    hands = {}
  function pose(id, obj, point, rot) {
    obj.visible = true
    props[id] = obj
    obj.position.copy(point)
    obj.quaternion.copy(rot)
    obj.updateMatrixWorld(true)
    return obj
  }
  function basis(axis, forward) {
    const z = axis.clone().normalize(),
      x = v().crossVectors(forward, z).normalize(),
      y = v().crossVectors(z, x)
    return new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(x, y, z))
  }
  // 按武器局部長軸求腕姿。舊演練的手臂求解器以舊掌心為目標，先抵銷掌心差。
  function hold(left, point, axis, forward, radius = 0.02, flare = 0.04, thumb = false) {
    const hand = left ? L : R,
      arm = left ? rig.L : rig.R,
      s = left ? 1 : -1
    const rot = basis(axis, forward)
    const target = v(0.033 * s, 0.094, -0.009)
      .sub(hand.palm)
      .applyQuaternion(rot)
      .add(point)
    const excess = arm.reach(target, rot)
    if (excess > 0.0001) throw Error('握把超出臂長 ' + excess)
    arm.solve(1, 0, flare)
    hand.curl(radius, thumb)
    const side = left ? 'Left' : 'Right',
      joint = bones[side + 'Hand']
    joint.updateMatrixWorld(true)
    const error = hand.palm.clone().applyMatrix4(joint.matrixWorld).distanceTo(point)
    if (error > 0.0002) throw Error('掌心誤差 ' + error)
    hands[side] = { point, rot, radius, error }
  }
  function rest(left) {
    const hand = left ? L : R,
      joint = bones[(left ? 'Left' : 'Right') + 'Hand']
    hand.curl(0)
    joint.updateMatrixWorld(true)
  }
  return { T, model, rig, v, center, at, pose, basis, hold, rest, props, hands, R, L }
}

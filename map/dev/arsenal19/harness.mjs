// 背架位於披肩的外側。兩條短皮帶各自跟肩帶與腰帶走，扣環留在道具上。
export function harness(T, model, rig) {
  const { hero, bones: b } = model,
    { gear, center } = rig
  const leather = new T.MeshStandardMaterial({ color: 0x593321, roughness: 0.77 })
  const bronze = new T.MeshStandardMaterial({ color: 0xb4773a, roughness: 0.41, metalness: 0.52 })
  const band = new T.CylinderGeometry(1, 1, 1, 12)
  const ring = new T.TorusGeometry(1, 0.131, 6, 22)
  const V = T.Vector3,
    dir = new V(),
    cross = new V(),
    wide = new V(),
    ref = new V(0, 1, 0)
  const base = new T.Matrix4()
  function strap(obj, point, radius, bag = false) {
    const strip = new T.Mesh(band, leather),
      buckle = new T.Mesh(ring, bronze)
    const end = new V()
    buckle.scale.setScalar(radius)
    buckle.position.copy(point)
    if (bag) buckle.rotation.x = Math.PI / 2
    obj.add(buckle)
    hero.add(strip)
    strip.castShadow = true
    return function fit(anchor) {
      strip.visible = buckle.visible = !!anchor
      if (!anchor) return
      end.copy(point).applyQuaternion(obj.quaternion).add(obj.position)
      dir.subVectors(anchor, end)
      strip.scale.set(0.019, dir.length(), 0.006)
      dir.normalize()
      cross.crossVectors(ref, dir).normalize()
      wide.crossVectors(dir, cross)
      if (obj === gear.bag) {
        cross.crossVectors(rear, dir).normalize()
        wide.crossVectors(dir, cross)
        strip.quaternion.setFromRotationMatrix(base.makeBasis(cross, dir, wide.negate()))
      } else strip.quaternion.setFromRotationMatrix(base.makeBasis(wide, dir, cross))
      strip.position.lerpVectors(anchor, end, 0.5)
    }
  }
  // 斜背帶從左肩的披肩下方出來，沿背部往右腰延伸到箭袋下扣。
  // 使用雙肩及髖部的姿勢，避免左手舉弓時背帶跟著手腕跑。
  const across = new V(),
    rear = new V(),
    up = new V(0, 1, 0)
  const start = new V(),
    mid = new V()

  function backLink(radius) {
    const link = new T.Mesh(band, leather)
    link.castShadow = true

    hero.add(link)
    return (from, to) => {
      link.visible = !!from
      if (!from) return
      dir.subVectors(to, from)
      link.scale.set(radius, dir.length() * 0.5 + 0.002, 0.005)
      dir.normalize()
      cross.crossVectors(rear, dir).normalize()
      wide.crossVectors(dir, cross)
      link.quaternion.setFromRotationMatrix(base.makeBasis(cross, dir, wide.negate()))
      link.position.lerpVectors(from, to, 0.5)
    }
  }
  const backStrap = backLink(0.021)
  const bagTop = strap(gear.bag, new V(0, 0.075, 0), 0.053, true)
  const bagLow = strap(gear.bag, new V(0, -0.211, 0), 0.051, true)
  const staffTop = strap(gear.staff, new V(0, 0, 0.06), 0.029)
  const staffLow = strap(gear.staff, new V(0, 0, -0.215), 0.028)
  const left = strap(gear.left, new V(0, 0, 0.104), 0.021)
  const right = strap(gear.right, new V(0, 0, 0.104), 0.021)
  const shoulder = new V(),
    low = new V(),
    hips = new V(),
    a = new V()
  return function fasten({ id }) {
    const bo = id.startsWith('bo-'),
      st = id === 'st-back',
      tw = id === 'tw-back'
    b.Hips.getWorldPosition(hips)
    shoulder.copy(center).add(a.set(-0.118, 0.027, -0.079))
    low.lerpVectors(center, hips, 0.63).add(a.set(-0.061, 0, -0.083))

    if (bo) {
      across.subVectors(rig.L.shoulder, rig.R.shoulder).setY(0).normalize()
      rear.crossVectors(up, across)
      start.copy(rig.L.shoulder).addScaledVector(rear, 0.115).addScaledVector(across, -0.026)
      mid.lerpVectors(center, hips, 0.4).addScaledVector(across, 0.043).addScaledVector(rear, 0.179)
      backStrap(start, mid)
      bagLow(mid)
      bagTop(shoulder.copy(center).addScaledVector(across, -0.077).addScaledVector(rear, 0.075))
    } else {
      backStrap(false)
      bagTop(false)
      bagLow(false)
    }
    staffTop(st && shoulder)
    staffLow(st && low)
    left(tw && a.set(0.137, 0.042, -0.057).add(hips))
    right(tw && a.set(-0.137, 0.042, -0.057).add(hips))
  }
}

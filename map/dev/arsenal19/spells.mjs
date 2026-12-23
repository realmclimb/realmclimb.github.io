// #353 的獨立演練播放器，保留 fighter.mjs 的呼叫介面。
// 實機火球已由 combat.js 的 PROJ 管理，這裡不在戰鬥中生成第二顆投射物。
import { STAFF } from '../animation/weapon_staff.mjs'
// 杖石本身不發光。蓄能粒子沿杖頭收束，出手後離杖，震退波從杖腳向外展開。
export function spells(T, hero) {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 96
  const ctx = tile.getContext('2d'),
    g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
  for (const [r, c] of [
    [0, '#fff'],
    [0.24, '#fffffff0'],
    [0.51, '#ffffff60'],
    [1, '#ffffff00'],
  ])
    g.addColorStop(r, c)
  ctx.fillStyle = g
  ctx.fillRect(0, 0, 96, 96)
  const group = new T.Group(),
    map = new T.CanvasTexture(tile)
  const light = new T.PointLight(0xffffff, 0, 1.3),
    mat = new T.SpriteMaterial({ map, blending: T.AdditiveBlending, transparent: true, depthWrite: false })
  const bits = Array.from({ length: 19 }, () => new T.Sprite(mat))
  const ring = new T.Mesh(
    new T.RingGeometry(0.934, 1, 72),
    new T.MeshBasicMaterial({ color: 0x9dfff9, depthWrite: false, transparent: true, side: T.DoubleSide }),
  )
  ring.rotation.x = -Math.PI / 2
  group.add(...bits, light)
  const origin = new T.Vector3(),
    direction = new T.Vector3(),
    world = new T.Vector3()
  const rotation = new T.Quaternion(),
    inverse = new T.Quaternion()
  let current,
    previous = -1,
    released = false
  const scene = hero.parent || hero,
    right = new T.Vector3(1, 0, 0)
  scene.add(group, ring)
  group.visible = ring.visible = false
  return function cast(p, staff, axis) {
    const { id, u } = p,
      fire = id === 'st-fire',
      wave = id === 'st-wave',
      bolt = id === 'st-bolt'
    if (current !== id || u < previous || p.restart) released = false
    current = id
    previous = u
    const at = fire ? 0.64 : wave ? 0.53 : 0.52,
      delta = u - at
    ring.visible = wave && delta >= 0 && delta < 0.37
    group.visible = (bolt || wave || fire) && u > 0.14 && delta < 0.32
    if (!group.visible && !ring.visible) {
      light.intensity = 0
      return
    }
    const size =
      T.MathUtils.smoothstep(u, 0.14, at - 0.03) * (1 - T.MathUtils.smoothstep(delta, 0.123, 0.32))
    mat.color.set(fire ? 0xff7415 : wave ? 0x87ffce : 0x65bcff)
    light.color.copy(mat.color)
    light.intensity = 0.4 * size
    // 收杖與移動中的英雄都可能改變局部座標系。越過出手幀之後只讀世界快照。
    if (!released) {
      hero.updateWorldMatrix(true, false)
      hero.getWorldQuaternion(rotation)
      if (wave) {
        hero.getWorldPosition(origin)
        origin.y += 0.039
      } else {
        origin.copy(staff.position).addScaledVector(axis, STAFF.crystal).applyMatrix4(hero.matrixWorld)
        direction.set(0, 0, 1).applyQuaternion(rotation).normalize()
      }
      if (delta >= 0) released = true
    }
    const flight = wave ? 0 : Math.max(0, delta) * 8.2
    world.copy(origin).addScaledVector(direction, flight)
    group.position.copy(scene.worldToLocal(world))
    scene.getWorldQuaternion(inverse).invert()
    group.quaternion.multiplyQuaternions(inverse, rotation)
    if (ring.visible) {
      ring.position.copy(group.position)
      ring.quaternion.setFromAxisAngle(right, -Math.PI / 2).premultiply(inverse)
      ring.scale.setScalar(0.093 + delta * 3.55)
      ring.material.opacity = 0.87 * (1 - delta / 0.37) ** 2
    }
    bits[0].scale.setScalar((fire ? 0.43 : 0.257) * size)
    for (let j = 1; j < bits.length; j++) {
      const h = (j * 0.37 + u * 3.2) % 1,
        a = j * 2.4 + u * 11
      const r = size * ((fire ? 0.16 : 0.09) * h + 0.035)
      bits[j].position.set(
        r * Math.cos(a),
        r * Math.sin(a) + (fire ? 0.15 * h : 0),
        -Math.min(0.58, flight) * h + 0.053 * Math.sin(3 * a),
      )
      bits[j].scale.setScalar((1 - h) * 0.112 * size)
    }
  }
}

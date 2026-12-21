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
  hero.add(group, ring)
  return function cast(p, staff, axis) {
    const { id, u } = p,
      fire = id === 'st-fire',
      wave = id === 'st-wave',
      bolt = id === 'st-bolt'
    const at = fire ? 0.64 : wave ? 0.53 : 0.52,
      delta = u - at
    ring.visible = wave && delta >= 0 && delta < 0.37
    group.visible = (bolt || wave || fire) && u > 0.14 && delta < 0.32
    if (!group.visible) {
      light.intensity = 0
      return
    }
    const size = T.MathUtils.smoothstep(u, 0.14, at - 0.03) * (1 - T.MathUtils.smoothstep(delta, 0.123, 0.32))
    mat.color.set(fire ? 0xff7415 : wave ? 0x87ffce : 0x65bcff)
    light.color.copy(mat.color)
    light.intensity = 0.4 * size
    group.position.copy(staff.position).addScaledVector(axis, wave ? -0.554 : 0.64)
    if (ring.visible) {
      ring.position.copy(group.position)
      ring.position.y = 0.039
      ring.scale.setScalar(0.093 + delta * 3.55)
      ring.material.opacity = 0.87 * (1 - delta / 0.37) ** 2
    }
    const flight = wave ? 0 : Math.max(0, delta) * 8.2
    group.position.z += flight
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

// 僅供檢閱施法時的空手交接。火光跟隨掌心，出手後沿 +Z 飛離。
export function createEmber(T, scene, rig) {
  const tile = document.createElement('canvas')
  tile.width = tile.height = 128
  const ctx = tile.getContext('2d')
  const glow = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  for (const [r, c] of [
    [0, '#fffddd'],
    [0.18, '#fff6c3'],
    [0.32, '#ffd35b'],
    [0.42, '#ff9124ed'],
    [0.67, '#ff460c80'],
    [1, '#ff340000'],
  ])
    glow.addColorStop(r, c)
  ctx.fillStyle = glow
  ctx.fillRect(0, 0, 128, 128)
  const map = new T.CanvasTexture(tile)
  const group = new T.Group(),
    lamp = new T.PointLight(0xff7225, 0, 0.93)
  const mat = new T.SpriteMaterial({
    map,
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const sparks = Array.from({ length: 17 }, () => new T.Sprite(mat))
  group.add(lamp, ...sparks)
  scene.add(group)
  const pos = new T.Vector3(),
    launch = new T.Vector3()
  const smooth = T.MathUtils.smoothstep
  return function update(row, u) {
    group.visible = row[0] === 'fire' && u > 0.254 && u < 0.79
    if (!group.visible) {
      lamp.intensity = 0
      return
    }
    const d = Math.max(0, (u - 0.562) * 6.45)
    // 取樣時直接拖動到出手後也會得到相同的路徑。
    launch.set(0.34, 1.09, 0.611)
    pos.copy(rig.L.target)
    pos.y += 0.14
    pos.z += 0.042
    pos.lerp(launch, smooth(u, 0.435, 0.562))
    pos.z += d
    group.position.copy(pos)
    const r = smooth(u, 0.254, 0.479) * (1 - smooth(u, 0.703, 0.79))
    lamp.intensity = 0.48 * r
    sparks[0].scale.setScalar(0.43 * r)
    for (let i = 1; i < sparks.length; i++) {
      const h = (i * 0.441 + u * 6.3) % 1,
        a = i * 2.4 + u * 9
      const width = r * (0.1 - h * 0.045)
      const spark = sparks[i]
      spark.position.set(
        width * Math.sin(a),
        r * (0.23 * h - 0.05),
        width * Math.cos(a) - Math.min(0.45, d) * h,
      )
      spark.scale.setScalar((1 - h) * r * (i % 2 ? 0.122 : 0.065))
    }
  }
}

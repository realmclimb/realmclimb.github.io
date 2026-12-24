// 定點動作。只取原片頸部以上的呼吸和耳朵動作，四肢維持站姿。
export function capyRest(T, g, idle) {
  const tracks = idle.tracks
    .filter((t) => /^(neck|head|ear)/.test(t.name))
    .map((t) => ({
      bone: g.getObjectByName(t.name.split('.')[0]),
      sample: t.createInterpolant(),
    }))
  const neck = g.getObjectByName('neck1'),
    nape = g.getObjectByName('neck2'),
    head = g.getObjectByName('head')
  const rest = new T.Quaternion()
  const ease = (x) => T.MathUtils.smoothstep(x, 0, 1)
  return function pose(t, graze = false) {
    const down = graze ? ease((t - 0.4) / 0.9) * ease((4.3 - t) / 0.8) : 0
    for (const { bone, sample } of tracks)
      bone.quaternion.fromArray(sample.evaluate(t % idle.duration)).slerp(rest, down * 0.85)
    neck.rotateX(0.66 * down)
    nape.rotateX(0.32 * down)
    head.rotateX(down * (0.03 + 0.055 * Math.sin(12 * t)))
  }
}

// 只修此版左前腿的 UV 島尖端。只讓背光面寫入陰影圖，避免雙面材質在背甲上自遮蔽。
export function capySurface(T, g) {
  g.traverse((o) => {
    if (!o.isSkinnedMesh) return
    o.material.shadowSide = T.BackSide
    const uv = o.geometry.attributes.uv
    if (
      uv.count === 11662 &&
      Math.round(uv.getX(4071) * 1024) === 86 &&
      Math.round(uv.getY(4071) * 1024) === 851
    ) {
      uv.setX(4071, 60 / 1024)
      uv.setX(4109, 52 / 1024)
      uv.needsUpdate = true
    }
  })
}

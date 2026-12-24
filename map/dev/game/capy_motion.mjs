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

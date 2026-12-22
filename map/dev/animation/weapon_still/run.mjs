// 沿用 claude/hero-motion 3623fda1 的鏡像右腿與雙腳著地重取樣。
export const RUN_RATE = 5.4
export function prepareRun(THREE, clip) {
  const N = 120,
    d = clip.duration,
    a = 0.1,
    b = 0.16,
    mid = (a + b) * 0.5,
    q0 = new THREE.Quaternion()
  for (const p of ['UpLeg', 'Leg', 'Foot', 'ToeBase']) {
    const L = clip.tracks.find((t) => t.name === 'mixamorigLeft' + p + '.quaternion'),
      R = clip.tracks.find((t) => t.name === 'mixamorigRight' + p + '.quaternion')
    if (!L || !R) continue
    const src = L.createInterpolant(),
      times = new Float32Array(N + 1),
      values = new Float32Array((N + 1) * 4)
    for (let i = 0; i <= N; i++) {
      const v = src.evaluate(((i / N + 0.5) % 1) * d)
      times[i] = (i * d) / N
      q0.set(v[0], -v[1], -v[2], v[3])
        .normalize()
        .toArray(values, i * 4)
    }
    R.times = times
    R.values = values
  }
  for (const tr of clip.tracks) {
    if (!/(UpLeg|Leg|Foot|ToeBase|Toe_End)\.quaternion$/.test(tr.name)) continue
    const left = tr.name.includes('Left'),
      center = left ? 0.39 : 0.89,
      k = left ? 1.5 : 1.65,
      slow = (0.5 - k * mid) / (0.5 - mid)
    const src = tr.createInterpolant(),
      times = new Float32Array(N + 1),
      values = new Float32Array((N + 1) * 4)
    for (let i = 0; i <= N; i++) {
      const phase = i / N - center,
        q = phase - Math.round(phase),
        t = Math.abs(q)
      const u =
        t < a
          ? k * t
          : t > b
            ? k * mid + slow * (t - mid)
            : k * t + ((slow - k) * (t - a) ** 2) / (2 * (b - a))
      times[i] = (i * d) / N
      q0.fromArray(src.evaluate(((1 + i / N + Math.sign(q) * u - q) % 1) * d))
        .normalize()
        .toArray(values, i * 4)
    }
    tr.times = times
    tr.values = values
  }
}

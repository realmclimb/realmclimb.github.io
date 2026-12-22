// Meshy 倒地原片只往左倒，而且第一格就往前撲出半公尺。載入時整理一次：
// 根骨前後對齊站立時的髖部（屍體與掉落物留在原地），side=-1 時左右對調成往右倒。
// 對調在模型座標做：左骨離開靜姿的轉動鏡射後套到右骨，靜姿本身的不對稱保留。
export function fallClip(T, model, json, side = 1) {
  const bones = []
  model.traverse((o) => o.isBone && bones.push(o))
  const twin = new Map(
    bones.map((b) => {
      const m = /^(.*[a-z])([LR])(_\d+)?$/.exec(b.name)
      if (!m) return [b, b]
      const head = m[1] + (m[2] === 'L' ? 'R' : 'L')
      return [b, bones.find((o) => o.name.replace(/_\d+$/, '') === head) || b]
    }),
  )
  const rest = bones.map((b) => ({ b, p: b.position.clone(), q: b.quaternion.clone() }))
  const reset = () => rest.forEach((r) => (r.b.position.copy(r.p), r.b.quaternion.copy(r.q)))
  const world = () => {
    model.updateWorldMatrix(true, true)
    const inv = model.getWorldQuaternion(new T.Quaternion()).invert()
    return new Map(bones.map((b) => [b, b.getWorldQuaternion(new T.Quaternion()).premultiply(inv)]))
  }
  const local = (b) => model.worldToLocal(b.getWorldPosition(new T.Vector3()))
  const tracks = json.tracks.map((t) => ({ ...t, times: Array.from(t.times), values: Array.from(t.values) }))
  const clip = T.AnimationClip.parse({ ...json, tracks })
  const mixer = new T.AnimationMixer(model),
    action = mixer.clipAction(clip).play()
  reset()
  const bind = world(),
    hips = bones.find((b) => b.name === 'hips'),
    base = bones.find((b) => b.name === 'root'),
    z0 = local(hips).z,
    r0 = local(base)
  const times = Array.from(json.tracks.find((t) => t.name === 'root.quaternion').times)
  mixer.setTime(0)
  model.updateWorldMatrix(true, true)
  const shift = z0 - local(hips).z
  const out = new Map(bones.map((b) => [b, []])),
    move = []
  const mirror = (q) => (side < 0 ? q.set(q.x, -q.y, -q.z, q.w) : q)
  for (const t of times) {
    mixer.setTime(Math.min(t, json.duration - 1e-4))
    const now = world(),
      goal = new Map()
    for (const b of bones) {
      const a = side < 0 ? twin.get(b) : b
      goal.set(b, mirror(now.get(a).clone().multiply(bind.get(a).clone().invert())).multiply(bind.get(b)))
    }
    const p = local(base)
    p.z += shift
    if (side < 0) p.x = 2 * r0.x - p.x
    base.parent.worldToLocal(model.localToWorld(p)).toArray(move, move.length)
    for (const b of bones) {
      const q = goal.get(b).clone()
      const up = b.parent.isBone ? goal.get(b.parent) : null
      if (up) q.premultiply(up.clone().invert())
      else {
        const inv = model.getWorldQuaternion(new T.Quaternion()).invert()
        q.premultiply(b.parent.getWorldQuaternion(new T.Quaternion()).premultiply(inv).invert())
      }
      const v = out.get(b), n = v.length
      // 同一段弧，避免內插繞遠路
      if (n && q.x * v[n - 4] + q.y * v[n - 3] + q.z * v[n - 2] + q.w * v[n - 1] < 0) q.set(-q.x, -q.y, -q.z, -q.w)
      v.push(q.x, q.y, q.z, q.w)
    }
  }
  action.stop()
  mixer.uncacheRoot(model)
  reset()
  model.updateWorldMatrix(true, true)
  // 其他骨頭的位移在原片裡是固定值，沿用各自的靜姿即可
  return {
    name: json.name + (side < 0 ? '_R' : '_L'),
    duration: json.duration,
    uuid: T.MathUtils.generateUUID(),
    blendMode: 2500,
    tracks: [
      { name: 'root.position', type: 'vector', times, values: move },
      ...bones.filter((b) => out.get(b).length).map((b) => ({ name: b.name + '.quaternion', type: 'quaternion', times: times.slice(), values: out.get(b) })),
    ],
  }
}

// 追擊時若承重腳在一格跨越大半步，以短弧接回新落點。只轉肩髖和肘膝，保持掌朝向。
export function replant(T, skin, speed) {
  const legs = []
  for (const end of skin.skeleton.bones) {
    if (!/Horselink[LR]$/.test(end.name)) continue
    const knee = end.parent,
      hip = knee.parent
    const toe = end.children[0]?.children[0] || end.children[0]
    if (!hip || !toe) continue
    legs.push({
      hip,
      knee,
      end,
      toe,
      h: new T.Quaternion(),
      k: new T.Quaternion(),
      q: new T.Quaternion(),
      anchor: new T.Vector3(),
      active: false,
    })
  }
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    t = new T.Vector3()
  const dir = new T.Vector3(),
    pole = new T.Vector3(),
    v = new T.Vector3(),
    w = new T.Vector3()
  const saved = new T.Quaternion(),
    parent = new T.Quaternion(),
    rotation = new T.Quaternion()
  let valid = false
  function restore() {
    for (let j = 0; j < legs.length; j++) {
      const f = legs[j]
      if (!f.active) continue
      f.hip.quaternion.copy(f.h)
      f.knee.quaternion.copy(f.k)
      f.end.quaternion.copy(f.q)
      f.active = false
    }
  }
  function aim(o, from, to) {
    o.parent.getWorldQuaternion(parent).invert()
    rotation.setFromUnitVectors(
      from.applyQuaternion(parent).normalize(),
      to.applyQuaternion(parent).normalize(),
    )
    o.quaternion.premultiply(rotation)
    o.updateMatrixWorld(true)
  }
  function step(dt, moving, fade) {
    if (!moving) {
      valid = false
      return
    }
    for (let j = 0; j < legs.length; j++) {
      const f = legs[j]
      const { hip, knee, end, toe, anchor } = f
      toe.getWorldPosition(t)
      const du = anchor.x - t.x,
        dv = anchor.z - t.z,
        d = Math.hypot(du, dv)
      // 停頓內保留五公分容差。傳送或超出可信步幅的位移直接重設。
      const max = Math.max(0.05, dt * speed)
      if (valid && d > max && d < 0.8) {
        const blend = (1 - max / d) * (1 - fade)
        const lift = Math.min(0.064, blend * 0.105)
        f.h.copy(hip.quaternion)
        f.k.copy(knee.quaternion)
        f.q.copy(end.quaternion)
        f.active = true
        hip.getWorldPosition(a)
        knee.getWorldPosition(b)
        end.getWorldPosition(c)
        end.getWorldQuaternion(saved)
        // 由當前骨長和膝彎平面解兩節反向運動學，避免拉長四肢。
        const l = a.distanceTo(b),
          m = b.distanceTo(c)
        if (l < 0.001 || m < 0.001) continue
        dir.subVectors(c, a)
        dir.x += du * blend
        dir.z += dv * blend
        dir.y += lift
        const len = Math.max(Math.abs(l - m) + 0.0001, Math.min(l + m - 0.0001, dir.length()))
        dir.normalize()
        pole.subVectors(b, a)
        v.subVectors(c, a).normalize()
        pole.addScaledVector(v, -pole.dot(v))
        pole.addScaledVector(dir, -pole.dot(dir))
        if (pole.lengthSq() < 1e-10) continue
        const x = (l * l - m * m + len * len) / (2 * len)
        pole.setLength(Math.sqrt(Math.max(0, l * l - x * x))).addScaledVector(dir, x)
        aim(hip, v.subVectors(b, a), w.copy(pole))
        knee.getWorldPosition(b)
        end.getWorldPosition(c)
        aim(knee, v.subVectors(c, b), w.copy(dir).multiplyScalar(len).sub(pole))
        end.quaternion.copy(knee.getWorldQuaternion(parent).invert()).multiply(saved)
        end.updateMatrixWorld(true)
        toe.getWorldPosition(t)
      }
      // 儲存本層結果，不把下一層掌墊補償回授到這裡。
      anchor.copy(t)
    }
    valid = true
  }
  return { step, restore }
}

// 只處理最後一層蒙皮。量相同掌墊頂點的世界位移，用肩肘及腕骨的轉動吸收滑步。
export function pawLock(T, m, skin, view) {
  const { bones, boneInverses } = skin.skeleton
  const { position, skinIndex, skinWeight } = view.attributes
  const V = () => new T.Vector3(),
    Q = () => new T.Quaternion()
  const v = V(),
    tmp = V(),
    q = Q(),
    inverse = Q(),
    cross = V(),
    force = V(),
    mat = new T.Matrix3()
  const g = m.g,
    cat = m.sp === 'lynx'
  const feet = [],
    links = new Map()
  for (const b of bones) {
    if (!/Horselink[LR]$/.test(b.name)) continue
    const f = {
      root: b.parent.parent,
      points: [],
      edge: [],
      joints: [],
      now: V(),
      target: V(),
      end: b,
      ori: Q(),
      ankle: V(),
      raw: V(),
    }
    for (let k = b; k !== f.root.parent; k = k.parent)
      f.joints.push({ b: k, arm: V(), prev: Q(), weight: k === b ? 0.4 : 1 })
    f.root.traverse((k) => {
      if (/^(front|rear)(Foot|Toe|Horselink)/.test(k.name)) links.set(k, f)
    })
    links.set(b.parent, f)
    feet.push(f)
  }
  const idx = skinIndex.array,
    w = skinWeight.array,
    morph = view.morphAttributes.position?.[0],
    same = new Map()
  for (let i = 0; i < position.count; i++) {
    let k = i * 4
    for (let j = i * 4 + 1; j < i * 4 + 4; j++) if (w[j] > w[k]) k = j
    const f = links.get(bones[idx[k]])
    if (!f) continue
    // 貼圖接縫把同一點拆成好幾個頂點：合成一點，記住份數，平均和三點門檻照原本的算
    const key = [position, morph].map((a) => (a ? [a.getX(i), a.getY(i), a.getZ(i)] : '')) + '|' + idx.slice(i * 4, i * 4 + 4) + '|' + w.slice(i * 4, i * 4 + 4)
    const twin = same.get(key)
    if (twin) {
      twin.n++
      continue
    }
    const parts = []
    for (let j = i * 4; j < i * 4 + 4; j++)
      if (w[j]) {
        const inv = boneInverses[idx[j]],
          x = V().fromBufferAttribute(position, i)
        const y = morph ? V().fromBufferAttribute(morph, i).add(x).applyMatrix4(inv) : V()
        x.applyMatrix4(inv)
        if (morph) y.sub(x)
        parts.push({ b: bones[idx[j]], x, y, w: w[j], px: x.x, py: x.y, pz: x.z })
      }
    const group = bones[idx[k]] === f.end.parent ? f.edge : f.points
    const point = { parts, at: V(), old: V(), was: false, n: 1 }
    same.set(key, point)
    group.push(point)
  }
  const all = feet.flatMap((f) => [...f.points, ...f.edge].flatMap((s) => s.parts))
  let floor, amount, limit, mixed
  // 外形變化量整格不變，先混好
  function mix() {
    if (mixed === amount) return
    mixed = amount
    for (const r of all) {
      r.px = r.x.x + r.y.x * amount
      r.py = r.x.y + r.y.y * amount
      r.pz = r.x.z + r.y.z * amount
    }
  }
  // top：這隻腳附近地面的上界；高過它又不可能更低的點不查地面，回傳 Infinity
  function project(s, top, low) {
    // 一格要算上萬次，直接寫開，不經過向量物件
    const a = s.at,
      l = s.parts
    let X = 0,
      Y = 0,
      Z = 0
    for (let j = 0; j < l.length; j++) {
      const r = l[j],
        e = r.b.matrixWorld.elements,
        k = r.w,
        x = r.px,
        y = r.py,
        z = r.pz
      X += k * (e[0] * x + e[4] * y + e[8] * z + e[12])
      Y += k * (e[1] * x + e[5] * y + e[9] * z + e[13])
      Z += k * (e[2] * x + e[6] * y + e[10] * z + e[14])
    }
    a.x = X
    a.y = Y
    a.z = Z
    if (Y - top > low) return Infinity
    return Y - floor(X, Z)
  }
  // 在原片已離地時，限角後可能讓腕部或小臂繞過地面。只用肢骨旋轉找回原有間隙。
  function release(f) {
    const height = Math.min(f.height, 0.032)
    for (let pass = 0; pass < 16; pass++) {
      let low = f.low,
        point = f.bottom
      for (const sample of f.edge) {
        const y = project(sample)
        if (y < low) {
          low = y
          point = sample.at
        }
      }
      if (low >= height - 0.0003) break
      const j = f.joints[cat ? 2 : 2 - (pass % 3)],
        b = j.b
      v.setFromMatrixPosition(b.matrixWorld).sub(point)
      cross.set(v.z, 0, -v.x)
      const d = cross.length()
      if (d < 0.01) continue
      b.parent.getWorldQuaternion(inverse).invert()
      cross.divideScalar(d).applyQuaternion(inverse)
      b.quaternion.premultiply(q.setFromAxisAngle(cross, Math.min(0.14, (height - low) / d)))
      const turn = b.quaternion.angleTo(j.prev)
      if (turn > limit) b.quaternion.slerp(j.prev, 1 - limit / turn)
      b.updateMatrixWorld(true)
      read(f, false)
    }
  }
  // 掌墊仍著地時，小臂若碰地，就繞肩到支點的連線轉肘，保留支點。
  function elbow(f) {
    const b = f.root,
      j = f.joints[2]
    for (let pass = 0; pass < 5; pass++) {
      let low = 0,
        point
      for (const sample of f.edge) {
        const y = project(sample)
        if (y < low) {
          point = sample.at
          low = y
        }
      }
      if (!point) break
      force.setFromMatrixPosition(b.matrixWorld)
      v.subVectors(f.now, force).normalize()
      cross.subVectors(point, force)
      const gain = v.z * cross.x - v.x * cross.z
      if (Math.abs(gain) < 0.015) break
      b.parent.getWorldQuaternion(inverse).invert()
      b.quaternion.premultiply(
        q.setFromAxisAngle(v.applyQuaternion(inverse), Math.max(-0.05, Math.min(0.05, (0.002 - low) / gain))),
      )
      const turn = b.quaternion.angleTo(j.prev)
      if (turn > limit) b.quaternion.slerp(j.prev, 1 - limit / turn)
      b.updateMatrixWorld(true)
      read(f, false)
    }
  }
  function read(f, initial, bank) {
    f.now.setScalar(0)
    f.target.setScalar(0)
    let count = 0,
      low = Infinity,
      top = initial ? -Infinity : f.top
    for (let i = 0; i < f.points.length; i++) {
      const s = f.points[i],
        a = s.at
      const y = initial ? project(s) : project(s, f.top, Math.max(low, 0.0252))
      if (initial) top = Math.max(top, a.y - y)
      if (y < low) f.bottom = a
      low = Math.min(low, y)
      s.on = Math.abs(y) < 0.0252
      if (initial) {
        s.fix = (s.was || (!bank && s.prior)) && s.on
        s.ref = s.prior && s.on
        s.prior = s.on
      }
      if (s.fix) {
        f.now.addScaledVector(a, s.n)
        f.target.addScaledVector(s.old, s.n)
        count += s.n
      }
    }
    if (initial) f.top = top + 0.3 // 同一格裡腳最多再挪幾公分，地面多留三十公分
    if (count) {
      f.now.divideScalar(count)
      f.target.divideScalar(count)
    }
    f.n = count
    f.low = low
    if (initial) f.height = low
  }
  // 阻尼最小平方法。解三階 JJᵀ，再以各骨到接觸中心的力臂還原局部旋轉。
  function solve(f, keep) {
    f.ankle.setFromMatrixPosition(f.end.matrixWorld).lerp(f.now, 1 - keep)
    let xx = 0.003,
      yy = 0.003,
      zz = 0.003,
      xy = 0,
      xz = 0,
      yz = 0
    for (let i = 0; i < 3; i++) {
      const j = f.joints[i],
        r = j.arm.setFromMatrixPosition(j.b.matrixWorld).sub(f.ankle).negate()
      const { x, y, z } = r,
        k = j.weight
      xx += k * (y * y + z * z)
      yy += k * (x * x + z * z)
      zz += k * (x * x + y * y)
      xy -= k * x * y
      xz -= k * x * z
      yz -= k * y * z
    }
    mat.set(xx, xy, xz, xy, yy, yz, xz, yz, zz).invert()
    force.copy(v).applyMatrix3(mat)
    for (let i = 0; i < 3; i++) {
      const j = f.joints[i],
        b = j.b
      b.parent.getWorldQuaternion(inverse).invert()
      cross.crossVectors(j.arm, force).applyQuaternion(inverse)
      const size = cross.length()
      if (size > 1e-7)
        b.quaternion.premultiply(
          q.setFromAxisAngle(cross.divideScalar(size), Math.min(0.15, size * j.weight)),
        )
      const d = b.quaternion.angleTo(j.prev)
      if (d > limit) b.quaternion.slerp(j.prev, 1 - limit / d)
    }
    if (keep) {
      f.end.parent.getWorldQuaternion(inverse).invert().multiply(f.ori)
      f.end.quaternion.slerp(inverse, keep)
      const d = f.end.quaternion.angleTo(f.joints[0].prev)
      if (d > limit) f.end.quaternion.slerp(f.joints[0].prev, 1 - limit / d)
    }
    f.root.updateMatrixWorld(true)
    read(f, false)
  }
  const slack = cat ? 0.024 : 0.013,
    REACH = 0.05 // 畫面最多離碰撞位置幾公尺
  const drift = V(),
    carry = V()
  let sink = 0,
    seenX = 0,
    seenY = 0,
    rest = 0
  return function step(dt, ground, reset, turning, bank) {
    const keep = cat || bank ? 0 : 0.29
    floor = ground
    amount = skin.morphTargetInfluences?.[0] || 0
    mix()
    limit = Math.min(cat ? 0.59 : 0.606, dt * (cat ? 35 : 36.3))
    if (reset) {
      drift.setScalar(0)
      for (const f of feet) f.top = Infinity
    } else if (bank) drift.multiplyScalar(Math.exp(-dt * 14)) // 踏上岸坡那一格不把幾公分的補償一次歸零
    g.updateMatrixWorld(true)
    // 夜鉤猞硬直的原片整隻往上彈兩次，四腳離地十五公分又沒有往後退，看起來懸在半空：把身體放低到最近的腳踩著
    if (reset) sink = 0
    // 站著、原地轉也一樣：牠沒有要跳，原片卻離地兩三公分。爪擊不壓：身體往前撲的那一下壓低反而頓
    const c = m.cb,
      calm = c.st === 'chase' && Math.hypot(m.X - seenX, m.Y - seenY) < 0.8 * dt
    rest = calm ? rest + dt : 0
    const still = rest > 0.2 // 剛收招、剛回神的那幾格骨架還在換，先不壓
    seenX = m.X
    seenY = m.Y
    const reel = cat && !c.lift && !(c.introT > 0) && (c.st === 'stag' || still)
    if (reel || sink > 0) {
      let low = Infinity
      for (const f of feet) {
        read(f, false)
        low = Math.min(low, f.low)
      }
      sink = Math.max(0, Math.min(low - 0.004, sink + (reel ? (still ? 0.6 : 2.4) : -1.2) * dt))
      g.position.y -= sink
      g.updateMatrixWorld(true)
    }
    // 有掌踩著的時候補償只能慢慢還，不然整隻每格被拖一公分多、踩著的掌一直滑
    carry.copy(drift).clampLength(0, dt * (turning || feet.some((f) => f.n >= 3) ? 0.15 : 2.4))
    drift.sub(carry)
    for (let i = 0; i < feet.length; i++) {
      const f = feet[i]
      if (keep) f.end.getWorldQuaternion(f.ori)
      read(f, true, bank)
      let changed = false
      for (const j of f.joints) {
        const b = j.b.quaternion,
          d = b.angleTo(j.prev)
        if (!reset && d > limit) {
          b.slerp(j.prev, 1 - limit / d)
          changed = true
        }
      }
      if (changed) {
        f.root.updateMatrixWorld(true)
        read(f, false)
        if (f.n < 3 && f.height > 0.0252 && !bank && !turning) release(f)
      }
      if (reset || turning || m.cb.introT > 0) f.n = 0
    }
    carry.setScalar(0)
    let loaded = 0
    for (const f of feet)
      if (f.n >= 3 && f.now.distanceToSquared(f.target) > 0.00032) {
        carry.add(f.target).sub(f.now)
        loaded++
      }
    if (loaded && !bank) {
      carry.y = 0
      carry.divideScalar(loaded).sub(drift)
      drift
        .addScaledVector(carry, loaded === 1 && cat && m.cb.st === 'strike' ? 1 : 0.6)
        .clampLength(0, REACH)
    }
    const roll = !cat && m.cb.st === 'chase' ? (bank ? 0.014 : 0.02) : 0.012
    // 固定本格接觸集合，不讓中間迭代因個別趾尖離地就放掉整掌。
    for (let iter = 0; iter < (bank ? 7 : 9); iter++) {
      let n = 0
      carry.setScalar(0)
      for (let i = 0; i < feet.length; i++) {
        const f = feet[i]
        if (f.n < 3) continue
        v.subVectors(f.target, f.now).sub(drift)
        v.y = 0
        const d = v.length()
        if (d < roll + 0.002 && Math.abs(f.height - f.low) < 0.0003) continue
        if (d > roll) v.multiplyScalar(1 - roll / d)
        else v.setScalar(0)
        v.y = f.height - f.low
        if (v.lengthSq() < 1e-6) continue
        solve(f, keep)
        v.subVectors(f.target, f.now).sub(drift)
        v.y = 0
        if (v.length() > roll + 0.004) {
          carry.add(v)
          n++
        }
      }
      if (n && !bank) drift.addScaledVector(carry, 0.8 / n).clampLength(0, REACH)
    }
    if (cat) for (const f of feet) if (f.n >= 3 && f.end.name.startsWith('front')) elbow(f)
    // 沼背獸腕部保留原片角度後，只補償垂直誤差，回到原始掌底高度。
    for (const f of feet)
      if (keep && f.n >= 3) {
        for (let i = 0; i < 4 && Math.abs(f.height - f.low) > 0.00015; i++) {
          v.set(0, f.height - f.low, 0)
          solve(f, 0)
        }
      }
    // 用原片與實際接觸兩組相同頂點估算殘差。只移顯示根，下一格由 presence 還原。
    if (!bank && !reset && !turning && !m.cb.introT) {
      for (const f of feet) {
        f.saved = 0
        f.raw.setScalar(0)
        f.now.setScalar(0)
        f.target.setScalar(0)
        f.n = 0
        for (let k = 0; k < f.points.length; k++) {
          const s = f.points[k]
          if (s.ref) {
            f.raw.addScaledVector(s.old, s.n).addScaledVector(s.at, -s.n)
            f.saved += s.n
          }
          if (s.on && s.was) {
            f.now.addScaledVector(s.at, s.n)
            f.target.addScaledVector(s.old, s.n)
            f.n += s.n
          }
        }
        if (f.n) {
          f.now.divideScalar(f.n)
          f.target.divideScalar(f.n)
        }
        if (f.saved) f.raw.divideScalar(f.saved)
      }
      for (let i = 0; i < 4; i++) {
        for (const f of feet)
          if (f.n >= 3 || (keep && f.saved >= 3)) {
            v.subVectors(f.target, f.now)
            if (keep && f.saved >= 3) v.lerp(f.raw, f.n >= 3 ? 0.56 : 1)
            v.sub(drift)
            v.y = 0
            const d = v.length()
            if (d > slack) drift.addScaledVector(v, 1 - slack / d).clampLength(0, REACH)
          }
      }
    }
    const x = g.position.x,
      z = g.position.z

    g.position.y += floor(x + drift.x, z + drift.z) - floor(x, z)
    g.position.add(drift)
    for (let i = 0; i < feet.length; i++) {
      const f = feet[i]
      for (const j of f.joints) j.prev.copy(j.b.quaternion)
      for (let k = 0; k < f.points.length; k++) {
        const s = f.points[k]
        s.was = s.on
        s.old.copy(s.at).add(drift)
      }
    }
  }
}

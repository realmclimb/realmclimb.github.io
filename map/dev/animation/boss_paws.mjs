// 掌墊頂點的蒙皮資料：每個影響四個一組 [x·w, y·w, z·w, w]，同一種首領共用一份，攤成連續陣列。
// 原本每點是一串小物件，四隻同時在場時記憶體跳來跳去，比計算本身還花時間。
const tables = new WeakMap()
function table(T, skin, view, feet, links) {
  if (tables.has(view)) return tables.get(view)
  const { bones, boneInverses } = skin.skeleton,
    { position, skinIndex, skinWeight } = view.attributes
  const idx = skinIndex.array,
    w = skinWeight.array,
    morph = view.morphAttributes.position?.[0],
    same = new Map(),
    x = new T.Vector3(),
    y = new T.Vector3()
  const lists = feet.map(() => [[], []])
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
    const point = { n: 1, bone: [], base: [], shift: [] }
    for (let j = i * 4; j < i * 4 + 4; j++)
      if (w[j]) {
        const inv = boneInverses[idx[j]]
        x.fromBufferAttribute(position, i)
        if (morph) y.fromBufferAttribute(morph, i).add(x).applyMatrix4(inv)
        x.applyMatrix4(inv)
        if (morph) y.sub(x)
        else y.setScalar(0)
        point.bone.push(idx[j])
        point.base.push(x.x * w[j], x.y * w[j], x.z * w[j], w[j])
        point.shift.push(y.x * w[j], y.y * w[j], y.z * w[j], 0)
      }
    same.set(key, point)
    lists[feet.indexOf(f)][bones[idx[k]] === f.end.parent ? 1 : 0].push(point)
  }
  const flat = (l) => {
    let k = 0
    return {
      count: l.length,
      n: Uint16Array.from(l, (p) => p.n),
      end: Uint32Array.from(l, (p) => (k += p.bone.length)),
      bone: Uint16Array.from(l.flatMap((p) => p.bone)),
      base: Float64Array.from(l.flatMap((p) => p.base)),
      shift: morph ? Float64Array.from(l.flatMap((p) => p.shift)) : null,
    }
  }
  const out = lists.map((l) => l.map(flat))
  tables.set(view, out)
  return out
}
// 只處理最後一層蒙皮。量相同掌墊頂點的世界位移，用肩肘及腕骨的轉動吸收滑步。
export function pawLock(T, m, skin, view) {
  const { bones } = skin.skeleton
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
      joints: [],
      now: V(),
      target: V(),
      end: b,
      ori: Q(),
      ankle: V(),
      raw: V(),
      bottom: V(),
    }
    for (let k = b; k !== f.root.parent; k = k.parent)
      f.joints.push({ b: k, arm: V(), prev: Q(), weight: k === b ? 0.4 : 1 })
    f.root.traverse((k) => {
      if (/^(front|rear)(Foot|Toe|Horselink)/.test(k.name)) links.set(k, f)
    })
    links.set(b.parent, f)
    feet.push(f)
  }
  const own = (t) => ({
    ...t,
    p: t.shift ? new Float64Array(t.base) : t.base,
    at: new Float64Array(3 * t.count),
    old: new Float64Array(3 * t.count),
    was: new Uint8Array(t.count),
    on: new Uint8Array(t.count),
    prior: new Uint8Array(t.count),
    ref: new Uint8Array(t.count),
    fix: new Uint8Array(t.count),
  })
  table(T, skin, view, feet, links).forEach(([a, b], i) => {
    feet[i].points = own(a)
    feet[i].edge = own(b)
  })
  const E = bones.map((b) => b.matrixWorld.elements),
    point = V()
  let floor, amount, limit, mixed
  // 外形變化量整格不變，先混好
  function mix() {
    if (mixed === amount) return
    mixed = amount
    for (const f of feet)
      for (const { p, base, shift } of [f.points, f.edge]) if (shift) for (let i = 0; i < p.length; i++) p[i] = base[i] + shift[i] * amount
  }
  // top：這隻腳附近地面的上界；高過它又不可能更低的點不查地面，回傳 Infinity
  function project(s, i, top, low) {
    // 一格要算上萬次，直接寫開，不經過向量物件
    const { bone, p, at, end } = s
    let X = 0,
      Y = 0,
      Z = 0
    for (let j = i ? end[i - 1] : 0; j < end[i]; j++) {
      const e = E[bone[j]],
        k = 4 * j,
        x = p[k],
        y = p[k + 1],
        z = p[k + 2],
        w = p[k + 3]
      X += e[0] * x + e[4] * y + e[8] * z + e[12] * w
      Y += e[1] * x + e[5] * y + e[9] * z + e[13] * w
      Z += e[2] * x + e[6] * y + e[10] * z + e[14] * w
    }
    at[3 * i] = X
    at[3 * i + 1] = Y
    at[3 * i + 2] = Z
    if (Y - top > low) return Infinity
    return Y - floor(X, Z)
  }
  // 在原片已離地時，限角後可能讓腕部或小臂繞過地面。只用肢骨旋轉找回原有間隙。
  function release(f) {
    const height = Math.min(Math.max(f.height, 0.004), 0.032)
    for (let pass = 0; pass < 16; pass++) {
      let low = f.low
      point.copy(f.bottom)
      for (let i = 0; i < f.edge.count; i++) {
        const y = project(f.edge, i)
        if (y < low) {
          low = y
          point.fromArray(f.edge.at, 3 * i)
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
      let low = 0
      for (let i = 0; i < f.edge.count; i++) {
        const y = project(f.edge, i)
        if (y < low) {
          point.fromArray(f.edge.at, 3 * i)
          low = y
        }
      }
      if (!low) break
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
    const s = f.points,
      { at, old, was, on, prior, ref, fix } = s
    let count = 0,
      low = Infinity,
      best = 0,
      top = initial ? -Infinity : f.top,
      nx = 0,
      ny = 0,
      nz = 0,
      ox = 0,
      oy = 0,
      oz = 0
    for (let i = 0; i < s.count; i++) {
      const y = initial ? project(s, i) : project(s, i, f.top, Math.max(low, 0.0252))
      if (initial) top = Math.max(top, at[3 * i + 1] - y)
      if (y < low) {
        best = i
        low = y
      }
      on[i] = Math.abs(y) < 0.0252 ? 1 : 0
      if (initial) {
        fix[i] = (was[i] || (!bank && prior[i])) && on[i] ? 1 : 0
        ref[i] = prior[i] && on[i]
        prior[i] = on[i]
      }
      if (fix[i]) {
        const n = s.n[i],
          k = 3 * i
        nx += at[k] * n
        ny += at[k + 1] * n
        nz += at[k + 2] * n
        ox += old[k] * n
        oy += old[k + 1] * n
        oz += old[k + 2] * n
        count += n
      }
    }
    f.now.set(nx, ny, nz)
    f.target.set(ox, oy, oz)
    f.bottom.fromArray(at, 3 * best)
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
        // 限角把掌帶進地裡的（低格率時一格差十幾公分）也用同一招抬回來
        // 沼背獸急停轉身時不鎖掌，但限角後仍可能把懸空的掌壓進地面。
        // 沿用原本的骨骼限角，只補垂直間隙，不搬動戰鬥位置。
        if (turning && !cat && !bank && f.low < -0.008 && f.low < f.height) release(f)
        else if (f.n < 3 && (f.height > 0.0252 || f.low < -0.006) && !bank && (!turning || cat)) release(f)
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
    // 容許的滑移是每六十分之一秒幾公分，格率更高時照比例縮小
    const backing = cat && c.st === 'chase' && c.give > 0 && !c.giveRun,
      fine = Math.min(1, dt * 60) * (backing ? 0.04 : 1),
      roll = (!cat && m.cb.st === 'chase' ? (bank ? 0.014 : 0.02) : 0.012) * fine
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
        const { at, old, was, on, ref, n, count } = f.points
        for (let i = 0; i < count; i++) {
          if (ref[i]) {
            f.raw.x += (old[3 * i] - at[3 * i]) * n[i]
            f.raw.y += (old[3 * i + 1] - at[3 * i + 1]) * n[i]
            f.raw.z += (old[3 * i + 2] - at[3 * i + 2]) * n[i]
            f.saved += n[i]
          }
          if (on[i] && was[i]) {
            f.now.addScaledVector(point.fromArray(at, 3 * i), n[i])
            f.target.addScaledVector(point.fromArray(old, 3 * i), n[i])
            f.n += n[i]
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
            if (d > slack * fine) drift.addScaledVector(v, 1 - (slack * fine) / d).clampLength(0, REACH)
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
      const { at, old, was, on } = f.points
      was.set(on)
      for (let k = 0; k < at.length; k += 3) {
        old[k] = at[k] + drift.x
        old[k + 1] = at[k + 1] + drift.y
        old[k + 2] = at[k + 2] + drift.z
      }
    }
  }
}

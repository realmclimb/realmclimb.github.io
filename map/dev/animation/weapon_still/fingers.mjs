// 兩種身體的 CC 骨架各有五條指鏈。只改演練用身體的複本，避免改到換裝快取。
// 以腕骨的綁定座標操作。+Y 指尖，+Z 食指側，左右掌心的 X 符號相反。
const ease = (a, b, v) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
}
export function fingers(T, model) {
  const mesh = model.root.getObjectByName('Mesh_0'),
    sk = mesh.skeleton
  model.stillBind = mesh.geometry.attributes.position
  mesh.geometry = mesh.geometry.clone()
  const { position, normal, skinIndex: ids, skinWeight: weights } = mesh.geometry.attributes
  const V = T.Vector3,
    M = T.Matrix4
  return function grip(side, s) {
    const hand = model.bones[side + 'Hand'],
      wrist = sk.bones.indexOf(hand)
    const toHand = sk.boneInverses[wrist].clone().multiply(mesh.bindMatrix)
    const entries = [],
      chains = [],
      names = ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']
    const base = sk.boneInverses[wrist]
    for (const name of names) {
      const chain = []
      for (let k = 1; k <= 3; k++) {
        const bone = model.bones[side + 'Hand' + name + k],
          index = sk.bones.indexOf(bone)
        if (index < 0) throw Error('缺少指骨 ' + side + name + k)
        const axis = new V(0, 0, -s).transformDirection(
          sk.boneInverses[index].clone().multiply(base.clone().invert()),
        )
        chain.push({ bone, index, axis, base: bone.quaternion.clone() })
      }
      chains.push(chain)
    }
    const a = new V()
    for (let i = 0; i < position.count; i++) {
      const off = i * 4
      let sum = 0,
        dominant = 0,
        peak = 0
      for (let j = 0; j < 4; j++) {
        const n = sk.bones[ids.array[off + j]].name,
          w = weights.array[off + j]
        if (!w || !n.includes(side + 'Hand')) continue
        sum += w
        const f = names.findIndex((k) => n.includes(k))
        if (f >= 0 && w > peak) {
          dominant = f
          peak = w
        }
      }
      if (sum < 0.08) continue
      const v = new V().fromBufferAttribute(position, i).applyMatrix4(toHand)
      if (v.y < -0.039) continue
      if (v.y < 0.015) {
        const strength = ease(-0.039, 0.015, v.y)
        for (let j = 0; j < 4; j++) weights.array[off + j] *= 1 - strength
        let k = 0
        for (let j = 0; j < 4; j++) if (weights.array[off + j] < weights.array[off + k]) k = j
        const residual = weights.array[off + k]
        ids.array[off + k] = wrist
        weights.array[off + k] = strength + residual
        continue
      }
      const x = v.x * s,
        y = v.y,
        z = v.z
      // 掌根保留在腕骨。沿本指近節、中節、末節分配，遠端不混入鄰指。
      const f = dominant,
        short = f === 3,
        isThumb = f === 4
      const u = isThumb ? (y - 0.033) / 0.028 : (y - (short ? 0.077 : 0.09)) / (short ? 0.029 : 0.035)
      const h = Math.min(2.9999, Math.max(0, u)),
        j = Math.floor(h),
        chain = chains[f]
      ids.setXYZW(i, j ? chain[j - 1].index : wrist, chain[j].index, 0, 0)
      weights.setXYZW(i, 1 - (h - j), h - j, 0, 0)
      const th = ease(0.024, 0.053, x) * ease(-0.014, 0.038, z)
      entries.push({
        i,
        v,
        x,
        y,
        z,
        th,
        n: new V().fromBufferAttribute(normal, i).transformDirection(toHand),
      })
    }
    ids.needsUpdate = weights.needsUpdate = true
    // UV 縫上同一點只解一次。用原三角邊長限制指縫拉伸，並檢查指腹的整條邊。
    const weld = new Map(),
      points = [],
      edges = [],
      slots = []
    for (const e of entries) {
      const key = e.v
        .toArray()
        .map((a) => Math.round(a * 1e5))
        .join('/')
      if (!weld.has(key)) {
        weld.set(key, e)
        points.push(e)
      }
      e.node = weld.get(key)
      slots[e.i] = e.node
    }
    const tri = mesh.geometry.index.array
    for (let i = 0; i < tri.length; i += 3)
      for (let j = 0; j < 3; j++) {
        const a = slots[tri[i + j]],
          b = slots[tri[i + ((j + 1) % 3)]]
        if (a && b && a !== b) edges.push({ a, b, len: a.v.distanceTo(b.v) })
      }
    const delta = new V(),
      closest = new V()
    function relax(radius) {
      for (let pass = 0; pass < 22; pass++)
        for (const { a, b, len } of edges) {
          const A = a.goal,
            B = b.goal
          delta.subVectors(B, A)
          const d = delta.length()
          if (d > len * 1.35 || d < len * 0.01) {
            const gain = (d > len ? d - len * 1.35 : d - len * 0.01) / Math.max(d, 1e-6)
            A.addScaledVector(delta, 0.39 * gain)
            B.addScaledVector(delta, -0.39 * gain)
          }
          delta.subVectors(B, A).setZ(0)
          closest.subVectors(A, palm).setZ(0)
          const f = Math.max(0, Math.min(1, -delta.dot(closest) / Math.max(1e-10, delta.lengthSq())))
          closest.addScaledVector(delta, f)
          const gap = radius + 0.0012 - closest.length()
          if (gap > 0) {
            closest.setLength(gap)
            A.addScaledVector(closest, 1 - f)
            B.addScaledVector(closest, f)
          }
        }
    }
    const rot = new T.Quaternion()
    function articulate(amount) {
      for (let f = 0; f < 5; f++)
        for (let j = 0; j < 3; j++) {
          const joint = chains[f][j]
          joint.bone.quaternion
            .copy(joint.base)
            .multiply(
              rot.setFromAxisAngle(
                joint.axis,
                amount * (f === 4 ? 0.33 : j === 0 ? 0.88 : j === 1 ? 1.02 : 0.77),
              ),
            )
        }
    }
    // 單次靜態求解，不能把兩套校正位置直接線性混合。把圓柱握把周圍的目標表面換回線性蒙皮前的頂點，
    // 因此手指轉動時仍保留指腹厚度，手掌內側不會縮進握把。
    const palm = new V(s * 0.046, 0.084, -0.017)
    const mats = sk.bones.map(() => new M()),
      mat = new M(),
      local = new M(),
      rotN = new T.Matrix3()
    function curl(radius, thumb = false) {
      articulate(radius ? 1 : 0)
      hand.updateWorldMatrix(true, true)
      local.copy(hand.matrixWorld).invert()
      for (let i = 0; i < mats.length; i++)
        mats[i]
          .multiplyMatrices(local, sk.bones[i].matrixWorld)
          .multiply(sk.boneInverses[i])
          .multiply(mesh.bindMatrix)
      for (const e of points) {
        const { x, y, z, th } = e
        const pink = 1 - ease(-0.068, -0.024, z)
        // 先映射到掌指弧，再在虎口分流。圓周角單調遞增，指腹厚度連續。
        const distal = ease(0.079, 0.119, y)
        const depth = ease(0.042, 0.098, y)
        const theta =
          (y - 0.085 + 0.01 * pink) / (model.sex === 'm' ? 0.043 - 0.006 * pink : 0.047 - 0.006 * pink)
        const arc = ease(0.058, 0.112, y)
        const soft = (d) => 0.005 * Math.log1p(Math.exp(d / 0.007))
        const blend =
          ease(0.014, 0.045, x) *
          (1 - ease(0.132, 0.158, y)) *
          (1 - distal * ease(0.094, 0.137, y) * ease(0.04, 0.02, x))
        const rad =
          radius +
          0.0013 +
          soft(
            (model.sex === 'm' ? (s > 0 ? 0.011 : 0.008) : 0.017) -
              x -
              0.006 * pink +
              0.005 * ease(0.156, 0.219, y),
          )
        let X = 0.046 - rad * Math.cos(theta)
        let Y = 0.084 + rad * Math.sin(theta)
        let Z = z - (z + 0.017) * 0.15 * depth
        let dx = x - 0.04,
          dy = 0.65 * (y - 0.11)
        const ratio = Math.hypot(dx, dy)
        let a0 = Math.atan2(dy, -dx)
        if (dx > 0 && a0 > 0) a0 -= 2 * Math.PI
        const u = radius + 0.003 + 0.49 * ratio
        const phi = a0 * (s === 1 ? 0.98 : 0.849) - 0.14
        X += (0.046 - u * Math.cos(phi) - X) * blend
        Y += (0.084 + u * Math.sin(phi) - Y) * blend
        Z -= blend * arc * 0.022
        e.goal = new V(s * X, Y, Z).lerp(e.v, 1 - ease(0.042, 0.072, y))
        e.angle = -s * (theta * distal * (1 - th) + arc * th * 0.45)
      }
      // 放鬆的空手只有輕微掌指弧，不用握拳形狀與直掌之間的線性混接。
      if (!radius)
        for (const e of points) {
          const dy = Math.max(0, e.y - 0.088)
          const bend = dy * dy * 1.9 * (1 - e.th)
          e.goal.copy(e.v)
          e.goal.x += s * bend
          e.goal.y -= 0.15 * bend
          e.angle = -s * dy * 3.8 * (1 - e.th)
        }
      if (radius) {
        for (const e of points) {
          e.nb = []
          e.next = new V()
        }
        for (const { a, b } of edges) {
          a.nb.push(b)
          b.nb.push(a)
        }
        for (let i = 0; i < 28; i++) {
          for (const e of points) {
            e.next.setScalar(0)
            for (const b of e.nb) e.next.add(b.goal)
            if (e.nb.length) e.next.divideScalar(e.nb.length)
            else e.next.copy(e.goal)
          }
          for (const e of points)
            e.goal.lerp(
              e.next,
              0.56 *
                ease(0.026, 0.055, e.y) *
                ease(0.003, 0.027, e.x) *
                ease(0.008, 0.039, e.z) *
                (1 - ease(0.1, 0.128, e.y)),
            )
        }
        // 魚際平滑只修正指縫，對拇指末節保留指腹的體積。
        for (const e of points) {
          const t = ease(0.044, 0.061, e.x) * ease(0.067, 0.109, e.y)
          if (t) {
            const p = e.goal
            p.x += s * (s * p.x - (0.046 + radius + 0.006)) * 0.94 * t
            p.z += (p.z - (model.sex === 'm' ? 0.025 : 0.032)) * 0.88 * t
          }
        }
        // 雙手劍上手的大拇指沿劍柄側緣往下扣，壓低原本過圓的魚際。
        if (thumb)
          for (const e of points) {
            const p = e.goal,
              k = e.th * ease(0.035, 0.094, e.y) * (model.sex === 'm' ? 0.65 : 1)
            const a = (p.x - palm.x) * s,
              b = p.y - palm.y
            const f = Math.atan2(b, a) + (model.sex === 'm' ? 0.07 : 0.28) * k
            const r = Math.hypot(a, b)
            const lean = r - k * Math.max(0, r - radius - 0.002) * 0.32
            p.set(
              palm.x + s * lean * Math.cos(f),
              palm.y + lean * Math.sin(f),
              p.z + k * (model.sex === 'm' ? 0.011 : -0.006),
            )
          }
        relax(radius)
      }
      // 使用握拳後的實際三角面重算法線，UV 切縫共用平滑結果。
      const ab = new V(),
        ac = new V()
      for (const e of points) e.normal = new V()
      for (let i = 0; i < tri.length; i += 3) {
        const a = slots[tri[i]],
          b = slots[tri[i + 1]],
          c = slots[tri[i + 2]]
        if (!a || !b || !c) continue
        ab.subVectors(b.goal, a.goal).cross(ac.subVectors(c.goal, a.goal))
        a.normal.add(ab)
        b.normal.add(ab)
        c.normal.add(ab)
      }
      for (const e of points) e.normal.normalize()

      for (const { i, n, node } of entries) {
        const off = i * 4,
          w = weights.array[off],
          l = mats[ids.array[off]].elements,
          r = mats[ids.array[off + 1]].elements
        for (let c = 0; c < 16; c++) mat.elements[c] = l[c] * w + r[c] * (1 - w)
        rotN.setFromMatrix4(mat).transpose()
        a.copy(node.goal).applyMatrix4(mat.invert())
        position.setXYZ(i, a.x, a.y, a.z)
        a.copy(n).applyAxisAngle(axis, node.angle)
        if (node.normal.lengthSq() > 0.5) a.lerp(node.normal, 0.8)
        a.applyMatrix3(rotN).normalize()
        normal.setXYZ(i, a.x, a.y, a.z)
      }
      position.needsUpdate = normal.needsUpdate = true
    }
    const axis = new V(0, 0, 1)
    // 交接時以圓柱角度展指，避免閉拳沿直線穿過握把。蒙皮先轉回腕骨座標，
    // 再依實際握把軸展開四指。拇指從相反一側合攏。
    function wrap(t, sideGap, radius) {
      hand.updateWorldMatrix(true, true)
      local.copy(hand.matrixWorld).invert()
      for (let i = 0; i < mats.length; i++)
        mats[i]
          .multiplyMatrices(local, sk.bones[i].matrixWorld)
          .multiply(sk.boneInverses[i])
          .multiply(mesh.bindMatrix)
      for (const e of points) {
        const p = e.goal
        if (!e.wrap) e.wrap = new V()
        const h = e.wrap
        const dy = Math.max(0, e.y - 0.088),
          bend = dy * dy * 1.9 * (1 - e.th)
        const openX = e.x + bend,
          openY = e.y - 0.15 * bend
        const x0 = 0.046 + sideGap - openX,
          y0 = openY - 0.084
        const x1 = 0.046 - s * p.x,
          y1 = p.y - 0.084
        const a0 = Math.atan2(y0, x0)
        let a1 = Math.atan2(y1, x1)
        if (a1 < -1.8 && e.y > 0.133) a1 += 2 * Math.PI
        if (a1 > 1.8 && e.x > 0.04 && e.y < 0.135) a1 -= 2 * Math.PI
        const angle = a0 + (a1 - a0) * t
        const r0 = Math.hypot(x0, y0)
        const length = Math.max(radius + 0.0025 + 0.007 * Math.sin(t * Math.PI), Math.hypot(x1, y1))
        const r = r0 + (length - r0) * t
        const k = ease(0.035, 0.068, e.y)
        h.set(s * (openX + (s * p.x - openX) * t), openY + (p.y - openY) * t, e.z + (p.z - e.z) * t)
        h.x += k * (s * (0.046 + sideGap * (1 - t) - r * Math.cos(angle)) - h.x)
        h.y += k * (0.084 + r * Math.sin(angle) - h.y)
      }
      for (const { i, node } of entries) {
        const off = i * 4,
          w = weights.array[off],
          l = mats[ids.array[off]].elements,
          r = mats[ids.array[off + 1]].elements
        for (let c = 0; c < 16; c++) mat.elements[c] = l[c] * w + r[c] * (1 - w)
        a.copy(node.wrap).applyMatrix4(mat.invert())
        position.setXYZ(i, a.x, a.y, a.z)
      }
      position.needsUpdate = true
    }
    return { curl, palm, articulate, wrap }
  }
}

// 只修握把的截面。柄頭、護手、弓梢、貼圖與全長不變。
export function handle(T, obj, radius, low, high, bow = false) {
  const mesh = obj.children[0].children[0]
  mesh.geometry = mesh.geometry.clone()
  mesh.updateWorldMatrix(true, false)
  const mat = obj.matrixWorld.clone().invert().multiply(mesh.matrixWorld),
    inv = mat.clone().invert()
  const pos = mesh.geometry.attributes.position,
    v = new T.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mat)
    const u = bow ? v.y : v.z,
      r = Math.hypot(v.x, bow ? v.z : v.y)
    const mix = ease(low - 0.022, low, u) * (1 - ease(high, high + 0.016, u)) * (1 - ease(0.043, 0.057, r))
    if (!mix || r < 1e-6) continue
    const scale = 1 + mix * (Math.min(1, radius / r) - 1)
    v.x *= scale
    if (bow) v.z *= scale
    else v.y *= scale
    v.applyMatrix4(inv)
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  pos.needsUpdate = true
}

// 護手讓開虎口。等量從刀根分配給柄身，柄尾、劍尖與整把武器的長度不變。
export function guardSpace(T, obj, long) {
  const mesh = obj.children[0].children[0]
  mesh.geometry = mesh.geometry.clone()
  mesh.updateWorldMatrix(true, false)
  const mat = obj.matrixWorld.clone().invert().multiply(mesh.matrixWorld),
    inv = mat.clone().invert()
  const pos = mesh.geometry.attributes.position,
    v = new T.Vector3()
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mat)
    const u = v.z
    if (!long) {
      const r = Math.hypot(v.x, v.y)
      if (r > 0.006 && r < 0.019 && u < 0.05 && u > -0.06) {
        const k = 1 + (0.016 / r - 1) * ease(-0.06, -0.045, u)
        v.x *= k
        v.y *= k
      }
    }
    v.z += long
      ? 0.044 * ease(-0.158, 0.056, u) * (1 - ease(0.185, 0.84, u))
      : 0.033 * ease(-0.047, 0.043, u) * (1 - ease(0.092, 0.375, u))
    v.applyMatrix4(inv)
    pos.setXYZ(i, v.x, v.y, v.z)
  }
  pos.needsUpdate = true
}

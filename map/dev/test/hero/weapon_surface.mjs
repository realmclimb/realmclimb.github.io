// 弦、弓身與左臂的三角面檢查。只用於回放，遊戲不載入。
// 首格建樹，之後逐格更新蒙皮與包圍盒。所有節點都轉到弓的局部座標。
function surfaces(T, v, inverseBow) {
  const updates = new WeakMap()
  const build = (faces) => {
    if (!faces.length) throw Error('量測缺少表面')
    const box = new T.Box3()
    for (const f of faces) box.union(f.box)
    if (faces.length < 8) return { box, faces }
    const dim = box.getSize(v())
    const k = dim.x > dim.y ? (dim.x > dim.z ? 'x' : 'z') : dim.y > dim.z ? 'y' : 'z'
    faces.sort((a, b) => a.mid[k] - b.mid[k])
    const m = faces.length >> 1
    return { box, a: build(faces.slice(0, m)), b: build(faces.slice(m)) }
  }
  function collect(obj, label) {
    const result = []
    obj.traverseVisible((o) => {
      if (!o.isMesh) return
      const g = o.geometry,
        { position, skinIndex, skinWeight } = g.attributes
      const pts = [],
        index = g.index?.array,
        count = index ? index.length : position.count
      const mat = new T.Matrix4()
      const mats = o.skeleton?.bones.map(() => new T.Matrix4())
      const a = v(),
        b = v()
      function deform() {
        if (mats) {
          mat.multiplyMatrices(o.matrixWorld, o.bindMatrixInverse).premultiply(inverseBow)
          for (let i = 0; i < mats.length; i++)
            mats[i]
              .multiplyMatrices(mat, o.skeleton.bones[i].matrixWorld)
              .multiply(o.skeleton.boneInverses[i])
              .multiply(o.bindMatrix)
        }
        for (const q of pts) {
          if (!q.use) continue
          const i = q.index
          a.fromBufferAttribute(position, i)
          if (!mats) {
            q.copy(a).applyMatrix4(o.matrixWorld).applyMatrix4(inverseBow)
            continue
          }
          q.setScalar(0)
          for (let j = 4 * i; j < 4 * i + 4; j++)
            if (skinWeight.array[j])
              q.addScaledVector(b.copy(a).applyMatrix4(mats[skinIndex.array[j]]), skinWeight.array[j])
        }
      }

      for (let i = 0; i < position.count; i++) {
        const p = v()
        if (o.isSkinnedMesh) {
          o.boneTransform(i, p)
          let best = 4 * i
          for (let j = 1; j < 4; j++)
            if (skinWeight.array[4 * i + j] > skinWeight.array[best]) best = 4 * i + j
          p.tag = o.skeleton.bones[skinIndex.array[best]].name.slice(9)
        } else p.tag = label
        if (!o.isSkinnedMesh) p.fromBufferAttribute(position, i)
        p.index = i
        updates.set(p, deform)
        pts.push(p.applyMatrix4(o.matrixWorld))
      }
      for (let i = 0; i < count; i += 3) {
        const p = [0, 1, 2].map((k) => pts[index ? index[i + k] : i + k])
        const t = new T.Triangle(...p)
        if (t.getArea() < 1e-13) continue
        result.push({ p, t, box: new T.Box3().setFromPoints(p), mid: t.getMidpoint(v()) })
      }
    })
    return result
  }
  const ray = new T.Ray(),
    u = v(),
    w = v(),
    r = v(),
    pt = v(),
    q = v()
  const clamp = (a) => Math.max(0, Math.min(1, a))
  function edge(A, B, C, D) {
    u.subVectors(B, A)
    w.subVectors(D, C)
    r.subVectors(A, C)
    const a = u.lengthSq(),
      e = w.lengthSq(),
      b = u.dot(w),
      f = w.dot(r),
      c = u.dot(r),
      den = a * e - b * b
    let s = den > 1e-24 ? clamp((b * f - c * e) / den) : 0
    const t = clamp((b * s + f) / e)
    s = clamp((b * t - c) / a)
    return r.addScaledVector(u, s).addScaledVector(w, -t).lengthSq()
  }
  function face(a, b) {
    let d = Infinity
    for (let i = 0; i < 3; i++) {
      const x = a.p[i],
        y = a.p[(i + 1) % 3]
      ray.origin.copy(x)
      ray.direction.subVectors(y, x).normalize()
      if (ray.intersectTriangle(...b.p, false, pt) && pt.distanceToSquared(x) <= x.distanceToSquared(y))
        return 0
      d = Math.min(d, b.t.closestPointToPoint(x, q).distanceToSquared(x))
    }
    return d
  }
  function bounds(a, b) {
    const x = Math.max(0, a.min.x - b.max.x, b.min.x - a.max.x),
      y = Math.max(0, a.min.y - b.max.y, b.min.y - a.max.y),
      z = Math.max(0, a.min.z - b.max.z, b.min.z - a.max.z)
    return x * x + y * y + z * z
  }
  function distance(A, B, limit = Infinity) {
    let best = limit * limit
    function scan(a, b) {
      if (bounds(a.box, b.box) >= best) return
      if (a.faces && b.faces) {
        for (const f of a.faces)
          for (const g of b.faces) {
            if (bounds(f.box, g.box) >= best) continue
            let d = Math.min(face(f, g), face(g, f))
            for (let i = 0; i < 3 && d > 0; i++)
              for (let j = 0; j < 3; j++)
                d = Math.min(d, edge(f.p[i], f.p[(i + 1) % 3], g.p[j], g.p[(j + 1) % 3]))
            if (d < best) {
              best = d
            }
          }
      } else if (!a.faces && (b.faces || a.box.getSize(pt).lengthSq() > b.box.getSize(q).lengthSq())) {
        if (bounds(a.a.box, b.box) < bounds(a.b.box, b.box)) {
          scan(a.a, b)
          scan(a.b, b)
        } else {
          scan(a.b, b)
          scan(a.a, b)
        }
      } else if (bounds(a.box, b.a.box) < bounds(a.box, b.b.box)) {
        scan(a, b.a)
        scan(a, b.b)
      } else {
        scan(a, b.b)
        scan(a, b.a)
      }
    }
    scan(A, B)
    return +(Math.sqrt(best) * 1000).toFixed(3)
  }
  function refit(b) {
    if (b.faces) {
      b.box.makeEmpty()
      for (const f of b.faces) {
        f.box.makeEmpty()
        for (const p of f.p) f.box.expandByPoint(p)
        b.box.union(f.box)
      }
    } else {
      refit(b.a)
      refit(b.b)
      b.box.copy(b.a.box).union(b.b.box)
    }
  }
  function tree(faces) {
    const todo = new Set()
    for (const f of faces)
      for (const p of f.p) {
        p.use = true
        todo.add(updates.get(p))
      }
    const t = build(faces)
    return () => {
      for (const fn of todo) fn()
      refit(t)
      return t
    }
  }
  return { collect, tree, distance }
}
// 只計任一頂點最大權重屬於左上臂、左前臂的三角面。握把需接觸手掌，所以不算指掌。
// 僅需辨別相交。弦與弓身分別截到 10 / 2 毫米，截值代表至少該距離。
export function bowArm(T, root) {
  const inverseBow = new T.Matrix4()
  const v = () => new T.Vector3(),
    body = root.getObjectByName('Mesh_0')
  const { collect, tree, distance } = surfaces(T, v, inverseBow)
  const arm = tree(collect(body, 'hero').filter((f) => f.p.some((p) => /^Left(Arm|ForeArm)$/.test(p.tag))))
  const bo = root.getObjectByName('trial-bow')
  const line = bo.children.find(
    (o) => o.isMesh && o.geometry.type.includes('Cylinder') && o.geometry.parameters.radiusTop < 0.003,
  )
  const string = tree(collect(line, 'line'))
  const bow = tree(collect(bo.getObjectByName('weaponFX'), 'wood'))
  return () => {
    inverseBow.copy(bo.matrixWorld).invert()
    const a = arm()
    return [distance(a, string(), 0.01), distance(a, bow(), 0.002)]
  }
}

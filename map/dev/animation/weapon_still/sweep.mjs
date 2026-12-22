// 靜態試裝與動態背距共用。對當前已蒙皮的三角面建樹，包括披肩的頂點著色修正。
// 三角面最近距離取頂點對面、邊對邊的最小值，另檢查邊穿過面的情況。
export function surfaces(T, fit, detail = false) {
  const { v, model } = fit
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
        { position, skinIndex, skinWeight, mantle } = g.attributes
      const pts = [],
        index = g.index?.array,
        count = index ? index.length : position.count
      const mat = new T.Matrix4()
      const mats = o.skeleton?.bones.map(() => new T.Matrix4())
      const a = v(),
        b = v()
      function deform() {
        if (mats) {
          mat.multiplyMatrices(o.matrixWorld, o.bindMatrixInverse)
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
            q.copy(a).applyMatrix4(o.matrixWorld)
            continue
          }
          q.setScalar(0)
          for (let j = 4 * i; j < 4 * i + 4; j++)
            if (skinWeight.array[j])
              q.addScaledVector(b.copy(a).applyMatrix4(mats[skinIndex.array[j]]), skinWeight.array[j])
          if (mantle) q.add(b.fromBufferAttribute(mantle, i).applyMatrix3(rot.getNormalMatrix(o.matrixWorld)))
        }
      }
      const rot = new T.Matrix3()
      for (let i = 0; i < position.count; i++) {
        const p = v()
        if (o.isSkinnedMesh) {
          o.boneTransform(i, p)
          if (mantle) p.add(v().fromBufferAttribute(mantle, i))
          let best = 4 * i
          for (let j = 1; j < 4; j++)
            if (skinWeight.array[4 * i + j] > skinWeight.array[best]) best = 4 * i + j
          if (!mantle) p.rest = v().fromBufferAttribute(model.stillBind, i).applyMatrix4(o.bindMatrix)
          p.tag = mantle ? 'cloak' : o.skeleton.bones[skinIndex.array[best]].name.slice(9)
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
    let best = limit * limit,
      first,
      other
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
              first = f
              other = g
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
    if (detail)
      return {
        mm: +(Math.sqrt(best) * 1000).toFixed(3),
        body: first.p[0].tag,
        near: other.mid.toArray().map((x) => Math.round(x * 1000)),
      }
    return Math.sqrt(best)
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
  return { collect, tree, distance, build, face }
}
// 拓撲固定，逐格只更新葉節點與包圍盒。只問是否相交時，距離超過 0.01 毫米可直接略過。
export function sweep(T, f) {
  const { collect, tree, distance } = surfaces(T, f)
  const model = f.model,
    props = f.props,
    skin = model.root.getObjectByName('Mesh_0')
  const hand = tree(collect(skin, 'skin').filter((t) => t.p.some((p) => p.tag.includes('Hand'))))
  let body
  const cached = {}
  const update = (k) => {
    if (!cached[k]) cached[k] = tree(collect(props[k], k))
    return cached[k]()
  }
  const round = (x) => Math.round(x * 100000) / 100
  return function sample(mount, fix, read = true) {
    const cross = [],
      back = {},
      keys = Object.keys(mount)
    if (keys.length) {
      if (!body)
        body = tree(
          collect(model.root, 'hair').filter((t) => t.p.some((p) => /cloak|Spine|Hips|UpLeg/.test(p.tag))),
        )
      const sk = body()
      for (const k of keys) {
        const o = props[k]
        let gap = distance(sk, update(k))
        if (fix) {
          for (let i = 0; i < 5 && Math.abs(gap - 0.03) > 0.0015; i++) {
            fix(k, T.MathUtils.clamp(gap - 0.03, -0.031, 0.034))
            o.updateMatrixWorld(true)
            gap = distance(sk, update(k))
          }
        }
        back[k] = round(gap)
      }
    }
    if (read) {
      const h = hand()
      for (const [k, o] of Object.entries(props)) {
        if (!o.visible) continue
        if (distance(h, update(k), 0.00001) === 0) cross.push(k)
      }
    }
    return { cross, back }
  }
}

// 只在手動驗圖時執行。對當前已蒙皮的三角面建樹，包括披肩的頂點著色修正。
// 三角面最近距離取頂點對面、邊對邊的最小值，另檢查邊穿過面的情況。
export function measure(T, fit) {
  const { v, model, props, hands } = fit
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
  function distance(A, B) {
    let best = Infinity,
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
    return {
      mm: +(Math.sqrt(best) * 1000).toFixed(3),
      body: first.p[0].tag,
      near: other.mid.toArray().map((x) => Math.round(x * 1000)),
    }
  }
  const body = collect(model.root, 'hair')
  const torso = build(body.filter((f) => f.p.some((p) => /cloak|Spine|Hips|UpLeg/.test(p.tag)))),
    all = build(body),
    report = {},
    finger = {},
    trees = {}
  for (const [name, o] of Object.entries(props)) {
    const tree = build(collect(o, name))
    trees[name] = tree
    report[name] = {
      ...distance(all, tree),
      back: distance(torso, tree).mm,
      floor: +(tree.box.min.y * 1000).toFixed(2),
    }
  }
  const names = Object.keys(props)
  for (let i = 0; i < names.length; i++)
    for (let j = i + 1; j < names.length; j++) {
      const a = names[i],
        b = names[j]
      report[a + '-' + b] = distance(trees[a], trees[b])
    }
  for (const side of Object.keys(hands)) {
    const weapon =
      side === 'Left'
        ? trees.grip || trees.left || trees.bow || trees.sword
        : trees.right || trees.staff || trees.sword
    finger[side] = {}
    for (const f of ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky']) {
      const group = body.filter((t) => t.p.some((p) => p.tag.startsWith(side + 'Hand' + f)))
      finger[side][f] = distance(build(group), weapon).mm
    }
  }
  // 指尖穿入另一指會留下交線。只計分離的三角形，排除共邊與 UV 縫。
  const crosses = {},
    stretch = {},
    palms = []
  for (const side of ['Right', 'Left']) {
    const fs = body.filter((f) => f.p.every((p) => p.tag.startsWith(side + 'Hand')))
    palms.push(build(fs.slice()))
    let longest = 0,
      worst
    for (const { p } of fs)
      for (let j = 0; j < 3; j++) {
        const a = p[j],
          b = p[(j + 1) % 3],
          len = a.rest.distanceTo(b.rest)
        if (len > 0.002 && a.distanceTo(b) / len > longest) {
          longest = a.distanceTo(b) / len
          const hand = model.bones[side + 'Hand'],
            o = model.root.getObjectByName('Mesh_0'),
            inv = o.skeleton.boneInverses[o.skeleton.bones.indexOf(hand)]
          worst = [a, b].map((h) => [
            h.tag,
            ...h.rest
              .clone()
              .applyMatrix4(inv)
              .toArray()
              .map((x) => Math.round(1000 * x)),
          ])
        }
      }
    stretch[side] = [+longest.toFixed(3), worst]
    const counts = {}
    for (let i = 0; i < fs.length; i++)
      for (let j = 0; j < i; j++) {
        const a = fs[i],
          b = fs[j]
        if (!a.box.intersectsBox(b.box)) continue
        if (a.p.some((p) => b.p.some((q) => p.distanceToSquared(q) < 1e-10))) continue
        if (face(a, b) !== 0 && face(b, a) !== 0) continue
        const tag = (f) => f.p[0].tag.replace(side + 'Hand', '') || 'Palm'
        const key = [tag(a), tag(b)].sort().join('/')
        counts[key] = (counts[key] || 0) + 1
      }
    crosses[side] = counts
  }
  const arms = {}
  const forearm = build(body.filter((f) => f.p.every((p) => p.tag === 'LeftForeArm')))
  const movers = build(body.filter((f) => f.p.some((p) => /Arm|Hand/.test(p.tag))))
  for (const [name, tree] of Object.entries(trees)) arms[name] = distance(movers, tree).mm
  let guard
  if (trees.shield && trees.grip) {
    const chin = body
      .flatMap((f) => f.p)
      .filter((p) => p.tag === 'Head' && Math.abs(p.x - fit.center.x) < 0.045 && p.z > fit.center.z + 0.085)
    const under = Math.min(...chin.map((p) => p.y))
    const delta = props.shield.position.y - model.bones.Spine1.getWorldPosition(v()).y
    guard = {
      arm: distance(forearm, trees.shield).mm,
      chin: Math.round((under - trees.shield.box.max.y) * 1000),
      sternum: Math.round(delta * 1000),
    }
  }
  return { report, finger, crosses, stretch, handsApart: distance(...palms).mm, arms, guard }
}

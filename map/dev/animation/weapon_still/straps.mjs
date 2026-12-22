// 只連接收起的武器。皮帶的兩端分別落在掛箍與角色表面，不用懸浮的固定世界掛點。
export function straps(T, fit, id, back) {
  if (!back && id !== 'bo') return
  const { model, props, v, at } = fit
  const leather = new T.MeshStandardMaterial({ color: 0x553223, roughness: 0.79, side: T.DoubleSide })
  const brass = new T.MeshStandardMaterial({ color: 0xb69359, metalness: 0.51, roughness: 0.46 })
  const group = new T.Group()
  model.hero.add(group)
  fit.harness = group
  const z = v(0, 0, 1),
    up = v(0, 1, 0)
  const ray = new T.Ray(v(), z)
  const surfaces = []
  for (const m of [model.root.getObjectByName('Mesh_0'), model.root.userData.cloak?.mesh]) {
    if (!m) continue
    const { position, mantle } = m.geometry.attributes,
      pts = []
    for (let i = 0; i < position.count; i++) {
      const p = v()
      m.boneTransform(i, p)
      if (mantle) p.add(v().fromBufferAttribute(mantle, i))
      pts.push(p.applyMatrix4(m.matrixWorld))
    }
    const indices = m.geometry.index.array
    for (let i = 0; i < indices.length; i += 3) {
      const a = pts[indices[i]],
        b = pts[indices[i + 1]],
        c = pts[indices[i + 2]]
      if (Math.max(a.y, b.y, c.y) > 0.55 && Math.min(a.y, b.y, c.y) < 1.12) surfaces.push([a, b, c])
    }
  }
  function fasten(from, x, y, width) {
    const end = at(x, y, 0),
      hit = v()
    ray.origin.copy(end).setZ(-1)
    for (const tri of surfaces) if (ray.intersectTriangle(...tri, false, hit)) end.z = Math.min(end.z, hit.z)
    connect(from, end, width)
  }
  function add(geometry, material) {
    const mesh = new T.Mesh(geometry, material)
    mesh.castShadow = true
    group.add(mesh)
    return mesh
  }
  function connect(from, to, width) {
    const length = from.distanceTo(to),
      dir = v().subVectors(to, from).normalize()
    const wide = v().crossVectors(up, dir).normalize(),
      normal = v().crossVectors(wide, dir)
    const strip = add(new T.CylinderGeometry(1, 1, 1, 18), leather)
    strip.scale.set(width, length + 0.004, 0.008)
    strip.position.lerpVectors(from, to, 0.5)
    strip.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(wide, dir, normal))
  }
  function band(name, k, a, b, width, x, y, off = 0) {
    const obj = props[name],
      upright = name === 'bag' || name === 'bow'
    const dir = (upright ? up : z).clone().applyQuaternion(obj.quaternion)
    const cross = v().crossVectors(dir, z).normalize(),
      normal = v().crossVectors(cross, dir)
    const center = obj.position.clone().addScaledVector(dir, k).addScaledVector(cross, off)
    const rot = new T.Quaternion().setFromRotationMatrix(new T.Matrix4().makeBasis(cross, dir, normal))
    const cuff = add(new T.CylinderGeometry(1, 1, width, 40, 1, true), leather)
    cuff.position.copy(center)
    cuff.quaternion.copy(rot)
    cuff.scale.set(a, 1, b)
    for (const s of [-1, 1]) {
      const rim = add(new T.CylinderGeometry(1, 1, 0.003, 40, 1, true), brass)
      rim.scale.set(a + 0.0007, 1, b + 0.0007)
      rim.position.copy(center).addScaledVector(dir, s * (width / 2 - 0.001))
      rim.quaternion.copy(rot)
    }
    const stud = add(new T.SphereGeometry(0.006, 12, 8), brass)
    stud.position.copy(center).addScaledVector(normal, -b)
    fasten(center.clone().addScaledVector(normal, b), x, y, width * 0.6)
    return center
  }
  if (id === 'gs') {
    band('sword', 0.37, 0.079, 0.042, 0.047, -0.034, -0.125)
    band('sword', 0.505, 0.077, 0.041, 0.038, 0.083, -0.255)
  } else if (id === 'sh') {
    const eye = band('sword', 0.347, 0.052, 0.014, 0.04, -0.047, -0.114)
    band('sword', 0.496, 0.05, 0.013, 0.037, 0.049, -0.252)
    connect(eye, props.shield.position.clone().add(v(-0.135, 0, -0.062)), 0.021)
  } else if (id === 'bo') {
    band('bag', 0.028, 0.056, 0.055, 0.038, -0.093, -0.107, 0.006)
    band('bag', -0.15, 0.054, 0.054, 0.035, -0.063, -0.249, 0.006)
    if (back) {
      band('bow', 0.048, 0.023, 0.022, 0.034, 0.04, -0.067)
      band('bow', -0.058, 0.023, 0.022, 0.032, 0.092, -0.15)
    }
  } else if (id === 'st') {
    band('staff', 0.043, 0.023, 0.023, 0.035, -0.07, -0.087)
    band('staff', -0.129, 0.023, 0.023, 0.035, 0.036, -0.246)
  } else {
    for (const s of [-1, 1]) band(s > 0 ? 'left' : 'right', 0.135, 0.019, 0.009, 0.043, 0.06 * s, -0.3)
  }
}

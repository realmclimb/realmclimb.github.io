// ST1 的握點不變。只延長杖身上段，在原本的木頸上安裝金屬座。
export const STAFF = Object.freeze({ length: 1.37, foot: 0.566, tip: 0.804, crystal: 0.718 })
export function crown(T, socket, mesh) {
  const g = mesh.geometry,
    source = g.attributes.position,
    p = new T.Vector3()
  mesh.updateMatrix()
  const transform = mesh.matrix,
    inv = transform.clone().invert()
  const pos = new T.Float32BufferAttribute(new Float32Array(source.count * 3), 3)
  const keep = [],
    index = []
  for (let i = 0; i < source.count; i++) {
    p.fromBufferAttribute(source, i).applyMatrix4(transform)
    keep.push(p.y < 0.423)
    p.y += 0.146 * T.MathUtils.smoothstep(p.y, 0.205, 0.412)
    p.applyMatrix4(inv)
    pos.setXYZ(i, p.x, p.y, p.z)
  }
  for (let i = 0; i < g.index.count; i += 3) {
    const t = [g.index.getX(i), g.index.getX(i + 1), g.index.getX(i + 2)]
    if (t.every((n) => keep[n])) index.push(...t)
  }
  g.setAttribute('position', pos)
  g.setIndex(index)
  g.computeBoundingBox()
  g.computeBoundingSphere()
  const metal = new T.MeshStandardMaterial({
    color: 0xba8340,
    metalness: 0.58,
    roughness: 0.37,
    flatShading: true,
  })
  const gold = new T.MeshStandardMaterial({
    color: 0xffd181,
    metalness: 0.45,
    roughness: 0.29,
    flatShading: true,
  })
  const gem = new T.MeshStandardMaterial({
    vertexColors: true,
    metalness: 0.13,
    roughness: 0.21,
    flatShading: true,
  })
  function add(name, geometry, material, y = 0) {
    const part = new T.Mesh(geometry, material)
    part.name = name
    part.position.y = y
    part.castShadow = true
    socket.add(part)
  }
  // 頸圈、杯底、壓條連成一體。杯口包住晶石下半，四爪向內收。
  for (const [y, h, lo, hi, m] of [
    [0.54, 0.063, 0.023, 0.031, metal],
    [0.518, 0.008, 0.026, 0.026, gold],
    [0.567, 0.012, 0.034, 0.034, gold],
    [0.59, 0.04, 0.023, 0.049, metal],
    [0.609, 0.008, 0.051, 0.051, gold],
  ]) {
    add('ferrule', new T.CylinderGeometry(hi, lo, h, 12), m, y)
  }
  const faces = [],
    colors = []
  const rings = [
    [0.589, 0.001, 0],
    [0.665, 0.06, 0],
    [0.744, 0.049, Math.PI / 8],
    [STAFF.tip, 0, 0],
  ]
  const palette = [0x358ab7, 0x52c9ed, 0x245995, 0x84ebfa, 0x347fc9, 0xb1feff, 0x297bc2, 0x55d3e3]
  function vertex(r, i) {
    const [y, radius, offset] = rings[r],
      a = (i * Math.PI) / 4 + offset
    return [radius * Math.sin(a), y, radius * Math.cos(a)]
  }
  for (let j = 0; j < 3; j++)
    for (let i = 0; i < 8; i++) {
      const a = vertex(j, i),
        b = vertex(j, i + 1),
        c = vertex(j + 1, i),
        d = vertex(j + 1, i + 1)
      for (const [n, v] of [
        [0, [...a, ...b, ...c]],
        [1, [...c, ...b, ...d]],
      ]) {
        if (j === 2 && n) continue
        faces.push(...v)
        const col = new T.Color(palette[(i + 2 * j + 3 * n) % 8]).convertSRGBToLinear()
        for (let k = 0; k < 3; k++) colors.push(col.r, col.g, col.b)
      }
    }
  const crystal = new T.BufferGeometry()
  crystal.setAttribute('position', new T.Float32BufferAttribute(faces, 3))
  crystal.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  crystal.computeVertexNormals()
  add('cut-crystal', crystal, gem)
  const claws = []
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2,
      sections = [
        [0.573, 0.028, 0.013],
        [0.624, 0.056, 0.011],
        [0.664, 0.063, 0.008],
        [0.696, 0.053, 0.003],
      ]
    const row = sections.map(([y, r, w]) =>
      Array.from({ length: 4 }, (_, j) => {
        const u = r + w * Math.cos((j * Math.PI) / 2),
          t = w * Math.sin((j * Math.PI) / 2)
        return [u * Math.sin(a) + t * Math.cos(a), y, u * Math.cos(a) - t * Math.sin(a)]
      }),
    )
    for (let k = 1; k < row.length; k++)
      for (let j = 0; j < 4; j++) {
        const m = (j + 1) % 4
        claws.push(
          ...row[k - 1][j],
          ...row[k - 1][m],
          ...row[k][j],
          ...row[k][j],
          ...row[k - 1][m],
          ...row[k][m],
        )
      }
  }
  const grip = new T.BufferGeometry()
  grip.setAttribute('position', new T.Float32BufferAttribute(claws, 3))
  grip.computeVertexNormals()
  add('talons', grip, gold)
}
// 高階杖的布條、羽毛：以綁繩處（最高點）為準收成這個比例，才不會垂到握杖的手上。weapon_gear.mjs 與 pose/parts.mjs 共用
export const HANG = 0.65

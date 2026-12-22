// 盾背的皮件：握把在盾邊、皮帶箍住前臂中段，左前臂因此平貼盾背、手腕是直的。
// 座標是盾的局部座標（公尺）：+Z 盾面朝外，前臂沿 X，手在 -X 端。數字與 weapons/pose/plan_sh.py 的握法一致，改一邊要改另一邊。
export const GRIP = Object.freeze({ gap: 0.108, back: 0.1, radius: 0.0155 })
export const FOLD = 0.12 // 背在背上時皮件壓平
export function straps(T) {
  const { gap, back, radius } = GRIP
  const leather = new T.MeshStandardMaterial({ color: new T.Color(0x572e19).convertSRGBToLinear(), roughness: 0.82 })
  const brass = new T.MeshStandardMaterial({ color: new T.Color(0xb88e5b).convertSRGBToLinear(), metalness: 0.5, roughness: 0.42 })
  const group = new T.Group()
  group.name = 'shieldStrap'
  const add = (geometry, material, x = 0, y = 0, z = 0, turn = 0) => {
    const m = new T.Mesh(geometry, material)
    m.position.set(x, y, z)
    m.rotation.x = turn
    m.castShadow = true
    group.add(m)
  }
  // 握把：兩端彎回盾背的皮纏木把
  const half = [
    [-0.098, -0.004],
    [-0.097, -0.05],
    [-0.088, -0.09],
    [-0.066, -gap],
    [-0.03, -gap],
  ]
  const path = [...half, [0, -gap], ...half.map(([y, z]) => [-y, z]).reverse()].map(([y, z]) => new T.Vector3(-back, y, z))
  add(new T.TubeGeometry(new T.CatmullRomCurve3(path, false, 'centripetal'), 44, radius, 10), leather)
  for (const s of [-1, 1]) add(new T.CylinderGeometry(0.02, 0.024, 0.012, 14), brass, -back, 0.098 * s, -0.009, -Math.PI / 2)
  // 前臂皮帶：沿前臂截面的半圈，兩端外翻釘在盾背
  const line = [[0.102, -0.006], [0.078, -0.007]]
  for (let i = 0; i <= 20; i++) {
    const a = (Math.PI * i) / 20
    line.push([0.0115 + 0.0605 * Math.cos(a), -0.009 - 0.11 * Math.sin(a) ** 0.8])
  }
  line.push([-0.055, -0.007], [-0.079, -0.006])
  const rim = [
    [0.059, 0],
    [0.0615, 0.0045],
    [0.0985, 0.0045],
    [0.101, 0],
    [0.0985, -0.0005],
    [0.0615, -0.0005],
  ]
  const pos = [],
    idx = [],
    n = line.length,
    w = rim.length
  line.forEach(([y, z], i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(n - 1, i + 1)]],
      l = Math.hypot(b[0] - a[0], b[1] - a[1])
    const ny = (b[1] - a[1]) / l,
      nz = -(b[0] - a[0]) / l
    for (const [x, o] of rim) pos.push(x, y - ny * o, z - nz * o)
  })
  for (let i = 0; i < n - 1; i++)
    for (let j = 0; j < w; j++) {
      const a = i * w + j,
        b = i * w + ((j + 1) % w)
      idx.push(a, b, a + w, b, b + w, a + w)
    }
  const band = new T.BufferGeometry()
  band.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  band.setIndex(idx)
  band.computeVertexNormals()
  const both = leather.clone()
  both.side = T.DoubleSide
  add(band, both)
  for (const y of [0.09, -0.067]) for (const x of [0.07, 0.09]) add(new T.SphereGeometry(0.0062, 10, 6, 0, 2 * Math.PI, 0, Math.PI / 2), brass, x, y, -0.0105, -Math.PI / 2)
  return group
}

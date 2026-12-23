// 弓弦與箭。弓的局部座標：Y＝上弓臂、Z＝射出方向（公尺）。數字與 weapons/pose/plan_bo.py 一致。
export const STRING = Object.freeze({ tip: 0.531, back: 0.1945, radius: 0.0015 })
export const ARROW = 0.58
export const HOOK = Object.freeze({ hand: [-0.046, 0.092, 0.004], lift: 0.076, side: 0.038 }) // 右手勾弦處（手骨座標）；箭搭在拳頭上緣、弓把側面
export function bowstring(T) {
  const group = new T.Group(),
    mat = new T.MeshStandardMaterial({ color: 0xd9c5a0 }),
    geo = new T.CylinderGeometry(STRING.radius, STRING.radius, 1, 6)
  group.name = 'bowString'
  for (let i = 0; i < 2; i++) group.add(new T.Mesh(geo, mat))
  stringer(T, group)(null, 1)
  return group
}
// 兩段弦，中點跟著箭尾；放箭後彈回，微微顫一下就停。每個角色各自一份狀態
export function stringer(T, group) {
  const tips = [1, -1].map((s) => new T.Vector3(0, STRING.tip * s, -STRING.back)),
    mid = new T.Vector3(),
    d = new T.Vector3(),
    up = new T.Vector3(0, 1, 0)
  let ring = 9
  // tail：箭尾（弓的局部座標），沒勾弦時給 null
  return (tail, dt) => {
    if (tail) {
      mid.copy(tail)
      ring = 0
    } else {
      ring += dt
      mid.set(0, 0, -STRING.back)
      if (ring < 0.3) mid.z += 0.03 * Math.exp(-ring * 16) * Math.sin(ring * 150)
    }
    tips.forEach((tip, i) => {
      const m = group.children[i]
      d.subVectors(tip, mid)
      m.scale.y = d.length()
      m.position.copy(mid).addScaledVector(d, 0.5)
      m.quaternion.setFromUnitVectors(up, d.normalize())
    })
  }
}
// 箭：原點在箭尾，+Z 朝箭頭
export function arrow(T) {
  const group = new T.Group(),
    wood = new T.MeshStandardMaterial({ color: new T.Color(0x9a7446).convertSRGBToLinear(), roughness: 0.8 }),
    steel = new T.MeshStandardMaterial({ color: new T.Color(0x9aa3ad).convertSRGBToLinear(), metalness: 0.6, roughness: 0.35 }),
    feather = new T.MeshStandardMaterial({ color: new T.Color(0xb9b2a2).convertSRGBToLinear(), roughness: 0.9, side: T.DoubleSide })
  const add = (g, m, z) => {
    const o = new T.Mesh(g, m)
    o.name = 'arrow'
    o.rotation.x = Math.PI / 2
    o.position.z = z
    o.castShadow = true
    group.add(o)
  }
  add(new T.CylinderGeometry(0.0055, 0.0055, ARROW - 0.045, 7), wood, (ARROW - 0.045) / 2)
  add(new T.ConeGeometry(0.014, 0.055, 4), steel, ARROW - 0.0275)
  for (let i = 0; i < 3; i++) {
    const a = (i * 2 * Math.PI) / 3 + Math.PI / 2,
      g = new T.BufferGeometry(),
      p = (r, z) => [r * Math.cos(a), r * Math.sin(a), z]
    g.setAttribute('position', new T.Float32BufferAttribute([...p(0.004, 0.03), ...p(0.024, 0.035), ...p(0.022, 0.085), ...p(0.004, 0.13)], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.computeVertexNormals()
    const o = new T.Mesh(g, feather)
    o.name = 'arrow'
    group.add(o)
  }
  return group
}

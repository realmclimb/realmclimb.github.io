// 角色鞋頭長短、寬度並不相同。從綁定姿勢保留鞋底不同方向的支點，取代固定腳踝高度。
const pads = new WeakMap()
function sole(p, s) {
  if (!pads.has(p)) pads.set(p, {})
  const stored = pads.get(p)
  if (stored[s]) return stored[s]
  const T = p.T,
    ankle = p.rest[s + 'Foot'].p,
    pts = []
  let mesh
  p.root.traverse((m) => {
    if (!mesh && m.isSkinnedMesh && m.skeleton.bones.includes(p.bone[s + 'Foot'])) mesh = m
  })
  const { position, skinIndex } = mesh.geometry.attributes
  for (let i = 0; i < position.count; i++) {
    const name = mesh.skeleton.bones[skinIndex.getX(i)].name
    if (name.includes(s + 'Foot') || name.includes(s + 'Toe')) pts.push(new T.Vector3().fromBufferAttribute(position, i).sub(ankle))
  }
  const hull = new Set()
  for (let i = 0; i < 16; i++)
    for (let j = 0; j < 5; j++) {
      const a = (i * Math.PI) / 8,
        b = (j * Math.PI) / 8,
        v = new T.Vector3(Math.sin(a) * Math.sin(b), -Math.cos(b), Math.cos(a) * Math.sin(b))
      let best = -Infinity,
        pt
      for (const q of pts)
        if (q.dot(v) > best) {
          best = q.dot(v)
          pt = q
        }
      if (pt) hull.add(pt)
    }
  return (stored[s] = [...hull])
}
export function contact(p, s, G, x, z, yaw, pitch, roll = 0, lift = 0) {
  const T = p.T,
    q = new T.Quaternion().setFromEuler(new T.Euler(pitch, yaw, roll, 'YXZ')),
    v = new T.Vector3()
  let y = -Infinity
  for (const pt of sole(p, s)) {
    v.copy(pt).multiplyScalar(p.scale).applyQuaternion(q)
    y = Math.max(y, G(x + v.x, z + v.z) - v.y)
  }
  if (!Number.isFinite(y)) y = G(x, z) + p.height(s + 'Foot')
  return { s, q, at: v.set(x, y + lift, z) }
}
export function plant(p, feet) {
  for (const { s, at } of feet) {
    const j = p.pos(s + 'UpLeg'),
      reach = 0.963 * (p.length(s + 'UpLeg', s + 'Leg') + p.length(s + 'Leg', s + 'Foot'))
    const max = Math.sqrt(Math.max(0.01, reach ** 2 - (at.x - j.x) ** 2 - (at.z - j.z) ** 2))
    p.at.Hips.y -= Math.max(0, j.y - at.y - max)
  }
  for (const { s, q, at, pole } of feet) {
    const k = s === 'Left' ? 1 : -1
    p.solve(
      s + 'UpLeg',
      s + 'Leg',
      s + 'Foot',
      at,
      pole || new p.T.Vector3(Math.sin(p.yaw) + k * 0.27 * Math.cos(p.yaw), 0, Math.cos(p.yaw) - k * 0.27 * Math.sin(p.yaw)),
      158,
    )
    p.D[s + 'Foot'].copy(q)
    p.has[s + 'Foot'] = true
  }
}

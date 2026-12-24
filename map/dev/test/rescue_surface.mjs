// 以正式蒙皮與頭髮頂點檢查演出，正值離地、負值陷地。單位公尺。
export function surface(p, stage, ground) {
  const T = p.T,
    inv = stage.matrix.clone().invert(),
    groups = []
  p.root.traverseVisible((m) => {
    if (!m.isMesh) return
    const hair = m.parent === p.bone.Head
    if (!hair && !m.isSkinnedMesh) return
    const { position, skinIndex, skinWeight } = m.geometry.attributes
    const indices = []
    for (let i = 0; i < position.count; i++) {
      const k = hair ? 'Head' : m.skeleton.bones[skinIndex.getX(i)].name.replace(/^mixamorig:?/, '')
      let name
      if (k === 'Head') name = 'head'
      else if (k.includes('Hand')) name = k.startsWith('Left') ? 'lh' : 'rh'
      else if (k.startsWith('RightToe')) name = 'toe'
      else if (/Foot|Toe/.test(k)) name = k.startsWith('Left') ? 'lf' : 'rf'
      else if (/Leg/.test(k) && Math.abs(position.getY(i) - p.rest.RightLeg.p.y) < 0.043) name = k.startsWith('Left') ? 'lk' : 'rk'
      if (name) indices.push([i, name])
    }
    groups.push({ m, indices, div: skinWeight?.normalized ? 255 : 1 })
  })
  const head = [],
    center = new T.Vector3(),
    v = new T.Vector3()
  return function sample() {
    p.root.updateWorldMatrix(true, false)
    p.root.updateMatrixWorld(true)
    const low = { lh: Infinity, rh: Infinity, toe: Infinity, lf: Infinity, rf: Infinity, lk: Infinity, rk: Infinity }
    let n = 0
    center.setScalar(0)
    for (const { m, indices, div } of groups) {
      const to = inv.clone().multiply(m.matrixWorld)
      if (m.isSkinnedMesh)
        to.multiply(m.bindMatrixInverse)
          .multiply(new T.Matrix4().makeScale(1 / div, 1 / div, 1 / div))
          .multiply(m.bindMatrixInverse.clone().invert())
      for (const [i, k] of indices) {
        if (m.isSkinnedMesh) m.boneTransform(i, v)
        else v.fromBufferAttribute(m.geometry.attributes.position, i)
        v.applyMatrix4(to)
        if (k === 'head') {
          center.add(v)
          ;(head[n++] ??= new T.Vector3()).copy(v)
        } else low[k] = Math.min(low[k], v.y - ground(v.x, v.z))
      }
    }
    return { head, center: center.divideScalar(n), ...low }
  }
}
// 兩頭沿中心連線的投影間距，是兩個表面最近距離的保守下界。
export function separation(a, b) {
  const axis = b.center.clone().sub(a.center).normalize()
  let hi = -Infinity,
    lo = Infinity
  for (const v of a.head) hi = Math.max(hi, v.dot(axis))
  for (const v of b.head) lo = Math.min(lo, v.dot(axis))
  return lo - hi
}

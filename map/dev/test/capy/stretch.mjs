// 以原始網格為基準。three r128 逐骨矩陣作用於綁定點，再以實際蒙皮權重加總。
export function stretchGuard(T, skin, scale) {
  const {
    index,
    attributes: { position, skinIndex, skinWeight },
  } = skin.geometry
  const xyz = new Float64Array(position.count * 3),
    v = new T.Vector3()
  const { bones, boneInverses } = skin.skeleton,
    mat = bones.map(() => new T.Matrix4())
  const edges = [],
    seen = new Set()
  for (let i = 0; i < index.count; i++) {
    const a = index.getX(i),
      b = index.getX(i % 3 === 2 ? i - 2 : i + 1)
    const key = Math.min(a, b) * position.count + Math.max(a, b)
    if (seen.has(key)) continue
    seen.add(key)
    const len =
      v.fromBufferAttribute(position, a).distanceTo(new T.Vector3().fromBufferAttribute(position, b)) * scale
    edges.push(a * 3, b * 3, len * len)
  }
  const table = Float64Array.from(edges)
  const result = { max: 0, edges: table.length / 3 }
  const si = skinIndex.array,
    w = skinWeight.array
  result.sample = (frame) => {
    for (let i = 0; i < bones.length; i++)
      mat[i].multiplyMatrices(bones[i].matrixWorld, boneInverses[i]).multiply(skin.bindMatrix)
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i),
        y = position.getY(i),
        z = position.getZ(i)
      let X = 0,
        Y = 0,
        Z = 0,
        sum = 0
      for (let j = i * 4; j < i * 4 + 4; j++) {
        if (!w[j]) continue
        const e = mat[si[j]].elements
        X += w[j] * (e[0] * x + e[4] * y + e[8] * z + e[12])
        Y += w[j] * (e[1] * x + e[5] * y + e[9] * z + e[13])
        Z += w[j] * (e[2] * x + e[6] * y + e[10] * z + e[14])
        sum += w[j]
      }
      xyz[i * 3] = X / sum
      xyz[i * 3 + 1] = Y / sum
      xyz[i * 3 + 2] = Z / sum
    }
    for (let i = 0; i < table.length; i += 3) {
      const a = table[i],
        b = table[i + 1],
        d = table[i + 2]
      const q = (xyz[a] - xyz[b]) ** 2 + (xyz[a + 1] - xyz[b + 1]) ** 2 + (xyz[a + 2] - xyz[b + 2]) ** 2
      if (!Number.isFinite(q)) throw Error('非有限頂點')
      if (q > d * result.max ** 2) {
        result.max = Math.sqrt(q / d)
        result.where = [frame, a / 3, b / 3]
      }
    }
  }
  return result
}

// 兩節腿解到目標點：腕（踝）的朝向不變，彎向給提示。首領登場、上岸這類「落點先排好、腿再去就它」的演出共用。
export function limbReach(T) {
  const V = () => new T.Vector3(),
    a = V(), b = V(), d = V(), pole = V(), hint = V(), from = V(), to = V(),
    keep = new T.Quaternion(), inv = new T.Quaternion(), spin = new T.Quaternion()
  function aim(o, x, y) {
    o.parent.getWorldQuaternion(inv).invert()
    o.quaternion.premultiply(spin.setFromUnitVectors(x.applyQuaternion(inv).normalize(), y.applyQuaternion(inv).normalize()))
    o.updateMatrixWorld(true)
  }
  // f：{ upper, end }；(dx, dy, dz) 腕要搬多少；ahead：膝蓋往哪邊彎（世界方向）；w：照提示彎的比重
  return function reach(f, dx, dy, dz, ahead, w) {
    const knee = f.end.parent
    a.setFromMatrixPosition(f.upper.matrixWorld)
    b.setFromMatrixPosition(knee.matrixWorld)
    d.setFromMatrixPosition(f.end.matrixWorld)
    f.end.getWorldQuaternion(keep)
    const l = a.distanceTo(b), n = b.distanceTo(d)
    pole.subVectors(b, a)
    d.x += dx
    d.y += dy
    d.z += dz
    d.sub(a)
    const len = Math.max(Math.abs(l - n) + 0.002, Math.min(l + n - 0.002, d.length()))
    d.normalize()
    hint.copy(ahead)
    pole.addScaledVector(d, -pole.dot(d))
    pole.multiplyScalar(1 - 0.85 * w).addScaledVector(hint.addScaledVector(d, -hint.dot(d)).normalize(), l * w)
    const k = (l * l - n * n + len * len) / (2 * len)
    pole.setLength(Math.sqrt(Math.max(0, l * l - k * k))).addScaledVector(d, k)
    aim(f.upper, from.subVectors(b, a), to.copy(pole))
    b.setFromMatrixPosition(knee.matrixWorld)
    aim(knee, from.setFromMatrixPosition(f.end.matrixWorld).sub(b), to.copy(d).multiplyScalar(len).sub(pole))
    f.end.quaternion.copy(knee.getWorldQuaternion(inv).invert()).multiply(keep)
    f.end.updateMatrixWorld(true)
  }
}
// 每隻腳的靜態資料：關節、腿長、腕離掌底多高、平放時的朝向，以及掌與爪外皮的取樣點（量真正最低的地方）
export function limbFeet(T, skin, size) {
  const { bones, boneInverses } = skin.skeleton, { position, skinIndex, skinWeight } = skin.geometry.attributes,
    V = () => new T.Vector3(), Q = () => new T.Quaternion(), m4 = new T.Matrix4(), one = V(),
    rest = boneInverses.map((m) => new T.Matrix4().copy(m).invert()), turn = (i) => Q().setFromRotationMatrix(m4.extractRotation(rest[i])), at = (i) => V().setFromMatrixPosition(rest[i])
  let ground = Infinity
  for (let i = 0; i < position.count; i++) ground = Math.min(ground, one.fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix).y)
  const main = (v) => {
    let n = 4 * v
    for (let j = n + 1; j < 4 * v + 4; j++) if (skinWeight.array[j] > skinWeight.array[n]) n = j
    return skinIndex.array[n]
  }
  const owner = Uint16Array.from({ length: position.count }, (_, v) => main(v)) // 四隻腳共用，不各掃一遍
  return ['frontHorselinkL', 'frontHorselinkR', 'rearHorselinkL', 'rearHorselinkR'].map((name, i) => {
    const k = bones.findIndex((b) => b.name === name), end = bones[k], knee = bones.indexOf(end.parent), upper = bones.indexOf(end.parent.parent), own = new Set(), toes = [], cells = new Map()
    end.traverse((b) => {
      own.add(bones.indexOf(b))
      if (b !== end && b.isBone) toes.push({ b, q: turn(bones.indexOf(b.parent)).invert().multiply(turn(bones.indexOf(b))) })
    })
    for (let v = 0; v < position.count; v++) {
      const n = owner[v]
      if (!own.has(n)) continue
      one.fromBufferAttribute(position, v).applyMatrix4(skin.bindMatrix)
      if (one.y - ground > 0.09) continue
      const key = [Math.round(one.x * 40), Math.round(one.z * 40)].join(), had = cells.get(key)
      if (!had || one.y < had.y) cells.set(key, { y: one.y, b: bones[n], p: one.clone().applyMatrix4(boneInverses[n]) })
    }
    const skinned = [...cells.values()], p = at(k)
    return {
      front: i < 2, end, upper: bones[upper], toes, flat: turn(k), home: [p.x * size, p.z * size], high: (p.y - ground) * size,
      len: (p.distanceTo(at(knee)) + at(knee).distanceTo(at(upper))) * size,
      lowest(floor) {
        let low = Infinity
        for (const o of skinned) low = Math.min(low, one.copy(o.p).applyMatrix4(o.b.matrixWorld).y - floor(one.x, one.z))
        return low
      },
    }
  })
}

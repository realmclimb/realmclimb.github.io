// 離線用。傳入未開始播放動畫、原點朝 +Z 的角色外層 Group。
// 由載入完成的遊戲模型擷取真正蒙皮，不把暫存骨架或貼圖送入版本庫。
export function extractRig(T, group) {
  group.updateMatrixWorld(true)
  const mesh = group.getObjectByName('Mesh_0')
  const { bones } = mesh.skeleton
  const v = new T.Vector3(),
    q = new T.Quaternion()
  const data = mesh.geometry,
    a = data.attributes
  const bone = (o) => o.name.replace(/^mixamorig/, '')
  const joints = bones.map((o) => ({
    name: bone(o),
    parent: bones.includes(o.parent) ? bone(o.parent) : '',
    point: o.getWorldPosition(v).toArray(),
    rotation: o.getWorldQuaternion(q).toArray(),
    local: o.quaternion.toArray(),
    offset: o.position.toArray(),
    scale: o.parent.getWorldScale(v).x,
  }))
  const vertices = []
  for (let i = 0; i < a.position.count; i++) {
    mesh.boneTransform(i, v)
    if (a.skinWeight.normalized) v.divideScalar(255)
    const w = []
    for (let j = 0; j < 4; j++) {
      const k = 4 * i + j
      if (a.skinWeight.array[k])
        w.push([
          a.skinIndex.array[k],
          a.skinWeight.array[k] / (a.skinWeight.normalized ? 255 : 1),
        ])
    }
    vertices.push([v.applyMatrix4(mesh.matrixWorld).toArray(), w])
  }
  return { joints, vertices, indices: Array.from(data.index.array) }
}

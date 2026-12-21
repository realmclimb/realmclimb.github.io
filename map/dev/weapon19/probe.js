;({ rate = 60, list = null, step = 1 }) => {
  const { model, player, moves } = ex,
    { hero, root } = model,
    { rig } = player
  const V = THREE.Vector3,
    M = THREE.Matrix4,
    b = root.getObjectByName('Mesh_0')
  const sections = [b, root.userData.cloak.mesh].map((o) => {
    const { position, skinIndex, skinWeight } = o.geometry.attributes,
      sk = o.skeleton,
      bones = sk.bones
    const mats = bones.map(() => new M()),
      v = new V(),
      vs = []
    for (let i = 0; i < position.count; i += step) {
      let start = 4 * i,
        k = start
      for (let j = 1; j < 4; j++) if (skinWeight.array[start + j] > skinWeight.array[k]) k = start + j
      const tag = o === b ? bones[skinIndex.array[k]].name.slice(9) : 'cloak'
      if (/Hand/.test(tag)) continue
      const pos = new V().fromBufferAttribute(position, i).applyMatrix4(o.bindMatrix)
      const skin = []
      for (let j = 0; j < 4; j++) {
        const a = skinWeight.array[start + j]
        if (a) skin.push({ m: mats[skinIndex.array[start + j]], a })
      }
      vs.push({ tag, pos, skin })
    }
    return { o, sk, mats, vs }
  })
  const tools = [rig.great, rig.blade, rig.shield].map((obj) => {
    let mesh
    obj.traverse((o) => {
      if (o.isMesh) mesh = o
    })
    const attr = mesh.geometry.attributes.position,
      box = new THREE.Box3()
    mesh.updateWorldMatrix(true, false)
    const local = obj.matrixWorld.clone().invert().multiply(mesh.matrixWorld)
    const pts = []
    for (let i = 0; i < attr.count; i++) pts.push(new V().fromBufferAttribute(attr, i).applyMatrix4(local))
    return { obj, pts, inv: new M() }
  })
  let report = {}
  const a = new V(),
    v = new V(),
    w = new V(),
    p = new V(),
    rel = new M()
  for (let dual of [true, false])
    for (let row of moves) {
      const id = (dual ? 'gs-' : 'sh-') + row[0]
      if (list && !list.includes(id)) continue
      const S = (report[id] = {})
      const hit = (k, x, t, tag = '') => {
        if (!S[k] || S[k][0] < x) S[k] = [x, +t.toFixed(3), tag]
      }
      for (let j = 0; j <= Math.ceil(row[3] * rate); j++) {
        const t = Math.min(j / rate, row[3]),
          m = player.play(row, dual, t, 1 / rate)
        hero.updateMatrixWorld(true)
        hit('palm', Math.max(m.right, m.left), t)
        const sword = tools[dual ? 0 : 1].inv
          .copy(dual ? rig.great.matrixWorld : rig.blade.matrixWorld)
          .invert()
        const shield = tools[2].inv.copy(rig.shield.matrixWorld).invert()
        for (const { obj, pts } of tools)
          if (obj.visible) {
            let low = 999
            for (let i = 0; i < pts.length; i++)
              low = Math.min(low, w.copy(pts[i]).applyMatrix4(obj.matrixWorld).y)
            hit(obj === rig.shield ? 'shieldFloor' : 'floor', -low, t)
          }
        let minBody = 99
        for (const { o, sk, mats, vs } of sections) {
          rel.multiplyMatrices(o.matrixWorld, o.bindMatrixInverse)
          for (let k = 0; k < mats.length; k++)
            mats[k].multiplyMatrices(rel, sk.bones[k].matrixWorld).multiply(sk.boneInverses[k])
          for (let k = 0; k < vs.length; k++) {
            const { tag, pos, skin } = vs[k]
            v.setScalar(0)
            for (let l = 0; l < skin.length; l++)
              v.addScaledVector(a.copy(pos).applyMatrix4(skin[l].m), skin[l].a)
            if (o === b) minBody = Math.min(minBody, v.y)
            p.copy(v).applyMatrix4(sword)
            const x = Math.abs(p.x),
              y = Math.abs(p.y),
              z = p.z
            let depth = dual
              ? Math.max(
                  Math.min(0.073 - x, 0.036 - y, z - 0.18, 1.36 - z),
                  Math.min(0.166 - x, 0.044 - y, z - 0.068, 0.18 - z),
                  Math.min((z < -0.2 ? 0.038 : 0.032) - Math.hypot(x, y), z + 0.292, 0.069 - z),
                )
              : Math.max(
                  Math.min(0.044 - x, 0.014 - y, z - 0.13, 0.736 - z),
                  Math.min(0.103 - x, 0.024 - y, z - 0.053, 0.128 - z),
                  Math.min(0.019 - Math.hypot(x, y), z + 0.13, 0.053 - z),
                )
            if (depth > 0)
              hit(
                'blade' + (tag === 'cloak' ? 'Cape' : ''),
                depth,
                t,
                tag +
                  ' ' +
                  p
                    .toArray()
                    .map((x) => Math.round(x * 1000))
                    .join(','),
              )
            if (!dual) {
              p.copy(v).applyMatrix4(shield)
              depth = Math.min(0.37 - Math.hypot(p.x - 0.079, p.y), p.z - 0.061, 0.137 - p.z)
              if (depth > 0)
                hit(
                  'shield' + (tag === 'cloak' ? 'Cape' : ''),
                  depth,
                  t,
                  tag +
                    ' ' +
                    p
                      .toArray()
                      .map((x) => Math.round(x * 1000))
                      .join(','),
                )
            }
          }
        }
        hit('body', -minBody, t)
        if (j === Math.ceil(row[3] * rate)) hit('end', minBody, t)
      }
    }
  return report
}

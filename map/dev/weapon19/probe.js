({ rate = 60, list = null, step = 1 }) => {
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
    const attr = mesh.geometry.attributes.position
    mesh.updateWorldMatrix(true, false)
    const local = obj.matrixWorld.clone().invert().multiply(mesh.matrixWorld)
    const pts = []
    for (let i = 0; i < attr.count; i++) pts.push(new V().fromBufferAttribute(attr, i).applyMatrix4(local))
    return { obj, pts, inv: new M() }
  })
  const shieldSize = new THREE.Box3().setFromPoints(tools[2].pts).getSize(new V())
  if (Math.abs(shieldSize.x - 0.4) > 0.001 || Math.abs(shieldSize.y - 0.4) > 0.001)
    throw Error('盾牌外徑超出 40 cm ± 1 mm')
  const grade = Math.tan(Math.PI / 12)
  let report = {}
  const projection = new M(),
    view = new M(),
    ndc = new V()
  const a = new V(),
    v = new V(),
    w = new V(),
    p = new V(),
    rel = new M()
  for (let dual of [true, false])
    for (let row of moves) {
      const id = (dual ? 'gs-' : 'sh-') + row[0]
      if (dual ? row[0] === 'bash' : row[0] === 'fire') continue
      const pack = dual && (row[0] === 'back' || row[0] === 'backrun')
      const duration = ex.playTime(row, dual)
      if (list && !list.includes(id)) continue
      const S = (report[id] = {})
      const support = dual && ['cleave', 'chain'].includes(row[0])
      const ankles = ['Left', 'Right'].map((side) => ({
        foot: model.bones[side + 'Foot'],
        axis: new V(),
        start: new V(),
        planted: false,
        steps:
          row[0] === 'chain'
            ? side === 'Left'
              ? [
                  [0.061, 0.196],
                  [0.59, 0.735],
                ]
              : [
                  [0.244, 0.374],
                  [0.831, 0.971],
                ]
            : side === 'Left'
              ? [[0.262, 0.494]]
              : [[0.693, 0.917]],
      }))
      const hit = (k, x, t, tag = '') => {
        if (!S[k] || S[k][0] < x) S[k] = [x, +t.toFixed(3), tag]
      }
      for (let j = 0; j <= Math.ceil(duration * rate); j++) {
        const t = Math.min(j / rate, duration),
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
            for (let i = 0; i < pts.length; i++) {
              w.copy(pts[i]).applyMatrix4(obj.matrixWorld)
              low = Math.min(low, w.y)
              if (pack) {
                if (pts[i].z > 1.365) hit('tip', -w.y, t)
                // 地面通過角色原點。每一頂點也檢查所有方位中最不利的 15 度坡面。
                hit('up', grade * w.z - w.y, t)
                hit('down', -grade * w.z - w.y, t)
                hit('leftSlope', grade * w.x - w.y, t)
                hit('rightSlope', -grade * w.x - w.y, t)
                hit('steepest', grade * Math.hypot(w.x, w.z) - w.y, t)
              }
            }
            hit(obj === rig.shield ? 'shieldFloor' : 'floor', -low, t)
          }
        if (!dual) {
          for (const pt of tools[1].pts) {
            p.copy(pt).applyMatrix4(rig.blade.matrixWorld).applyMatrix4(shield)
            const depth = Math.min(0.2 - Math.hypot(p.x - 0.0421, p.y), p.z - 0.0325, 0.0731 - p.z)
            if (depth > 0) hit('swordShield', depth, t)
          }
        }
        // 保留頁首 53、頁尾 41 像素。逐頂點投影，劍尖與盾緣也要完整入鏡。
        for (let i = 0; i < 2; i++) {
          const c = ex.positionCamera(row, dual, i)
          view.multiplyMatrices(c.projectionMatrix, c.matrixWorldInverse)
          let clipping = -1
          for (const { obj, pts } of tools)
            if (obj.visible) {
              projection.multiplyMatrices(view, obj.matrixWorld)
              for (const pt of pts) {
                ndc.copy(pt).applyMatrix4(projection)
                clipping = Math.max(clipping, Math.abs(ndc.x) - 1, ndc.y - 247 / 300, -259 / 300 - ndc.y)
              }
            }
          if (clipping > 0) hit('clip' + i, clipping, t)
        }
        let minBody = 99
        const soles = [Infinity, Infinity]
        for (const { o, sk, mats, vs } of sections) {
          rel.multiplyMatrices(o.matrixWorld, o.bindMatrixInverse)
          for (let k = 0; k < mats.length; k++)
            mats[k].multiplyMatrices(rel, sk.bones[k].matrixWorld).multiply(sk.boneInverses[k])
          for (let k = 0; k < vs.length; k++) {
            const { tag, pos, skin } = vs[k]
            v.setScalar(0)
            for (let l = 0; l < skin.length; l++)
              v.addScaledVector(a.copy(pos).applyMatrix4(skin[l].m), skin[l].a)
            if (support && /Foot|Toe/.test(tag)) {
              const ix = tag.includes('Left') ? 0 : 1
              soles[ix] = Math.min(soles[ix], v.y)
            }
            if (o === b) minBody = Math.min(minBody, v.y)
            p.copy(v).applyMatrix4(sword)
            const x = Math.abs(p.x),
              y = Math.abs(p.y),
              z = p.z
            // 鞋跟、腳踝至整把劍的保守間隙，按刃、護手、握把各自的包圍盒取最近距離。
            if (pack && /Foot|Toe/.test(tag))
              hit(
                'heel',
                -Math.min(
                  Math.hypot(
                    Math.max(0, x - 0.073),
                    Math.max(0, y - 0.036),
                    Math.max(0, z - 1.404, 0.16 - z),
                  ),
                  Math.hypot(
                    Math.max(0, x - 0.173),
                    Math.max(0, y - 0.048),
                    Math.max(0, z - 0.164, 0.07 - z),
                  ),
                  Math.hypot(
                    Math.max(0, x - 0.042),
                    Math.max(0, y - 0.042),
                    Math.max(0, z - 0.07, -0.298 - z),
                  ),
                ),
                t,
                tag,
              )
            let depth = dual
              ? Math.max(
                  Math.min(0.073 - x, 0.036 - y, z - 0.16, 1.404 - z),
                  Math.min(0.173 - x, 0.048 - y, z - 0.07, 0.164 - z),
                  Math.min((z < -0.218 ? 0.0415 : 0.035) - Math.hypot(x, y), z + 0.2974, 0.069 - z),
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
              depth = Math.min(0.2 - Math.hypot(p.x - 0.0421, p.y), p.z - 0.0325, 0.0731 - p.z)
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
        if (support) {
          for (let i = 0; i < 2; i++) {
            const { foot, axis, start, steps } = ankles[i]
            const fixed = !steps.some(([a, b]) => t / duration > a && t / duration < b)
            if (fixed) {
              axis.setFromMatrixPosition(foot.matrixWorld)
              if (!ankles[i].planted) start.copy(axis)
              hit('drift', Math.hypot(axis.x - start.x, axis.z - start.z), t, foot.name)
              hit('air', soles[i] - 0.008, t, foot.name)
            }
            ankles[i].planted = fixed
          }
        }
        hit('body', -minBody, t)
        if (j === Math.ceil(duration * rate)) hit('end', minBody, t)
      }
    }
  return report
}

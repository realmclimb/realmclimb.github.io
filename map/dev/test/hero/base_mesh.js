;(() => {
  let m = heroRoot.getObjectByName('Mesh_0'),
    b = m.skeleton,
    g = m.geometry,
    o = {
      keys: [],
      names: b.bones.map((x) => x.name.slice(9)),
      p: b.bones.map((x) => b.bones.indexOf(x.parent)),
      inv: b.boneInverses.map((i) => i.toArray()),
      bind: m.bindMatrix.toArray(),
      xyz: [...g.attributes.position.array],
      si: [...g.attributes.skinIndex.array],
      sw: [...g.attributes.skinWeight.array],
      idx: [...g.index.array],
    }
  let sw = CB.sword
  sw.updateWorldMatrix(true, true)
  o.sword = []
  sw.traverse((z) => {
    if (z.isMesh && z.visible) {
      let geo = z.geometry
      o.sword.push({
        xyz: [...geo.attributes.position.array],
        idx: geo.index ? [...geo.index.array] : null,
        mat: sw.matrixWorld.clone().invert().multiply(z.matrixWorld).toArray(),
      })
    }
  })

  return o
})()

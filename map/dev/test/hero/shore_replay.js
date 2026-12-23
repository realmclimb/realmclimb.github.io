// 在隔離的測試頁內以遊戲閉包執行，與 base_replay.js 同樣由 Chromium 手動逐格推進。
;(() => {
  tide = globalThis.heroTestTide || 'low'
  const mesh = heroRoot.getObjectByName('Mesh_0'),
    skin = mesh.geometry.attributes,
    pads = [[], []],
    v = new THREE.Vector3()
  for (let i = 0; i < skin.position.count; i++) {
    let j = i * 4,
      k = j
    for (let m = 1; m < 4; m++) if (skin.skinWeight.array[j + m] > skin.skinWeight.array[k]) k = j + m
    let b = mesh.skeleton.bones[skin.skinIndex.array[k]].name
    if (/Foot|Toe/.test(b)) pads[+b.includes('Right')].push(i)
  }
  const bones = ['Hips', 'Spine', 'LeftFoot', 'RightFoot'].map((n) =>
    heroRoot.getObjectByName('mixamorig' + n),
  )
  const res = []
  for (const [x, y, angle, n] of [
    [596, 733.5, 0, 160],
    [596, 736.5, Math.PI, 180],
  ]) {
    keys.forward = false
    P.swim = false
    teleport(x, y)
    cam.yaw = P.head = angle
    const rows = []
    for (let i = -60; i < n; i++) {
      keys.forward = i >= 0
      step(1 / 60)
      hero.updateMatrixWorld(true)
      if (i < -1) continue
      const gaps = pads.map((set) => {
        let d = 1e3
        for (const k of set) {
          mesh.boneTransform(k, v).applyMatrix4(mesh.matrixWorld)
          d = Math.min(d, v.y - soleGround(v.x, v.z))
        }
        return d
      })
      rows.push([
        i,
        P.Y,
        P.y,
        +!!P.swim,
        +!!P.onG,
        waterAt(P.X, P.Y) - gridH(P.X, P.Y),
        soleGround(P.X - 600, 550 - P.Y),
        ...gaps,
        ...bones.map((b) => b.matrixWorld.elements[13]),
        hero.position.y - P.y,
        heroCur,
        P.X,
        ...['LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg'].map((n) =>
          heroRoot.getObjectByName('mixamorig' + n).quaternion.toArray(),
        ),
      ])
    }
    keys.forward = false
    for (let j = 1; j < rows.length; j++) {
      const a = rows[j - 1],
        b = rows[j]
      if (b[5] <= 1.108 && Math.max(Math.abs(b[7]), Math.abs(b[8])) > 0.06)
        throw Error('鞋底超過 60 mm ' + y + ' #' + b[0])
      if (Math.max(Math.abs(b[9] - a[9]), Math.abs(b[10] - a[10])) > 0.03)
        throw Error('體心超過 30 mm ' + y + ' #' + b[0])
      if (Math.abs(b[13]) > 1e-6) throw Error('顯示群組偏離座標 ' + y + ' #' + b[0])
    }
    res.push(rows)
  }
  return res
})()

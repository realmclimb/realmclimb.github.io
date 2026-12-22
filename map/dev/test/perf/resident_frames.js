// 本機測試，等 __npc.mix 的居民載完再執行。單格逐次讀時，不對數格取平均。
// 原本就有的 Idle 混合器用空函式隔離。含可視性、姿勢保存與回復、接近反應、道具更新，不含繪圖。
;(async () => {
  const T = window.THREE
  const { residentLife } = await import('./dev/animation/resident_life.mjs')
  const all = Object.fromEntries(window.__npc.mix.map((n) => [n.lifeId, n]))
  const ids = ['brock', 'fishv', 'warden', 'selene', 'kyle', 'vegv', 'ropev']
  all.warden ??= {
    g: (
      await new T.GLTFLoader()
        .setMeshoptDecoder(MeshoptDecoder)
        .loadAsync('./g/npc_warden.json')
    ).scene,
  }
  const models = {}
  for (const { life } of Object.values(all)) {
    if (!life?.held) continue
    const o = life.held.children[0].clone()
    o.scale.setScalar(1)
    o.position.set(0, 0, 0)
    o.userData.bb = new T.Box3().setFromObject(o)
    models[life.held.name.slice(9)] = o
  }
  const L = residentLife(T, async (k) => models[k]),
    mx = { update() {} }
  const list = Array.from({ length: 80 }, (_, i) => {
    const lifeId = ids[i % ids.length],
      g = all[lifeId].g.clone()
    for (const child of [...g.children])
      if (child.name.startsWith('resident_')) g.remove(child)
    g.visible = true
    g.position.set((i % 10) - 5, 0, Math.floor(i / 10) - 4)
    const n = { lifeId, g, X: i, Y: 1, mx }
    L.prepare(n)
    if (!n.life) throw Error(lifeId)
    return n
  })
  await new Promise((r) => setTimeout(r, 1))
  const camera = new T.PerspectiveCamera(70, 1, 0.1, 160),
    player = { X: 4, Y: 2 }
  camera.position.set(0, 3, 17)
  camera.updateMatrixWorld()
  const tools = list.filter((n) => n.life.held).length
  if (tools !== 45) throw Error('等攤販與道具都載入再量')
  // 兩組走訪同一份清單與空的待機混合器。空跑不推進居民時鐘，也不更新道具。
  function next(d, active) {
    if (active) L.begin(camera)
    let visible = 0
    for (let i = 0; i < list.length; i++) {
      const n = list[i]
      if (active) L.update(n, 1 / 60, player, d, null)
      else n.mx.update(1 / 60)
      const p = n.life.held
      if (p?.visible) {
        visible++
        if (active) p.updateMatrixWorld(true)
      }
    }
    return visible
  }
  function bench(d, label) {
    const idle = new Float64Array(3600),
      work = new Float64Array(3600)
    for (let i = 0; i < 1800; i++) {
      next(d, false)
      next(d, true)
    }
    let count = 0
    performance.mark(label + '-start')
    for (let j = 0; j < 7200; j++) {
      // 偶數格先空跑，奇數格先做動作。記錄每一格，不扣除空跑或排除長格。
      const active = !!((j ^ (j >> 1)) & 1)
      const start = performance.now()
      count += next(d, active)
      const end = performance.now()
      const samples = active ? work : idle
      samples[j >> 1] = Math.round((end - start) * 1000)
    }
    performance.mark(label + '-end')
    if (count !== (d < 22 && label !== 'off' ? 7200 * tools : 0))
      throw Error('可見道具數不符')
    return { idle: Array.from(idle), work: Array.from(work) }
  }
  const near = bench(6, 'near'),
    mid = bench(9, 'mid'),
    close = bench(1, 'close'),
    far = bench(25, 'far')
  camera.rotation.y = Math.PI
  camera.updateMatrixWorld()
  return { unit: 'µs', tools, near, mid, close, far, off: bench(9, 'off') }
})()

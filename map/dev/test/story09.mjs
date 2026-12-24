import { surface, separation } from './rescue_surface.mjs'
// 正式地圖 09 救人走到高地，博特仍坐著時，在瀏覽器主控台執行。
// (await import('./dev/test/story09.mjs')).measure09()
// 同步離線重採樣，勿在遊玩中當作每幀檢查。距離以公尺計，時間以秒計。
export function measure09({ pillar, actors } = window.__act2) {
  const r9 = pillar.director
  if (!r9 || actors.bort?.pose !== 'sit' || pillar.state !== 'fallen' || pillar.carry || !pillar.g.getObjectByName('LF1'))
    throw Error('請先選救博特、走到高地，確認近景柱模已載入')
  const THREE = r9.b.T
  pillar.g.updateMatrixWorld(true)
  // 把 LF1 三角形光柵化成柱底高度，網格間距 2.5 mm。只查腿旁的局部範圍。

  const inv = r9.stage.matrix.clone().invert(),
    V = () => new THREE.Vector3(),
    N = 600,
    h = new Float32Array(N * N).fill(20)
  const m = pillar.g.getObjectByName('LF1'),
    mat = inv.clone().multiply(m.matrixWorld),
    g = m.geometry
  const pt = (i) =>
    V()
      .fromBufferAttribute(g.attributes.position, g.index ? g.index.getX(i) : i)
      .applyMatrix4(mat)
  for (let i = 0; i < (g.index || g.attributes.position).count; i += 3) {
    const a = pt(i),
      b = pt(i + 1),
      c = pt(i + 2)
    const x0 = Math.max(0, Math.floor((Math.min(a.x, b.x, c.x) + 0.75) * 400)),
      x1 = Math.min(N - 1, (Math.max(a.x, b.x, c.x) + 0.75) * 400)
    const z0 = Math.max(0, Math.floor((Math.min(a.z, b.z, c.z) + 0.35) * 400)),
      z1 = Math.min(N - 1, (Math.max(a.z, b.z, c.z) + 0.35) * 400)
    b.sub(a)
    c.sub(a)
    const det = b.x * c.z - b.z * c.x
    if (!det) continue
    for (let x = x0; x <= x1; x++)
      for (let z = z0; z <= z1; z++) {
        const u = x / 400 - 0.75 - a.x,
          v = z / 400 - 0.35 - a.z,
          j = (u * c.z - v * c.x) / det,
          k = (v * b.x - u * b.z) / det
        if (j >= 0 && k >= 0 && j + k <= 1) h[x * N + z] = Math.min(h[x * N + z], a.y + j * b.y + k * c.y)
      }
  }
  const skin9 = (o, fn) => {
    o.updateMatrixWorld(true)
    o.traverseVisible((m) => {
      if (!m.isSkinnedMesh) return
      const bind = m.bindMatrixInverse.clone().invert()
      let p = V(),
        a = inv.clone().multiply(m.matrixWorld)
      for (let i = 0; i < m.geometry.attributes.position.count; i++) {
        m.boneTransform(i, p)
        if (m.geometry.attributes.skinWeight.normalized) p.applyMatrix4(bind).divideScalar(255).applyMatrix4(m.bindMatrixInverse)
        p.applyMatrix4(a)
        fn(p, i, m)
      }
    })
  }
  const gap9 = () => {
    const low = {},
      floor = {}
    skin9(r9.b.root, (p, i, m) => {
      const x = Math.round((p.x + 0.75) * 400),
        z = Math.round((p.z + 0.35) * 400),
        dist = (x < 0 || x >= N || z < 0 || z >= N ? 20 : h[x * N + z]) - p.y
      const k = m.skeleton.bones[m.geometry.attributes.skinIndex.getX(i)].name.replace('mixamorig', '')
      if (dist < 0.14 && !(low[k]?.[0] < dist)) low[k] = [dist, p.x, p.y, p.z].map((x) => +x.toFixed(4))
      const d = p.y - r9.G(p.x, p.z)
      if (d < 0.05) floor[k] = Math.min(floor[k] ?? 1, +d.toFixed(3))
    })
    return [low, floor]
  }
  function motion() {
    const { b, h, stage, pose, grips, end, G } = r9
    const out = {},
      prev = {}
    const hero = surface(h, stage, G),
      bort = surface(b, stage, G)
    out.head = out.water = Infinity
    function max(k, d, t) {
      if (!out[k] || d > out[k][0]) out[k] = [+d.toFixed(5), +t.toFixed(3)]
    }
    for (let i = 0; i <= end * 30; i++) {
      const t = i / 30
      pose(t)
      h.apply(stage)
      b.apply(stage)
      const H = hero(),
        B = bort()
      out.head = Math.min(out.head, separation(H, B))
      if (t >= 0.87 && t <= 1.16) {
        max('knee', Math.abs(H.rk), t)
        max('toe', Math.abs(H.toe), t)
        max('front', Math.abs(H.lf), t)
      }
      if (t >= 4.1 && t < 4.28)
        max('stand', Math.max(Math.abs(B.lf), Math.abs(Math.min(B.rf, B.toe)), Math.abs(H.lf), Math.abs(Math.min(H.rf, H.toe))), t)
      if (t >= 1.08) for (let g of grips) max(t >= 4.28 ? 'support' : 'grip', g.target.distanceTo(g.point), t)
      if (t <= 3.1) {
        b.apply(stage)
        const [g, f] = gap9()
        if (!i) out.pin = [g.LeftLeg, g.RightLeg]
        max('pillar', Math.max(0, ...Object.values(g).map((a) => -a[0])), t)
        max('ground', Math.max(0, ...Object.values(f).map((a) => -a)), t)
      }
      const cam = r9.camera(t),
        eye = new THREE.Vector3(cam.eye[0] - 600, cam.eye[2], 550 - cam.eye[1]).applyMatrix4(stage.matrix.clone().invert())
      // 直接對最大浪高量，不因選項停留時間或潮汐而低估。
      out.water = Math.min(out.water, eye.y - 2.027)
      if (t >= r9.cut && t - 1 / 30 < r9.cut) for (const k in prev) delete prev[k]
      max('camGround', G(eye.x, eye.z) - eye.y, t)
      for (const p of [b, h]) {
        for (const s of ['Left', 'Right']) {
          const pt = p.pos(s + 'Foot').clone(),
            k = (b === p ? 'b' : 'h') + s
          if (p === h && t <= 4.28) {
            max('knee' + s, G(p.pos(s + 'Leg').x, p.pos(s + 'Leg').z) - p.pos(s + 'Leg').y, t)
          }
          if (t < 4.28 && p !== h) continue
          const f = p.F?.[s],
            plant = t < 4.28 ? t >= 0.91 && t < 1.09 : t > 4.33 && !f.lift && !f.pitch
          if (plant && prev[k]) max(t < 4.28 ? 'plant' : 'step' + k, pt.distanceTo(prev[k]), t)
          prev[k] = plant ? pt : null
        }
      }
    }
    return out
  }
  function drag() {
    const r = r9,
      o = {},
      prev = {}
    for (let i = 0; i < r.end * 30; i++) {
      let t = i / 30
      r.pose(t)
      for (const [s, k] of [
        ['Left', -1],
        ['Right', 1],
      ]) {
        const p = r.h,
          a = p.pos(s + 'Arm').clone(),
          j = p.pos(s + 'ForeArm').clone(),
          w = p.pos(s + 'Hand').clone()
        const elbow = (j.clone().sub(a).angleTo(w.sub(j)) * 180) / Math.PI
        o.elbow = Math.max(o.elbow || 0, elbow)
        const f = p.pos(s + 'Foot').clone()
        const stance =
          t >= 1.1 &&
          t < 2.9 &&
          !(k > 0 && t < 1.58) &&
          !Array.from({ length: 3 }, (_, l) => 1.16 + l * 0.54 + (k < 0 ? 0.26 : 0)).some((a) => t > a && t < a + 0.43)
        if (stance && prev[s]) o['back' + s] = Math.max(o['back' + s] || 0, prev[s].distanceTo(f))
        prev[s] = stance ? f : null
      }
    }
    return o
  }

  try {
    const result = { ...motion(), ...drag() }
    if (
      !(result.head >= 0.05 && result.water >= 0.3 && r9.end + 1.35 <= 12) ||
      ['knee', 'toe', 'front', 'stand'].some((k) => !(result[k][0] < 0.01)) ||
      result.pin.some((g) => !g || g[0] > 0.01) ||
      result.pillar[0] > 0.001 ||
      result.camGround[0] >= 0 ||
      result.elbow > 155.01 ||
      Math.max(
        result.grip[0],
        result.support[0],
        result.backLeft,
        result.backRight,
        ...Object.entries(result)
          .filter(([k]) => k.startsWith('step'))
          .map(([, v]) => v[0]),
      ) > 0.01
    )
      throw Error(JSON.stringify(result))
    return result
  } finally {
    r9.restore()
  }
}

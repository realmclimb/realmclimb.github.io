// 給 capture.py 用：在真的遊戲裡錄下主角每格的骨架，分成「武器程式改手臂之前」（遊戲原本的動作）與「之後」（玩家看到的）。
// 骨頭與武器都換算到角色座標（公尺，Y 朝上，角色面向 +Z）。不繪圖。
export function meshes(d) {
  const T = window.THREE, out = []
  d.hero.updateMatrixWorld(true)
  const inv = d.hero.matrixWorld.clone().invert(), m = new T.Matrix4(), c = document.createElement('canvas')
  const tex = new Map()
  const pixels = (map) => {
    if (!map?.image?.width) return null
    if (!tex.has(map)) {
      c.width = c.height = 256
      const x = c.getContext('2d', { willReadFrequently: true })
      x.drawImage(map.image, 0, 0, 256, 256)
      tex.set(map, x.getImageData(0, 0, 256, 256).data)
    }
    return tex.get(map)
  }
  d.heroRoot.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry?.attributes.position) return
    const g = o.geometry, n = g.attributes.position.count, mat = Array.isArray(o.material) ? o.material[0] : o.material
    if (mat.transparent && mat.blending === T.AdditiveBlending) return
    const v = new T.Vector3(), pos = [], col = [], px = pixels(mat.map), uv = g.attributes.uv, vc = g.attributes.color
    for (let i = 0; i < n; i++) {
      v.fromBufferAttribute(g.attributes.position, i)
      pos.push(...v.toArray().map((x) => +x.toFixed(6)))
      let r = [mat.color?.r ?? 1, mat.color?.g ?? 1, mat.color?.b ?? 1]
      if (px && uv) {
        const w = (a) => a - Math.floor(a), y = mat.map.flipY ? 1 - w(uv.getY(i)) : w(uv.getY(i))
        const k = 4 * (Math.min(255, (y * 256) | 0) * 256 + Math.min(255, (w(uv.getX(i)) * 256) | 0))
        r = r.map((x, j) => x * (px[k + j] / 255) ** 2.2)
      }
      if (vc) r = r.map((x, j) => x * [vc.getX(i), vc.getY(i), vc.getZ(i)][j])
      col.push(...r.map((x) => +x.toFixed(3)))
    }
    const e = { name: o.name || o.parent?.name || '', pos, col, idx: g.index ? Array.from(g.index.array) : [...Array(n).keys()] }
    if (o.isSkinnedMesh) {
      const S = g.attributes.skinIndex, W = g.attributes.skinWeight
      e.si = []; e.sw = []
      for (let i = 0; i < n; i++) for (const k of ['getX', 'getY', 'getZ', 'getW']) { e.si.push(S[k](i)); e.sw.push(+W[k](i).toFixed(4)) }
      e.bones = o.skeleton.bones.map((b) => b.name)
      e.inv = o.skeleton.boneInverses.map((b) => b.toArray())
      e.bind = o.bindMatrix.toArray()
    } else {
      let p = o.parent
      while (p && !p.isBone && !p.name.startsWith('trial-')) p = p.parent
      if (!p) return
      e.parent = p.name
      e.local = m.copy(p.matrixWorld).invert().multiply(o.matrixWorld).toArray()
    }
    out.push(e)
  })
  void inv
  return out
}
export function tape(d, h) {
  const T = window.THREE, W = h.weaponTrial, C = d.CB, real = W.tick, inv = new T.Matrix4(), m = new T.Matrix4()
  const bones = []
  d.heroRoot.traverse((o) => o.isBone && bones.push(o))
  let base = null
  const grab = () => {
    d.hero.updateMatrixWorld(true)
    inv.copy(d.hero.matrixWorld).invert()
    return bones.map((b) => m.multiplyMatrices(inv, b.matrixWorld).toArray().map((x) => +x.toFixed(6)))
  }
  const gear = () => {
    const l = {}
    d.heroRoot.traverse((o) => { if (o.name.startsWith('trial-')) l[o.name] = m.multiplyMatrices(inv, o.matrixWorld).toArray().map((x) => +x.toFixed(6)) })
    return l
  }
  W.tick = (...a) => { base = grab(); base.sword = m.multiplyMatrices(inv, C.sword.matrixWorld).toArray(); real(...a) }
  const frames = (n, name) => {
    const out = []
    for (let i = 0; i < n; i++) {
      d.frame(1, 1 / 60)
      const now = grab(), act = d.heroActs[d.heroCur]
      out.push({ s: name, cur: d.heroCur, clip: act?.getClip().name, t: act?.time, dur: act?.getClip().duration, p: C.blade.p, code: C.atk?.code ?? -1, base, sword: base.sword, now, gear: gear() })
    }
    return out
  }
  const run = (n) => { for (let i = 0; i < n; i++) d.frame(1, 1 / 60) }
  const until = (f, n) => { while (!f() && n--) run(1); return !!f() }
  const res = { bones: bones.map((b) => b.name), parents: bones.map((b) => b.parent.name), frames: [] }
  const go = (w, s) => { d.keys.KeyW = w; d.keys.ShiftLeft = s }
  d.teleport(250, 385); go(false, false)
  until(() => !C.blade.p && !C.atk, 1200); run(60)
  res.frames.push(...frames(112, 'back')); go(true, false); run(50)
  res.frames.push(...frames(62, 'backwalk')); go(true, true); run(60)
  res.frames.push(...frames(40, 'backrun')); go(false, false); run(60)
  d.cbPress('atk')
  res.frames.push(...frames(70, 'draw')); until(() => !C.atk && C.blade.p === 1, 200); run(40)
  res.frames.push(...frames(100, 'idle')); go(true, false); run(50)
  res.frames.push(...frames(62, 'walk')); go(true, true); run(60)
  res.frames.push(...frames(40, 'run')); go(false, false); run(40)
  for (let i = 0; i < 3; i++) { d.cbPress('atk'); until(() => C.atk?.code === i, 60); const f = []; for (let k = 0; k < 60 && C.atk?.code === i && !(k > 8 && C.atk.done && i < 2 && k > 22); k++) f.push(...frames(1, 'atk' + i)); res.frames.push(...f) }
  res.frames.push(...frames(40, 'after'))
  W.tick = real
  return res
}
// 遊戲裡每一個主角片段，單獨播放、逐格錄下骨架（手臂是遊戲原本的樣子）。之後擺姿勢以它為底。
export function clips(d, h) {
  const T = window.THREE, inv = new T.Matrix4(), m = new T.Matrix4(), bones = [], out = {}
  h.weaponTrial.restore(d.CB); d.CB.blade.rig?.restore()
  d.heroRoot.traverse((o) => o.isBone && bones.push(o))
  const mix = d.heroActs.Idle.getMixer(), seen = new Map()
  for (const [name, a] of Object.entries(d.heroActs)) {
    const c = a.getClip()
    if (/Swim/.test(name)) continue
    if (seen.has(c)) { out[name] = { same: seen.get(c) }; continue }
    seen.set(c, name)
    const n = Math.max(8, Math.min(60, Math.round(c.duration * 30))), frames = []
    mix.stopAllAction()
    a.reset(); a.setEffectiveWeight(1); a.setEffectiveTimeScale(1); a.play(); a.paused = false
    for (let i = 0; i <= n; i++) {
      a.time = Math.min(c.duration - 1e-4, (i / n) * c.duration)
      mix.update(0); d.hero.updateMatrixWorld(true); inv.copy(d.hero.matrixWorld).invert()
      frames.push(bones.map((b) => m.multiplyMatrices(inv, b.matrixWorld).toArray().map((x) => +x.toFixed(6))))
    }
    out[name] = { dur: c.duration, clip: c.name, frames }
  }
  mix.stopAllAction()
  return { bones: bones.map((b) => b.name), parents: bones.map((b) => b.parent.name), clips: out }
}
// 實際出招錄影：重擊、每一招劍技、格擋、翻滾、受擊、跳躍。遊戲會在原片段上再做瞄準與傾身，所以要在真的戰鬥流程裡錄。
// 每格記下武器程式收到的片段名與時間（上下半身分開播時是上半身那一支）。
export function moves(d, h) {
  const T = window.THREE, W = h.weaponTrial, C = d.CB, real = W.tick, inv = new T.Matrix4(), m = new T.Matrix4(), bones = [], frames = []
  d.heroRoot.traverse((o) => o.isBone && bones.push(o))
  let on = false, tag = ''
  W.tick = (...a) => {
    if (on) {
      d.hero.updateMatrixWorld(true); inv.copy(d.hero.matrixWorld).invert()
      frames.push({ tag, n: a[4], t: a[5]?.time ?? 0, dur: a[5]?.getClip().duration ?? 1, p: a[3], charging: a[6], base: bones.map((b) => m.multiplyMatrices(inv, b.matrixWorld).toArray().map((x) => +x.toFixed(6))) })
    }
    real(...a)
  }
  const run = (n) => { for (let i = 0; i < n; i++) d.frame(1, 1 / 60) }
  const until = (f, n = 200) => { while (!f() && n--) run(1); return !!f() }
  const fill = () => { const s = window.__grow.get().derived; C.hp = s.maxHp; C.mp = s.maxMp; C.st = s.maxSt }
  const rec = (name, n) => { tag = name; on = true; run(n); on = false }
  const free = () => { until(() => !C.atk && !C.cast && !C.dodge && !C.hurt && !C.gcd, 300); run(6); fill() }
  const go = (o) => { for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft']) d.keys[k] = !!o[k] }
  d.teleport(250, 385); go({}); fill(); run(30)
  d.cbPress('atk'); until(() => C.blade.p === 1); free()
  d.cbPress('heavy'); rec('heavy', 40); d.cbPress('heavyUp'); rec('heavy', 90); free()
  d.cbPress('heavy'); until(() => C.charge?.k >= 0.95, 160); d.cbPress('heavyUp'); rec('charged', 90); free()
  for (const id of ['cleave', 'pierce', 'dash', 'flurry', 'fire']) { fill(); d.trySkill(id); rec(id, 100); free() }
  d.cbPress('block'); rec('block', 60); go({ KeyW: 1 }); rec('blockwalk', 60); go({}); d.cbPress('unblock'); free()
  for (const [k, n] of [['KeyW', 'rollF'], ['KeyS', 'rollB'], ['KeyA', 'rollL'], ['KeyD', 'rollR']]) { go({ [k]: 1 }); run(2); d.cbPress('dodge'); go({}); rec(n, 60); free() }
  go({ KeyS: 1 }); run(30); rec('backwards', 130); go({ KeyA: 1 }); run(30); rec('left', 60); go({ KeyD: 1 }); run(30); rec('right', 60); go({}); run(20)
  for (const w of [0, 1]) { go({ KeyW: 1 }); run(30); d.cbPress('atk'); rec('walkatk' + w, 60); go({}); free() }
  W.tick = real
  return { bones: bones.map((b) => b.name), parents: bones.map((b) => b.parent.name), frames, saw: [...new Set(frames.map((f) => f.tag + '>' + f.n + (f.p < 1 ? '(p' + f.p.toFixed(1) + ')' : '')))] }
}

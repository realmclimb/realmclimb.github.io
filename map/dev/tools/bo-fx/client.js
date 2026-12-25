;async ({ key, t, side, hour, version }) => {
  const D = __dbg,
    T = THREE
  const [R, F, C, B, data] = await Promise.all([
    import('./dev/game/skill_rules.mjs'),
    import('./dev/render/fx_bow.mjs?shot=' + version),
    import('./dev/game/skill_cast020.mjs'),
    import('./dev/animation/weapon_bow.mjs'),
    fetch('c/bo_' + key + '.json').then((r) => r.json()),
  ])
  const id = 'bow' + key[0].toUpperCase() + key.slice(1),
    m = data.motion
  __gameTime.fix(hour)
  D.P.head = 0
  D.CB.engagedT = 1000
  window.snapOn = false
  D.frame(window.lastHour === hour ? 2 : 42, 1 / 30)
  window.lastHour = hour
  const root = D.heroRoot,
    hero = D.hero,
    bow = root.getObjectByName('trial-bow')
  let hand
  root.traverse((o) => {
    if (o.name.endsWith('RightHand') && o.isBone) hand = o
  })
  const mix = new T.AnimationMixer(root),
    act = mix.clipAction(C.clipsOf(T, data, root, hero, 'm')[0])
  act.setLoop(T.LoopOnce)
  act.clampWhenFinished = true
  act.play()
  const group = new T.Group()
  D.scene.add(group)
  const fx = F.createBowFX(T, group, { tier: 4 })
  const orig = hero.position.clone()
  const arrows = m.shots.map(() => B.arrow(T))
  group.add(...arrows)
  const me = { X: 0, Y: 0, head: 0 },
    mob = {
      X: 0,
      Y: key === 'hop' ? -0.81 : key === 'eagle' ? 5.03 : key === 'bind' ? 3.72 : 4.19,
      cb: { hp: 10, body: 0.4 },
    }
  const c = R.startCast(id, { me, d: {}, target: mob, cast: 1 })
  fx.start(id, 1, [0, 0, 0])
  const vec = (o, a) => group.worldToLocal(o.localToWorld(new T.Vector3(...a)))
  function pose(time) {
    act.time = Math.min(time, m.dur - 0.00001)
    mix.update(0)
    hero.position.copy(orig)
    hero.position.z -= me.Y
    hero.position.y = D.walkTop(558, 250 + me.Y, 999)
    hero.rotation.y = Math.PI
    hero.updateMatrixWorld(true)
    const string = vec(hand, B.HOOK.hand),
      v = vec(bow, [0.038, 0.076, 0]).sub(string).normalize()
    arrows.forEach((arrow, i) => {
      arrow.visible = time >= m.nock[i][0] && time < m.nock[i][1]
      arrow.position.copy(string)
      arrow.quaternion.setFromUnitVectors(new T.Vector3(0, 0, 1), v)
    })
    const str = bow.getObjectByName('bowString')
    if (str)
      B.stringer(T, str)(
        arrows.some((a) => a.visible) ? bow.worldToLocal(group.localToWorld(string.clone())) : null,
        1,
      )
    return {
      tip: string.clone().addScaledVector(v, 0.58).toArray(),
      string: string.toArray(),
      ends: [1, -1].map((s) => vec(bow, [0, 0.531 * s, -0.1945]).toArray()),
      base: [0, 0, me.Y],
    }
  }
  const W = {
    me,
    shots: [],
    zones: [],
    enemies: () => [mob],
    move: (ds, h) => (me.Y += ds * Math.cos(h)),
    hit: () =>
      fx.hit(1, [
        0,
        key === 'bind' || key === 'rain' ? 0.15 : 1,
        mob.Y - (key === 'eagle' ? 1.42 : key === 'bind' ? 0.73 : 0.7),
      ]),
    cue(n, c, q) {
      if (n === 'shot') {
        q.first = Math.max(0, c.t - c.time.at - q.hit.i * c.time.gap)
        fx.shot(1, q, pose(m.shots[q.hit.i]))
      }
      if (n === 'mark') fx.mark(1, q, pose(m.shots[0]))
    },
  }
  const u = Math.min(1, t / 0.3),
    shift = key === 'hop' ? -5 * u * u * (3 - 2 * u) : 0
  const xyz = (x, y, h) => [558 + x, 250 + y + shift, orig.y + h]
  D.shot = side
    ? { p: xyz(3.76, 1.35, 1.1), t: xyz(0, 1.35, 1.02), fov: 48 }
    : { p: xyz(0.69, -3.41, 2.68), t: xyz(0, 1.2, 0.88), fov: 52 }
  group.position.copy(orig)
  group.rotation.y = Math.PI
  group.updateMatrixWorld(true)
  window.poseShot = () => {
    for (let now = 0; now < t - 1e-6;) {
      const dt = Math.min(1 / 120, t - now)
      now += dt
      if (now > 1.200001 && c.S.hold) R.release(c)
      R.stepCast(c, dt, W)
      for (const q of W.shots) {
        R.stepShot(q, q.first ?? dt, W)
        q.first = null
      }
      for (const z of W.zones) R.stepZone(z, dt, W)
      fx.update(dt, pose(now))
    }
  }
  // 同機位固定場景只算一次。場景顏色和深度來自正式客戶端的後處理輸入。
  // 每格仍由正式場景畫角色、武器、光效，之後完整執行泛光和後製。
  const rd = D.renderer,
    render = rd.render.bind(rd)
  window.views ??= new Map()
  rd.render = (s, cam) => {
    if (key === 'hop') {
      rd.shadowMap.autoUpdate = true
      return render(s, cam)
    }
    if (s !== D.scene || cam !== D.camera || !rd.getRenderTarget()?.depthTexture) return render(s, cam)
    const cacheKey = 'shadow' + String(hour) + ':' + side
    let quad = views.get(cacheKey)
    if (!quad) {
      const target = rd.getRenderTarget()
      group.visible = false
      const mats = new Map()
      hero.traverse((o) => {
        if (o.material)
          for (const m of [o.material].flat())
            if (!mats.has(m)) {
              mats.set(m, [m.colorWrite, m.depthWrite])
              m.colorWrite = m.depthWrite = false
            }
      })
      rd.shadowMap.needsUpdate = true
      render(s, cam)
      const bg = new T.WebGLMultisampleRenderTarget(target.width, target.height, {
        depthTexture: new T.DepthTexture(target.width, target.height, T.UnsignedIntType),
        encoding: rd.outputEncoding,
      })
      bg.samples = target.samples
      // 現成畫面連深度留作快取；保留後處理自己的渲染目標。
      const gl = rd.getContext(),
        pr = rd.properties.get(target)
      rd.setRenderTarget(bg)
      rd.setRenderTarget(null)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, pr.__webglFramebuffer)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, rd.properties.get(bg).__webglFramebuffer)
      gl.blitFramebuffer(
        0,
        0,
        bg.width,
        bg.height,
        0,
        0,
        bg.width,
        bg.height,
        gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT,
        gl.NEAREST,
      )
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      rd.setRenderTarget(target)
      quad = new T.Mesh(
        new T.PlaneGeometry(2, 2),
        new T.ShaderMaterial({
          uniforms: { base: { value: bg.texture }, depth: { value: bg.depthTexture } },
          vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
          fragmentShader:
            'uniform sampler2D base,depth;varying vec2 v;void main(){gl_FragDepth=texture2D(depth,v).x;gl_FragColor=texture2D(base,v);}',
        }),
      )
      quad.frustumCulled = false
      quad.renderOrder = -100000
      views.set(cacheKey, quad)
      group.visible = true
      for (const [m, opts] of mats) [m.colorWrite, m.depthWrite] = opts
    }
    const hidden = []
    const mask = (o) => {
      if (!o.visible || o === hero || o === group || o.isLight) return
      if (o.isMesh || o.isLine || o.isPoints || o.isSprite) {
        hidden.push(o)
        o.visible = false
        return
      }
      for (const child of o.children) mask(child)
    }
    mask(s)
    s.add(quad)
    try {
      return render(s, cam)
    } finally {
      s.remove(quad)
      for (const o of hidden) o.visible = true
    }
  }
  try {
    window.snapOn = true
    D.frame(1, 1 / 60)
  } finally {
    window.snapOn = false
    rd.render = render
    rd.shadowMap.autoUpdate = false
  }
  const jpeg = D.renderer.domElement.toDataURL('image/jpeg', 0.95)
  window.poseShot = null
  fx.dispose()
  group.removeFromParent?.()
  D.scene.remove(group)
  mix.stopAllAction()
  mix.uncacheRoot(root)
  hero.position.copy(orig)
  arrows.forEach((a) =>
    a.traverse((o) => {
      o.geometry?.dispose()
      o.material?.dispose()
    }),
  )
  return jpeg
}

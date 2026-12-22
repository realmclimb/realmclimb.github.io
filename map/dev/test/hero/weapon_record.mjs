// 本機測試專用。只在獨立瀏覽器、無連線與新建資料的情況下執行。
// 由正常背包切換試用造型。每格跑遊戲 frame，略過繪圖，保留動作、物理、碰撞與傷害。
export function record(d, h, take = [], onFrame) {
  const { CB: C, cbPress: press } = d
  const T = window.THREE,
    step = (n) => d.frame(n, 1 / 60)
  const draw = d.renderer.render.bind(d.renderer)
  const capture11 = (yaw = 0.35, dist = 2.9) => {
    const r = d.renderer,
      cam = d.camera,
      original = cam.clone()
    const target = d.hero.position.clone()
    target.y += 0.92
    const forward = new T.Vector3(Math.sin(yaw), 0.065, Math.cos(yaw)).applyQuaternion(d.hero.quaternion)
    cam.position.copy(target).addScaledVector(forward, dist)
    cam.lookAt(target)
    cam.updateMatrixWorld(true)
    d.scene.updateMatrixWorld(true)
    draw(d.scene, cam)
    const c = document.createElement('canvas')
    c.width = 400
    c.height = 412
    const img = r.domElement,
      s = img.height
    c.getContext('2d').drawImage(
      img,
      (img.width - (s * 400) / 412) / 2,
      0,
      (s * 400) / 412,
      s,
      0,
      0,
      400,
      412,
    )
    cam.copy(original)
    return c.toDataURL().split(',')[1]
  }

  const old = d.renderer.render
  d.renderer.render = () => {}
  try {
    const trace = [],
      pictures = {},
      out = [],
      kit = h.weaponTrial?.choice
    const bones = [
      'Hips',
      'LeftArm',
      'LeftForeArm',
      'LeftHand',
      'RightArm',
      'RightForeArm',
      'RightHand',
      'LeftFoot',
      'RightFoot',
    ].map((k) => d.heroRoot.getObjectByName('mixamorig' + k))
    const gear = d.heroRoot
      .getObjectByName('mixamorigSpine2')
      .children.filter((o) => o.name.startsWith('trial-'))
    const list = bones.concat(gear),
      v = new T.Vector3(),
      q = new T.Quaternion(),
      inv = new T.Matrix4(),
      m = new T.Matrix4(),
      s = new T.Vector3()
    // 其餘骨頭也錄下，能回查軀幹、掌指、腿和頭的逐格軌跡。
    const seen = new Set(list)
    d.heroRoot.traverse((o) => {
      if (o.isBone && !seen.has(o)) list.push(o)
    })
    const shoot = (name, angle) => {
      if (take === 1 || take?.includes?.(name)) pictures[name] = capture11(angle, 3.35)
    }
    function tick(n = 1) {
      for (let i = 0; i < n; i++) {
        step(1)
        if (kit && (!C.weaponFX || C.sword.visible)) throw Error('失去掛點')
        d.hero.updateMatrixWorld(true)
        inv.copy(d.hero.matrixWorld).invert()
        const joints = list.map((o) => {
          m.multiplyMatrices(inv, o.matrixWorld).decompose(v, q, s)
          const r = [v.x, v.y, v.z, q.x, q.y, q.z, q.w]
          if (!r.every(Number.isFinite)) throw Error(o.name)
          return r.map((a) => Math.round(a * 1e5) / 1e5)
        })
        onFrame?.()
        trace.push([
          d.heroCur,
          Math.round(1000 * C.blade.p),
          C.atk?.code ?? -1,
          C.cast?.id || '',
          C.hp,
          +C.st.toFixed(3),
          joints,
        ])
      }
    }
    function until(cond, limit = 120) {
      while (!cond() && --limit) tick()
      return !!cond()
    }
    // 只在一輪開始時回滿，測試中用遊戲原本消耗與回復。
    d.teleport(250, 385)
    const stats = __grow.get().derived
    C.hp = stats.maxHp
    C.mp = stats.maxMp
    C.st = stats.maxSt
    d.keys.KeyW = d.keys.ShiftLeft = false
    until(() => !C.blade.p && !C.atk && !C.cast && !C.dodge && !C.hurt && C.st > 80, 1160)
    tick(5)
    d.keys.KeyW = true
    tick(24)
    shoot('back', -2.64)
    d.keys.KeyW = false
    press('atk')
    until(() => C.blade.p >= 0.56, 25)
    shoot('draw', -0.94)
    const actions = []
    for (let i = 0; i < 3; i++) {
      if (i > 0) press('atk')
      until(() => C.atk?.code === i, 55)
      if (!C.atk) {
        out.push('missing' + i)
        break
      }
      until(() => C.atk?.done || !C.atk, 32)
      actions.push([C.atk?.code, C.atk?.t, C.atk?.dmg, C.atk?.hit])
      if (i === 0) shoot('strike', -1.24)
      if (i === 2) shoot('finish', 0.77)
    }
    out.push(actions)
    until(() => !C.atk, 54)
    d.keys.KeyW = true
    press('dodge')
    d.keys.KeyW = false
    tick(17)
    shoot('roll', 1.84)
    until(() => !C.dodge)
    tick(8)
    d.keys.KeyW = true
    tick(23)
    shoot('walk', -1.05)
    d.keys.ShiftLeft = true
    tick(30)
    d.keys.ShiftLeft = d.keys.KeyW = false
    press('block')
    tick(13)
    out.push(C.guard)
    shoot('block', 0.65)
    press('unblock')
    tick(10)
    press('heavy')
    until(() => C.charge?.k >= 0.75, 92)
    out.push(C.charge?.k)
    press('heavyUp')
    tick(22)
    until(() => !C.atk)
    const skills = []
    __enchant.toggle('enFire')
    tick(8)
    out.push(__enchant.on)
    for (const id of ['cleave', 'pierce', 'dash', 'flurry', 'fire']) {
      d.trySkill(id)
      tick()
      if (C.cast) skills.push(C.cast.id)
      until(() => !C.cast && !C.gcd, 72)
      tick(8)
    }
    out.push(skills)
    if (__enchant.on) __enchant.toggle('enFire')
    tick(4)
    let healed = false
    const drinking = __heal(0.1, 2, true, 0.55, () => {
      healed = true
    })
    tick(42)
    out.push([drinking, healed])
    d.cbSpawnWolves(1)
    const wolf = d.MOBS.find((m) => m.sp === 'wolf')
    wolf.cb.force = ['wolf_leap', 'wolf_bite']
    tick(5)
    d.lockToggle()
    out.push(!!C.lock)
    const before = C.hp
    until(() => C.hurt || C.hp < before, 250)
    out.push([before, C.hp])
    tick(6)
    shoot('hit', 1.9)
    until(() => !C.hurt && !C.stun, 60)
    tick(3)
    press('atk')
    until(() => C.atk?.done || !C.atk, 48)
    out.push([C.atk?.code, wolf.cb.hp, wolf.cb.max])
    shoot('fight', -2.68)
    // 把叫出的測試狼移出場地，等遊戲自然收劍。
    if (C.lock) d.lockToggle()
    wolf.cb.agg = false
    wolf.hx = wolf.X = 900
    wolf.hy = wolf.Y = 880
    d.teleport(452, 420)
    until(() => C.blade.p === 0, 1000)
    out.push(C.blade.p)
    tick(4)
    return { trace, pictures, out, labels: list.map((o) => o.name) }
  } finally {
    d.renderer.render = old
  }
}

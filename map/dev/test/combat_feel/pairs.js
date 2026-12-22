() => {
  const { P, keys, cam } = d,
    dt = 1 / 60
  window.reset = () => {
    Object.assign(C, {
      st: z.D.maxSt,
      hp: z.D.maxHp,
      dead: false,
      hs: 0,
      combo: 0,
      atk: null,
      cast: null,
      hurt: null,
      queued: null,
      guard: false,
      guardHeld: false,
      stun: 0,
      dodge: null,
      lock: null,
      target: null,
      iframe: 0,
      dodgeI: 0,
      cwin: 0,
      counter: 0,
      kx: 0,
      ky: 0,
      dashWin: 0,
      shake: 0,
    })
    C.kick.set(0, 0, 0)
    d.teleport(250, 385)
    P.head = cam.yaw = 0
    keys.KeyW = false
  }
  window.startD = (kind, angle = 0) => {
    cam.yaw = angle
    keys.KeyW = kind === 'roll'
    press('dodge')
    keys.KeyW = false
    if (C.dodge?.kind !== kind)
      throw Error([kind, C.dodge?.kind, P.onG, P.swim])
  }
  window.prepare = (sp, dist, offset = 0) => {
    reset()
    const m = d.MOBS.find((q) => q.sp === sp)
    z.mobInit(m)
    const c = m.cb
    Object.assign(m, {
      X: P.X + offset,
      Y: P.Y + dist,
      hx: P.X + offset,
      hy: P.Y + dist,
      head: Math.PI,
      v1: 0,
      hide: false,
    })
    m.y = d.gridH(m.X, m.Y)
    m.g.visible = true
    m.g.rotation.y = Math.PI - m.head
    m.g.position.set(m.X - 600, m.y, 550 - m.Y)
    Object.assign(c, {
      t: 0,
      mv: Object.keys(c.moves)[0],
      wind: Object.values(c.moves)[0].wind,
      st: 'recover',
      agg: true,
      vx: 0,
      vy: 0,
      lp: 0,
      lift: 0,
      introT: 0,
      immune: 0,
      cd: 0,
      pz: null,
      rcP: 0,
      rcV: 0,
      capBlk: false,
      rec: 5,
      hp: c.max,
      hitDone: false,
      miss: false,
      dodged: false,
      dsum: 0,
      lstop: 0,
      flash: 0,
      sink: 0,
    })
    return m
  }
  window.pair = (sp, kind, n = 100) => {
    const result = [],
      orig = Math.random
    let seed = 19500
    const rnd = () =>
      (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296
    try {
      Math.random = rnd
      for (let i = 0; i < n; i++) {
        seed = 19500 + i
        for (let j = 0; j < 5; j++) rnd()
        // 從蓄力末段進場，按鍵可早、可晚，包含未及按鍵即受傷。
        const wolf = sp === 'wolf',
          dist = wolf ? 2.6 + rnd() * 3.5 : 3.6 + rnd() * 6.7,
          offset = (rnd() - 0.5) * 1.5,
          yaw = (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 2.45),
          start = Math.floor(rnd() * (wolf ? 33 : 49)) - 8
        const m = prepare(sp, dist, offset),
          c = m.cb
        c.mv = wolf ? 'wolf_bite' : 'boar_charge'
        c.wind = c.moves[c.mv].wind
        c.st = 'wind'
        c.t = c.wind - 9 * dt
        for (let j = -8; j < 45; j++) {
          if (j === start) startD(kind, yaw)
          z.cbMove(dt)
          P.y = d.gridH(P.X, P.Y)
          z.cbMob(m, dt)
          if (c.hitDone || c.st === 'recover') {
            result.push([
              i,
              c.dodged ? 'perfect' : C.hp < z.D.maxHp ? 'hit' : 'clear',
              j,
              start,
              +dist.toFixed(3),
              +offset.toFixed(3),
              +yaw.toFixed(3),
            ])
            break
          }
        }
        c.tel[c.mv].visible = false
        m.X = m.hx = m.ohx ?? 900
        m.Y = m.hy = m.ohy ?? 900
        m.g.visible = false
        c.agg = false
        c.st = 'roam'
      }
      if (result.length !== n) throw Error('衝刺沒有結算 ' + result.length)
      return result
    } finally {
      Math.random = orig
    }
  }
}

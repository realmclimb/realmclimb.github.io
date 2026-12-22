// 僅由 impact.py 在本機回應裡掛入，記錄當格的音效、接觸粒子、視角、扣血與文字。
window.z = { D, mobInit, M1H, startAttack }
window.watchContact = () => {
  const {step, d, C, z, press, reset, prepare} = window
  window.events = []
  window.frameNo = -1
  const log = (k, ...v) => window.events.push([window.frameNo, k, ...v])
  const snd = RCA.play,
    fx = contactFX.emit,
    fb = skillFX.feedback,
    old = feelHit,
    sh = cbShake,
    ct = cbTime,
    p = parry,
    hm = hitMob,
    cp = cbMob
  RCA.play = function (k, v, r) {
    const ret = snd.call(this, k, v, r)
    if (ret) log('audio', k, v, r)
    return ret
  }
  contactFX.emit = function (...a) {
    log('spark', a[1])
    return fx.apply(this, a)
  }
  skillFX.feedback = function (...a) {
    log('feedback', a[0], a[2])
    return fb.apply(this, a)
  }
  feelHit = function (...a) {
    old(...a)
    log('feel', CB.hs, CB.shake, CB.kick.length())
  }
  cbShake = function (dt) {
    const cam = camera.position.clone()
    sh(dt)
    if (camera.position.distanceTo(cam) > 0.00001)
      log('shake', camera.position.distanceTo(cam))
  }
  cbTime = function (dt) {
    const v = ct(dt)
    if (v < dt - 1e-6) log('slow', v)
    return v
  }
  parry = function (...a) {
    log('parry')
    return p(...a)
  }
  hitMob = function (m, ...a) {
    log('hit', m.sp, m.cb.hp)
    return hm(m, ...a)
  }
  cbMob = function (m, dt) {
    if (window.blockMob === m && window.frameNo === 0) {
      window.blockMob = null
      hurtHero(m.cb.dmg, m, false)
    }
    return cp(m, dt)
  }

  window.readDn = () =>
    DN.filter((n) => n.draw && !n.e.hidden).map((n) => n.e.textContent)

  window.goImpact = (sp, type) => {
    step(72)
    const { P, cam } = d,
      m = prepare(sp, sp === 'lynx' ? 3.25 : 2.55),
      c = m.cb
    window.frameNo = -1
    C.blade.p = 1
    C.blade.dir = 0
    C.engagedT = 8
    C.lock = m
    cam.yaw = 0
    C.blkT = 0
    step(15)
    if (type === 'parry') {
      press('block')
      step(2)
      window.blockMob = m
    } else {
      const code = type === 'heavy' ? 8 : type === 'third' ? 2 : 0
      if (type === 'kill') c.hp = 1
      if (type === 'crit') C.counter = 2
      z.startAttack(code === 8 ? z.M1H.heavy : z.M1H.light[code], code, 1)
    }
    // 以反擊窗口穩定觸發必暴；一般攻擊固定亂數，避免抽到失手。
    const orig = Math.random
    Math.random = () => 0.52
    const frames = [],
      plate = document.querySelector('#cbTgt'),
      before = c.hp
    const arm = d.heroRoot.getObjectByName('mixamorigRightArm'),
      prev = arm.quaternion.clone()
    let at = -1
    window.events = []
    try {
      for (let j = 0; j < 50; j++) {
        window.frameNo = j
        step(1)
        if (at < 0 && (c.hp < before || (C.blkT > 0 && type === 'parry')))
          at = j
        if (!Number.isFinite(m.g.position.y + m.g.children[0].position.y))
          throw Error('骨架高度無效 ' + sp)
        const sign = (m.X - P.X) * c.rcX + (m.Y - P.Y) * c.rcY
        frames.push([
          j,
          c.hp,
          C.hs,
          plate.style.display,
          plate.querySelector('.t i').style.width,
          readDn(),
          c.posed ? sign : null,
          C.atk?.t,
          C.blkT,
          (arm.quaternion.angleTo(prev) * 180) / Math.PI,
        ])
        prev.copy(arm.quaternion)
        if (at >= 0 && j - at >= 15) break
      }
    } finally {
      Math.random = orig
    }
    window.finished = { m, c }
    cleanImpact()
    return { sp, type, at, frames, events: window.events }
  }
  window.cleanImpact = () => {
    const { m, c } = finished
    if (C.guardHeld) press('unblock')
    C.lock = null
    C.target = null
    C.plateHit = null
    C.blkT = 0
    m.X = m.hx = m.ohx ?? 900
    m.Y = m.hy = m.ohy ?? 900
    m.hide = true
    m.g.visible = false
    c.agg = false
    c.st = 'roam'
    c.hp = c.max
    c.rcP = 0
    reset()
  }
};
window.checkChain = () => {
  const {prepare, C, press, step} = window
  const m = prepare('boar', 2.55)
  C.blade.p = 1
  C.blade.dir = 0
  C.engagedT = 8
  C.lock = m
  C.comboT = C.dashWin = 0
  step(10)
  const orig = Math.random
  Math.random = () => 0.52
  try {
    const hits = [], begin = []
    press('atk')
    for (let j = 0; j < 140; j++) {
      const a = C.atk
      if (a && begin[a.code] == null) begin[a.code] = j
      if (a && a.code < 2 && a.t > .12 && !C.queued) press('atk')
      const hp = m.cb.hp
      step(1)
      if (hp > m.cb.hp) hits.push([a.code, j, j - begin[a.code], a.hit, hp-m.cb.hp])
      if (hits.length === 3) break
    }
    return hits
  } finally {
    Math.random = orig
  }
};

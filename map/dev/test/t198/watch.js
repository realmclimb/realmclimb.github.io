({ i, ids, weak }) => {
  const d = __dbg,
    c = d.CB,
    P = d.P
  clearInterval(window.observer198)
  wire.weak = weak
  const mobs = ids.map((id) => d.MOBS.find((m) => (id === 'lynx' ? m.sp === id : m.net?.id === id)))
  const state = (window.run198 = { me: __mobSync.me, events: [], frames: [], ids, go: false })
  window.mobs198 = mobs
  if (!window.kills198) {
    window.kills198 = (e) => run198.events.push([Date.now(), e.detail, __inv.INV.P.gold])
    addEventListener('rc:kill', kills198)
  }
  d.teleport(420, 240 + (i - 1.5) * 0.65)
  d.cam.yaw = P.head = Math.PI / 2
  c.mode = true
  window.RC_SAFE = window.RC_MODAL = false
  window.observer198 = setInterval(() => {
    if (!state.go) return
    const now = Date.now(),
      t = now - state.start
    const rem = [...RCMP.remotes].map(([k, r]) => [k, r.x, r.y, r.vis])
    state.frames.push([
      now,
      __mobSync.host,
      RCMP.connected,
      P.X,
      P.Y,
      c.hp,
      __inv.INV.P.gold,
      wire.up,
      wire.down,
      wire.loss,
      wire.count,
      rem,
      mobs.map((m) => [
        m.cb.hp,
        m.cb.st,
        +m.cb.agg,
        m.X,
        m.Y,
        m.head,
        m.net?.mine,
        m.net?.gen,
        m.net?.focus?.id,
        [...(m.net?.book || [])],
        m.net?.attack,
        m.net?.paid,
      ]),
    ])
    const m = mobs.find((m) => m.cb.hp > 0)
    if (!m || t < 600 || c.dead) {
      d.keys.forward = false
      return
    }
    if (m.sp === 'lynx') {
      const a = m.cb
      const guard = (a.st === 'wind' || a.st === 'strike') && !a.hitDone
      c.guardHeld = guard && (a.st === 'wind' ? a.wind : 0) - a.t + (a.moves[a.mv]?.at || 0) < 0.16
      if (guard) {
        d.keys.forward = false
        return
      }
    }
    const x = m.X - P.X,
      y = m.Y - P.Y
    d.cam.yaw = P.head = Math.atan2(x, y)
    d.keys.forward = Math.hypot(x, y) > 2.2
    if (Math.hypot(x, y) < 3.5) {
      if (!c.skCd.cleave && !c.cast) d.trySkill('cleave')
      else d.cbPress('atk')
    }
  }, 50)
}

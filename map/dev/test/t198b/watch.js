;({ i, ids, weak }) => {
  const d = __dbg,
    c = d.CB,
    P = d.P
  wire.weak = weak
  const mobs = ids.map((id) => d.MOBS.find((m) => m.net?.id === id))
  const state = (window.run198 = { me: __mobSync.me, events: [], frames: [], ids, go: false })
  window.mobs198 = mobs
  __mpRoom.onConnection((online) => {
    if (state.go && online && state.cut) state.rejoin = Date.now()
  })
  if (!window.kills198) {
    window.kills198 = (e) => run198.events.push([Date.now(), e.detail, __inv.INV.P.gold])
    addEventListener('rc:kill', kills198)
  }
  d.teleport(420, 240 + (i - 1.5) * 0.65)
  d.cam.yaw = P.head = Math.PI / 2
  c.mode = true
  window.RC_SAFE = window.RC_MODAL = false
  const h = d.gridH(422, 240)
  d.shot = { p: [420, 235, h + 7], t: [421.5, 240, h + 0.7], fov: 48 }
  window.observer198 = function sample() {
    if (!state.stop) requestAnimationFrame(sample)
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
        m.cb.anim,
        m.acts[m.cb.anim]?.time,
        m.g.position.x,
        m.g.position.z,
        m.g.visible,
        m.cb.t,
        m.net.follow,
        m.acts[m.cb.anim]?.paused,
        m.rig?.mode,
        m.rig?.pn?.time,
        m.rig?.os?.n,
        m.rig?.os?.t,
        m.rig?.gait.name,
        m.rig?.gait.phase,
        m.g.children[0]?.visible,
        m.rig?.on,
        m.cb.mv,
      ]),
    ])
    const m = mobs.find((m) => m.cb.hp > 0)
    if (!m || t < 600 || c.dead) {
      d.keys.forward = false
      return
    }
    const x = m.X - P.X,
      y = m.Y - P.Y
    d.cam.yaw = P.head = Math.atan2(x, y)
    d.keys.forward = Math.hypot(x, y) > 2.2
    if (Math.hypot(x, y) < 3.5) {
      if (!c.skCd.cleave && !c.cast) d.trySkill('cleave')
      else d.cbPress('atk')
    }
  }
  requestAnimationFrame(observer198)
}

// 只在本機測試頁執行。保留角色、戰鬥、房間與獎勵流程，不讓繪製耗時影響送件。
() => {
  const d = __dbg, hero = d.CB, wolf = d.MOBS.find(m => m.net?.id === 112)
  const initial = { ...wolf.cb }
  const host = __mobSync.host, mine = host === __mobSync.me
  for (let i = 0; i < 3 && __grow.get().lv < 4; i++) __grow.exp(__grow.get().need)
  __grow.alloc('end', 20)
  __grow.alloc('str', 10)
  if (wolf.cb.max !== 332 || __grow.get().lv !== 4) throw Error('初始數值不符')
  let trial
  const basePresence = __mpRoom.presence
  __mpRoom.presence = function(packet) {
    if (trial && packet.b72 && !("w72" in packet)) trial.pulses++
    return basePresence.call(this,packet)
  }
  const clock = () => Date.now()
  addEventListener('rc:kill', e => {
    if (trial && e.detail.sp === 'wolf') trial.kills.push([clock(), e.detail.x, e.detail.y])
  })
  // 記錄第一份死亡快照經過 WebSocket 的時間。接收監聽器位於弱網延遲器之後。
  function inspect(s) {
    if (!trial || trial.snap || s === 'pong' || s === 'ping') return
    const rows = JSON.parse(s).d?.d?.w72
    if (rows?.some(r => r[0] === 112 && r[1] === trial.gen && r[5] === 0)) trial.snap = clock()
  }
  if (mine) {
    const send = wire.ws.send.bind(wire.ws)
    wire.ws.send = s => { inspect(s); send(s) }
  } else wire.ws.addEventListener('message', e => inspect(e.data))

  window.begin = ({ start, gen, weak, offset }) => {
    wire.weak = weak
    wire.offset = (offset + (mine ? 0 : 11)) % 50
    wire.reset()
    d.teleport(420, mine ? 239.675 : 240.325)
    d.cam.yaw = d.P.head = Math.PI / 2
    window.RC_SAFE = window.RC_MODAL = false
    resetPlayer()
    Object.assign(hero, { mode: true, atk: null, hurt: 0, charge: null, dodge: null, cast: null, skCd: {}, gcd: 0 })
    wolf.net.respawn(gen)
    Object.assign(wolf.cb, initial, { hp: initial.max, st: 'roam', t: 0, mcd: {}, agg: true, sink: 0, vx: 0, vy: 0 })
    wolf.X = wolf.hx = 423
    wolf.Y = wolf.hy = 239
    wolf.y = d.gridH(423, 239)
    wolf.bfOk = false
    trial = window.round202 = { start, gen, mine, kills: [], snap: 0, pulses: 0, flips: 0, frames: [], hp: [] }
  }
  window.drive = () => {
    if (!trial) return
    if (__mobSync.host !== host) trial.flips++
    const t = clock(), hp = wolf.cb.hp
    trial.frames.push(t)
    if (hp !== trial.hp.at(-1)?.[1]) trial.hp.push([t,hp])
    trial.loss = wire.loss
    trial.packets = wire.count
    trial.book = [...wolf.net.book].sort()
    trial.hero = hero.hp
    trial.actualGen = wolf.net.gen
    if (hp <= 0 || t < trial.start || hero.dead) {
      d.keys.forward = false
      return
    }
    const x = wolf.X - d.P.X, y = wolf.Y - d.P.Y, r = Math.hypot(x,y)
    d.cam.yaw = d.P.head = Math.atan2(x,y)
    d.keys.forward = r > 2.2
    if (r < 3.5) {
      if (!hero.skCd.cleave && !hero.cast) d.trySkill('cleave')
      else d.cbPress('atk')
    }
  }
}

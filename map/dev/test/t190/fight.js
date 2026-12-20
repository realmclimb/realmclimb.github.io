async () => {
  const d = __dbg,
    c = d.CB,
    wolf = d.MOBS.find((m) => m.sp === 'wolf')
  const actions = [],
    poses = [],
    sleep = (t) => new Promise((ok) => setTimeout(ok, t))
  const until = async (f) => {
    for (let i = 0; i < 300 && !f(); i++) await sleep(20)
  }
  const cmd = (k) => {
    d.cbPress(k)
    actions.push([k, c.atk?.A.name, !!c.charge, c.dodge?.kind, c.guardHeld, wolf.cb.hp])
  }
  let run = true
  function pose() {
    if (!run) return
    const h = __mpHost,
      n = h.heroCur,
      a = n === '__split' ? h.splitA : h.heroActs[n]
    poses.push([performance.now(), n, a?.time, wolf.cb?.hp, c.hp])
    requestAnimationFrame(pose)
  }
  pose()
  for (let i = 0; i < 3; i++) {
    d.teleport(560, 240)
    d.P.head = d.cam.yaw = 1.57
    d.cbSpawnWolves(1)
    wolf.X = wolf.hx = 562
    wolf.Y = wolf.hy = 240
    c.hp = c.st = c.mp = 100
    await until(() => !c.dodge && c.dashWin <= 0 && !c.atk && !c.stun)
    await sleep(400)
    cmd('atk')
    for (let j = 0; j < 2; j++) {
      await until(() => c.atk && c.atk.code === j && c.atk.t > 0.15)
      cmd('atk')
    }
    await until(() => !c.atk && c.comboT <= 0 && !c.stun)
    await sleep(250)
    cmd('heavy')
    await until(() => c.charge?.k === 1)
    cmd('heavyUp')
    await until(() => !c.atk && !c.charge && !c.stun)
    await sleep(300)
    actions.push(['cleave', d.trySkill('cleave'), wolf.cb.hp])
    await until(() => !c.cast)
    await sleep(350)
    cmd('block')
    await sleep(850)
    cmd('unblock')
    await sleep(300)
    d.keys.forward = true
    await sleep(100)
    cmd('dodge')
    await sleep(150)
    d.keys.forward = false
    await until(() => !c.dodge)
    await sleep(980)
  }
  run = false
  return { actions, poses }
}

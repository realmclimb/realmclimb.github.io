// 遠端動作、預警與特效。只在多人模組載入後建立，不占用自己的技能時間軸。
export function createMobView(game) {
  const {
    MOBS,
    P,
    SK,
    ang,
    CL,
    gridH,
    E,
    bodyR,
    hitPoint,
    burst,
    dmgNum,
    _hp,
    capMeasure,
    placeTel,
    sharedStrike,
    locoAnim,
    hideTel,
    freePack,
    mobDie,
    mobAnim,
    sfx,
    ringFx,
    pillar,
    crack,
    spear,
    cresc,
  } = game
  function sharedView(m, x, y) {
    const c = m.cb,
      M = c.moves[c.mv]
    if (c.st === 'dead') {
      const fall = c.fall || 1.19 // 各物種軀幹著地的秒數在 combat.js MOB_CLIP 的 fall，與主控端 cbMob 相同
      if (game.skillFX && m.g.visible && c.t >= fall && c.t < fall + 0.25 && !m.net.dust) {
        m.net.dust = true
        game.skillFX.feedback('fall', _hp.set(m.X - 600, m.y, 550 - m.Y))
      }
      return
    }
    if (!c.capW && m.g.visible) capMeasure(m, c)
    if (c.st === 'wind') {
      placeTel(m, c.mv)
      const u = c.tel[c.mv].material.uniforms
      u.uA.value = 0
      u.uF.value = Math.min(1, c.t / c.wind)
    } else if (c.st === 'strike' || c.st === 'recover') {
      sharedStrike(m, M, x, y, c.st === 'recover' && m.net.left <= 0)
    } else if (c.st !== 'stag' && m.g.visible) locoAnim(m)
  }
  function sharedTransition(m, st, prev) {
    const c = m.cb,
      M = c.moves[c.mv]
    hideTel(m)
    freePack(m)
    if (st === 'dead') {
      mobDie(m)
      return
    }
    m.net.dust = false
    if (st === 'wind' || st === 'strike') {
      if (st === 'wind' || prev !== 'wind') mobAnim(m, M.clip, 0.1, true, !c.timid && c.hp < c.max * 0.35 ? 1 / 0.72 : 1, M.off || 0)
      if (st === 'strike') {
        placeTel(m, c.mv)
        const u = c.tel[c.mv].material.uniforms
        u.uA.value = u.uF.value = 1
      }
      if ((!c.timid || st !== 'wind') && Math.hypot(m.X - P.X, m.Y - P.Y) < 28)
        sfx(st === 'wind' ? 'growl' : M.shape === 'leap' ? 'swingH' : 'bite', 0.45)
    } else if (st === 'stag') mobAnim(m, c.stagD >= 0.35 ? c.hitH : c.hitL, 0.05, true, 1.4)
    else if (st !== 'recover') mobAnim(m, c.idle, 0.15)
  }
  function sharedHit(m, d, grade, a, crit, blade) {
    const p = hitPoint(m, m.X - a.X, m.Y - a.Y)
    // 三招的接觸光等施放端回報實際播序。傷害、跳字與附魔仍照原收據。
    if (!globalThis.RCMP?.remotes?.get(a.id)?.show20?.covers(m)) {
      if (game.skillFX) game.skillFX.feedback('hit', p, grade)
      else burst(p, 8, 0xffda90, 5, 0.24)
    }
    m.cb.flash = Math.max(m.cb.flash, 0.45)
    // 只用這次確認的刀擊。切換或解除後才到的舊命中，不借用新元素。
    if (blade >= 1 && blade <= 4) {
      const r = globalThis.RCMP?.remotes?.get(a.id)
      if (r?.enchantEl === (blade <= 2 ? 'fire' : 'ice')) {
        // 特效模組即使尚未載入或拋錯，也不能中斷其後的主控傷害同步。
        try {
          globalThis.__mpHost?.hitEnchantFX?.(r, m, p, blade === 2 || blade === 4)
        } catch (err) { console.warn('遠端附魔命中', err) }
      }
    }
    p.y += 0.85
    dmgNum(p, String(d), crit ? 'big' : grade >= 2 ? 'hv' : '', true)
  }
  // 純畫面飛行物不進 PROJ，不會重跑技能命中、扣血或擊退，也不碰個人劇情怪。
  const peerShots = Array.from({ length: 24 }, () => ({
    kind: '',
    S: null,
    x: 0,
    y: 0,
    h: 0,
    t: 0,
    d: 0,
    fxDist: 0,
    vx: 0,
    vy: 0,
    tgt: null,
  }))
  let peerNext = 0
  function stepPeerShots(dt) {
    if (!peerNext) return
    for (let i = 0; i < peerShots.length; i++) {
      const q = peerShots[i],
        S = q.S
      if (!S) continue
      q.t += dt
      if (q.t < 0) continue
      if (q.tgt && q.tgt.cb.st !== 'dead') {
        const a = Math.atan2(q.vx, q.vy),
          f = a + CL(ang(Math.atan2(q.tgt.X - q.x, q.tgt.Y - q.y) - a), -dt * 5, dt * 5)
        q.vx = Math.sin(f)
        q.vy = Math.cos(f)
      }
      const ds = S.speed * dt
      q.d += ds
      q.x += ds * q.vx
      q.y += ds * q.vy
      const h = gridH(q.x, q.y),
        magic = game.skillFX?.magic
      q.h = q.kind === 'blade' ? Math.max(q.h, h + 0.4) : game.spellHeight?.(q,h) ?? h+q.lift
      if (magic) magic.fly(q, dt)
      else if (((q.d * 4) | 0) !== (((q.d - ds) * 4) | 0)) burst(_hp.set(q.x - 600, q.h, 550 - q.y), 2, S.col, 1, 0.2)
      let end = q.d >= S.range
      if (q.kind !== 'blade')
        for (let j = 0; j < MOBS.length; j++) {
          const m = MOBS[j]
          if (m.net && m.cb.st !== 'dead' && Math.hypot(m.X - q.x, m.Y - q.y) < bodyR(m) + 0.35) {
            end = true
            break
          }
        }
      if (end) {
        if (q.kind === 'fire') {
          if (magic) magic.cast('fire', q.x - 600, h, 550 - q.y, S.r)
          else ringFx(_hp.set(q.x - 600, h + 0.1, 550 - q.y), 3, S.col, true)
        }
        q.S = q.tgt = q.aim = null
      }
    }
  }
  // 遠端只播特效，不呼叫施法或傷害流程。
  function sharedSkill(e) {
    const id = e[2]
    if (!Object.hasOwn(SK, id)) return
    const S = SK[id],
      x = e[3],
      y = e[4],
      a = e[5],
      ox = e[6],
      oy = e[7],
      h = gridH(x, y),
      col = S.col
    const p = E(x, y, h + 0.1),
      magic = game.skillFX?.magic
    if (id === 'blink' && magic) {
      magic.blink(ox - 600, gridH(ox, oy), 550 - oy, x - 600, h, 550 - y)
      return
    }
    if (id === 'heal' || id === 'wall' || id === 'warcry' || id === 'quake' || id === 'judge' || id === 'blink') {
      if (magic && (id === 'heal' || id === 'wall' || id === 'warcry')) magic.cast(id, x - 600, h, 550 - y, S.r)
      else {
        ringFx(p, 3, col, true)
        burst(p, 18, col, 5, 0.42, 2)
      }
      if (id === 'judge') pillar(x, y, h, col, 1)
      return
    }
    if (id === 'blade' || id === 'fire' || id === 'missile') {
      const count = id === 'missile' ? S.n : 1
      let tgt = null,
        best = S.range
      if (id === 'missile')
        for (const m of MOBS) {
          if (!m.net || m.cb.st === 'dead') continue
          const d = Math.hypot(m.X - x, m.Y - y)
          if (d < best) {
            tgt = m
            best = d
          }
        }
      // 火球封包只有方向。射線上的第一個身體只提供高度，不參與轉向。
      let aim=tgt
      if(id==='fire')for(const m of MOBS){
        if(!m.net||m.cb.st==='dead')continue
        const dx=m.X-x,dy=m.Y-y,dist=dx*Math.sin(a)+dy*Math.cos(a)
        if(dist>0&&dist<=best&&Math.abs(dx*Math.cos(a)-dy*Math.sin(a))<bodyR(m)+.35){
          aim=m
          best=dist
        }
      }
      for (let i = 0; i < count; i++) {
        const f = a + (i - (count - 1) * 0.5) * 0.35,
          q = peerShots[peerNext++ % peerShots.length]
        q.kind = id
        q.x = x
        q.y = y
        q.aim=aim
        q.lift=1.1
        q.startH=q.h=h+q.lift
        q.S = S
        q.t = -i * (S.gap || 0)
        q.d = q.fxDist = 0
        q.tgt = tgt
        q.vx = Math.sin(f)
        q.vy = Math.cos(f)
      }
      return
    }
    if (id === 'cleave' || id === 'pierce' || id === 'dash') crack(ox, oy, a, S.len || S.range, 0.45, col, 0.45)
    if (id === 'pierce') spear(x, y, h + 0.9, a, S.len || S.range, col, 1)
    else cresc(x, y, h + 0.95, a, id === 'cleave' ? 1.4 : 0.32, id === 'reap' ? 4 : 2, col, 0.25)
  }
  return { view: sharedView, transition: sharedTransition, hit: sharedHit, skill: sharedSkill, shots: stepPeerShots }
}

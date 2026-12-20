// 僅由本機走查頁載入。保留戰鬥判定、命中停頓、移動碰撞、野獸 AI 及輪攻。
const pool = (window.pool195 ||= [...MOBS])
const initial = (window.initial195 ||= { ...CB })
heroDie = () => {
  CB.dead = true
}
growKill =
  dmgNum =
  mobVoice =
  mobWind =
  mobCry =
  sfx =
  burst =
  dust =
  flash =
  heroOuch =
  gather =
  crack =
  rocks =
  later =
  startSkillFX =
    () => {}
skillFX = contactFX = null
const rng = (seed) => () => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
  return seed / 4294967296
}
const dist = (m) => Math.hypot(m.X - P.X, m.Y - P.Y)
window.battle = ({
  sp,
  n = 1,
  lv,
  expert = false,
  regular = false,
  precise = sp === 'wolf' ? 0.1 : 0.15,
  limit = false,
  delay = 0,
  seed,
  hp = 1,
  pots = 0,
  rate = 0.54,
  atk = 1,
}) => {
  const originalReady = packReady
  const trained = expert || regular
  const old = Math.random
  const input = rng(seed * 17239)
  Math.random = rng(seed * 78157)
  try {
    GROW.lv = lv
    GROW.st.str = GROW.st.end = 5 * lv
    GROW.sk = ['cleave', 'dash', 'quake'].slice(0, lv)
    Object.assign(CB, initial, {
      mode: true,
      lock: null,
      tired: false,
      stats: { perfect: 0, parry: 0, blocked: 0, broken: 0, hits: 0 },
      log: [],
      skCd: {},
      buff: { wall: 0, warcry: 0 },
    })
    growApply()
    Object.assign(CB, { hp: D.maxHp, mp: D.maxMp, st: D.maxSt })
    Object.assign(bladeState, { p: 1, dir: 0, idle: 0, request: '', released: false })
    PACK = PACK_NEXT = null
    PACK_T = PACK_WAIT = 0
    window.RC_MODAL = window.RC_SAFE = false
    // 野獸在原野交手，任務首領從信號柱旁由原遊戲選合法落點。
    const [X, Y] = sp === 'lynx' ? [582, 349] : [374, 220]
    Object.assign(P, { X, Y, y: gridH(X, Y), head: 0, onG: true, swim: false })
    MOBS.length = 0
    navQueue.length = 0
    Object.assign(jam, { x: 0, y: 0, t: 0, side: 1, glide: 0, u: 0, v: 0, dx: 0, dy: 0 })
    delete CAPS[sp]
    const angle = Math.random() * Math.PI * 2
    for (const src of pool.filter((m) => m.sp === sp).slice(0, n)) {
      const a = angle + (MOBS.length * 2 * Math.PI) / n
      const m = {
        ...src,
        head: a + Math.PI,
        hide: false,
        v1: 0,
        va: 0,
        px: undefined,
        py: undefined,
        bfOk: false,
        net: null,
        cb: null,
      }
      if (!src.cb) mobInit(src)
      const C = MOBCB[sp]
      m.cb = {
        ...C,
        dmg: Math.round(C.dmg * atk),
        st: 'roam',
        t: 0,
        agg: true,
        hp: Math.round(C.hp * hp),
        max: Math.round(C.hp * hp),
        flash: 0,
        ftone: 0,
        vx: 0,
        vy: 0,
        cd: C.timid ? 0 : 0.5 + Math.random() * 0.5,
        mcd: {},
        immune: 0,
      }
      for (const k of ['mats', 'em0', 'neck', 'tel', 'alert']) m.cb[k] = src.cb[k]
      spawnPlace(m, a)
      if (sp === 'deer') {
        m.X = X + Math.sin(a) * 2.7
        m.Y = Y + Math.cos(a) * 2.7
        m.y = gridH(m.X, m.Y)
      }
      m.g.position.copy(E(m.X, m.Y, m.y))
      m.g.visible = true
      m.g.rotation.y = Math.PI - m.head
      m.mix.stopAllAction()
      m.mix.time = 0
      m.acts[C.idle]?.reset().play()
      m.mix.update(0.01)
      m.hx = m.X
      m.hy = m.Y
      MOBS.push(m)
    }
    if (sp === 'lynx') {
      cam.dist = 6
      cam.pitch = 0.19
      camera.lookAt(camera.position.clone().add(new THREE.Vector3(Math.sin(angle), 0, -Math.cos(angle))))
      window.__demo.lynx(true, 592, 343)
      const m = MOBS[0]
      m.g.position.copy(E(m.X, m.Y, m.y))
      m.g.rotation.y = Math.PI - m.head
      P.head = Math.atan2(m.X - X, m.Y - Y)
    }
    if (blocked(X, Y, P.y, true)) throw Error('出生點有碰撞')
    if (MOBS.length !== n || !heroMix || !GROW.core) throw Error('資源未齊')
    if (cbEnemies().length !== n) throw Error('目標不可攻擊')
    const start = +dist(MOBS[0]).toFixed(2)
    let time = 0,
      next = 0,
      drink = 0,
      used = 0,
      hurt = 0,
      casts = 0,
      strikes = 0,
      rolls = 0,
      avoids = 0,
      contacts = 0
    // 現行只有一個出招名額。限制候選者時，後備狼仍跑原本的繞圈和碰撞。
    const reserve = MOBS[2]
    const waiting = () => limit && MOBS[0].cb.hp > 0 && MOBS[1].cb.hp > 0
    if (limit) packReady = (m, focus) => !(m === reserve && waiting()) && originalReady(m, focus)
    if (delay) {
      reserve.g.visible = false
      MOBS.pop()
    }
    let firstThird = -1
    let result = 'timeout'
    const dt = 1 / 30
    for (let frame = 0; frame < 180 * 30; frame++) {
      // 每格獨立亂數流，特效池是否有空位不應改變後續各格的擲骰。
      Math.random = rng(Math.imul(seed, 78157) ^ Math.imul(frame + 1, 0x9e3779b9))
      if (delay && frame === delay * 30) {
        reserve.g.visible = true
        MOBS.push(reserve)
      }
      const live = MOBS.filter((m) => m.cb.hp > 0).sort((a, b) => dist(a) - dist(b))
      const target = (trained && live.find((m) => ['wind', 'strike'].includes(m.cb.st))) || live[0]
      if (!target) {
        if (delay && MOBS.length === 2) {
          time += dt
          continue
        }
        result = 'win'
        break
      }
      if (dist(target) > 35 || (sp === 'deer' && target.cb.returning)) {
        result = 'escape'
        break
      }
      const g = cbTime(dt)
      time += dt
      // 速效藥水依 inventory.mjs 的 QUICK，以模擬秒數計冷卻。
      if (used < pots && (regular ? CB.hp < D.maxHp * 0.5 : CB.hp <= D.maxHp * 0.65) && time >= drink) {
        CB.hp += D.maxHp * 0.25
        used++
        drink = time + 10
      }
      // 讀取預備動作後每招只擲一次反應，實際命中仍由遊戲判定。
      CB.lock = target
      CB.target = target
      const d = dist(target)
      cam.yaw = Math.atan2(target.X - P.X, target.Y - P.Y)
      let defend = false
      for (const m of live) {
        const c = m.cb
        if (c.st !== 'wind' && c.st !== 'strike') continue
        const M = c.moves[c.mv]
        if (!c.plan) {
          const respond = input() < (expert ? 0.92 : regular ? 0.86 : rate)
          c.plan = {
            respond,
            lead: regular
              ? input() < precise
                ? 0.09
                : 0.38
              : expert
                ? 0.06 + input() * 0.15
                : 0.04 + input() * 0.18,
            side: input() < 0.5,
          }
        }
        const a = c.plan
        const left = (c.st === 'wind' ? c.wind : 0) - c.t + (M.at || 0)
        if (!a.respond || c.hitDone || left < -0.18) continue
        if (trained) {
          defend = true
          if (left <= a.lead) CB.guardHeld = true
        } else if (!a.tried && left <= a.lead) {
          a.tried = true
          const k = a.side ? 'right' : 'left'
          keys[k] = true
          tryDodge()
          keys[k] = false
          if (CB.dodge?.t === 0) {
            rolls++
            a.moved = true
          }
        }
      }
      if (!defend) CB.guardHeld = false
      if (!defend && time >= next && !CB.dodge && canAct()) {
        let cast = false
        if (trained && !CB.atk && CB.gcd <= 0) {
          for (const id of GROW.sk) {
            if (tgSurf(target, d) > (id === 'dash' ? 8 : 4) || CB.skCd[id] > 0 || CB.mp < SK[id].mp) continue
            if (trySkill(id)) {
              casts++
              cast = true
              break
            }
          }
        }
        if (!cast && (!trained || target.cb.st !== 'chase' || target.cb.cd > 0.25) && tgSurf(target, d) < 2.7)
          tryAttack()
        next = time + (expert ? 0.09 : regular ? 0.13 : 0.16) + input() * 0.09
      }
      const act = cbMove(g)
      const run = sp === 'deer' && d > 4 && !CB.tired
      if (!act?.lock && d > 2.35) {
        const L = speed * (run ? 1.38 : WALK_K) * (act?.mul || 1) * D.speedMul * g
        walkSlide(Math.sin(cam.yaw) * L, Math.cos(cam.yaw) * L, g)
      }
      runStamina(g, run && !act?.lock)
      P.y = heroFloor(P.X, P.Y, P.y)
      hero.position.set(P.X - 600, P.y, 550 - P.Y)
      for (const m of MOBS) {
        const c = m.cb
        if (c.hp <= 0) continue
        const prev = c.st,
          before = CB.hp,
          was = CB.stats.perfect
        if (!m.rig?.on) m.mix.update(g)
        cbMobBody(m, g)
        if (m === reserve && c.st === 'wind') {
          if (waiting() || time < delay) throw Error('第三隻提早進攻')
          if (firstThird < 0) firstThird = +time.toFixed(2)
        }
        mobVel(m, g)
        m.y = mobSupport(m.X, m.Y, m)
        m.g.rotation.y = Math.PI - m.head
        m.g.position.copy(E(m.X, m.Y, m.y))
        if (CB.hp < before) {
          hurt += before - CB.hp
          contacts++
        }
        if (CB.stats.perfect > was && c.plan) c.plan.evaded = true
        if (prev === 'wind' && c.st === 'strike') strikes++
        if (
          prev === 'strike' &&
          c.st !== 'strike' &&
          c.plan?.moved &&
          (c.plan.evaded || !c.hitDone || c.miss)
        )
          avoids++
        if (c.st !== 'strike' && c.st !== 'wind') c.plan = null
      }
      if (CB.dead) {
        result = 'dead'
        break
      }
      navTick()
      mobSep()
      PACK_T -= g
      if (waiting()) reserve.hide = true
      packPick()
      if (waiting()) reserve.hide = false
    }
    if (MOBS.every((m) => m.cb.hp <= 0)) result = 'win'
    return {
      sp,
      n,
      lv,
      expert: +expert,
      regular: +regular,
      firstThird,
      seed,
      hp,
      atk,
      pots,
      start,
      result,
      seconds: +time.toFixed(2),
      max: D.maxHp,
      hurt,
      used,
      casts,
      strikes,
      rolls,
      avoids,
      contacts,
      ...CB.stats,
      left: MOBS.reduce((s, m) => s + m.cb.hp, 0),
    }
  } finally {
    packReady = originalReady
    Math.random = old
  }
}

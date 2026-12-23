// 在本機冒煙測試頁面的地圖閉包內執行。只控制輸入與平地，沿用本版的片段、混合、重映射及貼地。
// 攻擊和格擋沿用單手劍片段。空手組不產生不存在的徒手判定。
;(() => {
  const dt = 1 / 60,
    flat = () => (P.onG ? P.y : 0),
    bones = heroRoot.getObjectByName('Mesh_0').skeleton.bones
  const keys = [],
    names = bones.map((b) => b.name.slice(9)),
    arr = [],
    sex = CCH.api.S.sex
  const power = (k) =>
    typeof chargeT === 'function' ? chargeT(k) : HCLIP[M1H.heavy.clip] * (0.25 + 0.25 * k)
  const row = (o) => {
    const m = o.matrixWorld.elements
    for (let j = 0; j < 16; j++) arr.push(m[j])
  }
  bladeState.rig?.restore()
  motion.hero.restore()
  heroContact.reset()
  heroContact = HCM.heroContacts(THREE, hero, heroRoot, sex, flat)
  motion.bind(heroRoot, flat)
  const links = globalThis.heroTestLinks
  // 固定攻擊時鐘，直接取控制器的出招、命中和反擊資料。保留前一段尾格作為下一段的起始。
  const turns = globalThis.heroTestTurns
  const plan = turns
    ? {
        idle: 60,
        left: 48,
        right: 48,
        walk: 72,
        run: 65,
        reverse: 55,
        jog: 50,
        again: 52,
        halt: 45,
      }
    : links
      ? {
          idle: 48,
          run: 40,
          vault: 38,
          release: 21,
          one: 24,
          two: 23,
          three: 39,
          charge: 34,
          heavy: 40,
          restart: 24,
          guard: 24,
          counter: 31,
          lower: 22,
          interrupted: 10,
          hurt: 18,
          retry: 24,
          settle: 30,
          swim: 58,
          tread: 68,
          resume: 48,
          shore: 55,
          wade: 45,
          beach: 52,
        }
      : {
          idle: 60,
          start: 16,
          walk: 88,
          run: 80,
          sprint: 72,
          curve: 64,
          stop: 42,
          pivot: 48,
          jump: 63,
          rest: 28,
          roll: 34,
          recover: 40,
          guard: 40,
          lower: 32,
          one: 24,
          two: 23,
          three: 39,
          release: 35,
          charge: 60,
          heavy: 40,
          settle: 32,
          hurt: 18,
          rebound: 43,
          down: 172,
          revive: 63,
          swim: 96,
          shore: 54,
          rope: 180,
          exit: 38,
          gather: 112,
          end: 32,
        }
  // 額外重播惠斯崖原路徑，不縮短三版共同的 180 格短繩測試。
  const line = globalThis.heroTestCliff
  const route = line ? ROPES[0] : null
  const from = line === 'up' ? route.a : route?.b
  const to = line === 'up' ? route.b : route?.a
  const startHeight = line ? gridH(...from) : 0
  const endHeight = line ? gridH(...to) : 0
  const duration = Math.abs(endHeight - startHeight) / (line === 'up' ? 4 : 6) + 0.6
  if (line) plan.rope = Math.floor(duration * 60)
  for (const armed of links ? [1] : line ? [0] : [0, 1]) {
    bladeState.rig?.restore()
    motion.hero.restore()
    heroMix.stopAllAction()
    heroCur = ''
    motion.hero.reset()
    heroContact.reset()
    Object.assign(P, { X: 600, Y: 550, y: 0, vy: 0, head: 0, onG: true, swim: false, climb: null })
    Object.assign(CB, {
      engagedT: armed * 5,
      atk: null,
      cast: null,
      dead: false,
      hurt: null,
      dodge: null,
      guard: false,
      charge: null,
      hop: 0,
      stun: 0,
      blkT: 0,
    })
    const planeJump = jumpPose
    const idle = armed ? 'Sword_Idle' : 'Idle'
    let v = 0,
      kick = 0
    for (const [key, count] of Object.entries(plan)) {
      for (let i = 0; i < count; i++) {
        motion.hero.restore()
        bladeState.rig?.restore()
        const t = (i + 1) * dt
        if (links && !i) {
          CB.guard = false
          CB.atk = CB.hurt = null
          P.swim = false
          if (key === 'vault') v = 0
        }
        const want =
          key === 'walk' || key === 'start' || key === 'jog'
            ? 3.05
            : key === 'run' || key === 'again' || key === 'reverse'
              ? 5.4
              : key === 'sprint' || key === 'curve'
                ? 10.52
                : 0
        v = want > v ? Math.min(want, v + 30 * dt) : Math.max(want, v - 38 * dt)
        if (key === 'pivot') P.head += (Math.min(1, Math.max(0, 24 - i)) * Math.PI) / 24
        if (key === 'curve') P.head += Math.PI / 64
        // 轉身重播保留即時移動方向，面向才逐格追上。轉身前後均使用同一組座標。
        const dir = turns
          ? key === 'left' || ['reverse', 'jog', 'again', 'halt'].includes(key)
            ? Math.PI
            : 0
          : P.head
        if (turns) P.head += Math.atan2(Math.sin(dir - P.head), Math.cos(dir - P.head)) * Math.min(1, dt * 16)
        P.X += Math.sin(dir) * v * dt
        P.Y += Math.cos(dir) * (v + kick) * dt
        kick *= Math.exp(-9 * dt)
        if (v > 0.1) {
          const run = want > 4 || (!want && v > 4.6)
          heroPlay(run ? 'MH_RUN' : 'MH_WALK', v / (run ? RUN_RATE : stepRate('MH_WALK', WALK_RATE)))
        } else if (key === 'jump') {
          if (!i) {
            P.vy = JV0
            P.onG = false
            JMP = { st: 'air', a: 0, t: 0 }
            planeJump(0)
          }
          P.vy -= JG * dt
          P.y += P.vy * dt
          if (P.y <= 0) {
            P.y = P.vy = 0
            P.onG = true
          }
          if (!planeJump(dt)) heroPlay(idle)
        } else if (key === 'roll') {
          const G = DODGES.roll
          if (!i) {
            CB.dodge = { kind: 'roll', G, t: 0 }
            hPlay(G.clip, 0.05, heroActs[G.clip].getClip().duration / G.dur)
          }
          CB.dodge.t = t
          P.Y += G.dist * (rollTravel(Math.min(1, t / G.dur)) - rollTravel((i * dt) / G.dur))
        } else if (key === 'guard') {
          CB.guard = true
          splitPose('U_Block', undefined, 0.1)
        } else if (key === 'charge') {
          CB.charge ??= {}
          CB.charge.t = t
          CB.charge.k = Math.min(1, t / M1H.heavy.full)
          splitPose('U_Chop', power(CB.charge.k), 0.1)
        } else if (
          ['one', 'two', 'three', 'heavy', 'vault', 'restart', 'retry', 'interrupted', 'counter'].includes(
            key,
          )
        ) {
          const code =
              key === 'vault'
                ? 12
                : key === 'counter'
                  ? 14
                  : key === 'heavy'
                    ? 8
                    : Math.max(0, ['one', 'two', 'three'].indexOf(key)),
            A = code === 12 ? M1H.sprint : code === 14 ? CMOVE : code === 8 ? M1H.heavy : M1H.light[code]
          if (!i) {
            let c0 = CB.charge ? power(CB.charge.k) : 0
            CB.charge = null
            CB.atk = { A, code, c0, t: 0, hit: A.hit, dur: A.dur }
            kick += A.step || 0
            hHold(A.clip, c0, code === 1 || code === 2 ? 0.08 : 0.07)
          }
          const a = CB.atk
          if (a.t < a.hit && t >= a.hit) a.poseOver = t - a.hit
          a.t = t
          a.done = t >= a.hit
          const q =
            a.poseOver && t < a.dur
              ? a.hit + ((t - a.hit - a.poseOver) * (a.dur - a.hit)) / (a.dur - a.hit - a.poseOver)
              : t
          hHold(A.clip, atkClipT(A, q, a.dur, a.hit, a.c0))
        } else if (key === 'hurt') {
          if (!i) {
            CB.hurt = { lock: 0.3 }
            hPlay('Hit_Light', 0.03, 1, false)
          }
          CB.hurt.t = t
        } else if (key === 'down') {
          if (!i) {
            CB.dead = true
            hPlay('Death_A', 0.08, 1, false)
          }
          if (t >= 2.6) hHold('Death_A', 2.6)
        } else if (key === 'revive') {
          if (!i) {
            CB.dead = false
            motion.hero.reset()
            heroContact.reset()
            hPlay('Idle', 0.2, 1, true)
          }
        } else if (key === 'tread' || key === 'wade') {
          P.swim = true
          heroPlay('Swim_Idle')
        } else if (key === 'swim' || key === 'resume') {
          P.swim = true
          P.Y += dt * 1.8
          heroPlay('Swim_Forward', 1.8 / 1.4)
        } else if (key === 'rope') {
          if (!i)
            P.climb = line
              ? {
                  sx: from[0],
                  sy: from[1],
                  ex: to[0],
                  ey: to[1],
                  sh: startHeight,
                  eh: endHeight,
                  up: line === 'up',
                  t: 0,
                  dur: duration,
                }
              : { sx: 0, sy: 0, ex: 0, ey: 7.2, sh: 0, eh: 9.6, up: true, t: 0, dur: 3 }
          P.climb.t = t
          if (line) {
            P.y = L(startHeight, endHeight, t / duration)
            P.X = L(from[0], to[0], t / duration)
            P.Y = L(from[1], to[1], t / duration)
          } else {
            P.y = t * 3.2
            P.Y += dt * 2.4
          }
          heroPlay('Idle')
        } else if (key === 'gather') {
          const n = '1H_Melee_Attack_Chop',
            u = (t % 1) / 1,
            hc = HCLIP[n] || 0.235,
            e = Math.min(heroActs[n].getClip().duration - 0.02, hc + 0.2)
          hHold(
            n,
            u < 0.45
              ? L(0.04, hc, (u / 0.45) ** 1.6)
              : u < 0.7
                ? L(hc, e, (u - 0.45) / 0.25)
                : L(e, 0.04, SS(0, 1, (u - 0.7) / 0.3)),
            0.12,
          )
        } else {
          if (!i) {
            CB.atk = CB.dodge = CB.hurt = null
            CB.guard = false
            P.swim = false
            P.climb = null
            if (['recover', 'lower', 'release', 'settle', 'rebound'].includes(key)) hPlay(idle, 0.15, 1, true)
          }
          heroPlay(key === 'exit' || key === 'shore' || key === 'beach' ? 'Idle' : idle)
        }
        heroMix.update(dt)
        const name = heroActs[heroCur]?.getClip().name || ''
        motion.hero.sample(dt, P, CB, name || heroCur, v, true)
        gripTick(GRIP, key === 'gather' ? 1 : armed)
        bladeState.rig?.pose(armed, false)
        hero.position.set(P.X - 600, P.y, 550 - P.Y)
        hero.rotation.y = Math.PI - P.head
        if (key === 'hurt') motion.hero.react?.(dt, CB, P, i === 0)
        motion.hero.orient(hero, P)
        hero.updateMatrixWorld(true)
        heroContact.update(dt, name, P.onG && !P.swim && !P.climb, true, () => {}, flat)
        motion.hero.ground(dt, hero, P, true, null)
        hero.updateMatrixWorld(true)
        keys.push([armed, key, i, name, P.y])
        for (const b of bones) row(b)
        row(CB.sword)
        row(hero)
      }
    }
  }
  let raw = new Uint8Array(Float32Array.from(arr).buffer),
    s = ''
  for (let i = 0; i < raw.length; i += 16384) s += String.fromCharCode(...raw.subarray(i, i + 16384))
  return { keys, names, arr: btoa(s) }
})()

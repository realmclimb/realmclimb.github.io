// 僅注入本機攝影棚，使用遊戲的創角、握劍與動畫混合器。
window.qa = async () => {
  await ccHairWait()
  await sw1Load()
  const T = THREE,
    V = T.Vector3,
    Q = T.Quaternion,
    sex = CCH.api.S.sex
  const selected = window.qaSkills ? { MH_JUDGE: MHJ.MH_JUDGE, MH_REAP: MHJ.MH_REAP } : MHJ
  let body
  hero.traverse((o) => {
    if (o.isSkinnedMesh && o.name === 'Mesh_0') body = o
  })
  // T21/T39 攝影棚直接取攻擊姿勢，先套用戰鬥持劍掛點。
  CB.blade?.rig?.pose(1, false)
  const sword = CB.sword.children[0]
  if (!body || sword.name !== 'SW1') throw Error('創角身體或劍未就緒')
  hero.position.set(0, 0, 0)
  hero.rotation.set(0, 0, 0)
  heroMix.stopAllAction()
  heroCur = ''
  hero.updateMatrixWorld(true)
  const { bones, boneInverses } = body.skeleton
  const bone = (n) => bones.find((b) => b.name === 'mixamorig' + n)
  const src = body.geometry,
    attr = src.attributes,
    N = attr.position.count
  const skin = attr.skinIndex.array,
    w = attr.skinWeight.array
  const verts = new T.BufferAttribute(new Float32Array(N * 3), 3)
  const rest = [],
    groups = [],
    feet = [[], []]
  for (let i = 0; i < N; i++) {
    let k = i * 4
    for (let j = k + 1; j < i * 4 + 4; j++) if (w[j] > w[k]) k = j
    const name = bones[skin[k]].name.slice(9)
    groups.push(name)
    rest.push(new V().fromBufferAttribute(attr.position, i).applyMatrix4(body.bindMatrix))
    if (/Foot|Toe/.test(name)) feet[+name.startsWith('Right')].push(i)
  }
  const mats = bones.map(() => new T.Matrix4()),
    vec = new V(),
    sum = new V(),
    world = new T.Matrix4()
  function skinPose() {
    hero.updateMatrixWorld(true)
    world.multiplyMatrices(body.matrixWorld, body.bindMatrixInverse)
    for (let i = 0; i < bones.length; i++)
      mats[i].multiplyMatrices(world, bones[i].matrixWorld).multiply(boneInverses[i])
    let min = 100
    for (let i = 0; i < N; i++) {
      sum.setScalar(0)
      for (let j = 4 * i; j < 4 * i + 4; j++)
        if (w[j]) sum.addScaledVector(vec.copy(rest[i]).applyMatrix4(mats[skin[j]]), w[j])
      verts.setXYZ(i, sum.x, sum.y, sum.z)
      min = Math.min(min, sum.y)
    }
    return min
  }
  skinPose()
  const BV = MeshBVHLib.MeshBVH
  function region(test) {
    const g = new T.BufferGeometry(),
      ids = [],
      idx = src.index.array
    for (let i = 0; i < idx.length; i += 3)
      if (
        test(groups[idx[i]], idx[i]) &&
        test(groups[idx[i + 1]], idx[i + 1]) &&
        test(groups[idx[i + 2]], idx[i + 2])
      )
        ids.push(idx[i], idx[i + 1], idx[i + 2])
    g.setAttribute('position', verts)
    g.setIndex(ids)
    g.boundsTree = new BV(g, { setBoundingBox: false })
    return g
  }
  function distal(n, i) {
    if (/ForeArm|Hand/.test(n)) return true
    if (!/^(Left|Right)Arm$/.test(n)) return false
    // 避開腋窩相連面，另納入遠端半截上臂。
    return (
      vec.copy(rest[i]).applyMatrix4(boneInverses[bones.indexOf(bone(n))]).y >
      bone(n.replace('Arm', 'ForeArm')).position.y * 0.5
    )
  }
  const torso = region((n) => /Spine|Hips|Neck|Head/.test(n)),
    arms = region(distal),
    target = region((n) => !/^RightHand/.test(n))
  const blade = sword.geometry.clone(),
    p = blade.attributes.position
  const points = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++)
    vec
      .fromBufferAttribute(p, i)
      .multiplyScalar(p.normalized ? 1 / 32767 : 1)
      .toArray(points, i * 3)
  blade.setAttribute('position', new T.BufferAttribute(points, 3))
  blade.boundingBox = null
  blade.boundsTree = new BV(blade)
  const ident = new T.Matrix4()
  function collisions() {
    for (const g of [torso, arms, target]) g.boundsTree.refit()
    arms.boundingBox = arms.boundsTree.getBoundingBox(new T.Box3())
    return [
      +target.boundsTree.intersectsGeometry(blade, sword.matrixWorld),
      +torso.boundsTree.intersectsGeometry(arms, ident),
    ]
  }
  const hip = bone('Hips')
  function place(name, t) {
    const a = heroActs[name]
    a.reset().setLoop(T.LoopOnce)
    a.clampWhenFinished = true
    a.play()
    a.timeScale = 0
    a.time = t
    heroMix.update(0)
    gripTick()
  }
  // 候選為上臂隨肩旋轉，前臂和劍同移，保留肘角與腕部握法。
  const set = ['Left', 'Right'].map((side) => region((n) => n.startsWith(side) && /ForeArm|Hand/.test(n)))
  const plain = region((n) => !/^Right(Arm|Hand|ForeArm)/.test(n))
  const rot = new T.Matrix4(),
    sw = new T.Matrix4()
  // 女骨的局部候選軸反轉回同一個男體來源座標，兩套成本可逐項相加。
  async function restFrame(tag) {
    const g = await loadJSON('cc/base_' + tag + '.json'),
      map = {}
    function walk(i, parent) {
      const n = g.nodes[i],
        q = parent.clone().multiply(new Q().fromArray(n.rotation || [0, 0, 0, 1]))
      map[n.name.replaceAll(':', '')] = q
      for (const child of n.children || []) walk(child, q)
    }
    for (const i of g.scenes[g.scene].nodes) walk(i, new Q())
    return map
  }
  const male = await restFrame('m'),
    local = await restFrame(sex)
  function axis(n) {
    return local[n].clone().invert().multiply(male[n])
  }
  const grid = [new V()]
  for (const deg of [7, 15, 25, 36])
    for (let i = 0; i < 8; i++)
      grid.push(new V(Math.cos((i * Math.PI) / 4), 0, Math.sin((i * Math.PI) / 4)).multiplyScalar(deg))
  function options(side) {
    const arm = bone(side + 'Arm'),
      g = set[+(side === 'Right')]
    g.boundsTree.refit()
    g.boundingBox = g.boundsTree.getBoundingBox(new T.Box3())
    const change = axis(arm.name),
      inv = arm.matrixWorld.clone().invert(),
      q = new Q()
    return grid.map((v) => {
      q.setFromAxisAngle(vec.copy(v).applyQuaternion(change).normalize(), (v.length() * Math.PI) / 180)
      rot.makeRotationFromQuaternion(q).premultiply(arm.matrixWorld).multiply(inv)
      const hit = torso.boundsTree.intersectsGeometry(g, rot)
      const cut =
        side === 'Right' &&
        plain.boundsTree.intersectsGeometry(blade, sw.multiplyMatrices(rot, sword.matrixWorld))
      return v.lengthSq() + (hit ? 3500 : 0) + (cut ? 2400 : 0)
    })
  }
  // 在上臂校正之後以手骨為軸轉動 SW1，測試包含劍柄，排除握劍的右手掌。
  window.wrist = () => {
    const out = {}
    for (const name in selected) {
      heroMix.stopAllAction()
      const rows = [],
        d = MHJ[name].duration
      for (let i = 0; i <= Math.round(d * 30); i++) {
        place(name, Math.min(d, i / 30))
        skinPose()
        target.boundsTree.refit()
        const h = bone('RightHand'),
          change = axis(h.name),
          inv = h.matrixWorld.clone().invert(),
          q = new Q()
        rows.push(
          grid.map((v) => {
            q.setFromAxisAngle(
              vec.copy(v).applyQuaternion(change).normalize(),
              (v.length() * Math.PI) / 180,
            )
            rot.makeRotationFromQuaternion(q).premultiply(h.matrixWorld).multiply(inv)
            return (
              v.lengthSq() +
              (target.boundsTree.intersectsGeometry(blade, sw.multiplyMatrices(rot, sword.matrixWorld))
                ? 6200
                : 0)
            )
          }),
        )
      }
      out[name] = rows
    }
    return out
  }
  function fit(extra = false) {
    if (extra) {
      grid.length = 17
      for (const [j, side] of ['Left', 'Right'].entries())
        set[j] = region((n, i) => n.startsWith(side) && distal(n, i))
    }
    const out = {}
    for (const name in selected) {
      heroMix.stopAllAction()
      if (extra && !/^MH_(HV|HITL|HITH|BLOCKHIT|ROLL|DEAD|KICK|SPIN|JUDGE|REAP|B2|A1|C3)$/.test(name))
        continue
      const rows = [[], []],
        d = MHJ[name].duration
      for (let i = 0; i <= Math.round(d * 30); i++) {
        place(name, Math.min(d, i / 30))
        skinPose()
        torso.boundsTree.refit()
        plain.boundsTree.refit()
        rows[0].push(options('Left'))
        rows[1].push(options('Right'))
      }
      out[name] = rows
    }
    return out
  }
  const { studio } = await import('./dev/test/wolf/film.mjs')
  const stage = studio({ root: hero, minY: () => hero.position.y })
  // 攝影棚固定取景，貼圖使用單倍各向異性取樣。
  hero.traverse((o) => {
    if (o.material?.map) o.material.map.anisotropy = 1
  })
  const contactModule = window.qaOriginal ? null : await import('./dev/animation/hero_contact.mjs')
  const contacts = contactModule?.heroContacts(T, hero, heroRoot, sex)
  const dt = 1 / 60,
    old = new Float32Array(verts.array.length)
  const pose = bones.map((b) => b.quaternion.clone()),
    movies = {},
    logs = {}
  let title,
    prev = null,
    velocity = 0,
    follow = 0,
    at = 0
  const hinges = ['LeftLeg', 'RightLeg', 'LeftForeArm', 'RightForeArm'].map((n) => bone(n))
  function capture(label, name, t, attack = false) {
    heroMix.update(dt)
    gripTick()
    ccTick(dt)
    contacts?.update(dt, name, hero.position.y === 0)
    const y = skinPose(),
      [cut, arm] = collisions()
    const soles = feet.map((ids) => {
      let min = Infinity
      for (const i of ids) min = Math.min(min, verts.getY(i))
      return min
    })
    // 取連續兩格都在 2 cm 內的同一批掌底頂點。離地時不強制腳步跟隨。
    let dz = 0,
      count = 0,
      slide = 0
    const hints = []
    for (const ids of feet) {
      let x = 0,
        z = 0,
        n = 0
      if (prev)
        for (const i of ids)
          if (verts.getY(i) <= 0.02 && old[3 * i + 1] <= 0.02) {
            x += verts.getX(i) - old[3 * i]
            z += verts.getZ(i) - old[3 * i + 2]
            n++
          }
      if (n) {
        x /= n
        z /= n
        dz += z
        count++
        slide += Math.hypot(x, z)
        hints.push([x, z])
      }
    }
    old.set(verts.array)
    const adjust = attack && count ? dz / count : 0
    if (attack) follow -= adjust
    let peak = 0,
      who = ''
    for (let i = 0; i < bones.length; i++) {
      const a = (pose[i].angleTo(bones[i].quaternion.clone().normalize()) * 180) / Math.PI / dt
      if (prev && a > peak) {
        peak = a
        who = bones[i].name.slice(9)
      }
      pose[i].copy(bones[i].quaternion).normalize()
    }
    const flex = hinges.map((b, i) => {
      const e = new V(0, 1, 0).applyQuaternion(b.quaternion)
      const v = i < 2 ? e.z : (e.z + (i === 2 ? 1 : -1) * e.x * 0.75) / 1.25
      return (Math.atan2(v, e.y) * 180) / Math.PI
    })
    const row = {
      label,
      name,
      t,
      y,
      soles,
      cut,
      arm,
      flex,
      peak,
      who,
      count,
      slide: count ? slide / count : 0,
      alt: count ? hints.reduce((s, [x, z]) => s + Math.hypot(x, z - adjust), 0) / count : 0,
      dz: prev ? hero.position.z - prev.z : 0,
      adjust,
      attack,
      at,
      change: !!prev && (prev.name !== name || prev.label !== label),
    }
    if (window.qaSkills) {
      const sw = CB.sword
      row.tip = new V(0, sw.userData.tipY, 0).applyMatrix4(sw.matrixWorld).toArray()
      row.base = new V(0, sw.userData.baseY, 0).applyMatrix4(sw.matrixWorld).toArray()
      row.edge = new V(1, 0, 0).transformDirection(sword.matrixWorld).toArray()
      row.z = hero.position.z
    }
    logs[title].push(row)
    const snap = {
      label,
      name,
      t,
      attack,
      follow,
      z: hero.position.z,
      x: hero.position.x,
      y: hero.position.y,
      yaw: hero.rotation.y,
      hip: hip.position.clone(),
      modelPosition: heroRoot.position.clone(),
      q: bones.map((o) => o.quaternion.clone()),
      at,
    }
    movies[title].push(snap)
    prev = snap
  }
  function group(k) {
    contacts?.reset()
    title = k
    logs[k] = []
    movies[k] = []
    prev = null
    velocity = follow = 0
    hero.position.setScalar(0)
    hero.rotation.set(0, 0, 0)
    splitOff()
    heroMix.stopAllAction()
    heroCur = ''
    heroPlay(k === 'A' ? 'Idle' : 'Sword_Idle')
    heroMix.update(0.3)
  }
  function seq(d, fn) {
    for (let i = 0; i < Math.ceil(d * 60 - 1e-6); i++) {
      at = (i + 1) * dt
      if (velocity > 0.02) {
        hero.position.z += velocity * dt
        velocity *= Math.exp(-9 * dt)
      } else velocity = 0
      fn(at, i)
    }
  }
  function idle(d = 0.45, n = 'Sword_Idle') {
    const a = heroCur === n ? heroActs[n] : hPlay(n, 0.15, 1, true)
    seq(d, () => capture('待機', a.getClip().name, a.time + dt))
  }
  function combo(q) {
    history.replaceState(null, '', '?go&q=low&hc=' + q)
    M1H.mh = null
    mhApply()
  }
  function attack(a, short = false, charged = false) {
    const d = short ? a.chain : a.dur
    const ease = (t) => 1 - (1 - Math.min(1, t / a.hit)) ** 2
    velocity += a.step
    hHold(a.clip, 0, /^MH_[ABC][23]$/.test(a.clip) ? 0.08 : 0.07)
    seq(d, (t) => {
      hero.position.z += (a.lunge || 0) * (ease(t) - ease(t - dt))
      hero.rotation.y = a.spin ? -a.spin * Math.PI * 2 * SS(0, a.hit + (a.dur - a.hit) * 0.35, t) : 0
      const u = atkClipT(a, t, a.dur, a.hit, charged ? HCLIP[a.clip] * 0.5 : 0)
      hHold(a.clip, u)
      capture(a.name, a.clip, u, true)
    })
    hero.rotation.y = 0
  }
  function once(n, d, label, fd = 0.03, rate = 1) {
    const a = hPlay(n, fd, rate, false)
    seq(d, (t) => capture(label, a.getClip().name, Math.min(t * rate, a.getClip().duration)))
  }
  window.sequence = () => {
    // 逐格取樣會把片段設為單次，演出前還原遊戲的預設循環。
    heroMix.stopAllAction()
    for (const key of Object.keys(MHJ)) {
      const a = heroActs[key]
      a.reset().setLoop(T.LoopRepeat, Infinity)
      a.clampWhenFinished = false
      a.timeScale = 1
    }
    if (window.qaSkills) {
      group('I')
      for (const [label, old, next, cast, hit] of [
        ['審判之劍', 'MH_JUMP', 'MH_JUDGE', 1, 0.45],
        ['收割揮擊', 'MH_SPIN', 'MH_REAP', 0.9, 0.35],
      ]) {
        for (const name of [old, next]) {
          idle(0.3)
          hHold(name, 0, 0.06)
          const duration = heroActs[name].getClip().duration
          // #81 的 stepCast 以 t < at 為位移條件，命中之後只播餘段八成。
          const ease = (u) => u * u * (3 - 2 * u)
          let t = 0
          seq(cast, () => {
            t += dt
            const time = t <= hit ? t : hit + ((t - hit) / (cast - hit)) * (duration - hit) * 0.8
            if (old === 'MH_JUMP' && t < hit) hero.position.z += 6 * (ease(t / hit) - ease((t - dt) / hit))
            hHold(name, time)
            capture(
              (name === old ? '原' : '新') + ' ' + label + (t >= hit && t - dt < hit ? ' 判定' : ''),
              name,
              time,
              true,
            )
          })
          idle(0.35)
        }
      }
      return logs
    }
    group('A')
    for (const [n, v, d] of [
      ['Idle', 0, 0.85],
      ['MH_WALK', 1.21, 2.1],
      ['MH_RUN', 4.08, 1.9],
      ['Sword_Idle', 0, 0.65],
      ['MH_WALK', 1.21, 1.4],
      ['Idle', 0, 0.6],
    ]) {
      const turn = n === 'MH_WALK' && hero.position.z > 5
      seq(d, (t) => {
        const previous = heroActs[heroCur]
        heroPlay(n, 1)
        if (sex === 'f') contactModule?.matchPhase(previous, heroActs[n])
        if (turn) hero.rotation.y = Math.PI * SS(0, 0.68, t)
        hero.position.x += Math.sin(hero.rotation.y) * v * dt
        hero.position.z += Math.cos(hero.rotation.y) * v * dt
        const a = heroActs[n]
        capture(
          turn ? '轉身' : v ? v + ' m/s' : '待機',
          a.getClip().name,
          (a.time + dt) % a.getClip().duration,
        )
      })
    }
    group('B')
    idle(0.3)
    for (const q of 'ABC') {
      combo(q)
      M1H.light.forEach((a, i) => attack(a, i < 2))
      idle(0.67)
    }
    combo('A')
    group('C')
    idle(0.3)
    seq(M1H.heavy.full, (t) => {
      const k = Math.min(1, t / M1H.heavy.full),
        u = HCLIP.MH_HV * (0.25 + 0.25 * k) + Math.sin(t * 30) * 0.008 * k
      splitPose('U_Chop', u, 0.1)
      capture('蓄力', 'MH_HV + MH_BLOCK', u)
    })
    attack(M1H.heavy, false, true)
    idle(0.65)
    attack(M1H.b)
    idle(0.65)
    group('D')
    idle(0.3)
    for (const kind of ['roll', 'back', 'step', 'right']) {
      const g = DODGES[kind] || DODGES.step,
        n = kind === 'right' ? 'Dodge_Right' : g.clip
      const a = hPlay(n, 0.05, (heroActs[n].getClip().duration / g.dur) * (kind === 'roll' ? 1 : 0.85))
      // 攝影棚與實機使用同一條路程曲線，首格的前一時刻不得小於零。
      const travel = dodgeTravel(kind)
      const e = (t) => travel(Math.min(1, Math.max(0, t / g.dur)))
      seq(g.dur, (t) => {
        const s = g.dist * (e(t) - e(t - dt))
        if (kind === 'roll' || kind === 'back') hero.position.z += kind === 'roll' ? s : -s
        else hero.position.x += kind === 'step' ? s : -s
        capture(g.name, a.getClip().name, t * a.timeScale)
      })
      idle(0.58)
    }
    group('E')
    idle(0.3)
    function guard(d) {
      seq(d, (t) => {
        splitPose('U_Block', undefined, 0.08)
        capture('格擋', 'MH_BLOCK', t)
      })
    }
    guard(0.95)
    once('Sword_BlockHit', 0.3, '格擋受擊')
    guard(0.5)
    splitOff()
    idle()
    once('Hit_Light', 0.3, '輕受擊')
    idle(0.6)
    once('Hit_Heavy', 0.62, '重受擊')
    idle(0.62)
    once('Death_A', 3.55, '死亡', 0.08)
    group('F')
    idle(0.35)
    const ground = 0
    P.y = ground
    P.onG = false
    P.vy = JV0
    JMP = { st: 'air', a: 0, t: 0 }
    jumpPose(0)
    seq(0.85, () => {
      if (!P.onG) {
        P.vy -= JG * dt
        P.y += P.vy * dt
        if (P.y <= ground) {
          P.y = ground
          P.onG = true
          P.vy = 0
        }
      }
      hero.position.y = P.y - ground
      jumpPose(dt)
      capture('跳躍', heroCur, heroActs[heroCur].time)
    })
    idle(0.65)
    attack(M1H.sprint)
    idle(0.6)
    group('G')
    idle(0.35)
    for (const a of [M1H.a2, M1H.back, M1H.dodge]) {
      attack(a)
      idle(0.68)
    }
    return logs
  }
  window.drawQA = (k, i, alt) => {
    const f = movies[k][i]
    hero.position.set(f.x, f.y, f.z + (alt ? f.follow : 0))
    hero.rotation.y = f.yaw
    hip.position.copy(f.hip)
    heroRoot.position.copy(f.modelPosition)
    bones.forEach((b, j) => b.quaternion.copy(f.q[j]))
    hero.updateMatrixWorld(true)
    ccTick(dt)
    return stage.draw(
      (sex === 'm' ? '男' : '女') + '體 ' + k + '  ' + (alt ? '跟腳 B 版' : '遊戲位移') + '  ' + f.label,
      f.name +
        '   片段 ' +
        f.t.toFixed(3) +
        ' s     X ' +
        f.x.toFixed(2) +
        ' m    Z ' +
        hero.position.z.toFixed(2) +
        ' m',
      i / 60,
      k === 'F' || k === 'I' ? 1.2 : 0.99,
      k === 'F' || k === 'I' ? 0.98 : 1.12,
    )
  }
  window.fit = fit
  window.measure = () => {
    const out = {}
    for (const name in selected) {
      heroMix.stopAllAction()
      const frames = (out[name] = []),
        d = MHJ[name].duration
      for (let i = 0; i <= Math.round(d * 30); i++) {
        place(name, Math.min(d, i / 30))
        const y = skinPose()
        frames.push([y, ...collisions()])
      }
    }
    return out
  }
  return { sex, N, feet: feet.map((f) => f.length), clips: Object.keys(MHJ).length }
}

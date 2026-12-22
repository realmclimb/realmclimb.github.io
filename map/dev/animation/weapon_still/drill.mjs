// 同一把弓在低持時弦靠外側，瞄準時弦靠內側。讓圓握把在掌中轉向，
// 讓弓梢和弦先繞過前臂，避免兩種握法直接取最短弧時把弦拉過手臂。
// 每段以片段起點為零，橫軸為 60 Hz 校樣格，縱軸為沿握把的展開角度。
// 按連續時間插值。只改鬆弦時的握向，搭弦、蓄力、放箭時使用原弓姿。
const take = [
  [39.21, 0],
  [47.21, -57],
  [60.21, -159],
  [74.21, -240],
  [97.21, -252],
  [113.21, -250],
  [120.21, -256],
  [125.21, -302],
  [131.91, -360],
]
const duck = [
  [0.0, 0],
  [3.61, 67],
  [7.61, 136],
  [12.61, 238],
  [17.61, 326],
  [20.61, 318],
  [25.61, 230],
  [32.61, 164],
  [38.61, 164],
  [44.61, 191],
  [50.61, 274],
  [58.61, 271],
  [63.61, 230],
  [68.61, 173],
  [74.61, 172],
  [82.61, 211],
  [94.61, 138],
  [111.61, 148],
  [134.61, 132],
  [156.61, 137],
  [164.61, 119],
  [166.61, 87],
  [167.61, 59],
  [168.61, 29],
  [169.61, 13],
  [171, 0],
]
const returnBow = [
  [0, 0],
  [4.61, 90],
  [10.61, 132],
  [23.61, 134],
  [51.61, 127],
  [64.61, 162],
  [86.61, 254],
  [103.61, 360],
]

function twistAt(keys, seconds) {
  const at = seconds * 60
  if (at <= keys[0][0] || at >= keys[keys.length - 1][0]) return 0
  let j = 1
  while (at > keys[j][0]) j++
  const a = keys[j - 1],
    b = keys[j]
  return ((a[1] + ((b[1] - a[1]) * (at - a[0])) / (b[0] - a[0])) * Math.PI) / 180
}
function aimTurn(t, clips) {
  return (
    twistAt(take, t - clips[1].start) ||
    twistAt(duck, t - clips[5].start) ||
    twistAt(returnBow, t - clips[8].start)
  )
}

// 校樣台直接呼叫各武器原有的演練。每次接招重疊兩段的收勢和預備，不改攻擊取樣時刻。
export function drill(T, model, kind, rows, props, rig, play, finish) {
  const bow = kind === 'bo',
    staff = kind === 'st'
  const steps = [
    bow ? 'rack' : 'back',
    'draw',
    ...(bow ? ['quick', 'quick', 'quick'] : staff ? ['bolt', 'wave', 'fire'] : ['chain']),
    'roll',
    'hit',
    bow ? 'quick' : staff ? 'bolt' : kind === 'tw' ? 'chain' : 'cut1',
    bow ? 'sling' : 'stow',
  ]
  function overlapFor(key, i) {
    if (i === 0) return 0
    if (kind === 'gs' && (steps[i - 1] === 'draw' || key === 'stow')) return 0.135
    if (kind === 'gs' && key === 'roll') return 0.404
    if (kind === 'tw' && key === 'hit') return 0.207
    if (kind === 'sh' && key === 'stow') return 0.169
    if (i === 1) return kind === 'tw' ? 0.26 : 0.31
    if (key === 'roll') return 0.3
    if (key === 'hit') return 0.31
    if (key === 'stow' || key === 'sling') return 0.32
    return bow ? 0.2 : 0.3
  }
  const joins = []
  let sec = 0
  const clips = steps.map((key, i) => {
    const span = rows.find((r) => r[0] === key)[2]
    const release = staff && key === 'stow' ? 0.19 : 0
    const duration = i === 0 ? (span * 2) / 3 : span + release
    const overlap = overlapFor(key, i)
    const start = sec - overlap
    if (i) joins.push({ from: steps[i - 1], to: key, start, end: sec })
    sec = start + duration
    return { key, start, duration, overlap, release }
  })
  const label = '連續演練・走／拔／連攻／閃／受擊／再攻／收'
  rows.push(['drill', label, sec])
  const { hero, root, bones } = model
  const nodes = [
    hero,
    root,
    ...Object.values(bones),
    ...Object.values(props).filter((o) => !bow || o !== props.arrow),
  ].map((o) => ({
    o,
    p: o.position.clone(),
    q: o.quaternion.clone(),
    s: o.scale.clone(),
  }))
  // 插值手腕的世界旋轉與掌心握點。武器和手共用同一條軌跡，避免肘部轉動時脫把。
  const wrists = ['Right', 'Left'].map((side, i) => {
    const joint = bones[side + 'Hand'],
      arm = i ? rig.L : rig.R
    return {
      joint,
      arm,
      held: i
        ? (props.left ?? props.shield ?? props.bow ?? props.sword)
        : (props.staff ?? props.right ?? props.sword),
      loc: new T.Vector3(),
      rot: new T.Quaternion(),
      p: new T.Vector3(),
      q: new T.Quaternion(),
    }
  })
  const inv = new T.Quaternion()
  function relative(joint, arm, prop, pt, rot) {
    pt.copy(arm.palm).applyMatrix4(joint.matrixWorld)
    joint.getWorldQuaternion(rot)
    if (prop) {
      inv.copy(prop.quaternion).invert()
      pt.sub(prop.position).applyQuaternion(inv)
      rot.premultiply(inv)
    }
  }
  function record(a) {
    for (const x of nodes) {
      x.p.copy(x.o.position)
      x.q.copy(x.o.quaternion)
      x.s.copy(x.o.scale)
    }
    for (const item of wrists) {
      const { arm, joint, loc, rot, held } = item
      item.prop = (arm === rig.L ? a.L : a.R) > 0.999 ? held : null
      relative(joint, arm, item.prop, loc, rot)
    }
  }
  const off = new T.Vector3(),
    locGrip = new T.Vector3()
  const grip = new T.Quaternion(),
    heldRoll = new T.Quaternion()
  const staffGuide = new T.Quaternion(-0.35, -0.48, 0.64, 0.49).normalize()
  const bowGuide = new T.Quaternion(-0.4, -0.32, -0.3, 0.5).normalize()
  function blend(w, opening, closing, drawing, bowTurn) {
    for (const { arm, joint, prop, loc, rot, p, q } of wrists) {
      relative(joint, arm, prop, p, q)
      p.lerp(loc, 1 - w)
      if (drawing && staff && arm === rig.R) {
        // 空手與反握差近半圈，固定從掌心向外的一側轉入。
        if (w < 0.5) q.copy(rot).slerp(staffGuide, w * 2)
        else q.slerp(staffGuide, 2 * (1 - w))
        p.x -= 0.13 * Math.sin(Math.PI * w)
        p.z += 0.15 * Math.sin(Math.PI * w)
      } else q.slerp(rot, 1 - w)
    }
    for (const { o, p, q, s } of nodes) {
      o.position.lerp(p, 1 - w)
      o.quaternion.slerp(q, 1 - w)
      o.scale.lerp(s, 1 - w)
    }
    // 箭是每次快射新取的投射物，不能從上一支飛出的座標反插回手。
    // 在弓弦放鬆時才混接，弦兩端從當前弓梢重建。
    if (bowTurn) {
      const spread = Math.sin(Math.PI * w)
      if (bowTurn === 'draw') {
        // 從背帶取弓時先把弓送離膝蓋，再轉正弓臂。
        props.bow.position.addScaledVector(off.set(-0.04, 0, 0.14), spread)
        props.bow.quaternion.premultiply(grip.setFromAxisAngle(off.set(0, 0, 1), -0.2 * spread))
        props.bow.quaternion.premultiply(grip.setFromAxisAngle(off.set(1, 0, 0), 0.04 * spread))
        props.bow.quaternion.premultiply(grip.setFromAxisAngle(off.set(0, 1, 0), 0.31 * spread))
      } else {
        // 翻身、受擊與收弓從身側轉入，避開披肩。
        props.bow.position.addScaledVector(off.set(0.02, 0.045, 0.085), spread)
        props.bow.quaternion.slerp(bowGuide, spread)
      }
    }
    hero.updateMatrixWorld(true)
    for (const { arm, p, q, prop } of wrists) {
      if (prop) {
        p.applyQuaternion(prop.quaternion).add(prop.position)
        q.premultiply(prop.quaternion)
      }
      if (arm === rig.L && (opening || closing)) {
        // 長劍左掌先沿柄面展指，離柄後才接翻身的護頭姿勢。
        const lock = opening ? 1 - w : w
        const amount = T.MathUtils.smoothstep(lock, 0.56, 1)
        const follow = T.MathUtils.smoothstep(lock, 0.025, 0.61)
        const blade = props.sword
        grip.copy(blade.quaternion).multiply(heldRoll)
        q.slerp(grip, follow)
        locGrip
          .copy(blade.position)
          .addScaledVector(off.set(0, 0, 1).applyQuaternion(blade.quaternion), -0.139)
        locGrip.addScaledVector(off.set(-1, 0, 0).applyQuaternion(grip), 0.095 * (1 - amount))
        p.lerp(locGrip, follow)
      }
      arm.prepare()
      arm.reach(p, q)
      if (bow && prop === props.bow) {
        off.copy(p)
        arm.shorten(p)
        prop.position.add(p).sub(off)
        arm.reach(p, q)
      }
      arm.solve(
        prop || (staff && drawing && arm === rig.R) || (arm === rig.L && (opening || closing))
          ? 1
          : T.MathUtils.smoothstep(Math.min(w, 1 - w), 0, 0.21),
        0,
        0.18,
      )
    }
  }
  function sample(t, dt, read) {
    let i = clips.length - 1
    while (i > 0 && t < clips[i].start) i--
    const part = clips[i],
      local = t - part.start
    const fade = i > 0 && local < part.overlap
    let a
    if (fade) {
      const prev = clips[i - 1]
      const src =
        kind === 'gs' && prev.key === 'roll' ? Math.min(t - prev.start, prev.duration - 0.31) : t - prev.start
      a = play(prev.key, src, dt, false)
      record(a)
    }
    // 前一刀已提供預備姿勢，左掌在整段交疊時間內鬆開，避免對空手二次解握。
    const next =
      part.key === 'draw' && staff
        ? Math.max(0.222, local)
        : part.key === 'roll' && kind === 'gs'
          ? Math.max(0.256, local)
          : local
    // 法杖掛穩才放慢鬆手翻腕，前面的施法與交疊時刻都不移動。
    let at = next
    if (part.release) {
      const start = part.duration - part.release - 0.36
      if (local > start) {
        const t = (local - start) / (0.36 + part.release)
        at -= part.release * t * t * (2 - t)
      }
    }
    const turn = bow ? aimTurn(t, clips) : 0
    const out = play(part.key, at, dt, read && !fade && !turn)
    if (fade) {
      const w = T.MathUtils.smoothstep(local, 0, part.overlap)
      for (const item of wrists) {
        if (item.prop && (item.arm === rig.L ? out.L : out.R) < 0.999) {
          const prev = nodes.find((n) => n.o === item.prop)
          if (item.arm === rig.L) heldRoll.copy(item.rot)
          item.loc.applyQuaternion(prev.q).add(prev.p)
          item.rot.premultiply(prev.q)
          item.prop = null
        }
      }
      const opening = kind === 'gs' && part.key === 'roll'
      const closing = kind === 'gs' && part.key === 'hit'
      if (closing) {
        bones.LeftHand.getWorldQuaternion(heldRoll)
        heldRoll.premultiply(inv.copy(props.sword.quaternion).invert())
      }
      const reload = bow && part.key === 'quick'
      // 混接時右手從鬆掌收指，尾槽沿射線讓出中指的空間，拉滿前貼回弦。
      if (reload)
        props.arrow.position.z +=
          0.025 * T.MathUtils.smoothstep(w, 0, 0.68) * (1 - T.MathUtils.smoothstep(w, 0.87, 1))
      const previous = clips[i - 1].key
      const bowTurn = bow && reload !== (previous === 'quick') ? previous : null
      blend(w, opening, closing, part.key === 'draw', bowTurn)
      out.L = T.MathUtils.lerp(a.L, out.L, w)
      if (opening || closing) out.L = T.MathUtils.smoothstep(opening ? 1 - w : w, 0.56, 1)
      out.R = T.MathUtils.lerp(a.R, out.R, w)
    }
    // 只在混接前後的鬆弦區轉握。弓梢、弦線、手指貼合與量測必須用同一格。
    if (turn) props.bow.rotateY(turn)
    if (fade || turn) out.stats = finish(out.L, out.R, read)
    out.clip = part.key
    out.key = 'drill'
    out.label = label
    out.u = t / sec
    out.sec = sec
    return out
  }
  return { sample, joins, clips }
}

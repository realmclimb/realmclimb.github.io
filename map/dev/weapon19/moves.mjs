import { shoulderTrial } from './shoulder.mjs'
import { stride } from './stride.mjs'
import { attacks, attackBody, attackGrip, attackTurn } from './strike.mjs'
import { createGripRig, smooth, SHIELD } from './rig.mjs'
import { heroContacts } from '../animation/hero_contact.mjs'

// 動作長度只供預覽。循環取完整週期，受擊、翻身等一次性片段前後混回持劍。
export const moves = [
  ['idle', '待機', 'IDLE', 3.4, 2],
  ['walk', '走路', 'WALK', 3.1, 3],
  ['run', '跑步', 'RUN', 2.7, 4],
  ['sprint', '衝刺', 'RUN', 2.45, 5],
  ['jump', '跳躍', 'JUMP_START', 2.1],
  ['hit', '受擊', 'HITL', 1.65],
  ['down', '倒下', 'DEAD', 3.4],
  ['roll', '翻滾閃避', 'ROLL', 1.7],
  ['guard', '格擋', 'BLOCK', 2.4],
  ['parry', '格擋成功', 'BLOCKHIT', 2],
  ['draw', '拔劍', 'DRAW', 2],
  ['stow', '收劍', 'SHEATHE', 2],
  ['back', '背負行走', 'WALK', 3.1, 3],
  ['backrun', '背負跑步', 'RUN', 2.7, 4],
  ...attacks,
]
// 時刻、右手相對肩心的位置、劍尖方向、掌心向前的程度。拔劍先側抽，再繞過右肩。
const rack = [
  [0, -0.217, 0.13, -0.254, 0.69, -0.71, -0.17, 0.86],
  [0.26, -0.217, 0.13, -0.254, 0.69, -0.71, -0.17, 0.86],
  [0.37, -0.285, 0.18, -0.24, 0.21, -0.72, -0.82, 0.82],
  [0.49, -0.392, 0.14, -0.095, -0.76, -0.33, -0.8, 0.64],
  [0.61, -0.425, 0.01, 0.1, -1, 0.27, 0.04, 0.45],
  [0.74, -0.235, -0.081, 0.292, -0.65, 0.65, 0.56, 0.67],
  [1, -0.047, -0.14, 0.352, -0.41, 0.62, 0.83, 0.68],
]
const roll = [
  [0, -0.05, -0.14, 0.34, -0.39, 0.62, 0.8, 0.68],
  [0.2, -0.31, -0.12, 0.226, -0.77, 0.1, 0.88, 0.36],
  [0.39, -0.42, 0.035, 0.14, -0.79, 0.025, 0.83, 0.26],
  [0.57, -0.419, 0.1, 0.04, -0.86, 0.028, 0.69, 0.31],
  [0.72, -0.37, 0.05, 0.24, -0.67, 0.06, 0.87, 0.31],
  [0.87, -0.2, -0.05, 0.304, -0.68, 0.25, 0.89, 0.54],
  [1, -0.05, -0.14, 0.34, -0.39, 0.62, 0.8, 0.68],
]
export function curve(keys, t, out) {
  let i = 1
  while (i < keys.length - 1 && keys[i][0] < t) i++
  const a = keys[i - 1],
    b = keys[i],
    c = keys[i + 1] || b,
    d = keys[i - 2] || a
  const u = Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))),
    s = u * u * (3 - 2 * u)
  for (let k = 1; k < b.length; k++) {
    const l = d === a ? 0 : ((b[k] - d[k]) * (b[0] - a[0])) / (b[0] - d[0])
    const r = c === b ? 0 : ((c[k] - a[k]) * (b[0] - a[0])) / (c[0] - a[0])
    out[k - 1] = a[k] + (b[k] - a[k]) * s + u * (1 - u) * ((1 - u) * l - u * r)
  }
}
// 兩種武器在預覽頁各自擁有節拍，不更動戰鬥表。
export const isAttack = (row) => attacks.includes(row)
export function playTime(row, dual) {
  return row[3] * (dual || !attacks.includes(row) || row[0] === 'bash' ? 1 : 0.74)
}
export function createPlayer(T, model, shoulder = false) {
  const { actions, bones, root, hero, mix, X } = model,
    rig = createGripRig(T, model)
  const contact = heroContacts(T, hero, root, model.sex, null)
  const settle = groundSupport(T, model)
  const iq = new T.Quaternion(),
    V = T.Vector3,
    p = { point: new V(), dir: new V(), shield: new V() },
    v = new V(),
    buf = new Float64Array(12)
  const arms = [
    'LeftShoulder',
    'RightShoulder',
    'RightArm',
    'LeftArm',
    'RightForeArm',
    'LeftForeArm',
    'LeftHand',
    'RightHand',
    'Spine1',
    'Spine2',
  ].map((k) => ({ bone: bones[k], original: bones[k].quaternion.clone() }))
  const bind = arms.map((a) => a.original.clone())
  const all = Object.values(actions)
  function sample(k, f, wt = 1) {
    const a = actions[k]
    if (!a.isRunning()) a.reset().play()
    a.time = Math.min(0.999999, Math.max(0, f)) * a.getClip().duration
    a.setEffectiveWeight(wt)
  }
  const legs = stride(T, model, curve, smooth, settle)
  const changed = [
    bones.Hips,
    bones.Spine,
    ...['Left', 'Right'].flatMap((side) => ['UpLeg', 'Leg', 'Foot', 'ToeBase'].map((n) => bones[side + n])),
  ].filter(Boolean)
  const sampled = changed.map((o) => o.quaternion.clone())
  const trial = shoulder ? shoulderTrial(T, model, curve, smooth, p, play, moves, rig) : null
  let standing = false
  let prev = ''
  function play(row, dual, t, dt = 1 / 60, stage = false) {
    const [id, , clip, duration, cycles] = row,
      strike = attacks.includes(row),
      u = Math.min(1, t / playTime(row, dual))
    if (prev !== id || !t) {
      contact.reset()
      prev = id
    }
    const plant = dual && (id === 'chain' || id === 'cleave')
    for (let i = 0; i < changed.length; i++) changed[i].quaternion.copy(sampled[i])
    for (const a of arms) a.bone.quaternion.copy(a.original)
    for (const a of all) if (a.isRunning()) a.setEffectiveWeight(0)
    const phase = cycles ? (u * cycles) % 1 : u,
      h = phase * Math.PI * 2
    const sway = Math.sin(h),
      pulse = Math.cos(h * 2 - 0.4)
    const stow = id === 'stow',
      back = id === 'back' || id === 'backrun',
      draw = id === 'draw' || stow,
      rolls = id === 'roll',
      down = id === 'down',
      jump = id === 'jump'
    const guard = id === 'guard' || id === 'parry',
      g = smooth(0.05, 0.26, u) * (1 - smooth(0.71, 0.96, u))
    const arrival = draw ? (stow ? 1 - u : u) : back ? 0 : 1
    const k = smooth(0, 0.14, u) * (down ? 1 : 1 - smooth(0.78, 1, u))
    let flight = 0
    if (plant && !standing) {
      root.position.setScalar(0)
      sample('IDLE', 0)
      mix.update(0)
      const soles = [Infinity, Infinity]
      settle(0, soles)
      legs.lock(soles)
      standing = true
      actions.IDLE.setEffectiveWeight(0)
    }
    if (strike) {
      attackBody(id, u, sample, smooth)
    } else if (cycles) {
      sample(clip, phase, id === 'idle' ? 0.6 : 1)
      if (id === 'idle') sample('IDLE0', phase, 0.4)
    } else if (draw) {
      const w = smooth(0.02, stow ? 0.37 : 0.16, u) * (1 - smooth(stow ? 0.85 : 0.62, 1, u))
      sample(clip, u, w)
      sample('IDLE0', u, (1 - w) * (1 - arrival))
      sample('IDLE', u, (1 - w) * arrival)
    } else if (jump) {
      const a = smooth(0.19, 0.28, u),
        d = smooth(0.49, 0.685, u)
      sample('IDLE', u, 1 - k)
      sample('JUMP_START', u / 0.25, k * (1 - a))
      sample('JUMP_AIR', (u - 0.21) / 0.44, k * (a - d))
      sample('JUMP_LAND', (u - 0.528) / 0.472, k * d)
      const progress = Math.min(1, Math.max(0, (u - 0.215) / 0.4))
      flight = Math.sin(Math.PI * progress)
    } else {
      sample('IDLE', u, 1 - k)
      sample(
        clip,
        rolls ? (u - 0.08) / 0.82 : down ? (u - 0.05) / 0.86 : id === 'parry' ? (u - 0.29) / 0.67 : u,
        k,
      )
    }
    mix.update(0)
    for (const a of arms) a.original.copy(a.bone.quaternion)
    root.position.setScalar(0)
    for (let i = 0; i < changed.length; i++) sampled[i].copy(changed[i].quaternion)
    if (plant) legs.apply(id, u, trial)
    if (strike && id !== 'bash') {
      // 攻擊片段的前臂原本隨單手刀扭轉，解肘前回到一致的骨軸，避免跨過反向時翻轉。
      const follow = smooth(0.01, 0.11, u) * (1 - smooth(0.86, 0.99, u))
      for (let i = 0; i < 6; i++) arms[i].bone.quaternion.slerp(bind[i], follow)
      // 單手劍的預備姿勢習慣側身。按刀弧轉胸，讓遠手也能伸到握把。
      hero.updateMatrixWorld(true)
      const a = bones.RightArm.matrixWorld.elements,
        b = bones.LeftArm.matrixWorld.elements
      const angle = Math.atan2(a[14] - b[14], b[12] - a[12])
      const torso = bones.Spine
      const target = attackTurn(id, u, dual, curve, buf)
      const weight = smooth(0, 0.156, u) * (1 - smooth(0.875, 1, u))
      torso.rotateOnAxis(
        v.set(0, 1, 0).applyQuaternion(torso.getWorldQuaternion(iq).invert()),
        weight * (target - angle),
      )
    }
    if (dual && (strike || jump || id === 'hit' || id === 'walk' || guard || draw)) {
      // 收肩跟著劍柄往前，屈體時保留柄尾與腹部的空間。
      hero.updateMatrixWorld(true)
      for (const s of [-1, 1]) {
        const arm = s === 1 ? bones.LeftShoulder : bones.RightShoulder
        arm.rotateOnAxis(
          v.set(0, 1, 0).applyQuaternion(arm.getWorldQuaternion(iq).invert()),
          -s *
            (strike
              ? 0.88 * smooth(0, 0.127, u) * (1 - smooth(0.89, 1, u))
              : id === 'walk'
                ? 0.22
                : draw
                  ? 0.46 * smooth(0.53, 0.65, arrival) * (1 - smooth(0.82, 1, arrival))
                  : jump
                    ? 0.78
                    : 0.64 * k),
        )
      }
    }
    if (dual && id === 'hit' && model.sex === 'f') {
      const tilt = smooth(0.11, 0.211, u) * (1 - smooth(0.28, 0.44, u))
      const neck = bones.Neck
      neck.rotateOnAxis(v.set(1, 0, 0).applyQuaternion(neck.getWorldQuaternion(iq).invert()), -0.22 * tilt)
    }
    if (id === 'sprint') bones.Spine1.rotateX(0.18)
    if (id === 'walk' || id === 'run' || id === 'sprint') bones.Spine2.rotateY(-0.19 + 0.058 * sway)
    if (guard) bones.Spine1.rotateX(0.14 * g)
    if (id === 'dash' || id === 'pierce') {
      const drive = smooth(0.18, 0.54, u) * (1 - smooth(0.646, 0.928, u))
      bones.Spine1.rotateX((id === 'dash' ? 0.32 : 0.19) * drive)
      root.position.z += (id === 'dash' ? 0.51 : 0.16) * (smooth(0.25, 0.546, u) - 0.5)
    }
    if (id === 'fire') {
      bones.Spine1.rotateY(
        -0.32 * smooth(0.095, 0.4, u) + 0.58 * smooth(0.43, 0.568, u) - 0.26 * smooth(0.628, 0.931, u),
      )
    }
    X.tick(dt)
    if (!plant) contact.update(dt, 'MH_' + clip, true, false)
    if (!cycles || id === 'idle') settle(plant ? 1 : down ? smooth(0.68, 0.76, u) : 0)
    root.position.y += 0.55 * flight
    p.carry = 0
    p.reachEase = 0
    p.leftRoll = -0.78
    p.outward = 0
    p.cast = 0
    p.throw = 0
    p.twist = 0
    p.dual = dual
    p.right = 1
    p.close = 1
    p.left = 1
    p.flare = 0
    p.front = 0.68
    p.edge = 0.45
    const hand = p.point,
      axis = p.dir,
      shield = p.shield
    hand.set(-0.047 + 0.014 * sway, -0.14 + 0.016 * Math.cos(h), 0.352)
    axis.set(-0.41 + 0.035 * sway, 0.62 + 0.035 * Math.cos(h), 0.83)
    shield.set(0.317, -0.163, 0.164)
    p.turn = 1.04
    p.lift = -0.06
    p.bank = 0.05
    if (!dual) {
      hand.set(-0.295, -0.218, 0.21)
      axis.set(-0.48, -0.32 + 0.065 * sway, 1)
      p.front = 0.18
    }
    if (id === 'walk' || id === 'run' || id === 'sprint') {
      const run = id !== 'walk',
        fast = id === 'sprint'
      hand.x += 0.038 * sway
      hand.y += 0.021 * pulse + (run ? -0.024 : 0)
      hand.z += 0.02 * Math.sin(h + 0.5)
      if (dual) axis.set(-0.67 + 0.12 * sway, (fast ? 0.56 : run ? 0.556 : 0.54) + 0.09 * pulse, 1)
      else axis.set(-0.55 + 0.08 * sway, -0.33 + 0.16 * pulse + 0.19 * sway, 1)
      if (dual && run) {
        hand.y += 0.026
        hand.z += 0.043
        p.front = 0.5
      }
      if (dual && !run) {
        hand.z += 0.052
        axis.y += 0.055
        if (model.sex === 'm') p.twist -= 0.165
      }
      if (!dual) {
        p.twist = 0.26
        if (!run && model.sex === 'f') p.flare = 0.37
        axis.x -= 0.061
      }
      shield.z += 0.074 * sway
      shield.y += 0.023 * pulse
      p.bank += 0.08 * sway
      if (run) {
        shield.z += 0.084
        p.turn -= 0.34
      }
    }
    if (jump) {
      axis.x -= 0.21 * smooth(0.06, 0.18, u) * (1 - smooth(0.46, 0.58, u))
      axis.y += 0.087 + 0.14 * flight
      hand.x -= 0.071 * flight
      hand.y += 0.025 * flight - 0.126 * smooth(0.54, 0.66, u) * (1 - smooth(0.78, 0.98, u))
      hand.z += 0.099
      axis.x -= 0.19 * smooth(0.18, 0.22, u) * (1 - smooth(0.285, 0.345, u))
      if (dual) axis.y -= 0.38 * smooth(0.54, 0.66, u) * (1 - smooth(0.78, 0.98, u))
      axis.z += 0.23
      p.edge -= 0.59 * smooth(0.5, 0.66, u) * (1 - smooth(0.78, 0.98, u))
      if (dual) {
        p.front = 0.54
        axis.y += 0.14
        axis.x += 0.12
      }
      shield.x += 0.071 * flight
      shield.y += 0.08 * flight
    }
    if (id === 'hit') {
      const force = smooth(0.04, 0.21, u) * (1 - smooth(0.22, 0.86, u))
      hand.x -= 0.067 * force
      hand.y -= 0.062 * force
      axis.x -= 0.34 * force
      axis.y -= 0.053 * force
      hand.z += 0.079 * force + 0.063
      if (dual && model.sex === 'f') {
        // 女角受擊縮身時先抬起柄尾，讓左前臂、腹部和髮尾避開劍。
        hand.x -= 0.02
        hand.y -= 0.03
        hand.z += 0.08 + 0.045 * smooth(0.06, 0.17, u) * (1 - smooth(0.76, 0.92, u))
        axis.y += 0.12
      }
      p.edge -= 0.85 * force
      shield.x += 0.1 * force
      p.turn += 0.32 * force
    }
    if (guard) {
      const impact = id === 'parry' ? smooth(0.28, 0.356, u) * (1 - smooth(0.356, 0.64, u)) : 0
      hand.lerp(v.set(dual ? -0.065 : -0.34, dual ? -0.062 : -0.24, dual ? 0.383 : 0.17), g)
      axis.lerp(v.set(dual ? -0.66 : -0.83, 0.68, dual ? 0.68 : 0.8), g)
      if (dual) hand.z += 0.036 * g
      hand.z -= 0.02 * impact
      hand.y -= 0.11 * impact
      axis.y += 0.12 * impact
      p.front += ((dual ? 0.87 : 0.8) - p.front) * g
      shield.lerp(v.set(0.081, -0.02, 0.4), g)
      shield.z -= 0.022 * impact
      shield.y -= 0.02 * impact
      p.edge -= 0.65 * g
      p.turn -= 0.89 * g
      p.lift -= 0.045 * g + 0.045 * impact
      p.bank -= 0.18 * g
    }
    if (draw || back) {
      curve(rack, arrival, buf)
      hand.fromArray(buf)
      axis.fromArray(buf, 3)
      p.front = buf[6]
      if (dual || id === 'backrun') {
        // 跑步後腳抬高，短劍也用同一高位掛點。背架上抬並向外斜，拔收沿用同一端點。
        const pack = 1 - smooth(0.26, 0.46, arrival)
        hand.y += 0.064 * pack
        hand.z -= 0.063 * pack
        axis.lerp(v.set(0.805, -0.566, -0.205), pack)
      }
      if (dual && model.sex === 'f')
        hand.z += 0.042 * smooth(0.46, 0.566, arrival) * (1 - smooth(0.63, 0.72, arrival))
      hand.x -= 0.115 * smooth(0.31, 0.46, arrival) * (1 - smooth(0.52, 0.72, arrival))
      p.twist = 2.15 * (1 - smooth(0.29, 0.7, arrival))
      p.right = smooth(0.065, 0.253, arrival)
      p.close = smooth(0.182, 0.26, arrival)
      p.left = smooth(0.7, 0.93, arrival)
      hand.z += 0.063 * smooth(0.53, 0.68, arrival)
      p.edge = -0.04 + 0.49 * smooth(0.3, 0.95, arrival)
      if (!dual) {
        const settle = smooth(0.66, 1, arrival)
        hand.lerp(v.set(-0.295, -0.218, 0.21), settle)
        axis.lerp(v.set(-0.48, -0.32, 1), settle)
        p.front -= 0.5 * settle
      }
    }
    if (rolls) {
      curve(roll, u, buf)
      hand.fromArray(buf)
      axis.fromArray(buf, 3)
      p.front = buf[6]
      const dash = smooth(0.045, 0.22, u) * (1 - smooth(0.75, 0.97, u))
      p.left = 1 - smooth(0.006, 0.16, u) * (1 - smooth(0.851, 0.938, u))
      shield.lerp(v.set(0.47, 0.1, 0.11), dash)
      p.turn += 0.46 * dash
      shield.x += 0.08 * (1 - smooth(0.16, 0.27, u))
      if (dual) hand.y += 0.013 * (1 - dash)
      hand.x -= 0.077 * dash
      hand.z += 0.075 * dash
      axis.y += 0.27 * smooth(0.71, 0.8, u) * (1 - smooth(0.84, 0.91, u))
      hand.z += 0.084 * smooth(0.55, 0.69, u) * (1 - smooth(0.83, 0.94, u))
      p.twist = -1.52 * dash
      axis.x += 0.85 * dash - 0.265 * smooth(0.51, 0.62, u) * (1 - smooth(0.74, 0.85, u))
      shield.z += 0.18 * smooth(0.33, 0.5, u) * (1 - smooth(0.66, 0.8, u))
      shield.y += 0.06 * dash
      if (dual) {
        // 倒立前轉劍向後，起身時先移開護手，再把刀刃繞回前方。
        const fold = smooth(0.113, 0.296, u) * (1 - smooth(0.709, 0.897, u))
        const arc = Math.sin(Math.PI * fold)
        hand.lerp(v.set(-0.512, 0.069, 0.273), fold)
        hand.x -= 0.108 * arc
        axis.lerp(v.set(-0.042, 0.227, -1), fold)
        axis.x -= 0.88 * arc
        axis.y += 1.01 * arc
        p.edge += 0.93 * fold
        p.front = 0.33
        p.twist += 1.41 * fold
        const arcOut = smooth(0.69, 0.744, u) * (1 - smooth(0.774, 0.814, u))
        const inside = smooth(0.284, 0.39, u) * (1 - smooth(0.512, 0.634, u))
        hand.x += 0.067 * inside
        axis.x += 0.067 * inside
        axis.y += 0.21 * inside
        hand.x -= 0.082 * arcOut
        p.edge -= 0.32 * arcOut
        p.edge += 0.19 * fold
      }
      if (!dual) {
        p.edge += 0.62 * dash
        hand.lerp(v.set(-0.295, -0.218, 0.21), 1 - dash)
        axis.lerp(v.set(-0.48, -0.32, 1), 1 - dash)
        p.front = 0.2
      }
    }
    if (down) {
      const loose = smooth(0.22, 0.85, u)
      hand.lerp(v.set(-0.353, -0.177, 0.138), loose)
      axis.lerp(v.set(-0.67, -0.031, 0.92), loose)
      hand.z += 0.108 * smooth(0.08, 0.17, u) * (1 - smooth(0.58, 0.69, u))
      p.left = 1 - smooth(0.01, 0.105, u)
      const toss = smooth(0.015, 0.115, u) * (1 - smooth(0.41, 0.7, u))
      if (dual) {
        hand.x -= 0.323 * toss
        if (model.sex === 'm') hand.y -= 0.029 * toss
        axis.x += 0.37 * toss
        p.front -= 0.41 * toss
      }
      p.front += (0.24 - p.front) * loose
      shield.lerp(v.set(0.46, -0.07, 0.035), loose)
      p.turn += 0.49 * loose
      axis.x += 0.758 * loose
      hand.x -= 0.137 * loose
      p.twist = -2.04 * loose - (dual ? 1.33 * toss : 0)
    }
    if (strike) attackGrip(p, id, u, curve, smooth, buf)
    if (rolls || down || jump || strike) {
      hero.updateMatrixWorld(true)
      const sy = (bones.LeftArm.matrixWorld.elements[13] + bones.RightArm.matrixWorld.elements[13]) * 0.5
      hand.y = Math.max(hand.y, 0.17 - sy)
      axis.normalize()
      axis.y = Math.max(axis.y, (0.045 - sy - hand.y) / (dual ? 1.39 : 0.755))
      shield.y = Math.max(shield.y, SHIELD / 2 + 0.046 - sy)
    }
    if (dual && id === 'chain') {
      const drive = smooth(0.77, 0.814, u) * (1 - smooth(0.919, 0.963, u))
      hand.z += 0.104 * drive
      hand.y -= 0.034 * drive
      axis.x += 0.52 * drive
    }
    if (dual && id === 'cleave') hand.z += 0.038 * smooth(0.158, 0.266, u) * (1 - smooth(0.35, 0.424, u))
    if (plant) axis.z += 0.182 * smooth(0.76, 0.955, axis.y)
    if (dual && id === 'fire') {
      const rest = smooth(0.135, 0.358, u) * (1 - smooth(0.703, 0.922, u))
      hand.lerp(v.set(-0.464, -0.182, 0.291), rest)
      axis.lerp(v.set(0.48, -0.585, 0.76), rest)
      p.twist -= 1.1 * rest
    }
    // 盾心朝前時，劍柄從右前臂下方繞出，避免柄尾壓入護腕。
    if (!dual && ((!back && cycles) || guard || id === 'bash' || id === 'hit')) {
      axis.set(-0.75 + 0.048 * sway, 0.71 + 0.066 * pulse, 0.23)
      p.front = 0.64
      p.twist = -0.47
    }
    if (!dual && (rolls || id === 'cut1')) {
      const relax = rolls ? 1 - smooth(0.083, 0.23, u) : smooth(0.74, 0.937, u)
      axis.lerp(v.set(-0.75, 0.71, 0.23), relax)
      p.front += (0.64 - p.front) * relax
      p.twist += (-0.47 - p.twist) * relax
    }
    if (trial && dual) trial.pose(id, u, h, p)
    if (trial && dual && p.carry) trial.seat(p)
    if (stage) return
    rig.update(p)
    // 單手放低劍尖。按掌心實際高度回算俯角，修正握位受臂長約束產生的高度差。
    if (dual && id === 'fire' && u > 0.36 && u < 0.72) {
      const press = smooth(0.36, 0.41, u) * (1 - smooth(0.665, 0.72, u))
      for (let pass = 0; pass < 3; pass++) {
        const rise = (0.007 - rig.grip.y) / 1.404
        const a = axis.normalize()
        const lift = Math.max(-0.99, Math.min(0.99, a.y + (rise - a.y) * press))
        a.y = 0
        a.setLength(Math.sqrt(1 - lift * lift))
        a.y = lift
        rig.update(p)
      }
    }
    return rig.metrics
  }
  return { rig, play: trial ? trial.play : play, rows: trial?.rows ?? moves, setPhase: trial?.setPhase, p }
}

// 單次出招按身體底面防穿地；倒下後以衣背、頭部及腿的最低點貼地，不把騰空壓扁。
function groundSupport(T, { hero, root }) {
  const mesh = root.getObjectByName('Mesh_0'),
    { bones, boneInverses } = mesh.skeleton
  const { position, skinIndex, skinWeight } = mesh.geometry.attributes
  const points = [],
    mats = bones.map(() => new T.Matrix4()),
    world = new T.Matrix4()
  for (let i = 0; i < position.count; i++) {
    const start = i * 4
    const bone = bones[skinIndex.array[start]]
    if (!/Head|Leg|Foot|Toe|Spine|Hips/.test(bone.name)) continue
    const p = new T.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.bindMatrix)
    const sole = /Foot|Toe/.test(bone.name) ? (bone.name.includes('Left') ? 0 : 1) : -1
    points.push({ p, start, sole })
  }
  return (fall, soles) => {
    hero.updateMatrixWorld(true)
    world.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse)
    for (let i = 0; i < bones.length; i++)
      mats[i].multiplyMatrices(world, bones[i].matrixWorld).multiply(boneInverses[i])
    let low = Infinity
    for (let i = 0; i < points.length; i++) {
      let y = 0
      const { p, start } = points[i]
      for (let k = start; k < start + 4; k++) {
        const w = skinWeight.array[k]
        if (!w) continue
        const e = mats[skinIndex.array[k]].elements
        y += w * (e[1] * p.x + e[5] * p.y + e[9] * p.z + e[13])
      }
      low = Math.min(y, low)
      const sole = points[i].sole
      if (soles && sole >= 0) soles[sole] = Math.min(soles[sole], y)
    }
    // 倒下時留出肩頭和前臂蒙皮的厚度。
    if (soles) return
    const clearance = 0.002 + fall * 0.0015
    root.position.y += (clearance - low) * (low < clearance ? 1 : fall)
  }
}

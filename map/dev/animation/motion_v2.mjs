import { shorePose } from './hero_shore.mjs'
import { turningFeet } from './hero_pivot.mjs'
import { swordLinks, waterLinks } from './hero_links.mjs'
import { settling } from './hero_rework.mjs'
import { baseAction } from './hero_action.mjs'
import { living } from './hero_life.mjs'
import { armRelease } from './hero_release.mjs'
import { edgeTurn } from './blade_edge.mjs'
import { dashChest } from './hero_dash.mjs'
import { poseFinish } from './pose_finish.mjs'
import { footGuard } from './foot_guard.mjs'
import { flinch } from './flinch.mjs'
import {prepareShore} from './boss_motion.mjs'
import {bossPresence} from './boss_presence.mjs'
import { contacts } from './contact_v2.mjs'
import { createPack } from './pack_v2.mjs'
import { animal, prepareWolf } from './quadruped_v2.mjs'
import { wolfGait } from './gait_v2.mjs'
import { support } from './support_v2.mjs'
import { skinGap } from './mob_surface.mjs'

const clamp = (v, limit) => Math.max(-limit, Math.min(limit, v))
const arc = (a) => Math.atan2(Math.sin(a), Math.cos(a))
const ease = (a) => (a <= 0 ? 0 : a >= 1 ? 1 : a * a * (3 - 2 * a))
const decay = (a, b, rate, dt) => b + (a - b) * Math.exp(-rate * dt)

// 保留混合器原值和上一格顯示值。中斷動作時限制第一段角速度，限速隨時窗結束解除。
// 不重設動作，不改片段時間，命中格採用原始姿勢。
function joints(T, skin, pattern) {
  const list = skin.skeleton.bones
    .filter((b) => pattern.test(b.name))
    .map((b) => ({
      q: b.quaternion,
      pelvis: b.name.endsWith("Hips"),
      base: new T.Quaternion(),
      last: new T.Quaternion(),
    }))
  const delta = new T.Quaternion(),
    angles = new T.Euler()
  function mix(dt, influence, cap, hold = false, hipsCap = cap) {
    for (let i = 0; i < list.length; i++) {
      const j = list[i]
      j.base.copy(j.q)
      if (hold) j.q.copy(j.last)
      else if (influence > 0) {
        const d = j.q.angleTo(j.last)
        const step = (j.pelvis ? hipsCap : cap) * dt
        if (d > step) j.q.slerp(j.last, influence * (1 - step / d))
      }
      j.last.copy(j.q)
    }
  }
  function add(bone, pitch, yaw, roll) {
    if (bone) bone.quaternion.multiply(delta.setFromEuler(angles.set(pitch, yaw, roll, 'YXZ')))
  }
  function restore() {
    for (let i = 0; i < list.length; i++) list[i].q.copy(list[i].base)
  }
  function fadeOut(weight) {
    for (let i = 0; i < list.length; i++) list[i].q.slerp(list[i].base, weight)
  }
  return { mix, add, restore, fadeOut }
}

// 腿在起步後立刻承重。避免整段走跑交接期間，站姿仍占一半權重。
const moving = (n) =>
  n === 'MH_WALK' ||
  n === 'MH_RUN' ||
  n === 'Walking_Backwards' ||
  n === 'Running_Strafe_Left' ||
  n === 'Running_Strafe_Right'
function fade(from, to) {
  if (moving(to)) return moving(from) ? 0.095 : 0.068
  if (moving(from) && (to === 'Idle' || to === 'Sword_Idle')) return 0.125
  return 0.18
}

// SW1 第一刀在正前方時，短劍仍近乎直立。用肩、肘、腕分攤角差，
// 以握柄為原點依實際劍長校正接觸姿勢。只在前揮末段介入，不拉伸骨頭。
function contactArc(T, root, shoulder) {
  const elbow = root.getObjectByName('mixamorigRightForeArm')
  const hand = root.getObjectByName('mixamorigRightHand')
  const pivot = new T.Vector3(),
    tip = new T.Vector3(),
    goal = new T.Vector3()
  const a = new T.Vector3(),
    b = new T.Vector3()
  const change = new T.Quaternion(),
    inv = new T.Quaternion(),
    unit = new T.Quaternion()
  function aim(joint, cap, w) {
    joint.getWorldPosition(pivot)
    joint.parent.getWorldQuaternion(inv).invert()
    a.subVectors(tip, pivot).normalize().applyQuaternion(inv)
    b.subVectors(goal, pivot).normalize().applyQuaternion(inv)
    change.setFromUnitVectors(a, b)
    const angle = unit.angleTo(change)
    if (angle < 1e-6) return
    change.slerp(unit, 1 - w * Math.min(1, cap / angle))
    joint.quaternion.premultiply(change).normalize()
    inv.invert()
    change.premultiply(inv).multiply(inv.invert())
    tip.sub(pivot).applyQuaternion(change).add(pivot)
  }
  return (sw, u) => {
    if (!hand || !elbow || !shoulder || sw?.parent !== hand || sw.userData.pick || !sw.userData.tipY) return
    const w = ease((u - 0.74) / 0.26) * (1 - ease((u - 1.07) / 0.37))
    if (w <= 0) return
    sw.updateWorldMatrix(true, false)
    tip.set(0, sw.userData.tipY, 0).applyMatrix4(sw.matrixWorld)
    goal.set(0, 1, 1.12).applyMatrix4(root.parent.matrixWorld)
    aim(hand, 0.77, w)
    aim(elbow, 0.49, w)
    aim(shoulder, 0.52, w)
  }
}

// 單手劍：握好之後繞劍身轉，刃口朝著揮動方向。模型的劍尖朝 +y，掛上時的角度由遊戲給，這裡只加自轉
function swordEdge(T, root) {
  const turn = edgeTurn('sword'), base = new T.Quaternion(), wrote = new T.Quaternion(), seen = new T.Quaternion(), hand = new T.Quaternion(), look = new T.Quaternion(), roll = new T.Quaternion(), LONG = new T.Vector3(0, 1, 0)
  let last = null, hold = null
  return (dt, c, name, time) => {
    const o = c.sword
    if (!o?.parent || !o.visible || c.weaponFX) { last = null; return }
    const fresh = o !== last || o.parent !== hold // 換劍、換掛點
    if (fresh || Math.abs(o.quaternion.dot(wrote)) < 1 - 1e-9) base.copy(o.quaternion) // 握劍程式每格重給角度；沒重給時留著原本那個
    last = o; hold = o.parent
    hold.updateWorldMatrix(true, false)
    hold.getWorldQuaternion(hand).multiply(base)
    const angle = turn(c.atk ? name : '', time, dt, fresh, (a) => look.copy(hand).multiply(roll.setFromAxisAngle(LONG, a)).angleTo(seen))
    o.quaternion.copy(base).multiply(roll.setFromAxisAngle(LONG, angle))
    wrote.copy(o.quaternion)
    seen.copy(hand).multiply(roll)
  }
}

function player(T, root, skin, floor) {
  const sword = swordLinks(T, root), water = waterLinks(T, skin)
  const gait = turningFeet(T, root)
  let runningTurn = 0,
    travel = false
  const brake = settling(T, root, skin)
  let state, clipName, unoccupied, shore = 0
  const action = baseAction(T, root, skin)
  const followArm = armRelease(T, root)
  const sharpen = swordEdge(T, root)
  const followDash = dashChest(T, root)
  const spine = root.getObjectByName('mixamorigSpine')
  const upper = root.getObjectByName('mixamorigSpine2')
  const head = root.getObjectByName('mixamorigHead')
  const hips = root.getObjectByName('mixamorigHips')
  const spinQ = new T.Quaternion(),
    axis = new T.Vector3(),
    local = new T.Quaternion()
  const thighs = ['Left', 'Right'].map((s) => root.getObjectByName('mixamorig' + s + 'UpLeg'))
  const raw = [new T.Quaternion(), new T.Quaternion()]
  const deck = deckLegs(T, hips, thighs)
  const board = walkPlane()
  let tilt = 0, aligned = false, walking = false
  const swordArm = root.getObjectByName('mixamorigRightArm')
  const alignBlade = contactArc(T, root, swordArm)
  const pose = joints(T, skin, /Spine|Head$|Shoulder$|Arm$|Hand$|Hips$/)
  // 舊單手劍片段的急轉集中在肘腕與下肢，記錄實際顯示姿勢，跨過混合器換片的那一格。
  const swordJoints = skin.skeleton.bones.filter(b => /Arm$|Hand$|Hips$|Leg$|Foot$/.test(b.name))
    .map(b => ({q:b.quaternion, previous:b.quaternion.clone(), raw:b.quaternion.clone(), held:false, arm:/Arm$|Hand$/.test(b.name)}))
  let link = 0, unweight = 0
  const lower = joints(T, skin, /UpLeg$|Leg$|Foot$|ToeBase$/)
  const feet = support(T, skin, true)
  const rollGap = skinGap(T, skin)
  const base = new T.Vector3()
  let x,
    y,
    yaw,
    prev,
    age,
    speed = 0,
    lean = 0,
    bank = 0,
    breath = 0,
    brace = 0,
    load = 0,
    headLag = 0
  let retreat, lastStrike,
    reaction = 0,
    sink = 1,
    direction = 0,
    applied = false,
    planted = false,
    rolling = false,
    carried,
    height
  const plane = () => height
  const bankPose = shorePose(T, skin, floor)
  let canWade = false
  function reset() {
    restore()
    bankPose?.reset()
    brake?.reset()
    water.reset()
    shore = 0
    action?.reset()
    clearGround()
  }
  function clearGround() {
    prev = x = undefined
    followArm(0, null)
    sword?.reset()
    gait?.reset()
    runningTurn = 0
    followDash(0, false)
    lastStrike = null
    reaction = lean = bank = speed = brace = load = headLag = 0
    tilt = 0
    feet.reset()
  }
  function restore() {
    bankPose?.restore()
    water.restore()
    brake?.restore()
    // 混合器遇到數值沒變的骨頭不會重寫，限速改過的角度要自己還回去，不然會一直歪著。
    for (const j of swordJoints) if (j.held) { j.q.copy(j.raw); j.held = false }
    action?.restore()
    if (!applied) return
    deck.restore()
    if (aligned) {
      root.userData.strideSlope = false
      for (let i = 0; i < 2; i++) thighs[i].quaternion.copy(raw[i])
      aligned = false
    }
    lower.restore()
    pose.restore()
    root.position.copy(base)
    applied = false
  }
  function easeLinks(dt, c, on) {
    let owed = 0
    // 旋刃升空那段片段自己每格就轉 36～54 度。套上限會越追越落後，差過半圈就抄近路倒轉，四圈只剩一圈。起手和落地後照常限速
    const spinning = c.hop > 0 && c.cast?.r20?.id === 'twWhirl'
    for (const joint of swordJoints) {
      const {q,previous,raw,arm} = joint
      if (on && !(arm && c.weaponFX)) {
        raw.copy(q)
        joint.held = true
        const over = spinning && !arm ? 0 : Math.max(0, q.angleTo(previous) - dt * (arm ? 35 : 32))
        q.rotateTowards(previous, over)
        if (!arm) owed = Math.max(owed, over)
      }
      previous.copy(q)
    }
    // 腿還在追片段時，腳掌會貼著地面掃過去。身體先抬 3 公分讓腳離地換位，追上後約五格放下。
    unweight = Math.max(on ? Math.min(1, owed / .1) : 0, unweight - dt * 12)
  }
  function sample(dt, P, c, name, v, enabled, terrain) {
    canWade = enabled && !c.dead && !c.hop && !P.climb && P.onG
    shore = P.swim ? .36 : Math.max(0, shore - dt)
    if (!enabled || c.dead || P.swim || P.climb || !P.onG || c.hop) {
      if (applied || x !== undefined) clearGround()
      brake?.reset()
      action?.sample(dt, P, c, name, enabled)
      if (!action?.female) easeLinks(dt, c, enabled && c.hop && c.cast) // 震地一起手就離地，走不到下面那段
      if (enabled && P.swim && !c.dead) water.play(dt, true, name)
      else water.reset()
      return
    }
    walking = name === 'MH_WALK' || name === 'Walking_Backwards'
    const fresh = x === undefined || Math.hypot(P.X - x, P.Y - y) > 2
    if (fresh) {
      if (x !== undefined) reset()
      yaw = P.head
      speed = v
    }
    x = P.X
    y = P.Y
    applied = true
    base.copy(root.position)
    const atk = c.atk,
      cast = c.cast,
      roll = c.dodge?.kind === 'roll'
    const guard = c.guard || c.charge
    const key = atk || cast || c.dodge || c.hurt || c.charge || name
    if (key !== prev) age = fresh ? 1 : 0
    prev = key
    age += dt
    const hit = atk ? atk.hit - atk.t : cast ? cast.S.at - cast.t : 1
    const recoil = c.hurt || c.stun > 0
    const vault = atk?.code === 12 && name === 'MH_JUMP'
    const window = vault ? 0.238 : roll ? 0.08 : c.hurt ? 0.17 : c.blkT > 0 ? 0.09 : 0.145
    const weight = (1 - ease((age / window - 0.71) / 0.29)) * (atk || cast ? ease(hit / 0.065) : 1)
    // 命中當格採原片段，停頓內鎖住上身。放開後回到遊戲時鐘，絕不補算位移。
    const hold = !!(atk && atk.done && c.hs > 0 && lastStrike === atk)
    // 第一刀由待機起手，上限放低讓手先收後出；接刀已有上一刀的餘勢，維持原值。
    // 停頓結束時四肢一起接回受擊姿勢，避免上身還沒卸力、下半身先跳到下一格。
    const limit = roll ? 16 : recoil ? 12 : atk ? (atk.code === 0 ? 17 : 26) : 20
    pose.mix(dt, weight, limit, hold, roll ? 23 : recoil ? 17 : limit)
    lower.mix(dt, recoil ? weight : 0, c.sword?.parent === upper ? 16 : 13)
    retreat = c.dodge?.kind === 'back' ? c.dodge : null
    lastStrike = atk?.done ? atk : null

    // 沿前後腳跨度取下坡角。在髖關節座標內轉動兩腿，下一幀混合前還原。
    // 高架板面不跟隨板下地形。只讓 support 做下坡的水平鎖腳，避免兩次平移。
    if (name === 'MH_WALK' && floor && hips && thighs[0] && thighs[1]) {
      const x = P.X - 600, z = 550 - P.Y
      const dx = .38 * Math.sin(P.head), dz = -.38 * Math.cos(P.head)
      const pitch = (terrain ?? (Math.abs(P.y - floor(x, z)) < .01))
        ? Math.atan(Math.max(0, (floor(x - dx, z - dz) - floor(x + dx, z + dz)) / .76)) : 0
      tilt = decay(tilt, Math.min(.38, pitch), 30, dt)
      if (tilt > .0001) {
        spinQ.setFromAxisAngle(axis.set(1, 0, 0), tilt)
        local.copy(hips.quaternion).invert().multiply(spinQ).multiply(hips.quaternion)
        for (let i = 0; i < 2; i++) {
          raw[i].copy(thighs[i].quaternion)
          thighs[i].quaternion.premultiply(local)
        }
        aligned = true
        root.userData.strideSlope = true
      }
    } else tilt = 0
    // 一般轉身走最短弧，先轉頭再帶動胸口。出刀時在命中前對準，翻滾直接依蹬地方向。
    const err = arc(P.head - yaw)
    const dash = roll && c.dodge.t < 0.085
    travel = !c.weaponFX && v > 0.1 && (name === 'MH_WALK' || name === 'MH_RUN')
    // 急轉要在下一隻腳落地前完成大半換向。只改模型偏航，不改角色面向、移動或出招。
    const yawRate = travel && name === 'MH_RUN'
        ? 11 + 6 * T.MathUtils.smoothstep(Math.abs(err), 0.25, 1.25)
        : 11
    const turn = clamp(err, dt * (dash ? 38 : atk || cast ? 26 : yawRate))
    runningTurn = travel && Math.abs(err) > 0.36 ? 0.32 : Math.max(0, runningTurn - dt)
    yaw += turn
    if ((roll && !dash) || c.hurt || guard || hit <= 0.065) yaw = P.head
    const lag = arc(P.head - yaw)
    const free = !atk && !cast && !c.dodge && !guard && !c.hurt && !c.stun
    const accel = clamp((v - speed) * 0.047, 0.22)
    speed = decay(speed, v, 14, dt)
    lean = decay(lean, free ? accel : 0, 23, dt)
    bank = decay(bank, free ? clamp((turn / Math.max(0.001, dt)) * v * 0.0049, 0.19) : 0, 17, dt)
    breath += dt * 2.65
    const idle = name === 'MH_IDLE' || name === 'MH_IDLE0'
    const inhale = idle && free ? Math.sin(breath) * 0.029 : 0
    const anticipation = free ? clamp(lag, 0.48) : 0
    brace = decay(brace, guard ? 0.127 : 0, 22, dt)
    // 蓄力時胸口往持劍側越扭越緊，帶呼吸起伏，拉滿後細微顫動；放開時順著揮劍還回去。
    load = decay(load, c.charge ? 0.3 + 0.7 * c.charge.k : 0, c.charge ? 9 : 16, dt)
    const strain = load * (0.022 * Math.sin(breath * 1.7) + (c.charge?.k >= 1 ? 0.006 * Math.sin(age * 41) : 0))
    headLag = decay(headLag, free ? clamp(lag, 0.71) : 0, 18, dt)
    const rollU = roll ? c.dodge.t / c.dodge.G.dur : 0
    const tuck = roll ? ease(rollU / 0.22) * (1 - ease((rollU - 0.56) / 0.32)) : 0
    const land = roll ? 0.226 * Math.sin(Math.PI * ease((c.dodge.t / c.dodge.G.dur - 0.74) / 0.26)) : 0
    // 起刀時略收肩，接近命中回到原姿勢。多段技能由原片段處理後續各擊。
    const t = atk ? atk.t : cast ? cast.t : 0
    const wind = hit > 0 && t > 0 ? Math.sin((Math.PI * t) / (t + hit)) : 0
    // 橫斬的預扭左右交替，命中時交還原姿勢，劍離開攻擊面後才讓軀幹跟過去。
    const side = atk?.code === 1 ? -1 : 1
    const release = atk && hit < 0 ? Math.sin(Math.PI * ease(-hit / Math.max(0.01, atk.dur - atk.hit))) : 0
    const coil = wind * (atk?.A.heavy ? 0.19 : cast ? 0.125 : 0.116)
    const spin =
      side * (wind * (atk && atk.code < 3 ? 0.44 : 0.27) - release * (atk && atk.code < 3 ? 0.31 : 0.19))
    const weightShift = free && idle ? Math.sin(breath * 0.53) * 0.036 : 0
    pose.add(
      spine,
      lean + brace + land - coil + 0.108 * tuck + 0.095 * release + 0.06 * load + strain,
      -0.47 * anticipation + 0.66 * spin - 0.2 * load,
      bank + weightShift + 0.072 * side * wind,
    )
    pose.add(
      upper,
      inhale + 0.12 * tuck + 0.7 * strain,
      -0.28 * headLag + 0.34 * spin - 0.13 * load,
      -0.36 * weightShift - 0.075 * release * side,
    )
    pose.add(
      head,
      -0.65 * (lean + inhale + brace) + 0.26 * tuck - 0.05 * load - strain,
      -0.34 * anticipation - 0.63 * spin + 0.29 * load,
      -0.55 * bank - 0.33 * weightShift,
    )
    // 第一刀的原始劍線由胸內穿出。上臂沿長軸外旋，出刀時順勢收回，保留握柄與肘角。
    if (atk && name === 'MH_A1') {
      const u = t / atk.hit
      const open = ease(u / 0.265)
      const close =
        0.35 * ease((u - 0.43) / 0.4) + 0.45 * ease((u - 0.76) / 0.31) + 0.2 * ease((u - 1) / 0.36)
      pose.add(swordArm, 0, -0.86 * open * (1 - close), 0)
      alignBlade(c.sword, (t - (atk.poseOver || 0)) / atk.hit)
    }
    // 投擲與舉手片段原本是空手。持劍時整條右臂向外畫弧，劍隨掌心避開腰和額頭。
    // 以實際出手時間正規化，出手那格已回到原姿勢。
    if (swordArm && c.sword?.visible && !c.weaponFX && (cast?.id === 'blade' || cast?.id === 'heal')) {
      const blade = cast.id === 'blade', u = cast.t / cast.S.at
      const weight = ease(1 - Math.abs(u - (blade ? .64 : .51)) / (blade ? .36 : .32))
      if (weight) {
        if (blade) axis.set(-.22, .36, -.52)
        else axis.set(.16, -.03, 0)
        const theta = axis.length() * weight
        swordArm.quaternion.premultiply(spinQ.setFromAxisAngle(axis.normalize(), theta))
      }
    }
    // 蹬地後沿行進軸換肩承重，起身前回正。繞髖關節旋轉，保留站立點與閃避時間。
    followDash(dt, cast?.id === 'dash' && name === '1H_Melee_Attack_Stab')
    if (roll && hips?.parent) {
      const rollSide = c.sword?.parent?.name === 'mixamorigRightHand' ? -1 : 1
      const shoulder = rollSide * ease((rollU - 0.05) / 0.26) * (1 - ease((rollU - 0.53) / 0.34))
      const rise = ease((rollU - 0.56) / 0.22) * (1 - ease((rollU - 0.8) / 0.2))
      hips.parent.getWorldQuaternion(local).invert().multiply(root.parent.quaternion)
      axis.set(0, 0, 1).applyQuaternion(local)
      hips.quaternion.premultiply(spinQ.setFromAxisAngle(axis, 0.42 * shoulder - rollSide * 0.15 * rise))
      pose.add(spine, 0.13 * rise, -0.23 * shoulder, 0.08 * shoulder)
      pose.add(upper, 0.12 * rise, 0.14 * shoulder, 0)
      pose.add(head, -0.16 * rise, 0.33 * shoulder, -0.16 * shoulder)
    }
    followArm(dt, c)
    sword?.play(dt, c, name, hold)
    action?.sample(dt, P, c, name, enabled)
    if (!action?.female) {
      // 招式中、招式剛收、翻滾剛接手的那幾格都可能換片段。長武器的雙臂另由播放器限速，這裡只管腰腿。
      link = cast || roll ? .25 : Math.max(0, link - dt)
      easeLinks(dt, c, !fresh && link)
    }
    if (free) water.play(dt, false, name)
    else water.reset()
    state = c
    clipName = name
    unoccupied = free
    rolling = roll
    carried = c.sword
    // 女角較長的腿，輕受擊中段兩腳同時接地。首尾仍由打擊反應及收勢帶動。
    const braceFeet = action?.female && c.hurt?.t > .08 && c.hurt.t < c.hurt.lock - .09
    planted = !c.dodge && !atk && !cast && (!c.hurt || braceFeet) && !c.stun && !c.blkT
  }
  function orient(group, P) {
    if (applied) group.rotation.y += arc(P.head - yaw)
    else if (P.climb) action?.face(group, P)
  }
  function ground(dt, group, P, terrain, ramp, depth = -Infinity) {
    const deckSurface = !!ramp
    action?.grip(group, P)
    if (!applied) return bankPose?.solve(dt, group, depth, canWade && P.swim)
    height = P.y
    if (!ramp && (!terrain || walking)) {
      const host = globalThis.__mpHost
      if (host) ramp = board(P, host.walkTop, yaw, terrain ? floor : null)
    }
    const surface = ramp || (terrain ? floor : plane)
    let low = Infinity
    if (rolling) {
      group.updateMatrixWorld(true)
      low = rollGap(surface)
      // 背掛劍柄和劍尖會比肩胛先著地。共用翻身的承重上限，避免整個背架穿地。
      if (carried?.parent === upper && !carried.userData.pick) {
        const { baseY, tipY } = carried.userData
        if (Number.isFinite(baseY) && Number.isFinite(tipY)) {
          for (let i = 0; i <= 4; i++) {
            axis.set(0, baseY + ((tipY - baseY) * i) / 4, 0).applyMatrix4(carried.matrixWorld)
            low = Math.min(low, axis.y - surface(axis.x, axis.z))
          }
        }
      }
    }
    if (ramp && walking && !aligned) {
      const x = P.X - 600, z = 550 - P.Y
      const dx = .34 * Math.sin(yaw), dz = -.34 * Math.cos(yaw)
      deck.solve(Math.atan((ramp(x - dx, z - dz) - ramp(x + dx, z + dz)) / .68))
      root.position.y = base.y
    }
    // 收鎬期間調腿後再讓腳底找地。跑步轉待機則要保留落腳前的支撐點。
    const mining = !rolling && brake?.harvesting && (clipName === 'MH_IDLE0' || clipName === 'MH_IDLE')
    if (mining) brake.apply(dt, clipName, state, unoccupied)
    const stride = travel && walking && unoccupied && !!(ramp || terrain)
    feet.solve(group, root, dt, surface, height, planted, low, ramp, undefined, shore > 0 ? 1.5 : 2.8, false, stride, walking && aligned && !terrain ? floor : null)
    if (!mining) brake?.apply(dt, clipName, state, unoccupied)
    if (unoccupied && (!ramp || stride) && !state.weaponFX && travel) {
      gait?.apply(dt, group, feet.steps, 0, travel, runningTurn > 0, clipName === 'MH_WALK', stride ? surface : null)
    } else if (unoccupied && !ramp && !state.weaponFX && /^(MH_IDLE0?|Idle)$/.test(clipName)) {
      gait?.settle(dt, group)
    } else gait?.reset()
    feet.settleRamp(group, stride && ramp && (!deckSurface && globalThis.__mpHost?.stairPlane?.(P) || ramp), gait)
    // 後撤的碰撞位移首格最快。蹬地時上身略滯後，落地前收回。方向與距離由原本閃避決定。
    if (retreat) {
      const t = retreat.t / retreat.G.dur
      const push = ease(t / .115) * (1 - ease((t - .35) / .6))
      root.position.z += .15 * push
      root.position.y += .07 * Math.sin(Math.PI * t)
    }
    if (unweight > 0) root.position.y += .03 * unweight
    bankPose?.solve(dt, group, depth, canWade && unoccupied && !deckSurface && Math.abs(P.y - floor(group.position.x, group.position.z)) < .56)
  }
  // 野獸在主角取樣後才判定命中。直接在同一格壓肩，下一格由受擊片段接手。
  function react(dt, c, P, incoming) {
    if (!applied || c.dead) return
    if (incoming) {
      reaction = c.hurt ? (c.hurt.lock > 0.4 ? 0.255 : 0.19) : c.stun ? 0.27 : 0.12
      direction = clamp(c.kick.x * Math.cos(P.head) + c.kick.z * Math.sin(P.head), 0.2)
    }
    if (reaction < 0.001) return
    // 拿著長武器時分三格壓下去：一格壓到底，弓臂、杖頭、盾緣會跟著上身一格跳二、三十公分
    if (incoming) sink = 0
    sink = c.weaponFX ? Math.min(1, sink + dt / 0.05) : 1
    const jolt = reaction * sink
    pose.add(spine, -0.35 * jolt, -jolt * 0.38, 0)
    pose.add(upper, -jolt, jolt * direction * 2, -jolt * direction * 3)
    pose.add(head, jolt * 0.45, 0, jolt * direction)
    reaction *= Math.exp(-dt * 13)
  }
  return { root, sample, sharpen: (dt, c, name, time) => { if (!action?.female) sharpen(dt, c, name, time) }, orient, ground, restore, reset, react, anchor: action?.anchor }
}

// 拔收劍共用握柄時刻。減緩起手與入鞘末端，在兩段內各自歸還時間。
function blade(p, grip) {
  // 拔劍的伸手段在中間最快。把這段時間分給手臂，握住劍柄的時間不變。
  if (p < grip) return p + .4 * grip * Math.sin(2 * Math.PI * p / grip) / (2 * Math.PI)
  const a = grip,
    b = 1
  return p + 0.11 * (a + (b - a) * ease((p - a) / (b - a)) - p)
}

function wildlife(T) {
  let bosses
  const rigs = new WeakMap(),
    jolts = new WeakMap(),
    active = [],
    wolves = [],
    late = [],
    solve = contacts(),
    guards = []
  let heroRoot
  let stamp = 0
  function restore() {
    for (const j of late) j.restore()
    late.length = 0
    bosses?.restore()
    for (let i = active.length - 1; i >= 0; i--) active[i].restore()
    active.length = wolves.length = 0
    stamp++
  }
  // real：真實經過的時間（命中停頓時 dt 只剩一點點，受力反應照真實時間走）
  function show(mobs, P, dt, floor, cell, env, real = dt) {
    if (env && !bosses) bosses = bossPresence(T, env)
    const rich = env?.rich?.() ?? true
    for (let i = 0; i < mobs.length; i++) {
      const m = mobs[i]
      if (!m.g.visible || !m.cb || (m.cb.st === 'dead' && m.cb.t > (m.sp === 'boar' || m.sp === 'wolf' ? 3.5 : m.sp === 'deer' || m.sp === 'ibex' ? 1.5 : 0.5)) || (!m.rig?.on && m.sp !== 'deer' && m.sp !== 'ibex')) continue
      // 剛死的 0.2 秒內把蹲伏、轉頭這些疊加量收掉，不在死亡第一格全部歸零。
      // 野鹿、岩羊逃跑距離較長。最後四公尺連續退回原本的遠景姿勢。
      const distance = Math.hypot(m.X - P.X, m.Y - P.Y)
      const edge = (m.sp === 'deer' || m.sp === 'ibex' ? 32 : 24) * (rich ? 1 : 0.65) // 低畫質：十六公尺外就用遠景姿勢
      if (distance >= edge) continue
      let rig = rigs.get(m)
      if (!rig) {
        const skin = m.g.getObjectByProperty('isSkinnedMesh', true)
        if (!skin) continue
        rig = { body: animal(T, m, skin), finish: poseFinish(T, m, skin), guard: m.sp === 'lynx' ? null : footGuard(T, m, skin) }
        rigs.set(m, rig)
      }
      const fade = ease(1 + (distance - edge) / 4)
      if (m.cb.st !== 'dead' || m.cb.t <= 0.2) {
        const wolf = rig.body.show(dt, floor, stamp, Math.max(fade, m.cb.st === 'dead' ? ease(m.cb.t / 0.2) : 0), P, cell)
        active.push(rig.body)
        if (wolf) wolves.push(wolf)
      }
      // 身體被主角頂開的那段位移在死後慢慢放掉。原本 0.2 秒一到就歸零，屍體一格跳 35 公分
      const push = rig.body.push
      if (push && m.cb.st === 'dead' && m.cb.t > 0.2 && Math.abs(push.x) + Math.abs(push.z) > 0.002) {
        const k = Math.exp(-dt * 5), model = m.g.children[0], from = model.position.clone(), h = m.g.rotation.y
        push.x *= k
        push.z *= k
        model.position.x += (push.x * Math.cos(h) - push.z * Math.sin(h)) / m.g.scale.x
        model.position.z += (push.x * Math.sin(h) + push.z * Math.cos(h)) / m.g.scale.z
        active.push({ restore: () => model.position.copy(from) })
      }
      const hoofed = m.sp === 'deer' || m.sp === 'ibex'
      if (!hoofed || m.cb.st !== 'dead' || m.cb.t <= 0.5) {
        rig.finish.show(dt, stamp, 1 - fade, floor)
        active.push(rig.finish)
      }
      if (rig.guard && fade < 1) guards.push(rig, m, fade, hoofed)
    }
    // 灰狼先讓開主角和同伴的身體再鎖腳。原本鎖好才整隻橫推，貼身時腳在地上一秒拖七十公分
    if (wolves.length) solve(wolves, P, heroRoot)
    for (let i = 0; i < guards.length; i += 4) {
      const rig = guards[i], m = guards[i + 1], fade = guards[i + 2], hoofed = guards[i + 3]
      // 鹿羊倒下時守門做到 1.2 秒，再用 0.3 秒放掉；遠處跟著其他層一起淡出，走出邊界不會一格換姿勢
      rig.guard.show(dt, stamp, floor, (1 - fade) * (hoofed && m.cb.st === 'dead' ? 1 - ease((m.cb.t - 1.2) / 0.3) : 1))
      active.push(rig.guard)
    }
    guards.length = 0
    if (bosses) {
      for (let i = 0; i < mobs.length; i++) {
        const m = mobs[i]
        if (m.sp === 'lynx' || m.sp === 'marsh') bosses.show(m, P, dt, floor)
      }
      bosses.tick(dt)
    }
    // 受力反應疊在最後：步態、守門、首領演出都定案之後，只動軀幹頭頸，腳留在原地
    let built = false
    for (let i = 0; i < mobs.length; i++) {
      const m = mobs[i]
      if (m.cb && (m.cb.hitN || 0) !== (m.cb.hitSeen || 0)) m.cb.hitAge = (m.cb.hitAge || 0) + real
      else if (m.cb) m.cb.hitAge = 0
      if (!m.g.visible || !m.cb || m.hide || Math.hypot(m.X - P.X, m.Y - P.Y) >= 24) {
        m.jolt = undefined // 太遠：退回整隻輕輕一推
        continue
      }
      let j = jolts.get(m)
      if (j === undefined) {
        if (built) continue // 一格只建一隻，整群走近時不會一起卡
        built = true
        const skin = m.g.getObjectByProperty('isSkinnedMesh', true)
        jolts.set(m, (j = (skin && flinch(T, m, skin)) || null))
      }
      if (!j) continue
      m.jolt = stamp
      j.show(real, stamp, floor)
      if (j.used) late.push(j)
    }
  }
  return {
    show,
    restore,
    prepareShore(m, tide, clone) { return prepareShore(T, m, tide, clone) },
    contact(P, root) {
      heroRoot = root
      solve(wolves, P, root)
    },
  }
}

export function motionV2(T) {
  const animals = wildlife(T)
  let hero,
    hurtCount = 0,
    previousHold = 0,
    age = 1
  const origin = new T.Vector3(),
    force = new T.Vector3()
  const reduced = matchMedia('(prefers-reduced-motion: reduce)')
  // 沿用原本的命中強度與停頓秒數。保留第一拍，壓低高頻震動，回彈依真實時間衰減。
  function camera(dt, view, first, P, c, shake) {
    const incoming = c.hurtCount !== hurtCount
    if (incoming || c.hs > previousHold) {
      age = 0
      force.copy(c.kick).multiplyScalar(first ? 0.18 : 0.72)
    }
    hurtCount = c.hurtCount
    previousHold = c.hs
    hero?.react(dt, c, P, incoming)
    animals.contact(P, hero?.root)
    origin.copy(view.position)
    shake(dt)
    if (reduced.matches) view.position.lerp(origin, 0.88)
    else if (age < 0.29) {
      view.position.lerp(origin, 0.18 + 0.48 * Math.sin((Math.PI * age) / 0.29))
      view.position.addScaledVector(force, -0.19 * Math.sin(age * 31) * Math.exp(-age * 10))
    }
    age += dt
  }
  function bind(root, floor) {
    hero?.reset()
    const skin = root.getObjectByName('Mesh_0')
    hero = skin?.isSkinnedMesh ? player(T, root, skin, floor) : null
  }
  return {
    bind,
    blade,
    fade,
    camera,
    living(root, seed) {
      return living(T, root, seed)
    },
    wolfGait(three, rig, clips) {
      prepareWolf(three, rig.skin)
      return wolfGait(three, rig, clips)
    },
    // 別的玩家手上的單手劍也照同一個刃口方向轉（mp.js 每個人各叫一次）
    swordEdge: (root) => swordEdge(T, root),
    pack: createPack(),
    wildlife: animals,
    get hero() {
      return hero
    },
  }
}

// 在角色局部座標內將靴底繞接地平面旋轉；關節長度不變，由較遠的支點限制骨盆高度。
function deckLegs(T, hips, thighs) {
  const v = () => new T.Vector3(), q = () => new T.Quaternion()
  const axis = v().set(1, 0, 0), slope = q(), dir = v(), knee = v(), tmp = v(), inv = q()
  const hipQ = q(), shinQ = q(), footQ = q(), delta = q()
  const legs = thighs.map(a => {
    const b = a?.children.find(n => n.name.endsWith('Leg'))
    const c = b?.children.find(n => n.name.endsWith('Foot'))
    if (!c) return null
    return { a,b,c,qa:q(),qb:q(),qc:q(),start:v(),goal:v(),thigh:v(),shin:v(),
      l:b.position.length(),r:c.position.length() }
  })
  let active = false
  function restore(){
    if(!active)return
    for(const s of legs){
      s.a.quaternion.copy(s.qa)
      s.b.quaternion.copy(s.qb)
      s.c.quaternion.copy(s.qc)
    }
    active=false
  }
  function solve(pitch) {
    if(!hips || !legs[0] || !legs[1] || Math.abs(pitch)<.001)return
    active=true
    slope.setFromAxisAngle(axis,pitch)
    let h=hips.position.y
    for(const s of legs){
      const {a,b,c,l,r,start,goal,thigh,shin}=s
      s.qa.copy(a.quaternion);s.qb.copy(b.quaternion);s.qc.copy(c.quaternion)
      hipQ.copy(hips.quaternion).multiply(s.qa)
      shinQ.copy(hipQ).multiply(s.qb)
      start.copy(a.position).applyQuaternion(hips.quaternion).add(hips.position)
      thigh.copy(b.position).applyQuaternion(hipQ)
      shin.copy(c.position).applyQuaternion(shinQ)
      goal.copy(start).add(thigh).add(shin)
      // 旋轉後維持水平跨度，足踝的高度交由坡角與腿長共同限制。
      goal.z /= Math.cos(Math.max(-.8,Math.min(.8,pitch)))
      goal.applyQuaternion(slope)
      const span=(l+r-.002)**2-(goal.x-start.x)**2-(goal.z-start.z)**2
      h=Math.min(h,hips.position.y+goal.y-start.y+Math.sqrt(Math.max(0,span)))
    }
    h-=Math.min(.06,Math.abs(pitch)*.09)
    for(const s of legs){
      const {a,b,c,l,r,start,goal,thigh,shin}=s
      start.y+=h-hips.position.y
      dir.copy(goal).sub(start)
      const d=Math.max(.01,dir.length()),along=(l*l-r*r+d*d)/(2*d)
      dir.normalize()
      knee.set(0,0,1).addScaledVector(dir,-dir.z).normalize()
        .multiplyScalar(Math.sqrt(Math.max(0,l*l-along*along))).addScaledVector(dir,along)
      hipQ.copy(hips.quaternion).multiply(s.qa)
      shinQ.copy(hipQ).multiply(s.qb)
      footQ.copy(slope).multiply(shinQ).multiply(s.qc)
      hipQ.premultiply(delta.setFromUnitVectors(thigh.normalize(),tmp.copy(knee).normalize()))
      shinQ.premultiply(delta.setFromUnitVectors(shin.normalize(),tmp.copy(dir).multiplyScalar(d).sub(knee).normalize()))
      a.quaternion.copy(inv.copy(hips.quaternion).invert()).multiply(hipQ)
      b.quaternion.copy(inv.copy(hipQ).invert()).multiply(shinQ)
      c.quaternion.copy(inv.copy(shinQ).invert()).multiply(footQ)
    }
    oldHeight=hips.position.y
    hips.position.y=h
  }
  let oldHeight
  return { solve,restore(){if(active)hips.position.y=oldHeight;restore()} }
}

// 在既有 walkTop 上每格只沿前後腳連線取樣一次，避免對數百個靴底點逐一查碰撞。
// 沿觀測點向外檢查連續性，不跨到頭頂的另一層板面。
export function walkPlane() {
  const profile = new Float64Array(17)
  let cx, cz, dx, dz
  const at = (x,z) => {
    const u = Math.max(0, Math.min(16, 8 + ((x-cx)*dx + (z-cz)*dz) / .08))
    const i = Math.min(15, u|0)
    return profile[i] + (profile[i+1]-profile[i])*(u-i)
  }
  return (p, top, yaw, terrain) => {
    if (!top || !p.onG || p.swim) return
    if (terrain) {
      const x = .35 * Math.sin(yaw), y = .35 * Math.cos(yaw)
      if (top(p.X+x,p.Y+y,p.y) <= terrain(p.X+x-600,550-p.Y-y)+.01 &&
          top(p.X-x,p.Y-y,p.y) <= terrain(p.X-x-600,550-p.Y+y)+.01) return
    }
    if (Math.abs(top(p.X, p.Y, p.y) - p.y) > .16) return
    cx = p.X - 600
    cz = 550 - p.Y
    dx = Math.sin(yaw)
    dz = -Math.cos(yaw)
    profile[8] = p.y
    let high = 0
    // 兩側分開延伸。遇到另一層平台，沿腳下的坡度外推，不追上層高度。
    const behind = top(p.X-.08*dx, p.Y+.08*dz, p.y) - p.y
    const ahead = top(p.X+.08*dx, p.Y-.08*dz, p.y) - p.y
    for (let s = -1; s <= 1; s += 2) {
      let y = p.y
      const opposite = s === 1 ? behind : ahead
      let slope = Math.abs(opposite) < .08 ? -opposite : 0
      let ended = false
      for (let j = 1; j <= 8; j++) {
        const k = s * j
        if (!ended) {
          const delta = j === 1 ? (s === 1 ? ahead : behind)
            : top(p.X + k*.08*dx, p.Y - k*.08*dz, p.y) - y
          if (Math.abs(delta) < .195) slope = Math.max(-.092, Math.min(.092, delta))
          else ended = true
        }
        y += slope
        profile[8+k] = y
        high = Math.max(high, y-p.y)
      }
    }
    if (high > .005) return at
  }
}

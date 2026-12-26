// Spine2 局部座標。每列是繞掛點的旋轉向量（弧度）、平移（公尺），
// 順序為站姿、走跑翻滾。末欄是穿狼皮披肩時的站姿。
// 第二組保留腳跟後踢、手掌擺動和斗笠所需的空間。
const mounts = {
  gsmsword: [
    [-0.13032, -0.23461, -0.01927, 0.10642, -0.07909, 0.1122],
    [0.1338, -0.1512, 0.1515, 0.0036, -0.0027, 0.0032],
    [-0.24156, -0.17886, 0.098, 0.05051, -0.1022, 0.081],
  ],
  gsfsword: [
    [-0.11597, -0.20198, 0.13739, 0.06177, 0.02131, 0.10353],
    [0.1048, -0.0941, 0.0301, 0.0027, 0.0002, -0.0013],
    [-0.10198, -0.12146, -0.04487, -0.0135, 0.00797, 0.05696],
  ],
  bombow: [
    [-0.8499, 1.0336, -0.0396, -0.0559, 0.1601, 0.066],
    [-0.0511, 0.0082, 0.2364, -0.1038, 0.1521, -0.0283],
    [-0.8396, 0.901, -0.2942, -0.0044, 0.0824, 0.0441],
  ],
  bofbow: [
    [-0.7157, 0.6969, 0.0308, 0.0239, 0.149, 0.1166],
    [-0.034, 0.151, 0.1992, -0.1409, 0.135, 0.0115],
    [-0.8237, 1.0985, 0.1667, 0.0563, 0.1098, 0.075],
  ],
  bombag: [
    [0.0907, 0.05452, -0.26588, 0.00082, 0.004, 0.07023],
    [0.0308, -0.0418, 0.0118, -0.0007, -0.0024, 0.0138],
    [0.09048, 0.05573, -0.26393, -0.00079, 0.00403, 0.02187],
  ],
  bofbag: [
    [0.01194, 0.14849, -0.2782, 0.02271, -0.0084, 0.06415],
    [0.011, -0.0447, -0.0363, -0.0009, 0.0005, 0.0246],
    [0.02298, 0.14978, -0.271, 0.00677, -0.02561, 0.02875],
  ],
  shmshield: [
    [0.18587, -0.12094, 0.10629, -0.01132, -0.09961, 0.1041],
    [-0.0804, -0.0465, -0.0245, 0.0005, -0.0017, 0.0251],
    [0.18575, -0.12087, 0.10627, -0.0112, -0.09965, 0.0641],
  ],
  shfshield: [
    [0.27693, -0.26835, 0.05208, -0.03299, -0.11227, 0.11544],
    [-0.1825, -0.115, 0.0794, -0.0014, 0.0117, -0.0206],
    [0.08921, -0.24627, 0.03338, -0.03641, -0.13138, 0.0878],
  ],
  stmstaff: [
    [0.0944, 0.2188, 0.0958, 0.1243, -0.1037, 0.0295],
    [0.0738, 0.1373, 0.1256, 0.0982, -0.0646, -0.0728],
    [0.213, 0.1335, -0.065, 0.0281, -0.0963, -0.0302],
  ],
  stfstaff: [
    [0.0479, -0.0298, -0.0248, 0.1313, -0.1006, 0.0392],
    [0.0756, 0.0391, 0.1343, 0.1504, -0.0684, -0.02],
    [-0.0807, 0.0491, 0.0322, 0.1675, -0.161, 0.0103],
  ],
}

// 垂到背後的長髮會把武器往外頂（公尺）。鍵是髮型編號，順序同上：站姿、走跑翻滾、披肩站姿。
// 高度沿用原掛點，另在 fitSurface 處留出斗笠與不同畫質的髮尾空間。
const drape = {
  st: { 10: [0.12, 0.154, 0.12], 14: [0.156, 0.132, 0.18], 131: [0.05, 0.03, 0.04], 201: [0.2, 0.225, 0.2] },
  bo: { 10: [0, 0.044, 0], 14: [0.072, 0.03, 0.18], 131: [0.035, 0, 0.1], 201: [0.157, 0.062, 0.2] },
}

// 翻滾中段收回舊版弓的姿勢。平常的背掛提高了弓，倒立時這段高度會反過來插進地面。
const rollBow = {
  m: [-0.0513, 0.0503, 0.1763, -0.0042, -0.0011, -0.0282],
  f: [-0.034, 0.151, 0.1992, -0.0509, -0.035, 0.0115],
}

const ease = (x, a, b) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)))
  return u * u * (3 - 2 * u)
}
const arc = (p, a, b, c, d) => ease(p, a, b) * (1 - ease(p, c, d))

// 修正放在原拔收軌跡之外，下一格先還原，避免修正累積到手握接點。
export function backFit(T, kind, sex, parts, root, grab) {
  const identity = new T.Quaternion(),
    pin = new T.Vector3(0, -0.1, -0.22),
    turn = new T.Quaternion(),
    offset = new T.Vector3()
  const fittings = []
  for (const obj of parts) {
    const row = mounts[kind + sex + obj.name.slice(6)]
    if (!row) continue
    const bow = obj.name === 'trial-bow'
    const poses = (bow ? [...row, rollBow[sex]] : row).map((v) => {
      const axis = new T.Vector3().fromArray(v)
      return { q: new T.Quaternion().setFromAxisAngle(axis.clone().normalize(), axis.length()), p: new T.Vector3().fromArray(v, 3) }
    })
    fittings.push({ obj, poses, p: obj.position.clone(), q: obj.quaternion.clone() })
  }
  if (!fittings.length) return null
  let head = null
  root.traverse((o) => { if (o.isBone && o.name.endsWith('Head')) head = o })
  const routed = kind === 'bo' || kind === 'st'
  const angles = new T.Euler(), axis = new T.Vector3(0, 0, 1)
  let roll = 0

  // 繞握點傾斜杖頭，不降低握點。長弓避開垂背髮片時往肩側挪，避免整張弓浮在背外。
  function fitSurface(obj, hair, weight) {
    const male = sex === 'm'
    let gap = male ? .035 : .068
    if (hair === 24) gap = .17
    if (hair === 25) gap = .13
    if (hair === 10) gap = .15
    // 短髮披肩站姿的弓弦會切到箭袋，只在這組掛點留出弦的深度。
    if (kind === 'bo' && !drape.bo[hair] && hair !== 24 && hair !== 25) gap += .045 * cover * (1 - ease(move, 0, 1))
    obj.position.z -= gap * weight
    if (kind === 'st') {
      obj.quaternion.premultiply(turn.setFromAxisAngle(axis, (male ? .30 : .16) * weight))
    } else if (hair === 201 || hair === 14) {
      obj.position.x += .216 * weight
    }
  }

  // 拔出時先往背外讓，再繞過髮尾，收回沿同一路線。握住後只繞握柄轉，不再平移。
  function route(obj, p, hair) {
    const staff = kind === 'st', hat = head?.children.some(o => o.name === 'cosmetic_head')
    const long = !!drape[kind]?.[hair] || hair === 24 || hair === 25
    if (long || hat || !staff) {
      const out = arc(p, 0, .10, .20, grab)
      obj.position.z -= out * (long ? .15 : .06)
      obj.position.x += out * (staff ? -.08 : .05)
    }
    if (staff) {
      const lift = (hat || hair === 24) ? .38 * arc(p, 0, .083, .24, .42) : 0
      const brim = hat ? .45 * arc(p, .54, .72, .87, 1) : 0
      obj.quaternion.premultiply(turn.setFromAxisAngle(axis, lift + brim))
    }
    if (long) {
      const u = arc(p, .10, .32, .53, .70)
      if (staff) angles.set(.52 * u, .57 * u, .38 * u)
      else angles.set(-.32 * u, .40 * u, -.87 * u)
      obj.quaternion.premultiply(turn.setFromEuler(angles))
      // 男 24 在握住的瞬間，杖尾還差一小段才繞過髮尾。
      if (staff && hair === 24) {
        angles.set(0, .175 * arc(p, .21, .34, .51, .70), 0)
        obj.quaternion.premultiply(turn.setFromEuler(angles))
      }
    }
  }
  let move = 0,
    cover = 0,
    applied = false
  return {
    restore() {
      if (!applied) return
      for (const f of fittings) {
        f.obj.position.copy(f.p)
        f.obj.quaternion.copy(f.q)
      }
      applied = false
    },
    update(dt, p, n, snap) {
      const travel = n === 'Idle' || n === 'Sword_Idle' ? 0 : 1,
        coat = root.userData.cloak ? 1 : 0
      move += T.MathUtils.clamp(travel - move, -dt / 0.24, dt / 0.12)
      cover += T.MathUtils.clamp(coat - cover, -dt / 0.15, dt / 0.08)
      if (snap) {
        move = travel
        cover = coat
      }
      const w = 1 - T.MathUtils.smoothstep(p, 0, grab)
      const rolling = n === 'Dodge_Forward' || n === 'MH_ROLL'
      roll = snap ? +rolling : T.MathUtils.clamp(roll + (rolling ? dt : -dt) / .14, 0, 1)
      if (!w && (!routed || p >= 1)) return
      const hair = head?.children.find(o => o.userData.hair)?.userData.hair
      const u = T.MathUtils.smoothstep(move, 0, 1), out = drape[kind]?.[hair]
      for (const f of fittings) {
        const {
          obj,
          poses: [still, active, coatPose, curled],
        } = f
        f.p.copy(obj.position)
        f.q.copy(obj.quaternion)
        if (w) {
          turn
            .copy(still.q)
            .slerp(coatPose.q, cover)
            .slerp(active.q, u)
            .slerp(identity, 1 - w)
          offset.copy(still.p).lerp(coatPose.p, cover).lerp(active.p, u)
          offset.z -= 4 * u * (1 - u) * (kind === 'bo' ? 0.11 : 0.042)
          if (out && !obj.name.endsWith('bag')) offset.z -= T.MathUtils.lerp(T.MathUtils.lerp(out[0], out[2], cover), out[1], u)
          if (curled && roll) {
            const tuck = ease(roll, 0, 1)
            turn.slerp(curled.q, tuck * w)
            offset.lerp(curled.p, tuck)
          }
          obj.position.sub(pin).applyQuaternion(turn).add(pin).addScaledVector(offset, w)
          obj.quaternion.premultiply(turn)
        }
        if (routed && obj.name !== 'trial-bag') {
          if (w) fitSurface(obj, hair, w * (1 - ease(roll, 0, 1)))
          if (p > 0) route(obj, p, hair)
        }
        obj.updateMatrixWorld(true)
      }
      applied = true
    },
  }
}

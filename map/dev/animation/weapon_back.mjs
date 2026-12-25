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
    [-0.67681, 1.10462, -0.09737, 0.0319, -0.02022, 0.11689],
    [-0.0513, 0.0503, 0.1763, -0.0042, -0.0011, -0.0282],
    [-0.824, 0.95928, -0.29886, 0.05226, -0.11697, 0.0922],
  ],
  bofbow: [
    [-0.53664, 0.7678, -0.04583, 0.14154, -0.0309, 0.163],
    [-0.034, 0.151, 0.1992, -0.0509, -0.035, 0.0115],
    [-0.82368, 1.09854, 0.16667, 0.13629, -0.07015, 0.07501],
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
    [0.17767, 0.15268, -0.11137, -0.01812, 0.03446, 0.06034],
    [0.0176, -0.0395, 0.0979, 0.0017, 0.0005, -0.0086],
    [0.15625, 0.1026, -0.12274, -0.07477, 0.02919, 0.04759],
  ],
  stfstaff: [
    [0.03274, -0.05827, -0.02755, 0.0114, 0.02081, 0.05284],
    [0.0032, -0.022, 0.032, 0.0003, 0.0, -0.008],
    [-0.08755, 0.00886, 0.00458, 0.037, -0.05135, 0.0237],
  ],
}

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
    const poses = row.map((v) => {
      const axis = new T.Vector3().fromArray(v)
      return { q: new T.Quaternion().setFromAxisAngle(axis.clone().normalize(), axis.length()), p: new T.Vector3().fromArray(v, 3) }
    })
    fittings.push({ obj, poses, p: obj.position.clone(), q: obj.quaternion.clone() })
  }
  if (!fittings.length) return null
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
      if (!w) return
      const u = T.MathUtils.smoothstep(move, 0, 1)
      for (const f of fittings) {
        const {
          obj,
          poses: [still, active, coatPose],
        } = f
        f.p.copy(obj.position)
        f.q.copy(obj.quaternion)
        turn
          .copy(still.q)
          .slerp(coatPose.q, cover)
          .slerp(active.q, u)
          .slerp(identity, 1 - w)
        offset.copy(still.p).lerp(coatPose.p, cover).lerp(active.p, u)
        offset.z -= 4 * u * (1 - u) * (kind === 'bo' ? 0.11 : 0.042)
        obj.position.sub(pin).applyQuaternion(turn).add(pin).addScaledVector(offset, w)
        obj.quaternion.premultiply(turn)
        obj.updateMatrixWorld(true)
      }
      applied = true
    },
  }
}

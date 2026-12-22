import { reach } from './weapon_reach.mjs'
// 本機與旁觀端都讀已顯示的片段時間。這裡不推進招式，也不呼叫命中函式。
const cut = {
  MH_A1: [0, 0.188],
  MH_A2: [1, 0.26],
  MH_A3: [2, 0.336],
  '1H_Melee_Attack_Slice_Diagonal': [0, 0.175],
  '1H_Melee_Attack_Slice_Horizontal': [1, 0.172],
  '1H_Melee_Attack_Chop': [2, 0.235],
  '1H_Melee_Attack_Stab': [2, 0.215],
  MH_THRUST: [2, 0.3],
  MH_JUDGE: [2, 0.45],
  MH_JUMP: [2, 0.45],
  MH_REAP: [1, 0.35],
  MH_SPIN: [1, 0.35],
  MH_TURN: [0, 0.2],
  MH_HV: [2, 0.657],
}
const clamp = (x) => Math.max(0, Math.min(1, x))
export function phase(t, hit, dur) {
  return t <= hit ? 0.5 * clamp(t / hit) : 0.5 + 0.5 * clamp((t - hit) / Math.max(0.001, dur - hit))
}
function map(u, a, b, c) {
  return u <= 0.5 ? a + (b - a) * u * 2 : b + (c - b) * (2 * u - 1)
}
const combo = [
  [0, 0.218, 0.304],
  [0.304, 0.45, 0.524],
  [0.524, 0.752, 1],
]
const twin = [
  [0, 0.175, 0.32],
  [0.32, 0.47, 0.632],
  [0.632, 0.817, 1],
]
// 先後順序與遊戲一致。受擊、取消拔刀、翻滾都能從當前上身姿勢接手。
export function sample(kind, p, n, time, dur, charging) {
  const u = clamp(time / Math.max(0.001, dur))
  const blade = kind === 'gs' || kind === 'sh'
  const swing = Object.hasOwn(cut, n) ? cut[n] : null
  const hold = kind === 'bo' || kind === 'st'
  if (p > 0 && p < 1) return ['draw', p]
  if (/Dodge_Forward|MH_ROLL/.test(n)) return [p ? 'roll' : 'backroll', u]
  const run = n === 'MH_RUN',
    walk = run || /WALK|Walking|Strafe|Running/.test(n)
  if (!p) return [run ? 'backrun' : 'back', walk ? u : 0]
  if (/Hit_|MH_HIT/.test(n)) return ['hit', u]
  if (/Sword_Block|MH_BLOCK/.test(n)) return blade ? ['guard', 0.48] : ['idle', 0, 'guard']
  if (charging)
    return blade ? ['charge', 0.535 * clamp(time / 0.3)] : ['idle', 0, 'swing', clamp(time / 0.3) * 0.2, 2]
  if (swing) {
    const [i, at] = swing
    const f = phase(time, at, dur)
    if (hold) return ['idle', 0, 'swing', f, i]
    if (blade) {
      if (n === 'MH_HV')
        return [
          'charge',
          time < 0.3 ? (0.535 * time) / 0.3 : map(phase(time - 0.3, at - 0.3, dur - 0.3), 0.535, 0.672, 1),
          '',
          f,
          i,
        ]
      if (n.endsWith('Stab') || n === 'MH_THRUST') return ['pierce', map(f, 0, 0.542, 1), '', f, i]
      if (n.endsWith('Chop')) return ['cleave', map(f, 0, 0.532, 1), '', f, i]
    }
    return ['chain', map(f, ...(kind === 'tw' ? twin : combo)[i]), '', f, i]
  }
  if (walk) return [run ? 'run' : 'walk', u]
  if (/Idle|IDLE|Stand|Jump|Dodge|Death|DEAD|Kick|KICK/.test(n)) return ['idle', u]
  // 詠唱保留原片段。雙手劍只留右掌在劍柄，左掌交還施法。
  return ['idle', u, 'cast']
}

export function player(T, kind, clip, bones, objects, palms, root, sex) {
  const arms = ['Left', 'Right'].flatMap((side) =>
    ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((k) => bones[side + k]),
  )
  const { data, width, ranges, grip, gear } = clip
  const solve = reach(T, root, arms, kind, gear, grip, sex)
  const joints = arms.map((b) => b.quaternion.clone())
  const prev = joints.map((q) => q.clone())
  const off = new T.Quaternion(),
    r = new T.Quaternion(),
    v = new T.Vector3(),
    up = new T.Vector3(0, 1, 0)
  const inv = new T.Matrix4(),
    mat = new T.Matrix4()
  const roll = new T.Vector3(1, 0, 0),
    over = new T.Vector3(0, 0, 1)
  // 觀察座標跟隨角色朝向，不把玩家轉鏡頭或網路修正當成手臂旋轉。
  // 從胸骨往手腕依序限制合成後的轉角，不能只限制局部骨頭。
  const chest = bones.Spine2,
    baseQ = new T.Quaternion(),
    parentQ = new T.Quaternion()
  const history = arms.map(() => new T.Quaternion()),
    target = new T.Quaternion()
  const limits = [12, 15, 19, 23].map((x) => (x * Math.PI) / 3)
  let started = false
  const state = objects.map((o, i) => ({
    o,
    q: new T.Quaternion(),
    p: new T.Vector3(),
    fromQ: new T.Quaternion(),
    fromP: new T.Vector3(),

    hand: ['left', 'shield', 'bow'].includes(gear[i]) ? 0 : 1,
    mount: new T.Matrix4().compose(
      new T.Vector3().fromArray(grip[i]),
      new T.Quaternion().fromArray(grip[i], 3).normalize(),
      new T.Vector3(1, 1, 1),
    ),
  }))
  let old = '',
    age = 1,
    close = [0, 0],
    last = [0, 0],
    prior = ''
  function play(p, n, action, dt, charging) {
    const [key, u, mode, beat, stroke] = sample(
      kind,
      p,
      n,
      action?.time || 0,
      action?.getClip().duration || 1,
      charging,
    )
    const [start, count] = ranges[key]
    const x = count * u,
      i = Math.min(count - 1, Math.floor(x)),
      a = (start + i) * width,
      b = a + width,
      f = x - i
    const id = key + (mode || '') + (stroke ?? '')
    if (old !== id) {
      age = old ? 0 : 1
      prior = old
      old = id
      joints.forEach((q, j) => prev[j].copy(q))
      for (const h of state) {
        h.fromP.copy(h.o.position)
        h.fromQ.copy(h.o.quaternion)
      }
      last[0] = close[0]
      last[1] = close[1]
    }
    age += dt
    const blend = T.MathUtils.smoothstep(
      age,
      0,
      key === 'draw' || prior === 'draw' || mode === 'swing' || key === 'hit' || key === 'chain'
        ? 0.082
        : 0.14,
    )
    const quat = (k, q) =>
      q
        .fromArray(data, a + k)
        .normalize()
        .slerp(r.fromArray(data, b + k).normalize(), f)
    const mix = (k) => data[a + k] + (data[b + k] - data[a + k]) * f
    chest.updateWorldMatrix(true, false)
    root.parent.getWorldQuaternion(baseQ).invert().multiply(chest.getWorldQuaternion(parentQ))
    for (let j = 0; j < 8; j++) {
      if (j % 4 === 0) parentQ.copy(baseQ)
      const left = j < 4,
        held = kind === 'bo' ? left : !left,
        q = quat(j * 4, joints[j])
      if (mode === 'cast' && (kind === 'gs' ? left : kind === 'sh' ? !left : !held))
        q.copy(arms[j].quaternion)
      if ((mode === 'swing' || mode === 'guard') && (held || kind === 'tw') && j % 4 === 0) {
        // 弓用左臂、杖用右臂近身撥擊。以肩關節為軸，握把與前臂一起收放。
        const side = left ? 1 : -1
        if (mode === 'guard')
          q.premultiply(off.setFromAxisAngle(up, -side * 0.84)).premultiply(
            off.setFromAxisAngle(roll, -0.4),
          )
        else {
          const yaw = map(beat, 0.43, -0.48, -1.01) * (stroke === 1 ? -1 : 1)
          const ease = Math.min(1, (1 - beat) * 3)
          q.premultiply(off.setFromAxisAngle(up, side * yaw * ease))
          q.premultiply(off.setFromAxisAngle(roll, map(beat, -0.47, -0.15, 0.32) * ease))
          q.premultiply(off.setFromAxisAngle(over, -side * 0.18 * ease))
        }
      }
      if (blend < 1) q.slerp(prev[j], 1 - blend)
      const h = history[j]
      target.multiplyQuaternions(parentQ, q).normalize()
      if (!started) h.copy(target)
      else h.rotateTowards(target, dt * limits[j % 4]).normalize()
      q.copy(parentQ).invert().multiply(h)
      parentQ.copy(h)
      arms[j].quaternion.copy(q)
    }
    for (let j = 0; j < 2; j++) {
      const target = mode === 'cast' && kind === 'gs' && j === 0 ? 0 : mix(32 + j)
      close[j] = last[j] + blend * (target - last[j])
      palms[j](close[j])
    }
    chest.updateWorldMatrix(true, true)
    inv.copy(chest.matrixWorld).invert()
    state.forEach(({ o, p: pos, q, fromP, fromQ, hand, mount }, j) => {
      const k = 34 + 7 * j
      pos.set(mix(k), mix(k + 1), mix(k + 2))
      quat(k + 3, q)
      if (blend < 1) {
        pos.lerp(fromP, 1 - blend)
        q.slerp(fromQ, 1 - blend)
      }
      if (gear[j] !== 'bag' && (mode === 'swing' || mode === 'guard' || mode === 'cast')) {
        // 裝備交接時先由背架決定位置。握緊後改由當格腕骨帶動，不積分手的位移。
        const lock = T.MathUtils.smoothstep(close[hand], 0.65, 1)
        if (lock > 0) {
          mat.multiplyMatrices(inv, arms[hand * 4 + 3].matrixWorld).multiply(mount)
          pos.lerp(v.setFromMatrixPosition(mat), lock)
          q.slerp(off.setFromRotationMatrix(mat).normalize(), lock)
        }
      }
      o.position.copy(pos)
      o.quaternion.copy(q)
      o.updateMatrixWorld(true)
    })
    solve(state, close, key, beat, stroke, dt, u, key === 'idle' && !mode && /Idle|IDLE|Stand/.test(n))
    started = true
    return key
  }
  return play
}

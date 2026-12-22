import { spells } from './spells.mjs'
// 各點為正規化節拍、肩心到掌心的位移、杖頭朝向。施法只展示動作與出手時刻。
const ready = [-0.372, -0.179, 0.195, -0.085, 0.96, 0.21]
const staffMoves = {
  bolt: [
    [0, ...ready],
    [0.22, -0.42, -0.126, 0.064, -0.135, 1, 0.26],
    [0.35, -0.44, -0.065, 0.079, -0.16, 0.78, 0.57],
    [0.52, -0.347, 0.034, 0.37, 0.13, 0.127, 1],
    [0.63, -0.4, 0.023, 0.29, 0.066, 0.332, 1],
    [1, ...ready],
  ],
  fire: [
    [0, ...ready],
    [0.23, -0.44, -0.082, 0.16, -0.22, 0.94, 0.41],
    [0.41, -0.49, 0.122, 0.109, -0.26, 1, 0.16],
    [0.5, -0.502, 0.13, 0.14, -0.13, 0.91, 0.43],
    [0.64, -0.352, -0.03, 0.443, 0.128, 0.14, 1],
    [0.74, -0.386, -0.082, 0.325, -0.043, 0.31, 1],
    [1, ...ready],
  ],
  wave: [
    [0, ...ready],
    [0.27, -0.437, 0.162, 0.17, -0.16, 1, 0.14],
    [0.39, -0.417, 0.213, 0.19, -0.18, 1, 0.22],
    [0.53, -0.392, -0.205, 0.198, 0.007, 1, 0.032],
    [0.638, -0.392, -0.205, 0.198, 0.007, 1, 0.032],
    [1, ...ready],
  ],
}
export function fighter({ T, model, rig, focus, curve, S, sample }) {
  const { R, L, gear, center: C, place, basis } = rig,
    { hero, bones: b } = model
  const V = T.Vector3,
    Q = T.Quaternion,
    Z = new V(0, 0, 1)
  const a = new V(),
    v = new V(),
    d = new V(),
    q = new Q(),
    X = new V(1, 0, 0),
    buf = []
  const cast = spells(T, hero)
  function body(p) {
    const { clip, key, u, phase } = p
    if (key === 'roll' || key === 'hit') {
      const power = S(0, 0.135, u) * (1 - S(0.79, 1, u))
      sample('IDLE0', u, 1 - power)
      sample(clip, key === 'roll' ? (u - 0.08) / 0.82 : u, power)
    } else if (staffMoves[key]) {
      const blend = 0.46 * S(0.08, 0.36, u) * (1 - S(0.68, 1, u))
      sample('IDLE0', u, 1 - blend)
      sample(clip, u, blend)
    } else if (key === 'chain') {
      const weight = 0.58 * S(0, 0.094, u) * (1 - S(0.83, 1, u))
      const second = S(0.26, 0.38, u),
        last = S(0.55, 0.67, u)
      sample('IDLE0', u, 1 - weight)
      sample('A1', u / 0.39, weight * (1 - second))
      sample('A2', (u - 0.26) / 0.39, weight * (second - last))
      sample('A3', (u - 0.55) / 0.45, weight * last)
    } else if (key === 'flank') {
      const step = S(0, 0.095, u) * (1 - S(0.45, 0.635, u)),
        slash = S(0.47, 0.635, u) * (1 - S(0.81, 0.98, u))
      sample('RUN', (u * 4) % 1, step)
      sample('THRUST', (u - 0.47) * 2, slash * (1 - step))
      sample('IDLE0', u, (1 - step) * (1 - slash))
    } else sample(clip, phase)
  }

  function turn({ key, u }) {
    if (key === 'flank') {
      const angle = S(0.015, 0.625, u) * Math.PI
      hero.position.x = 0.58 * Math.sin(angle)
      hero.position.z = -0.425 * Math.cos(angle)
      hero.rotation.y = angle + 0.53 * S(0.04, 0.28, u) * (1 - S(0.33, 0.6, u))
    }
  }
  function open(A, side, p) {
    const { phase, key } = p,
      step = Math.sin(phase * 2 * Math.PI)
    const power = staffMoves[key] ? S(0.12, 0.4, p.u) * (1 - S(0.58, 0.91, p.u)) : 0
    const low = key === 'roll' ? S(0.1, 0.25, p.u) * (1 - S(0.67, 0.9, p.u)) : 0
    v.set(
      side * 0.331,
      -0.314 + power * 0.32 + low * 0.38,
      0.09 +
        (key === 'run' ? 0.23 : key === 'walk' || key === 'back' ? 0.155 : 0.03) * step * side +
        power * 0.23,
    ).add(C)
    place(A, v, q.setFromAxisAngle(X, 1.89 - 0.51 * power), 0.38 - 0.3 * power)
  }
  function staff(p, step, bob, roll, hit) {
    const { staff: m } = gear,
      { key, u } = p
    open(L, 1, p)
    if (key === 'back') {
      open(R, -1, p)
      m.position.copy(C).add(a.set(-0.086, -0.121, -0.287))
      d.set(-0.53, 0.87, 0.236).normalize()
    } else {
      if (staffMoves[key]) {
        curve(staffMoves[key], u, buf)
        v.fromArray(buf)
        d.fromArray(buf, 3)
        if (key === 'wave') {
          // 下壓點不變，杖首微往右側讓開髮尾。
          const plant = S(0.43, 0.53, u) * (1 - S(0.641, 0.81, u))
          v.y += (0.5693 - C.y - v.y) * plant
          d.x -= 0.092 * plant
        }
      } else {
        const run = key === 'run',
          moving = run || key === 'walk'
        v.set(
          -0.42 - 0.134 * roll - 0.1 * hit,
          -0.196 + (run ? 0.082 : 0.017) + 0.018 * bob + 0.248 * roll + 0.115 * hit,
          0.196 - (moving ? 0.085 : 0.01) * step - 0.139 * roll,
        )
        d.set(
          -0.096 - 0.153 * hit - 0.025 * step,
          0.96 - 0.82 * roll - 0.38 * (run ? 1 : 0),
          0.21 + 0.044 * step + 0.61 * (run ? 1 : 0) + 0.79 * roll - 0.315 * hit,
        )
      }
      m.position.copy(C).add(v)
      d.normalize()
      basis(q, d, a.set(0.07, -1, 1), -1.52)
      place(R, m.position, q, 1, 0.25)
    }
    m.quaternion.setFromUnitVectors(Z, d)
    focus.copy(m.position)
    cast(p, m, d)
  }
  // 先手橫斬，另一把退到肋側。合擊時一高一低，各自向外分開。
  const rest = [0.306, -0.179, 0.228, 0.19, 0.36, 0.98]
  const slice = [
    [0, ...rest],
    [0.22, 0.428, -0.024, 0.15, 1, 0.65, 0.25],
    [0.37, 0.442, 0.016, 0.129, 1, 0.44, 0.27],
    [0.51, 0.202, -0.044, 0.442, 0.076, 0.175, 1],
    [0.67, 0.104, -0.174, 0.402, -0.97, -0.15, 0.42],
    [0.774, 0.157, -0.2, 0.371, -0.83, -0.12, 0.53],
    [1, ...rest],
  ]
  const finish = [
    [0, ...rest],
    [0.33, 0.38, 0.047, 0.212, 0.57, 1, 0.43],
    [0.52, 0.174, -0.043, 0.44, -0.12, 0.03, 1],
    [0.76, 0.413, -0.21, 0.192, 1, -0.34, 0.41],
    [1, ...rest],
  ]
  const stab = [
    [0, ...rest],
    [0.29, 0.406, -0.228, 0.03, 0.17, 0.05, 1],
    [0.47, 0.225, -0.066, 0.523, -0.21, 0.1, 1],
    [0.57, 0.216, -0.067, 0.486, -0.19, 0.086, 1],
    [0.82, 0.382, -0.136, 0.218, 0.86, 0.065, 0.61],
    [1, ...rest],
  ]
  function runningAngle(key, u) {
    return key === 'roll' ? 0.23 + 1.97 * S(0.046, 0.166, u) * (1 - S(0.83, 0.963, u)) : 0.23
  }
  function twin(p, side, step, bob, roll, hit) {
    const { key, u } = p,
      right = side < 0,
      arm = right ? R : L,
      m = right ? gear.right : gear.left
    if (key === 'back') {
      open(arm, side, p)
      b.Hips.getWorldPosition(m.position).add(a.set(side * 0.226, 0.018, -0.245))
      d.set(side * 0.26, -0.68, -0.89).normalize()
    } else {
      if (key === 'chain' || key === 'flank') {
        const double = key === 'chain' && u > 0.632,
          phase = double
            ? (u - 0.632) / 0.368
            : key === 'chain'
              ? (u - (right ? 0 : 0.295)) / 0.337
              : (u - (right ? 0.325 : 0.561)) / (right ? 0.436 : 0.439)
        curve(double ? finish : key === 'flank' && right ? stab : slice, phase, buf)
        const active = S(0, 0.27, phase) * (1 - S(0.81, 1, phase))
        v.fromArray(buf)
        d.fromArray(buf, 3)
        if (double) v.y += (right ? 0.058 : -0.098) * active
        // 第三刀先從肋側放出。保留第二刀結束時的偏移，兩刀抬起時再退到零。
        {
          const out = key === 'chain' ? S(0.632, 0.736, u) : S(0.65, 0.94, u)
          const off = S(0.03, 0.21, u) * (1 - out) * (1 - active)
          v.x += off * 0.097
          v.z -= off * 0.187
          v.y -= 0.068 * off
          d.x += off * 0.71
        }
        v.x *= side
        d.x *= side
      } else {
        const running = key === 'run'
        if (running || key === 'walk') {
          // 刀尖落到手後，讓出膝蓋的路徑。手跟對側腳，肘部留在肋旁。
          const foot = side === 1 ? b.RightFoot : b.LeftFoot
          const swing = T.MathUtils.clamp(a.setFromMatrixPosition(foot.matrixWorld).z - C.z, -0.36, 0.36)
          const dz = swing * (running ? 0.65 : 0.47)
          v.set(side * (0.288 + 0.022 * bob), -(running ? 0.268 : 0.324) + 0.72 * dz * dz, 0.075 + dz)
          d.set(side * 0.176, -0.648 + dz * 1.05, -0.795 - 0.81 * dz)
          d.normalize()
          m.position.copy(C).add(v)
          basis(q, d, a.set(side * 0.2, -1, 0.44), side * 0.24)
          place(arm, m.position, q, 1, -0.39)
          basis(m.quaternion, d, a.set(0, -1, 0.15), side * 0.24)
          if (right) focus.copy(m.position)
          return
        }
        v.set(
          side * (0.333 + 0.129 * roll + 0.072 * hit),
          -0.186 + 0.024 * bob + 0.233 * roll + 0.102 * hit,
          0.192 + step * side * 0.011 - 0.12 * roll,
        )
        d.set(
          side * (0.315 + 0.67 * roll + 0.52 * hit),
          0.32 - 0.22 * roll + 0.025 * step,
          0.87 + 0.17 * roll - 0.38 * hit,
        )
      }
      d.normalize()
      m.position.copy(C).add(v)
      basis(q, d, a.set(0, -1, 0.57), side * (runningAngle(key, u) + (key === 'chain' ? 0.065 : 0)))
      place(arm, m.position, q, 1, 0.196)
    }
    basis(m.quaternion, d, a.set(0, -1, 0.15), side * (key === 'chain' ? 1.04 : 0.18))
    if (right) focus.copy(m.position)
  }
  function pose(p) {
    if (!p.id.startsWith('st-')) cast(p)
    if (p.id.startsWith('bo-')) return
    const { phase, u, key } = p
    const step = Math.sin(phase * 2 * Math.PI),
      bob = Math.cos(phase * 4 * Math.PI)
    const roll = key === 'roll' ? S(0.075, 0.28, u) * (1 - S(0.702, 0.95, u)) : 0,
      hit = key === 'hit' ? S(0.056, 0.254, u) * (1 - S(0.27, 0.823, u)) : 0
    if (p.id.startsWith('st-')) staff(p, step, bob, roll, hit)
    else {
      twin(p, -1, step, bob, roll, hit)
      twin(p, 1, step, bob, roll, hit)
      turn(p)
      hero.updateMatrixWorld(true)
      focus.applyMatrix4(hero.matrixWorld)
    }
  }
  return { pose, body }
}

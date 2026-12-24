// 只約束已混合的顯示姿勢。沿八條水平軸取支撐面，正反共十六面。
// 忽略高度是刻意的，飛撲也不能從上方穿過，主角前傾時要包含伸出的頭。
const xAxis = Float64Array.from({ length: 8 }, (_, j) => Math.cos((Math.PI * j) / 8))
const zAxis = Float64Array.from({ length: 8 }, (_, j) => Math.sin((Math.PI * j) / 8))
function shape() {
  return { x: 0, z: 0, bounds: new Float64Array(16) }
}
function include(a, x, z, r) {
  const b = a.bounds
  for (let i = 0; i < 8; i++) {
    const d = x * xAxis[i] + z * zAxis[i]
    if (d + r > b[i]) b[i] = d + r
    if (r - d > b[i + 8]) b[i + 8] = r - d
  }
}
function sphere(a, bone, r) {
  if (!bone) return
  const e = bone.matrixWorld.elements
  include(a, e[12], e[14], r)
}

// 靜姿按 5 cm 格保留最外點，共用同底模的索引。掌墊仍由足鎖逐點處理。
// 前爪、尾、口鼻會伸到骨心球外，因此不能只用骨架。
const clouds = new WeakMap()
export function shell(T, skin) {
  const { position, skinWeight, skinIndex } = skin.geometry.attributes
  let result = clouds.get(position)
  if (result) return result
  const cells = new Map(),
    p = new T.Vector3()
  for (let i = 0; i < position.count; i++) {
    p.fromBufferAttribute(position, i)
    const id = (Math.floor(p.x * 20) * 256 + Math.floor(p.y * 20)) * 256 + Math.floor(p.z * 20)
    const prev = cells.get(id)
    if (prev === undefined || p.lengthSq() > prev.r) cells.set(id, { i, r: p.lengthSq() })
  }
  const data = new Float32Array(cells.size * 20),
    end = new Uint32Array(cells.size)
  let n = 0,
    k = 0
  const w = skinWeight.array
  for (const { i } of cells.values()) {
    p.fromBufferAttribute(position, i).applyMatrix4(skin.bindMatrix)
    const start = i * 4,
      sum = w[start] + w[start + 1] + w[start + 2] + w[start + 3]
    for (let j = start; j < start + 4; j++) {
      if (!w[j]) continue
      const s = w[j] / sum
      data[k++] = skinIndex.array[j] * 16
      data[k++] = p.x * s
      data[k++] = p.y * s
      data[k++] = p.z * s
      data[k++] = s
    }
    end[n++] = k
  }
  result = { data, end }
  clouds.set(position, result)
  return result
}
export function wolfContact(T, m, skin, model, head, jaw, chest) {
  const { bones, boneInverses } = skin.skeleton
  const { data, end } = shell(T, skin)
  const a = shape(),
    mat = new T.Matrix4(),
    matrices = new Float64Array(16 * bones.length)
  const offset = new T.Vector3(),
    inv = new T.Quaternion(),
    g = m.g
  const points = new Float32Array(3 * end.length)
  let floor, doneX = 0, doneZ = 0, doneY = 0
  function measure(dt, ground) {
    const decay = Math.exp(-dt * 10)
    doneX = doneZ = doneY = 0
    a.x *= decay
    a.z *= decay
    floor = ground
    g.updateMatrixWorld(true)
    a.bounds.fill(-Infinity)
    const s = g.scale.x / 1.52
    sphere(a, head, 0.26 * s)
    sphere(a, jaw, 0.16 * s)
    sphere(a, chest, 0.34 * s)
    for (let i = 0; i < bones.length; i++)
      mat.multiplyMatrices(bones[i].matrixWorld, boneInverses[i]).toArray(matrices, 16 * i)
    let k = 0
    for (let i = 0; i < end.length; i++) {
      let x = 0,
        y = 0,
        z = 0
      while (k < end[i]) {
        const b = data[k++] | 0,
          u = data[k++],
          v = data[k++],
          w = data[k++],
          t = data[k++]
        x += matrices[b] * u + matrices[b + 4] * v + matrices[b + 8] * w + matrices[b + 12] * t
        y += matrices[b + 1] * u + matrices[b + 5] * v + matrices[b + 9] * w + matrices[b + 13] * t
        z += matrices[b + 2] * u + matrices[b + 6] * v + matrices[b + 10] * w + matrices[b + 14] * t
      }
      points[3 * i] = x
      points[3 * i + 1] = y
      points[3 * i + 2] = z
      include(a, x, z, 0)
    }
  }
  function apply() {
    // 接觸位移後再查地形，只補穿地，不消除原動畫的騰空。
    // 活著的由守門層逐腳收，這裡再墊會讓整隻一頓一頓；倒地時守門層已放手，才由這裡墊
    let lift = 0
    if (m.cb.st === 'dead') for (let i = 0; i < points.length; i += 3) {
      if (points[i + 1] > m.y + 0.65) continue
      lift = Math.max(lift, floor(points[i] + a.x, points[i + 2] + a.z) - points[i + 1] + 0.005)
    }
    // 一格會叫兩次：鎖腳之前先推開，主角姿勢定案後再補差額
    lift = Math.max(doneY, Math.min(lift, 0.58))
    offset.set(a.x - doneX, lift - doneY, a.z - doneZ)
    doneX = a.x
    doneZ = a.z
    doneY = lift
    if (offset.lengthSq() < 1e-12) return
    offset
      .applyQuaternion(inv.copy(g.quaternion).invert())
      .divide(g.scale)
    model.position.add(offset)
  }
  function reset() {
    a.x = a.z = 0
  }
  return { a, measure, apply, reset }
}

// 用當格的支撐面解最短位移，兩狼各退一半。主角固定。
// 立即阻擋朝內的速度，放開時讓上一格偏移平滑回零。
export function separate(a, b, pad, fixed) {
  let best = -Infinity,
    axis = 0,
    sign = 1
  const dx = b.x - a.x,
    dz = b.z - a.z
  for (let i = 0; i < 8; i++) {
    const d = dx * xAxis[i] + dz * zAxis[i]
    const pos = d - a.bounds[i] - b.bounds[i + 8]
    const neg = -d - b.bounds[i] - a.bounds[i + 8]
    if (pos >= pad || neg >= pad) return 0
    if (pos > best) {
      best = pos
      axis = i
      sign = 1
    }
    if (neg > best) {
      best = neg
      axis = i
      sign = -1
    }
  }
  const delta = (pad - best) * sign * (fixed ? 1 : 0.5)
  if (!fixed) {
    a.x -= delta * xAxis[axis]
    a.z -= delta * zAxis[axis]
  }
  b.x += delta * xAxis[axis]
  b.z += delta * zAxis[axis]
  return pad - best
}

export function contacts() {
  const hero = shape()
  let root, upper
  return (wolves, P, model) => {
    if (!wolves.length) return
    if (root !== model) {
      root = model
      upper = ['Hips', 'Spine2', 'Head', 'HeadTop_End'].map((name) =>
        root?.getObjectByName('mixamorig' + name),
      )
    }
    hero.bounds.fill(-Infinity)
    include(hero, P.X - 600, 550 - P.Y, 0.36)
    if (model) {
      model.updateWorldMatrix(true, true)
      // 頭髮在額前與後腦超過頭骨，加入髮量後跟著低頭與格擋前傾。
      for (let i = 0; i < upper.length; i++) sphere(hero, upper[i], i >= 2 ? 0.4 : 0.28)
    }
    for (let pass = 0; pass < 24; pass++) {
      let depth = 0
      for (let i = 0; i < wolves.length; i++) {
        const a = wolves[i].a
        for (let j = 0; j < i; j++) depth = Math.max(depth, separate(wolves[j].a, a, 0.082, false))
        depth = Math.max(depth, separate(hero, a, 0.06, true))
      }
      if (depth < 0.0001) break
    }
    for (let i = 0; i < wolves.length; i++) wolves[i].apply()
  }
}

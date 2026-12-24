// 四足動物倒地後，支點會由掌墊換成胸腹、肩、尾。以整張蒙皮量到地形的最小間隙。
// 同網格只建一次權重表。r128 的 normalized 整數屬性必須自行換算。
const tables = new WeakMap()
function samples(T, skin) {
  const { position, skinIndex, skinWeight } = skin.geometry.attributes
  const p = new T.Vector3(),
    w = skinWeight.array,
    seen = new Set(),
    groups = new Map()
  for (let i = 0; i < position.count; i++) {
    const j = 4 * i
    // 貼圖接縫把同一點拆成好幾個頂點，位置與權重都一樣的只留一份：一萬三千點剩五千，最小間隙不變
    p.fromBufferAttribute(position, i)
    const key = p.x + ',' + p.y + ',' + p.z + ',' + skinIndex.array.slice(j, j + 4) + ',' + w.slice(j, j + 4)
    if (seen.has(key)) continue
    seen.add(key)
    p.applyMatrix4(skin.bindMatrix)
    const sum = w[j] + w[j + 1] + w[j + 2] + w[j + 3]
    let main = j
    for (let h = j; h < j + 4; h++) if (w[h] > w[main]) main = h
    main = skinIndex.array[main]
    let g = groups.get(main)
    if (!g) groups.set(main, (g = { data: [], end: [], bones: new Set(), at: [] }))
    g.at.push(p.clone())
    for (let h = j; h < j + 4; h++) {
      if (!w[h]) continue
      const a = w[h] / sum
      g.bones.add(16 * skinIndex.array[h])
      g.data.push(16 * skinIndex.array[h], a * p.x, a * p.y, a * p.z, a)
    }
    g.end.push(g.data.length)
  }
  // 每塊（同一根主骨的頂點）記一顆外接球，整塊都不可能是最低點時一次跳過
  return [...groups.values()].map((g) => {
    const c = new T.Vector3()
    for (const q of g.at) c.addScaledVector(q, 1 / g.at.length)
    return {
      data: new Float32Array(g.data),
      end: new Uint32Array(g.end),
      bones: [...g.bones],
      x: c.x,
      y: c.y,
      z: c.z,
      r: Math.max(...g.at.map((q) => q.distanceTo(c))) + 1e-4,
    }
  })
}

export function skinGap(T, skin) {
  if (!tables.has(skin.geometry)) tables.set(skin.geometry, samples(T, skin))
  const groups = tables.get(skin.geometry).slice()
  const { bones, boneInverses } = skin.skeleton
  const mat = new T.Matrix4(),
    a = new Float64Array(16 * bones.length),
    size = new Float64Array(16 * bones.length)
  return function gap(height, patch) {
    for (let i = 0; i < bones.length; i++) {
      const e = mat.multiplyMatrices(bones[i].matrixWorld, boneInverses[i]).toArray(a, 16 * i)
      const k = 16 * i
      size[k] = Math.sqrt(Math.max(e[k] ** 2 + e[k + 1] ** 2 + e[k + 2] ** 2, e[k + 4] ** 2 + e[k + 5] ** 2 + e[k + 6] ** 2, e[k + 8] ** 2 + e[k + 9] ** 2 + e[k + 10] ** 2))
    }
    // 離身體中心愈遠、地面可能愈高：一公尺最多算高一公尺半。高出這條線的頂點不可能是最低點，不必查地面
    const root = bones[0].matrixWorld.elements,
      cx = root[12],
      cz = root[14],
      base = height(cx, cz) + 0.3
    let min = Infinity,
      best = 0
    for (let q = 0; q < groups.length; q++) {
      const g = groups[q],
        { data, end } = g
      // 頂點是幾根骨頭各自位置的加權平均，不會低於其中最低的那一個
      if (min < Infinity) {
        let clear = true
        for (let k = 0; k < g.bones.length && clear; k++) {
          const b = g.bones[k],
            r = g.r * size[b] * 1.01,
            x = a[b] * g.x + a[b + 4] * g.y + a[b + 8] * g.z + a[b + 12],
            y = a[b + 1] * g.x + a[b + 5] * g.y + a[b + 9] * g.z + a[b + 13],
            z = a[b + 2] * g.x + a[b + 6] * g.y + a[b + 10] * g.z + a[b + 14]
          clear = y - r - base - 1.5 * (Math.abs(x - cx) + Math.abs(z - cz) + 2 * r) >= min
        }
        if (clear) continue
      }
      const was = min
      for (let i = 0, j = 0; i < end.length; i++) {
        let x = 0,
          y = 0,
          z = 0
        while (j < end[i]) {
          // 權重表用 Float32 儲存，骨矩陣偏移量是非負整數。
          const b = data[j++] | 0,
            u = data[j++],
            v = data[j++],
            w = data[j++],
            t = data[j++]
          x += a[b] * u + a[b + 4] * v + a[b + 8] * w + a[b + 12] * t
          y += a[b + 1] * u + a[b + 5] * v + a[b + 9] * w + a[b + 13] * t
          z += a[b + 2] * u + a[b + 6] * v + a[b + 10] * w + a[b + 14] * t
        }
        if (y - base - 1.5 * (Math.abs(x - cx) + Math.abs(z - cz)) >= min) continue
        // 只有動作試驗提供實際地形上界。高於這塊地表且不可能更新最小值時，省下落點查詢。
        if (patch && y - patch.max >= min && x >= patch.x0 && x <= patch.x1 && z >= patch.z0 && z <= patch.z1) continue
        min = Math.min(min, y - height(x, z))
      }
      if (min < was) best = q
    }
    // 下一格先看這次最低的那一塊，後面的多半一次跳過
    if (best) groups.unshift(groups.splice(best, 1)[0])
    return min
  }
}

// 地表沿右上至左下切三角形；雙線性高度在折線上會和畫面不同。
export function terrainHeight(G, nx, ny, step) {
  return (x, z) => {
    const u = Math.max(0, Math.min(nx - 1.00001, (600 + x) / step))
    const v = Math.max(0, Math.min(ny - 1.00001, (550 - z) / step))
    const i = u | 0,
      j = v | 0,
      f = u - i,
      g = v - j,
      k = j * nx + i
    return f + g <= 1
      ? G[k] * (1 - f - g) + G[k + 1] * f + G[k + nx] * g
      : G[k + nx + 1] * (f + g - 1) + G[k + 1] * (1 - g) + G[k + nx] * (1 - f)
  }
}

// 碰撞資料取自常駐植被格網，與視錐裁切、畫質或模型載入進度無關。
export function brushBlocked(grid, cell, x, y, fx, fy, half, width) {
  const span = half + width + 1.6
  const i1 = Math.floor((x + span) / cell),
    j1 = Math.floor((y + span) / cell)
  for (let i = Math.floor((x - span) / cell); i <= i1; i++) {
    for (let j = Math.floor((y - span) / cell); j <= j1; j++) {
      const row = grid.get(i * 1000 + j)
      if (!row) continue
      for (let k = 0; k < row.length; k++) {
        const e = row[k],
          dx = e.x - x,
          dy = e.y - y
        const t = Math.max(-half, Math.min(half, dx * fx + dy * fy))
        const a = dx - fx * t,
          b = dy - fy * t
        const body = e.radius ?? e.s * (e.t === 'sb' ? 0.82 : 1.02)
        const r = width + body
        if (a * a + b * b >= r * r) continue
        return true
      }
    }
  }
  return false
}

// 自然騰空只補穿透，不能把跳躍或跑步騰空格拉回地面。
export function settle(m, ground) {
  const r = m.rig,
    c = m.cb
  if (!r?.on || !c) return
  const dead = c.st === 'dead'
  const one = dead || (r.mode !== 'mob' && r.mode !== 'pn' && r.os)
  if (!one && r.mode !== 'pn' && m.sp !== 'lynx') return
  const M = c.moves[c.mv]
  const air = c.st === 'strike' && (M?.shape === 'leap' || M?.dash)
  const gap = r.gap(ground)
  const shift = 0.004 - gap
  if (!Number.isFinite(shift) || (shift < 0 && !one && (air || m.va > 2.05))) return
  m.g.position.y += shift
  m.g.updateMatrixWorld(true)
}

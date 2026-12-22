// 非正式站和離線測試保留原本的查詢版本章。
const assetPath = globalThis.rcVersioned ?? (path => path)
// T171c 姿勢空間修正。只看實際蒙皮矩陣，包含換裝、遠端與動作混合。
// 每個性別只解壓一次，資料與模型同步更新。沒有動作代號、時間或角色 ID。
const pending = {}
const version = { m: '74e33f9d30', f: 'ebc3b2214c' }
const axes = [
  'Spine',
  'Spine2',
  'Neck',
  'Head',
  'LeftShoulder',
  'LeftArm',
  'LeftForeArm',
  'LeftHand',
  'RightShoulder',
  'RightArm',
  'RightForeArm',
  'RightHand',
]
const width = 12 * axes.length
export function decode(buf) {
  // 標頭、骨架特徵、超出 8 位元的修正分量索引與數值、身體內收向量、姿勢修正。
  const [count, n, v, extra] = new Uint32Array(buf, 0, 4)
  if (
    count < 5 ||
    v !== 3469 ||
    (n !== 19500 && n !== 19530) ||
    buf.byteLength !== 16 + count * width * 4 + 6 * extra + 6 * n + 3 * v * count
  )
    throw Error('披肩與修正資料版本不符')
  const centers = new Float32Array(buf, 16, count * width)
  const idx = new Uint32Array(buf, 16 + centers.byteLength, extra)
  const wide = new Int16Array(buf, idx.byteOffset + idx.byteLength, extra)
  const inset = new Int16Array(buf, wide.byteOffset + wide.byteLength, 3 * n)
  const offsets = new Int16Array(new Int8Array(buf, inset.byteOffset + inset.byteLength))
  for (let i = 0; i < extra; i++) offsets[idx[i]] = wide[i]
  return { count, n, v, centers, inset, offsets }
}
export function loadShapes(sex) {
  return (pending[sex] ||= fetch(new URL(assetPath('../../m/wolf_' + sex + '.dat?v=' + version[sex]), import.meta.url))
    .then(async (r) => {
      if (!r.ok) throw Error('披肩資料 ' + r.status)
      const stream = r.body.pipeThrough(new DecompressionStream('gzip'))
      return decode(await new Response(stream).arrayBuffer())
    })
    .catch((e) => {
      delete pending[sex]
      console.warn('披肩退回膠囊', e)
      return null
    }))
}
// 胸背座標系下取相對朝向，以及各骨頭把綁定點 (0,1,0) 帶到的位置。
// 這樣世界位置與玩家轉向不影響形狀，也不會把不同肩寬視作同一姿勢。
export function shapes(table, names, relax) {
  const bones = axes.map((k) => names.indexOf('mixamorig' + k) * 16)
  const chest = names.indexOf('mixamorigSpine1') * 16
  if (!table || chest < 0 || bones.some((i) => i < 0)) return
  const { count, centers, offsets, v } = table,
    stride = 3 * v
  const feat = new Float32Array(width),
    d = new Float64Array(5),
    pick = new Int32Array(5)
  const weights = new Float64Array(4)
  return (m, out) => {
    let f = 0
    for (let i = 0; i < bones.length; i++) {
      const b = bones[i]
      for (let j = 0; j < 3; j++) {
        const a = chest + j * 4
        for (let k = 0; k < 4; k++) {
          const u = b + 4 * k
          let x = m[u],
            y = m[u + 1],
            z = m[u + 2]
          if (k === 3) {
            x += m[b + 4] - m[chest + 12]
            y += m[b + 5] - m[chest + 13]
            z += m[b + 6] - m[chest + 14]
          }
          feat[f++] = (m[a] * x + m[a + 1] * y + m[a + 2] * z) * (k === 3 ? 1 : 0.145)
        }
      }
    }
    d.fill(Infinity)
    for (let i = 0; i < count; i++) {
      let dist = 0
      // 距離只會增加。每兩根骨頭檢查一次下界，不改累加順序及同距離的取捨。
      const start = i * width
      for (let k = 0; k < width && dist < d[4];) {
        const end = Math.min(k + 24, width)
        for (; k < end; k++) {
          const z = feat[k] - centers[start + k]
          dist += z * z
        }
      }
      if (dist >= d[4]) continue
      let j = 4
      while (j && d[j - 1] > dist) {
        d[j] = d[j - 1]
        pick[j] = pick[j - 1]
        --j
      }
      d[j] = dist
      pick[j] = i * stride
    }
    // 緊支撐 Shepard 插值，第五近距離為半徑，避免候選進出時跳動。
    let sum = 0
    for (let i = 0; i < 4; i++) {
      const x = Math.max(0, 1 - Math.sqrt(d[i] / d[4]))
      sum += weights[i] = (x * x) / Math.max(1e-15, d[i])
    }
    if (!sum) {
      sum = 1
      weights[0] = 1
    }
    const scale = 0.0005 / sum
    const a = chest
    // 全披肩共用四個中心。先取出索引和權重，按原次序累加。
    const a0 = pick[0], a1 = pick[1], a2 = pick[2], a3 = pick[3]
    const w0 = weights[0], w1 = weights[1], w2 = weights[2], w3 = weights[3]
    for (let i = 0; i < stride; i += 3) {
      const x = 0 + offsets[a0+i]*w0 + offsets[a1+i]*w1 + offsets[a2+i]*w2 + offsets[a3+i]*w3
      const y = 0 + offsets[a0+i+1]*w0 + offsets[a1+i+1]*w1 + offsets[a2+i+1]*w2 + offsets[a3+i+1]*w3
      const z = 0 + offsets[a0+i+2]*w0 + offsets[a1+i+2]*w1 + offsets[a2+i+2]*w2 + offsets[a3+i+2]*w3
      out[i] = scale * (x * m[a] + y * m[a + 4] + z * m[a + 8])
      out[i + 1] = scale * (x * m[a + 1] + y * m[a + 5] + z * m[a + 9])
      out[i + 2] = scale * (x * m[a + 2] + y * m[a + 6] + z * m[a + 10])
    }
    // 距離參考姿勢越遠，越需要約束插值後的局部接觸。連續混合，避免關鍵幀附近跳動。
    if (relax && d[0] > 1e-10) relax(m, out, Math.min(1, Math.sqrt(d[0]) * 24))
    return true
  }
}

// 收入方向為綁定姿勢的遮蔽權重乘上法線；接縫共用同一向量。只在穿戴時換材質。
// 保留捏臉的原 geometry、幾何更新與材質鉤子。屬性隨原 geometry 一起釋放。
export function cover(T, sk, table) {
  const source = sk.material,
    shadow = sk.customDepthMaterial
  const mat = source.clone(),
    depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  if (!sk.geometry.attributes.mantleInset)
    sk.geometry.setAttribute('mantleInset', new T.BufferAttribute(table.inset, 3))
  for (const m of [mat, depth]) {
    m.skinning = true
    m.customProgramCacheKey = () => source.customProgramCacheKey() + '-wolf-inset' // 每次問來源，來源的效果拿掉時這裡也跟著換程式
    m.onBeforeCompile = (shader, renderer) => {
      if (m === mat) source.onBeforeCompile(shader, renderer)
      shader.vertexShader =
        'attribute vec3 mantleInset;\n' +
        shader.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\ntransformed += mantleInset * 0.000001;',
        )
    }
  }
  sk.material = mat
  sk.customDepthMaterial = depth
  return () => {
    if (sk.material === mat) sk.material = source
    if (sk.customDepthMaterial === depth) sk.customDepthMaterial = shadow
    mat.dispose()
    depth.dispose()
  }
}

// 最小 GLB 動作讀取器（Node 用，不靠 three.js）：給測試與 ref.mjs 從原檔直接取骨骼旋轉，跟 Python 的 g2c.py 是兩套獨立寫法，互相核對。
// 只讀 float32、LINEAR 內插的動作軌；骨名去掉冒號（mixamorig:Hips → mixamorigHips）。
import { readFileSync } from 'node:fs'

export function readGlb(path) {
  const buf = readFileSync(path)
  if (buf.readUInt32LE(0) !== 0x46546c67) throw Error(`${path} 不是 GLB`)
  let off = 12, doc = null, bin = null
  while (off < buf.length) {
    const len = buf.readUInt32LE(off), type = buf.readUInt32LE(off + 4)
    const chunk = buf.subarray(off + 8, off + 8 + len)
    if (type === 0x4e4f534a) doc = JSON.parse(chunk.toString('utf8'))
    else if (type === 0x004e4942) bin = chunk
    off += 8 + len
  }
  return { doc, bin }
}

function floats(glb, index) {
  const a = glb.doc.accessors[index], bv = glb.doc.bufferViews[a.bufferView]
  if (a.componentType !== 5126) throw Error(`accessor ${index} 不是 float32`)
  const n = { SCALAR: 1, VEC3: 3, VEC4: 4 }[a.type]
  const stride = bv.byteStride || 4 * n, start = (bv.byteOffset || 0) + (a.byteOffset || 0)
  const out = new Float64Array(a.count * n)
  for (let i = 0; i < a.count; i++) for (let c = 0; c < n; c++) out[i * n + c] = glb.bin.readFloatLE(start + i * stride + 4 * c)
  return { n, out, count: a.count }
}

function sample(times, vals, n, t, out) {
  let i = 0
  while (i < times.length - 2 && times[i + 1] <= t) i++
  const u = times.length < 2 ? 0 : Math.min(1, Math.max(0, (t - times[i]) / (times[i + 1] - times[i])))
  const a = i * n, b = Math.min(i + 1, times.length - 1) * n
  if (n === 4) {
    let d = 0
    for (let c = 0; c < 4; c++) d += vals[a + c] * vals[b + c]
    const s = d < 0 ? -1 : 1
    d = Math.abs(d)
    let wa = 1 - u, wb = u
    if (d < 0.9995) {
      const th = Math.acos(d), sn = Math.sin(th)
      wa = Math.sin((1 - u) * th) / sn; wb = Math.sin(u * th) / sn
    }
    let l = 0
    for (let c = 0; c < 4; c++) { out[c] = wa * vals[a + c] + wb * s * vals[b + c]; l += out[c] * out[c] }
    for (let c = 0; c < 4; c++) out[c] /= Math.sqrt(l)
  } else for (let c = 0; c < n; c++) out[c] = vals[a + c] + (vals[b + c] - vals[a + c]) * u
  return out
}

// 片段 name 在第 frames 格（30 fps）的各骨旋轉與髖部位置：{ [格]: { q: { 骨名: [x,y,z,w] }, hips: [x,y,z] } }
export function clipFrames(glb, name, frames) {
  const anim = glb.doc.animations.find((a) => a.name === name)
  if (!anim) throw Error(`GLB 裡沒有 ${name}`)
  const res = {}
  for (const f of frames) res[f] = { q: {}, hips: null }
  for (const ch of anim.channels) {
    const path = ch.target.path
    if (path !== 'rotation' && !(path === 'translation')) continue
    const s = anim.samplers[ch.sampler]
    if ((s.interpolation || 'LINEAR') !== 'LINEAR') throw Error(`${name} 不是 LINEAR`)
    const bone = glb.doc.nodes[ch.target.node].name.replaceAll(':', '')
    if (path === 'translation' && bone !== 'mixamorigHips') continue
    const t = floats(glb, s.input).out, v = floats(glb, s.output)
    for (const f of frames) {
      const val = sample(t, v.out, v.n, f / 30, new Array(v.n))
      if (path === 'rotation') res[f].q[bone] = val
      else res[f].hips = val
    }
  }
  return res
}

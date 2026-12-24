/* 手臂自然度：肘彎、腕角都合格，手臂還是可能看起來很怪（肘往前頂、袖口擰成一團）。這裡量舊檢查看不到的五件事，
   合理範圍全部由原生 Meshy 揮劍片段（c/hero_meshy.json）量出來，不寫死門檻。所有武器共用。
   資料格式：每一格 32 個數＝左、右手各四根骨頭（Shoulder、Arm、ForeArm、Hand）的局部四元數，和 weapons/*.bin 每列前 32 欄相同。
   角度都換算成左手的方向：x 外側、y 上、z 前（胸口座標）。
   指令列（在 map 目錄）：node dev/test/hero/arm_natural.mjs gsm [up:MH_A1 …]　量武器資料檔；　node … skill m TW_CROSS　量技能片段 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import vm from 'node:vm'
import { femaleMeshyParser } from '../../animation/hero_retarget.mjs'
const T = createRequire(import.meta.url)('three'), at = (p) => new URL('../../../' + p, import.meta.url), json = (p) => JSON.parse(readFileSync(at(p)))
export const BONES = ['Shoulder', 'Arm', 'ForeArm', 'Hand'], SWINGS = /^MH_([ABC]\d|HV|THRUST|JUDGE|REAP|SPIN|TURN|JUMP)$/
const Q = () => new T.Quaternion(), V = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z), DEG = 180 / Math.PI
const base = { m: null, f: null }

// 底模：靜止姿勢、手臂那一塊皮膚（權重與綁定位置）
export async function body(sex) {
  if (base[sex]) return base[sex]
  const J = json(`cc/base_${sex}.json`), bin = readFileSync(at(`cc/base_${sex}.bin`)), box = { module: {}, WebAssembly, Uint8Array, Promise, console }
  vm.runInNewContext(readFileSync(at('cc/meshopt_decoder.js'), 'utf8') + ';this.D=MeshoptDecoder', box); await box.D.ready
  const nodes = J.nodes.map((n) => { const o = new T.Bone(); o.name = (n.name || '').replace(/^mixamorig:?/, ''); if (n.translation) o.position.fromArray(n.translation); if (n.rotation) o.quaternion.fromArray(n.rotation); if (n.scale) o.scale.fromArray(n.scale); return o })
  J.nodes.forEach((n, i) => (n.children || []).forEach((c) => nodes[i].add(nodes[c]))); nodes.filter((o) => !o.parent).forEach((o) => o.updateMatrixWorld(true))
  const views = {}, view = (i) => (views[i] ??= (() => { const v = J.bufferViews[i], c = v.extensions?.EXT_meshopt_compression; if (!c) return { d: new Uint8Array(bin.buffer, bin.byteOffset + (v.byteOffset || 0), v.byteLength), s: v.byteStride }; const out = new Uint8Array(c.count * c.byteStride); box.D.decodeGltfBuffer(out, c.count, c.byteStride, new Uint8Array(bin.buffer, bin.byteOffset + (c.byteOffset || 0), c.byteLength), c.mode, c.filter); return { d: out, s: c.byteStride } })())
  const TY = { 5120: [Int8Array, 127], 5121: [Uint8Array, 255], 5122: [Int16Array, 32767], 5123: [Uint16Array, 65535], 5126: [Float32Array, 1] }, N = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }
  const read = (i) => { const a = J.accessors[i], { d, s } = view(a.bufferView), [K, top] = TY[a.componentType], n = N[a.type], w = K.BYTES_PER_ELEMENT, step = s || n * w, out = new Float32Array(a.count * n), dv = new DataView(d.buffer, d.byteOffset); const get = { Int8Array: 'getInt8', Uint8Array: 'getUint8', Int16Array: 'getInt16', Uint16Array: 'getUint16', Float32Array: 'getFloat32' }[K.name]; for (let k = 0; k < a.count; k++) for (let j = 0; j < n; j++) out[k * n + j] = dv[get]((a.byteOffset || 0) + k * step + j * w, true) / (a.normalized ? top : 1); return out }
  const at0 = J.nodes.findIndex((n) => n.mesh != null && n.skin != null), P = J.meshes[J.nodes[at0].mesh].primitives[0].attributes, skin = J.skins[J.nodes[at0].skin]
  const pos = read(P.POSITION), si = read(P.JOINTS_0), sw = read(P.WEIGHTS_0), inv = read(skin.inverseBindMatrices), names = skin.joints.map((j) => nodes[j].name), bone = Object.fromEntries(nodes.filter((o) => o.name).map((o) => [o.name, o]))
  // 綁定姿勢：反綁定矩陣的反矩陣；位移、縮放一起處理，之後只換旋轉
  const bind = names.map((_, k) => new T.Matrix4().fromArray(inv, 16 * k).invert()), idx = Object.fromEntries(names.map((n, k) => [n, k])), skinOf = {}
  for (const s of ['Left', 'Right']) {
    const list = [], own = new Set([...BONES.map((b) => s + b), 'Spine2'].map((n) => idx[n])), A = V().setFromMatrixPosition(bind[idx[s + 'Arm']]), F = V().setFromMatrixPosition(bind[idx[s + 'ForeArm']]), H = V().setFromMatrixPosition(bind[idx[s + 'Hand']])
    for (let v = 0; v < pos.length / 3; v++) {
      let near = 0, sum = 0; const w = []
      for (let j = 0; j < 4; j++) if (sw[4 * v + j] > 0.004) { const k = si[4 * v + j]; sum += sw[4 * v + j]; if (own.has(k)) { near += sw[4 * v + j]; w.push([k, sw[4 * v + j]]) } }
      if (near < 0.98 * sum) continue
      const p = V(pos[3 * v], pos[3 * v + 1], pos[3 * v + 2]), t = (a, b) => p.clone().sub(a).dot(b.clone().sub(a)) / a.distanceToSquared(b), u = t(A, F), f = t(F, H), seg = f > 0 ? 1 : 0, x = seg ? f : u
      if (seg ? x > 0.92 : x < 0.12) continue // 腋下與手掌不算
      const r = p.distanceTo((seg ? F : A).clone().lerp(seg ? H : F, x)); list.push({ p, w: w.map(([k, q]) => [k, q / near]), seg, x, r })
    }
    skinOf[s] = list
  }
  const off = {}, rest = {}
  for (const s of ['Left', 'Right']) { let up = idx.Spine2; for (const b of BONES) { const k = idx[s + b], m = bind[up].clone().invert().multiply(bind[k]), p = V(), q = Q(), z = V(); m.decompose(p, q, z); off[s + b] = p; rest[s + b] = q; up = k } }
  return (base[sex] = { J, bind, idx, skinOf, off, rest, scale: V().setFromMatrixScale(bind[idx.Spine2]).x })
}

// 繞骨頭長軸（y）轉了幾度
const twist = (rest, now, side) => { const q = rest.clone().invert().multiply(now); let a = 2 * Math.atan2(q.y, q.w) * DEG; if (a > 180) a -= 360; if (a < -180) a += 360; return a * side }
// 一格一隻手
function limb(B, row, o, s, skin) {
  const side = s === 'Left' ? 1 : -1, W = {}, p = V(), q = Q(), joint = {}, P = {}
  BONES.forEach((b, j) => { const l = Q().fromArray(row, o + 4 * j).normalize(); joint[b] = l; p.add(B.off[s + b].clone().applyQuaternion(q)); q.multiply(l); P[b] = p.clone(); W[b] = q.clone() })
  const a = P.Arm, f = P.ForeArm, h = P.Hand, l1 = a.distanceTo(f), l2 = f.distanceTo(h), L = l1 + l2, flip = (v) => V(v.x * side, v.y, v.z), hand = h.clone().sub(a), d = hand.clone().normalize(), e = f.clone().sub(a); e.addScaledVector(d, -e.dot(d))
  const bend = f.clone().sub(a).angleTo(h.clone().sub(f)) * DEG, out = { 手位: flip(hand).multiplyScalar(1 / L).toArray(), 肘向: flip(e.normalize()).toArray(), 肘尖: flip(f.clone().sub(a)).multiplyScalar(1 / L).toArray(), 肘彎: bend,
    肩轉: B.rest[s + 'Arm'].angleTo(joint.Arm) * DEG, 上臂扭: twist(B.rest[s + 'Arm'], joint.Arm, side), 前臂扭: twist(B.rest[s + 'ForeArm'], joint.ForeArm, side), 腕扭: twist(B.rest[s + 'Hand'], joint.Hand, side) }
  out.前腕扭 = ((((out.前臂扭 + out.腕扭) % 360) + 540) % 360) - 180 // 合計轉多少；分給前臂越多皮膚越順，塌不塌由截面看
  if (skin) { // 截面：每一段皮膚離骨頭軸的平均距離 ÷ 靜止時
    const M = { [B.idx.Spine2]: new T.Matrix4() }; BONES.forEach((b) => (M[B.idx[s + b]] = new T.Matrix4().compose(P[b], W[b], V(1, 1, 1))))
    for (const k in M) M[k] = M[k].clone().multiply(B.bind[k].clone().invert())
    const now = [0, 0, 0, 0], was = [0, 0, 0, 0], v = V(), t = V()
    for (const c of B.skinOf[s]) { v.set(0, 0, 0); for (const [k, w] of c.w) v.addScaledVector(t.copy(c.p).applyMatrix4(M[k]), w); const A = c.seg ? f : a, C = c.seg ? h : f, n = C.clone().sub(A), x = Math.max(0, Math.min(1, v.clone().sub(A).dot(n) / n.lengthSq())), band = c.seg ? (c.x < 0.35 ? 2 : 3) : c.x < 0.6 ? 0 : 1; now[band] += v.distanceTo(A.clone().addScaledVector(n, x)); was[band] += c.r / B.scale }
    ;['袖口', '肘上', '肘下', '前臂'].forEach((n, k) => (out[n] = was[k] ? now[k] / was[k] : 1))
  }
  return out
}
// frames：每格 32 個數；fps 用來換算肘尖每 1/60 秒移動多少（手臂長的幾成）
export async function measure(frames, sex, fps = 60, skin = true) {
  const B = await body(sex), out = { Left: [], Right: [] }
  for (const [o, s] of [[0, 'Left'], [16, 'Right']]) { frames.forEach((r) => out[s].push(limb(B, r, o, s, skin))); out[s].forEach((x, i) => { const y = out[s][i - 1]; x.肘速 = y ? (Math.hypot(...x.肘尖.map((v, k) => v - y.肘尖[k])) * fps) / 60 : 0 }) }
  return out
}
// 片段 → 每格 32 個數（1/60 秒一格；沒有軌道的骨頭用靜止姿勢）
export async function rows(clip, sex) {
  const B = await body(sex), n = Math.max(1, Math.round(clip.duration * 60)), track = Object.fromEntries(clip.tracks.filter((t) => t.name.endsWith('.quaternion')).map((t) => [t.name.replace(/^mixamorig:?/, '').replace('.quaternion', ''), t.createInterpolant(new Float32Array(4))]))
  return Array.from({ length: n + 1 }, (_, i) => ['Left', 'Right'].flatMap((s) => BONES.flatMap((b) => (track[s + b] ? [...track[s + b].evaluate((i / n) * clip.duration)] : B.rest[s + b].toArray()))))
}
export const CHECKS = ['肩轉', '上臂扭', '前腕扭', '肘速', '袖口', '肘上', '肘下', '前臂'], LOWER = new Set(['袖口', '肘上', '肘下', '前臂']), UPPER = new Set(['肩轉', '肘速'])
const pct = (l, p) => { const s = [...l].sort((a, b) => a - b), x = (s.length - 1) * p, i = Math.floor(x); return s[i] + ((s[i + 1] ?? s[i]) - s[i]) * (x - i) }
const lean = (a, b) => Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]))) * DEG, far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
// 手在同一個位置時，原生片段的肘尖朝哪；回傳和最像的那幾格差幾度。附近沒有原生資料就回 null
const NEAR = 0.16
export const elbowOff = (x, ref, skip) => { if (x.肘彎 < 25) return 0; let best = null; for (const r of ref) if (r.clip !== skip && r.肘彎 >= 15 && far(r.手位, x.手位) < NEAR) { const a = lean(r.肘向, x.肘向); if (best === null || a < best) best = a } return best }
// 遊戲不是照片段原速播：命中前、後各有自己的快慢（index.html 的 atkClipT 與技能的 pose），[命中秒, 片段裡的命中點, 整招秒]
const PACE = { A1: [0.22, 0.188, 0.44], A2: [0.2, 0.26, 0.42], A3: [0.3, 0.336, 0.64], HV: [0.24, 0.357, 0.66], SPIN: [0.26, 0.35, 0.6], JUMP: [0.32, 0.45, 0.62], TURN: [0.12, 0.2, 0.34], THRUST: [0.24, 0.3, 0.5], JUDGE: [0.45, 0.45, 1], REAP: [0.35, 0.35, 0.9] }
const cache = {}
export async function native(sex) {
  if (cache[sex]) return cache[sex]
  const J = json('c/hero_meshy.json'), parse = sex === 'f' ? femaleMeshyParser(T, json('cc/base_m.json'), json('cc/base_f.json')) : (j) => T.AnimationClip.parse(j), list = []
  for (const n of Object.keys(J).filter((n) => SWINGS.test(n))) { const clip = parse(J[n]), M = await measure(await rows(clip, sex), sex), [hit, imp, end] = PACE[n.slice(3).replace(/^[BC]/, 'A')], quick = (i) => (i / 60 <= imp ? imp / hit : ((clip.duration - imp) * 0.8) / (end - hit)); for (const s of ['Left', 'Right']) M[s].forEach((x, i) => list.push({ ...x, 肘速: x.肘速 * quick(i), clip: n })) }
  const range = Object.fromEntries(CHECKS.map((k) => { const l = list.map((x) => x[k]); return [k, { low: UPPER.has(k) ? -Infinity : pct(l, 0.01), high: LOWER.has(k) ? Infinity : pct(l, 0.99) }] }))
  // 肘向：每個原生片段拿去跟「其他」原生片段比，看原生自己互相差多少
  const own = list.map((x) => elbowOff(x, list, x.clip)).filter((v) => v !== null)
  return (cache[sex] = { list, range, elbow: pct(own, 0.99), clips: [...new Set(list.map((x) => x.clip))] })
}
const HOLD = 0.75, DRIFT = 0.35 // 兩手握同一根柄：手腕距離（手臂長＝1）小於這個，而且整段變化不大

// 每格兩手腕的距離（手臂長＝1）。frames 格式同 arm_natural.mjs：每格 32 個數
export async function gaps(frames, sex) {
  const B = await body(sex), arm = B.off.LeftForeArm.length() + B.off.LeftHand.length(), q = new T.Quaternion(), p = new T.Vector3(), r = new T.Quaternion()
  const wrist = (row, o, s) => { q.identity(); p.set(0, 0, 0); BONES.forEach((b, k) => { p.add(B.off[s + b].clone().applyQuaternion(q)); q.multiply(r.fromArray(row, o + 4 * k).normalize()) }); return p.clone() }
  return frames.map((row) => wrist(row, 0, 'Left').distanceTo(wrist(row, 16, 'Right')) / arm)
}
// 最長的一段連續雙手持握：距離小於 HOLD，而且頭尾差不超過 DRIFT。held＝那一段占全長幾成
export async function grip(frames, sex) {
  const d = await gaps(frames, sex); let best = [0, -1]
  for (let i = 0; i < d.length; i++) { let lo = Infinity, hi = -Infinity; for (let j = i; j < d.length && d[j] < HOLD; j++) { lo = Math.min(lo, d[j]); hi = Math.max(hi, d[j]); if (hi - lo > DRIFT) break; if (j - i > best[1] - best[0]) best = [i, j] } }
  const s = [...d].sort((a, b) => a - b), n = best[1] - best[0] + 1
  return { min: s[0], mid: s[s.length >> 1], max: s.at(-1), from: best[0], to: best[1], held: n / d.length, frames: d.length }
}
// 雙手持握的標準：製作人 12-24 給的三段原生雙手片段，只取兩手真的握在一起的那一段。照片段原速，不折算。
// 樣本只有幾百格而且都是乾淨的原生動作，所以直接用最小、最大值，不切頭尾
// 手臂舉到幾乎與靜止時相反（肩轉 150 度以上）時，繞長軸轉幾度沒有唯一答案，±180 會互跳，這種格不看上臂扭
const pair = {}, SPIN = 150
export async function nativeTwo(sex) {
  if (pair[sex]) return pair[sex]
  const J = json('dev/test/hero/two_hand_clips.json'), parse = sex === 'f' ? femaleMeshyParser(T, json('cc/base_m.json'), json('cc/base_f.json')) : (j) => T.AnimationClip.parse(j), one = await native(sex), list = [], held = {}
  for (const n of Object.keys(J)) { const R = await rows(parse(J[n]), sex), g = await grip(await rows(T.AnimationClip.parse(J[n]), 'm'), 'm'), // 片段原本是男角，哪幾格握著以男角為準
      M = await measure(R, sex); held[n] = [g.from, g.to]; for (const s of ['Left', 'Right']) M[s].forEach((x, i) => { if (i >= g.from && i <= g.to) list.push({ ...x, clip: n, hand: s }) }) }
  // 左右手工作不同（右手靠護手、左手在柄尾），範圍分開量
  const range = Object.fromEntries(['Left', 'Right'].map((s) => [s, Object.fromEntries(CHECKS.map((k) => { const l = list.filter((x) => x.hand === s && !(k === '上臂扭' && x.肩轉 > SPIN)).map((x) => x[k]); return [k, { low: UPPER.has(k) ? -Infinity : Math.min(...l), high: LOWER.has(k) ? Infinity : Math.max(...l) }] }))]))
  return (pair[sex] = { list: [...list, ...one.list], range, elbow: one.elbow, clips: Object.keys(J), held })
}
// 回傳每一隻手每一項：最糟值、範圍、超出的格。two＝雙手持握的武器，改用雙手標準
export async function judge(frames, sex, fps = 60, two = false) {
  const N = await (two ? nativeTwo : native)(sex), M = await measure(frames, sex, fps), out = []
  for (const s of ['Left', 'Right']) {
    for (const k of CHECKS) { const { low, high } = (two ? N.range[s] : N.range)[k], bad = [], miss = (v) => Math.max(low - v, v - high); let worst = M[s][0][k]; M[s].forEach((x, i) => { if (two && k === '上臂扭' && x.肩轉 > SPIN) return; if (miss(x[k]) > miss(worst)) worst = x[k]; if (miss(x[k]) > 1e-6) bad.push(i) }); out.push({ hand: s, k, worst: +worst.toFixed(2), low: +low.toFixed(2), high: +high.toFixed(2), bad }) }
    let worst = 0, alone = 0; const bad = []; M[s].forEach((x, i) => { const a = elbowOff(x, N.list); if (a === null) return void alone++; worst = Math.max(worst, a); if (a > N.elbow) bad.push(i) }); out.push({ hand: s, k: '肘向', worst: +worst.toFixed(1), low: 0, high: +N.elbow.toFixed(1), bad, alone })
  }
  return out
}
export const skillRows = (name, sex, data = json('c/skill020.json')) => { const C = data.clips[name][sex], at = ['Left', 'Right'].flatMap((s) => BONES.map((b) => data.parts.indexOf(s + b))); return Array.from({ length: C.hips.length / 3 }, (_, i) => at.flatMap((k) => C.rot[k].slice(4 * i, 4 * i + 4).map((v) => v * 1e-4))) }
export const report = (L) => L.map((x) => `${x.bad.length ? '✗' : '✓'} ${x.hand === 'Left' ? '左' : '右'} ${x.k}　最糟 ${x.worst}　原生 ${x.low === -Infinity ? '' : x.low}～${x.high === Infinity ? '' : x.high}${x.bad.length ? `　超出 ${x.bad.length} 格：${x.bad.slice(0, 14).join(',')}` : ''}${x.alone ? `　（${x.alone} 格附近沒有原生姿勢可比）` : ''}`).join('\n')

if (process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href) {
  const [kind, ...a] = process.argv.slice(2)
  if (kind === 'skill') for (const n of a.slice(1)) console.log(n, a[0] + '\n' + report(await judge(skillRows(n, a[0]), a[0], 60, n.startsWith('GS_'))))
  else if (kind === 'dump') { const { writeFileSync } = await import('node:fs'); for (const s of 'mf') { const N = await native(s); const P = await nativeTwo(s); writeFileSync(`${a[0]}/native2_${s}.json`, JSON.stringify({ range: P.range, elbow: P.elbow, list: P.list.map((x) => [x.手位, x.肘向, x.肘彎].flat().map((v) => +v.toFixed(4))) })); writeFileSync(`${a[0]}/native_${s}.json`, JSON.stringify({ range: N.range, elbow: N.elbow, list: N.list.map((x) => [x.手位, x.肘向, x.肘彎].flat().map((v) => +v.toFixed(4))) })) } }
  else if (kind === 'native') { for (const s of 'mf') { const N = await native(s); const P = await nativeTwo(s); console.log(s, '雙手', JSON.stringify(P.held), JSON.stringify(P.range, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v))); console.log(s, N.list.length / 2, '格', N.clips.join(' '), '肘向互差上限', N.elbow.toFixed(1), JSON.stringify(N.range, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v))) } }
  else {
    const { tracks } = await import('../../animation/weapon_tracks.mjs'), t = tracks[kind], d = new Int16Array(new Uint8Array(readFileSync(at(`dev/weapons/${kind}.bin`))).buffer), w = 34 + 7 * t.gear.length
    for (const [k, [s, n]] of Object.entries(t.ranges)) { if (a.length && !a.includes(k)) continue; const L = await judge(Array.from({ length: n + 1 }, (_, i) => Array.from(d.subarray((s + i) * w, (s + i) * w + 32), (v) => v / 16000)), kind[2], 30, /^(gs|st)/.test(kind)), bad = L.filter((x) => x.bad.length); console.log(`${bad.length ? '✗' : '✓'} ${k}　${bad.map((x) => `${x.hand[0]}${x.k} ${x.worst}（${x.low === -Infinity ? '' : x.low}～${x.high}）${x.bad.length} 格`).join('；')}`) }
  }
}

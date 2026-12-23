// 雙手劍 dash 段的修整：gs_dash.py 找到的路線當起點，用真的播放器（含兩手扣柄）重播，隨機微調各關節，
// 讓劍與手臂每格轉得少、離頭、軀幹、腿、兩臂都有空隙，左掌順著劍柄，手肘不超過 140 度。正常與 1.25 倍的出招速度各量一次。
// 用法：SEED=9 SEC=240 CANDS=0,1,2 node gs_dash.mjs 錄影目錄 gsm 候選.bin 結果.bin（候選＝gs_dash.py 寫出的 float32 列，每條 12×41）
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createRequire } from 'node:module'
import { BODY_WIDTH, SLANT, gripClosure, playback, wristLimit } from '../../animation/weapon_play.mjs'
import { tracks } from '../../animation/weapon_tracks.mjs'
import { bowstring } from '../../animation/weapon_bow.mjs'
const T = createRequire(import.meta.url)('three'), [src, name, out, result, only] = process.argv.slice(2), sex = name[2], info = tracks[name]
const D = JSON.parse(gunzipSync(readFileSync(`${src}/clips${sex}.json.gz`))), bare = (b) => b.replace('mixamorig', ''), names = D.bones.map(bare), parent = D.parents.map(bare), clip = (n) => D.clips[n].same || n
const memo = {}, M = (m) => new T.Matrix4().fromArray(m)
const local = (n) => memo[n] ??= D.clips[n].frames.map((f) => { const w = f.map(M); return names.map((b, i) => { const p = names.indexOf(parent[i]), m = p < 0 ? w[i].clone() : w[p].clone().invert().multiply(w[i]), o = { p: new T.Vector3(), q: new T.Quaternion(), s: new T.Vector3() }; m.decompose(o.p, o.q, o.s); return o }) })
const raw = new Int16Array(new Uint8Array(readFileSync(new URL(`../${name}.bin`, import.meta.url))).buffer), width = 34 + 7 * info.gear.length, size = Math.max(...Object.values(info.ranges).map(([a, n]) => a + n + 1)), data = Float32Array.from(raw, (v) => v / 16000)
const GO = { MH_WALK: 2.6, MH_RUN: 4.6 }, RATE = { MH_WALK: 1.68, MH_RUN: 1.91, Dodge_Forward: 1.7 }, LOOP = /Idle|WALK|RUN|Walking|Strafe|Block$/
function actor() {
  const hero = new T.Group(), root = new T.Group(), B = {}; hero.add(root); names.forEach((n) => (B[n] = new T.Bone())); names.forEach((n, i) => (B[parent[i]] || root).add(B[n]))
  const objs = info.gear.map(() => new T.Group()); objs.forEach((o) => B.Spine2.add(o)); if (info.show) objs[0].add(bowstring(T))
  if (info.gear[1] === 'shield') { const s = new T.Group(); s.name = 'shieldStrap'; objs[1].add(s) }
  const play = playback(T, { ...info, ...(process.env.NODETOUR ? { detour: null } : {}), data, width, body: info.body && { at: size * width, ranges: info.body } }, B, objs, [() => {}, () => {}], SLANT[name.slice(0, 2)])
  let layers = []
  return (n, from) => {
    if (layers.at(-1)?.n !== n) { layers.forEach((l) => (l.out = true)); layers.push({ n, t: from * D.clips[clip(n)].dur, w: layers.length ? 0 : 1, fd: LOOP.test(n) && !/Block/.test(n) ? 0.13 : 0.08 }) }
    for (const l of layers) { l.w = Math.max(0, Math.min(1, l.w + (l.out ? -1 : 1) / 60 / l.fd)); l.t += (RATE[l.n] || 1) / 60 }
    layers = layers.filter((l) => l.w > 0 || !l.out)
    let sum = 0, L
    for (const l of layers) {
      const X = local(clip(l.n)), dur = D.clips[clip(l.n)].dur, u = LOOP.test(l.n) ? (l.t / dur) % 1 : Math.min(0.999, l.t / dur), x = u * (X.length - 1), i = Math.floor(x), f = x - i; l.time = u * dur; sum += l.w; L = l
      names.forEach((b, j) => { const a = X[i][j], e = X[i + 1][j], o = B[b], q = a.q.clone().slerp(e.q, f), p = a.p.clone().lerp(e.p, f); if (l === layers[0]) { o.quaternion.copy(q); o.position.copy(p); o.scale.copy(a.s) } else { o.quaternion.slerp(q, l.w / sum); o.position.lerp(p, l.w / sum) } })
    }
    const act = { time: L.time, timeScale: RATE[n] || 1, getClip: () => ({ duration: D.clips[clip(n)].dur }) }
    hero.position.z += (GO[n] || 0) / 60      // 真的往前走，拄杖的杖尾才會釘在地上；輸出時再扣掉
    hero.updateMatrixWorld(true); play.body(1, n, act, 1 / 60, hero); play(1, n, act, 1 / 60); hero.updateMatrixWorld(true)
    const z = hero.position.z, m = (o) => o.matrixWorld.toArray().map((v, i) => +(i === 14 ? v - z : v).toFixed(5)); return { W: names.map((b) => m(B[b])), G: objs.map((o) => (o.visible ? m(o) : null)), E: play.entry?.() }
  }
}
// 起點：做一段時間後切走。跑步取一圈的四個相位；急停＝跑完剛放開；收招＝出刀後半
const S = [['站', [['Idle', 0.6]]], ['架勢', [['Sword_Idle', 0.6]]], ['走', [['Idle', 0.2], ['MH_WALK', 0.9]]], ...(process.env.PHASES ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 6]).map((k) => (k / 8) * (D.clips[clip('MH_RUN')].dur / RATE.MH_RUN)).map((d, i) => ['跑' + (i + 1), [['Idle', 0.2], ['MH_RUN', 1.2 + d]]]), ['起跑', [['Idle', 0.2], ['MH_RUN', 0.2]]], ['架勢起跑', [['Sword_Idle', 0.3], ['MH_RUN', 0.2]]],
  ['急停', [['Idle', 0.2], ['MH_RUN', 1.2], ['Idle', 0.1]]], ['一刀收招', [['Sword_Idle', 0.3], ['MH_A1', 0.42]]], ['三刀收招', [['Sword_Idle', 0.3], ['MH_A3', 0.6]]], ['重擊收招', [['Sword_Idle', 0.3], ['MH_HV', 0.95]]], ['格擋中', [['Sword_Idle', 0.3], ['Sword_Block', 0.5]]]]
// 走跑反覆切換：短按 Shift、半途反悔。每 0.05～0.4 秒換一次
for (const d of process.env.TAPS ? [0.05, 0.1, 0.15, 0.2, 0.3, 0.4] : []) S.push([`連按${d}`, [['MH_WALK', 0.5], ...Array.from({ length: Math.round(1.6 / d) }, (_, i) => [i % 2 ? 'MH_WALK' : 'MH_RUN', d])]])
const E = only ? only.split(',') : ['Sword_Block', 'MH_A1', 'MH_HV', '1H_Melee_Attack_Chop', '1H_Melee_Attack_Stab', 'Dodge_Forward', 'Hit_Light', 'Idle', 'MH_WALK', 'Sword_Idle', 'MH_RUN', 'MH_JUMP', 'MH_SPIN', 'MH_TURN', 'MH_JUMP_START'], res = []

const C = new Float32Array(new Uint8Array(readFileSync(out)).buffer), per = 12 * 41, at = info.ranges.dash[0] * 41, R = [], V = (m, x = 0, y = 0, z = 0) => new T.Vector3(x, y, z).applyMatrix4(new T.Matrix4().fromArray(m)), I = (b) => names.indexOf(b)
const sep = (p, a, b) => { const d = b.clone().sub(a), t = Math.max(0, Math.min(1, p.clone().sub(a).dot(d) / d.lengthSq())); return p.distanceTo(d.multiplyScalar(t).add(a)) }
const use = S.filter(([k]) => /^(跑[1-4])$/.test(k)), Q4 = (m) => { const q = new T.Quaternion(); new T.Matrix4().fromArray(m).decompose(new T.Vector3(), q, new T.Vector3()); return q }
const HINGE = { m: [0.8, 0, -0.6], f: [0.9314, 0, -0.364] }[sex]
function elbows() { let bad = 0; for (let i = 1; i < 11; i++) for (const side of [1, -1]) { const h = new T.Vector3(...HINGE); h.z *= side; const y = new T.Vector3(0, 1, 0).applyQuaternion(new T.Quaternion().fromArray(data, at + i * 41 + (side < 0 ? 24 : 8)).normalize()), b = Math.atan2(y.dot(h.normalize().cross(new T.Vector3(0, 1, 0))), y.y) * 57.3; bad += Math.max(0, b - 140) + Math.max(0, 2 - b) } return bad }
function score() { let deep = 0, top = 0, jump = 0, joint = 0, palm = 0      // palm＝左手掌軸與劍柄的夾角：手腕位置貼著柄、掌心卻橫過來，看起來就是沒握住，柄尾還會戳進前臂
  for (const [from, steps] of use) { RATE.MH_A1 = from === '跑3' ? 1.25 : 1; const go = actor(); let last; for (const [n, sec] of steps) for (let i = 0; i < Math.round(sec * 60); i++) last = go(n, 0); let p = null, h0 = null, J0 = null
    const F = [last]; for (let i = 0; i < 16; i++) F.push(go('MH_A1', 0))
    F.forEach((f, i) => { const W = f.W, G = f.G[0], seg = [['LeftUpLeg', 'LeftLeg', 0.105], ['RightUpLeg', 'RightLeg', 0.105], ['LeftLeg', 'LeftFoot', 0.085], ['RightLeg', 'RightFoot', 0.085], ['LeftUpLeg', 'RightUpLeg', 0.13], ['Hips', 'Neck', 0.15], ['Neck', 'Head', 0.09]].map(([a, b, q]) => [V(W[I(a)]), V(W[I(b)]), q, 0]); seg.push([V(W[I('Head')]), V(W[I('Head')], 0, 0.22), 0.235, 0]); for (const s of ['Left', 'Right']) seg.push([V(W[I(s + 'Arm')]), V(W[I(s + 'ForeArm')]), 0.07, 1], [V(W[I(s + 'ForeArm')]), V(W[I(s + 'Hand')]), 0.055, 1])
      const x3 = new T.Vector3(1, 0, 0).transformDirection(new T.Matrix4().fromArray(G)), y3 = new T.Vector3(0, 1, 0).transformDirection(new T.Matrix4().fromArray(G))
      for (let z = -0.28; z < 1.36; z += 0.07) for (const s of [-0.07, 0.07]) { if (i < 1) continue; const x = V(G, 0, 0, z).addScaledVector(y3, z > 0.12 ? s : 0); for (const [a, b, q, arm] of seg) if (!arm || z > 0.2 || z < -0.19) deep += Math.max(0, q + 0.02 - sep(x, a, b)) }
      if (i) palm = Math.max(palm, V(W[I('LeftHand')], 0, 0, 1).sub(V(W[I('LeftHand')])).angleTo(V(G, 0, 0, 1).sub(V(G))) * 57.3)
      const inv = new T.Matrix4().fromArray(W[I('Spine2')]).invert(), q = Q4(inv.clone().multiply(new T.Matrix4().fromArray(G)).elements), h = V(W[I('LeftHand')]).applyMatrix4(inv), J = ['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand'].map((b) => { const P = parent[I(b)]; return Q4(new T.Matrix4().fromArray(W[I(P)]).invert().multiply(new T.Matrix4().fromArray(W[I(b)])).elements) })
      if (p) { top = Math.max(top, p.angleTo(q) * 57.3); jump = Math.max(jump, h.distanceTo(h0)); joint = Math.max(joint, ...J.map((a, k) => a.angleTo(J0[k]) * 57.3)) } p = q; h0 = h; J0 = J }) }
 return [deep * 40 + top * 2 + joint * 1.2 + 4 * elbows() + 3 * Math.max(0, palm - 22), +palm.toFixed(0), +deep.toFixed(2), +top.toFixed(0), +joint.toFixed(0), +(jump * 100).toFixed(0)] }
let seed = +(process.env.SEED || 1); const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }, gauss = () => Math.sqrt(-2 * Math.log(rnd())) * Math.cos(6.2832 * rnd())
const end = Date.now() + 1000 * +(process.env.SEC || 200), starts = process.env.CANDS.split(',').map(Number); let champ = null
const lay = (c, P) => { const base = C.subarray(c * per, c * per + per), q = new T.Quaternion(), e = new T.Quaternion(), v = new T.Vector3(); for (let i = 0; i < 12; i++) { const u = i / 11; for (let j = 0; j < 41; j++) data[at + i * 41 + j] = base[i * 41 + j]; if (!i || i === 11) continue; for (let j = 0; j < 8; j++) { v.set(0, 0, 0); for (let m = 0; m < 3; m++) { const w = Math.sin(Math.PI * (m + 1) * u); v.x += w * P[24 * m + 3 * j]; v.y += w * P[24 * m + 3 * j + 1]; v.z += w * P[24 * m + 3 * j + 2] } const l = v.length(); q.fromArray(base, i * 41 + 4 * j).normalize(); if (l > 1e-7) q.multiply(e.setFromAxisAngle(v.divideScalar(l), l)); q.toArray(data, at + i * 41 + 4 * j) } } }
starts.forEach((c, n) => { const stop = Date.now() + (end - Date.now()) / (starts.length - n); let P = new Float64Array(72); lay(c, P); let best = score(), size = 0.18, fail = 0; const from = best; while (Date.now() < stop) { const N = P.slice(), k = 1 + Math.floor(rnd() * 4); for (let i = 0; i < k; i++) { const j = Math.floor(rnd() * 24) * 3; for (let x = 0; x < 3; x++) N[j + x] += gauss() * size } lay(c, N); const s = score(); if (s[0] < best[0]) { best = s; P = N; fail = 0 } else if (++fail > 60) { size = Math.max(0.03, size * 0.75); fail = 0 } } console.log(name, c, from.join(' '), '→', best.join(' ')); if (!champ || best[0] < champ[0][0]) champ = [best, c, P] })
lay(champ[1], champ[2])
// 存檔前先把兩掌扣到同一根柄上（播放器平常會補這一步）：左手還沒到位就出刀時播放器不扣柄，直接照資料走，資料本身就要是扣好的樣子，不然劍會多甩十幾度
{ const F = D.clips.Idle.frames[0].map(M), B = [0, 1].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((b, k, a) => { const side = s ? 'Right' : 'Left', o = new T.Bone(); o.position.setFromMatrixPosition(F[I(k ? side + a[k - 1] : 'Spine2')].clone().invert().multiply(F[I(side + b)])); return o })), close = gripClosure(T, B), bend = wristLimit(T)
  for (let i = 1; i < 11; i++) { B.forEach((o, j) => o.quaternion.fromArray(data, at + i * 41 + 4 * j).normalize()); for (let k = 0; k < 6; k++) { bend(B[3].quaternion, 1); bend(B[7].quaternion, -1); close() } B.forEach((o, j) => { const a = at + i * 41 + 4 * j; if (o.quaternion.dot(new T.Quaternion().fromArray(data, a - 41)) < 0) o.quaternion.set(-o.quaternion.x, -o.quaternion.y, -o.quaternion.z, -o.quaternion.w); o.quaternion.toArray(data, a) }) } }
writeFileSync(result, Buffer.from(Int16Array.from(data.subarray(at, at + per), (v) => Math.round(v * 16000)).buffer))

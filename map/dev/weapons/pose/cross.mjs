// 交叉切換測試（一）：真的播放器＋錄到的角色片段，從每一種狀態切進每一種動作，60 Hz 逐格輸出整副骨架與武器。
// 用法：node cross.mjs 錄影目錄 gsm 輸出.json [carry]；接著用 cross.py 檢查穿插與速度。需要專案的 three@0.128。
import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { createRequire } from 'node:module'
import { BODY_WIDTH, SLANT, playback } from '../../animation/weapon_play.mjs'
import { tracks } from '../../animation/weapon_tracks.mjs'
import { bowstring } from '../../animation/weapon_bow.mjs'
const T = createRequire(import.meta.url)('three'), [src, name, out, carry, only] = process.argv.slice(2), sex = name[2], info = tracks[name]
const D = JSON.parse(gunzipSync(readFileSync(`${src}/clips${sex}.json.gz`))), bare = (b) => b.replace('mixamorig', ''), names = D.bones.map(bare), parent = D.parents.map(bare), clip = (n) => D.clips[n].same || n
const BIN = !out.endsWith('.json'), PER = (names.length + info.gear.length) * 16 + 10
const memo = {}, M = (m) => new T.Matrix4().fromArray(m)
const local = (n) => memo[n] ??= D.clips[n].frames.map((f) => { const w = f.map(M); return names.map((b, i) => { const p = names.indexOf(parent[i]), m = p < 0 ? w[i].clone() : w[p].clone().invert().multiply(w[i]), o = { p: new T.Vector3(), q: new T.Quaternion(), s: new T.Vector3() }; m.decompose(o.p, o.q, o.s); return o }) })
const raw = new Int16Array(new Uint8Array(readFileSync(new URL(`../${name}.bin`, import.meta.url))).buffer), width = 34 + 7 * info.gear.length, size = Math.max(...Object.values(info.ranges).map(([a, n]) => a + n + 1)), data = Float32Array.from(raw, (v) => v / 16000)
const GO = { MH_WALK: 2.6, MH_RUN: 4.6 }, RATE = { MH_WALK: 1.68, MH_RUN: 1.91, Dodge_Forward: 1.7 }, LOOP = /Idle|WALK|RUN|Walking|Strafe|Block$/
function actor() {
  const grip = [1, 1], hero = new T.Group(), root = new T.Group(), B = {}; hero.add(root); names.forEach((n) => (B[n] = new T.Bone())); names.forEach((n, i) => (B[parent[i]] || root).add(B[n]))
  const objs = info.gear.map(() => new T.Group()); objs.forEach((o) => B.Spine2.add(o)); if (info.show) objs[0].add(bowstring(T))
  if (info.gear[1] === 'shield') { const s = new T.Group(); s.name = 'shieldStrap'; objs[1].add(s) }
  const play = playback(T, { ...info, data, width, body: info.body && { at: size * width, ranges: info.body } }, B, objs, [(v) => (grip[0] = v), (v) => (grip[1] = v)], SLANT[name.slice(0, 2)] || 0)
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
    const z = hero.position.z, m = (o) => o.matrixWorld.toArray().map((v, i) => +(i === 14 ? v - z : v).toFixed(5)); 
    if (BIN) { const r = new Float32Array(PER); names.forEach((b, i) => r.set(m(B[b]), i * 16)); objs.forEach((o, i) => r.set(m(o), (names.length + i) * 16)); r[PER - 10] = grip[0]; r[PER - 9] = grip[1]; r[PER - 2] = +!!objs[2]?.visible; return r }
    return { W: names.map((b) => m(B[b])), G: objs.map((o) => (o.visible ? m(o) : null)) }
  }
}
// 起點：做一段時間後切走。跑步取一圈的四個相位；急停＝跑完剛放開；收招＝出刀後半
const S = [['站', [['Idle', 0.6]]], ['架勢', [['Sword_Idle', 0.6]]], ['走', [['Idle', 0.2], ['MH_WALK', 0.9]]], ...[0, 0.083, 0.166, 0.25].map((d, i) => ['跑' + (i + 1), [['Idle', 0.2], ['MH_RUN', 1.2 + d]]]), ['起跑', [['Idle', 0.2], ['MH_RUN', 0.2]]], ['架勢起跑', [['Sword_Idle', 0.3], ['MH_RUN', 0.2]]],
  ['急停', [['Idle', 0.2], ['MH_RUN', 1.2], ['Idle', 0.1]]], ['一刀收招', [['Sword_Idle', 0.3], ['MH_A1', 0.42]]], ['三刀收招', [['Sword_Idle', 0.3], ['MH_A3', 0.6]]], ['重擊收招', [['Sword_Idle', 0.3], ['MH_HV', 0.95]]], ['格擋中', [['Sword_Idle', 0.3], ['Sword_Block', 0.5]]]]
if (process.env.MORE) S.push(['後退', [['Walking_Backwards', 0.8]]], ['左移', [['Running_Strafe_Left', 0.7]]], ['右移', [['Running_Strafe_Right', 0.7]]], ['二刀收招', [['MH_A2', 0.4]]], ['審判收招', [['MH_JUDGE', 0.95]]], ['旋身收招', [['MH_SPIN', 0.55]]], ['跳斬收招', [['MH_JUMP', 0.6]]], ['空中', [['MH_JUMP_START', 0.3], ['MH_JUMP_AIR', 0.2]]], ['翻滾後', [['Dodge_Forward', 0.5]]], ['受擊中', [['Hit_Light', 0.25]]])
// 走跑反覆切換：短按 Shift、半途反悔。每 0.05～0.4 秒換一次
for (const d of process.env.TAPS ? [0.05, 0.1, 0.15, 0.2, 0.3, 0.4] : []) S.push([`連按${d}`, [['MH_WALK', 0.5], ...Array.from({ length: Math.round(1.6 / d) }, (_, i) => [i % 2 ? 'MH_WALK' : 'MH_RUN', d])]])
const E = only ? only.split(',') : ['Sword_Block', 'MH_A1', 'MH_HV', '1H_Melee_Attack_Chop', '1H_Melee_Attack_Stab', 'Dodge_Forward', 'Hit_Light', 'Idle', 'MH_WALK', 'Sword_Idle', 'MH_RUN', 'MH_JUMP', 'MH_SPIN', 'MH_TURN', 'MH_JUMP_START'], res = []
for (const [from, steps] of S) for (const to of E) {
  if (steps.at(-1)[0] === to || (from === '急停' && to === 'Idle') || (process.env.PAIRS && !process.env.PAIRS.split(',').includes(from + '→' + to))) continue
  const go = actor(); let last
  const F = []; for (const [n, sec] of steps) for (let i = 0; i < Math.round(sec * 60); i++) { last = go(n, 0); if (process.env.TAPS) F.push(last) }
  if (!process.env.TAPS) F.push(last); for (let i = 0; i < +(process.env.FRAMES || 24); i++) F.push(go(to, 0)); res.push({ from, to, F })
}
// 輸出前綴不帶 .json：寫成 replay.mjs 的格式（省記憶體），給 touch.py 查穿插用
if (!BIN) writeFileSync(out, JSON.stringify({ names, gear: info.gear, res }))
else {
  const rows = res.flatMap((r) => r.F), tags = res.flatMap(({ from, to, F }) => F.map((_, i) => [(i ? '' : '~') + from + '→' + to, i ? to : from, i, 1]))
  const buf = new Float32Array(rows.length * PER); rows.forEach((r, i) => buf.set(r, i * PER)); writeFileSync(out + '.bin', Buffer.from(buf.buffer)); writeFileSync(out + '.json', JSON.stringify({ names, gear: info.gear, per: PER, tags, both: info.both, rows: Object.fromEntries(Object.entries(info.ranges).map(([k, v]) => [k, v[1]])) }))
}
console.log(name, carry === 'carry' ? '扛肩' : '', res.length, '組切換')

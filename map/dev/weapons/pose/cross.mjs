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
const FPS = +(process.env.FPS || 60) // 量幾格一秒（遊戲有人跑 120、144）；FRAMES 仍以 60 格為單位
const memo = {}, M = (m) => new T.Matrix4().fromArray(m)
const local = (n) => memo[n] ??= D.clips[n].frames.map((f) => { const w = f.map(M); return names.map((b, i) => { const p = names.indexOf(parent[i]), m = p < 0 ? w[i].clone() : w[p].clone().invert().multiply(w[i]), o = { p: new T.Vector3(), q: new T.Quaternion(), s: new T.Vector3() }; m.decompose(o.p, o.q, o.s); return o }) })
const raw = new Int16Array(new Uint8Array(readFileSync(new URL(`../${name}.bin`, import.meta.url))).buffer), width = 34 + 7 * info.gear.length, size = Math.max(...Object.values(info.ranges).map(([a, n]) => a + n + 1)), data = Float32Array.from(raw, (v) => v / 16000)
const GO = { MH_WALK: 2.6, MH_RUN: 4.6 }, RATE = { MH_WALK: 1.68, MH_RUN: 1.91, Dodge_Forward: 1.7 }, LOOP = /Idle|WALK|RUN|Walking|Strafe|Block$/
// 出招照遊戲的時間走（index.html 的 atkClipT 與技能的 pose）：命中時刻、片段裡的命中點、整招多久；遊戲每格直接指定片段時間，timeScale 是 0
const PACE = { GS_SWEEP: [0.36, 0.36, 0.85], GS_CRAG: [0.52, 0.52, 0.95], TW_CROSS: [0.303, 0.303, 0.52], MH_A1: [0.22, 0.188, 0.44], MH_A2: [0.2, 0.26, 0.42], MH_A3: [0.3, 0.336, 0.64], MH_HV: [0.24, 0.657, 0.66], MH_KICK: [0.2, 0.39, 0.46], MH_SPIN: [0.26, 0.35, 0.6], MH_JUMP: [0.32, 0.45, 0.62], MH_TURN: [0.12, 0.2, 0.34], MH_THRUST: [0.24, 0.3, 0.5], MH_JUDGE: [0.45, 0.45, 1], MH_REAP: [0.35, 0.35, 0.9], '1H_Melee_Attack_Chop': [0.26, 0.235, 0.56], '1H_Melee_Attack_Stab': [0.22, 0.215, 0.46], '1H_Melee_Attack_Slice_Diagonal': [0.12, 0.175, 0.3], '1H_Melee_Attack_Slice_Horizontal': [0.12, 0.172, 0.3] }, HASTE = +(process.env.HASTE || 1)
// 蓄力重擊：先舉劍等 0.9 秒才放開（HOLD 秒之前是蓄力段）
const HOLD = 0.9, atkTime = (n, t, dur) => { let [hit, imp, end] = PACE[n], c = 0; if (n === 'MH_HV') { const k = Math.min(1, t / HOLD); c = 0.6 * (0.12 + 0.38 * (1 - (1 - k) ** 2)); if (t < HOLD) return c; t -= HOLD } t *= HASTE; return t <= hit ? c + (t / hit) * (imp - c) : imp + Math.min(1, (t - hit) / (end - hit)) * (dur - imp) * 0.8 }
// LIB=1（route.py 用）：每次切換把整個姿勢庫都當中途點試一遍，記下每一個的代價，不輸出逐格
const seen = {}, rows = Object.entries(info.ranges).filter(([k]) => /^up:/.test(k) && k !== 'up:Death_A' && (!/:(GS|TW)_/.test(k) || k === 'up:' + only)).flatMap(([k, [a, n]]) => Array.from({ length: Math.floor(n / 2) + 1 }, (_, i) => [k, +((2 * i) / n).toFixed(4), a + 2 * i])).filter(([, , r]) => data[r * width + 32] > 0.98 && data[r * width + 33] > 0.98).map(([k, u]) => [k, u])
const scout = process.env.LIB ? { library: [null, ...rows, ...[0.08, 0.16, 0.24, 0.32, 0.4].map((u) => ['pivot', u])], report: (entry, costs, way, frames) => { const e = (seen[entry] ??= { n: 0, frames, costs: costs.map(() => [0, 0, 0]) }); e.n++; costs.forEach((c, i) => c.forEach((v, j) => { if (j === 0 ? v > e.costs[i][0] : v > e.costs[i][j]) e.costs[i][j] = v })) } } : process.env.NOVIA ? { via: null } : process.env.VIA ? { via: { ...info.via, ...JSON.parse(process.env.VIA) } } : {}
function actor() {
  const hero = new T.Group(), root = new T.Group(), B = {}; hero.add(root); names.forEach((n) => (B[n] = new T.Bone())); names.forEach((n, i) => (B[parent[i]] || root).add(B[n]))
  const objs = info.gear.map(() => new T.Group()); objs.forEach((o) => B.Spine2.add(o)); if (info.show) objs[0].add(bowstring(T))
  if (info.gear[1] === 'shield') { const s = new T.Group(); s.name = 'shieldStrap'; objs[1].add(s) }
  const play = playback(T, { ...info, ...(process.env.NODETOUR ? { detour: null } : {}), ...(process.env.DET ? { detour: { ...info.detour, ...JSON.parse(process.env.DET) } } : {}), ...(process.env.NOBACK ? { back: null } : {}), ...scout, data, width, body: info.body && { at: size * width, ranges: info.body } }, B, objs, [() => {}, () => {}], SLANT[name.slice(0, 2)])
  let layers = []
  return (n, from, up = 1) => {
    if (layers.at(-1)?.n !== n) { layers.forEach((l) => (l.out = true)); layers.push({ n, t: from * D.clips[clip(n)].dur, w: layers.length ? 0 : 1, fd: LOOP.test(n) && !/Block/.test(n) ? 0.13 : 0.08 }) }
    for (const l of layers) { l.w = Math.max(0, Math.min(1, l.w + (l.out ? -1 : 1) / FPS / l.fd)); l.t += (RATE[l.n] || 1) / FPS }
    layers = layers.filter((l) => l.w > 0 || !l.out)
    let sum = 0, L
    for (const l of layers) {
      const X = local(clip(l.n)), dur = D.clips[clip(l.n)].dur, u = LOOP.test(l.n) ? (l.t / dur) % 1 : Math.min(0.999, (PACE[l.n] ? atkTime(l.n, l.t, dur) : l.t) / dur), x = u * (X.length - 1), i = Math.floor(x), f = x - i; l.time = u * dur; sum += l.w; L = l
      names.forEach((b, j) => { const a = X[i][j], e = X[i + 1][j], o = B[b], q = a.q.clone().slerp(e.q, f), p = a.p.clone().lerp(e.p, f); if (l === layers[0]) { o.quaternion.copy(q); o.position.copy(p); o.scale.copy(a.s) } else { o.quaternion.slerp(q, l.w / sum); o.position.lerp(p, l.w / sum) } })
    }
    const act = { time: L.time, timeScale: PACE[n] ? 0 : RATE[n] || 1, getClip: () => ({ duration: D.clips[clip(n)].dur }) }
    hero.position.z += (GO[n] || 0) / FPS      // 真的往前走，拄杖的杖尾才會釘在地上；輸出時再扣掉
    hero.updateMatrixWorld(true); play.body(up, n, act, 1 / FPS, hero); const K = play(up, n, act, 1 / FPS); hero.updateMatrixWorld(true)
    const z = hero.position.z, m = (o) => o.matrixWorld.toArray().map((v, i) => +(i === 14 ? v - z : v).toFixed(5)); return { W: names.map((b) => m(B[b])), G: objs.map((o) => (o.visible ? m(o) : null)), E: play.entry?.(), K, U: +(L.time / D.clips[clip(n)].dur).toFixed(4) }
  }
}
// STOW=1：武器全程背在背上（掛腰間），看走、跑、跳、翻滾、受擊時手臂與頭髮會不會掃到。
// 起點：做一段時間後切走（FROM=架勢,站 只測這幾種）。跑步取一圈的四個相位；急停＝跑完剛放開；收招＝出刀後半
const S = [['站', [['Idle', 0.6]]], ['架勢', [['Sword_Idle', 0.6]]], ['走', [['Idle', 0.2], ['MH_WALK', 0.9]]], ...(process.env.PHASES ? [0, 1, 2, 3, 4, 5, 6, 7] : [0, 2, 4, 6]).map((k) => (k / 8) * (D.clips[clip('MH_RUN')].dur / RATE.MH_RUN)).map((d, i) => ['跑' + (i + 1), [['Idle', 0.2], ['MH_RUN', 1.2 + d]]]), ['起跑', [['Idle', 0.2], ['MH_RUN', 0.2]]], ['架勢起跑', [['Sword_Idle', 0.3], ['MH_RUN', 0.2]]],
  ['急停', [['Idle', 0.2], ['MH_RUN', 1.2], ['Idle', 0.1]]], ['一刀收招', [['Sword_Idle', 0.3], ['MH_A1', 0.39]]], ['二刀收招', [['Sword_Idle', 0.3], ['MH_A1', 0.39], ['MH_A2', 0.38]]], ['三刀收招', [['Sword_Idle', 0.3], ['MH_A3', 0.63]]], ['重擊收招', [['Sword_Idle', 0.3], ['MH_HV', 1.55]]], ['剛拔出', [['Idle', 0.1, 0, 0], ['Idle', 0.45, 0, 1]]], ['格擋中', [['Sword_Idle', 0.3], ['Sword_Block', 0.5]]],
  ...(process.env.FROM ? [['崩山收招', [['Sword_Idle', 0.3], ['GS_CRAG', 1.1]]], ['橫掃收招', [['Sword_Idle', 0.3], ['GS_SWEEP', 0.85]]], ['交叉收招', [['Sword_Idle', 0.3], ['TW_CROSS', 0.85]]], ['直劈收招', [['Sword_Idle', 0.3], ['1H_Melee_Attack_Chop', 0.55]]], ['迴旋收招', [['Sword_Idle', 0.3], ['MH_SPIN', 0.6]]], ['突刺收招', [['Sword_Idle', 0.3], ['1H_Melee_Attack_Stab', 0.45]]], ['審判收招', [['Sword_Idle', 0.3], ['MH_JUDGE', 1]]], ['審判半途', [['Sword_Idle', 0.3], ['MH_JUDGE', 0.6]]]] : [])] // 技能收招只有 FROM 指名才測
// 起跑、停步走到一半就換動作：半途的時刻多取幾個（挑中途點、算避讓時同一個鍵要一起過）
if (process.env.PHASES) for (const [k, l] of Object.entries({ 起跑: [0.08, 0.14, 0.26, 0.32, 0.4], 架勢起跑: [0.08, 0.14, 0.28, 0.35, 0.45], 急停: [0.04, 0.16, 0.24, 0.32, 0.4] })) for (const t of l) S.push([k + t, k === '急停' ? [['Idle', 0.2], ['MH_RUN', 1.2], ['Idle', t]] : [[k === '起跑' ? 'Idle' : 'Sword_Idle', 0.3], ['MH_RUN', t]]])
// 走跑反覆切換：短按 Shift、半途反悔。每 0.05～0.4 秒換一次
for (const d of process.env.TAPS ? [0.05, 0.1, 0.15, 0.2, 0.3, 0.4] : []) S.push([`連按${d}`, [['MH_WALK', 0.5], ...Array.from({ length: Math.round(1.6 / d) }, (_, i) => [i % 2 ? 'MH_WALK' : 'MH_RUN', d])]])
// SOLO=1：不經切換，從第 0 格直接播那一招（arm_clear.mjs 量招式本身用）
if (process.env.SOLO) S.splice(0, S.length, ['單獨', []])
const E = only ? only.split(',') : ['Sword_Block', 'MH_A1', 'MH_HV', '1H_Melee_Attack_Chop', '1H_Melee_Attack_Stab', 'Dodge_Forward', 'Hit_Light', 'Idle', 'MH_WALK', 'Sword_Idle', 'MH_RUN', 'MH_JUMP', 'MH_SPIN', 'MH_TURN', 'MH_JUMP_START'], res = []
// FLOW=1（或流程名稱）：整套流程連著走（不是只看切入的 0.4 秒），每一步列成一組。[動作, 秒數, 拔收進度起, 訖]
const FLOW = { 平時: [['Idle', 1.5], ['MH_WALK', 1.3], ['MH_RUN', 1.4], ['Idle', 1.6], ['MH_RUN', 1], ['MH_WALK', 1.2], ['Idle', 0.8]], 出招: [['Idle', 0.1, 0, 0], ['Idle', 0.46, 0, 1], ['MH_A1', 0.39], ['MH_A2', 0.38], ['MH_A3', 0.64], ['Sword_Idle', 1.2], ['MH_HV', 1.56], ['Sword_Idle', 0.8], ['MH_RUN', 1], ['MH_A1', 0.44], ['Sword_Idle', 0.6], ['Idle', 1], ['Idle', 0.7, 1, 0]], 移動出招: [['Idle', 0.3], ['MH_WALK', 0.8], ['MH_A1', 0.39], ['MH_A2', 0.38], ['MH_A3', 0.64], ['Sword_Idle', 0.017], ['MH_WALK', 1], ['MH_RUN', 0.8], ['MH_JUMP', 0.62], ['Sword_Idle', 0.017], ['MH_RUN', 1], ['MH_HV', 1.56], ['Sword_Idle', 0.3], ['Dodge_Forward', 0.56], ['Sword_Idle', 0.5], ['MH_RUN', 0.6], ['Dodge_Forward', 0.56], ['Sword_Idle', 0.017], ['MH_RUN', 0.5]], 跑步拔收: [['Idle', 0.3], ['MH_RUN', 0.6], ['MH_RUN', 0.7, 1, 0], ['MH_RUN', 0.3, 0, 0], ['MH_RUN', 0.46, 0, 1], ['MH_A1', 0.44], ['Sword_Idle', 0.017], ['Idle', 0.5], ['MH_WALK', 0.7, 1, 0], ['MH_WALK', 0.3, 0, 0], ['MH_WALK', 0.46, 0, 1], ['MH_A1', 0.44]] }
if (process.env.FLOW) for (const [from, steps] of Object.entries(FLOW)) {
  if (process.env.FLOW !== '1' && !process.env.FLOW.split(',').includes(from)) continue
  const go = actor(); let last = null, k = 0
  for (const [n, sec, a = 1, b = 1] of steps) { const F = last ? [last] : [], c = Math.round(sec * FPS); for (let i = 1; i <= c; i++) F.push((last = go(n, 0, a + ((b - a) * i) / c))); res.push({ from: from + ++k, to: a < b ? '拔 ' + n : a > b ? '收 ' + n : n, F }) }
}
else for (const [from, steps] of S) for (const to of E) {
  if (process.env.FROM && !process.env.FROM.split(',').includes(from)) continue
  if (steps.at(-1)?.[0] === to || (/^急停/.test(from) && to === 'Idle')) continue
  const go = actor(), F = []; for (const [n, sec, a = 1, b = 1] of steps) { const c = Math.round(sec * FPS); for (let i = 1; i <= c; i++) F.push(go(n, 0, process.env.STOW ? 0 : a + ((b - a) * i) / c)) }
  if (!process.env.TAPS) F.splice(0, F.length - +(process.env.LEAD || 1)); for (let i = 0; i < Math.round((+(process.env.FRAMES || 24) * FPS) / 60); i++) F.push(go(to, 0, process.env.STOW ? 0 : 1)); res.push({ from, to, F })
}
if (process.env.LIB) { writeFileSync(out, JSON.stringify({ library: scout.library, seen })); process.exit() }
writeFileSync(out, JSON.stringify({ names, gear: info.gear, res })); console.log(name, carry === 'carry' ? '扛肩' : '', res.length, '組切換')

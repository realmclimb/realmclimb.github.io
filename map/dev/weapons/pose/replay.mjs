// 逐格重播：用遊戲錄下的身體（capture.py 的錄影）＋遊戲真正載入的播放器與資料檔，輸出每格骨架與武器，給 verify.py 檢查。
// 用法：node replay.mjs 錄影目錄 shm 輸出前綴；加 --tour 改讀 tour.py 的錄影、用目前的程式與資料重算，並印出與實錄差多少（-v 分狀態）；再加 --real 直接輸出遊戲實錄的骨架與武器
import { gunzipSync } from 'node:zlib'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tracks } from '../../animation/weapon_tracks.mjs'
import { playback, stance } from '../../animation/weapon_play.mjs'
import { bowstring, HOOK } from '../../animation/weapon_bow.mjs'
import { BODY_WIDTH } from '../../animation/weapon_play.mjs'
const T = createRequire(import.meta.url)('three'), [src, name, out] = process.argv.slice(2), t = tracks[name], V = (...a) => new T.Vector3(...a)
const open = (f) => JSON.parse(gunzipSync(readFileSync(f))), raw = Float32Array.from(new Int16Array(new Uint8Array(readFileSync(new URL('../' + name + '.bin', import.meta.url))).buffer), (v) => v / 16000)
const width = 34 + 7 * t.gear.length, size = Math.max(...Object.values(t.ranges).map(([a, n]) => a + n + 1)), clip = { data: raw, width, ...t, body: t.body && { at: size * width, ranges: t.body } }
const REAL = process.argv.includes('--real'), TOUR = process.argv.includes('--tour'), tape = TOUR ? JSON.parse(readFileSync(`${src}/${name}.tour.json`)) : open(`${src}/${name}.json.gz`), moves = TOUR ? null : open(`${src}/moves${name[2]}.json.gz`), short = (b) => b.replace('mixamorig', ''), names = tape.bones.map(short)
const hero = new T.Group(), bones = {}, parent = Object.fromEntries(tape.bones.map((b, i) => [short(b), short(tape.parents[i])]))
names.forEach((n) => (bones[n] = new T.Bone())); names.forEach((n) => (bones[parent[n]] || hero).add(bones[n]))
const objects = t.gear.map(() => new T.Group()); objects.forEach((o) => bones.Spine2.add(o)); if (t.show) objects[0].add(bowstring(T))
if (t.gear[1] === 'shield') { const s = new T.Group(); s.name = 'shieldStrap'; objects[1].add(s) }
const make = () => playback(T, clip, bones, objects, [(v) => (grip[0] = v), (v) => (grip[1] = v)], 0), grip = [0, 0]
let play = make(), was = 0
// 錄影裡的身體已經含「錄影當時」的腰腿軌；之後改過腰腿軌的話，要把差值補上去，不然看到的還是舊的上身與頭（BODY0＝錄影當時那一段，<組>.body0.bin）
const base0 = [process.env.BODY0 || `${src}/${name}.body0.bin`, `/dev/shm/p3/rec/${name}.body0.bin`].find((f) => existsSync(f)); let shift = null
if (process.argv.includes('--tour') && !process.argv.includes('--real') && t.body && base0) {
  const old = new Int16Array(new Uint8Array(readFileSync(base0)).buffer), at = size * width, d = new Float32Array(raw.length - at), a = new T.Quaternion(), b = new T.Quaternion(); let far = 0
  for (let i = 0; i < d.length; i += BODY_WIDTH) { for (let k = 0; k < 3; k++) d[i + k] = raw[at + i + k] - old[i + k] / 16000; for (let k = 3; k < BODY_WIDTH; k += 4) { a.set(old[i + k], old[i + k + 1], old[i + k + 2], old[i + k + 3]).normalize(); b.fromArray(raw, at + i + k).normalize(); far = Math.max(far, a.angleTo(b)); a.invert().multiply(b).toArray(d, i + k) } }
  if (far > 0.01) shift = () => stance(T, { body: { at: 0, ranges: t.body }, data: d }, bones)
}
let lift = shift?.()
const m = new T.Matrix4(), inv = {}, p = V(), q = new T.Quaternion(), s1 = V()
function pose(list, order) {
  const W = {}
  list.forEach((a, i) => { m.fromArray(a).decompose(p, q, s1); W[order[i]] = new T.Matrix4().compose(p, q, TOUR ? s1 : V(1, 1, 1)) })
  for (const n of names) if (W[n]) (parent[n] in W ? m.copy(W[parent[n]]).invert().multiply(W[n]) : m.copy(W[n])).decompose(bones[n].position, bones[n].quaternion, bones[n].scale)
}
const rows = [], tags = [], spans = [], per = names.length * 16 + objects.length * 16 + 2 + 3 + 3 + 2
function step(list, order, n, time, dur, prog, tag) {
  if (Math.abs(prog - was) > 0.5) play = make() // 錄影接點：拔收進度跳掉，遊戲裡不會發生，重新開始不混合
  was = prog
  hero.position.z += n === 'MH_WALK' ? 2.6 / 60 : n === 'MH_RUN' ? 4.6 / 60 : 0 // 真的往前走，才看得出杖尾有沒有釘在地上；存檔時再扣掉
  pose(list, order); hero.updateMatrixWorld(true)
  const act = { time, timeScale: 1, getClip: () => ({ duration: dur }) }; play.body(prog, n, act, 1 / 60, hero); hero.updateMatrixWorld(true); const key = play(prog, n, act, 1 / 60), row = key ? Math.floor(t.ranges[key][1] * (key === 'draw' ? prog : Math.min(1, time / dur))) : 0; hero.updateMatrixWorld(true)
  const r = [], z = hero.position.z, own = (o) => { const e = [...o.matrixWorld.elements]; e[14] -= z; return e }, at = (v) => [v.x, v.y, v.z - z]; for (const b of names) r.push(...own(bones[b])); for (const o of objects) r.push(...own(o))
  r.push(...grip); const cord = objects[0].getObjectByName('bowString'); r.push(...(cord ? at(V(0, -0.5, 0).applyMatrix4(cord.children[0].matrixWorld)) : [0, 0, 0])); r.push(...at(V(...HOOK.hand).applyMatrix4(bones.RightHand.matrixWorld)), t.show ? +objects[2].visible : 0, +(t.nock?.[key] || []).some(([a, b]) => row >= a && row <= b))
  rows.push(Float32Array.from(r)); tags.push([tag, n, +(time / dur).toFixed(3), +prog.toFixed(3)])
}
let cut = 0
if (TOUR) replayTour()
else {
  for (const f of tape.frames) step(f.base, names, f.cur, f.t, f.dur, f.p, f.s)
  cut = tags.length
  for (const f of tape.frames) if (/^back/.test(f.s)) step(f.base, names, f.cur, f.t, f.dur, 1, f.s.replace('back', '') + '持械') // 手上拿著武器的平時站、走、跑
  const draw = tape.frames.filter((f) => f.s === 'back')[0]; for (let i = 0; i <= 42; i++) step(draw.base, names, 'Idle', 0.3, draw.dur, Math.max(0, 1 - i / 41.4), 'sheathe') // 收刀：進度倒著走
  for (const f of moves.frames) if (f.n !== '__split') step(f.base, moves.bones.map(short), f.n, f.t, f.dur, f.p, 'm:' + f.tag)
}
// 遊戲實錄：每格的身體、時間、片段、角色位置都是遊戲給的；武器與手臂重新算一次
function replayTour() {
  const u = readFileSync(`${src}/${name}.tour.bin`), all = new Float32Array(new Uint8Array(u).buffer), nb = names.length, wide = tape.per, order = t.gear.map((g) => tape.gear.indexOf(g)); let far = 0, at0 = ''; const each = {}
  for (let i = 0; i < tape.tags.length; i++) {
    const r = all.subarray(i * wide, (i + 1) * wide), o = nb * 32 + tape.gear.length * 16, [dt, prog, time, dur, rate] = r.subarray(o + 16, o + 21), [tag, n] = tape.tags[i], warm = tag[0] === '~'
    if (!i || tag === '~~') { play = make(); lift = shift?.() } // 錄影接點
    was = prog
    m.fromArray(r, o).decompose(hero.position, hero.quaternion, hero.scale)
    pose(names.map((_, j) => r.subarray(j * 16, j * 16 + 16)), names); hero.updateMatrixWorld(true)
    const act = { time, timeScale: rate, loop: /Idle|IDLE|WALK|RUN$|Walking|Strafe|Block$|BLOCK$/.test(n) ? 2201 : 2200, getClip: () => ({ duration: dur }) }
    if (lift) { lift(prog, n, act, dt, hero); hero.updateMatrixWorld(true) }
    const key = play(prog, n, act, dt), row = key ? Math.floor(t.ranges[key][1] * (key === 'draw' ? prog : Math.min(1, time / dur))) : 0; hero.updateMatrixWorld(true)
    const inv = m.copy(hero.matrixWorld).invert().clone(), out = [], put = (w) => out.push(...m.multiplyMatrices(inv, w).elements), pt = (v) => v.applyMatrix4(inv).toArray()
    for (const b of names) put(bones[b].matrixWorld)
    for (const x of objects) put(x.matrixWorld)
    const cord = objects[0].getObjectByName('bowString')
    out.push(...grip, ...(cord ? pt(V(0, -0.5, 0).applyMatrix4(cord.children[0].matrixWorld)) : [0, 0, 0]), ...pt(V(...HOOK.hand).applyMatrix4(bones.RightHand.matrixWorld)), t.show ? +objects[2].visible : 0, +(t.nock?.[key] || []).some(([a, b]) => row >= a && row <= b))
    if (REAL) { out.splice(0, nb * 16, ...r.subarray(nb * 16, nb * 32)); order.forEach((g, j) => out.splice((nb + j) * 16, 16, ...r.subarray((nb * 2 + g) * 16, (nb * 2 + g + 1) * 16))); if (t.show) out[out.length - 2] = r[o + 21 + tape.gear.indexOf('arrow')] }
    spans.push(+dt.toFixed(5)); rows.push(Float32Array.from(out)); tags.push([tag, n, +(time / dur).toFixed(3), +prog.toFixed(3)])
    if (!warm) for (const [j, k, b] of [...['LeftHand', 'RightHand'].map((b) => [names.indexOf(b) * 16, (nb + names.indexOf(b)) * 16, b]), ...order.flatMap((g, j) => (t.gear[j] === 'arrow' && !(objects[j].visible && r[o + 21 + g]) ? [] : [[(nb + j) * 16, (nb * 2 + g) * 16, t.gear[j]]]))]) { const d = Math.hypot(...[12, 13, 14].map((e) => out[j + e] - r[k + e])); each[tag] = Math.max(each[tag] || 0, d); if (d > far) { far = d; at0 = i + ' ' + tag + ' ' + b } }
  }
  if (process.argv.includes('-v')) console.log(Object.entries(each).filter((x) => x[1] > 0.01).map(([k, v]) => k + ' ' + (v * 100).toFixed(1)).join('、'))
  console.log('與遊戲實錄最大差', (far * 100).toFixed(2), '公分@', at0)
}
const buf = new Float32Array(rows.length * per); rows.forEach((r, i) => buf.set(r, i * per)); writeFileSync(out + '.bin', Buffer.from(buf.buffer)); writeFileSync(out + '.json', JSON.stringify({ names, gear: t.gear, per, tags, both: t.both, dt: spans.length ? spans : undefined, rows: Object.fromEntries(Object.entries(t.ranges).map(([k, v]) => [k, v[1]])) }))
console.log(name, rows.length, '格', '動作', [...new Set(tags.map((x) => x[1]))].join(' '), cut)

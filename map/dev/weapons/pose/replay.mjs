// 逐格重播：用遊戲錄下的身體（capture.py 的錄影）＋遊戲真正載入的播放器與資料檔，輸出每格骨架與武器，給 verify.py 檢查。
// 用法：node replay.mjs 錄影目錄 shm 輸出前綴
import { gunzipSync } from 'node:zlib'
import { readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tracks } from '../../animation/weapon_tracks.mjs'
import { playback } from '../../animation/weapon_play.mjs'
import { bowstring, HOOK } from '../../animation/weapon_bow.mjs'
import { BODY_WIDTH } from '../../animation/weapon_play.mjs'
const T = createRequire(import.meta.url)('three'), [src, name, out] = process.argv.slice(2), t = tracks[name], V = (...a) => new T.Vector3(...a)
const open = (f) => JSON.parse(gunzipSync(readFileSync(f))), raw = Float32Array.from(new Int16Array(new Uint8Array(readFileSync(new URL('../' + name + '.bin', import.meta.url))).buffer), (v) => v / 16000)
const width = 34 + 7 * t.gear.length, size = Math.max(...Object.values(t.ranges).map(([a, n]) => a + n + 1)), clip = { data: raw, width, ...t, body: t.body && { at: size * width, ranges: t.body } }
const tape = open(`${src}/${name}.json.gz`), moves = open(`${src}/moves${name[2]}.json.gz`), short = (b) => b.replace('mixamorig', ''), names = tape.bones.map(short)
const hero = new T.Group(), bones = {}, parent = Object.fromEntries(tape.bones.map((b, i) => [short(b), short(tape.parents[i])]))
names.forEach((n) => (bones[n] = new T.Bone())); names.forEach((n) => (bones[parent[n]] || hero).add(bones[n]))
const objects = t.gear.map(() => new T.Group()); objects.forEach((o) => bones.Spine2.add(o)); if (t.show) objects[0].add(bowstring(T))
if (t.gear[1] === 'shield') { const s = new T.Group(); s.name = 'shieldStrap'; objects[1].add(s) }
const grip = [0, 0], play = playback(T, clip, bones, objects, [(v) => (grip[0] = v), (v) => (grip[1] = v)], 0), m = new T.Matrix4(), inv = {}, p = V(), q = new T.Quaternion(), s1 = V()
function pose(list, order) {
  const W = {}
  list.forEach((a, i) => { m.fromArray(a).decompose(p, q, s1); W[order[i]] = new T.Matrix4().compose(p, q, V(1, 1, 1)) })
  for (const n of names) if (W[n]) (parent[n] in W ? m.copy(W[parent[n]]).invert().multiply(W[n]) : m.copy(W[n])).decompose(bones[n].position, bones[n].quaternion, bones[n].scale)
}
const rows = [], tags = [], per = names.length * 16 + objects.length * 16 + 2 + 3 + 3 + 1
function step(list, order, n, time, dur, prog, tag) {
  pose(list, order); hero.updateMatrixWorld(true)
  const act = { time, timeScale: 1, getClip: () => ({ duration: dur }) }; play.body(prog, n, act, 1 / 60, hero); hero.updateMatrixWorld(true); play(prog, n, act, 1 / 60); hero.updateMatrixWorld(true)
  const r = []; for (const b of names) r.push(...bones[b].matrixWorld.elements); for (const o of objects) r.push(...o.matrixWorld.elements)
  r.push(...grip); const cord = objects[0].getObjectByName('bowString'); r.push(...(cord ? V(0, -0.5, 0).applyMatrix4(cord.children[0].matrixWorld).toArray() : [0, 0, 0])); r.push(...V(...HOOK.hand).applyMatrix4(bones.RightHand.matrixWorld).toArray(), t.show ? +objects[2].visible : 0)
  rows.push(Float32Array.from(r)); tags.push([tag, n, +(time / dur).toFixed(3), +prog.toFixed(3)])
}
for (const f of tape.frames) step(f.base, names, f.cur, f.t, f.dur, f.p, f.s)
const cut = tags.length
const draw = tape.frames.filter((f) => f.s === 'back')[0]; for (let i = 0; i <= 42; i++) step(draw.base, names, 'Idle', 0.3, draw.dur, Math.max(0, 1 - i / 41.4), 'sheathe') // 收刀：進度倒著走
for (const f of moves.frames) if (f.n !== '__split') step(f.base, moves.bones.map(short), f.n, f.t, f.dur, f.p, 'm:' + f.tag)
const buf = new Float32Array(rows.length * per); rows.forEach((r, i) => buf.set(r, i * per)); writeFileSync(out + '.bin', Buffer.from(buf.buffer)); writeFileSync(out + '.json', JSON.stringify({ names, gear: t.gear, per, tags, both: t.both }))
console.log(name, rows.length, '格', '動作', [...new Set(tags.map((x) => x[1]))].join(' '), cut)

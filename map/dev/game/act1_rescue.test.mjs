// 04 救人段：動作與流程。用真的角色骨架（主角男女、蓋文、露米）逐格跑：
//   手真的抓到斷木與對方、腳著地時一公釐都不滑、每格不跳動；救人、守燈都演完才放夜鉤猞；被擋住、倒下、切到背景、人在城外都接得上。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import * as M from '../animation/rescue_motion.mjs'
import { createRescue, toWorld, toStage, SITE, ROUTE, AWAY, VIEWS } from './act1_rescue.mjs'
import { castOf } from './act1_cast.mjs'

const read = (p) => JSON.parse(readFileSync(new URL(p, import.meta.url)))
// 從遊戲的模型檔建骨架（只要節點，不載網格）
function rig(file) {
  const { nodes, scenes, skins } = read('../../' + file), root = new T.Group(), all = []
  const add = (i, up) => {
    const n = nodes[i], b = skins[0].joints.includes(i) ? new T.Bone() : new T.Group()
    b.name = (n.name || '').replace(':', '')
    if (n.rotation) b.quaternion.fromArray(n.rotation)
    if (n.translation) b.position.fromArray(n.translation)
    if (n.scale) b.scale.fromArray(n.scale)
    all[i] = b; up.add(b)
    for (const c of n.children || []) add(c, b)
  }
  for (const i of scenes[0].nodes) add(i, root)
  root.updateMatrixWorld(true)
  const skin = new T.SkinnedMesh(new T.BufferGeometry(), new T.MeshBasicMaterial())
  skin.skeleton = new T.Skeleton(skins[0].joints.map((i) => all[i]))
  root.add(skin)
  return root
}
const FILES = { m: 'cc/base_m.json', f: 'cc/base_f.json', gavin: 'g/npc_gavin.json', lumi: 'g/npc_lumi.json' }
const body = (n, k = 1) => { const root = rig(FILES[n]); root.scale.setScalar(k); const p = new M.Puppet(T, root, k), v = new T.Vector3(); p.world = (b, out = v) => p.bone[b].getWorldPosition(out)
  // 掌心：手腕往手指方向 0.1 公尺、往掌面 0.045 公尺
  p.palmAt = (s, out = new T.Vector3()) => p.world(s + 'Hand', out).addScaledVector(p.palm[s].f.clone().applyQuaternion(p.D[s + 'Hand']), 0.1 * k).addScaledVector(p.palm[s].n.clone().applyQuaternion(p.D[s + 'Hand']), 0.045 * k)
  return p }
// 點到線段的距離：掌心離對方「前臂到掌心」這一段多遠
const seg = (p, a, b) => { const d = b.clone().sub(a), u = Math.max(0, Math.min(1, p.clone().sub(a).dot(d) / d.lengthSq())); return p.distanceTo(a.clone().addScaledVector(d, u)) }
const HERE = { matrix: new T.Matrix4(), quat: new T.Quaternion() }
const flat = () => 0
const DEG = 180 / Math.PI

test('休息姿勢由綁定矩陣還原：擺回站姿時每根骨頭和模型檔一樣', () => {
  for (const n of Object.keys(FILES)) {
    const p = body(n), was = Object.fromEntries(Object.keys(p.D).map((k) => [k, p.world(k, new T.Vector3())]))
    p.begin(p.rest.Hips.p.x, p.rest.Hips.p.y, p.rest.Hips.p.z).apply(HERE)
    for (const k in was) assert.ok(p.world(k).distanceTo(was[k]) < 0.002, n + ' ' + k)
  }
})

test('抬斷木：男女、最矮最高的身形，雙手從扣住到放手都貼著木頭，腳不滑', () => {
  for (const [n, k] of [['m', 1], ['f', 1], ['m', 0.92], ['m', 1.08], ['f', 0.92], ['f', 1.08]]) {
    const p = body(n, k), foot = {}
    for (let t = M.TIME.grasp; t < M.TIME.drop - 0.02; t += 1 / 60) {
      M.heroPose(p, t, flat); p.apply(HERE); p.root.updateMatrixWorld(true)
      const tan = M.logTan(t), c = Math.cos(Math.atan(tan))
      for (const s of ['Left', 'Right']) {
        // 手掌中心（手腕往手指 0.1 公尺）離木頭表面
        const w = p.palmAt(s), d = Math.hypot((w.y - M.logY(w.x, tan)) * c, w.z) - M.LOG.r
        assert.ok(d < 0.03 && d > -0.06, `${n} ${k} ${s} ${t.toFixed(2)} 秒 離木頭 ${(d * 100).toFixed(1)} 公分`)
        // 前腳站定後不動
        const a = p.world(s + 'ToeBase', new T.Vector3())
        if (s === 'Left') { if (foot[s]) assert.ok(Math.hypot(a.x - foot[s].x, a.z - foot[s].z) < 0.004, `${n} 前腳滑 ${t}`); else foot[s] = a }
      }
    }
  }
})

test('拖出來、拉起身：兩人的手從頭到尾扣在一起，木頭抬高時腿才抽出來，沒有人穿到地下', () => {
  const g = body('gavin'), l = body('lumi'), a = new T.Vector3(), b = new T.Vector3()
  let out = null
  for (let t = 0; t <= M.TIME.cut; t += 1 / 60) {
    M.pairPose(g, l, t, flat, 3 + t); g.apply(HERE); l.apply(HERE); g.root.updateMatrixWorld(true); l.root.updateMatrixWorld(true)
    // 前臂半徑約 4～5 公分、手掌厚 0.1 公尺：掌心離他前臂到手掌這一段 9 公分以內就是抓著
    for (const s of ['Right', 'Left']) { const d = seg(l.palmAt(s, b), g.world('LeftForeArm', new T.Vector3()), g.palmAt('Left', a)); assert.ok(d < 0.09, `${t.toFixed(2)} 秒 露米${s === 'Left' ? '左' : '右'}手離他的手 ${(d * 100).toFixed(0)} 公分`) }
    for (const p of [g, l]) for (const k of ['Hips', 'Head', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot', 'LeftHand', 'RightHand', 'RightForeArm', 'LeftForeArm']) assert.ok(p.world(k, a).y > 0.035, `${k} ${t.toFixed(2)} 秒 高 ${a.y.toFixed(3)}`)
    const z = Math.min(g.world('LeftFoot', a).z, g.world('RightFoot', b).z)
    if (z > M.LOG.r + 0.1 && out == null) out = t
    // 斷木的底面從來不低於還壓在下面的小腿
    if (z < -M.LOG.r) assert.ok(M.logY(0.83, M.logTan(t)) - M.LOG.r > 0.1)
  }
  assert.ok(out > M.TIME.up && out < M.TIME.drop, '抬起來之後、放手之前腿就抽出來 ' + out)
})

const GROUNDS = { 平地: flat, 一成坡: (x, z) => z * 0.1, 四成下坡: (x, z) => -Math.max(0, z - 1) * 0.43, 側坡: (x) => x * 0.12, 階梯: (x, z) => Math.floor(Math.max(0, z) / 0.8) * 0.12 }
for (const [name, G] of Object.entries(GROUNDS))
  test(`攙著走（${name}，路會轉彎）：著地的腳釘在原地、踩在地面，手一直搭在對方身上`, () => {
    const g = body('gavin'), l = body('lumi'), path = M.walkPath(T, [[0, 0], [1.8, 5], [0.6, 12]], 0.1), hold = {}, a = new T.Vector3(), b = new T.Vector3()
    let still = 0
    for (let s = 0; s < 6; s += (M.GAIT.stride / M.GAIT.cycle) / 60) {
      M.supportPose(g, l, s, path, G); g.apply(HERE); l.apply(HERE); g.root.updateMatrixWorld(true); l.root.updateMatrixWorld(true)
      for (const [n, p] of [['g', g], ['l', l]]) for (const side of ['Left', 'Right']) {
        const f = p.F[side], k = n + side
        if (f.lift || f.pitch) { hold[k] = null; continue }
        const at = p.world(side + 'Foot', a)
        assert.ok(Math.abs(at.y - G(f.x, f.z) - p.rest[side + 'Foot'].p.y) < 0.003, `${k} 腳底離地 ${(at.y - G(f.x, f.z) - p.rest[side + 'Foot'].p.y) * 1000} 公釐`)
        if (hold[k]) { still++; assert.ok(hold[k].distanceTo(at) < 0.001, k + ' 滑了') } else hold[k] = at.clone()
      }
      // 蓋文左手 → 露米左肩；露米左手 → 蓋文左手；露米右手 → 蓋文後腰
      assert.ok(g.palmAt('Left', a).distanceTo(l.world('LeftArm', b)) < 0.1, '手搭在她左肩上 ' + a.distanceTo(b))
      assert.ok(g.palmAt('Left', a).distanceTo(l.palmAt('Left', b)) < 0.13, '抓著他的手 ' + a.distanceTo(b))
      assert.ok(l.palmAt('Right', a).distanceTo(g.world('Spine', b)) < 0.19, '環著他的腰 ' + a.distanceTo(b))
    }
    assert.ok(still > 200)
  })

test('鞋尖、鞋跟、手、膝蓋都不穿地，額頭不碰斷木：男女主角抬木、拖出來、拉起身、攙著走', () => {
  // 鞋底最前、最後一點（四個身體的網格實測，腳踝往前 0.2、往後 0.09 公尺）
  const v = new T.Vector3(), sole = (p, G, at) => { for (const s of ['Left', 'Right']) for (const z of [0.2, -0.09]) { v.set(0, -p.rest[s + 'Foot'].p.y * p.scale, z * p.scale).applyQuaternion(p.D[s + 'Foot']).add(p.pos(s + 'Foot')); assert.ok(v.y - G(v.x, v.z) > -0.02, `${at} ${s} ${z > 0 ? '鞋尖' : '鞋跟'} ${(v.y * 100).toFixed(1)}`) } }
  for (const n of ['m', 'f']) for (let p = body(n), t = 0; t <= M.TIME.cut; t += 1 / 30) {
    M.heroPose(p, t, flat); p.apply(HERE); p.root.updateMatrixWorld(true); sole(p, flat, n + ' ' + t.toFixed(2))
    const h = p.world('Head', new T.Vector3()), tan = M.logTan(t)
    if (t > 0.6 && t < M.TIME.drop) assert.ok(Math.hypot(h.y + 0.12 - M.logY(h.x, tan), h.z) - M.LOG.r > 0.2, `${n} 頭離斷木 ${t.toFixed(2)}`)
  }
  const g = body('gavin'), l = body('lumi'), path = M.walkPath(T, [[0, 0], [1.8, 5], [0.6, 12]], 0.1)
  for (let t = 0; t <= M.TIME.cut; t += 1 / 30) { M.pairPose(g, l, t, flat, 3 + t); sole(g, flat, '蓋文 ' + t.toFixed(2)); sole(l, flat, '露米 ' + t.toFixed(2)) }
  for (let s = 0; s < 4; s += 0.03) { M.supportPose(g, l, s, path, flat); sole(g, flat, '蓋文走 ' + s); sole(l, flat, '露米走 ' + s) }
})

test('每格不跳：抬、拖、拉起、走、停下來，任何一節每 1/60 秒轉不到 22 度，髖不超過 5 公分', () => {
  const run = (list, frames) => {
    const prev = new Map(), hip = new Map()
    for (const f of frames) {
      f()
      for (const p of list) {
        p.apply(HERE)
        for (const k of Object.keys(p.D)) { const q = p.bone[k].quaternion, id = p.root.uuid + k; if (prev.has(id)) { const d = prev.get(id).angleTo(q) * DEG; assert.ok(d < 22, `${k} 一格轉 ${d.toFixed(1)} 度`) } prev.set(id, q.clone()) }
        const h = p.at.Hips.clone(), o = hip.get(p); if (o) assert.ok(o.distanceTo(h) < 0.05, '髖一格 ' + o.distanceTo(h)); hip.set(p, h)
      }
    }
  }
  const h = body('m'), g = body('gavin'), l = body('lumi'), at = (n, f) => Array.from({ length: n }, (_, i) => () => f(i / 60))
  run([h], at(60 * 5, (t) => M.heroPose(h, t, flat)))
  run([g, l], at(60 * 5, (t) => M.pairPose(g, l, t, flat, t)))
  const path = M.walkPath(T, [[0, 0], [1.8, 5], [0.6, 12]], 0.1), v = M.GAIT.stride / M.GAIT.cycle
  run([g, l], at(60 * 6, (t) => M.supportPose(g, l, Math.max(0, t - 0.7) * v, path, flat, t)))
})

test('放手時骨頭還原成原本動畫的樣子，一根都不殘留', () => {
  const g = body('gavin'), l = body('lumi'), snap = (p) => p.saved.map((x) => [...x.o.quaternion.toArray(), ...x.o.position.toArray()]), a = snap(g), b = snap(l)
  M.pairPose(g, l, 2.4, flat, 1); g.apply(HERE); l.apply(HERE)
  assert.notDeepEqual(snap(g), a)
  g.restore(); l.restore()
  assert.deepEqual(snap(g), a); assert.deepEqual(snap(l), b)
})

test('斷木 BM1：長 3 公尺、直徑 0.33 公尺，和演出用的尺寸一致；手握的那一段沒有鐵箍和圓帽', () => {
  const file = new URL('../../m/BM1.json', import.meta.url)
  const j = JSON.parse(readFileSync(file)), k = j.nodes[0].scale[1], { min, max } = j.accessors[0], len = (max[1] - min[1]) * k
  assert.ok(Math.abs(len - 3) < 0.01 && Math.abs(max[1] * k) < 0.01, '長 ' + len)
  assert.ok(Math.abs(M.LOG.x1 - M.LOG.x0 - len) < 0.01 && M.LOG.r === 0.165)
  assert.ok(M.LOG.x0 + 0.29 < -0.27, '圓帽在手的外側')
})

// ---- 流程 ----
const E = (X, Y, h = 0) => new T.Vector3(X - 600, h, 550 - Y)
const ground = (X, Y) => 11.6 + 0.03 * (X - 580) - 0.02 * (Y - 348)
export function stageClient({ reply, at = [584, 346.5], wall = false, late = 0, loadFail = false } = {}) {
  const log = { toast: [], lynx: 0, hold: [], cut: 0, thud: 0, flash: 0, growl: 0, tele: 0, warm: [] }
  const P = { X: at[0], Y: at[1], y: 0, head: 0 }, CB = { dead: false }, cam = { yaw: 0, pitch: 0.3, dist: 6 }, CINE = { t: 9, dur: 0, shot: null, start: 0 }
  const W = {}, hero = body('m'), seen = { on: true }
  hero.root.parent || new T.Group().add(hero.root)
  let run = false, time = 0, leave = null, wallMs = 0
  const person = (n, x, y) => { const g = new T.Group(); g.add(rig(FILES[n])); g.position.copy(E(x, y, ground(x, y))); g.updateMatrixWorld(true); return { n, g, m: {}, lab: {}, lift: 2.4, X: x, Y: y, y: 0, rot: 0 } }
  const join = () => { W.gavin = person('gavin', 581.45, 347.89); W.lumi = person('lumi', 580.79, 346.78) }
  if (!late) join()
  const R = createRescue({
    T, E, P, CB, cam, CINE, ground, toast: (t) => log.toast.push([time, t]), play() {}, teleport(x, y) { log.tele++; P.X = x; P.Y = y }, walker: (n) => W[n], hero: () => hero.root,
    load: async () => { if (loadFail) throw Error('測試') ; return { ...M } }, log: () => new T.Object3D(), cut: (o) => { log.cut += o }, run: (o) => { run = o }, hold: (o) => { if (log.hold.at(-1) !== o) log.hold.push(o) }, busy: (o) => { log.busy = o },
    tracker() { log.tracker = time }, guard() {}, place: () => !!W.gavin, warm: (k) => { if (!late || time > late + 1) { log.warm.push(k); return true } return false }, leave: (o) => { leave = o }, heroAt() {}, lampShot() { Object.assign(CINE, { X: 702, Y: 352, t: 0, dur: 2.3, shot: null }) }, lampFlash() { log.flash++ }, thud() { log.thud++ }, growl() { log.growl++ }, seen: () => seen.on,
  })
  const api = { R, P, CB, cam, CINE, W, hero, log, seen, join, get time() { return time }, get leave() { return leave }, get run() { return run }, late,
    step(dt = 1 / 60) {
      time += dt; R.restore()
      if (late && time > late && !W.gavin) join()
      // 平常的鏡頭：照牆上的時鐘走（切到背景再回來會一次跳很多）
      if (CINE.t < CINE.dur && !CINE.shot) CINE.t += dt + wallMs; wallMs = 0
      if (run && !wall) { P.X += Math.sin(cam.yaw) * 9.9 * dt; P.Y += Math.cos(cam.yaw) * 9.9 * dt }
      R.tick(dt)
    },
    hide(sec) { wallMs = sec },
    choose(r = reply) { R.start(r, () => { log.lynx = time }) } }
  R.sync({ quest: '04', step: 3 })
  return api
}
const ready = async (o) => { const c = stageClient(o); await new Promise((r) => setTimeout(r, 5)); for (let i = 0; i < 30; i++) c.step(); return c }
const dist = (c, n = 'gavin') => Math.hypot(c.W[n].X - toWorld(0.93, 1.6)[0], c.W[n].Y - toWorld(0.93, 1.6)[1])

test('現場的座標：演出座標與地圖座標互換一致，站位表的位置就是演出裡兩人的位置，路線通到北門', () => {
  for (const [x, z] of [[0, 0], [2.3, 0], [0.68, 1.6]]) { const [a, b] = toStage(...toWorld(x, z)); assert.ok(Math.hypot(a - x, b - z) < 1e-9) }
  const c = castOf({ quest: '04', step: 3 })
  assert.ok(Math.hypot(c.gavin.spots[0][0] - toWorld(0.68, 0.47)[0], c.gavin.spots[0][1] - toWorld(0.68, 0.47)[1]) < 0.02)
  assert.ok(Math.hypot(c.lumi.spots[0][0] - toWorld(1, 1.72)[0], c.lumi.spots[0][1] - toWorld(1, 1.72)[1]) < 0.02)
  assert.deepEqual(ROUTE.at(-1), [575, 306])
  // 觀測台（585,352）半徑 2 公尺內不放人、不放斷木
  for (const [x, z] of [[-0.42, 0], [2.3, 0], [0, -1.45], [0, -0.74], [1, 2.6]]) { const [X, Y] = toWorld(x, z); assert.ok(Math.hypot(X - 585, Y - 352) > 3, X + ',' + Y) }
})

test('抉擇對話開著：蓋文壓在斷木下、露米跪著，兩人一直有小動作，位置不動，鏡頭固定看著他們', async () => {
  const c = await ready({}), at = ['gavin', 'lumi'].map((n) => [c.W[n].X, c.W[n].Y]), q = c.R.parts.gp.bone.Spine2.quaternion.clone()
  assert.ok(c.R.pinned && c.W.gavin.held && c.W.lumi.held)
  let move = 0
  const h = c.R.parts.gp.pos('Head').y; let lift = 0
  for (let i = 0; i < 240; i++) { c.step(); move = Math.max(move, q.angleTo(c.R.parts.gp.bone.Spine2.quaternion) * DEG); lift = Math.max(lift, Math.abs(c.R.parts.gp.pos('Head').y - h)) }
  assert.ok(move > 3 && lift > 0.03, `不是凍住的 ${move} ${lift}`)
  ;['gavin', 'lumi'].forEach((n, i) => assert.ok(Math.hypot(c.W[n].X - at[i][0], c.W[n].Y - at[i][1]) < 0.05))
  assert.equal(c.R.parts.log.visible, true)
  const v = c.R.choiceView()
  assert.deepEqual(v.eye.slice(0, 2), toWorld(VIEWS.choice.eye[0], VIEWS.choice.eye[2]))
  assert.equal(c.log.hold.length, 0, '還沒選之前不鎖操作')
})

for (const [reply, opt, name] of [['partial', {}, '救人'], ['partial', { wall: true }, '救人・路被擋住'], ['partial', { at: [470, 243] }, '救人・人在城外（換裝置）'], ['partial', { late: 2.5 }, '救人・人物模型晚 2.5 秒才載好'], ['clear', {}, '守燈'], ['clear', { late: 2.5 }, '守燈・人物模型晚載']])
  test(`${name}：演完整段 → 兩人走遠 → 夜鉤猞才出場，操作與鏡頭都還給玩家`, async () => {
    const c = await ready({ reply, ...opt })
    c.choose()
    const seq = [], t0 = c.time
    let near = 9, up = 0, shot = 0
    while (!c.log.lynx && c.time - t0 < 30) {
      c.step()
      const m = c.R.st.mode
      if (seq.at(-1) !== m) seq.push(m)
      if (m === 'lift' && c.R.st.t > M.TIME.grasp && c.R.st.t < M.TIME.drop) near = Math.min(near, Math.hypot(c.P.X - toWorld(0, -0.6)[0], c.P.Y - toWorld(0, -0.6)[1]))
      if (m === 'lift' || m === 'pull') { shot = Math.max(shot, c.CINE.shot === 'a1' ? 1 : 0); up = Math.max(up, c.R.parts.gp.at.Hips.y - ground(c.W.gavin.X, c.W.gavin.Y)) }
    }
    const took = c.log.lynx - t0
    assert.deepEqual(seq.filter((m) => m !== 'load'), reply === 'partial' ? ['run', 'lift', 'leave'] : ['lamp', 'pull', 'leave'])
    assert.ok(shot && up > 0.7, '看得到他站起來')
    if (reply === 'partial') { assert.ok(near < 0.35, '主角真的在斷木旁邊抬 ' + near); assert.equal(c.log.thud, 1) } else assert.equal(c.log.flash, 3)
    assert.ok(took > 11 && took < 19 + (opt.late || 0), '從選完到夜鉤猞出場 ' + took.toFixed(1))
    assert.ok(dist(c) >= AWAY.dist - 1, '走遠了 ' + dist(c))
    assert.ok(Math.hypot(c.W.gavin.X - c.W.lumi.X, c.W.gavin.Y - c.W.lumi.Y) < 0.7, '兩人攙在一起')
    // 全部還給玩家
    assert.deepEqual(c.log.hold, [true, false]); assert.equal(c.log.busy, false); assert.equal(c.run, false)
    assert.ok(c.CINE.shot !== 'a1' || c.CINE.t >= c.CINE.dur - 0.7)
    for (const re of [/我先帶他回城/, /回頭喊/, /低吼/]) assert.ok(c.log.toast.some(([, t]) => re.test(t)), String(re))
    // 夜鉤猞出場後兩人繼續走，不會憑空消失；走到北門裡停下來等收走
    const at = dist(c)
    for (let i = 0; i < 120; i++) c.step()
    assert.ok(dist(c) > at + 1.5 && c.R.leaving)
    for (let i = 0; i < 60 * 60 && !c.R.arrived; i++) c.step()
    assert.ok(c.R.arrived && Math.hypot(c.W.gavin.X - 575, c.W.gavin.Y - 306) < 1.5)
    c.R.release()
    assert.ok(!c.W.gavin.held && !c.W.lumi.held)
    // 不會再演第二次
    c.R.sync({ quest: '04', step: 4 })
    for (let i = 0; i < 60; i++) c.step()
    assert.equal(c.R.st.mode, 'off'); assert.equal(c.log.hold.length, 2)
  })

for (const when of ['run', 'lift', 'pull', 'leave'])
  test(`演出中切到背景 40 秒再回來（${when}）：從同一格接著演，鏡頭還在現場，最後照樣演完`, async () => {
    const c = await ready({ reply: when === 'pull' ? 'clear' : 'partial' })
    c.choose()
    while (c.R.st.mode !== when) c.step()
    for (let i = 0; i < 12; i++) c.step()
    const t = c.R.st.t, m = c.R.st.mode
    c.hide(40); c.step(0.05)   // 背景時每格都停，回來第一格最多算 0.05 秒
    assert.equal(c.R.st.mode, m); assert.ok(c.R.st.t - t <= 0.051)
    if (m !== 'leave') assert.equal(c.CINE.shot, 'a1')
    assert.ok(c.CINE.t < c.CINE.dur, '鏡頭沒有自己跑掉')
    while (!c.log.lynx && c.time < 60) c.step()
    assert.ok(c.log.lynx); assert.deepEqual(c.log.hold, [true, false])
  })

for (const when of ['load', 'run', 'lift', 'lamp', 'pull', 'leave'])
  test(`演到一半倒下（${when}）：操作和鏡頭立刻放開，兩人照樣離場，不留在戰場上`, async () => {
    const c = await ready({ reply: when === 'lamp' || when === 'pull' ? 'clear' : 'partial', late: when === 'load' ? 99 : 0 })
    c.choose()
    for (let i = 0; i < 900 && c.R.st.mode !== when; i++) c.step()
    for (let i = 0; i < 10; i++) c.step()
    c.CB.dead = true
    c.step()
    if (when === 'leave') { while (!c.log.lynx && c.time < 60) c.step() }
    assert.ok(c.log.lynx, '任務往下走'); assert.equal(c.log.hold.at(-1), false); assert.equal(c.log.busy, false); assert.notEqual(c.CINE.shot === 'a1' && c.CINE.dur > 100, true)
    if (when !== 'load') { assert.ok(c.R.leaving); assert.equal(c.leave, true) } else assert.equal(c.leave, false)
  })

test('操作還給玩家之後：不動時鏡頭留在送行的取景；一走動或一轉視角就滑回跟隨鏡頭；夜鉤猞出場時也滑回去', async () => {
  for (const how of ['不動', '走動', '轉視角']) {
    const c = await ready({ reply: 'partial' }); c.choose()
    while (c.log.hold.at(-1) !== false) c.step()
    for (let i = 0; i < 60; i++) c.step()
    assert.ok(c.R.free, '轉視角收得到'); assert.ok(c.CINE.shot === 'a1' && c.CINE.t <= c.CINE.dur - 0.69 + 0.02, how + ' 還在送行的取景')
    if (how === '走動') c.P.X += 0.3; if (how === '轉視角') c.cam.yaw += 0.1
    const yaw = c.cam.yaw, x = c.P.X
    if (how === '不動') while (!c.log.lynx) c.step()
    for (let i = 0; i < 30; i++) c.step()
    if (how !== '不動') { assert.equal(c.cam.yaw, yaw, '不搶玩家的視角'); assert.equal(c.P.X, x) }
    for (let i = 0; i < 20; i++) c.step()
    assert.notEqual(c.CINE.shot, 'a1', how + ' 鏡頭還給玩家')
  }
})

test('抉擇對話開著時先備好四個方向的畫面，各一次；野獸模型晚到就等到齊，選完之後不再備', async () => {
  for (const late of [0, 1]) {
    const c = await ready({ reply: 'partial', late })
    for (let i = 0; i < 240; i++) c.step()
    assert.deepEqual(c.log.warm, [0, 1, 2, 3])
    c.choose()
    for (let i = 0; i < 240; i++) c.step()
    assert.equal(c.log.warm.length, 4)
  }
})

test('動作模組載不到：不演、不卡住，直接往下走', async () => {
  const c = await ready({ reply: 'partial', loadFail: true })
  c.choose()
  for (let i = 0; i < 30; i++) c.step()
  assert.ok(c.log.lynx); assert.deepEqual(c.log.hold, [true, false]); assert.equal(c.leave, false)
})

test('玩家擋在前面：兩人停下來等，不穿過去也不凍在半空；讓開就繼續走', async () => {
  const c = await ready({ reply: 'partial' })
  c.choose()
  while (!c.log.lynx) c.step()
  const block = () => { const g = c.W.gavin, l = c.W.lumi, y = g.rot; c.P.X = (g.X + l.X) / 2 + Math.sin(y) * 1.1; c.P.Y = (g.Y + l.Y) / 2 - Math.cos(y) * 1.1 }
  block()
  const px = c.P.X, py = c.P.Y
  for (let i = 0; i < 150; i++) c.step()
  const at = [c.W.gavin.X, c.W.gavin.Y]
  assert.ok(Math.hypot((c.W.gavin.X + c.W.lumi.X) / 2 - px, (c.W.gavin.Y + c.W.lumi.Y) / 2 - py) > 0.45, '沒有走進玩家身體裡')
  for (let i = 0; i < 60; i++) c.step()
  assert.ok(Math.hypot(c.W.gavin.X - at[0], c.W.gavin.Y - at[1]) < 0.03, '停著')
  for (const p of [c.R.parts.gp, c.R.parts.lp]) for (const s of ['Left', 'Right']) assert.ok(p.F[s].lift < 0.02 && p.F[s].pitch < 0.05, '兩腳都踩在地上')
  c.P.X += 6
  for (let i = 0; i < 180; i++) c.step()
  assert.ok(Math.hypot(c.W.gavin.X - at[0], c.W.gavin.Y - at[1]) > 1.5, '繼續走')
})

test('讀檔：第 4～6 步斷木躺在地上、不會再演；第二幕不在', async () => {
  for (const [q, s, log] of [['04', 2, 'none'], ['04', 3, 'rest'], ['04', 4, 'flat'], ['04', 5, 'flat'], ['04', 6, 'flat'], ['05', 0, 'none'], ['06', 4, 'none']]) {
    const c = await ready({})
    c.seen.on = false
    c.R.sync({ quest: q, step: s })
    for (let i = 0; i < 20; i++) c.step()
    assert.equal(c.R.st.log, log, q + '.' + s)
    assert.equal(!!c.R.parts.log?.visible, log !== 'none', q + '.' + s)
    assert.equal(c.R.st.mode, s === 3 && q === '04' ? 'pinned' : 'off'); assert.equal(c.log.lynx, 0); assert.equal(c.log.hold.length, 0)
  }
})
test('躺平的斷木踩得上去：從哪個方向走都不卡、不陷進木頭、站得上去、貼邊走不懸空；演完、讀檔都一樣；夜鉤猞用的落腳函式不看它', async () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8'), cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + 9); assert.ok(i > 0 && j > i, a); return html.slice(i, j) }
  const src = cut('function heroFloor(', '\n// ') + '\n' + cut('function tryMove(', '\n// ')
  const no = () => false, G0 = ground(SITE.x, SITE.y)
  const game = (c) => {
    const P = Object.assign(c.P, { swim: false, onG: true, vy: 0 }), low = (x, y, a, b) => b, env = { P, window: {}, globalThis: { __rescue: c.R }, COLS: new Map(), CELL: 8, PR: 0.35, STEP: 0.6, BODY: 1.55, CLEAR: 1.7, MAXRISE: 1, SW_D: 1.078, gridH: ground, walkTop: ground, waterAt: () => -9, landingFloor: (x, y, f, g) => g, solidHit: no, treeBlocked: no, blocked: no, deckCeiling: () => 1e9, stuckPen: () => 0, mobBlockHero: no }
    void low
    const f = Function(...Object.keys(env), src + ';return{heroFloor,tryMove}')(...Object.values(env))
    return { ...f, P, go(a, b) { if (!f.tryMove(P.X + a, P.Y + b)) return false; P.y = f.heroFloor(P.X, P.Y, P.y + 0.05); return true } }
  }
  const check = (c, name) => {
    const g = game(c), { x0, x1, r } = M.LOG; let top = 0, last
    const at = (x, z) => { [g.P.X, g.P.Y] = toWorld(x, z); g.P.y = g.heroFloor(g.P.X, g.P.Y, ground(g.P.X, g.P.Y) + 0.05) }
    for (const u of [x0 - 0.2, x0, 0.4, 1, 1.8, x1, x1 + 0.2]) for (let k = 0; k < 16; k++) {
      const a = Math.sin((k * Math.PI) / 8), b = Math.cos((k * Math.PI) / 8); at(u - a * 1.5, -b * 1.5); last = g.P.y
      const [ex, ey] = toWorld(u + a * 1.5, b * 1.5), n = 60, dx = (ex - g.P.X) / n, dy = (ey - g.P.Y) / n
      for (let i = 0; i < n; i++) {
        assert.ok(g.go(dx, dy), `${name} 卡在斷木 ${u} ${k}`)
        const [x, z] = toStage(g.P.X, g.P.Y), h = g.P.y - ground(g.P.X, g.P.Y), d = Math.hypot(Math.max(0, x0 - x, x - x1), z)
        // 腳側（離身體中心 0.18 公尺）碰到圓木的地方，腳底不低於木頭表面
        const q = Math.max(0, d - 0.18), wood = q < r ? r + Math.sqrt(r * r - q * q) : 0
        assert.ok(h > wood - 0.02, `${name} 腳陷進木頭 ${(wood - h).toFixed(3)}`)
        if (d > 0.5) assert.ok(Math.abs(h) < 0.02, `${name} 離木頭 ${d.toFixed(2)} 公尺還懸空 ${h.toFixed(2)}`)
        assert.ok(Math.abs(g.P.y - last) < 0.2, `${name} 一步跳高 ${(g.P.y - last).toFixed(2)}`); last = g.P.y; top = Math.max(top, h)
      }
    }
    assert.ok(top > 0.35 && top < 0.43, `${name} 站在木頭上 ${top.toFixed(2)}`)
    // 站在上面，八個方向都走得下來
    for (let k = 0; k < 8; k++) { at(1, 0); assert.ok(g.P.y - ground(g.P.X, g.P.Y) > 0.31); for (let i = 0; i < 80; i++) assert.ok(g.go(Math.sin((k * Math.PI) / 4) * 0.05, Math.cos((k * Math.PI) / 4) * 0.05)); assert.ok(Math.abs(g.P.y - ground(g.P.X, g.P.Y)) < 0.02) }
  }
  // 壓著人、正在演的時候不算：主角的位置由演出決定
  const c = await ready({ reply: 'partial' }); assert.equal(c.R.floor(...toWorld(1, 0)), -Infinity)
  c.choose(); while (c.R.st.mode !== 'leave') { c.step(); if (c.R.st.mode !== 'leave') assert.equal(c.R.floor(...toWorld(1, 0)), -Infinity) }
  // 演完站的地方就在木頭旁邊：不會突然被頂高，往外走得開
  { const g = game(c), h = g.heroFloor(c.P.X, c.P.Y, ground(c.P.X, c.P.Y) + 0.05) - ground(c.P.X, c.P.Y); assert.ok(Math.abs(h) < 0.03, '交還操作那一刻被頂高 ' + h.toFixed(2)); c.P.y = ground(c.P.X, c.P.Y); for (let i = 0; i < 30; i++) assert.ok(g.go(0.05, -0.05)) }
  check(c, '演完')
  const d = await ready({}); d.R.sync({ quest: '04', step: 4 }); for (let i = 0; i < 20; i++) d.step(); check(d, '讀檔')
  d.seen.on = false; d.R.sync({ quest: '05', step: 0 }); for (let i = 0; i < 5; i++) d.step(); assert.equal(d.R.floor(...toWorld(1, 0)), -Infinity, '收走後不留看不見的木頭')
  // 只在主角的落腳函式裡問；共用碰撞、野獸的落腳與找路都沒有它
  assert.equal(html.split('__rescue?.floor').length, 2); assert.ok(cut('function heroFloor(', '\n// ').includes('__rescue?.floor')); void G0
})
void SITE

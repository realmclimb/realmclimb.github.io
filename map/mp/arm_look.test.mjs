import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { packArm, readArm } from './arm_look.mjs'
import { valid, look } from '../dev/animation/weapon_trial.mjs'
import { STAFFS } from '../dev/animation/weapon_gear.mjs'

test('武器外觀「種類:款式」：和模型程式一致；舊版缺款式＝0；0～2 以外當 0；亂寫都有合法結果', () => {
  for (const k of ['', 'gs', 'sh', 'tw', 'bo', 'st', 'xx', 'constructor', '__proto__']) assert.equal(packArm(k), valid(k))
  STAFFS.forEach((_, g) => { const w = packArm('st', g); assert.equal(w, g ? 'st:' + g : 'st'); assert.deepEqual(look(readArm(w)), { kind: 'st', grade: g }) })
  assert.equal(readArm('st'), 'st'); assert.deepEqual(look(readArm('st')), { kind: 'st', grade: 0 })      // 舊版送來的
  for (const g of [3, 9, -1, 1.5, NaN, '2', null, undefined, {}]) assert.equal(packArm('st', g), 'st')
  for (const v of ['st:', 'st:3', 'st:-1', 'st:1.5', 'st:12', 'st:x', 'st:constructor']) assert.equal(readArm(v), 'st')
  assert.equal(readArm('gs:2'), 'gs'); assert.equal(readArm('st:2:9'), 'st:2')
  for (const v of [null, undefined, 7, ['st'], { k: 'st' }, '亂寫', '../m/SW2', ':2']) assert.equal(readArm(v), '')
  for (const k of ['gs', 'tw', 'bo', 'st', '']) assert.equal(valid(packArm(k, 0)), k)                      // 基礎款的寫法舊版直接看得懂
})

const src = readFileSync(new URL('./mp.js', import.meta.url), 'utf8')
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)))
const AQ = 8, NS = 8
// 一個遠端玩家：真的收包、佇列、每格套用三段程式
function peer() {
  const shown = []
  const H = { gripTick() {}, weaponTrial: { remote: (r, p) => shown.push([r.trialWeapon, +p.toFixed(3)]) } }
  const ctx = { AQ, NS, INTERP_MS: 150, SEND_MS: 100, Math, Number, String, performance: { now: () => ctx.time }, time: 1000, H, playAnim() {}, prepareAction() {} }
  const f = runInNewContext(cut('function ingest(', '/* 每格：') + cut('function animTick(', 'function push(') + cut('function push(', '\n}\n') + '\n}\n' + cut('function remoteBlade(', '// 與畫面相同') + ';({ingest,ingestAct,animTick,remoteBlade})', ctx)
  const F = () => new Float64Array(NS)
  const r = { armIn: '', trialWeapon: '', cur: null, tx: F(), ty: F(), th: F(), tf: F(), tm: F(), ns: 0, hd: 0, anim: { arm: '', blade: 1000, n: 'Idle', t: 0, ts: 1, once: 0, rs: -1 },
    aq: { arm: new Array(AQ).fill(''), blade: new Int16Array(AQ), n: new Array(AQ).fill(''), t: F(), ts: F(), once: new Uint8Array(AQ), rs: new Int32Array(AQ), at: F(), h: 0, cnt: 0 } }
  const see = (t) => { ctx.time = t; f.animTick(r, t); f.remoteBlade(r, t); return shown.at(-1) }
  const get = (t, blade, arm, x = 0) => { ctx.time = t; if (arm !== undefined) r.armIn = readArm(arm); f.ingest(r, [x, 0, 0, 0, 'Sword_Idle', 0, 1, 0, 0, blade]) }
  return { r, f, ctx, see, get, shown }
}
test('旁觀端換武器：跟拔收進度一起延後 0.15 秒；兩筆之間先收到底再拿出新的，不會拿著新武器收、也不會拿著舊武器拔', () => {
  const { see, get, shown } = peer()
  get(1000, 1000, 'gs'); get(1100, 700); get(1200, 380)
  see(1340); assert.deepEqual(shown.at(-1)[0], 'gs')
  get(1300, 210, 'tw'); get(1400, 800); get(1500, 1000)      // 送端在 1200～1300 之間換手
  see(1351); assert.equal(shown.at(-1)[0], 'gs')                    // 收到新種類了，但畫面時間還在 1201：仍是舊的
  let last = 'gs', low = 1
  for (let t = 1351; t <= 1700; t += 4) {
    const [k, p] = see(t)
    if (k !== last) { assert.ok(p < 0.03, '換模型時武器要在最低點，實際 ' + p); assert.deepEqual([last, k], ['gs', 'tw']); last = k }
    low = Math.min(low, p)
  }
  assert.equal(last, 'tw'); assert.ok(low < 0.03); assert.equal(see(1701)[1], 1)
})
test('旁觀端：延遲、補包一起到也是種類與進度同一筆；只換款式、站著不動也會換；換回來也對', () => {
  const { r, f, ctx, see, get, shown } = peer()
  get(1000, 1000, 'st'); see(1200); assert.deepEqual(shown.at(-1), ['st', 1])
  // 卡了 0.6 秒後三筆同時到
  get(1800, 300); get(1801, 200, 'gs'); get(1802, 1000)
  for (let t = 1800; t < 2000; t += 5) { const [k, p] = see(t); if (k === 'gs') assert.ok(t >= 1950, '不能比畫面時間早換 ' + t) }
  assert.deepEqual(see(2000), ['gs', 1])
  // 站著不動、只有外觀變：沒有新的動作封包也要換
  r.armIn = readArm('st:2'); ctx.time = 2400; f.ingestAct(r, [0, 0, 0, 0, 'Sword_Idle', 0, 1, 0, 0, 1000], 2400)
  assert.equal(see(2540)[0], 'gs'); assert.deepEqual(see(2560), ['st:2', 1])
})
test('送出：武器和動作取樣同一則；補送的是已經送過的那份，不會比動作早到', () => {
  const send = cut('function sendTick(', '/* ============================== 其他玩家')
  assert.match(send, /packArm\(wt\.choice, wt\.grade\)[\s\S]*SPATCH\.trialWeapon = armSent = arm;[\s\S]*room\.presence\(SPATCH\)/)
  assert.doesNotMatch(src, /addEventListener\('rc:trial-weapon'/)
  assert.match(src, /const enchantSync = \(\) => room\?\.presence\(armSent === null \?/)
})
test('送端到收端：只換法杖款式也會送，下一則就帶到；沒變就不重送；重連補送的是同一份', () => {
  const sent = [], room = { presence: (p) => sent.push(structuredClone(p)) }, wt = { choice: 'st', grade: 0 }
  const H = { P: { X: 0, Y: 0, y: 0 }, hero: { rotation: { y: 0 } }, CB: { hop: 0, blade: { p: 1, dir: 0 } }, heroCur: 'Idle', heroActs: {}, THREE: { LoopOnce: 2200 }, weaponTrial: wt }
  const code = cut('let armSent = null;', "addEventListener('rc:enchant', enchantSync)") + cut('const SVEC =', 'function sendTick(') + cut('function sendTick(', '/* ============================== 其他玩家')
  const f = runInNewContext(code + ';({ sendTick, enchantSync })', { packArm, room, H, connected: true, SEND_MS: 100, Math, r2: (v) => Math.round(v * 100) / 100, myEnchant: () => null })
  f.enchantSync(); assert.equal('trialWeapon' in sent[0], false)
  f.sendTick(.1); assert.equal(sent.at(-1).trialWeapon, 'st'); for (let i = 0; i < 12; i++) f.sendTick(.1); const n = sent.length
  wt.grade = 2; f.sendTick(.1); assert.equal(sent.length, n + 1); assert.equal(sent.at(-1).trialWeapon, 'st:2'); assert.ok(sent.at(-1).s)
  f.enchantSync(); assert.equal(sent.at(-1).trialWeapon, 'st:2'); wt.choice = ''; wt.grade = 0; f.sendTick(.1); assert.equal(sent.at(-1).trialWeapon, '')
})
test('旁觀端換武器的姿勢：只收到剛離手（武器已在背上）就接下一把，不放回身側；連續不跳；收在背上換的照舊', () => {
  const { r, see, get } = peer()
  get(1000, 1000, 'gs'); get(1100, 620); get(1200, 400, 'tw'); get(1300, 860); get(1400, 1000)      // 送端送的是畫面上的進度
  const pose = (t) => { const [, p] = see(t); return r.showBlade ?? p }
  see(1240); let was = pose(1250), low = 1, turned = 0, kind = 'gs'
  for (let t = 1254; t <= 1560; t += 4) {
    const v = pose(t); assert.ok(Math.abs(v - was) < .03, `${t} 跳 ${was}→${v}`)
    if (r.trialWeapon !== kind) { kind = r.trialWeapon; turned++; assert.ok(v < .444, '換模型時要在背上 ' + v) }
    low = Math.min(low, v); was = v
  }
  assert.equal(turned, 1); assert.ok(low > .38, '手不必收到底 ' + low); assert.equal(was, 1); assert.equal(r.showBlade, null)
  const s = peer(); s.get(1000, 0, 'gs'); s.get(1100, 0, 'tw'); s.get(1200, 0)
  for (let t = 1150; t < 1400; t += 5) { s.see(t); assert.equal(s.r.showBlade ?? 0, 0) }
})

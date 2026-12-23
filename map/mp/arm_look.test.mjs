import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { readArm, peerArm, sameArm, BARE, STYLES } from './arm_look.mjs'
import { valid } from '../dev/animation/weapon_trial.mjs'
import { STAFFS } from '../dev/animation/weapon_gear.mjs'

test('武器外觀：種類和模型程式一致；款式只認表裡的；亂寫、缺欄、舊版都有合法結果', () => {
  for (const k of ['', 'gs', 'sh', 'tw', 'bo', 'st', 'xx', 'constructor']) assert.equal(readArm({ k }).k, valid(k))
  assert.deepEqual(STYLES.st, STAFFS)
  assert.deepEqual(readArm({ k: 'st', s: 'ST2' }), { k: 'st', s: 'ST2' })
  assert.deepEqual(readArm({ k: 'st', s: 'ST2', o: '以後才有的欄位' }), { k: 'st', s: 'ST2' })
  for (const s of ['STA', '../x', 'constructor', '__proto__', 3, null, ['ST2'], undefined]) assert.equal(readArm({ k: 'st', s }).s, '')
  assert.equal(readArm({ k: 'gs', s: 'ST2' }).s, '')
  for (const v of [null, undefined, 'st', 7, ['st'], { k: {} }, { k: '__proto__' }]) assert.deepEqual(readArm(v), { ...BARE })
  assert.deepEqual(peerArm({ trialWeapon: 'tw' }), { k: 'tw', s: '' })
  assert.deepEqual(peerArm({ arm: { k: 'st', s: 'ST3' }, trialWeapon: 'tw' }), { k: 'st', s: 'ST3' })
  assert.ok(sameArm({ k: 'st', s: '' }, { k: 'st', s: '' }) && !sameArm({ k: 'st', s: '' }, { k: 'st', s: 'ST2' }))
})

const src = readFileSync(new URL('./mp.js', import.meta.url), 'utf8')
const cut = (a, b) => src.slice(src.indexOf(a), src.indexOf(b, src.indexOf(a)))
const AQ = 8, NS = 8
// 一個遠端玩家：真的收包、佇列、每格套用三段程式
function peer() {
  const shown = []
  const H = { gripTick() {}, weaponTrial: { remote: (r, p) => shown.push([r.trialWeapon, r.armStyle, +p.toFixed(3)]) } }
  const ctx = { AQ, NS, INTERP_MS: 150, SEND_MS: 100, Math, Number, String, performance: { now: () => ctx.time }, time: 1000, BARE, sameArm, H, playAnim() {}, prepareAction() {} }
  const f = runInNewContext(cut('function ingest(', '/* 每格：') + cut('function animTick(', 'function push(') + cut('function push(', '\n}\n') + '\n}\n' + cut('function remoteBlade(', '// 與畫面相同') + ';({ingest,ingestAct,animTick,remoteBlade})', ctx)
  const F = () => new Float64Array(NS)
  const r = { armIn: BARE, trialWeapon: '', armStyle: '', cur: null, tx: F(), ty: F(), th: F(), tf: F(), tm: F(), ns: 0, hd: 0, anim: { arm: BARE, blade: 1000, n: 'Idle', t: 0, ts: 1, once: 0, rs: -1 },
    aq: { arm: new Array(AQ).fill(BARE), blade: new Int16Array(AQ), n: new Array(AQ).fill(''), t: F(), ts: F(), once: new Uint8Array(AQ), rs: new Int32Array(AQ), at: F(), h: 0, cnt: 0 } }
  const see = (t) => { ctx.time = t; f.animTick(r, t); f.remoteBlade(r, t); return shown.at(-1) }
  const get = (t, blade, arm, x = 0) => { ctx.time = t; if (arm) r.armIn = readArm(arm); f.ingest(r, [x, 0, 0, 0, 'Sword_Idle', 0, 1, 0, 0, blade]) }
  return { r, f, ctx, see, get, shown }
}
test('旁觀端換武器：跟拔收進度一起延後 0.15 秒；兩筆之間先收到底再拿出新的，不會拿著新武器收、也不會拿著舊武器拔', () => {
  const { see, get, shown } = peer()
  get(1000, 1000, { k: 'gs' }); get(1100, 700); get(1200, 380)
  see(1340); assert.deepEqual(shown.at(-1).slice(0, 2), ['gs', ''])
  get(1300, 210, { k: 'tw' }); get(1400, 800); get(1500, 1000)      // 送端在 1200～1300 之間換手
  see(1351); assert.equal(shown.at(-1)[0], 'gs')                    // 收到新種類了，但畫面時間還在 1201：仍是舊的
  let last = 'gs', low = 1
  for (let t = 1351; t <= 1700; t += 4) {
    const [k, , p] = see(t)
    if (k !== last) { assert.ok(p < 0.03, '換模型時武器要在最低點，實際 ' + p); assert.deepEqual([last, k], ['gs', 'tw']); last = k }
    low = Math.min(low, p)
  }
  assert.equal(last, 'tw'); assert.ok(low < 0.03); assert.equal(see(1701)[2], 1)
})
test('旁觀端：延遲、補包一起到也是種類與進度同一筆；只換款式、站著不動也會換；換回來也對', () => {
  const { r, f, ctx, see, get, shown } = peer()
  get(1000, 1000, { k: 'st' }); see(1200); assert.deepEqual(shown.at(-1), ['st', '', 1])
  // 卡了 0.6 秒後三筆同時到
  get(1800, 300); get(1801, 200, { k: 'gs' }); get(1802, 1000)
  for (let t = 1800; t < 2000; t += 5) { const [k, , p] = see(t); if (k === 'gs') assert.ok(t >= 1950, '不能比畫面時間早換 ' + t) }
  assert.deepEqual(see(2000), ['gs', '', 1])
  // 站著不動、只有外觀變：沒有新的動作封包也要換
  r.armIn = readArm({ k: 'st', s: 'ST2' }); ctx.time = 2400; f.ingestAct(r, [0, 0, 0, 0, 'Sword_Idle', 0, 1, 0, 0, 1000], 2400)
  assert.equal(see(2540)[0], 'gs'); assert.deepEqual(see(2560), ['st', 'ST2', 1])
})
test('送出：武器和動作取樣同一則；補送的是已經送過的那份，不會比動作早到', () => {
  const send = cut('function sendTick(', '/* ============================== 其他玩家')
  assert.match(send, /SPATCH\.arm = armSent; SPATCH\.trialWeapon = armSent\.k;[\s\S]*room\.presence\(SPATCH\)/)
  assert.doesNotMatch(src, /addEventListener\('rc:trial-weapon'/)
  assert.match(src, /const enchantSync = \(\) => room\?\.presence\(armSent \?/)
})

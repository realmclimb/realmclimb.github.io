import { receivePose } from '../dev/animation/hero_life.mjs'
import { peerArm, sameArm, BARE } from './arm_look.mjs'
// 0.17 v9（12-21，claude-verify）：別人畫面上的限定稱號、限定外觀要伺服器核對通過才畫（./peer_verify.mjs＋mp.js 的 onPeers）。
// 用 mp.js 原始碼裡真正的 onPeers／showLimited／verifyAll／addRemote／ingest（跟 scrub.test.mjs 一樣切出來在 vm 裡跑），
// 核對介面用 dev/game/hidden_server.mjs 真正的 createTitleVerifier／createCosmeticVerifier（查詢換成假的）。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { shownTitle, shownWear, wantCid, peerCid, limitedTitle, LIMITED_WEAR } from './peer_verify.mjs'
import { titleId } from '../dev/game/titles.mjs'
import { appearance, peerCode } from '../dev/game/cosmetics.mjs'
import { createTitleVerifier, createCosmeticVerifier } from '../dev/game/hidden_server.mjs'

const src = readFileSync(new URL('./mp.js', import.meta.url), 'utf8')

// ---------- 一、判斷規則 ----------
test('v9 判斷：一般稱號照舊；限定稱號、限定外觀沒有核對介面、介面丟錯、介面不認得一律不顯示；示範（檢視端）照廣播', () => {
  const yes = { isLimited: () => true, check: () => 'yes', mask: (c, n, code) => code }
  const no = { isLimited: () => true, check: () => 'no', mask: () => 0 }
  const boom = { isLimited: () => true, check: () => { throw Error('x') }, mask: () => { throw Error('x') } }
  assert.equal(shownTitle('lamp1', 'A', '甲', undefined), 'lamp1', '一般稱號不用核對')
  assert.equal(shownTitle('lynx', 'A', '甲', no), 'lynx')
  assert.equal(shownTitle(null, 'A', '甲', yes), null)
  for (const id of ['ferry', 'eighth', 'letter']) {
    assert.equal(limitedTitle(id), true)
    assert.equal(shownTitle(id, 'A', '甲', undefined), null, id + '：沒有核對介面')
    assert.equal(shownTitle(id, 'A', '甲', no), null)
    assert.equal(shownTitle(id, 'A', '甲', { ...yes, check: () => 'pending' }), null, '查詢中')
    assert.equal(shownTitle(id, 'A', '甲', boom), null, '介面丟錯')
    assert.equal(shownTitle(id, 'A', '甲', { ...yes, isLimited: () => false }), null, '核對介面不認得的限定稱號：不顯示')
    assert.equal(shownTitle(id, 'A', '甲', yes), id)
    assert.equal(shownTitle(id, 'A', '甲', undefined, true), id, '檢視端示範')
  }
  assert.equal(LIMITED_WEAR, 7)
  assert.equal(shownWear(7, 'A', '甲', undefined), 0)
  assert.equal(shownWear(7, 'A', '甲', boom), 0)
  assert.equal(shownWear(7, 'A', '甲', { mask: () => 'x' }), 0, '介面回傳怪東西')
  assert.equal(shownWear(7, 'A', '甲', { mask: () => 5 }), 5)
  assert.equal(shownWear(7, 'A', '甲', undefined, true), 7, '檢視端示範')
  assert.equal(shownWear(0, 'A', '甲', undefined), 0)
  assert.equal(shownWear(9, 'A', '甲', yes, true), 0, '外觀碼超出範圍')
  assert.equal(peerCid('Ab_9-x'), 'Ab_9-x')
  for (const v of ['', 'a b', 'x'.repeat(33), 5, null, {}]) assert.equal(peerCid(v), '')
})

// ---------- 二、mp.js 的 onPeers（切出原始碼在 vm 裡跑） ----------
const a = src.indexOf('function onPeers('),
  b = src.indexOf('const angLerp')
assert.ok(a > 0 && b > a)
function harness({ T, C, search = '', host = 'realmclimb.pages.dev' } = {}) {
  const cloaks = []
  const window = { __hiddenTitles: T, __hiddenCosmetics: C }
  const node = () => ({ remove() {}, d: null })
  const ctx = {
    window,
    H: {
      THREE: { Group: class {} },
      scene: { add() {}, remove() {} },
      LB: [],
      addLabel() {
        this.LB.push({ d: { classList: { add() {} }, replaceChildren() {}, prepend() {}, remove() {} } })
      },
    },
    remotes: new Map(),
    RL: [],
    GAME: 'm1',
    nOnline: 0,
    NS: 8,
    AQ: 8,
    SEND_MS: 100,
    performance: { now: () => ctx.clock },
    clock: 1000,
    document: { createTextNode: (t) => ({ data: t }) },
    titleId,
    titleNode: (id) => (id ? { id, remove() {} } : null),
    peerCode,
    peerCid,
    shownTitle,
    shownWear,
    appearanceDemo: (kind) => new URLSearchParams(search).get(kind) === 'demo' && host !== 'realmclimb.pages.dev',
    swordStyle: (s) => s || 'plain',
    styleSword() {},
    syncCloak: (r) => cloaks.push([r.peer, r.cosmetics]),
    receiveChat() {},
    receivePose,
    peerArm,
    sameArm,
    BARE,
    showChat() {},
    hudUpd() {},
    partyPeers() {},
    disposeCC() {},
    prepareAction() {},
    LOG() {},
  }
  const fns = runInNewContext('"use strict";' + src.slice(a, b) + ';({ onPeers, verifyAll, showLimited })', ctx)
  let n = 0
  const S = () => [n++, 254, 0, 0, 'Idle', 0, 1, 0, 0, 1000]
  const peer = (id, pr) => ({ peer: id, presence: { g: 'm1', s: S(), ...pr } })
  return { ctx, ...fns, cloaks, peer, r: (id) => ctx.remotes.get(id) }
}
// 假的伺服器查詢＋手動定時器（hidden_server 真正的核對）
function verifiers({ titles = {}, cosmetics = {}, live = () => true, fail = false } = {}) {
  const calls = { titles: 0, cosmetics: 0 }
  const timers = []
  const mk = (make, field, rows) =>
    make({
      lookup: async (cids) => {
        calls[field]++
        if (fail) throw Error('連不上')
        return { result: 'ok', [field]: Object.fromEntries(cids.filter((c) => rows[c]).map((c) => [c, rows[c]])) }
      },
      live,
      timer: (f) => timers.push(f),
    })
  return {
    T: mk(createTitleVerifier, 'titles', titles),
    C: mk(createCosmeticVerifier, 'cosmetics', cosmetics),
    calls,
    async run() {
      while (timers.length) {
        await timers.shift()()
        for (let i = 0; i < 4; i++) await new Promise((r) => setImmediate(r))
      }
    },
  }
}
const ROWS = { titles: { A: { name: '甲', titles: ['ferry'] } }, cosmetics: { A: { name: '甲', cosmetics: ['ferry_hat', 'tide_lamp'] } } }

test('v9 遠端玩家：伺服器核對通過才顯示限定稱號與外觀（查詢回來自動重畫）；偽造存檔、拿別人編號都不顯示', async () => {
  const V = verifiers(ROWS)
  const M = harness(V)
  M.verifyAll() // 訂閱查詢回來的重畫（mp.js 每 1.5 秒也會叫一次）
  const list = [
    M.peer('p1', { n: '甲', tt: 'ferry', ci: 'A', cosmetics: 7 }),
    M.peer('p2', { n: '乙', tt: 'letter', ci: 'B', cosmetics: 7 }), // 改存檔：伺服器沒有紀錄
    M.peer('p3', { n: '冒名', tt: 'ferry', ci: 'A', cosmetics: 1 }), // 拿別人的角色編號
    M.peer('p4', { n: '丁', tt: 'lamp1', cosmetics: 0 }), // 一般稱號
    M.peer('p5', { n: '戊', tt: 'eighth', cosmetics: 4 }), // 沒帶角色編號
  ]
  M.onPeers(list)
  assert.equal(M.r('p1').tt, null, '查詢中：先不顯示')
  assert.ok(!M.r('p1').title)
  assert.equal(M.r('p1').cosmetics, 0, '查詢中：畫成沒戴')
  assert.equal(M.r('p4').tt, 'lamp1', '一般稱號照舊')
  Object.assign(M.r('p1'), { root: {}, sex: 'm' }) // 角色模型已建好
  await V.run()
  assert.equal(V.calls.titles, 1, '同一批合成一次')
  assert.equal(V.calls.cosmetics, 1)
  assert.equal(M.r('p1').tt, 'ferry', '查詢回來自動重畫：稱號')
  assert.equal(M.r('p1').title.id, 'ferry')
  assert.equal(M.r('p1').cosmetics, 5, '斗笠＋提燈通過；郵差包沒有紀錄')
  assert.equal(M.cloaks.filter((c) => c[0] === 'p1').at(-1)[1], 5, '外觀變了就重掛')
  for (const id of ['p2', 'p3', 'p5']) {
    assert.equal(M.r(id).tt, null, id)
    assert.ok(!M.r(id).title, id)
    assert.equal(M.r(id).cosmetics, 0, id)
  }
  assert.equal(M.r('p2').ttIn, 'letter', '原始廣播另外記著（核對通過才換上）')
  assert.equal(M.r('p2').cosIn, 7)
  // 卸下：照廣播馬上拿掉
  M.onPeers([M.peer('p1', { n: '甲', tt: null, ci: null, cosmetics: 0 })])
  assert.equal(M.r('p1').tt, null)
  assert.equal(M.r('p1').cosmetics, 0)
})

test('v9 遠端玩家：只有稱號要查、或只有外觀要查時，查詢回來也會重畫（兩個核對介面各自訂閱）', async () => {
  for (const [pr, want] of [
    [{ tt: 'ferry', cosmetics: 0 }, (r) => r.tt === 'ferry'],
    [{ tt: null, cosmetics: 1 }, (r) => r.cosmetics === 1],
  ]) {
    const V = verifiers(ROWS)
    const M = harness(V)
    M.verifyAll()
    M.onPeers([M.peer('p1', { n: '甲', ci: 'A', ...pr })])
    await V.run()
    assert.equal(V.calls.titles + V.calls.cosmetics, 1)
    assert.ok(want(M.r('p1')), JSON.stringify(pr))
  }
})

test('v9 遠端玩家：查詢失敗、核對介面不在（隱藏任務沒掛上或已銷毀）、介面丟錯都安全退回不顯示，畫面不報錯、其他人照常更新', async () => {
  const V = verifiers({ ...ROWS, fail: true })
  const M = harness(V)
  M.verifyAll()
  M.onPeers([M.peer('p1', { n: '甲', tt: 'ferry', ci: 'A', cosmetics: 7 }), M.peer('p2', { n: '丁', tt: 'lamp1' })])
  await V.run()
  assert.equal(V.calls.titles, 1)
  assert.equal(M.r('p1').tt, null, '查詢失敗：不顯示')
  assert.equal(M.r('p1').cosmetics, 0)
  // 介面不在
  const N = harness({})
  N.onPeers([N.peer('p1', { n: '甲', tt: 'ferry', ci: 'A', cosmetics: 7 }), N.peer('p2', { n: '丁', tt: 'lamp1' })])
  assert.equal(N.r('p1').tt, null)
  assert.equal(N.r('p1').cosmetics, 0)
  assert.equal(N.r('p2').tt, 'lamp1')
  // 介面丟錯：這個人不顯示，後面的人照常（onPeers 沒有中斷）
  const bad = { isLimited: () => true, check: () => { throw Error('x') }, mask: () => { throw Error('x') }, onChange: () => { throw Error('x') } }
  const X = harness({ T: bad, C: bad })
  X.verifyAll()
  X.onPeers([X.peer('p1', { n: '甲', tt: 'ferry', ci: 'A', cosmetics: 7 }), X.peer('p2', { n: '丁', tt: 'lamp1' })])
  assert.equal(X.r('p1').tt, null)
  assert.equal(X.r('p1').cosmetics, 0)
  assert.equal(X.r('p2').tt, 'lamp1')
  assert.equal(X.ctx.nOnline, 2, 'onPeers 跑完（線上人數有更新）')
  // 通過之後隱藏任務被銷毀（換角）：下一次重套就拿掉
  const V2 = verifiers(ROWS)
  const M2 = harness(V2)
  M2.verifyAll()
  M2.onPeers([M2.peer('p1', { n: '甲', tt: 'ferry', ci: 'A', cosmetics: 7 })])
  await V2.run()
  assert.equal(M2.r('p1').tt, 'ferry')
  delete M2.ctx.window.__hiddenTitles
  delete M2.ctx.window.__hiddenCosmetics
  M2.verifyAll()
  assert.equal(M2.r('p1').tt, null)
  assert.equal(M2.r('p1').cosmetics, 0)
})

test('v9 遠端玩家：30 人每秒 10 次廣播、持續 30 秒 → 稱號、外觀各只查 1 次（不是每幀、每人每秒都打伺服器）', async () => {
  const titles = {},
    cosmetics = {}
  for (let i = 0; i < 30; i++) {
    titles['c' + i] = { name: 'n' + i, titles: ['ferry'] }
    cosmetics['c' + i] = { name: 'n' + i, cosmetics: ['mail_bag'] }
  }
  const V = verifiers({ titles, cosmetics })
  const M = harness(V)
  M.verifyAll()
  for (let round = 0; round < 300; round++) {
    M.ctx.clock += 100
    M.onPeers(Array.from({ length: 30 }, (_, i) => M.peer('p' + i, { n: 'n' + i, tt: 'ferry', ci: 'c' + i, cosmetics: 2 })))
    if (round % 15 === 0) M.verifyAll()
    if (round === 3) await V.run()
  }
  await V.run()
  assert.equal(V.calls.titles, 1)
  assert.equal(V.calls.cosmetics, 1)
  for (let i = 0; i < 30; i++) {
    assert.equal(M.r('p' + i).tt, 'ferry')
    assert.equal(M.r('p' + i).cosmetics, 2)
  }
})

test('v9 總開關關閉：遠端的限定稱號、限定外觀一律不顯示，完全不打伺服器；一般稱號照舊', async () => {
  const V = verifiers({ ...ROWS, live: () => false })
  const M = harness(V)
  M.verifyAll()
  for (let k = 0; k < 50; k++) {
    M.onPeers([M.peer('p1', { n: '甲', tt: 'ferry', ci: 'A', cosmetics: 7 }), M.peer('p2', { n: '丁', tt: 'lynx' })])
    M.verifyAll()
  }
  await V.run()
  assert.equal(V.calls.titles + V.calls.cosmetics, 0)
  assert.equal(M.r('p1').tt, null)
  assert.equal(M.r('p1').cosmetics, 0)
  assert.equal(M.r('p2').tt, 'lynx')
})

test('v9 檢視端示範（本機、預覽站 ?title=demo&cosmetic=demo）照廣播顯示；正式網域帶同樣參數不算', () => {
  const D = harness({ search: '?title=demo&cosmetic=demo', host: 'localhost' })
  D.onPeers([D.peer('p1', { n: '甲', tt: 'eighth', cosmetics: 7 })])
  assert.equal(D.r('p1').tt, 'eighth')
  assert.equal(D.r('p1').cosmetics, 7)
  const P = harness({ search: '?title=demo&cosmetic=demo', host: 'realmclimb.pages.dev' })
  P.onPeers([P.peer('p1', { n: '甲', tt: 'eighth', cosmetics: 7 })])
  assert.equal(P.r('p1').tt, null)
  assert.equal(P.r('p1').cosmetics, 0)
  assert.match(src, /const TDEMO = appearanceDemo\('title'\), CDEMO = appearanceDemo\('cosmetic'\);/, 'mp.js 用 appearanceDemo（只看主機名）判斷示範')
})

test('v9 修正：遠端位置的時間環不再跟稱號欄位撞名（0.16 候選的 r.tt 被 addRemote 設成 null，ingest 的 push 丟錯、onPeers 中斷）', () => {
  const M = harness({})
  for (let k = 0; k < 5; k++) {
    M.ctx.clock += 100
    M.onPeers([M.peer('p1', { n: '甲', tt: 'lamp1' }), M.peer('p2', { n: '乙', tt: null })])
  }
  assert.equal(M.r('p1').ns, 5, '位置有收進時間環')
  assert.equal(M.r('p2').ns, 5, '第二個人也有（onPeers 沒有中斷）')
  assert.ok(M.r('p1').tm instanceof Float64Array || M.r('p1').tm?.constructor?.name === 'Float64Array')
  assert.equal(M.r('p1').tt, 'lamp1', '稱號欄位照舊是稱號')
  assert.equal(M.ctx.nOnline, 2)
})

// ---------- 三、自己的廣播：角色編號只在需要時才帶 ----------
test('v9 自己的廣播：核對打開而且戴著限定稱號或限定外觀才帶角色編號（ci）；總開關關閉、只戴一般稱號都不帶', () => {
  const s = src.indexOf('const myCosmetics'),
    e = src.indexOf("addEventListener('rc:title-save'")
  assert.ok(s > 0 && e > s)
  const sent = [],
    on = {}
  const window = { __inv: { INV: { P: { cosmetics: {} } } }, __rcTitleOn: null }
  const ctx = {
    window,
    appearance,
    wantCid,
    ls: { get: (k) => (k === 'rc_cid' ? 'myCid1' : null) },
    room: { presence: (p) => sent.push(p) },
    GAME: 'm1',
    myName: () => '甲',
    myLook: () => '',
    myLv: () => 3,
    addEventListener: (k, f) => (on[k] = f),
  }
  const { idSync } = runInNewContext('"use strict";' + src.slice(s, e) + ';({ idSync })', ctx)
  const live = (v) => ({ live: () => v })
  idSync()
  assert.equal(sent.at(-1).ci, null, '沒有核對介面')
  window.__rcTitleOn = 'ferry'
  window.__hiddenTitles = live(false)
  idSync()
  assert.equal(sent.at(-1).ci, null, '總開關關閉：不帶')
  window.__hiddenTitles = live(true)
  idSync()
  assert.equal(sent.at(-1).ci, 'myCid1', '戴限定稱號、核對打開：帶')
  assert.equal(sent.at(-1).tt, 'ferry')
  window.__rcTitleOn = 'lamp1'
  on['rc:title']()
  assert.equal(sent.at(-1).ci, null, '換成一般稱號：不帶')
  window.__inv.INV.P.cosmetics = { head: 'ferry_hat' }
  window.__hiddenCosmetics = live(true)
  on['rc:cosmetics']()
  assert.equal(sent.at(-1).cosmetics, 1)
  assert.equal(sent.at(-1).ci, 'myCid1', '戴限定外觀：帶')
  window.__hiddenCosmetics = live(false)
  on['rc:cosmetics']()
  assert.equal(sent.at(-1).ci, null)
})

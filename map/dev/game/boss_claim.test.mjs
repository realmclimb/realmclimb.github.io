// B18-1（12-22 Astra）：任務首領（主線 04 夜鉤猞、09 沼背獸）打倒後任務進度沒寫進去，可以再打一次；
// 但經驗、金幣素材、天賦球每場遭遇只結算一次，重打、重新整理、換頁都不能重領。
// 戰鬥程式是 combat.js 原文抽出來執行；背包、掉落用真的模組。
import { test, mock, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createInventory } from './inventory.mjs'
import { mountLoot } from './loot.mjs'
import * as C from './stats_v2.mjs'

const SRC = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const line = (a) => { const i = SRC.indexOf('\n' + a) + 1; assert.ok(i > 0, '找不到 ' + a); return SRC.slice(i, SRC.indexOf('\n', i)) }
const from = (a, b) => { const i = SRC.indexOf('\n' + a) + 1, j = SRC.indexOf(b, i); assert.ok(i > 0 && j > i, a); return SRC.slice(i, j) }
const CODE = [
  line('const GMON='), line('const DEMO_EXP_K='), from('function growWrite(', '\n// 加成只進入'), from('function growCalc(', '\nfunction growFx('), line('function growExp('),
  from('function growKill(', '\n// 12-17 製作人選 C3-B'), from('const GROW_KEYS=', '\n/* 審查 6：'), from('function ledgerKey(', '\nwindow.__grow='), from('function v2Orbs(', '\n// ---- 〈千羽迴信〉'),
].join('\n')

// fail[鍵]＝接下來幾次寫入失敗；skip[鍵]＝先成功幾次再開始失敗
function disk(cid = 'a') {
  const m = new Map([['rc_cid', cid]]), fail = {}, skip = {}
  return {
    m, fail, skip,
    getItem: (k) => m.get(k) ?? null,
    setItem(k, v) {
      if (skip[k] > 0) skip[k]--
      else if (fail[k] > 0) { fail[k]--; throw Error('Quota') }
      m.set(k, String(v))
    },
    removeItem: (k) => m.delete(k),
    // 換角色：rc_grow 只有一格，跟著角色換（同正式站的雲端讀回）
    use(next) {
      m.set('grow@' + m.get('rc_cid'), m.get('rc_grow') ?? '')
      m.set('rc_cid', next)
      const g = m.get('grow@' + next)
      g ? m.set('rc_grow', g) : m.delete('rc_grow')
    },
  }
}
let live = []
// 開一次網頁：成長、背包、掉落都從同一份存檔讀回來（真的 growLoad、背包、帳本、掉落模組）
function page(store, { tab = disk(), writable = () => true } = {}) {
  const bus = new EventTarget(), feed = []
  const GROW = { core: C, lv: 1, exp: 0, pts: 0, orb: 1, st: C.baseStats(), kc: {}, sk: [], rcpt: [], home: [0, 0] }
  const win = { RCMP: { get writable() { return writable() } }, dispatchEvent: (e) => bus.dispatchEvent(e) }
  const timers = new Set()
  const later = (f, t) => { const id = globalThis.setTimeout(() => { timers.delete(id); f() }, t); timers.add(id); return id }
  const env = {
    GROW, SV2: { ...C, rollOrbs: () => ({ basic: 1, rare: 0 }) }, window: win, localStorage: store, sessionStorage: tab, CustomEvent, growStats: () => GROW.st,
    growFx: (r) => feed.push('經驗 ' + r.add), growHud() {}, toast: (t) => feed.push(t), setTimeout: later, clearTimeout: (id) => globalThis.clearTimeout(id), console: { warn() {} },
  }
  const F = new Function(...Object.keys(env), CODE + "\nreturn{growKill,growLoad,growExp,growSave,growExpOnce,pageOwned:typeof pageOwned==='function'?pageOwned:()=>true,claimRun:typeof claimRun==='function'?claimRun:()=>{}}")(...Object.values(env))
  F.growLoad()
  const cid = store.getItem('rc_cid'), ledger = 'rc_ledger_' + cid
  globalThis.sessionStorage = tab
  // 同正式頁 progressStore：不能寫的分頁靜靜略過
  const guarded = { getItem: store.getItem, setItem: (k, v) => { if (writable() && F.pageOwned('背包')) store.setItem(k, v) } }
  const inv = createInventory({ store: guarded, key: 'rc_inv_' + cid, ledger, current: () => store.getItem('rc_cid') === cid })
  const T = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : T), apply: () => T, construct: () => T })
  globalThis.addEventListener = (t, f) => bus.addEventListener(t, f)
  globalThis.removeEventListener = (t, f) => bus.removeEventListener(t, f)
  globalThis.document = { createElement: () => T }
  const loot = mountLoot({ THREE: T, scene: T, ground: () => 0, world() {}, inv, store: guarded, key: 'rc_loot_' + cid, onPick: (t) => feed.push(t) })
  later(F.claimRun, 3000)
  let kills = 0
  bus.addEventListener('rc:kill', () => kills++)
  const boss = (sp, claim, lv = 9) => ({ sp, claim, X: 1, Y: 2, cb: { lv, elite: 1 } })
  const p = {
    ...F, GROW, inv, feed, loot, kill: (m) => F.growKill(m), boss, get kills() { return kills },
    close() { for (const id of timers) globalThis.clearTimeout(id); loot.dispose(); live = live.filter((q) => q !== p) },
    state: () => [GROW.lv, GROW.exp, GROW.orb, GROW.kc.marsh | 0, inv.P.gold, JSON.stringify(inv.P.inv)],
  }
  live.push(p)
  return p
}
afterEach(() => { while (live.length) live[0].close(); mock.timers.reset() })
beforeEach(() => mock.timers.enable({ apis: ['setTimeout'] }))
const wait = (s) => { for (let i = 0; i < s; i++) mock.timers.tick(1000) }
const reload = (p, store, o) => { p.close(); const q = page(store, o); wait(20); return q }
// 沒出任何差錯時該拿到多少（素材是擲的，只比經驗、球、擊殺數；金幣要有）
const full = (p) => { const [lv, exp, orb, kc, gold] = p.state(); return { exp: lv > 1 || exp > 0, orb: orb - (lv - 1), kc, gold: gold > 0 } }
const PAID = { exp: true, orb: 2, kc: 1, gold: true }

for (const [name, sp, claim] of [['沼背獸', 'marsh', 'boss:09'], ['夜鉤猞', 'lynx', 'boss:04']])
  test(name + '：任務沒往下走可以再打，擊倒照樣通知任務，但經驗、金幣素材、天賦球只給第一次；重新整理後再打也一樣', () => {
    const store = disk(), p = page(store)
    p.kill(p.boss(sp, claim))
    const got = p.state()
    assert.ok(got[1] > 0 || got[0] > 1, '第一次有經驗')
    assert.ok(got[4] > 0, '第一次有金幣')
    assert.ok(got[2] > 1, '第一次有天賦球')
    p.feed.length = 0
    for (let i = 0; i < 5; i++) p.kill(p.boss(sp, claim))
    assert.equal(p.kills, 6) // 任務每次都收到擊倒
    assert.deepEqual(p.state(), got)
    assert.deepEqual(p.feed, [])
    const q = reload(p, store)
    q.kill(q.boss(sp, claim))
    assert.deepEqual(q.state(), got)
    assert.equal(q.kills, 1)
  })

test('一般野獸、常駐的夜鉤猞（沒有識別）照舊每次都給；另一個角色各領各的', () => {
  const store = disk(), p = page(store)
  p.kill(p.boss('lynx', ''))
  const a = p.state()
  p.kill(p.boss('lynx', ''))
  assert.ok(p.inv.P.gold > a[4] && p.GROW.orb > a[2])
  p.kill(p.boss('marsh', 'boss:09'))
  p.close()
  store.use('b')
  const q = page(store), g0 = q.inv.P.gold, o0 = q.GROW.orb
  q.kill(q.boss('marsh', 'boss:09'))
  assert.ok(q.inv.P.gold > g0 && q.GROW.orb > o0)
})

test('擊倒當下存檔失敗：不算領過，存檔恢復後自動補上，只補一次；補上之前重打也不會多給', () => {
  {
    const store = disk(), p = page(store), before = p.state()
    store.fail.rc_grow = 2
    store.fail.rc_inv_a = 2
    p.kill(p.boss('marsh', 'boss:09'))
    assert.deepEqual(p.state(), before)
    p.kill(p.boss('marsh', 'boss:09')) // 還沒補上前又打一次
    for (let i = 0; i < 6; i++) mock.timers.tick(5000)
    const got = p.state()
    assert.ok(got[4] > 0 && got[2] > before[2] && got[3] === 1)
    for (let i = 0; i < 6; i++) mock.timers.tick(5000)
    p.kill(p.boss('marsh', 'boss:09'))
    assert.deepEqual(p.state(), got)
    const q = reload(p, store)
    q.kill(q.boss('marsh', 'boss:09'))
    assert.deepEqual(q.state(), got)
  }
})

// ---------- 12-22 Astra 第七串 ----------
test('P1 少領：經驗、背包、帳本任一個先寫失敗，馬上重新整理，讀檔後自動補齊，只補一次', () => {
  for (const keys of [['rc_grow'], ['rc_inv_a'], ['rc_ledger_a'], ['rc_grow', 'rc_inv_a'], ['rc_grow', 'rc_inv_a', 'rc_ledger_a']])
    for (const n of [1, 2, 3])
      for (const skip of [0, 1, 2]) {
        const store = disk(), tab = disk(), p = page(store, { tab }), why = keys + ' 先成功 ' + skip + ' 次再失敗 ' + n + ' 次'
        for (const k of keys) store.fail[k] = n, store.skip[k] = skip
        p.kill(p.boss('marsh', 'boss:09'))
        for (const k of keys) store.fail[k] = store.skip[k] = 0
        const q = reload(p, store, { tab })
        assert.deepEqual(full(q), PAID, why)
        const got = q.state()
        q.kill(q.boss('marsh', 'boss:09'))
        wait(30)
        const r = reload(q, store, { tab })
        r.kill(r.boss('marsh', 'boss:09'))
        assert.deepEqual(r.state(), got, why)
        assert.ok(!/due/.test(store.getItem('rc_ledger_a')), why + '：補完要清掉待領')
        assert.equal(tab.getItem('rc_due_a'), null, why)
        r.close()
      }
})

test('P1 少領：不重新整理也會自動補；失敗期間重打不多給', () => {
  for (const skip of [0, 1, 2, 3]) {
    const store = disk(), p = page(store)
    store.skip.rc_grow = store.skip.rc_inv_a = skip
    store.fail.rc_grow = store.fail.rc_inv_a = 3
    p.kill(p.boss('marsh', 'boss:09'))
    p.kill(p.boss('marsh', 'boss:09'))
    wait(40)
    assert.deepEqual(full(p), PAID, '先成功 ' + skip)
    p.close()
  }
})

test('P1 少領：只有第二次 rc_grow 寫入失敗，天賦球不會單獨不見（經驗、天賦球、擊殺數、收據同一筆）', () => {
  const store = disk(), p = page(store)
  store.skip.rc_grow = 1
  store.fail.rc_grow = 1
  p.kill(p.boss('marsh', 'boss:09'))
  const q = reload(p, store)
  assert.deepEqual(full(q), PAID)
  const d = JSON.parse(store.getItem('rc_grow'))
  assert.ok(d.rcpt.includes('boss:09:a') && d.kc.marsh === 1)
})

test('P1 少領：這個分頁暫時不能寫（別的分頁接手或正在對帳），恢復後補上；沒恢復就重新整理也補得回來', () => {
  let on = false
  const store = disk(), tab = disk(), p = page(store, { tab, writable: () => on })
  p.kill(p.boss('lynx', 'boss:04', 4))
  wait(20)
  assert.equal(store.getItem('rc_grow'), null)
  assert.equal(store.getItem('rc_ledger_a'), null)
  on = true
  wait(6)
  assert.ok(p.GROW.kc.lynx === 1 && p.inv.P.gold > 0)
  const s2 = disk(), t2 = disk(), q = page(s2, { tab: t2, writable: () => false })
  q.kill(q.boss('lynx', 'boss:04', 4))
  const r = reload(q, s2, { tab: t2 })
  assert.ok(r.GROW.kc.lynx === 1 && r.inv.P.gold > 0)
})

test('P1 換角：甲寫入失敗、重試前換成乙——乙的等級、帳本、背包都不變；甲下次讀檔補齊', () => {
  const store = disk(), tab = disk(), p = page(store, { tab })
  p.growExp(3000, 'test') // 甲先升幾級
  const lv = p.GROW.lv
  assert.ok(lv > 1)
  const orb0 = p.GROW.orb
  store.fail.rc_grow = store.fail.rc_inv_a = 1
  p.kill(p.boss('marsh', 'boss:09'))
  store.use('b')
  store.setItem('rc_grow', JSON.stringify({ lv: 1, exp: 0, st: C.baseStats(), pts: 0, kc: {}, sk: [], orb: 1 }))
  const b0 = store.getItem('rc_grow')
  wait(60) // 舊頁還開著、仍可寫
  assert.equal(store.getItem('rc_grow'), b0)
  assert.equal(store.getItem('rc_ledger_b'), null)
  assert.equal(store.getItem('rc_inv_b'), null)
  // 舊頁在換角後才打倒：不寫任何角色存檔，記在這個分頁，甲回來再補
  p.kill(p.boss('lynx', 'boss:04', 4))
  wait(20)
  assert.equal(store.getItem('rc_grow'), b0)
  assert.equal(store.getItem('rc_ledger_b'), null)
  // 乙自己開頁：不會拿到甲的
  const q = reload(p, store, { tab })
  assert.deepEqual([q.GROW.lv, q.GROW.exp, q.GROW.orb, q.inv.P.gold], [1, 0, 1, 0])
  q.close()
  store.use('a')
  const r = page(store, { tab })
  wait(20)
  assert.ok(r.GROW.lv >= lv && r.GROW.orb >= orb0 + 2 && r.inv.P.gold > 0)
  assert.deepEqual([r.GROW.kc.marsh, r.GROW.kc.lynx], [1, 1])
})

test('P2 重領：中間再入帳 61 筆委託，兩個任務首領的收據都還在，重打、重新整理都不再給', () => {
  const store = disk()
  let p = page(store)
  p.kill(p.boss('marsh', 'boss:09'))
  p.kill(p.boss('lynx', 'boss:04', 4))
  for (let i = 0; i < 61; i++) {
    assert.ok(p.growExpOnce(1, 'exp', 'bounty:' + i).ok)
    assert.ok(p.inv.trade({ gold: 1, receipt: 'bounty:' + i }).ok)
  }
  const got = p.state()
  for (const again of [0, 1]) {
    if (again) p = reload(p, store)
    p.kill(p.boss('marsh', 'boss:09'))
    p.kill(p.boss('lynx', 'boss:04', 4))
    wait(20)
    assert.deepEqual(p.state(), got)
  }
  // 其他收據照舊有上限（連兩張首領共 62、32、22 張以內），不會越積越多
  const L = JSON.parse(store.getItem('rc_ledger_a')), g = JSON.parse(store.getItem('rc_grow')), v = JSON.parse(store.getItem('rc_inv_a'))
  assert.ok(L.xp.length <= 62 && L.inv.length <= 62 && g.rcpt.length <= 32 && v.rcpt.length <= 22)
})

test('舊存檔只有擊殺數、沒有收據：沼背獸視為領過；夜鉤猞分不出是任務還是野外，最多再給一次、之後永久記住；野外那隻照常每次給', () => {
  const store = disk()
  store.setItem('rc_grow', JSON.stringify({ lv: 3, exp: 5, st: { ...C.baseStats(), str: 25 }, pts: 0, kc: { marsh: 1, lynx: 4 }, sk: [], orb: 2 }))
  let p = page(store)
  const s0 = p.state()
  p.kill(p.boss('marsh', 'boss:09'))
  assert.deepEqual(p.state(), s0)
  p.kill(p.boss('lynx', 'boss:04', 4))
  const s1 = p.state()
  assert.ok(s1[4] > s0[4] && p.GROW.kc.lynx === 5)
  p = reload(p, store)
  p.kill(p.boss('lynx', 'boss:04', 4))
  assert.deepEqual(p.state(), s1)
  p.kill(p.boss('lynx', '', 4))
  p.kill(p.boss('lynx', '', 4))
  assert.ok(p.GROW.kc.lynx === 7 && p.inv.P.gold > s1[4])
  assert.equal(JSON.parse(store.getItem('rc_ledger_a')).xp.filter((r) => /lynx|boss/.test(r)).length, 1)
})

test('不影響其他成長寫入：待領期間的一般經驗、配點照存，補發後兩邊都在', () => {
  const store = disk(), p = page(store)
  store.fail.rc_grow = 1
  p.kill(p.boss('marsh', 'boss:09'))
  p.growExp(3000, 'test')
  const a = JSON.parse(store.getItem('rc_grow'))
  assert.ok(a.lv > 1 && !a.rcpt)
  wait(10)
  const b = JSON.parse(store.getItem('rc_grow'))
  assert.ok((b.lv > a.lv || b.exp > a.exp) && b.rcpt.includes('boss:09:a') && b.kc.marsh === 1)
})

// ---------- 12-22 換角後舊頁不可寫（一般成長、背包、帳本） ----------
test('兩個分頁、一頁換角：舊頁再打一隻狼、配點、喝藥、領委託，新角色的成長與背包一個字都不變，舊角色的帳本也不動，並記一筆', () => {
  const store = disk(), p = page(store)
  p.growExp(3000, 'test')
  p.kill(p.boss('wolf', '', 3))
  assert.ok(p.GROW.lv > 1 && p.inv.P.gold > 0, '沒換角時照常存')
  assert.equal(JSON.parse(store.getItem('rc_grow')).lv, p.GROW.lv)
  // 另一頁建立乙
  store.use('b')
  store.setItem('rc_grow', JSON.stringify({ lv: 1, exp: 0, st: C.baseStats(), pts: 0, kc: {}, sk: [], orb: 1 }))
  store.setItem('rc_inv_b', JSON.stringify({ v: 2, gold: 7, inv: {}, rcpt: [] }))
  const all = JSON.stringify([...store.m])
  p.feed.length = 0
  p.kill(p.boss('wolf', '', 3))
  p.growSave('alloc')
  assert.equal(p.growExpOnce(50, 'exp', 'bounty:x').ok, false)
  assert.equal(p.inv.trade({ gold: 9, receipt: 'bounty:x' }).ok, false)
  p.inv.gain(5, [])
  wait(30)
  assert.equal(JSON.stringify([...store.m]), all)
  assert.ok(p.GROW.offPage > 0, '有記一筆')
  assert.equal(p.feed.filter((t) => /換成別的角色/.test(t)).length, 1, '只提示一次')
  // 換回甲（或甲重新整理）就照常
  p.close()
  store.use('a')
  const q = page(store), e0 = [q.GROW.lv, q.GROW.exp]
  q.kill(q.boss('wolf', '', 3))
  assert.notDeepEqual([JSON.parse(store.getItem('rc_grow')).lv, JSON.parse(store.getItem('rc_grow')).exp], e0)
})

test('換角後不可寫的接線：每個角色存檔入口都先核對；創角當頁改用新角色編號；多人存檔與位置也停', () => {
  const MP = readFileSync(new URL('../../mp/mp.js', import.meta.url), 'utf8')
  for (const [name, src] of [['戰鬥區塊', SRC], ['頁面', HTML]]) {
    assert.match(src, /function growWrite\(\)\{if\([^)]*!pageOwned\('成長'\)/, name)
    assert.match(src, /function ledgerWrite\(L,cid\)\{[^}]*!pageOwned\('帳本'\)/, name)
    assert.match(src, /function hbSave\(\)\{if\([^{]*!pageOwned\('快捷列'\)/, name)
  }
  assert.match(HTML, /setItem\(k,v\)\{if\(window\.RCMP\?\.writable!==false&&pageOwned\(k\)\)localStorage\.setItem\(k,v\)\}/)
  assert.match(HTML, /function seenSave\(\)\{if\(window\.RCMP\?\.writable===false\|\|!pageOwned\('探索'\)\)return/)
  assert.match(HTML, /try\{GROW\.cid=cid;GROW\.rcpt=\[\];/)
  assert.match(MP, /function activeOwner\(local = false\) \{\n  if \(!samePage\(\)\) return false/)
})

test('接線：沼背獸登場就帶 09 的識別；夜鉤猞只有任務那一場帶 04，放出來常駐後拿掉', () => {
  assert.match(HTML, /MOBS\.push\(m\);mobInit\(m\);m\.cb\.noRespawn=1;m\.claim='boss:09';/)
  assert.match(HTML, /m\.hide=!on;if\(!on\)continue;m\.claim=QLYNX\?'boss:04':''/)
  assert.match(HTML, /m\.lynxFree=true;m\.claim='';/)
})

// B18-1（12-22 Astra）：任務首領（主線 04 夜鉤猞、09 沼背獸）打倒後任務進度沒寫進去，可以再打一次；
// 但經驗、金幣素材、天賦球每場遭遇只結算一次，重打、重新整理、換頁都不能重領。
// 戰鬥程式是 combat.js 原文抽出來執行；背包、掉落用真的模組。
import { test, mock } from 'node:test'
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
  from('function growKill(', '\n// 12-17 製作人選 C3-B'), from('function ledgerKey(', '\nwindow.__grow='), from('function v2Orbs(', '\n// ---- 〈千羽迴信〉'),
].join('\n')

function disk(cid = 'a') {
  const m = new Map([['rc_cid', cid]]), fail = {}
  return { m, fail, getItem: (k) => m.get(k) ?? null, setItem(k, v) { if (fail[k] > 0) { fail[k]--; throw Error('Quota') } m.set(k, String(v)) }, removeItem: (k) => m.delete(k) }
}
// 開一次網頁：成長、背包、掉落都從同一份存檔讀回來
function page(store) {
  const bus = new EventTarget(), feed = []
  const saved = JSON.parse(store.getItem('rc_grow') || 'null') || {}
  const GROW = { core: C, lv: saved.lv ?? 6, exp: saved.exp ?? 0, pts: saved.pts ?? 0, orb: saved.orb ?? 1, st: C.baseStats(), kc: saved.kc ?? {}, sk: [], rcpt: saved.rcpt ?? [] }
  const win = { RCMP: { writable: true }, dispatchEvent: (e) => bus.dispatchEvent(e) }
  const env = {
    GROW, SV2: { ...C, rollOrbs: () => ({ basic: 1, rare: 0 }) }, window: win, localStorage: store, CustomEvent, growStats: () => GROW.st,
    growFx: (r) => feed.push('經驗 ' + r.add), growHud() {}, toast: (t) => feed.push(t), setTimeout: (f, t) => globalThis.setTimeout(f, t),
  }
  const { growKill } = new Function(...Object.keys(env), CODE + '\nreturn{growKill}')(...Object.values(env))
  const cid = store.getItem('rc_cid'), ledger = 'rc_ledger_' + cid
  const inv = createInventory({ store, key: 'rc_inv_' + cid, ledger })
  const T = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : T), apply: () => T, construct: () => T })
  globalThis.addEventListener = (t, f) => bus.addEventListener(t, f)
  globalThis.removeEventListener = (t, f) => bus.removeEventListener(t, f)
  globalThis.document = { createElement: () => T }
  const loot = mountLoot({ THREE: T, scene: T, ground: () => 0, world() {}, inv, store, key: 'rc_loot_' + cid, onPick: (t) => feed.push(t) })
  let kills = 0
  bus.addEventListener('rc:kill', () => kills++)
  const boss = (sp, claim, lv = 9) => ({ sp, claim, X: 1, Y: 2, cb: { lv, elite: 1 } })
  return { GROW, inv, feed, loot, kill: (m) => growKill(m), boss, get kills() { return kills }, state: () => [GROW.lv, GROW.exp, GROW.orb, GROW.kc.marsh | 0, inv.P.gold, JSON.stringify(inv.P.inv)] }
}

for (const [name, sp, claim] of [['沼背獸', 'marsh', 'boss:09'], ['夜鉤猞', 'lynx', 'boss:04']])
  test(name + '：任務沒往下走可以再打，擊倒照樣通知任務，但經驗、金幣素材、天賦球只給第一次；重新整理後再打也一樣', () => {
    const store = disk(), p = page(store)
    p.kill(p.boss(sp, claim))
    const got = p.state()
    assert.ok(got[1] > 0 || got[0] > 6, '第一次有經驗')
    assert.ok(got[4] > 0, '第一次有金幣')
    assert.ok(got[2] > 1, '第一次有天賦球')
    p.feed.length = 0
    for (let i = 0; i < 5; i++) p.kill(p.boss(sp, claim))
    assert.equal(p.kills, 6) // 任務每次都收到擊倒
    assert.deepEqual(p.state(), got)
    assert.deepEqual(p.feed, [])
    const q = page(store)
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
  store.m.set('rc_cid', 'b')
  const q = page(store), g0 = q.inv.P.gold, o0 = q.GROW.orb
  q.kill(q.boss('marsh', 'boss:09'))
  assert.ok(q.inv.P.gold > g0 && q.GROW.orb > o0)
})

test('擊倒當下存檔失敗：不算領過，存檔恢復後自動補上，只補一次；補上之前重打也不會多給', () => {
  mock.timers.enable({ apis: ['setTimeout'] })
  try {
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
    const q = page(store)
    q.kill(q.boss('marsh', 'boss:09'))
    assert.deepEqual(q.state(), got)
  } finally {
    mock.timers.reset()
  }
})

test('接線：沼背獸登場就帶 09 的識別；夜鉤猞只有任務那一場帶 04，放出來常駐後拿掉', () => {
  assert.match(HTML, /MOBS\.push\(m\);mobInit\(m\);m\.cb\.noRespawn=1;m\.claim='boss:09';/)
  assert.match(HTML, /m\.hide=!on;if\(!on\)continue;m\.claim=QLYNX\?'boss:04':''/)
  assert.match(HTML, /m\.lynxFree=true;m\.claim='';/)
})

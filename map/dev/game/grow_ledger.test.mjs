// 12-21 Astra 複審 #318（第三輪）P1 一、P1 二 的測試。
// P1 一：委託、支線經驗入帳（combat.js growExpOnce）先算、先存、確認存成功才放升級效果；存檔失敗什麼效果都沒有。
// P1 二：收據另外記在獨立帳本 rc_ledger_<角色>（正式站舊版不碰）；舊版存檔洗掉背包／成長存檔裡的收據後，回新版補領也不重複發。
// combat.js 是戰鬥區塊的原始碼（注入 index.html），這裡把用到的函式原文抽出來，配上假的畫面函式執行，測的是真正的程式碼。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createInventory } from './inventory.mjs'
import { createBountyBoard } from './bounty_board.mjs'
import { readLedger, ledgerPrep, ledgerConfirm, ledgerHas } from './ledger.mjs'
import { createSideQuests } from './side_quests.mjs'

const SRC = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
// 依大括號配對抽出一個函式的原文（略過字串裡的字元）
function extract(name) {
  const i = SRC.indexOf('function ' + name + '(')
  assert.ok(i >= 0, '找不到 ' + name)
  let depth = 0,
    q = null
  for (let j = SRC.indexOf('{', i); j < SRC.length; j++) {
    const c = SRC[j]
    if (q) {
      if (c === '\\') j++
      else if (c === q) q = null
      continue
    }
    if (c === "'" || c === '"' || c === '`') q = c
    else if (c === '{') depth++
    else if (c === '}' && --depth === 0) return SRC.slice(i, j + 1)
  }
  throw Error('沒配對到 ' + name)
}
const NAMES = ['growWrite', 'growEvent', 'growSave', 'growCalc', 'growFx', 'growExp', 'growCid', 'growOwner', 'pageOwned', 'ledgerKey', 'rcptKeep', 'ledgerDue', 'ledgerRead', 'ledgerWrite', 'ledgerPrep', 'ledgerConfirm', 'ledgerDrop', 'ledgerFix', 'growPaid', 'growExpOnce']
const CODE = NAMES.map(extract).join('\n')

const CID = 't',
  INV = 'rc_inv_' + CID,
  BTY = 'rc_bounty_' + CID,
  LEDGER = 'rc_ledger_' + CID

// 共用的 localStorage：可以讓某個鍵寫入失敗（fail[k] = n 次／Infinity）
function disk() {
  const m = new Map([['rc_cid', CID]])
  const fail = {}
  const after = {}
  return {
    m,
    fail,
    after,
    getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem(k, v) {
      if (fail[k] > 0) {
        fail[k]--
        throw Error('QuotaExceededError')
      }
      m.set(k, String(v))
      if (after[k]) {
        const f = after[k]
        after[k] = null
        f()
      }
    },
  }
}

// 戰鬥區塊的成長系統（真正的 combat.js 函式＋假的畫面函式）。fx 記下每個效果，以及效果發生當下 rc_grow 是否已經存好這張收據
function combat(store, { writable = () => true, lv = 1, exp = 0 } = {}) {
  const fx = []
  const saved = JSON.parse(store.getItem('rc_grow') || 'null')
  const GROW = { core: { LV_CAP: 30 }, lv: saved?.lv ?? lv, exp: saved?.exp ?? exp, pts: saved?.pts ?? 0, orb: saved?.orb ?? 1, st: { str: 5 }, kc: {}, sk: [], rcpt: saved?.rcpt ?? [] }
  const CB = { hp: 10, st: 10, mp: 10, skPage: 0 }
  const D = { maxHp: 100, maxSt: 100, maxMp: 50 }
  let cur = null
  const inGrow = (rc) => (JSON.parse(store.getItem('rc_grow') || 'null')?.rcpt || []).includes(rc)
  const note = (k) => fx.push([k, cur ? inGrow(cur) : null])
  const win = {
    RCMP: {
      get writable() {
        return writable()
      },
    },
    dispatchEvent: (e) => note(e.type + ':' + (e.detail?.why ?? e.detail?.lv)),
  }
  class CustomEvent {
    constructor(type, o) {
      this.type = type
      this.detail = o?.detail
    }
  }
  const stubs = {
    GROW, CB, D, window: win, CustomEvent, localStorage: store,
    needOf: (n) => 100 * n,
    growApply: () => note('apply'),
    rca: () => (note('sound'), true),
    sfx: () => note('sfx'),
    toast: (t) => note('toast:' + t.slice(0, 3)),
    gameInput: { label: () => 'Alt+S' },
    orbToast: (n) => note('orb:' + n),
    skPageSet: () => note('skpage'),
    dmgNum: (_, t) => note('num:' + t),
    headPos: () => 0,
    growHud: () => note('hud'),
  }
  const f = new Function(...Object.keys(stubs), CODE + '\nreturn {' + NAMES.join(',') + '}')(...Object.values(stubs))
  return {
    ...f, GROW, CB, fx,
    once(n, rc) {
      cur = rc
      try {
        return f.growExpOnce(n, 'quest', rc)
      } finally {
        cur = null
      }
    },
  }
}
const growOf = (store) => JSON.parse(store.getItem('rc_grow') || 'null')
// 正式站 v0.14 舊版存檔：舊版的背包、成長存檔格式沒有收據欄，存一次就把收據洗掉；舊版不認識 rc_ledger_
function oldVersionSaves(store) {
  for (const k of [INV, 'rc_grow']) {
    const j = JSON.parse(store.getItem(k) || 'null')
    if (!j) continue
    delete j.rcpt
    store.setItem(k, JSON.stringify(j))
  }
}

test('P1 一：升級時 rc_grow 存檔失敗 → 等級、經驗、天賦球、收據原封不動，而且沒有任何升級效果（提示、音效、得球、回滿、rc:level、雲端上傳）', () => {
  const store = disk()
  const g = combat(store, { exp: 50 })
  store.fail.rc_grow = 1
  assert.deepEqual(g.once(80, 'bounty:x1'), { ok: false })
  assert.deepEqual([g.GROW.lv, g.GROW.exp, g.GROW.pts, g.GROW.orb, g.GROW.rcpt], [1, 50, 0, 1, []])
  assert.deepEqual(g.fx, [])
  assert.equal(g.CB.hp, 10) // 沒有回滿
  assert.equal(readLedger(store, LEDGER).xp.includes('bounty:x1'), false) // 帳本那張也拿掉了
  // 修好後重試：升級，所有效果都在 rc_grow 存好之後才發生
  assert.deepEqual(g.once(80, 'bounty:x1'), { ok: true })
  assert.deepEqual([g.GROW.lv, g.GROW.exp, g.GROW.pts, g.GROW.orb], [2, 30, 10, 2])
  assert.deepEqual(
    g.fx.map(([k]) => k),
    ['apply', 'sound', 'toast:升級！', 'rc:level:2', 'orb:1', 'skpage', 'num:+80 經驗', 'hud', 'rc:grow:level'],
  )
  assert.ok(g.fx.every(([, ok]) => ok === true), '每個效果發生時 rc_grow 都已經存好收據')
  assert.equal(g.CB.hp, 100)
  assert.deepEqual([growOf(store).lv, growOf(store).orb, growOf(store).rcpt], [2, 2, ['bounty:x1']])
  // 同一張收據再叫：已入帳，什麼都不做
  g.fx.length = 0
  assert.deepEqual(g.once(80, 'bounty:x1'), { ok: true, already: true })
  assert.deepEqual(g.fx, [])
  assert.equal(g.GROW.exp, 30)
})

test('P1 一：帳本寫不進去 → 整筆不做（rc_grow 沒動、沒有效果）；唯讀分頁也一樣', () => {
  const store = disk()
  const g = combat(store)
  store.fail[LEDGER] = 1
  assert.deepEqual(g.once(150, 'side:s01'), { ok: false })
  assert.equal(store.getItem('rc_grow'), null)
  assert.deepEqual([g.GROW.lv, g.GROW.exp, g.fx.length], [1, 0, 0])
  let w = false
  const r = combat(store, { writable: () => w })
  assert.deepEqual(r.once(150, 'side:s01'), { ok: false })
  assert.deepEqual([store.getItem('rc_grow'), store.getItem(LEDGER), r.fx.length], [null, null, 0])
  w = true
  assert.deepEqual(r.once(150, 'side:s01'), { ok: true })
  assert.equal(growOf(store).lv, 2)
})

test('P1 一：一般經驗來源（打怪 growExp）行為不變：算→改→效果→存→更新經驗條', () => {
  const store = disk()
  const g = combat(store)
  g.growExp(150, 'kill')
  assert.deepEqual([g.GROW.lv, g.GROW.exp, g.GROW.pts, g.GROW.orb], [2, 50, 10, 2])
  assert.deepEqual(
    g.fx.map(([k]) => k),
    ['apply', 'sound', 'toast:升級！', 'rc:level:2', 'orb:1', 'skpage', 'num:+150 經驗', 'rc:grow:level', 'hud'],
  )
  g.fx.length = 0
  g.growExp(10, 'share')
  assert.deepEqual(g.fx.map(([k]) => k), ['num:隊友擊倒　+10 經驗', 'rc:grow:exp', 'hud'])
  assert.equal(growOf(store).exp, 60)
  assert.equal(growOf(store).rcpt, undefined) // 一般經驗不寫收據
})

test('P1 二：戰鬥區塊內嵌的帳本與 dev/game/ledger.mjs 同一個格式（準備中／已確認），背包收據與經驗收據寫在同一個鍵互不覆蓋', () => {
  const store = disk()
  const g = combat(store)
  assert.ok(g.ledgerPrep('xp', 'bounty:a'))
  assert.ok(ledgerPrep(store, LEDGER, 'inv', 'bounty:a'))
  assert.ok(g.ledgerPrep('xp', 'side:b'))
  assert.deepEqual(readLedger(store, LEDGER), { inv: [], xp: [], prep: { inv: ['bounty:a'], xp: ['bounty:a', 'side:b'] } })
  assert.equal(ledgerHas(store, LEDGER, 'xp', 'bounty:a'), false) // 準備中不算發過
  assert.ok(g.ledgerConfirm('xp', 'bounty:a'))
  assert.ok(ledgerConfirm(store, LEDGER, 'inv', 'bounty:a'))
  assert.deepEqual(readLedger(store, LEDGER), { inv: ['bounty:a'], xp: ['bounty:a'], prep: { inv: [], xp: ['side:b'] } })
  assert.deepEqual(g.ledgerRead(), readLedger(store, LEDGER))
  assert.equal(g.ledgerKey(), LEDGER)
  // 讀檔修補：準備中、但 rc_grow 已有收據 → 已確認
  assert.equal(g.ledgerFix('xp', ['side:b']), 1)
  assert.deepEqual(readLedger(store, LEDGER).xp, ['bounty:a', 'side:b'])
  // 舊格式（第三輪只有陣列）當作已確認
  store.setItem(LEDGER, JSON.stringify({ inv: ['old:1'], xp: ['old:2'] }))
  assert.deepEqual(g.ledgerRead(), { inv: ['old:1'], xp: ['old:2'], prep: { inv: [], xp: [] } })
  // 帳本壞掉（不是 JSON）：當作空的，不會丟錯
  store.setItem(LEDGER, '{oops')
  assert.deepEqual(g.ledgerRead(), { inv: [], xp: [], prep: { inv: [], xp: [] } })
})

// —— 整合：真的背包（帶帳本）＋真的 combat.js 經驗入帳＋委託板 ——
const data = JSON.parse(readFileSync(new URL('./bounty_board.json', import.meta.url)))
function session(store) {
  const inv = createInventory({ store, key: INV, ledger: LEDGER, rand: () => 0.5 })
  const g = combat(store)
  const board = createBountyBoard(data, {
    key: BTY,
    storage: store,
    seed: 7,
    level: () => 1,
    mainDone: () => true,
    count: (id) => inv.count(id),
    room: (id) => inv.room(id),
    pay: (p) => inv.trade({ remove: p.remove, gold: p.gold, items: p.items, receipt: p.id }),
    payXp: (p) => g.once(p.xp, p.id),
    writable: () => true,
    onEvent: () => {},
  })
  return { inv, g, board }
}
// 背包 3 塊獸肉、委託板放上「廚房缺獸肉」（金幣 20、經驗 45）並接下
function prepare() {
  const store = disk()
  const a = session(store)
  a.inv.gain(0, [['meat', 3]])
  const d = JSON.parse(store.getItem(BTY))
  d.board = ['b11', 'b01', 'b07', 'b08', 'b12']
  store.setItem(BTY, JSON.stringify(d))
  const b = session(store)
  assert.ok(b.board.accept('b11'))
  assert.equal(b.board.card('b11').state, 'ready')
  return { store, ...b }
}
const invOf = (store) => JSON.parse(store.getItem(INV))

test('P1 二（新版發一半→舊版存檔→回新版補領）：背包、經驗都入帳了、委託還沒清就中斷；舊版存檔洗掉收據；回新版補領不重發金幣也不重發經驗', () => {
  const { store, board } = prepare()
  store.after[INV] = () => (store.fail[BTY] = Infinity) // 背包寫好的下一刻，委託存檔開始失敗
  assert.ok(board.claim('b11'))
  assert.deepEqual([invOf(store).gold, growOf(store).exp], [20, 45])
  store.fail[BTY] = 0
  // 玩家改開正式站舊版：舊版存檔把 rc_inv_、rc_grow 裡的收據洗掉，rc_ledger_ 不碰
  oldVersionSaves(store)
  assert.equal(invOf(store).rcpt, undefined)
  assert.equal(growOf(store).rcpt, undefined)
  assert.equal(readLedger(store, LEDGER).inv.length, 1)
  // 回新版：還有一筆待入帳，補領時看帳本 → 背包、經驗都判定已入帳
  const r = session(store)
  assert.ok(r.board.pendingPayout())
  assert.ok(r.board.resume())
  assert.equal(r.board.pendingPayout(), null)
  assert.equal(r.inv.P.gold, 20)
  assert.equal(r.inv.count('meat'), 0)
  assert.equal(growOf(store).exp, 45)
  assert.deepEqual(r.g.fx, []) // 沒有再跳一次經驗或升級
})

test('P1 二（新版發一半→舊版存檔→回新版補領）：背包已入帳、經驗還沒存進去就中斷；舊版存檔洗掉背包收據；回新版補發經驗一次、金幣不重發', () => {
  const { store, board } = prepare()
  store.fail.rc_grow = Infinity // 經驗存不進去（中斷）
  board.claim('b11')
  assert.equal(invOf(store).gold, 20)
  assert.equal(growOf(store), null)
  assert.ok(ledgerHas(store, LEDGER, 'inv', board.pendingPayout().id))
  assert.equal(readLedger(store, LEDGER).xp.length, 0) // 經驗沒存成，帳本那張經驗收據也拿掉了
  store.fail.rc_grow = 0
  oldVersionSaves(store)
  const r = session(store)
  assert.ok(r.board.resume())
  assert.equal(r.inv.P.gold, 20)
  assert.equal(growOf(store).exp, 45)
  assert.equal(r.board.pendingPayout(), null)
  // 再開一次也不會再發
  oldVersionSaves(store)
  const again = session(store)
  assert.equal(again.board.pendingPayout(), null)
  assert.equal(again.inv.P.gold, 20)
  assert.equal(growOf(store).exp, 45)
})

test('P1 二：背包存檔失敗時帳本那張背包收據會拿掉（之後重試照常入帳一次）', () => {
  const { store, board, inv } = prepare()
  store.fail[INV] = 1
  assert.equal(board.claim('b11'), false)
  assert.deepEqual(readLedger(store, LEDGER), { inv: [], xp: [], prep: { inv: [], xp: [] } })
  assert.deepEqual([inv.P.gold, inv.count('meat')], [0, 3])
  assert.ok(board.claim('b11'))
  assert.deepEqual([invOf(store).gold, growOf(store).exp, readLedger(store, LEDGER).inv.length, readLedger(store, LEDGER).xp.length], [20, 45, 1, 1])
})

// —— 第四輪（Astra 逐筆中斷）：每一次寫入之後都可能中斷，重開後要剛好發一次 ——
// crash(store, k)：第 k 次寫入成功之後，這個分頁「當掉」——之後所有寫入都不會留下來（程式繼續跑也寫不進去）
function crashAfter(store, k) {
  const set = store.setItem
  let n = 0
  store.setItem = (key, v) => {
    if (n >= k) throw Error('分頁已中斷')
    set.call(store, key, v)
    n++
  }
  return () => {
    store.setItem = set
    return n
  }
}
// 數一次完整交件會寫幾次
function countWrites(run) {
  const store = run.prepare()
  const set = store.setItem
  let n = 0
  store.setItem = (k, v) => (n++, set.call(store, k, v))
  run.claim(store)
  store.setItem = set
  return n
}
// 中斷 → （可選）舊版存檔洗收據 → 回新版重開、補領；還沒交件的就再交一次 → 再重開一次 → 檢查剛好發一次
function cutAndCheck(run, k, old) {
  const store = run.prepare()
  const restore = crashAfter(store, k)
  try {
    run.claim(store)
  } catch (e) {}
  restore()
  if (old) oldVersionSaves(store)
  const a = run.open(store)
  if (a.pending()) a.resume()
  if (!a.claimed()) {
    assert.equal(a.gold(), 0, '還沒交件就不該有獎勵')
    run.claim(store, a)
  }
  const b = run.open(store)
  assert.equal(b.pending(), null, '待入帳清掉了')
  assert.ok(b.claimed(), '已交件')
  run.check(store, b)
}
const BOUNTY = {
  prepare: () => prepare().store,
  open(store) {
    const s = session(store)
    return { ...s, pending: () => s.board.pendingPayout(), resume: () => s.board.resume(), claimed: () => s.board.view().total === 1, gold: () => s.inv.P.gold }
  },
  claim(store, s = session(store)) {
    s.board.claim('b11')
  },
  check(store, s) {
    assert.deepEqual([s.inv.P.gold, s.inv.count('meat'), growOf(store)?.exp ?? 0, s.board.view().total], [20, 0, 45, 1])
  },
}
const sideData = JSON.parse(readFileSync(new URL('./side_quests.json', import.meta.url)))
const SIDE = 'rc_side_' + CID
function sideSession(store) {
  const inv = createInventory({ store, key: INV, ledger: LEDGER, rand: () => 0.5 })
  const g = combat(store)
  const q = createSideQuests(sideData, {
    key: SIDE,
    storage: store,
    level: () => 5,
    mainDone: () => true,
    room: (id) => inv.room(id),
    pay: (p) => inv.trade({ gold: p.gold, items: p.items, receipt: p.id }),
    payXp: (p) => g.once(p.xp, p.id),
    writable: () => true,
    onEvent: () => {},
  })
  return { inv, g, q }
}
const at = (id) => sideData.targets[id]
// 累計經驗（升級會把經驗扣掉：Lv.n 升級要 100×n）
const xpTotal = (store) => {
  const g = growOf(store)
  if (!g) return 0
  let t = g.exp
  for (let l = 1; l < g.lv; l++) t += 100 * l
  return t
}
const confirmAll = (q) => (q.view().dialog?.choices?.length ? q.confirm(0) : q.confirm())
const SIDEQ = {
  prepare() {
    const store = disk()
    const { q } = sideSession(store)
    q.talk('mira'), confirmAll(q)
    q.interact('s01_field'), confirmAll(q)
    q.enter(at('s01_ditch').x, at('s01_ditch').y)
    q.interact('s01_spring'), confirmAll(q)
    q.confirm(0)
    return store
  },
  open(store) {
    const s = sideSession(store)
    return { ...s, pending: () => s.q.pendingPayout(), resume: () => s.q.resume(), claimed: () => s.q.status('s01') === 'done', gold: () => s.inv.P.gold }
  },
  claim(store, s = sideSession(store)) {
    assert.ok(s.q.talk('mira'))
    confirmAll(s.q)
  },
  check(store, s) {
    assert.deepEqual([s.inv.P.gold, s.inv.count('qpot'), xpTotal(store)], [60, 1, 400])
  },
}

for (const [name, run] of [['委託', BOUNTY], ['支線', SIDEQ]]) {
  test(`第四輪 P1（${name}）：交件過程每一次寫入之後中斷再重開，金幣、道具、經驗都剛好發一次`, () => {
    const total = countWrites(run)
    assert.ok(total >= 8, '一次交件的寫入次數：' + total)
    for (let k = 0; k <= total; k++) cutAndCheck(run, k, false)
  })
  test(`第四輪 P1（${name}）：中斷後先開正式站舊版存檔（洗掉背包、成長存檔的收據）再回新版，也剛好發一次（帳本已確認的擋住重複發）`, () => {
    const total = countWrites(run)
    // 唯一例外：中斷恰好落在「主檔寫入」與「帳本改已確認」這兩個同步寫入之間，接著又先開舊版洗掉收據——
    // 這時帳本只有準備中、主檔收據又被洗掉，無法分辨有沒有發過，會再發一次（見 ledger.mjs 說明；要分頁在兩行同步程式之間被強制結束才會發生）
    const between = new Set()
    {
      const store = run.prepare()
      const set = store.setItem
      let n = 0
      store.setItem = (k, v) => {
        set.call(store, k, v)
        n++
        if (k === INV || k === 'rc_grow') between.add(n)
      }
      run.claim(store)
      store.setItem = set
    }
    for (let k = 0; k <= total; k++) if (!between.has(k)) cutAndCheck(run, k, true)
    assert.equal(between.size, 2, '主檔寫入點：背包、成長各一個')
  })
}

test('第四輪 P1：帳本只有準備中、主檔沒有收據＝沒發過，補發一次（Astra 重現的少發金幣、少發經驗）', () => {
  const store = prepare().store
  // 第 1 次寫入是委託存檔（交件＋待入帳）、第 2 次是帳本記準備中；在這之後中斷
  const restore = crashAfter(store, 2)
  try {
    BOUNTY.claim(store)
  } catch (e) {}
  restore()
  const L = readLedger(store, LEDGER)
  assert.equal(L.prep.inv.length, 1)
  assert.equal(L.inv.length, 0)
  const a = BOUNTY.open(store)
  assert.ok(a.pending())
  assert.ok(a.resume())
  BOUNTY.check(store, BOUNTY.open(store))
})

test('第四輪 P1：帳本改已確認寫不進去 → 背包存檔還原成發獎前、拿掉準備中，之後重試只發一次', () => {
  const store = prepare().store
  let n = 0
  const set = store.setItem
  // 帳本第二次寫入（改已確認）失敗一次
  store.setItem = (k, v) => {
    if (k === LEDGER && ++n === 2) throw Error('QuotaExceededError')
    return set.call(store, k, v)
  }
  const s = session(store)
  assert.equal(s.board.claim('b11'), false)
  store.setItem = set
  assert.deepEqual([invOf(store).gold, invOf(store).inv.meat, readLedger(store, LEDGER).prep.inv.length, readLedger(store, LEDGER).inv.length], [0, 3, 0, 0])
  const r = session(store)
  assert.ok(r.board.claim('b11'))
  BOUNTY.check(store, session(store))
})

// —— 第四輪 P1（Astra）：支線的待入帳只有一格，第二條交件不能蓋掉第一條還沒補完的經驗 ——
function bothReady() {
  const store = SIDEQ.prepare() // 支線 01 停在交件前
  const s = sideSession(store)
  const { q } = s
  q.talk('gavin'), confirmAll(q)
  q.interact('s02_flag'), confirmAll(q)
  q.interact('s02_hoof'), confirmAll(q)
  const L = at('s02_lookout')
  q.enter(L.x, L.y), confirmAll(q)
  assert.ok(q.confirm(1))
  assert.equal(q.quest('s02').step, 5) // 支線 02 也停在交件前
  return { store, ...s }
}

test('第四輪 P1（支線連續交件）：經驗一直存不進去 → 交 01（金幣藥水入帳、經驗待補）→ 自動補發失敗五次 → 02 不能交件、對話留著；恢復後重載補發，兩條經驗都在（1,000）', () => {
  const { store, q, inv } = bothReady()
  store.fail.rc_grow = Infinity
  assert.ok(q.talk('mira'))
  confirmAll(q)
  assert.equal(q.status('s01'), 'done')
  assert.equal(q.pendingPayout().quest, 's01')
  assert.deepEqual([inv.P.gold, inv.count('qpot'), xpTotal(store)], [60, 1, 0])
  for (let k = 0; k < 5; k++) assert.equal(q.resume(), false)
  // 交 02：01 的經驗補不了 → 不交件、不動狀態，交件對話還在
  assert.ok(q.talk('gavin'))
  assert.equal(q.confirm(), false)
  assert.equal(q.status('s02'), 'active')
  assert.ok(q.view().dialog, '交件對話留著')
  assert.equal(q.pendingPayout().quest, 's01', '01 的待入帳沒被蓋掉')
  assert.equal(inv.P.gold, 60)
  // 恢復寫入、重載：先補 01，再交 02
  store.fail.rc_grow = 0
  const b = sideSession(store)
  assert.equal(b.q.pendingPayout().quest, 's01')
  assert.ok(b.q.resume())
  assert.equal(xpTotal(store), 400)
  assert.ok(b.q.talk('gavin'))
  assert.ok(b.q.confirm())
  assert.equal(b.q.status('s02'), 'done')
  assert.equal(b.q.pendingPayout(), null)
  assert.deepEqual([b.inv.P.gold, b.inv.count('qpot'), xpTotal(store)], [150, 1, 1000])
})

test('第四輪 P1（支線連續交件）：01 經驗待補時存檔恢復了，直接交 02 會先補 01 再交 02，兩條都剛好發一次', () => {
  const { store, q, inv } = bothReady()
  store.fail.rc_grow = 1
  assert.ok(q.talk('mira'))
  confirmAll(q)
  assert.equal(q.pendingPayout().quest, 's01')
  assert.ok(q.talk('gavin'))
  assert.ok(q.confirm())
  assert.equal(q.status('s02'), 'done')
  assert.equal(q.pendingPayout(), null)
  assert.deepEqual([inv.P.gold, inv.count('qpot'), xpTotal(store)], [150, 1, 1000])
  const r = sideSession(store)
  assert.equal(r.q.pendingPayout(), null)
  assert.deepEqual([r.inv.P.gold, xpTotal(store)], [150, 1000])
})

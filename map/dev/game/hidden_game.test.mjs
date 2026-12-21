// 12-21 Astra 掃描 d71c073 的缺口（正式開放限量獎勵前必做）：用假的 DOM／ctx 在 node 裡掛上真正的 hidden_game.mjs，
// 驗證「實例失效（換角、rc_cid 遺失、分頁被接管、已銷毀）」時互動入口、對話回呼、延遲回呼、步驟重送、等 Supabase client、
// 校時定時器、示範工具都不再動作。定時器用 node:test 的 mock.timers 控制。
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createBountyBoard } from './bounty_board.mjs'

const data = JSON.parse(readFileSync(new URL('./hidden_quests.json', import.meta.url)))
const bdata = JSON.parse(readFileSync(new URL('./bounty_board.json', import.meta.url)))
const act2 = JSON.parse(readFileSync(new URL('./bounty_act2.json', import.meta.url)))

// ---------- 假的瀏覽器環境 ----------
const et = new EventTarget()
globalThis.addEventListener = et.addEventListener.bind(et)
globalThis.removeEventListener = et.removeEventListener.bind(et)
globalThis.dispatchEvent = et.dispatchEvent.bind(et)
const byId = new Map()
function el(tag) {
  const cls = new Set()
  const e = {
    tag,
    id: '',
    style: { setProperty() {} },
    textContent: '',
    innerHTML: '',
    className: '',
    classList: {
      add: (...c) => c.forEach((x) => cls.add(x)),
      remove: (...c) => c.forEach((x) => cls.delete(x)),
      toggle: (c, on) => (on ? cls.add(c) : cls.delete(c)),
      contains: (c) => cls.has(c),
    },
    append(...k) {
      for (const x of k) if (x?.id) byId.set(x.id, x)
    },
    remove() {},
    setAttribute() {},
  }
  return e
}
globalThis.document = { hidden: false, head: el('head'), body: el('body'), createElement: el, createTextNode: (t) => ({ t }), getElementById: (id) => byId.get(id) ?? null }
globalThis.requestAnimationFrame = () => 1
globalThis.cancelAnimationFrame = () => {}
function mem() {
  const m = new Map()
  return { m, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }
}
const THREE = new Proxy(
  {},
  {
    get: () =>
      class {
        constructor() {
          this.position = { set() {}, copy() {} }
          this.rotation = {}
          this.visible = true
        }
        add() {}
      },
  },
)

const { mountHidden } = await import('./hidden_game.mjs')
const flush = async (n = 6) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r))
}

// 掛一個實例：rpc 呼叫都記在 calls；client() 可以延遲（gate）；回傳值由 reply 決定
function setup({ demo = false, cid = 'A' } = {}) {
  globalThis.location = demo ? { hostname: 'localhost', search: '?hiddendemo' } : { hostname: 'realmclimb.pages.dev', search: '' }
  const ls = mem()
  globalThis.localStorage = ls
  ls.setItem('rc_cid', cid)
  globalThis.RCMP = { writable: true }
  const calls = []
  const replies = { hidden_status: () => ({ result: 'ok', slots: [], rewards: [] }), hidden_clock: () => ({ now: Date.now() }) }
  let gate = null
  const client = { rpc: async (fn, args) => (calls.push([fn, args]), { data: (replies[fn] || (() => ({ result: 'ok' })))(args), error: null }) }
  const chats = [],
    notes = [],
    trades = [],
    buys = [],
    tides = []
  const items = { meat: 5, blank_letter: 0 }
  const inv = {
    count: (id) => items[id] || 0,
    trade: (t) => (trades.push(t), { ok: true }),
    buy: (id) => (buys.push(id), true),
    gain: () => [],
  }
  const board = createBountyBoard({ ...bdata, cards: { ...bdata.cards, ...act2.cards } }, { key: 'rc_bounty_' + cid, storage: ls, seed: 3, level: () => 7, mainDone: () => true, pay: () => ({ ok: true }), payXp: () => ({ ok: true }) })
  const qui = { chat: (speaker, lines, opts = {}) => (chats.push({ speaker, lines, opts }), true), notify: (t) => notes.push(t) }
  const ctx = {
    THREE,
    scene: { add() {}, remove() {} },
    E: (x, y, z) => ({ x, y, z }),
    ground: () => 0,
    qui,
    store: ls,
    tide: () => 'mid',
    setTide: (t) => tides.push(t),
    teleport() {},
    flash() {},
    beam() {},
    cine() {},
    npcModel: async () => ({ g: new THREE.Group(), mx: null }),
    sbClient: () => (gate ? gate.then(() => client) : Promise.resolve(client)),
    charName: () => '甲',
    cid,
    inv: () => inv,
    toast() {},
    audio() {},
    quest: null,
    where: () => [0, 0],
    addInteract() {},
    removeInteract() {},
    addLabel() {},
    removeLabel() {},
  }
  return {
    ls,
    calls,
    replies,
    chats,
    notes,
    trades,
    buys,
    tides,
    items,
    board,
    ctx,
    hold() {
      let open
      gate = new Promise((r) => (open = r))
      return () => ((gate = null), open())
    },
    async mount() {
      const m = await mountHidden(ctx, { board, data, mainDone: () => true })
      await flush()
      return m
    },
  }
}
const act = (t) => dispatchEvent(new CustomEvent('rc:interact', { detail: { id: 'hid:' + t } }))
const count = (calls, fn) => calls.filter(([f]) => f === fn).length

test('P2-3／P2-4：換角（rc_cid 變成 B）或 rc_cid 被移除後，舊實例的魚簍投餵與 b16 交件都不動作', async () => {
  mock.timers.enable({ apis: ['setInterval'] })
  try {
    const E = setup()
    const m = await E.mount()
    assert.ok(E.board.accept('b16'))
    // 有效時：魚簍會收 b16 的乾餅（委託進度 +1）
    E.ls.setItem('rc_cid', 'B')
    act('ferry_basket')
    assert.equal(E.board.card('b16').n, 0, '換角後 b16 不交')
    E.ls.removeItem('rc_cid')
    act('ferry_basket')
    assert.equal(E.board.card('b16').n, 0, 'rc_cid 遺失也不交')
    assert.deepEqual(E.trades, [], '不扣獸肉')
    E.ls.setItem('rc_cid', 'A')
    act('ferry_basket')
    assert.equal(E.board.card('b16').n, 1, '對照：角色正確時照常交')
    m.destroy()
  } finally {
    mock.timers.reset()
  }
})

test('P2-3：對話開著時換角／分頁被接管 → 對話按鈕回呼不准確認任務、不准買信紙；銷毀後任務不會從第 1 步寫到第 2 步', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    const E = setup()
    const m = await E.mount()
    const H = m.H
    // 伊蓮賣信紙：對話開著時換角，按「買」不買
    assert.ok(m.talk('elaine'))
    const elaine = E.chats.at(-1)
    E.ls.setItem('rc_cid', 'B')
    elaine.opts.done(0)
    assert.deepEqual(E.buys, [])
    E.ls.setItem('rc_cid', 'A')
    // 任務對話：郵筒任務在第 1 步，打開對話後分頁被接管，按「繼續」不推進
    assert.ok(H.resumeHeld('letter', 1, true))
    act('crane1')
    mock.timers.tick(1)
    const dlg = E.chats.at(-1)
    assert.ok(dlg.opts.done, '任務對話開了')
    globalThis.RCMP.writable = false
    dlg.opts.done()
    assert.equal(H.step('letter'), 1)
    globalThis.RCMP.writable = true
    // 銷毀後：保留的對話回呼、直接呼叫引擎都不能寫
    act('crane1')
    mock.timers.tick(1)
    const dlg2 = E.chats.at(-1)
    m.destroy()
    dlg2.opts.done()
    assert.equal(H.step('letter'), 1)
    assert.equal(H.confirm(), false)
    assert.equal(JSON.parse(E.ls.getItem('rc_hidden_A')).active.letter, 1, '存檔也沒變')
  } finally {
    mock.timers.reset()
  }
})

test('P2-2：等 Supabase client 回來的途中換角 → 舊實例的請求（校時、投信等共用 rpc）不送出', async () => {
  mock.timers.enable({ apis: ['setInterval'] })
  try {
    const E = setup()
    const open = E.hold() // client 先不回來
    const pending = E.mount()
    await flush()
    E.ls.setItem('rc_cid', 'B') // 換角
    open()
    const m = await pending
    await flush()
    assert.equal(count(E.calls, 'hidden_clock'), 0)
    assert.equal(count(E.calls, 'hidden_status'), 0)
    m.destroy()
  } finally {
    mock.timers.reset()
  }
})

test('P2-1：hidden_progress 第一次失敗、等 1.5 秒重送的期間實例被銷毀 → 不送第二次', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    const E = setup()
    E.replies.hidden_progress = () => ({ result: 'error' })
    const m = await E.mount()
    assert.ok(m.H.setRes('ferry', 'r1'))
    assert.ok(m.H.resumeHeld('ferry', 1, true)) // 觸發 change → 送進度
    await flush()
    assert.equal(count(E.calls, 'hidden_progress'), 1)
    m.destroy()
    mock.timers.tick(1500)
    await flush()
    mock.timers.tick(3000)
    await flush()
    assert.equal(count(E.calls, 'hidden_progress'), 1, '銷毀後不重送')
  } finally {
    mock.timers.reset()
  }
})

test('P3-1：分頁被接管（沒銷毀）→ 每 10 分鐘的校時不再送 hidden_clock', async () => {
  mock.timers.enable({ apis: ['setInterval'] })
  try {
    const E = setup()
    const m = await E.mount()
    const before = count(E.calls, 'hidden_clock')
    assert.equal(before, 1, '掛上時校一次')
    globalThis.RCMP.writable = false
    mock.timers.tick(600000)
    await flush()
    mock.timers.tick(600000)
    await flush()
    assert.equal(count(E.calls, 'hidden_clock'), before)
    globalThis.RCMP.writable = true
    mock.timers.tick(600000)
    await flush()
    assert.equal(count(E.calls, 'hidden_clock'), before + 1, '對照：可寫入時照常校時')
    m.destroy()
  } finally {
    mock.timers.reset()
  }
})

test('P3-2：保留舊的示範工具引用 → 實例失效後 trace 不寫舊示範存檔、grantCosmetic 不呼叫目前全域的發放介面、tide 不改潮汐', async () => {
  mock.timers.enable({ apis: ['setInterval'] })
  const granted = []
  globalThis.__cosmetics = { grant: (id) => (granted.push(id), true) }
  try {
    const E = setup({ demo: true })
    const m = await E.mount()
    const tools = m.tools
    assert.equal(tools.demo, true)
    m.destroy()
    const key = 'rcdemo_hidden_A'
    const saved = E.ls.getItem(key)
    assert.equal(await tools.trace('ferry'), false)
    assert.equal(E.ls.getItem(key), saved, '示範存檔沒變')
    assert.equal(tools.grantCosmetic('ferry_hat'), false)
    assert.deepEqual(granted, [])
    assert.equal(tools.tide('low'), false)
    assert.deepEqual(E.tides, [])
  } finally {
    delete globalThis.__cosmetics
    mock.timers.reset()
  }
})

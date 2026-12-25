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

const { mountHidden, HIDDEN_LIVE, CRANES_DESC } = await import('./hidden_game.mjs')
const { ITEMS } = await import('../../../js/core.js')
const { createHidden } = await import('./hidden_quests.mjs')
const flush = async (n = 6) => {
  for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r))
}

// 掛一個實例：rpc 呼叫都記在 calls；client() 可以延遲（gate）；回傳值由 reply 決定
function setup({ demo = false, cid = 'A', live = true, host, search } = {}) {
  globalThis.location = demo ? { hostname: host ?? 'localhost', search: search ?? '?hiddendemo' } : { hostname: host ?? 'realmclimb.pages.dev', search: search ?? '' }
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
  const inters = new Set(),
    labels = []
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
    addInteract: (id) => inters.add(id),
    removeInteract: (id) => inters.delete(id),
    addLabel: (o) => labels.push(o),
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
    inters,
    labels,
    // live：總開關（'file'＝不傳，用檔案裡的 HIDDEN_LIVE；其他值用測試專用的 __testLive 覆寫）
    async mount(extra = {}) {
      const m = await mountHidden(ctx, live === 'file' ? { board, data, mainDone: () => true, ...extra } : { board, data, mainDone: () => true, __testLive: live, ...extra })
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
    assert.equal(tools.grantCosmetic, undefined, '示範工具不放外觀發放（複驗 e74784f P1-2）')
    assert.deepEqual(granted, [])
    assert.equal(tools.tide('low'), false)
    assert.deepEqual(E.tides, [])
  } finally {
    delete globalThis.__cosmetics
    mock.timers.reset()
  }
})

// ========== 總開關 HIDDEN_LIVE ==========
test('總開關：檔案裡的 HIDDEN_LIVE 是 false（0.16 正式站先不開放限量名額）', () => {
  assert.equal(HIDDEN_LIVE, false)
})

test('總開關關閉（正式模式、用檔案裡的預設）：rpc 0 次、隱藏任務互動點 0 個、不顯示老船工、伊蓮不賣信紙、博特不給線索、魚簍不扣獸肉；b16 照常可交', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    const E = setup({ live: 'file' })
    const m = await E.mount()
    for (let i = 0; i < 4; i++) {
      mock.timers.tick(600000) // 校時、輪詢、發獎定時器都跑過
      await flush()
    }
    assert.deepEqual(E.calls.map((c) => c[0]), [], '完全不查伺服器')
    assert.equal([...E.inters].filter((id) => id.startsWith('hid:')).length, 0, '沒有隱藏任務互動點')
    assert.ok(!E.labels.some((o) => o.d.textContent === '老船工'))
    assert.equal(m.talk('elaine'), false)
    assert.equal(m.talk('bort'), false)
    act('ferry_basket')
    act('eighth_lamp')
    act('ferry_old')
    assert.deepEqual([E.trades, E.chats.length], [[], 0], '不扣獸肉、不說話')
    // 委託板照常：接 b16 → 魚簍交件點出現 → 交得掉
    assert.ok(E.board.accept('b16'))
    assert.deepEqual([...E.inters], ['hid:ferry_basket'])
    act('ferry_basket')
    assert.equal(E.board.card('b16').state, 'ready')
    assert.ok(E.board.claim('b16'))
    assert.equal(E.calls.length, 0)
    m.destroy()
  } finally {
    mock.timers.reset()
  }
})

test('總開關打開：行為跟現在一樣（查伺服器、登記互動點、伊蓮賣信紙）', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    const E = setup({ live: true })
    const m = await E.mount()
    assert.ok(count(E.calls, 'hidden_status') >= 1)
    assert.ok(count(E.calls, 'hidden_clock') >= 1)
    assert.ok([...E.inters].filter((id) => id.startsWith('hid:')).length >= 3)
    assert.ok(m.talk('elaine'))
    m.destroy()
  } finally {
    mock.timers.reset()
  }
})

test('總開關關閉時示範模式照常可用（?hiddendemo，只在預覽站、本機）', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    const E = setup({ demo: true, live: 'file' })
    const m = await E.mount()
    assert.equal(m.tools.demo, true)
    assert.ok([...E.inters].filter((id) => id.startsWith('hid:')).length >= 3)
    assert.equal(E.calls.length, 0, '示範模式本來就不連伺服器')
    m.destroy()
  } finally {
    mock.timers.reset()
  }
})

// ---------- 12-21 Astra 複驗 e74784f：總開關的兩個 P1、一個 P2、live 覆寫收緊 ----------
const hidCount = (E) => [...E.inters].filter((id) => id.startsWith('hid:')).length
test('複驗 P1-1：正式網域加 ?dev&hiddendemo（RC_DEV 也是 true）→ 不進示範模式：0 個隱藏互動點、不賣信紙、不扣背包、rpc 0 次、沒有示範標示', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  globalThis.RC_DEV = true
  try {
    for (const host of ['realmclimb.pages.dev', 'realmclimb.github.io', 'claude-hidden.realmclimb.pages.dev']) {
      const E = setup({ demo: true, live: 'file', host, search: '?dev&hiddendemo' })
      byId.delete('rcHidDemo')
      const m = await E.mount()
      assert.equal(m.tools, null, host + '：不是示範模式')
      assert.equal(hidCount(E), 0, host)
      assert.equal(m.talk('elaine'), false, host + '：伊蓮不賣信紙')
      act('ferry_basket')
      mock.timers.tick(10000)
      await flush()
      assert.deepEqual([E.trades, E.buys, E.items.meat], [[], [], 5], host + '：背包不動')
      assert.equal(E.calls.length, 0, host)
      assert.equal(byId.get('rcHidDemo'), undefined, host + '：沒有示範標示')
      m.destroy()
    }
    // 對照：本機、預覽站照常進示範模式
    for (const host of ['localhost', '127.0.0.1', 'preview.realmclimb.pages.dev']) {
      const E = setup({ demo: true, live: 'file', host })
      const m = await E.mount()
      assert.equal(m.tools?.demo, true, host)
      assert.ok(hidCount(E) >= 3, host)
      m.destroy()
    }
  } finally {
    delete globalThis.RC_DEV
    mock.timers.reset()
  }
})

test('複驗 P1-2：正式模式（關閉或打開）不公開任何工具（tools＝null）；舊存檔的待發外觀在關閉時不會發到身上、不寫存檔', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  const got = []
  globalThis.__cosmetics = { grant: (id) => (got.push(id), true), has: () => false }
  try {
    const E = setup({ live: 'file' })
    // 舊存檔：渡船完成、待發稱號與外觀（還沒發到身上）
    const pre = createHidden(data, { key: 'rc_hidden_A', storage: E.ls, now: () => Date.now(), mainDone: () => true })
    pre.markDone('ferry', {})
    assert.ok(pre.finished('ferry', true))
    assert.ok(pre.pending().length >= 2, '舊存檔有待發外觀')
    const before = E.ls.getItem('rc_hidden_A')
    const m = await E.mount()
    assert.equal(m.tools, null)
    mock.timers.tick(30000)
    await flush()
    assert.deepEqual(got, [], '不呼叫外觀發放')
    assert.equal(E.ls.getItem('rc_hidden_A'), before, '存檔不變')
    m.destroy()
    const L = setup({ live: true })
    const m2 = await L.mount()
    assert.equal(m2.tools, null, '打開時正式模式也不公開')
    m2.destroy()
    const D = setup({ demo: true, live: 'file' })
    const m3 = await D.mount()
    assert.equal(typeof m3.tools.clock, 'function', '示範模式照常有工具')
    assert.equal(m3.tools.grantCosmetic, undefined)
    m3.destroy()
  } finally {
    delete globalThis.__cosmetics
    mock.timers.reset()
  }
})

test('複驗 P2：關閉時舊存檔的進行中渡船、郵筒、名額滿紀錄 → 不出現末班渡工、木板、鎖孔小牌子、夜色、繩梯；b16 魚簍照常', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    const prep = (E, key) => {
      const pre = createHidden(data, { key, storage: E.ls, now: () => Date.now(), mainDone: () => true })
      pre.resumeHeld('ferry', 2, true)
      pre.resumeHeld('eighth', 0, true)
      pre.rolled('letter', { result: 'full', names: ['甲'] })
    }
    const E = setup({ live: 'file' })
    prep(E, 'rc_hidden_A')
    const models = []
    E.ctx.npcModel = async (k) => (models.push(k), { g: new THREE.Group(), mx: null })
    assert.ok(E.board.accept('b16'))
    const m = await E.mount()
    mock.timers.tick(6000)
    await flush()
    const texts = E.labels.map((o) => o.d.textContent)
    for (const t of ['末班渡工', '鎖孔上的小牌子', '刻著名字的木板', '老船工']) assert.ok(!texts.some((x) => x.includes(t)), t)
    assert.deepEqual(models, [], '不載入暫代人物')
    assert.equal(byId.get('rcHidDusk').classList.contains('on'), false, '沒有夜色')
    assert.deepEqual([...E.inters], ['hid:ferry_basket'], '只留 b16 魚簍')
    m.destroy()
    // 對照：示範模式（啟用）同樣的存檔會出現
    const D = setup({ demo: true, live: 'file' })
    prep(D, 'rcdemo_hidden_A')
    const md = await D.mount()
    const dt = D.labels.map((o) => o.d.textContent)
    assert.ok(dt.some((x) => x.includes('末班渡工')) && dt.some((x) => x.includes('鎖孔上的小牌子')))
    assert.equal(byId.get('rcHidDusk').classList.contains('on'), true)
    md.destroy()
  } finally {
    mock.timers.reset()
  }
})

test('收緊：總開關的覆寫只在 node 測試可用——有 window 的環境（瀏覽器頁面）傳 __testLive: true 也打不開；舊參數名 live 一律無效', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    globalThis.window = globalThis
    const E = setup({ live: true })
    const m = await E.mount()
    assert.equal(E.calls.length, 0, '有 window：不查伺服器')
    assert.equal(hidCount(E), 0)
    m.destroy()
    delete globalThis.window
    const F = setup({ live: 'file' })
    const m2 = await F.mount({ live: true })
    assert.equal(F.calls.length, 0, '舊參數名 live 不再有作用')
    assert.equal(hidCount(F), 0)
    m2.destroy()
  } finally {
    delete globalThis.window
    mock.timers.reset()
  }
})

// ---------- 0.17（v6）：角色登記、別人的限定稱號、千羽迴信說明 ----------
const idx = (calls, fn) => calls.findIndex(([f]) => f === fn)
test('v6：總開關打開 → 開場先登記目前角色（hidden_bind_char，帶 rc_cid）再查 hidden_status；登記好之後不再問', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    const E = setup({ live: true })
    E.replies.hidden_status = () => ({ result: 'need_google' }) // 訪客：每 5 分鐘再問
    E.replies.hidden_bind_char = () => ({ result: 'error' }) // 第一次登記失敗（連不上）
    const m = await E.mount()
    assert.equal(count(E.calls, 'hidden_bind_char'), 1)
    assert.ok(idx(E.calls, 'hidden_bind_char') < idx(E.calls, 'hidden_status'), '先登記再查')
    assert.deepEqual(E.calls[idx(E.calls, 'hidden_bind_char')][1], { p_cid: 'A' })
    E.replies.hidden_bind_char = () => ({ result: 'ok', new: true })
    mock.timers.tick(300000)
    await flush()
    assert.equal(count(E.calls, 'hidden_bind_char'), 2, '沒登記成功：下一次輪詢再登記')
    mock.timers.tick(300000)
    await flush()
    assert.equal(count(E.calls, 'hidden_status'), 3)
    assert.equal(count(E.calls, 'hidden_bind_char'), 2, '登記好了就不再問')
    m.destroy()
  } finally {
    mock.timers.reset()
  }
})

test('v6：總開關關閉 → 不登記角色；別人的限定稱號一律不顯示、不查 hidden_titles；一般稱號照舊', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    const E = setup({ live: 'file' })
    const m = await E.mount()
    assert.equal(typeof globalThis.__hiddenTitles?.check, 'function', '介面在（#316 有就用）')
    assert.equal(globalThis.__hiddenTitles.check('X', '丙', 'ferry'), 'no')
    assert.equal(globalThis.__hiddenTitles.check('X', '丙', 'lamp1'), 'yes')
    mock.timers.tick(1000)
    await flush()
    assert.equal(count(E.calls, 'hidden_bind_char'), 0)
    assert.equal(count(E.calls, 'hidden_titles'), 0)
    m.destroy()
    assert.equal(globalThis.__hiddenTitles, undefined, '銷毀後拿掉')
  } finally {
    mock.timers.reset()
  }
})

test('v6：總開關打開 → 別人的限定稱號照伺服器 hidden_titles（300 毫秒內合併一次）；換角（實例失效）後一律不顯示', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    const E = setup({ live: true })
    E.replies.hidden_titles = ({ p_cids }) => ({ result: 'ok', titles: p_cids.includes('X') ? { X: { name: '丙', titles: ['letter'] } } : {} })
    const m = await E.mount()
    const T = globalThis.__hiddenTitles
    assert.equal(T.check('X', '丙', 'letter'), 'pending')
    assert.equal(T.check('Y', '丁', 'ferry'), 'pending')
    mock.timers.tick(300)
    await flush()
    assert.equal(count(E.calls, 'hidden_titles'), 1)
    assert.deepEqual(E.calls[idx(E.calls, 'hidden_titles')][1].p_cids.sort(), ['X', 'Y'])
    assert.equal(T.check('X', '丙', 'letter'), 'yes')
    assert.equal(T.check('Y', '丁', 'ferry'), 'no', '伺服器沒有紀錄：不顯示')
    E.ls.setItem('rc_cid', 'B')
    assert.equal(T.check('X', '丙', 'letter'), 'no', '實例失效')
    m.destroy()
  } finally {
    mock.timers.reset()
  }
})

test('v9：總開關關閉 → 別人的限定外觀一律畫成沒戴、不查 hidden_cosmetics（稱號也不查）；銷毀後拿掉介面', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    const E = setup({ live: 'file' })
    const m = await E.mount()
    const C = globalThis.__hiddenCosmetics
    assert.equal(typeof C?.mask, 'function', '介面在（mp.js 用 window.__hiddenCosmetics）')
    for (let k = 0; k < 20; k++) {
      assert.equal(C.mask('X', '丙', 7), 0)
      assert.equal(globalThis.__hiddenTitles.check('X', '丙', 'letter'), 'no')
      mock.timers.tick(1000)
      await flush()
    }
    assert.equal(C.live(), false, '多人廣播不帶角色編號')
    assert.equal(count(E.calls, 'hidden_cosmetics') + count(E.calls, 'hidden_titles'), 0)
    m.destroy()
    assert.equal(globalThis.__hiddenCosmetics, undefined, '銷毀後拿掉')
  } finally {
    mock.timers.reset()
  }
})

test('v9：總開關打開 → 別人的限定外觀照伺服器 hidden_cosmetics（300 毫秒內合併一次）；換角（實例失效）後一律畫成沒戴', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    const E = setup({ live: true })
    E.replies.hidden_cosmetics = ({ p_cids }) => ({ result: 'ok', cosmetics: p_cids.includes('X') ? { X: { name: '丙', cosmetics: ['mail_bag'] } } : {} })
    const m = await E.mount()
    const C = globalThis.__hiddenCosmetics
    assert.equal(C.live(), true)
    assert.equal(C.mask('X', '丙', 7), 0, '查詢中：先畫成沒戴')
    assert.equal(C.mask('Y', '丁', 1), 0)
    mock.timers.tick(300)
    await flush()
    assert.equal(count(E.calls, 'hidden_cosmetics'), 1)
    assert.deepEqual(E.calls[idx(E.calls, 'hidden_cosmetics')][1].p_cids.sort(), ['X', 'Y'])
    assert.equal(C.mask('X', '丙', 7), 2, '只保留伺服器發過的郵差包')
    assert.equal(C.mask('Y', '丁', 1), 0, '伺服器沒有紀錄：不畫')
    E.ls.setItem('rc_cid', 'B')
    assert.equal(C.mask('X', '丙', 7), 0, '實例失效')
    assert.equal(C.live(), false)
    m.destroy()
  } finally {
    mock.timers.reset()
  }
})

test('0.17.1：背包天賦球保留對應技能但不提前公開名稱或效果', () => {
  const orb = ITEMS.orb_thousand_cranes
  assert.equal(orb.desc, CRANES_DESC)
  assert.equal(orb.teaches, 'thousand_cranes')
  assert.doesNotMatch(orb.name + orb.desc + orb.glyph, /唯一|千羽|紙鶴|爆裂|隱藏/)
})

// ---------- 0.17（v7）：訪客完成要綁 Google、沒中的「差一點」、潮燈回光等結果 ----------
function savedState(E, edit) {
  const pre = createHidden(data, { key: 'rc_hidden_A', storage: E.ls, now: () => Date.now(), mainDone: () => true })
  pre.resumeHeld('ferry', 0, true)
  const st = JSON.parse(E.ls.getItem('rc_hidden_A'))
  edit(st)
  E.ls.setItem('rc_hidden_A', JSON.stringify(st))
}
test('v7：訪客做完任務 → 伺服器回 need_google → 提示「綁定 Google 後才能領取，名額保留到 X 月 X 日 X 點」並給綁定入口；一分鐘內不重問；綁定後完成才發獎', async () => {
  const T0 = Date.UTC(2026, 11, 21, 13, 10)
  mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: T0 })
  let clicked = 0
  byId.set('linkGoogle', { disabled: false, click: () => clicked++ })
  try {
    const E = setup({ live: true })
    savedState(E, (st) => {
      delete st.active.ferry
      st.done.ferry = T0
      st.res.ferry = 'r1'
    })
    const held = T0 + 48 * 3600e3 // 台灣時間 12 月 23 日 21:10
    E.replies.hidden_status = () => ({ result: 'ok', google: false, slots: [{ quest: 'ferry', slot: 1, status: 'held', res_id: 'r1', cid: 'A', progress: { step: 4 }, expired: false }], rewards: [] })
    E.replies.hidden_finish = () => ({ result: 'need_google', held_until: held })
    const m = await E.mount()
    mock.timers.tick(5000)
    await flush(12)
    assert.equal(count(E.calls, 'hidden_finish'), 1)
    const tip = E.chats.find((c) => c.opts.choices)
    assert.ok(tip, '有提示對話')
    assert.match(tip.lines.join(''), /綁定 Google 帳號後才能領取獎勵。名額保留到 12 月 23 日 21:10（台灣時間）/)
    assert.equal(tip.lines.at(-1), '請用「沒玩過登界」的 Google 帳號綁定。如果那個帳號已經有角色，會綁定失敗，這次搶到的任務名額也會不見。')
    assert.deepEqual(tip.opts.choices, ['綁定 Google（保留目前角色）', '晚點再說'])
    tip.opts.done(0)
    assert.equal(clicked, 1, '用設定裡現有的綁定流程')
    assert.equal(m.H.status('ferry'), 'done')
    assert.equal(E.notes.some((n) => /獲得/.test(n)), false, '沒發獎')
    // 一分鐘內不重問、不重複跳提示
    mock.timers.tick(5000)
    await flush(12)
    assert.equal(count(E.calls, 'hidden_finish'), 1)
    mock.timers.tick(60000)
    await flush(12)
    assert.equal(count(E.calls, 'hidden_finish'), 2)
    assert.equal(E.chats.filter((c) => c.opts.choices).length, 1)
    // 綁定之後（同一個帳號）：伺服器回 done → 發獎
    E.replies.hidden_finish = () => ({ result: 'done', slot: 1, parts: {} })
    mock.timers.tick(65000)
    await flush(12)
    assert.ok(E.notes.some((n) => /獲得/.test(n)), '綁定後才發獎')
    m.destroy()
  } finally {
    byId.delete('linkGoogle')
    mock.timers.reset()
  }
})

test('v7：沒有綁定按鈕時（設定還沒載入）提示到設定綁定', async () => {
  const T0 = Date.UTC(2026, 11, 21, 13, 10)
  mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: T0 })
  try {
    const E = setup({ live: true })
    savedState(E, (st) => {
      delete st.active.ferry
      st.done.ferry = T0
      st.res.ferry = 'r1'
    })
    E.replies.hidden_status = () => ({ result: 'ok', google: false, slots: [{ quest: 'ferry', slot: 1, status: 'held', res_id: 'r1', cid: 'A', progress: { step: 4 }, expired: false }], rewards: [] })
    E.replies.hidden_finish = () => ({ result: 'need_google', held_until: T0 + 3600e3 })
    const m = await E.mount()
    mock.timers.tick(5000)
    await flush(12)
    E.chats.find((c) => c.opts.choices).opts.done(0)
    assert.ok(E.notes.some((n) => /從選單的「設定」綁定 Google/.test(n)))
    m.destroy()
  } finally {
    mock.timers.reset()
  }
})

test('v7：潮燈打三下 → 先只有自己的燈閃（不回光）；伺服器說擲中才有對岸三下回光，沒中只有很淡的一閃', async () => {
  const night = Date.UTC(2026, 11, 21, 14, 10) // 台灣時間 22:10，遊戲夜晚
  for (const [res, want] of [
    [{ result: 'win', slot: 1, res_id: 'w1' }, 'reply'],
    [{ result: 'lose' }, 'near'],
  ]) {
    mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: night })
    try {
      const E = setup({ live: true })
      const flashes = []
      E.ctx.flash = (p, size) => flashes.push(size)
      E.replies.hidden_try = () => res
      const m = await E.mount()
      for (let k = 0; k < 3; k++) act('eighth_lamp')
      mock.timers.tick(3000)
      assert.equal(flashes.includes(18), false, '擲骰結果出來前沒有對岸回光')
      assert.equal(flashes.filter((f) => f === 5).length, 3, '自己的燈閃三下')
      mock.timers.tick(300)
      await flush(12)
      mock.timers.tick(3000)
      await flush(4)
      assert.equal(count(E.calls, 'hidden_try'), 1)
      if (want === 'reply') {
        assert.equal(flashes.filter((f) => f === 18).length, 3, '擲中：對岸回光三下')
        assert.equal(flashes.includes(9), false)
      } else {
        assert.equal(flashes.includes(18), false, '沒中：沒有回光')
        assert.equal(flashes.filter((f) => f === 9).length, 1, '沒中：遠處很淡地閃一下')
      }
      m.destroy()
    } finally {
      mock.timers.reset()
    }
  }
})

test('v7：委託路沒中不演「差一點」（只有探索路有）', async () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    const E = setup({ live: true })
    const flashes = []
    E.ctx.flash = (p, size) => flashes.push(size)
    const m = await E.mount()
    m.H.rolled('ferry', { result: 'lose' }, 'bounty')
    mock.timers.tick(1000)
    assert.deepEqual(flashes, [])
    m.H.rolled('letter', { result: 'lose' })
    mock.timers.tick(1000)
    assert.deepEqual(flashes, [1.2], '郵筒：探索路沒中，鎖孔一閃')
    m.destroy()
  } finally {
    mock.timers.reset()
  }
})

test('v7：訪客擲中 → 立刻提示「任務完成後要綁定 Google 才能領取，名額保留到 X」；Google 帳號擲中不提示', async () => {
  const T0 = Date.UTC(2026, 11, 21, 14, 10)
  for (const google of [false, true]) {
    mock.timers.enable({ apis: ['setInterval', 'setTimeout', 'Date'], now: T0 })
    try {
      const E = setup({ live: true })
      E.replies.hidden_status = () => ({ result: 'ok', google, slots: [], rewards: [] })
      E.replies.hidden_try = () => ({ result: 'win', slot: 1, res_id: 'w1', held_until: T0 + 48 * 3600e3 })
      const m = await E.mount()
      for (let k = 0; k < 3; k++) act('eighth_lamp')
      mock.timers.tick(3300)
      await flush(12)
      const tip = E.notes.find((n) => /你目前是訪客/.test(n))
      if (google) assert.equal(tip, undefined)
      else assert.match(tip, /綁定 Google 帳號才能領取獎勵。名額保留到 12 月 23 日 22:10（台灣時間）/)
      m.destroy()
    } finally {
      mock.timers.reset()
    }
  }
})

test('站在石台等退潮，不必重進圈，每次低潮只觸發一次', async () => {
  mock.timers.enable({ apis: ['setInterval'] })
  const E = setup({ demo: true })
  E.ctx.where = () => [680, 458]
  const m = await E.mount()
  try {
    const { H, forward, tide } = m.tools
    tide('mid')
    for (let i = 0; i < 3; i++) {
      H.basket(() => true, () => true)
      forward(9)
    }
    let calls = 0
    const stone = H.stone
    H.stone = () => { calls++; return stone() }
    mock.timers.tick(500)
    assert.equal(H.step('ferry'), undefined)
    calls = 0
    tide('low')
    mock.timers.tick(1500)
    await flush()
    assert.equal(H.step('ferry'), 0)
    assert.equal(calls, 1)
  } finally { m.destroy(); mock.timers.reset() }
})

test('繩梯落在實測廣場，第一隻紙鶴從後門起飛，與玩家所在位置無關', async () => {
  mock.timers.enable({ apis: ['setInterval'] })
  const E = setup({ demo: true }), placed = []
  E.ctx.ground = (x, y) => x === 562 && y === 253.5 ? 21.663 : x === 565 && y === 255 ? 24.122 : 6.254
  E.ctx.E = (x, y, z) => { placed.push([x, y, z]); return { x, y, z } }
  E.ctx.where = () => [598, 229]
  const m = await E.mount()
  try {
    const { H } = m.tools
    H.resumeHeld('eighth', 0)
    m.tools.refresh()
    assert.ok(placed.some(p => p[0] === 561.2 && p[1] === 252.3 && p[2] === 6.254))
    H.resumeHeld('letter', 1)
    H.interact('crane1')
    H.confirm()
    assert.ok(placed.some(p => p[0] === 596.8 && p[1] === 228))
  } finally { m.destroy(); mock.timers.reset() }
})

// 使用實際稱號、背包和掛載層，只有 RPC 回應與儲存媒介是替身。
import { rewardReceiver } from './hidden_grants.mjs'
import { createTitles } from './titles.mjs'
import { createInventory } from './inventory.mjs'
function receivers(E) {
  const current = () => RCMP.writable && E.ls.getItem('rc_cid')
  const writes = [], titleKey = Symbol(), wearKey = Symbol()
  const titles = createTitles({ storage: E.ls, key: 'rc_title_A', canGrantLimited: (_, key) => key === titleKey })
  const inv = createInventory({ store: E.ls, key: 'rc_inv_A', canGrantCosmetic: (_, key) => key === wearKey })
  const t = rewardReceiver('A', current, titles.has, id => { writes.push(id); return titles.grant(id, titleKey) })
  const c = rewardReceiver('A', current, inv.ownsCosmetic, id => { writes.push(id); return inv.grantCosmetic(id, wearKey) })
  E.ctx.rewards = () => ({ titles: t.forCharacter('A'), cosmetics: c.forCharacter('A') })
  E.ctx.inv = () => inv
  return { t, c, writes, inv, titles }
}
function proof(cid = 'A', parts = {}, quest = 'ferry') {
  const row = { cid, slot: 1, quest, parts }
  return { result: 'ok', google: true, slots: [{ ...row, status: 'done', res_id: 'r1' }], rewards: [row] }
}
test('v10 公開 grant、直接叫背包、偽造憑證、換角色後的舊入口都不能發', () => {
  const E = setup(), {t,c,inv,titles,writes} = receivers(E)
  for (const key of [undefined, true, Symbol(), proof()]) {
    assert.equal(t.api.grant('ferry', key), false)
    assert.equal(c.api.grant('ferry_hat', key), false)
    assert.equal(inv.grantCosmetic('ferry_hat', key), false)
    assert.equal(titles.grant('ferry', key), false)
  }
  const old = c.forCharacter('A')
  assert.equal(c.forCharacter('B'), null)
  E.ls.setItem('rc_cid', 'B')
  assert.equal(old.grant('ferry_hat'), false)
  assert.deepEqual(writes, [])
})
test('v10 斷線補發，ACK 遺失重登只補記號，重複領取不重發', async () => {
  mock.timers.enable({apis:['setInterval','setTimeout']})
  const E = setup(), {writes,inv,titles} = receivers(E)
  let m
  try {
    E.replies.hidden_status = () => { throw Error('offline') }
    m = await E.mount()
    assert.deepEqual(writes, [])
    E.replies.hidden_status = () => proof()
    E.replies.hidden_reward_ack = () => { throw Error('offline') }
    mock.timers.tick(5000)
    await flush(20)
    assert.equal(titles.has('ferry'), true)
    assert.equal(inv.ownsCosmetic('ferry_hat'), true)
    assert.equal(m.H.acks().length, 2)
    m.destroy()
    E.replies.hidden_reward_ack = () => ({result:'ok'})
    m = await E.mount()
    await flush(15)
    assert.deepEqual(m.H.acks(), [])
    assert.deepEqual(writes, ['ferry','ferry_hat'])
    assert.equal(count(E.calls,'hidden_reward_ack'),4)
    m.destroy()
    E.replies.hidden_status = () => proof('A',{title:true,cosmetic:true})
    m = await E.mount()
    assert.equal(writes.length,2)
    assert.equal(count(E.calls,'hidden_reward_ack'),4)
  } finally { m?.destroy(); mock.timers.reset() }
})
test('v10 舊存檔不得指定其他獎品、跨角色或跨名額，已確認永久獎勵可修復，天賦球不補第二顆', async () => {
  mock.timers.enable({apis:['setInterval','setTimeout']})
  try {
    for (const scenario of ['other','slot','missing','forged','rollback']) {
      const E = setup(), {writes,inv} = receivers(E)
      savedState(E, s => {
        s.active = {}
        s.done.ferry = 1; s.ok.ferry = true
        s.pending = [{kind:'title',id:'letter'}, {kind:'cosmetic',quest:'ferry',id:'mail_bag'}, {kind:'item',quest:'ferry',id:'orb_thousand_cranes'}]
        s.granted = ['title:ferry','cosmetic:ferry_hat']
      })
      const st = scenario==='rollback' ? proof('A',{title:true,cosmetic:true,item:true},'letter') : proof(scenario==='other'?'B':'A')
      if (scenario==='slot') st.rewards[0].slot = 2
      if (scenario==='missing') st.rewards = []
      E.replies.hidden_status = () => st
      const m = await E.mount()
      try {
        assert.deepEqual(writes, scenario==='forged' ? ['ferry','ferry_hat'] : scenario==='rollback' ? ['letter','mail_bag'] : [], scenario)
        assert.equal(inv.count('orb_thousand_cranes'),0)
        if (scenario!=='forged') assert.equal(count(E.calls,'hidden_reward_ack'),0)
      } finally { m.destroy() }
    }
  } finally { mock.timers.reset() }
})

test('v10 交件回應斷線不發，重送確認完成後才交付給同角色，換角則捨棄遲到的回應', async () => {
  for (const swap of [false,true]) {
    mock.timers.enable({apis:['setInterval','setTimeout']})
    const E = setup(), {writes} = receivers(E)
    let m
    try {
      savedState(E, s => {
        delete s.active.ferry
        s.done.ferry = 1
        s.res.ferry = 'r1'
      })
      E.replies.hidden_status = () => ({
        result:'ok', google:true, rewards:[],
        slots:[{ quest:'ferry', slot:1, cid:'A', status:'held', progress:{step:4}, res_id:'r1' }]
      })
      E.replies.hidden_finish = () => { throw Error('offline') }
      m = await E.mount()
      mock.timers.tick(5000)
      await flush(12)
      assert.equal(count(E.calls,'hidden_finish'),1)
      assert.deepEqual(writes,[])
      E.replies.hidden_finish = args => {
        assert.equal(args.p_cid,'A')
        if (swap) E.ls.setItem('rc_cid','B')
        return { result:'done', slot:1, parts:{} }
      }
      mock.timers.tick(5000)
      await flush(15)
      assert.equal(count(E.calls,'hidden_finish'),2)
      assert.deepEqual(writes,swap ? [] : ['ferry','ferry_hat'])
      assert.equal(count(E.calls,'hidden_reward_ack'),swap ? 0 : 2)
    } finally { m?.destroy(); mock.timers.reset() }
  }
})

import * as stats from './stats_v2.mjs'
import * as swap from './weapon_swap.mjs'
import {cooldown} from './act_stats.mjs'
test('假伺服器確認專屬球 → 背包 → 學習 → 快捷列 → 施放，重登不補第二顆',async()=>{
  assert.equal(HIDDEN_LIVE,false)
  mock.timers.enable({apis:['setInterval','setTimeout']})
  const E=setup(),{inv}=receivers(E),id=stats.SENBA_ID,item=stats.SENBA_ORB
  E.replies.hidden_status=()=>proof('A',{},'letter')
  let m
  try{
    m=await E.mount();await flush(20)
    assert.equal(inv.count(item),1)
    const src=readFileSync(new URL('../combat/combat.js',import.meta.url),'utf8')
    const part=(a,b)=>{const i=src.indexOf(a),j=src.indexOf(b,i+1);assert.ok(i>=0&&j>i,a);return src.slice(i,j)}
    const run=Function('window','localStorage','SV2','WS','cooldown',`
      const GROW={lv:1,sk:[],orb:0,core:{cooldown},rcpt:[]},CB={mp:100,gcdOf:{},skCd:{}},P={X:0,Y:0},D={cooldownCut:0}
      const HB=Array(20).fill(null),HB_N=20,SK={},SK_FX={},SKW2=false,SKW2_META={},gameInput=null
      let SEN,SW
      const noop=()=>{},rca=noop,sfx=noop,hHold=noop,showMove=noop,startSkillFX=noop,hbRender=noop,hbFlash=noop,skwRender=noop,toast=noop
      const heroActs={},HCLIP={},SK_B=[],GCD=1,castCooldown={},SPELLS_ID=new Set(),canAct=()=>true,waitBlade=()=>false,handKind=()=>'tw',nextKind=handKind,aimAt=()=>0
      const hbSave=()=>localStorage.setItem('bar',JSON.stringify(HB))
      ${part('function growWrite','// 加成只進入')}
      ${part('function v2Setup','// 紙鶴命中：')}
      ${part('CB.skTier={};const tierOf','// 共用特效：')}
      ${part('const skLocked=', '\n')}
      ${part('function skillReadOnly','function refreshLearning')}
      ${part('function learnAndPlace','function skwRender')}
      ${part('function hbSet','function hbIcon')}
      ${part('function hbUse','function skPageSet')}
      ${part('function undiscovered','const hbSlot')}
      ${part('function hbWhere','\n')}
      ${part('function trySkill','// 12-15 審判之劍')}
      v2Setup();learnAndPlace(SV2.SENBA_ID);hbUse(0)
      for(let i=0;i<16;i++)stepCast(1/60)
      return {SEN,CB,again:v2Learn(SV2.SENBA_ID)}
    `)
    const {SEN,CB,again}=run({__inv:{INV:inv}},E.ls,stats,swap,cooldown)
    assert.deepEqual(JSON.parse(E.ls.getItem('rc_grow')).sk,[id])
    assert.equal(JSON.parse(E.ls.getItem('bar'))[0].id,id)
    assert.equal(again,false);assert.equal(inv.count(item),0)
    assert.equal(CB.mp,60);assert.equal(CB.skCd[id],60)
    let hits=0,bursts=0
    const foe={},w={enemies:()=>[foe],alive:()=>true,dist:()=>2,distTo:()=>0,damage:()=>1,launch(){},hit(){hits++},burst(){bursts++},poise(){}}
    for(let i=0;i<500;i++)stats.senbaStep(SEN,1/60,w)
    assert.deepEqual([hits,bursts,SEN.active],[12,3,false])
    m.destroy();m=await E.mount();await flush(20)
    assert.equal(inv.count(item),0)
  }finally{m?.destroy();mock.timers.reset()}
})

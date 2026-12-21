// 12-21 Astra 複驗 449a1a4：委託板面板開著跨過台灣時間 05:00 → 引擎已換日，面板也要自己重畫（不用關掉重開）。
// 用假的 DOM 在 node 裡掛上真正的 side_ui.mjs，定時器用 node:test 的 mock.timers。
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createBountyBoard } from './bounty_board.mjs'

// ---------- 假的 DOM ----------
function el(tag) {
  const cls = new Set()
  const e = {
    tag,
    id: '',
    type: '',
    hidden: false,
    disabled: false,
    open: false,
    style: { setProperty() {} },
    children: [],
    _text: '',
    get textContent() {
      return this._text + this.children.map((c) => c.textContent ?? c.t ?? '').join('')
    },
    set textContent(v) {
      this._text = String(v)
      this.children = []
    },
    get className() {
      return [...cls].join(' ')
    },
    set className(v) {
      cls.clear()
      String(v).split(/\s+/).filter(Boolean).forEach((c) => cls.add(c))
    },
    classList: { add: (...c) => c.forEach((x) => cls.add(x)), remove: (...c) => c.forEach((x) => cls.delete(x)), toggle: (c, on) => ((on ?? !cls.has(c)) ? cls.add(c) : cls.delete(c)), contains: (c) => cls.has(c) },
    append(...k) {
      this.children.push(...k)
    },
    replaceChildren(...k) {
      this.children = [...k]
    },
    setAttribute() {},
    remove() {},
    focus() {},
    contains: () => false,
    querySelector: () => null,
    getBoundingClientRect: () => ({ top: 0, bottom: 0, left: 0, right: 0, height: 0, width: 0 }),
    showModal() {
      this.open = true
    },
    close() {
      this.open = false
    },
  }
  return e
}
const find = (n, pred, out = []) => {
  if (!n || typeof n !== 'object') return out
  if (pred(n)) out.push(n)
  for (const c of n.children || []) find(c, pred, out)
  return out
}
globalThis.document = { head: el('head'), body: el('body'), activeElement: null, createElement: el, createTextNode: (t) => ({ t }), getElementById: () => null, querySelector: () => null }
globalThis.window = globalThis
globalThis.addEventListener = () => {}
globalThis.removeEventListener = () => {}
globalThis.innerWidth = 1280
globalThis.innerHeight = 720

const { mountSideUI } = await import('./side_ui.mjs')
const bdata = JSON.parse(readFileSync(new URL('./bounty_board.json', import.meta.url)))
const act2 = JSON.parse(readFileSync(new URL('./bounty_act2.json', import.meta.url)))
const mem = () => {
  const m = new Map()
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) }
}
const tw = (d, h, mi = 0) => Date.UTC(2026, 11, d, h - 8, mi)

test('委託板開著跨過早上 5 點：面板自己重畫成「今天已交 0 / 5」、接取按鈕恢復，不用關掉重開', () => {
  mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
  try {
    const clock = { t: tw(22, 4, 58) }
    const store = mem()
    // 昨天（遊戲日）已經交滿 5 張
    store.setItem('rc_bounty_A', JSON.stringify({ version: 1, seed: 7, draws: 0, board: [], active: {}, done: {}, total: 5, daily: { day: '2026-12-21', n: 5, last: tw(22, 4, 0) } }))
    const board = createBountyBoard({ ...bdata, cards: { ...bdata.cards, ...act2.cards } }, { key: 'rc_bounty_A', storage: store, seed: 7, level: () => 7, mainDone: () => true, now: () => clock.t })
    const side = { dialog: null, view: () => ({ quests: [] }), subscribe: () => () => {}, cancel() {}, confirm() {} }
    const qui = { addTab: () => () => {}, chat: () => false, notify() {}, busy: false, chatting: null, refresh() {} }
    const root = el('div')
    const ui = mountSideUI({ side, board, qui, root })
    assert.ok(ui.openBoard())
    const panel = root.children.find((c) => c.tag === 'dialog')
    const head = () => find(panel, (n) => n.className === 'cnt')[0]?.textContent
    const accepts = () => find(panel, (n) => n.tag === 'button' && /接下委託|今天/.test(n.textContent))
    assert.match(head(), /今天已交 5 \/ 5/)
    assert.ok(accepts().every((b) => b.disabled))
    clock.t = tw(22, 5, 0) // 開著跨過 05:00
    mock.timers.tick(250)
    assert.match(head(), /今天已交 0 \/ 5/)
    assert.ok(accepts().some((b) => !b.disabled && b.textContent === '接下委託'))
    ui.destroy()
  } finally {
    mock.timers.reset()
  }
})

test('正式模式不公開隱藏任務引擎：side_game 只在有示範工具時把 hidden 放進對外 API', () => {
  const game = readFileSync(new URL('./side_game.mjs', import.meta.url), 'utf8')
  const api = game.slice(game.indexOf('const api = {'), game.indexOf('return api'))
  assert.match(api, /hidden: hidden\?\.tools \? hidden : null,/)
  assert.doesNotMatch(api, /^\s*hidden,\s*$/m)
  const hg = readFileSync(new URL('./hidden_game.mjs', import.meta.url), 'utf8')
  assert.match(hg, /tools: demo \? tools : null,/)
})

// 12-22 製作人：前三個任務不教格擋與翻滾。掛上真正的 tutorial.mjs，真的觸發 rc:combat，看畫面上的字。
import { test, mock } from 'node:test'
import assert from 'node:assert/strict'
import { createInput } from './input.mjs'

function el(tag) {
  const e = {
    tag, hidden: false, dataset: {}, children: [], _t: '', style: { setProperty() {}, removeProperty() {} },
    classList: { add() {}, remove() {}, toggle() {}, contains: () => false },
    get textContent() { return this._t + this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('') },
    set textContent(v) { this._t = String(v); this.children = [] },
    append(...k) { this.children.push(...k) },
    replaceChildren(...k) { this._t = ''; this.children = k },
    setAttribute() {}, removeAttribute() {}, addEventListener() {}, removeEventListener() {}, remove() {},
    getBoundingClientRect: () => ({ height: 0, bottom: 0 }), getClientRects: () => [1], querySelector: () => null, closest: () => null,
  }
  return e
}
const { mountTutorial } = await import('./tutorial.mjs')

for (const touch of [false, true])
  test('第一場野獸戰（' + (touch ? '觸控' : '鍵盤滑鼠') + '）：卡片只教攻擊，不出現格擋、翻滾、閃避和它們的按鍵', () => {
    mock.timers.enable({ apis: ['setInterval', 'setTimeout'] })
    const win = new EventTarget()
    if (touch) win.ontouchstart = null
    const body = el('body')
    Object.assign(globalThis, {
      window: win, innerWidth: 1280, innerHeight: 720,
      ResizeObserver: class { observe() {} disconnect() {} },
      MutationObserver: class { observe() {} disconnect() {} },
      getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }),
      requestAnimationFrame: () => 0, cancelAnimationFrame() {},
      document: { head: el('head'), body, hidden: false, createElement: el, createTextNode: (t) => ({ textContent: t }), querySelector: () => null, getElementById: () => null, addEventListener() {}, removeEventListener() {} },
    })
    const m = new Map([['rc_tut', JSON.stringify({ version: 1, done: ['move', 'camera', 'elaine', 'journal', 'run'], ready: [] })]])
    const storage = { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }
    const quest = { view: () => ({ quest: '01', step: 1, completed: [], marker: null, flags: {} }), subscribe: () => () => {} }
    const tut = mountTutorial({ quest, input: createInput(storage), canvas: el('canvas'), storage })
    try {
      assert.notEqual(tut.current, 'combat')
      win.dispatchEvent(new Event('rc:combat'))
      mock.timers.tick(1000)
      assert.equal(tut.current, 'combat')
      const panel = body.children.find((c) => c.className === 'rc-tut')
      assert.equal(panel.hidden, false)
      assert.match(panel.textContent, touch ? /靠近野獸，點「攻」攻擊。注意牠撲過來的方向。/ : /靠近野獸，按\s*左鍵\s*攻擊。注意牠撲過來的方向。/)
      assert.doesNotMatch(panel.textContent, /格擋|翻滾|閃避|閃開|右鍵|空白|「擋」|「閃」/)
    } finally {
      tut.destroy()
      mock.timers.reset()
    }
  })

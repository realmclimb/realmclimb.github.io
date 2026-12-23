/* 轉視角的滑鼠鎖定：用 Esc 關掉面板之後要回得來；瀏覽器剛給又收走，不能當成玩家又按了一次 Esc（會把選單重新打開）。
   假瀏覽器照 Chrome 的規則：玩家按 Esc 離開鎖定後，要有玩家動作才肯再鎖；視窗模式下，鎖著的時候連「放開 Esc」都會解除。 */
import test from 'node:test'
import assert from 'node:assert/strict'

const flush = () => new Promise((r) => setImmediate(r))
async function open({ refuse = false } = {}) {
  const on = {}, listen = (k, f) => (on[k] ||= []).push(f), send = (k, e = {}) => (on[k] || []).forEach((f) => f({ type: k, ...e }))
  const S = { at: 0, panel: true, menus: 0, notes: [], userLeft: false, gesture: false, asked: 0, keys: 0 }
  const canvas = {
    async requestPointerLock() {
      S.asked++
      await flush()
      if (refuse || (S.userLeft && !S.gesture)) throw Error('要有玩家動作')
      doc.pointerLockElement = canvas
      S.userLeft = false
      send('pointerlockchange')
    },
  }
  const doc = {
    pointerLockElement: null, hidden: false, body: {}, hasFocus: () => true, getElementById: () => null, addEventListener: listen,
    exitPointerLock() { doc.pointerLockElement = null; queueMicrotask(() => send('pointerlockchange')) },
  }
  const globals = { document: doc, window: { addEventListener: listen }, MutationObserver: class { observe() {} } }
  for (const k in globals) Object.defineProperty(globalThis, k, { value: globals[k], configurable: true, writable: true })
  const { mouseView } = await import('./mouse_view.mjs?t=' + Math.random())
  const view = mouseView(canvas, { blocked: () => S.panel, turn() {}, escape() { S.menus++; S.panel = true; view.sync() }, notify: (t) => S.notes.push(t), now: () => S.at })
  view.connect(() => {})
  const lose = () => { doc.pointerLockElement = null; S.userLeft = true; send('pointerlockchange') }   // 瀏覽器或玩家的 Esc 收走
  S.panel = false
  view.click({ isTrusted: true, button: 0 }); await flush(); await flush()
  return {
    S, view, lose, locked: () => doc.pointerLockElement === canvas, wait(ms) { S.at += ms },
    async press(code, act) { S.gesture = code !== 'Escape'; send('keydown', { code }); act?.(); await flush(); await flush(); if (code === 'Escape' && doc.pointerLockElement) lose(); send('keyup', { code }); S.gesture = false; await flush(); await flush() },
    close() { S.panel = false; view.sync() }, open() { S.panel = true; view.sync() },
  }
}

test('用 Esc 關面板：等 Esc 放開才要回鎖定，不會剛拿到就被放開 Esc 收走、把選單又打開', async () => {
  const g = await open(); assert.ok(g.locked())
  g.wait(5000); g.open(); await flush(); assert.ok(!g.locked())
  await g.press('Escape', () => g.close())
  assert.ok(g.locked()); assert.equal(g.S.menus, 0); assert.equal(g.S.notes.length, 0)
})
test('長按 Esc 離開全螢幕、關掉選單後瀏覽器不肯馬上再鎖：只提示一次，不重開選單；下一次按鍵就回來', async () => {
  const g = await open(); g.wait(5000)
  g.lose(); assert.equal(g.S.menus, 1)   // 玩家自己離開：照舊開選單
  g.wait(1500); await g.press('Escape', () => g.close())
  assert.ok(!g.locked()); assert.equal(g.S.menus, 1); assert.equal(g.S.notes.length, 1); assert.match(g.S.notes[0], /點一下場景/)
  await g.press('KeyW'); assert.ok(g.locked()); assert.equal(g.S.menus, 1)
})
test('剛要回來十毫秒就被收走：不算玩家按 Esc；過一會兒真的按 Esc 才開選單', async () => {
  const g = await open(); g.wait(5000); g.open(); await flush(); g.close(); await flush(); await flush(); assert.ok(g.locked())
  g.wait(10); g.lose(); assert.equal(g.S.menus, 0); assert.equal(g.S.notes.length, 1)
  await g.press('KeyD'); assert.ok(g.locked()); g.wait(3000); g.lose(); assert.equal(g.S.menus, 1)
})
test('從來不給鎖定的瀏覽器：不會每按一個鍵就再要一次、再提示一次；點場景照樣能出招', async () => {
  const g = await open({ refuse: true }); const asked = g.S.asked
  g.open(); g.close(); await flush(); await flush()
  for (const k of ['KeyW', 'KeyA', 'KeyS', 'KeyD']) await g.press(k)
  assert.ok(g.S.asked - asked <= 2, String(g.S.asked - asked)); assert.ok(g.S.notes.length <= 2, String(g.S.notes.length))
  assert.equal(g.view.click({ isTrusted: true, button: 0 }), false)
})

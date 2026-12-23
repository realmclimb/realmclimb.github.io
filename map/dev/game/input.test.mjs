import test from 'node:test'
import assert from 'node:assert/strict'
import { actions, createInput, keyName, fkey, guardFKeys, panelKey } from './input.mjs'
const input = () => createInput(null)
test('預設每個實體鍵只對應一個動作，含八格、滑鼠與方向鍵', () => {
  const p = input()
  for (const [id, , a, b] of actions) {
    assert.equal(p.action(a), id)
    if (b) assert.equal(p.action(b), id)
  }
  for (let i = 1; i <= 8; i++) assert.equal(p.action('Digit' + i), 'skill' + i)
  assert.equal(p.action('Mouse0'), 'attack')
  assert.equal(p.action('Mouse2'), 'guard')
  assert.equal(p.action('Space'), 'dodge')
  assert.equal(p.action('AltLeft'), 'jump')
  assert.equal(p.label('jump'), 'Alt')
  assert.equal(keyName('Mouse1'), '中鍵')
})
test('按住主副鍵時只觸發一次，兩鍵全放才結束', () => {
  const p = input(),
    log = []
  const off = p.onPress('forward', (id) => log.push(id))
  p.onRelease('forward', (id, cancel) => log.push(cancel ? '取消' : '放開'))
  p.press('KeyW')
  p.press('KeyW')
  p.press('ArrowUp')
  assert.ok(p.justPressed('forward'))
  p.endFrame()
  assert.ok(!p.justPressed('forward'))
  p.release('KeyW')
  assert.ok(p.isDown('forward'))
  p.release('ArrowUp')
  p.release('ArrowUp')
  off()
  p.press('KeyW')
  p.reset()
  assert.deepEqual(log, ['forward', '放開', '取消'])
  assert.ok(!p.isDown('forward') && !p.justPressed('forward'))
})
test('短按保留至幀末，改鍵取消未放開的按鍵', () => {
  const p = input()
  p.press('KeyQ')
  p.release('KeyQ')
  assert.ok(p.justPressed('journal') && !p.isDown('journal'))
  p.press('Mouse2')
  let cancel = false
  p.onRelease('guard', (_, v) => (cancel = v))
  p.bind('guard', 0, 'KeyH')
  assert.ok(cancel && !p.isDown('guard'))
  assert.equal(p.action('Mouse2'), undefined)
})
test('交換須明確確認，主副鍵都能交換、清除、讀回與還原', () => {
  const store = {
    getItem() {
      return this.data
    },
    setItem(k, v) {
      this.data = v
    },
  }
  const p = createInput(store)
  assert.deepEqual(p.bind('skill8', 1, 'KeyM'), { conflict: { id: 'map', slot: 0 } })
  assert.equal(p.action('KeyM'), 'map')
  p.bind('skill8', 1, 'KeyM', true)
  assert.equal(p.label('map'), '—')
  p.bind('skill8', 0, 'KeyF', true)
  assert.equal(p.label('interact'), '8')
  p.bind('skill8', 0, null)
  const q = createInput(store)
  assert.equal(q.label('skill8'), 'M')
  q.restore()
  assert.equal(createInput(store).label('skill8'), '8')
})
test('不可信或無法寫入的儲存空間仍可操作', () => {
  const p = createInput({
    getItem() {
      return '{"forward":["KeyQ","KeyQ"]}'
    },
    setItem() {
      throw Error()
    },
  })
  assert.equal(p.label('forward'), 'W')
  assert.equal(p.bind('guard', 1, 'KeyZ').saved, false)
  assert.equal(p.action('KeyZ'), 'guard')
  for (const invalid of ['Mouse4', '<b>', 'Unidentified', '']) assert.throws(() => p.bind('jump', 0, invalid))
})
test('試玩版快捷鍵與角色組合鍵', () => {
  const p = input()
  for (const [id, k] of Object.entries({
    back: 'S',
    char: 'C',
    skills: 'K',
    journal: 'Q',
    map: 'M',
    bag: 'I',
    equip: 'E',
    interact: 'F',
    heal: 'R',
    heavy: 'G',
    nextTarget: 'T',
    view: 'V',
  }))
    assert.equal(p.label(id), k)
  assert.equal(p.action('KeyC'), 'char')
  assert.equal(p.action('KeyS'), 'back')
})
test('已存鍵位的玩家：能力值仍是舊預設 Alt+S 就換成 C；C 已被自訂別的動作時保留', () => {
  const mem = v => ({ getItem: () => JSON.stringify(v), setItem() {} })
  const base = Object.fromEntries(actions.map(([id, , a, b]) => [id, [a, b || null]]))
  const a = createInput(mem({ ...base, char: ['Alt+KeyS', null] }))
  assert.equal(a.action('KeyC'), 'char')
  const b = createInput(mem({ ...base, char: ['Alt+KeyS', null], heavy: ['KeyC', null] }))
  assert.equal(b.action('Alt+KeyS'), 'char')
  assert.equal(b.action('KeyC'), 'heavy')
})
test('舊自訂鍵優先；被占用的新預設另找空鍵，清空的不復原', () => {
  const data = {
    char: ['KeyC', null],
    heavy: ['KeyF', null],
    nextTarget: ['KeyR', null],
    interact: ['KeyE', null],
    journal: ['KeyJ', null],
    heal: ['KeyQ', null],
    skill1: ['KeyV', 'KeyK'],
    skill2: ['KeyG', null],
    skill3: [null, null],
  }
  const p = createInput({ getItem: () => JSON.stringify(data) })
  assert.equal(p.action('KeyV'), 'skill1')
  assert.equal(p.action('KeyK'), 'skill1')
  assert.equal(p.action('KeyG'), 'skill2')
  assert.equal(p.action('KeyQ'), 'journal')
  assert.equal(p.action('KeyR'), 'heal')
  assert.equal(p.label('skill3'), '—')
  for (const id of ['skills', 'view', 'heavy']) assert.equal(p.action(p.code(id, 0)), id)
})

test('中鍵組合放開順序不誤觸鎖定、攻擊或格擋，設定仍可綁定中鍵', async t => {
  const { attachInput, input } = await import('./input.mjs')
  const canvas = new EventTarget(), events = []
  globalThis.window = canvas
  globalThis.document = new EventTarget()
  const menu = { open: false, captureMouse: code => events.push(code) }
  const off = attachInput(canvas, {
    menu, ready: () => true, clearDrag() {},
    freeLook: on => events.push(on), pointAct: () => events.push('invite'),
  })
  const hooks = ['lock', 'attack', 'guard'].map(id => input.onPress(id, () => events.push(id)))
  t.after(() => {
    off()
    hooks.forEach(unsub => unsub())
    delete globalThis.window
    delete globalThis.document
  })
  function mouse(...keys) {
    events.length = 0
    for (const k of keys) {
      const type = k[0] === '+' ? 'mousedown' : 'mouseup'
      canvas.dispatchEvent(Object.assign(new Event(type), { button: Number(k[1]) }))
    }
    return events
  }
  assert.deepEqual(mouse('+1', '+0', '-0', '-1'), [true, false])
  assert.deepEqual(mouse('+1', '+0', '-1', '-0'), [true, false])
  assert.deepEqual(mouse('+1', '+2', '-2', '-1'), ['invite'])
  assert.deepEqual(mouse('+1', '+2', '-1', '-2'), ['invite'])
  assert.deepEqual(mouse('+1', '-1', '+2', '-2', '+0', '-0'), ['lock', 'guard', 'attack'])
  menu.open = true
  assert.deepEqual(mouse('+1', '-1'), ['Mouse1'])
})

test('已攔截的 Ctrl+S 不觸發後退，自訂 Ctrl 及單按 S 仍有效', async t => {
  const { attachInput, input } = await import('./input.mjs')
  const canvas = new EventTarget()
  globalThis.window = canvas
  globalThis.document = new EventTarget()
  const off = attachInput(canvas, { menu: { open: false }, ready: () => true, devKey: () => false, clearDrag() {} })
  const prev = input.code('guard', 1)
  t.after(() => {
    off()
    input.bind('guard', 1, prev)
    delete globalThis.window
    delete globalThis.document
  })
  input.bind('guard', 1, 'ControlLeft')
  function press(code, ctrlKey) {
    const e = Object.assign(new Event('keydown', { cancelable: true }), { code, ctrlKey })
    if (code === 'KeyS' && ctrlKey) e.preventDefault()
    canvas.dispatchEvent(e)
  }
  press('ControlLeft', true)
  assert.ok(input.isDown('guard'))
  press('KeyS', true)
  assert.ok(!input.isDown('back'))
  canvas.dispatchEvent(Object.assign(new Event('keyup'), { code: 'ControlLeft' }))
  press('KeyS', false)
  assert.ok(input.isDown('back'))
})

// 12-20 製作人：快捷列上排 F1～F12，遊戲內按 F 鍵不交給瀏覽器
test('快捷列上排預設 F1～F12，對應 skill9～skill20', () => {
  const p = input()
  for (let i = 1; i <= 12; i++) assert.equal(p.action('F' + i), 'skill' + (i + 8))
  assert.equal(p.label('skill20'), 'F12')
})
test('舊存檔沒有上排：補上預設 F 鍵，已被自訂給別的動作的 F 鍵留空，其他自訂不動', () => {
  const old = Object.fromEntries(actions.filter(([id]) => !/^skill(9|1\d|20)$/.test(id)).map(([id, , a, b]) => [id, [a, b || null]]))
  old.map = ['F5', null]
  old.skill1 = ['KeyZ', null]
  const store = { d: { rc_input_v1: JSON.stringify(old) }, getItem(k) { return this.d[k] ?? null }, setItem(k, v) { this.d[k] = v } }
  const p = createInput(store)
  assert.equal(p.action('F5'), 'map')
  assert.equal(p.label('skill13'), '—')
  assert.equal(p.action('F1'), 'skill9')
  assert.equal(p.action('KeyZ'), 'skill1')
  assert.equal(p.action('KeyW'), 'forward')
})
test('F1～F12（含組合鍵）按下與放開都取消瀏覽器預設動作，其他鍵不擋', () => {
  const t = new EventTarget()
  const off = guardFKeys(t)
  const fire = (type, code, extra = {}) => {
    const e = Object.assign(new Event(type, { cancelable: true }), { code, ...extra })
    t.dispatchEvent(e)
    return e.defaultPrevented
  }
  for (let i = 1; i <= 12; i++) {
    assert.ok(fire('keydown', 'F' + i))
    assert.ok(fire('keyup', 'F' + i))
  }
  assert.ok(fire('keydown', 'F5', { ctrlKey: true }))
  assert.ok(!fire('keydown', 'KeyF'))
  assert.ok(!fire('keydown', 'F13'))
  assert.ok(!fkey('Digit1'))
  off()
  assert.ok(!fire('keydown', 'F5'))
})
test('被擋下的 F 鍵仍可打開綁在 F 鍵上的面板', () => {
  assert.equal(panelKey({ type: 'keydown', code: 'F2', defaultPrevented: true, target: null }), 'F2')
  assert.equal(panelKey({ type: 'keydown', code: 'KeyM', defaultPrevented: true, target: null }), null)
})
test('網頁沒有焦點時點回畫面：那一下只拿回焦點，不攻擊', async t => {
  const { attachInput, input } = await import('./input.mjs')
  const canvas = new EventTarget(), events = []
  globalThis.window = canvas
  let focused = false
  globalThis.document = Object.assign(new EventTarget(), { hasFocus: () => focused })
  const off = attachInput(canvas, { menu: { open: false }, ready: () => true, clearDrag() {} })
  const unsub = input.onPress('attack', () => events.push('attack'))
  t.after(() => {
    off()
    unsub()
    delete globalThis.window
    delete globalThis.document
  })
  const click = () => {
    canvas.dispatchEvent(Object.assign(new Event('mousedown', { cancelable: true }), { button: 0 }))
    canvas.dispatchEvent(Object.assign(new Event('mouseup'), { button: 0 }))
  }
  const wait = ms => new Promise(r => setTimeout(r, ms))
  // 失焦時點下去：只拿回焦點；瀏覽器隨後送來 focus 事件也不會再吞下一下
  click()
  assert.deepEqual(events, [])
  focused = true
  canvas.dispatchEvent(new Event('focus'))
  click()
  assert.deepEqual(events, ['attack'])
  // 12-21 Astra 審 #305：切回遊戲（先收到 focus）後連點，只吞第一下，之後每下都出手
  events.length = 0
  canvas.dispatchEvent(new Event('blur'))
  await wait(30)
  canvas.dispatchEvent(new Event('focus'))
  for (let i = 0; i < 6; i++) {
    click()
    await wait(150)
  }
  assert.deepEqual(events, ['attack', 'attack', 'attack', 'attack', 'attack'])
  // 切回來後超過 0.25 秒才點：照常出手
  events.length = 0
  canvas.dispatchEvent(new Event('focus'))
  await wait(300)
  click()
  assert.deepEqual(events, ['attack'])
})
test('遊戲全螢幕：進入時鎖定 F1～F12 和 Esc（短按開選單、長按才離開），再按一次退出；不支援全螢幕時不動作', async () => {
  const { toggleGameFullscreen, BROWSER_F } = await import('./input.mjs')
  const calls = []
  const doc = {
    fullscreenEnabled: true, fullscreenElement: null,
    documentElement: { requestFullscreen: async (o) => { calls.push(['full', o.navigationUI]); doc.fullscreenElement = doc.documentElement } },
    exitFullscreen: async () => { calls.push(['exit']); doc.fullscreenElement = null },
  }
  const nav = { keyboard: { lock: async (k) => calls.push(['lock', k.length, k[0], k[11], k[12]]) } }
  assert.equal(await toggleGameFullscreen(doc, nav), true)
  assert.equal(await toggleGameFullscreen(doc, nav), false)
  assert.deepEqual(calls, [['full', 'hide'], ['lock', 13, 'F1', 'F12', 'Escape'], ['exit']])
  assert.equal(await toggleGameFullscreen({ fullscreenEnabled: false }, nav), false)
  // 12-21 Astra 審 #305：全螢幕成功但鍵盤鎖定失敗（Firefox、權限被拒）時仍回傳在全螢幕，鎖定狀態另記為 false
  globalThis.window = globalThis.window || undefined
  const w0 = globalThis.window
  globalThis.window = {}
  const doc2 = { ...doc, fullscreenElement: null }
  doc2.documentElement = { requestFullscreen: async () => { doc2.fullscreenElement = doc2.documentElement } }
  assert.equal(await toggleGameFullscreen(doc2, { keyboard: { lock: async () => { throw new Error('denied') } } }), true)
  assert.equal(globalThis.window.__rcKbLock, false)
  doc2.fullscreenElement = null
  assert.equal(await toggleGameFullscreen(doc2, nav), true)
  assert.equal(globalThis.window.__rcKbLock, true)
  globalThis.window = w0
  assert.deepEqual([...BROWSER_F].sort(), ['F1', 'F10', 'F11', 'F12', 'F3', 'F6', 'F7'])
})

test('遊戲選單另有副鍵 U：老玩家補一次，清掉就不再補，U 已有用途就不動', () => {
  const box = (data) => ({ data: JSON.stringify(data), getItem() { return this.data }, setItem(k, v) { this.data = v } })
  const saved = (menu, extra = {}) => box({ view: ['KeyV', null], menu, ...extra })
  assert.equal(input().action('KeyU'), 'menu')
  const s = saved(['Escape', null]), p = createInput(s)
  assert.deepEqual([p.action('Escape'), p.action('KeyU')], ['menu', 'menu'])
  p.bind('menu', 1, null)
  assert.equal(createInput(s).action('KeyU'), undefined)
  assert.equal(createInput(saved(['Escape', null], { bag: ['KeyU', null] })).action('KeyU'), 'bag')
})
test('提示框的鍵：被玩家改給別的動作時換下一個沒用到的', async () => {
  const { promptCode } = await import('./input.mjs')
  const p = input()
  assert.deepEqual(['ok', 'yes', 'no'].map((k) => promptCode(k, p)), ['Enter', 'KeyY', 'KeyN'])
  p.bind('bag', 1, 'KeyY'); p.bind('bag', 0, 'Enter')
  assert.deepEqual(['ok', 'yes'].map((k) => promptCode(k, p)), ['KeyJ', 'KeyJ'])
})
test('按住 Alt 放出滑鼠、放開回去而且不跳；短按照舊跳；Alt 組合鍵不放出滑鼠；失焦一定收回', async t => {
  const { attachInput, input, FREE_MS } = await import('./input.mjs')
  const canvas = new EventTarget(), log = []
  globalThis.window = canvas
  globalThis.document = Object.assign(new EventTarget(), { hasFocus: () => true, activeElement: null })
  const pointer = { connect() {}, click: () => false, free: (on) => { log.push(on ? '放出' : '收回'); return true } }
  const off = attachInput(canvas, { pointer, menu: { open: false }, ready: () => true, devKey: () => false, clearDrag() {} })
  const subs = [input.onPress('jump', () => log.push('跳')), input.onPress('forward', () => log.push('走')), input.onRelease('forward', () => log.push('停'))]
  t.after(() => { off(); subs.forEach((f) => f()); delete globalThis.window; delete globalThis.document })
  const key = (type, code, extra) => canvas.dispatchEvent(Object.assign(new Event(type, { cancelable: true }), { code, ...extra }))
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  key('keydown', 'AltLeft'); await wait(60); key('keyup', 'AltLeft'); await wait(FREE_MS + 40)
  assert.deepEqual(log.splice(0), ['跳'])
  key('keydown', 'KeyW')
  key('keydown', 'AltLeft'); await wait(FREE_MS + 40); key('keydown', 'AltLeft', { repeat: true }); key('keyup', 'AltLeft')
  assert.deepEqual(log.splice(0), ['走', '放出', '收回'])   // 走路的鍵一直按著，不會停
  key('keyup', 'KeyW'); log.length = 0
  key('keydown', 'AltLeft'); await wait(FREE_MS + 40); canvas.dispatchEvent(new Event('blur'))
  assert.deepEqual(log.splice(0), ['放出', '收回'])
})

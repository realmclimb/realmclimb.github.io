// 每個動作最多兩個實體鍵。名稱供戰鬥與任務模組共用，顯示文字不作索引。
export const actions = [
  ['forward', '前進', 'KeyW', 'ArrowUp'],
  ['back', '後退', 'KeyS', 'ArrowDown'],
  ['left', '向左', 'KeyA', 'ArrowLeft'],
  ['right', '向右', 'KeyD', 'ArrowRight'],
  ['sprint', '衝刺', 'ShiftLeft', 'ShiftRight'],
  ['jump', '跳躍', 'AltLeft', 'AltRight'],
  ['dodge', '翻滾／閃避', 'Space'],
  ['attack', '普通攻擊／按住蓄力', 'Mouse0'],
  ['heavy', '直接重擊／按住蓄力', 'KeyG'],
  ['guard', '格擋', 'Mouse2'],
  ['lock', '鎖定／解除目標', 'Tab', 'Mouse1'],
  ['nextTarget', '下一個目標', 'KeyT'],
  ['interact', '互動／攀繩', 'KeyF'],
  ['map', '大地圖', 'KeyM'],
  ['journal', '任務日誌', 'KeyQ'],
  // 12-17 製作人：Alt+S、Ctrl+S 都會被瀏覽器拿去（存檔／下載網頁），測試玩家按了打不開能力值 → 預設改回 C（MMO 常見的角色鍵）
  ['char', '能力值／分配點數', 'KeyC'],
  ['bag', '背包', 'KeyI'],
  ['heal', '使用回復道具', 'KeyR'],
  ['skills', '技能窗', 'KeyK'],
  ['equip', '當前裝備', 'KeyE'],
  ['swap', '切換武器', 'KeyX'],
  ['party', '隊伍／攻略團', 'KeyP'],
  ['friends', '好友', 'KeyO'],
  ['view', '第一／第三人稱', 'KeyV'],
  // 12-22 製作人：全螢幕時 Esc 在不支援鍵盤鎖定的瀏覽器會離開全螢幕，另給一個開選單的鍵
  ['menu', '遊戲選單', 'Escape', 'KeyU'],
  // 12-20 製作人：改名「快捷列」。下排 1～8（skill1～8），上排 F1～F12（skill9～20），兩排都能放技能和道具
  ...Array.from({ length: 8 }, (_, i) => ['skill' + (i + 1), '快捷列下排第 ' + (i + 1) + ' 格', 'Digit' + (i + 1)]),
  ...Array.from({ length: 12 }, (_, i) => ['skill' + (i + 9), '快捷列上排第 ' + (i + 1) + ' 格', 'F' + (i + 1)]),
]
export const HOTBAR = 20
// 12-20 製作人：在遊戲裡按 F1～F12 不能觸發瀏覽器功能（F5 重新整理、F11 全螢幕、F12 開發者工具、F1 說明、F3 尋找、F7 鍵盤瀏覽、F10 選單）。
// 頁面有焦點時一律取消預設動作（含 Ctrl／Shift 組合），按下和放開都擋；遊戲自己的處理照常收到事件。
export const fkey = (code) => /^F([1-9]|1[0-2])$/.test(code || '')
export function guardFKeys(target = globalThis) {
  const stop = (e) => {
    if (fkey(e.code)) e.preventDefault()
  }
  const opt = { capture: true }
  target?.addEventListener?.('keydown', stop, opt)
  target?.addEventListener?.('keyup', stop, opt)
  return () => {
    target?.removeEventListener?.('keydown', stop, opt)
    target?.removeEventListener?.('keyup', stop, opt)
  }
}
// 12-20 製作人用 Chrome 實測：一般視窗下 F5 擋得住，但 F1、F3、F6、F7、F10、F11、F12 還是會跳出瀏覽器的說明、尋找、網址列、
// 鍵盤瀏覽、全螢幕、開發者工具；遊戲全螢幕＋鍵盤鎖定時 F1～F12 全部歸遊戲（Edge 同核心；Firefox 沒有鍵盤鎖定）。
// 上排預設照樣用 F1～F12：快捷列旁放「全螢幕」鈕，一般視窗按到這幾個鍵時提示一次
export const BROWSER_F = new Set(['F1', 'F3', 'F6', 'F7', 'F10', 'F11', 'F12'])
// 12-22 製作人：全螢幕時按 Esc 是開選單，不是離開全螢幕。鎖住 Esc 之後，要長按 Esc 才會離開
const LOCKED = [...Array.from({ length: 12 }, (_, i) => 'F' + (i + 1)), 'Escape']
// 回傳是否在遊戲全螢幕；F 鍵是否真的鎖住另記在 window.__rcKbLock（Firefox、權限被拒時全螢幕成功但鎖不住）
export async function toggleGameFullscreen(doc = globalThis.document, nav = globalThis.navigator) {
  const setLock = (v) => {
    if (globalThis.window) globalThis.window.__rcKbLock = v
  }
  if (!doc?.fullscreenEnabled) return false
  try {
    if (doc.fullscreenElement) {
      await doc.exitFullscreen()
      setLock(false)
      return false
    }
    await doc.documentElement.requestFullscreen({ navigationUI: 'hide' })
  } catch {
    setLock(false)
    return !!doc.fullscreenElement
  }
  let locked = false
  try {
    if (nav?.keyboard?.lock) {
      await nav.keyboard.lock(LOCKED)
      locked = true
    }
  } catch {}
  setLock(locked)
  fullNote?.(locked)
  return true
}
let fullNote = null // attachInput 接上：進全螢幕時說一次怎麼開選單、怎麼離開
if (globalThis.window) {
  globalThis.window.__rcFull = () => toggleGameFullscreen()
  globalThis.document?.addEventListener?.('fullscreenchange', () => {
    if (!globalThis.document.fullscreenElement) {
      globalThis.navigator?.keyboard?.unlock?.()
      globalThis.window.__rcKbLock = false
    }
  })
}
const names = {
  Mouse0: '左鍵',
  Mouse1: '中鍵',
  Mouse2: '右鍵',
  Space: '空白',
  Escape: 'Esc',
  ShiftLeft: 'Shift',
  ShiftRight: '右Shift',
  AltLeft: 'Alt',
  AltRight: '右Alt',
  ControlLeft: 'Ctrl',
  ControlRight: '右Ctrl',
  ArrowUp: '↑',
  ArrowDown: '↓',
  ArrowLeft: '←',
  ArrowRight: '→',
  Backquote: '`',
  Minus: '-',
  Equal: '=',
  BracketLeft: '[',
  BracketRight: ']',
  Slash: '/',
  Backslash: '\\',
  Quote: "'",
  Semicolon: ';',
  Comma: ',',
  Period: '.',
  Backspace: '⌫',
  Delete: 'Del',
  Enter: 'Enter',
  PageUp: 'PgUp',
  PageDown: 'PgDn',
  CapsLock: 'Caps',
}
export function keyName(code) {
  if (code?.startsWith('Alt+')) return 'Alt+' + keyName(code.slice(4))
  return !code
    ? '—'
    : Object.hasOwn(names, code)
      ? names[code]
      : code.replace(/^(Key|Digit)/, '').replace(/^Numpad/, 'Num')
}
export const valid = (c) =>
  typeof c === 'string' &&
  c !== 'Unidentified' &&
  !c.startsWith('Meta') &&
  (/^Alt\+Key[A-Z]$/.test(c) ||
    (c.startsWith('Mouse') ? /^Mouse[012]$/.test(c) : /^[A-Z][A-Za-z0-9]{0,30}$/.test(c)))
const storageKey = 'rc_input_v1'
const ids = actions.map((a) => a[0])
// 舊版儲存整張表。只遷移仍等於舊預設的格子，保留自訂副鍵和刻意清空的格子。
function migrate(data) {
  if (!data || Object.hasOwn(data, 'view')) return data
  const old = {
    heavy: 'KeyF',
    nextTarget: 'KeyR',
    interact: 'KeyE',
    journal: 'KeyJ',
    char: 'KeyC',
    heal: 'KeyQ',
  }
  const result = Object.create(null),
    used = new Set(),
    defaults = []
  for (const [id, , a, b] of actions) {
    const pair = data[id]
    if (pair && (!Array.isArray(pair) || pair.length !== 2)) throw Error('鍵位格式錯誤')
    result[id] = [null, null]
    for (let i = 0; i < 2; i++) {
      const key = i ? b || null : a
      const prev = i ? key : old[id] || key
      if (!pair || pair[i] === prev) {
        if (key) defaults.push([id, i, key, prev])
      } else {
        result[id][i] = pair[i]
        used.add(pair[i])
      }
    }
  }
  const conflicts = []
  for (const [id, i, key, prev] of defaults) {
    if (used.has(key)) conflicts.push([id, i, prev])
    else {
      result[id][i] = key
      used.add(key)
    }
  }
  for (const [id, i, prev] of conflicts) {
    const free = [
      prev,
      'KeyJ',
      'KeyC',
      'KeyH',
      'KeyB',
      'KeyN',
      'KeyL',
      'KeyP',
      'KeyU',
      'KeyY',
      'KeyZ',
      'KeyX',
      'KeyO',
    ].find((k) => !used.has(k))
    if (free) {
      result[id][i] = free
      used.add(free)
    }
  }
  return result
}
// 12-20 存檔裡沒有的動作（例如新增的快捷列上排 F1～F12）補上預設鍵；預設鍵已被玩家自訂給別的動作就先空著，其他自訂全部保留
function fill(data) {
  if (!data) return data
  const used = new Set()
  for (const id in data) if (Array.isArray(data[id])) for (const c of data[id]) if (c) used.add(c)
  let out = data
  for (const [id, , a, b] of actions) {
    if (Object.hasOwn(data, id)) continue
    if (out === data) out = { ...data }
    out[id] = [a, b || null].map((c) => (c && !used.has(c) ? (used.add(c), c) : null))
  }
  return out
}
// 已存過鍵位的玩家：能力值還是舊預設 Alt+S 就換成 C（C 已被自訂給別的動作時保留原設定）
function charKey(data) {
  if (!data || !Array.isArray(data.char) || data.char[0] !== 'Alt+KeyS') return data
  for (const id in data) if (Array.isArray(data[id]) && data[id].includes('KeyC')) return data
  return { ...data, char: ['KeyC', data.char[1]] }
}
// 已存過鍵位的玩家：遊戲選單補上副鍵 U（只補一次，之後清掉就不再補；U 已給別的動作用就不動）
function menuKey(data) {
  if (!data || data.u || !Array.isArray(data.menu) || data.menu[1]) return data
  for (const id in data) if (Array.isArray(data[id]) && data[id].includes('KeyU')) return data
  return { ...data, menu: [data.menu[0], 'KeyU'] }
}
export function createInput(storage) {
  const bindings = Object.create(null),
    labels = Object.create(null),
    owners = new Map(),
    held = new Set(),
    down = new Set(),
    pressed = new Set()
  const hooks = { press: new Map(), release: new Map() },
    changes = new Set()
  function listen(map, id, fn) {
    if (!ids.includes(id)) throw Error('未知動作 ' + id)
    if (!map.has(id)) map.set(id, new Set())
    const list = map.get(id)
    list.add(fn)
    return () => list.delete(fn)
  }
  function emit(map, id, cancel = false) {
    const list = map.get(id)
    if (list) for (const fn of list) fn(id, cancel)
  }
  function install(data) {
    owners.clear()
    for (const [id, name, primary, secondary] of actions) {
      const pair = data ? data[id] : [primary, secondary || null]
      if (!Array.isArray(pair) || pair.length !== 2) throw Error('鍵位格式錯誤')
      for (let slot = 0; slot < 2; slot++) {
        const code = pair[slot]
        if (code === null) continue
        if (!valid(code) || owners.has(code)) throw Error('無效或重複的按鍵')
        owners.set(code, { id, slot })
      }
      bindings[id] = pair
      labels[id] = keyName(pair[0] || pair[1])
    }
  }
  try {
    install(menuKey(fill(charKey(migrate(JSON.parse(storage?.getItem(storageKey) || 'null'))))))
  } catch {
    install(null)
  }
  function reset() {
    held.clear()
    pressed.clear()
    for (const id of down) {
      down.delete(id)
      emit(hooks.release, id, true)
    }
  }
  function save() {
    install(bindings)
    let saved = true
    try {
      if (!storage) saved = false
      else storage.setItem(storageKey, JSON.stringify({ ...bindings, u: 1 }))
    } catch {
      saved = false
    }
    for (const fn of changes) fn()
    return { saved }
  }
  function bind(id, slot, code, swap = false) {
    const pair = bindings[id]
    if (!pair || (slot !== 0 && slot !== 1) || (code !== null && !valid(code))) throw Error('無效鍵位')
    const owner = owners.get(code)
    if (owner && (owner.id !== id || owner.slot !== slot) && !swap) return { conflict: { ...owner } }
    reset()
    if (owner) bindings[owner.id][owner.slot] = pair[slot]
    pair[slot] = code
    return save()
  }
  function press(code) {
    const id = owners.get(code)?.id
    if (!id || held.has(code)) return
    held.add(code)
    if (down.has(id)) return
    down.add(id)
    pressed.add(id)
    emit(hooks.press, id)
  }
  function release(code) {
    if (!held.delete(code)) return
    const id = owners.get(code).id,
      p = bindings[id]
    if (!held.has(p[0]) && !held.has(p[1])) {
      down.delete(id)
      emit(hooks.release, id)
    }
  }
  return {
    bind,
    panelKey,
    press,
    release,
    reset,
    restore() {
      reset()
      install(null)
      return save()
    },
    code: (id, slot) => bindings[id][slot],
    action: (code) => owners.get(code)?.id,
    label: (id) => labels[id],
    isDown: (id) => down.has(id),
    justPressed: (id) => pressed.has(id),
    endFrame() {
      if (pressed.size) pressed.clear()
    },
    onPress: (id, fn) => listen(hooks.press, id, fn),
    onRelease: (id, fn) => listen(hooks.release, id, fn),
    onChange(fn) {
      changes.add(fn)
      return () => changes.delete(fn)
    },
  }
}
let store
try {
  store = globalThis.localStorage
} catch {}
export const input = createInput(store)
guardFKeys(globalThis.window)
export const { isDown, justPressed, onPress, onRelease, label } = input

const editing = (el) => el?.isContentEditable || el?.matches?.('input,textarea,select,[role=textbox]')
// 組字起訖有些瀏覽器只送 229。一般 Esc 仍可從隊伍名稱欄退出。
export function panelKey(e) {
  // F1～F12 的預設動作一律被 guardFKeys 取消，不能因此當成「別人已處理」
  if ((e.defaultPrevented && !fkey(e.code)) || e.isComposing || e.keyCode === 229 || e.ctrlKey || e.metaKey) return null
  if (e.code === 'Escape') return e.code
  if (editing(e.target) || globalThis.RC_TYPING) return null
  // 和開窗一致（Codex #207）：只有 Alt 組合鍵真的有綁定才用組合鍵，否則退回單鍵（預設 P／K 時按住 Alt 也能同鍵關）
  const chord = 'Alt+' + e.code
  return e.altKey && !e.code.startsWith('Alt') && input.action(chord) ? chord : e.code
}
// ---------- 提示框的按鍵 ----------
// 滑鼠被遊戲鎖住時，教學卡、新版提示、隊伍邀請、重試鈕都要能用鍵盤按。按鈕標 data-rckey：
//   ok＝知道了（Enter）、yes＝同意（Y）、no＝稍後／婉拒（N）。鍵被玩家改給別的動作時自動換下一個沒用到的。
// 同時有好幾張卡時，一個鍵只屬於最上面那張，也只有它顯示按鍵。
// touchControls 在檔尾宣告，執行時才讀
const PROMPT = { ok: ['Enter', 'KeyY', 'KeyJ'], yes: ['KeyY', 'KeyJ', 'KeyH'], no: ['KeyN', 'KeyB', 'KeyL'] }
const ORDER = ['#rcPartyInv', '#rcNewVer', '.rc-tut', '#mpHud']
export const promptCode = (kind, pad = input) => PROMPT[kind].find((c) => !pad.action(c)) || null
const shown = (b) => !b.disabled && !!b.getClientRects().length && getComputedStyle(b).visibility === 'visible'
function promptButtons() {
  const out = {}
  const rank = (b) => { const i = ORDER.findIndex((s) => b.closest(s)); return i < 0 ? ORDER.length : i }
  const all = [...document.querySelectorAll('[data-rckey]')]
  for (const b of all.filter(shown).sort((a, b) => rank(a) - rank(b))) {
    const code = promptCode(b.dataset.rckey)
    if (code && !out[code]) out[code] = b
  }
  return { all, out }
}
// 卡片出現、換人、改鍵後呼叫：把按鍵寫在按鈕上
export function paintPrompts() {
  if (typeof document === 'undefined' || touchControls()) return
  const { all, out } = promptButtons()
  for (const b of all) {
    const code = Object.keys(out).find((c) => out[c] === b)
    let k = b.querySelector('kbd')
    if (!code) { k?.remove(); continue }
    if (!k) b.append((k = document.createElement('kbd')))
    if (k.textContent !== keyName(code)) k.textContent = keyName(code)
  }
}
export function pressPrompt(e) {
  if (e.repeat || e.defaultPrevented || e.isComposing || e.keyCode === 229 || e.altKey || e.ctrlKey || e.metaKey) return false
  if (editing(e.target) || editing(document.activeElement) || globalThis.RC_TYPING || globalThis.RC_MODAL) return false
  if (document.querySelector('dialog[open], #load:not(.out), body.ccm')) return false
  const code = e.code === 'NumpadEnter' ? 'Enter' : e.code
  if (!Object.values(PROMPT).some((c) => c.includes(code))) return false
  const b = promptButtons().out[code]
  if (!b) return false
  e.preventDefault()
  e.stopImmediatePropagation()
  b.click()
  paintPrompts()
  return true
}
if (globalThis.window?.addEventListener && globalThis.document?.querySelectorAll) {
  globalThis.window.addEventListener('keydown', pressPrompt, true)
  input.onChange(paintPrompts)
}
export const FREE_MS = 250
export function attachInput(canvas, { menu, ready, devKey, clearDrag, dragAttack, pointer, freeLook, pointAct }) {
  const controller = new AbortController(),
    opts = { capture: true, signal: controller.signal }
  let attackButton = null,
    x = 0,
    y = 0,
    // 12-17 製作人：按住滾輪＋左鍵轉視角（看得到臉）。中鍵改成放開才送出（鎖定目標），按住期間再按左鍵就進入轉視角，不出招也不鎖定。
    mid = false,
    midUsed = false,
    looking = false
  // Alt 是組合鍵前綴。短按放開才送跳躍，組合成功後吞掉對應鍵的放開事件。
  const alts = new Set(),
    chords = new Map()
  let altUsed = false,
    freeTimer = 0,
    freed = false
  // 12-22 製作人：滑鼠被遊戲鎖住時按不到提示框 → 按住 Alt 0.25 秒放出滑鼠，放開就回去。短按照舊是跳
  function holdFree() {
    clearTimeout(freeTimer)
    freeTimer = setTimeout(() => {
      if (!alts.size || altUsed || menu.open || globalThis.RC_MODAL) return
      if (pointer?.free?.(true)) altUsed = freed = true
    }, FREE_MS)
  }
  function endFree() {
    clearTimeout(freeTimer)
    if (freed) {
      freed = false
      pointer?.free?.(false)
    }
  }
  function endLook() {
    if (!looking) return
    looking = false
    freeLook?.(false)
  }
  function reset() {
    mid = false
    endLook()
    endFree()
    alts.clear()
    chords.clear()
    altUsed = false
    attackButton = null
    input.reset()
    clearDrag()
  }
  function move(e) {
    if (
      !document.pointerLockElement &&
      attackButton &&
      (Math.abs(e.clientX - x) > 5 || Math.abs(e.clientY - y) > 5)
    ) {
      attackButton = null
      dragAttack()
    }
  }
  function keyboard(e) {
    const down = e.type === 'keydown',
      code = e.code
    // 即使 Ctrl 已自訂成遊戲鍵，被能力值提示攔下的 Ctrl+S 也不能同時後退。
    if (down && e.defaultPrevented && code === 'KeyS' && (e.ctrlKey || e.metaKey)) return
    if (!down) {
      if (chords.has(code)) {
        input.release(chords.get(code))
        chords.delete(code)
        return
      }
      if (alts.delete(code)) {
        e.preventDefault()
        if (!alts.size) endFree()
        if (!alts.size && !altUsed && !menu.open && ready() && !editing(e.target) && !globalThis.RC_MODAL) {
          input.press(code)
          input.release(code)
        }
        return
      }
      input.release(code)
    }
    if (menu.open) {
      if (menu.capture(code, e.repeat, down, e.altKey)) {
        e.preventDefault()
        e.stopImmediatePropagation()
      }
      return
    }
    if (!ready() || editing(e.target) || e.isComposing || e.keyCode === 229) return
    // 12-15 任務對話／日誌開著（globalThis.RC_MODAL）：放開照常處理，新的按下不送給遊戲（任務介面自己的捕捉監聽會處理）
    if (down && globalThis.RC_MODAL) return
    if (
      down &&
      (e.metaKey ||
        (e.ctrlKey &&
          !code.startsWith('Control') &&
          !input.action('ControlLeft') &&
          !input.action('ControlRight')))
    )
      return
    if (!down) return
    if (code.startsWith('Alt') && (!input.action(code) || input.action(code) === 'jump')) {
      e.preventDefault()
      if (!alts.size) {
        altUsed = false
        holdFree()
      }
      alts.add(code)
      return
    }
    const chord = 'Alt+' + code
    if (chords.has(code) || ((alts.size || e.altKey) && input.action(chord))) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (!e.repeat) {
        altUsed = true
        endFree()
        chords.set(code, chord)
        input.press(chord)
      }
      return
    }
    if (!e.repeat && devKey(code)) {
      e.preventDefault()
      return
    }
    if (input.action(code) || code === 'Space' || code.startsWith('Alt')) e.preventDefault()
    if (!e.repeat) input.press(code)
  }
  // 多鍵並按時 pointerdown 只送第一鍵，改用 mousedown/up 追蹤每一顆滑鼠鍵。
  // 12-20 製作人：網頁沒有焦點時（點到網址列、開發者工具、切到別的視窗）瀏覽器會先拿走 F 鍵。
  // 失焦超過 0.3 秒在畫面上方提示「點一下畫面，回到遊戲」；點回來的那一下只拿回焦點，不出招也不鎖滑鼠。
  let focusAt = -Infinity,
    refocusArmed = false,
    eatenAt = -Infinity,
    hintTimer = 0,
    hint = null
  if (typeof document !== 'undefined' && document.body) {
    hint = document.createElement('div')
    hint.id = 'rcRefocus'
    hint.hidden = true
    hint.setAttribute('role', 'status')
    hint.textContent = '點一下畫面，回到遊戲'
    document.body.append(hint)
  }
  // 一般視窗按到會被瀏覽器搶走的 F 鍵：提示一次（這次開遊戲內），6 秒後收起
  let fHint = null,
    fHintTimer = 0,
    fHintShown = false
  try {
    fHintShown = sessionStorage.getItem('rcFHint') === '1'
  } catch {}
  let fHintFullShown = false
  function browserF(e) {
    if (!BROWSER_F.has(e.code) || !ready()) return
    const full = !!document.fullscreenElement
    if (full && globalThis.window?.__rcKbLock) return
    if (full ? fHintFullShown : fHintShown) return
    if (full) fHintFullShown = true
    else {
      fHintShown = true
      try {
        sessionStorage.setItem('rcFHint', '1')
      } catch {}
    }
    say(
      full
        ? '這個瀏覽器在全螢幕下沒辦法鎖住 F 鍵（例如 Firefox，或沒有允許鍵盤鎖定），F1、F3、F6、F7、F10、F11、F12 仍可能被瀏覽器拿走；可以在設定的按鍵頁把這幾格改成別的鍵。'
        : 'F1、F3、F6、F7、F10、F11、F12 在一般視窗會被瀏覽器搶走。按快捷列右上的「⛶ 全螢幕」，F1～F12 就全部給遊戲用；也可以在設定的按鍵頁改鍵。',
    )
  }
  function say(text) {
    if (!fHint && document.body) {
      fHint = document.createElement('div')
      fHint.id = 'rcFHint'
      fHint.setAttribute('role', 'status')
      document.body.append(fHint)
    }
    if (!fHint) return
    fHint.textContent = text
    fHint.hidden = false
    clearTimeout(fHintTimer)
    fHintTimer = setTimeout(() => {
      if (fHint) fHint.hidden = true
    }, 6500)
  }
  fullNote = (locked) => {
    const other = [input.code('menu', 0), input.code('menu', 1)].find((c) => c && c !== 'Escape')
    say(
      locked
        ? '已進入全螢幕。按 Esc 開遊戲選單，長按 Esc 或再按一次全螢幕鈕離開。'
        : '已進入全螢幕。這個瀏覽器按 Esc 會離開全螢幕' + (other ? '，要開遊戲選單請按 ' + keyName(other) + '。' : '；可以在按鍵設定替「遊戲選單」指定另一個鍵。'),
    )
  }
  function focusLost() {
    clearTimeout(hintTimer)
    hintTimer = setTimeout(() => {
      if (hint && ready() && !document.hidden && document.hasFocus?.() === false) hint.hidden = false
    }, 300)
  }
  function hideRefocus() {
    clearTimeout(hintTimer)
    if (hint) hint.hidden = true
  }
  function focusBack() {
    hideRefocus()
    focusAt = performance.now()
    // 失焦時點下去那一下已經吞掉、隨後才收到 focus 事件：不再吞下一下
    refocusArmed = focusAt - eatenAt > 250
    eatenAt = -Infinity
  }
  // 12-21 Astra 審 #305：點回遊戲的那一下只吞一次（原本每吞一下又重算 0.25 秒，連點會一直打不出去）。
  // 快捷列也共用：切回來第一下點在快捷列上只拿回焦點，不會直接喝藥或施放
  function eatRefocusClick() {
    if (document.hasFocus?.() === false) {
      hideRefocus()
      eatenAt = performance.now()
      refocusArmed = false
      return true
    }
    if (refocusArmed && performance.now() - focusAt < 250) {
      refocusArmed = false
      hideRefocus()
      return true
    }
    refocusArmed = false
    return false
  }
  if (globalThis.window) globalThis.window.__rcRefocusEat = eatRefocusClick
  function mouse(e) {
    if (e.button > 2 || e.sourceCapabilities?.firesTouchEvents) return
    const code = 'Mouse' + e.button
    if (e.type === 'mousedown' && e.target === canvas && eatRefocusClick()) {
      e.preventDefault()
      return
    }
    if (e.type === 'mousedown' && globalThis.RC_MODAL) return
    if (e.type === 'mousedown' && menu.open) {
      if (menu.captureMouse(code, e.target)) e.preventDefault()
      return
    }
    if (freeLook && e.button === 1) {
      if (e.type === 'mousedown') {
        if (!ready() || e.target !== canvas || editing(document.activeElement)) return
        e.preventDefault()
        mid = true
        midUsed = false
        if (e.buttons & 1) {
          if (attackButton) attackButton = null
          input.release('Mouse0')
          midUsed = looking = true
          freeLook(true)
        }
        return
      }
      if (!mid) return
      mid = false
      // 左鍵先放只結束視角。中鍵放開時仍須記得這次已經使用過組合鍵。
      if (midUsed || menu.open || globalThis.RC_MODAL) return endLook()
      input.press(code)
      input.release(code)
      return
    }
    // 12-17 製作人：指著其他玩家按滾輪＋右鍵＝直接邀請組隊（不格擋）
    if (pointAct && e.button === 2 && mid) {
      if (e.type === 'mousedown') {
        e.preventDefault()
        midUsed = true
        input.release('Mouse2')
        const lock = document.pointerLockElement
        pointAct(lock ? innerWidth / 2 : e.clientX, lock ? innerHeight / 2 : e.clientY)
      }
      return
    }
    if (freeLook && e.button === 0 && (looking || (mid && e.type === 'mousedown'))) {
      if (e.type === 'mousedown') {
        e.preventDefault()
        midUsed = looking = true
        freeLook(true)
      } else endLook()
      return
    }
    if (e.type === 'mouseup') {
      if (code === attackButton) attackButton = null
      input.release(code)
      return
    }
    if (!ready() || e.target !== canvas || editing(document.activeElement)) return
    e.preventDefault()
    if (pointer?.click(e)) return
    if (input.action(code) === 'attack' && !input.isDown('attack')) {
      attackButton = code
      x = e.clientX
      y = e.clientY
    }
    input.press(code)
  }
  pointer?.connect(reset)
  window.addEventListener('mousemove', move, opts)
  for (const type of ['keydown', 'keyup']) window.addEventListener(type, keyboard, opts)
  window.addEventListener('keydown', browserF, opts)
  for (const type of ['mousedown', 'mouseup']) window.addEventListener(type, mouse, opts)
  window.addEventListener('blur', reset, { signal: controller.signal })
  window.addEventListener('blur', focusLost, { signal: controller.signal })
  window.addEventListener('focus', focusBack, { signal: controller.signal })
  document.addEventListener('visibilitychange', reset, opts)
  document.addEventListener(
    'focusin',
    (e) => {
      if (editing(e.target)) reset()
    },
    opts,
  )
  canvas.addEventListener('pointercancel', reset, opts)
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), opts)
  return () => {
    controller.abort()
    clearTimeout(hintTimer)
    clearTimeout(fHintTimer)
    clearTimeout(freeTimer)
    fullNote = null
    hint?.remove()
    fHint?.remove()
    if (globalThis.window?.__rcRefocusEat === eatRefocusClick) delete globalThis.window.__rcRefocusEat
    reset()
  }
}

// 鐵匠鋪的換裝提示與選單入口使用相同的裝置判斷。
export const touchControls = () => typeof window !== 'undefined' && ('ontouchstart' in window || (navigator.maxTouchPoints || 0) > 0) && !(window.matchMedia && window.matchMedia('(pointer: fine)').matches)

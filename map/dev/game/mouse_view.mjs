// 滑鼠捕捉只由玩家在場景內第一次點擊啟用。退出面板時若瀏覽器要求新的手勢，下次點擊再試。
export const mouse = { sensitivity: 1, invert: false }
try {
  const n = Number(localStorage.getItem('rc_mouse_sensitivity'))
  if (n >= 0.2 && n <= 3) mouse.sensitivity = n
  mouse.invert = localStorage.getItem('rc_mouse_invert') === '1'
} catch {}
export function saveMouse() {
  try {
    localStorage.setItem('rc_mouse_sensitivity', String(mouse.sensitivity))
    localStorage.setItem('rc_mouse_invert', mouse.invert ? '1' : '0')
  } catch {}
}

export function mouseView(canvas, { blocked, turn, escape, notify, now = () => performance.now() }) {
  let enabled = false,
    pending = false,
    releasing = false,
    active = false
  let reset,
    suspended = false,
    fallback = false,
    loose = false, // 按住 Alt 暫時放出滑鼠
    kept = false
  let esc = false, // Esc 還按著
    want = false, // 等 Esc 放開再要
    by = '', // 這次是誰要的：click 玩家點場景、auto 關掉面板後自己要回來、key 上次沒要到，趁玩家按鍵再要一次
    again = false,
    since = -Infinity
  // 沒要到。只說怎麼回來，不能當成玩家按了 Esc（12-22 Astra：長按 Esc 離開全螢幕後，關掉的選單會自己再打開）
  function missed() {
    if (by === 'click') fallback = true
    again = by === 'auto' // 瀏覽器要有玩家動作才肯再鎖：下一次按鍵再要一次，只試一次
    if (by !== 'key' && !blocked()) notify('點一下場景重新控制視角，或按住拖曳轉向')
  }
  function failed() {
    if (!pending) return
    pending = false
    missed()
  }
  function request(who = 'auto') {
    if (!enabled || loose || pending || releasing || blocked() || document.pointerLockElement || !document.hasFocus())
      return
    // 視窗模式下，鎖著的時候連「放開 Esc」都會被瀏覽器當成要離開。用 Esc 關掉面板時，等它放開再鎖
    if (esc) {
      want = true
      return
    }
    by = who
    again = false
    pending = true
    try {
      canvas.requestPointerLock()?.catch(failed)
    } catch {
      failed()
    }
  }
  function sync() {
    const pause = blocked()
    if (pause) {
      if (!suspended) reset()
      if (document.pointerLockElement === canvas && !releasing) {
        releasing = true
        document.exitPointerLock()
      }
    } else if (suspended) request()
    suspended = pause
  }
  function connect(clear) {
    reset = clear
    const key = (e) => {
      if (e.code === 'Escape') {
        esc = e.type === 'keydown'
        if (!esc && want) {
          want = false
          request()
        }
      } else if (again && e.type === 'keydown' && !e.repeat) request('key')
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('keyup', key, true)
    window.addEventListener('blur', () => {
      esc = want = false
    })
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas || suspended || releasing) return
      turn(e.movementX * mouse.sensitivity, e.movementY * mouse.sensitivity * (mouse.invert ? -1 : 1))
    })
    document.addEventListener('pointerlockerror', failed)
    document.addEventListener('pointerlockchange', () => {
      const asked = pending
      pending = false
      if (document.pointerLockElement === canvas) {
        active = true
        fallback = false
        since = now()
        sync()
        return
      }
      // 快速切換時，鎖定與釋放兩個事件可能都在已釋放後才送達。
      if (!active && !releasing) {
        if (asked) missed()
        return
      }
      active = false
      // 只是暫時放出滑鼠：移動中的按鍵不能跟著放開
      if (!kept) reset()
      kept = false
      if (releasing) {
        releasing = false
        if (!blocked()) request()
      } else if (document.hasFocus() && !document.hidden) {
        // 剛鎖住就被收走是瀏覽器做的，玩家按不了這麼快。其餘是玩家按了 Esc：瀏覽器可能先吃掉，沒有送 keydown。
        if (now() - since < 400) missed()
        else if (!blocked()) escape()
      }
    })
    const observer = new MutationObserver(sync)
    // 帳號／存檔確認視窗由多人模組直接掛到 body。
    observer.observe(document.body, { childList: true })
    for (const id of ['mm', 'rcSettings', 'chPanel', 'skWin']) {
      const el = document.getElementById(id)
      if (el) observer.observe(el, { attributes: true, attributeFilter: ['open', 'hidden', 'class'] })
    }
  }
  // on＝放出滑鼠去點提示框；放開後自動回到轉視角。原本沒有鎖住滑鼠就不動作
  function free(on) {
    if (on) {
      if (loose || blocked() || releasing || document.pointerLockElement !== canvas) return false
      loose = kept = releasing = true
      document.exitPointerLock()
      return true
    }
    if (!loose) return false
    loose = false
    request()
    return true
  }
  return {
    connect,
    sync,
    free,
    click(e) {
      if (loose || blocked()) return true
      if (document.pointerLockElement === canvas || !canvas.requestPointerLock || !e.isTrusted) return false
      enabled = true
      request('click')
      // 首次點擊只進入視角模式，避免誤觸技能。拒絕鎖定時仍可操作。
      return !fallback && pending && e.button === 0
    },
  }
}

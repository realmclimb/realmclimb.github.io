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

export function mouseView(canvas, { blocked, turn, escape, notify }) {
  let enabled = false,
    pending = false,
    releasing = false,
    active = false
  let reset,
    suspended = false,
    fallback = false,
    loose = false, // 按住 Alt 暫時放出滑鼠
    kept = false
  function failed() {
    if (!pending) return
    pending = false
    fallback = true
    if (!blocked()) notify('點一下場景重新控制視角，或按住拖曳轉向')
  }
  function request() {
    if (!enabled || loose || pending || releasing || blocked() || document.pointerLockElement || !document.hasFocus())
      return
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
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas || suspended || releasing) return
      turn(e.movementX * mouse.sensitivity, e.movementY * mouse.sensitivity * (mouse.invert ? -1 : 1))
    })
    document.addEventListener('pointerlockerror', failed)
    document.addEventListener('pointerlockchange', () => {
      pending = false
      if (document.pointerLockElement === canvas) {
        active = true
        fallback = false
        sync()
        return
      }
      // 快速切換時，鎖定與釋放兩個事件可能都在已釋放後才送達。
      if (!active && !releasing) return
      active = false
      // 只是暫時放出滑鼠：移動中的按鍵不能跟著放開
      if (!kept) reset()
      kept = false
      if (releasing) {
        releasing = false
        if (!blocked()) request()
      } else if (document.hasFocus() && !document.hidden && !blocked()) {
        // 瀏覽器可能先吃掉 Esc，沒有送 keydown。
        escape()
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
      request()
      // 首次點擊只進入視角模式，避免誤觸技能。拒絕鎖定時仍可操作。
      return !fallback && pending && e.button === 0
    },
  }
}

/* 新版提示：每 10 分鐘看一次 version.json（stamp.py 產生、伺服器不快取），和這一頁的版本不同就提醒重新整理。
   只提醒，不自動重整；戰鬥、演出、開面板、創角、載入時先收起來。讀不到（離線、檔案不在）就當沒事，下次再看。 */
export const EVERY = 600000, CONFIRM = 30000, SNOOZE = 1800000
const ID = /^[0-9a-f]{12}$/

export function createVersionWatch({ build, read, now = Date.now, busy, show }) {
  let next = now() + EVERY, seen = '', fresh = '', quiet = 0, reading = false, on = false
  /* 每幾秒呼叫一次。看到不同版本後隔 30 秒再確認一次，避開部署途中新舊伺服器輪流回答 */
  async function step() {
    const t = now(), want = !!fresh && t >= quiet && !busy()
    if (want !== on) show(on = want)
    if (reading || t < next || !ID.test(build)) return
    reading = true; next = t + EVERY
    try {
      const id = (await read())?.build
      if (!ID.test(id) || id === build) seen = fresh = ''
      else if (id === seen) fresh = id
      else { seen = id; next = now() + CONFIRM }
    } catch {} finally { reading = false }
  }
  return { step, later() { quiet = now() + SNOOZE; show(on = false) }, get fresh() { return fresh } }
}

export function mountVersionWatch() {
  const build = document.querySelector('meta[name="rc-build"]')?.content || ''
  let card
  const watch = createVersionWatch({
    build,
    read: async () => {
      if (document.hidden || navigator.onLine === false) return null
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout?.(8000) })
      return r.ok ? r.json() : null
    },
    busy: () => {
      const c = document.body.classList, load = document.getElementById('load')
      return ['rc-fight', 'rc-cine', 'rc-modal', 'ccm'].some(k => c.contains(k)) || !!window.RC_MODAL ||
        !!(load?.classList.contains('ing') && !load.classList.contains('out'))
    },
    show: on => {
      if (!card) {
        card = document.createElement('div'); card.id = 'rcNewVer'; card.setAttribute('role', 'status')
        card.innerHTML = '<style>#rcNewVer{position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:40;max-width:92vw;white-space:nowrap;padding:7px 10px 7px 16px;border-radius:12px;background:rgba(36,22,44,.95);color:#f6ecdc;border:1px solid rgba(255,230,190,.4);box-shadow:0 8px 26px rgba(0,0,0,.4);font:500 14px/1.6 "LXGW WenKai TC","Noto Sans TC",sans-serif}#rcNewVer[hidden]{display:none}#rcNewVer button{margin-left:10px;padding:3px 12px;border:0;border-radius:8px;background:#ffce7c;color:#271b1a;font:inherit;cursor:pointer}#rcNewVer button+button{background:#44394b;color:#fff4de}</style><span>新版已上線，請在安全的地方重新整理。</span><button type="button">重新整理</button><button type="button">稍後</button>'
        const [go, later] = card.querySelectorAll('button')
        go.onclick = async () => {
          go.disabled = true
          try { await Promise.race([window.RCMP?.save?.(), new Promise(ok => setTimeout(ok, 3000))]) } catch {}
          location.reload()
        }
        later.onclick = () => watch.later()
        document.body.append(card)
      }
      card.hidden = !on
    },
  })
  setInterval(watch.step, 2000)
  return watch
}

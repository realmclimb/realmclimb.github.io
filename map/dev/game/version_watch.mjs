/* 新版提示：每 10 分鐘看一次 version.json（release.py 產生、伺服器不快取），比這一頁新就提醒重新整理。
   只提醒，不自動重整；按下更新時、存檔完成後各再看一次，開打了或沒存好就取消。戰鬥、演出、開面板、創角、載入時先收起來。讀不到（離線、檔案不在）就當沒事，下次再看。
   更新提醒只有這一張卡：有新版、這一頁混到舊檔都用它。同一次更新按過「稍後」就不再出現，除非之後又出了更新的版本。 */
import { paintPrompts } from './input.mjs'
export const EVERY = 600000, CONFIRM = 30000
const TEXT = '新版已上線，請在安全的地方重新整理。'
const MIXED = '遊戲剛更新，這一頁還有舊的檔案。請在安全的地方重新整理。'
const ID = /^[0-9a-f]{12}$/

export function createVersionWatch({ build, published, pending = () => {}, read, now = Date.now, busy, show, save, reload, note, offline = () => false }) {
  const dated = ID.test(build) && Number.isSafeInteger(published) && published > 0
  let latest = published
  // fresh＝要提醒的版本（'stale'＝這一頁混到舊檔）；done＝按過「稍後」的那一次；mixed＝混到舊檔；asked＝混到之後問到過伺服器的版本
  let next = now() + EVERY, seen = '', fresh = '', done = '', reading = false, on = false, going = false, mixed = false, asked = false
  /* 每幾秒呼叫一次。看到不同版本後隔 30 秒再確認一次，避開部署途中新舊伺服器輪流回答 */
  async function step() {
    const t = now()
    // 混到舊檔時先問清楚伺服器是哪一版，免得按了稍後、查到新版又跳一次。離線時不新跳，已經開著的不收
    const want = !!fresh && fresh !== done && !busy() && (on || !offline() && !(mixed && !asked && (reading || t >= next)))
    if (want !== on) show(on = want, fresh === 'stale')
    if (reading || t < next || !dated || offline()) return
    reading = true; next = t + EVERY
    try {
      const data = await read()
      const id = data?.build, ms = data?.published
      if (mixed && id === build && ms === published) asked = true
      if (!ID.test(id) || !Number.isSafeInteger(ms) || ms <= published || ms < latest || id === build) {
        seen = ''
        if (!mixed) fresh = ''
        return
      }
      latest = ms
      const key = ms + ':' + id
      if (mixed && !asked) { if (done === 'stale') done = id; seen = key; fresh = id }
      else if (key === seen) fresh = id
      else { seen = key; next = now() + CONFIRM }
      asked = true
    } catch {} finally { reading = false }
  }
  /* 玩家按下更新。提示每 2 秒才收放一次，所以按下的當下和存檔之後都要重看是不是在戰鬥 */
  async function update() {
    if (going) return false
    const stop = () => { show(on = false); return false }
    if (busy()) return stop()
    if (offline()) { note('現在沒有網路，連上後再重新整理。'); return false }
    going = true
    try {
      pending(true)
      note('正在存檔…')
      const ok = await Promise.resolve().then(save).catch(() => false)
      if (busy()) { note(''); return stop() }
      if (ok !== true) { note('進度還沒存好，先不更新。請稍後再按一次。'); return false }
      reload()
      return true
    } finally { going = false; pending(false) }
  }
  /* 戰鬥、視窗、劇情一開始，樣式就依頁面標記把卡片藏掉（同一刻，不靠計時器）。這裡每 0.1 秒把狀態補齊，也接住只是野獸靠近的情況 */
  function guard() { if (on && busy()) { show(on = false); return true } return false }
  /* 這一頁混到上一版的檔（index.html 的 rcHeal 已把快取換好）：請玩家找空檔重新整理 */
  function stale() {
    if (mixed) return
    mixed = true; asked = !!fresh || !dated   // 已經查到新版＝同一次更新，沿用那張卡
    if (!fresh) { fresh = 'stale'; next = asked ? next : now() }
  }
  return { get saving() { return going }, step, guard, stale, update, later() { if (going) return; done = fresh; show(on = false) }, get fresh() { return fresh } }
}

export function mountVersionWatch() {
  const build = document.querySelector('meta[name="rc-build"]')?.content || ''
  let card, text = TEXT
  const watch = createVersionWatch({
    build,
    published: Number(document.querySelector('meta[name="rc-published"]')?.content),
    pending: saving => {
      if (card) for (const button of card.querySelectorAll('button')) button.disabled = saving
    },
    read: async () => {
      if (document.hidden || navigator.onLine === false) return null
      const r = await fetch('version.json?t=' + Date.now(), { cache: 'no-store', signal: AbortSignal.timeout?.(8000) })
      return r.ok ? r.json() : null
    },
    busy: () => {
      const c = document.body.classList, load = document.getElementById('load')
      return !!window.__inFight?.() || ['rc-fight', 'rc-cine', 'rc-modal', 'ccm', 'mmbig'].some(k => c.contains(k)) || !!window.RC_MODAL || !!document.querySelector('dialog[open]') ||
        !!(load?.classList.contains('ing') && !load.classList.contains('out'))
    },
    /* 關閉多人、或現在沒有接上雲端（右上角「進度只存在這台電腦」）時，進度本來就寫在這台電腦，沒有雲端要等 */
    offline: () => navigator.onLine === false,
    save: () => {
      if (window.__saveLocal?.() === false) return false   // 本機寫不進去（空間不足、唯讀）：重載會掉進度
      const m = window.RCMP
      if (!m || m.off || window.RC_ENTRY || m.cloudNote) return true
      return Promise.race([m.save(), new Promise(ok => setTimeout(ok, 10000))])
    },
    reload: () => location.reload(),
    note: t => { if (card) card.querySelector('span').textContent = t || text },
    show: (on, mixed) => {
      text = mixed ? MIXED : TEXT
      if (card) card.querySelector('span').textContent = watch.saving ? '正在存檔…' : text
      if (!card) {
        card = document.createElement('div'); card.id = 'rcNewVer'; card.setAttribute('role', 'status')
        card.innerHTML = '<style>#rcNewVer{position:fixed;left:50%;top:10px;transform:translateX(-50%);z-index:40;max-width:92vw;white-space:nowrap;padding:7px 10px 7px 16px;border-radius:12px;background:rgba(36,22,44,.95);color:#f6ecdc;border:1px solid rgba(255,230,190,.4);box-shadow:0 8px 26px rgba(0,0,0,.4);font:500 14px/1.6 "LXGW WenKai TC","Noto Sans TC",sans-serif}#rcNewVer[hidden],body:is(.rc-fight,.rc-cine,.rc-modal,.ccm,.mmbig) #rcNewVer,body:has(dialog[open]) #rcNewVer{display:none}#rcNewVer button{margin-left:10px;padding:3px 12px;border:0;border-radius:8px;background:#ffce7c;color:#271b1a;font:inherit;cursor:pointer}#rcNewVer button+button{background:#44394b;color:#fff4de}</style><span>' + text + '</span><button type="button" data-rckey="yes">重新整理</button><button type="button" data-rckey="no">稍後</button>'
        const [go, later] = card.querySelectorAll('button')
        go.onclick = () => watch.update()
        later.onclick = () => watch.later()
        document.body.append(card)
      }
      card.hidden = !on
      paintPrompts()
    },
  })
  if (window.rcStale) watch.stale()
  addEventListener('rc:stale', () => watch.stale())
  setInterval(watch.step, 2000)
  setInterval(watch.guard, 100)
  return watch
}

// 地圖限定。登入完成並選好角色之後，才讓地圖讀 rc_grow、讓多人模組啟動。
import { enableMapPKCE, getClient, ensureSession, withTimeout, SESSION_KEY } from '../../js/sb/client.js'

import { progressOf, seedBase } from './progress.mjs'
import { gate, failure, storedUser, tokenOf, freshCredential, awaitFresh, standing, recheckCredential, settle, UNKNOWN, WAITING } from './account_gate.mjs'

const FLOW = 'realm.map.oauth'
const OWNER = 'realm.map.owner'
const SWITCH = 'realm.map.switch'
const BACKUP = 'realm.map.local.'
const SIGNOUT = 'realm.map.signout'
const LOCAL = 'realm.map.localonly'   // 訪客憑證作廢後，玩家同意「只存本機」的那個擁有者
const KIND = 'realm.map.kind'         // 擁有者是訪客還是 Google（憑證不見之後才判斷得出來）
const syncKeys = ['mp_uid','mp_pos','mp_post','mp_saveT','mp_sv','mp_svc','mp_svh','mp_svt','mp_yield','mp_common','mp_svo','mp_svu']
const ownKey = k => k.startsWith('rc_') || syncKeys.includes(k)
const conflict = e => /identity_already_exists|identity_already_linked|email_exists|already (?:exists|linked|registered)/i.test([e?.code,e?.message].join(' '))
const data = r => { if (r?.error) throw r.error; return r.data }
const wait = p => withTimeout(p, 15000, '登入')
const google = u => u?.identities?.find(i => i.provider === 'google')
const linked = u => !!google(u) || u?.app_metadata?.providers?.includes('google')

export function accountLabel(user) {
  if (!linked(user)) return ''
  const profile = google(user)?.identity_data || user.user_metadata || {}
  const name = String(profile.full_name || profile.name || '').slice(0, 40)
  const email = String(profile.email || user.email || '')
  const [local, domain] = email.split('@')
  return ['已綁定 Google', name, domain && local ? local.slice(0,1)+'•••@'+domain : ''].filter(Boolean).join(' · ')
}

// 授權碼只交給發起此流程的分頁。保留畫質等地圖參數，錯誤說明不直接顯示。
export function callback(url) {
  const u = new URL(url), q = u.searchParams, h = new URLSearchParams(u.hash.slice(1))
  const field = k => q.get(k) || h.get(k)
  const code = field('code')
  const error = {code:field('error_code') || field('error'), message:field('error_description')}
  const keys = ['code','error','error_code','error_description','error_uri','state','access_token','refresh_token','provider_token','provider_refresh_token','expires_in','expires_at','token_type','flow_id']
  const returned = !!(code || error.code || error.message || field('access_token'))
  if (returned) {
    if (keys.some(k => h.has(k))) u.hash = ''
    for (const k of keys) q.delete(k)
  }
  return {code,error,returned,url:u.href}
}

function localCopy(store) {
  const copy = {}
  for (let i=0;i<store.length;i++) {
    const k = store.key(i)
    if (ownKey(k)) copy[k] = store.getItem(k)
  }
  return copy
}

// 只在換 UID 時替換本機資料。備份在 rc_ 和 mp_ 之外，沒有登入憑證，也不會進入雲端快照。
// 先保存備份與待切換標記，再清換資料；配額不足或中途關頁時，重開仍會先完成讀取。
export function activate(store, uid, row) {
  if (row != null && (typeof row !== 'object' || Array.isArray(row))) throw new Error('存檔格式錯誤')
  const m = row?.map1
  if (m != null && (![1,2].includes(m.v) || !m.ls || typeof m.ls !== 'object' || Array.isArray(m.ls)))
    throw new Error('無法辨識的地圖存檔')
  const data = m && progressOf(m)
  const old = store.getItem(OWNER) || store.getItem('mp_uid')
  const prev = localCopy(store)
  if (!store.getItem(SWITCH)) {
    if (Object.keys(prev).length) store.setItem(BACKUP+(old || 'guest'), JSON.stringify(prev))
    store.setItem(SWITCH, uid)
  }
  for (const k of Object.keys(prev)) store.removeItem(k)
  if (m) {
    for (const [k,v] of Object.entries(data)) store.setItem(k,v)
    const pos = row.map1pos
    const p = pos && (!pos.cid || pos.cid === m.cid) && +pos.t >= +m.t && (!m.sv || +pos.sv >= +m.sv) ? pos : m.pos
    if (Number.isFinite(p?.X) && Number.isFinite(p?.Y)) {
      store.setItem('mp_pos',JSON.stringify(p))
      store.setItem('mp_post',String(p.t || m.t || 0))
    }
    store.setItem('mp_saveT',String(m.t || 0))
    if (m.sv) store.setItem('mp_svt',String(m.t || 0))
    if (m.sv) for (const k of ['mp_sv','mp_svc']) store.setItem(k,String(m.sv))
  }
  store.setItem('mp_svo',uid)   // 這份內容就是雲端那一份：之後在本機玩出的變動才算新進度
  store.setItem(OWNER,uid)
  store.removeItem(LOCAL)
  store.removeItem(SWITCH)
}

// 新版儲存器先暫停，舊版地圖也停止離頁寫回。此時可能有另一個分頁剛切換帳號。
function stopSync(why = 'uid') {
  window.RCMP?.saver?.pause(why)
  if (window.RCMP?.save_) window.RCMP.save_.ready = false
}

function choose(text, ok = '改用 Google 帳號的角色') {
  const dialog = document.getElementById('accountChoice')
  dialog.querySelector('p').textContent = text
  dialog.querySelector('button[value="switch"]').textContent = ok
  dialog.returnValue = ''
  return new Promise(resolve => {
    dialog.onclose = () => resolve(dialog.returnValue === 'switch')
    dialog.showModal()
  })
}

export async function startAccount() {
  const $ = id => document.getElementById(id)
  // 12-17 上一頁按了登出：遊戲讀資料、存檔器啟動之前，先照切換帳號的方式備份本機角色（可能有未上雲的進度，不含憑證），再清掉回到訪客
  const signedOut = localStorage.getItem(SIGNOUT)
  if (signedOut) {
    const mine = localCopy(localStorage)
    if (signedOut !== '?' && Object.keys(mine).length) try { localStorage.setItem(BACKUP + signedOut, JSON.stringify(mine)) } catch (e) {}
    for (const k of Object.keys(mine)) localStorage.removeItem(k)
    for (const k of [OWNER, SWITCH, SESSION_KEY, LOCAL, KIND, SIGNOUT]) localStorage.removeItem(k)
  }
  const title = $('accountStatus'), login = $('googleLogin')
  const cb = callback(location.href)
  if (cb.returned) history.replaceState(history.state,'',cb.url)
  enableMapPKCE()
  const owned = () => localStorage.getItem(OWNER) || localStorage.getItem('mp_uid') || ''
  // 登入元件遇到額度用完、太多人等回應會自己刪掉憑證。先留一份在記憶體，確定作廢之前都能放回去。
  let raw = localStorage.getItem(SESSION_KEY)
  const switching = !!localStorage.getItem(SWITCH)
  const character = () => !!(localStorage.getItem('rc_name') && localStorage.getItem('rc_look'))
  let mode = 'online', checking = false
  // 換帳號做到一半、或根本連不上時，頁面仍可能要重試：把原因說清楚，由 index.html 顯示並給「重試讀取」。
  const blocked = (why, cause) => Object.assign(new Error('帳號未就緒', {cause}), {player: why})
  const MIXED = '換帳號還沒完成，現在連不上登入服務。為了不讓兩個角色的進度混在一起，要等連上才能進遊戲。'
  let client
  try { client = await wait(getClient()) }
  catch (e) { throw blocked('登入服務暫時連不上，請確認網路後重試。進度都還在。', e) }
  const auth = client.auth
  // 這台已經有主人時，任何模組都不能趁憑證暫時讀不到，另外建一個新訪客蓋掉原本的身分。
  const newGuest = auth.signInAnonymously.bind(auth)
  auth.signInAnonymously = o => owned() || localStorage.getItem(SWITCH) || localStorage.getItem(SIGNOUT)
    ? Promise.resolve({data:{user:null,session:null}, error:Object.assign(new Error('network: 原本的身分還沒恢復'),{code:'identity_kept'})})
    : newGuest(o)
  // 只放回「同一個擁有者」的憑證。別的分頁登出或換帳號時，不能把舊憑證救回來。
  function keepRaw() {
    if (!raw || storedUser(raw)?.id !== owned() || localStorage.getItem(SIGNOUT) || localStorage.getItem(SWITCH)) return false
    if (!localStorage.getItem(SESSION_KEY)) localStorage.setItem(SESSION_KEY, raw)
    return localStorage.getItem(SESSION_KEY) === raw
  }
  // 等另一個分頁寫入新憑證（ms 為 0＝一直等）。等的時候不重送舊憑證：重複使用會讓伺服器連新的那份一起撤銷。
  const renewed = (ms, failed = tokenOf(raw)) => awaitFresh({
    read: () => localStorage.getItem(SESSION_KEY), failed, ms, every: ms ? 250 : 1000,
    on: f => { const g = e => { if (e.key === SESSION_KEY || e.key === null) f() }; addEventListener('storage', g); return () => removeEventListener('storage', g) },
  })
  // 登入元件對失敗的憑證有一分鐘冷卻，期間只回舊答案。排定的重試要真的問伺服器，先清掉它。
  // 等另一個分頁的時候不清：舊憑證最多一分鐘才會再問一次。
  const cool = () => { if (mode !== 'waiting') auth.lastRefreshFailure = null }
  // 作廢、狀態不明、連不上分開記，只留種類與代碼，不留憑證。
  const seen = []
  const NAMES = { gone: '憑證作廢', used: '憑證已被用掉', unknown: '狀態不明', down: '連不上', left: '已登出或換帳號', other: '其他錯誤' }
  const record = (result, e) => {
    if (NAMES[result]) {
      seen.push({ at: Date.now(), kind: result, status: e?.status || 0, code: String(e?.code || '') })
      if (seen.length > 20) seen.shift()
      console.warn('[帳號]', NAMES[result], e?.status || '', e?.code || '')
    }
    return result
  }
  // 憑證被元件刪掉時，再問一次原因：伺服器明確說作廢才算 gone，已被用掉是 used，其他都當連不上並保留憑證。
  const look = () => standing({ text: localStorage.getItem(SESSION_KEY), failed: tokenOf(raw), owner: storedUser(raw)?.id || '',
    ownerNow: owned() || storedUser(raw)?.id || '', leaving: !!(localStorage.getItem(SIGNOUT) || (!switching && localStorage.getItem(SWITCH))) })
  async function recheck() {
    if (checking) return 'down'
    checking = true
    const failed = raw
    let cause = null
    try {
      const result = await recheckCredential({
        look, keep: keepRaw,
        drop: () => { if (localStorage.getItem(SESSION_KEY) === failed) localStorage.removeItem(SESSION_KEY) },
        refresh: () => withTimeout(auth.refreshSession({refresh_token: tokenOf(failed)}), 15000, '登入').then(data).catch(e => { cause = e; throw e }),
        verify: async () => {
          cool()
          const user = data(await withTimeout(auth.getSession(), 15000, '登入')).session?.user
          if (user?.id !== storedUser(failed)?.id) throw Object.assign(new Error('換新的憑證還不能用'), {code:'unavailable'})
        },
      })
      if (result === 'user') raw = localStorage.getItem(SESSION_KEY) || raw
      return record(result, cause)
    } finally { checking = false }
  }
  const session = async () => data(await wait(auth.getSession())).session?.user
  const flow = JSON.parse(sessionStorage.getItem(FLOW) || 'null')
  sessionStorage.removeItem(FLOW)
  let notice = '', busy = false, menu, leaving = false
  const msg = t => { title.textContent = t; if (menu) menu.textContent = t }
  const lock = yes => {
    busy = yes
    for (const id of ['googleLogin','googleLogout','bStart','bNew','linkGoogle']) if ($(id)) $(id).disabled = yes
    for (const b of document.querySelectorAll('#unlinkGoogle')) b.disabled = yes
  }
  async function collision() {
    if (await choose('這個 Google 帳號已有另一個角色。改用該角色後，目前訪客角色會留在這台裝置，不再同步。')) {
      await begin('login',true)
    }
  }
  async function begin(kind, confirmed=false) {
    if (busy) return
    lock(true)
    try {
      const link = kind === 'link'
      const user = await session()
      if (link && (!user || (await ensureSession()).id !== user.id || localStorage.getItem(OWNER) !== user.id)) {
        msg('訪客尚未連線，請稍後再試。')
        lock(false)
        return
      }
      if (!link && !confirmed && localStorage.getItem('rc_name') && !await choose(mode === 'local' ? '登入會改用 Google 帳號的角色。這台電腦上的訪客角色會另外留一份備份，不會合併過去。' : '登入會切換到 Google 帳號的進度。若要保留目前角色並同步，請先繼續冒險，再從遊戲選單綁定。')) {
        lock(false)
        return
      }
      msg('正在前往 Google…')
      if (link && !await wait(window.RCMP?.save?.())) {
        msg('尚未存好訪客進度。請等連線與存檔完成後再綁定。')
        lock(false)
        return
      }
      if (link && (await session())?.id !== user.id) throw new Error('登入身分已變更')
      // 12-17 製作人有多個 Google 帳號：每次都讓 Google 顯示帳號選擇畫面，不自動沿用瀏覽器目前登入的那個
      const request = {provider:'google',options:{redirectTo:cb.url,skipBrowserRedirect:true,queryParams:{prompt:'select_account'}}}
      sessionStorage.setItem(FLOW,JSON.stringify({kind,uid:user?.id || '',at:Date.now()}))
      const result = data(await wait(link ? auth.linkIdentity(request) : auth.signInWithOAuth(request)))
      if (!result?.url) throw new Error('無法開始登入')
      location.assign(result.url)
    } catch (err) {
      sessionStorage.removeItem(FLOW)
      lock(false)
      msg('未完成登入。請確認連線及 Google 測試資格後重試。')
      if (kind === 'link' && conflict(err)) await collision()
    }
  }

  // 12-17 製作人：「總要有可以登出的功能吧」。只登出這個瀏覽器（scope local），其他裝置的登入不受影響。
  // 先存到雲端，再清掉這個帳號在本機的角色資料（雲端仍保留，之後登入同一帳號會讀回來），重新整理後回到訪客。
  // 先前切換帳號時備份的訪客資料（realm.map.local.*）不動。
  async function logout() {
    if (busy) return
    if (!await choose('登出後，這個瀏覽器會回到訪客模式。Google 帳號的角色保存在雲端，之後用同一個帳號登入就會讀回來。', '登出')) return
    lock(true)
    try {
      msg('正在存檔…')
      // 遊戲中才有存檔器；標題畫面不知道是否還有沒上雲的進度，一律先在本機備份（Astra T115）
      let saved = !!window.RCMP?.save && await withTimeout(window.RCMP.save(), 15000, '存檔').then(ok => ok !== false, () => false)
      const uid = localStorage.getItem(OWNER) || (await session())?.id
      let kept = false
      try {
        const mine = localCopy(localStorage)
        if (uid && Object.keys(mine).length) localStorage.setItem(BACKUP + uid, JSON.stringify(mine))
        kept = !!uid
      } catch (e) {}
      if (!saved && (!kept || mode === 'offline') && !await choose(kept ? '現在連不上雲端，這段時間的進度還沒存上去。登出後這段進度只在這台電腦留一份備份，下次登入不會自動讀回。仍要登出嗎？' : '最近的進度可能還沒存到雲端，這台電腦也沒有空間備份。現在登出可能遺失這段進度。仍要登出嗎？', '仍要登出')) {
        msg('已取消登出，角色維持原狀。')
        lock(false)
        return
      }
      leaving = true
      stopSync()
      // 這一頁不動本機資料：重試中的存檔讀到的仍是完整角色，不會把空資料送上雲端（Astra T115 重現）。
      // 重新整理後在任何遊戲程式啟動前，才清除這個帳號的本機資料（見 startAccount 開頭）。
      localStorage.setItem(SIGNOUT, uid || '?')
      sessionStorage.removeItem('mp_reload')
      // 等遠端撤銷完成（或逾時）才重新整理一次；SIGNED_OUT 事件在這一頁只停同步，不搶先重新整理
      await withTimeout(auth.signOut({scope:'local'}), 8000, '登出').catch(() => {})
      localStorage.removeItem(SESSION_KEY)
      location.reload()
    } catch (err) {
      lock(false)
      msg('登出未完成，請再試一次。')
    }
  }

  // 回跳時尚未呼叫 ensureSession，避免另建匿名帳號或沿用舊 uid 快取。
  if (cb.returned) {
    if (!flow || Date.now()-flow.at > 30*60*1000) notice = '登入連結已過期，請重新登入。'
    else {
      try {
        if (cb.error.code || cb.error.message || !cb.code) throw cb.error
        const result = data(await wait(auth.exchangeCodeForSession(cb.code)))
        if (!result?.session?.user?.id) throw new Error('登入未完成')
        notice = flow.kind === 'link' ? '綁定完成，已保留目前角色。' : 'Google 登入成功。'
      } catch (e) {
        notice = '未完成 Google 登入，請確認所用帳號已加入測試名單。'
        if (flow.kind === 'link' && conflict(e)) {
          await collision()
          if (busy) return new Promise(()=>{})
          notice = '已取消切換，保留訪客角色。'
        }
      }
    }
  }
  // 查身分。這台的進度齊全時最多等 8 秒（已知斷網 1.5 秒），連不上就先讓玩家玩本機進度。
  const owner = owned()
  const stored = cb.returned ? storedUser(localStorage.getItem(SESSION_KEY)) : storedUser(raw)
  const patience = !switching && owner && stored?.id === owner && character() ? navigator.onLine === false ? 1500 : 8000 : 15000
  let user = null, outcome = 'user', cause = null
  try {
    user = data(await withTimeout(auth.getSession(), patience, '登入')).session?.user || null
    // 換碼後才建立共用模組的身分快取，存檔器與對戰連線都從同一個 client 取 UID。
    if (user && (await wait(ensureSession())).id !== user.id) throw new Error('登入身分已變更')
  } catch (e) { user = null; cause = e; outcome = record(failure(e), e) }
  if (!user && outcome !== 'other') {
    if (outcome === 'user') outcome = 'gone'
    // 憑證剛才還在、現在被元件刪了：問清楚是真的作廢，還是服務故障被誤刪。
    if (stored && !localStorage.getItem(SESSION_KEY)) {
      if (!cb.returned && keepRaw()) outcome = await recheck()
      else if (outcome === 'down') outcome = 'gone'
      if (outcome === 'left') { location.reload(); return new Promise(()=>{}) }
      if (outcome === 'user') user = await session().catch(() => null) || null
      if (outcome === 'user' && !user) outcome = 'down'
    }
    // 待確認：另一個分頁可能剛把憑證換新、還沒寫進來。先放回舊的（另一頁要看到它還在才肯存新的），最多等 6 秒。
    if (!cb.returned && stored && (outcome === 'used' || outcome === 'gone' && freshCredential(localStorage.getItem(SESSION_KEY), tokenOf(raw)))) {
      keepRaw()
      msg('正在確認登入狀態…')
      const next = await renewed(6000)
      if (next && next.id !== stored.id) { location.reload(); return new Promise(()=>{}) }
      if (next) cool()
      user = next && await session().catch(() => null) || null
      outcome = user ? 'user' : next ? 'down' : 'used'
      if (next) raw = localStorage.getItem(SESSION_KEY)
    }
  }
  if (cb.returned && flow?.kind === 'link' && user?.id !== flow.uid) throw new Error('綁定身分不符')
  const kind = stored?.id === owner ? (linked(stored) ? 'google' : 'guest')
    : (localStorage.getItem(KIND) || '').split(':')[1] === owner ? localStorage.getItem(KIND).split(':')[0] : ''
  let way = gate({outcome, switching: !!localStorage.getItem(SWITCH), owner, user: user?.id, linked: linked(user),
    stored: stored?.id, character: character(), kind, accepted: localStorage.getItem(LOCAL)})
  if (way === 'blocked') {
    const mixed = localStorage.getItem(SWITCH) || (owner && stored && stored.id !== owner)
    throw blocked(mixed ? MIXED : outcome === 'used' ? WAITING : outcome === 'unknown' || outcome === 'other' ? UNKNOWN : outcome === 'down' ? '登入服務暫時連不上，請確認網路後重試。進度都還在。' : '', cause)
  }
  if (way === 'activate') {
    msg('正在讀取帳號進度…')
    try {
      const row = data(await wait(client.rpc('player_get',{})))
      if ((await session())?.id !== user.id) throw new Error('登入身分已變更')
      activate(localStorage,user.id,row)
    } catch (e) { throw blocked(failure(e) === 'other' ? '' : MIXED, e) }
    sessionStorage.removeItem('mp_reload')
  }
  if (user) {
    localStorage.setItem(OWNER,user.id)
    localStorage.setItem(KIND,(linked(user) ? 'google:' : 'guest:')+user.id)
    localStorage.removeItem(LOCAL)
  }
  if (way === 'fresh') {
    // 只剩設定、沒有角色：備份後當新訪客開始，舊的版本記號不能帶到新身分。
    localStorage.setItem(BACKUP+owner, JSON.stringify(localCopy(localStorage)))
    for (const k of syncKeys) localStorage.removeItem(k)
    for (const k of [OWNER, KIND, LOCAL]) localStorage.removeItem(k)
    way = 'play'
  }
  if (way === 'login') {
    login.hidden = false
    login.onclick = () => begin('login',true)
    msg(stored ? '登入已失效，請重新登入。尚未同步本機資料。' : '找不到這台電腦的登入資料，請重新登入。尚未同步本機資料。')
    renewed(0).then(() => { if (!busy) location.reload() })   // 另一個分頁晚一點才寫入，或在那邊重新登入：這頁自己恢復
    return new Promise(()=>{})
  }
  if (way === 'choose') {
    const local = $('localPlay'), start = $('bStart')
    login.hidden = false
    login.onclick = () => begin('login')
    mode = 'local'
    msg((stored ? '這台電腦的訪客登入已失效' : '找不到這台電腦的訪客登入資料') + '，角色還在。可以繼續玩，但進度只會存在這台電腦。')
    start.hidden = true; local.hidden = false
    let picked = false
    renewed(0).then(() => { if (!picked && !busy) location.reload() })
    await new Promise(ok => {
      local.onclick = async () => {
        if (busy || !await choose('雲端的那一份已經讀不回來。繼續之後，進度只存在這台電腦的這個瀏覽器：換電腦、換瀏覽器或清除網站資料，角色就會不見，也不能再綁定 Google。', '我知道了，繼續')) return
        if (picked) return
        picked = true
        localStorage.setItem(LOCAL, owner)
        if (raw && localStorage.getItem(SESSION_KEY) === raw) localStorage.removeItem(SESSION_KEY)
        ok()
      }
    })
    start.hidden = false; local.hidden = true
    way = 'local'
  }
  if (way === 'local' || way === 'offline') { mode = way === 'offline' && outcome === 'used' ? 'waiting' : way; localStorage.setItem(OWNER, owner) }
  const label = accountLabel(user || (mode === 'offline' || mode === 'waiting' ? stored : null))
  login.hidden = mode !== 'waiting' && (!!label || mode === 'offline')
  login.onclick = () => begin('login')
  const out = $('googleLogout')
  if (out) { out.hidden = !label; out.onclick = logout }
  // 標題的登入會切換角色。訪客要在遊戲內綁定才能帶走現有進度。
  const guestHint = localStorage.getItem('rc_name')
    ? '要保留訪客角色？請先「繼續冒險」，再到遊戲選單綁定 Google。'
    : '訪客若要換裝置遊玩，請先在遊戲選單綁定 Google。'
  if (mode === 'waiting') msg(WAITING)
  else if (mode === 'offline' && outcome === 'unknown') msg(UNKNOWN)
  else if (mode === 'offline') msg('登入服務暫時連不上。先用這台電腦的進度玩，連上後會自動存到雲端。')
  else if (mode === 'local') msg('進度只存在這台電腦，沒有雲端備份。')
  else msg([notice,label].filter(Boolean).join('　') || guestHint)
  let active = user?.id || (mode === 'online' ? undefined : owner)
  // 從瀏覽器的上一頁快取回來時，舊遊戲記憶體可能仍是訪客角色。
  window.addEventListener('pageshow', e => {
    if (e.persisted) {
      stopSync()
      location.reload()
    }
  })
  auth.onAuthStateChange((event,s) => {
    if (event === 'SIGNED_OUT' && leaving) stopSync()
    else if (event === 'SIGNED_OUT') {
      if (checking || mode === 'local') return
      // 其他分頁的通知，或另一頁已寫入新憑證：同一個人的憑證還在，就不是登出。
      const held = localStorage.getItem(SESSION_KEY)
      if (held && storedUser(held)?.id === owned() && !localStorage.getItem(SIGNOUT) && !localStorage.getItem(SWITCH)) { raw = held; return }
      // 先放回憑證再查原因。不能在這個回呼裡等登入元件，它自己還鎖著。
      if (keepRaw()) setTimeout(() => recheck().then(async r => {
        if (r === 'used') await renewed(6000)
        if (r === 'used' && mode === 'waiting') return   // 已經說過在等，不重複跳
        settle(r, look, { restored, lost, wait: waitTab, left: () => { stopSync(); location.reload() } })
      }), 0)
      else { stopSync(); location.reload() }
    } else if ((s?.user && s.user.id !== active && (active || linked(s.user)))) {
      stopSync()
      location.reload()
    } else if (s?.user) {
      raw = localStorage.getItem(SESSION_KEY)
      if (mode === 'offline' || mode === 'waiting') mode = 'online'
      if (!active) {
        active = s.user.id
        localStorage.setItem(OWNER,active)
        localStorage.setItem(KIND,(linked(s.user) ? 'google:' : 'guest:')+active)
      }
    }
  })
  // 玩到一半才確定憑證作廢：不在戰鬥中突然重開，由 mp.js 停下來說明；還在標題畫面就直接重查。
  function lost() {
    if (document.getElementById('load')) { stopSync(); location.reload(); return }
    stopSync('lost')
    window.dispatchEvent(new CustomEvent('rc:account-lost'))
    renewed(0).then(restored)
  }
  // 等不到另一個分頁：不說失效、不擋遊戲，進度先存本機。新憑證一到就接上。
  function waitTab() {
    mode = 'waiting'
    if (document.getElementById('load')) msg(WAITING)
    window.dispatchEvent(new CustomEvent('rc:account-wait', { detail: WAITING }))
    renewed(0).then(restored)
  }
  if (mode === 'waiting') renewed(0).then(restored)
  // 新憑證進來了：確認還是同一個人才接著玩，畫面上的失效說明由 mp.js 收起來。
  function restored() {
    const next = localStorage.getItem(SESSION_KEY)
    if (storedUser(next)?.id !== active) { stopSync(); location.reload(); return }
    raw = next
    if (mode === 'offline' || mode === 'waiting') mode = 'online'
    cool()
    if (document.getElementById('load')) msg('登入狀態已恢復。')
    window.dispatchEvent(new CustomEvent('rc:account-back'))
  }
  // 能操作之前先記下這台進度的起點（內容、擁有者）。弱網時多人模組和雲端都晚到，這之後玩出來的才分得出是新進度。
  if (mode !== 'local') seedBase(localStorage, owned())
  window.RC_ACCOUNT = { get mode() { return mode }, cool, get log() { return seen.slice() } }
  return {
    linked: !!label,
    offline: mode === 'offline' || mode === 'waiting',
    local: mode === 'local',
    mount(dialog) {
      const button = dialog.querySelector('#linkGoogle')
      menu = dialog.querySelector('#accountMenu')
      menu.textContent = mode === 'local' ? '進度只存在這台電腦，不能綁定 Google。要改用 Google 帳號的角色，請回標題畫面登入。' : label || '訪客限此瀏覽器。綁定後，可在其他裝置用同一個 Google 帳號登入。'
      button.hidden = !!label || mode === 'local'
      button.onclick = () => begin('link')
      const out = dialog.querySelector('#unlinkGoogle')
      if (out) { out.hidden = !label; out.onclick = logout }
    }
  }
}

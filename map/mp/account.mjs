// 地圖限定。登入完成並選好角色之後，才讓地圖讀 rc_grow、讓多人模組啟動。
import { enableMapPKCE, getClient, ensureSession, withTimeout, SESSION_KEY } from '../../js/sb/client.js'

import { progressOf, seedBase } from './progress.mjs'
import { failure, storedUser, tokenOf, freshCredential, awaitFresh, standing, recheckCredential, settle, UNKNOWN, WAITING } from './account_gate.mjs'
import { stash, weigh, resume, putAway, commit, finish, levelOf, kindOf, loginOf, ownKey, syncKeys, SPARE } from './backup.mjs'

const FLOW = 'realm.map.oauth'
const OWNER = 'realm.map.owner'
const SWITCH = 'realm.map.switch'
const SIGNOUT = 'realm.map.signout'
const KIND = 'realm.map.kind'   // 主人是訪客還是 Google（憑證整個不見之後才判斷得出來）
const KEPT = 'realm.map.auth'   // 換不到新憑證時，登入元件會把手上那份刪掉（服務忙、額度用完也會）。訪客的憑證只有這台有，另外留一份下次再試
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
// 先備份、再記待辦、最後照做。配額不足時什麼都還沒動；中途關頁，重開由 startAccount 開頭的 finish 做完（步驟表在 backup.mjs）。
// pick.use＝改用這台的備份接續（怎麼決定見 weigh）。沒有就用雲端那一列。
export function activate(store, uid, row, pick = null) {
  if (row != null && (typeof row !== 'object' || Array.isArray(row))) throw new Error('存檔格式錯誤')
  const m = row?.map1
  if (m != null && (![1,2].includes(m.v) || !m.ls || typeof m.ls !== 'object' || Array.isArray(m.ls)))
    throw new Error('無法辨識的地圖存檔')
  const data = m && progressOf(m)
  if (!store.getItem(SWITCH)) stash(store, store.getItem(OWNER) || store.getItem('mp_uid') || 'guest', localCopy(store))
  const next = {}
  if (pick?.use) {
    if (!['whole','usable'].includes(kindOf(pick.use.copy))) throw new Error('備份格式不能直接接回')
    for (const [k,v] of Object.entries(resume(pick.use.copy,uid,row))) next[k] = v
  } else if (m) {
    Object.assign(next,data)
    const pos = row.map1pos
    const p = pos && (!pos.cid || pos.cid === m.cid) && +pos.t >= +m.t && (!m.sv || +pos.sv >= +m.sv) ? pos : m.pos
    if (Number.isFinite(p?.X) && Number.isFinite(p?.Y)) {
      next.mp_pos = JSON.stringify(p)
      next.mp_post = String(p.t || m.t || 0)
    }
    next.mp_saveT = String(m.t || 0)
    if (m.sv) Object.assign(next,{mp_svt:next.mp_saveT,mp_sv:String(m.sv),mp_svc:String(m.sv)})
  }
  next.mp_svo = uid   // 起點就是雲端那一份：之後在本機玩出的變動才算新進度
  next[OWNER] = uid
  const away = pick?.use || pick?.asked ? putAway(store,uid,pick,row) : {set:{},drop:[]}
  try { commit(store,{...next,...away.set},away.drop,null,away.drop.length ? SPARE : 0) }
  catch (e) { if (!away.drop.length) throw e; commit(store,next) }   // 放不下沒選的那幾份：留在原位，下次再問
  finish(store,ownKey)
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
// 兩邊都有對方沒有的進度，或分不清哪份較新：讓玩家看清楚再選。回傳第幾個，取消是 -1
function chooseCopy(options) {
  const dialog = document.getElementById('accountChoice'), form = dialog.querySelector('form'), old = form.querySelector('button[value="switch"]')
  dialog.querySelector('p').textContent = '這個帳號有不同的進度，沒辦法自動分出該用哪一份，請選擇要繼續的那一份。沒選的會在這台電腦留一份備份。按取消，每一份都不會動。'
  old.hidden = true
  const added = options.map(({text,off},i) => {
    const b = document.createElement('button')
    b.value = 'copy' + i; b.textContent = text; b.disabled = !!off; b.style.display = 'block'
    form.appendChild(b)
    return b
  })
  dialog.returnValue = ''
  return new Promise(resolve => {
    dialog.onclose = () => {
      old.hidden = false
      for (const b of added) b.remove()
      const n = /^copy(\d+)$/.exec(dialog.returnValue)
      resolve(n ? +n[1] : -1)
    }
    dialog.showModal()
  })
}
const describe = (where, o, t) => where + '：' + (o.rc_name || '旅人') + '，' + (levelOf(o) || (o.rc_grow ? '讀不出等級' : 1)) + (o.rc_grow && !levelOf(o) ? '' : ' 級') +
  (+t > 1e12 ? '（' + new Date(+t).toLocaleString('zh-TW') + '）' : '')

// 失敗就丟出去，由 index.html 的 accountStart 決定能不能先玩本機進度，並且再叫一次（job 的說明也在那裡）
export async function startAccount(job = {}) {
  const $ = id => document.getElementById(id)
  // 12-17 上一頁按了登出：遊戲讀資料、存檔器啟動之前，先照切換帳號的方式備份本機角色（可能有未上雲的進度，不含憑證），再清掉回到訪客
  // 上次換帳號或登出做到一半就關頁：先照待辦做完，再看其他的
  finish(localStorage, ownKey)
  const signedOut = localStorage.getItem(SIGNOUT)
  if (signedOut) {
    // 格式：帳號、驚嘆號（可有可無）、井字號加上那一次登入的代號。驚嘆號＝玩家同意沒有備份也要登出（或進度已確定在雲端）。沒有同意、又備份不了，就不登出，角色照舊
    const [, who, agreed, login = ''] = /^([^!#]*)(!?)(?:#(.*))?$/.exec(signedOut)
    let safe = !!agreed
    try { if (!localStorage.getItem(SWITCH)) stash(localStorage, who === '?' ? 'guest' : who, localCopy(localStorage)); safe = true } catch (e) {}
    if (safe) { commit(localStorage, {}, [OWNER, KEPT, KIND, SIGNOUT], {key: SESSION_KEY, login}); finish(localStorage, ownKey) }
    else localStorage.removeItem(SIGNOUT)
  }
  const title = $('accountStatus'), login = $('googleLogin')
  const cb = callback(location.href)
  if (cb.returned) history.replaceState(history.state,'',cb.url)
  enableMapPKCE()
  // 只留、只放回「這份進度的主人」的憑證。登出、換帳號時不能把舊的救回來
  const owned = () => localStorage.getItem(OWNER) || localStorage.getItem('mp_uid') || ''
  const ours = text => !!text && storedUser(text)?.id === owned() && !localStorage.getItem(SIGNOUT) && !localStorage.getItem(SWITCH)
  if (!localStorage.getItem(SESSION_KEY) && ours(localStorage.getItem(KEPT))) localStorage.setItem(SESSION_KEY, localStorage.getItem(KEPT))
  let raw = localStorage.getItem(SESSION_KEY)
  const keep = () => { if (!localStorage.getItem(SESSION_KEY) && ours(raw)) localStorage.setItem(KEPT, raw) }
  const client = await wait(getClient())
  const auth = client.auth
  // 這台已經有主人時，任何模組都不能趁憑證暫時讀不到，另外建一個新訪客蓋掉原本的身分
  if (!auth.rcGuarded) {
    auth.rcGuarded = true
    const newGuest = auth.signInAnonymously.bind(auth)
    auth.signInAnonymously = o => owned() || localStorage.getItem(SWITCH) || localStorage.getItem(SIGNOUT)
      ? Promise.resolve({data:{user:null,session:null}, error:Object.assign(new Error('network: 原本的身分還沒恢復'),{code:'identity_kept'})})
      : newGuest(o)
  }
  // 登入元件對失敗的憑證有一分鐘只回舊答案。排定的重試要真的問伺服器，先清掉它。
  // 等另一個分頁的時候不清：重複送用過的憑證，伺服器會連新的那份一起撤銷
  let waiting = false, checking = false
  const cool = () => { if (!waiting) auth.lastRefreshFailure = null }
  if (job.quiet) cool()
  // 把被元件刪掉的憑證放回原位（只給同一個主人）
  function keepRaw() {
    if (!ours(raw)) return false
    if (!localStorage.getItem(SESSION_KEY)) localStorage.setItem(SESSION_KEY, raw)
    return localStorage.getItem(SESSION_KEY) === raw
  }
  // 等另一個分頁寫入新憑證（ms 為 0＝一直等）。等的時候不重送舊憑證
  const renewed = (ms, failed = tokenOf(raw)) => awaitFresh({
    read: () => localStorage.getItem(SESSION_KEY), failed, ms, every: ms ? 250 : 1000,
    on: f => { const g = e => { if (e.key === SESSION_KEY || e.key === null) f() }; addEventListener('storage', g); return () => removeEventListener('storage', g) },
  })
  // 作廢、狀態不明、連不上分開記，只留種類與代碼，不留憑證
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
  // 憑證被元件刪掉時，再問一次原因：伺服器明確說作廢才算 gone，已被用掉是 used，其他都當連不上並保留憑證
  const look = () => standing({ text: localStorage.getItem(SESSION_KEY), failed: tokenOf(raw), owner: storedUser(raw)?.id || '',
    ownerNow: owned() || storedUser(raw)?.id || '', leaving: !!(localStorage.getItem(SIGNOUT) || localStorage.getItem(SWITCH)) })
  async function recheck() {
    if (checking) return 'down'
    checking = true
    const failed = raw
    let cause = null
    try {
      const result = await recheckCredential({
        look, keep: keepRaw,
        drop: () => { if (localStorage.getItem(SESSION_KEY) === failed) localStorage.removeItem(SESSION_KEY); keep() },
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
  const session = async () => { const r = await wait(auth.getSession()); keep(); return data(r).session?.user }
  const flow = JSON.parse(sessionStorage.getItem(FLOW) || 'null')
  sessionStorage.removeItem(FLOW)
  let notice = '', busy = false, menu, leaving = false, local = false   // local＝登入已失效，先玩本機進度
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
      if (!link && !confirmed && localStorage.getItem('rc_name') && !await choose(local ? '登入原本綁定的 Google 帳號，會接回這份進度。登入別的帳號，會改用那個帳號的角色，這台電腦上的角色會另外留一份備份。' : '登入會切換到 Google 帳號的進度。若要保留目前角色並同步，請先繼續冒險，再從遊戲選單綁定。')) {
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
        if (uid) stash(localStorage, uid, mine)
        kept = !!uid
      } catch (e) {}
      if (!saved && !kept && !await choose('最近的進度可能還沒存到雲端，這台電腦也沒有空間備份。現在登出可能遺失這段進度。仍要登出嗎？', '仍要登出')) {
        msg('已取消登出，角色維持原狀。')
        lock(false)
        return
      }
      leaving = true
      stopSync()
      // 這一頁不動本機資料：重試中的存檔讀到的仍是完整角色，不會把空資料送上雲端（Astra T115 重現）。
      // 重新整理後在任何遊戲程式啟動前，才清除這個帳號的本機資料（見 startAccount 開頭）。
      localStorage.setItem(SIGNOUT, (uid || '?') + (kept ? '' : '!') + '#' + loginOf(localStorage.getItem(SESSION_KEY)))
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
  // 這個帳號在這台有沒有還沒上雲的進度。分不清就等玩家選；沒選之前本機、備份、雲端都不動，也不能開始遊戲
  async function which(row) {
    const from = owned()
    let w = weigh(localStorage,user.id,row), n = -1
    if (w.way !== 'ask') return w
    job.login = true
    const start = $('bStart'), out = $('googleLogout'), m = row?.map1
    const picks = [undefined, ...w.open]   // undefined＝雲端那份
    const texts = picks.map(b => !b ? {text: m?.ls ? describe('雲端',m.ls,m.t) : '雲端：還沒有角色，從頭開始'} :
      b.kind !== 'odd' ? {text: describe('這台電腦',b.copy,Math.max(+b.copy.mp_svt || 0,+b.copy.mp_post || 0))} : {text: '這台電腦：有一份讀不出來的備份，會原樣留著', off: true})
    for (;;) {
      start.disabled = true
      n = await chooseCopy(texts)
      if (n >= 0) break
      msg('還沒選擇要用哪一份進度。每一份都還在，選好才能開始。')
      if (out) { out.hidden = false; out.onclick = logout }
      start.textContent = '選擇進度'
      start.disabled = false
      await new Promise(ok => { start.onclick = ok })
    }
    start.onclick = null
    if (out) out.hidden = true
    // 選的時候另一個分頁可能換了帳號、或又動過備份：從頭再來，不能照舊的畫面做
    const again = weigh(localStorage,user.id,row)
    if ((await session())?.id !== user.id || owned() !== from || again.open.map(b => b.key + b.text).join() !== w.open.map(b => b.key + b.text).join())
      throw new Error('選擇期間資料變了')
    job.login = false
    return { ...w, asked: true, use: picks[n] }
  }
  const stored = storedUser(raw)
  let user, why = 'user'
  try { user = await session() } catch (e) { record(failure(e),e); throw e }   // 連不上：標題自己重試，同時可以先玩
  // 憑證剛才還在、現在被元件刪了：問清楚是真的作廢，還是服務故障、或另一個分頁剛換新
  if (!user && stored && !cb.returned && !localStorage.getItem(SESSION_KEY) && keepRaw()) {
    why = await recheck()
    if (why === 'used') {
      if (!job.quiet) msg('正在確認登入狀態…')
      const next = await renewed(6000)
      if (next?.id === stored.id) { cool(); raw = localStorage.getItem(SESSION_KEY); why = 'user' }
      else if (next) why = 'left'
    }
    if (why === 'left' && !job.left?.()) { location.reload(); return new Promise(()=>{}) }
    if (why === 'user') user = await session()
  }
  const owner = localStorage.getItem(OWNER) || localStorage.getItem('mp_uid')
  // 換碼後才建立共用模組的身分快取，存檔器與對戰連線都從同一個 client 取 UID。
  if (user && (await wait(ensureSession())).id !== user.id) throw new Error('登入身分已變更')
  if (cb.returned && flow?.kind === 'link' && user?.id !== flow.uid) throw new Error('綁定身分不符')
  const change = user && (localStorage.getItem(SWITCH) || (owner && owner !== user.id) || (!owner && linked(user)))
  let row, pick = null
  if (change) {
    job.cloud = true
    if (!job.quiet) msg('正在讀取帳號進度…')
    row = data(await wait(client.rpc('player_get',{})))
    if ((await session())?.id !== user.id) throw new Error('登入身分已變更')
    if (!job.left?.()) pick = await which(row)
  }
  if (job.left?.()) throw new Error('玩家已先進遊戲')   // 以下到結束都沒有等待：不會在玩家進了遊戲之後才換掉本機資料
  if (change) {
    activate(localStorage,user.id,row,pick)
    if (pick.use) notice = [notice,'已接回這台電腦上還沒上雲的進度，會自動存到雲端。'].filter(Boolean).join('　')
    sessionStorage.removeItem('mp_reload')
  } else if (user) localStorage.setItem(OWNER,user.id)
  if (user) {
    localStorage.setItem(KIND,(linked(user) ? 'google:' : 'guest:')+user.id)
    localStorage.removeItem(KEPT)
  }
  // 有主人、卻沒有可用的憑證。角色還在就先玩本機；雲端那一份等憑證恢復（mp.js 會再試）或重新登入
  if (!user && (owner || localStorage.getItem(SWITCH))) {
    local = !localStorage.getItem(SWITCH) && !!(localStorage.getItem('rc_name') && localStorage.getItem('rc_look'))
    if (!local && (linked(storedUser(localStorage.getItem(KEPT)) || stored) || localStorage.getItem(KIND) === 'google:'+owner || localStorage.getItem(SWITCH))) {
      job.login = true
      login.hidden = false
      login.onclick = () => begin('login',true)
      msg('登入已失效，請重新登入。尚未同步本機資料。')
      return new Promise(()=>{})
    }
    // 只開過標題、還沒有角色的訪客：當新訪客從頭開始。舊身分的版本記號不能帶過去
    if (local && why === 'used') waiting = true
    // 說不準（服務忙、另一個分頁剛換新）又沒有角色：不能當成新訪客丟掉原本的身分。標題會自己重試
    if (!local && ['used','unknown','down'].includes(why)) throw new Error('暫時無法確認登入狀態')
    if (!local) for (const k of [...syncKeys, OWNER, KEPT, KIND]) localStorage.removeItem(k)
  }
  const label = accountLabel(user)
  login.hidden = !!label
  login.onclick = () => begin('login')
  const out = $('googleLogout')
  if (out) { out.hidden = !label; out.onclick = logout }
  // 標題的登入會切換角色。訪客要在遊戲內綁定才能帶走現有進度。
  const guestHint = localStorage.getItem('rc_name')
    ? '要保留訪客角色？請先「繼續冒險」，再到遊戲選單綁定 Google。'
    : '訪客若要換裝置遊玩，請先在遊戲選單綁定 Google。'
  msg([notice, local ? why === 'used' ? WAITING : why === 'unknown' ? UNKNOWN : why === 'down' ? '登入服務暫時連不上。先用這台電腦的進度玩，連上後會自動存到雲端。' : '這台電腦的登入已失效，角色還在。可以先繼續玩，進度存在這台電腦。綁定過 Google 的話，重新登入就會接回雲端。' : label].filter(Boolean).join('　') || guestHint)
  let active = user?.id || (local ? owner : undefined)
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
      if (checking || local) return   // 本來就沒有登入，只是又試了一次還是不行
      // 其他分頁的通知，或另一頁已寫入新憑證：同一個人的憑證還在，就不是登出
      const held = localStorage.getItem(SESSION_KEY)
      if (held && ours(held)) { raw = held; return }
      // 先放回憑證再查原因。不能在這個回呼裡等登入元件，它自己還鎖著
      if (keepRaw()) setTimeout(() => recheck().then(async r => {
        if (r === 'used') await renewed(6000)
        if (r === 'used' && waiting) return   // 已經說過在等，不重複跳
        settle(r, look, { restored, lost, wait: waitTab, left: () => { stopSync(); location.reload() } })
      }), 0)
      else { stopSync(); location.reload() }
    } else if (s?.user && s.user.id !== active && (active || linked(s.user))) {
      stopSync()
      location.reload()
    } else if (s?.user) {
      raw = localStorage.getItem(SESSION_KEY)
      local = waiting = false
      if (active) return
      active = s.user.id
      localStorage.setItem(OWNER,active)
      localStorage.setItem(KIND,(linked(s.user) ? 'google:' : 'guest:')+active)
    }
  })
  // 玩到一半才確定憑證作廢：不在戰鬥中突然重開，由 mp.js 在右上角說明、進度照樣存在這台電腦；還在標題畫面就直接重查。憑證留一份，重新載入後還會再試
  function lost() {
    keep()
    if (document.getElementById('load')) { stopSync(); location.reload(); return }
    window.dispatchEvent(new CustomEvent('rc:account-lost'))
    renewed(0).then(restored)
  }
  // 等不到另一個分頁：不說失效、不擋遊戲，進度先存本機。新憑證一到就接上
  function waitTab() {
    waiting = true
    if (document.getElementById('load')) msg(WAITING)
    window.dispatchEvent(new CustomEvent('rc:account-wait', { detail: WAITING }))
    renewed(0).then(restored)
  }
  if (waiting) renewed(0).then(restored)
  // 新憑證進來了：確認還是同一個人才接著玩，畫面上的說明由 mp.js 收起來
  function restored() {
    const next = localStorage.getItem(SESSION_KEY)
    if (storedUser(next)?.id !== active) { stopSync(); location.reload(); return }
    raw = next
    local = waiting = false
    cool()
    if (document.getElementById('load')) msg('登入狀態已恢復。')
    window.dispatchEvent(new CustomEvent('rc:account-back'))
  }
  // 能操作之前先記下這台進度的起點（內容、主人）。弱網時多人模組和雲端都晚到，這之後玩出來的才分得出是新進度
  if (!local) seedBase(localStorage, owned())
  window.RC_ACCOUNT = { get waiting() { return waiting }, cool, get log() { return seen.slice() } }
  return {
    linked: !!label, local, why: local ? why === 'user' || why === 'left' ? 'gone' : why : '', used: waiting ? tokenOf(raw) : '',
    mount(dialog) {
      const button = dialog.querySelector('#linkGoogle')
      menu = dialog.querySelector('#accountMenu')
      // note＝現在沒有存上雲端的說明（mp.js 的 cloudNote）；空的就是一切正常。每次打開選單都重畫
      this.paint = note => {
        menu.textContent = note || label || '訪客限此瀏覽器。綁定後，可在其他裝置用同一個 Google 帳號登入。'
        button.hidden = !!label || local || !!note
      }
      this.paint(local ? '進度只存在這台電腦。' : '')
      button.onclick = () => begin('link')
      const out = dialog.querySelector('#unlinkGoogle')
      if (out) { out.hidden = !label; out.onclick = logout }
    }
  }
}

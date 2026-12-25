// 12-21 隱藏任務接進地圖（規格 dev/docs/hidden/spec.md）。由 side_game 在委託板建好後掛上（共用 ctx、委託板事件）。
// 這裡處理：互動點（魚簍、石台、鐘樓潮燈、郵筒、任務步驟）、暫代人物（複製城裡 NPC 模型）、只在自己畫面的夜色／雨／燈光／繩梯／紙鶴、
// 伺服器擲骰（示範模式一律擲中、不寫名額）、獎勵待發清單（稱號、外觀、天賦球；接口還沒上線就留著，之後自動補發）。
import { ITEMS } from '../../../js/core.js'
import { createHidden, demoAllowed } from './hidden_quests.mjs'
import { createRoller, createStepSender, sendAcks, basketForBounty, watchBoard, createStatusPoller, grantReward, sceneKey, watchQuest, createLifeGuard, syncOnce, createTitleVerifier, createCosmeticVerifier } from './hidden_server.mjs'
import { segmentAt } from './weather.mjs'

const COLOR = '#c9a6ff'
// 新物品：空白信紙（郵管站伊蓮賣 5 金）、〈千羽迴信〉天賦球。0.17 起由 inventory.mjs 在背包讀檔前登記（Astra 審查第 1 項），
// 說明文字 CRANES_DESC 也只放在 inventory.mjs，這裡轉出給既有呼叫端；if (!ITEMS.x) 防呆保留，誰先載入都是同一份資料
import { CRANES_DESC } from './inventory.mjs'
export { CRANES_DESC }
if (!ITEMS.blank_letter) ITEMS.blank_letter = { name: '空白信紙', glyph: '箋', color: '#efe6cf', desc: '沒有字的信紙。伊蓮說，有人會買來寄給不在的人。', buy: 5, max: 9 }

const ITEM_NAME = { orb_thousand_cranes: ITEMS.orb_thousand_cranes.name }
// 伺服器核對的最終步驟（hidden_finish：渡船 4、第八盞燈 2、郵筒 4）
const FINAL = { ferry: 4, eighth: 2, letter: 4 }

// ============================================================================
// 隱藏任務總開關（12-21 製作人與 Astra 決定：0.16 正式站先不開放限量名額）
//   false：正式模式完全停用——不查伺服器（任何 rpc 都不送）、不登記隱藏任務互動點、不顯示老船工、伊蓮不賣空白信紙、
//          博特不給線索、魚簍不扣獸肉。就算有人先執行了資料庫指令，正式站也不會開放。
//   委託板（含第二幕 b16 魚簍交件、b17）與每天上限完全不受影響；示範模式（?hiddendemo，只在預覽站與本機）照常可用。
//   開放前要做的事與怎麼打開：見 dev/docs/hidden/spec.md「開放前要做的事」。
export const HIDDEN_LIVE = false
// ============================================================================

// 測試專用：總開關的覆寫（__testLive）只在 node 測試（沒有 window）才接受；瀏覽器頁面一律照 HIDDEN_LIVE，任何參數都打不開。
const testLive = (v) => (typeof window === 'undefined' && typeof v === 'boolean' ? v : HIDDEN_LIVE)
export async function mountHidden(ctx, { board, data, mainDone, __testLive }) {
  const { THREE, scene, E, ground, qui } = ctx
  const host = location.hostname
  // P1-1：示範模式只看網域（本機、預覽站），不看 ?dev
  const demo = new URLSearchParams(location.search).has('hiddendemo') && demoAllowed(host)
  // 時間一律用伺服器的台灣時間（伺服器時鐘差每 10 分鐘對一次）；示範模式另外可以把時鐘、潮汐、天氣撥到想拍的樣子
  const D = { offset: 0, tide: null, rain: null, full: {} }
  // 總開關：示範模式不受影響；正式模式關閉時跟「伺服器缺表」一樣安靜停用，而且連問都不問
  const live = demo || testLive(__testLive) === true
  // P1-4：伺服器有沒有隱藏任務（表、函式）。unknown＝還沒問到（先當停用）；off＝確定沒有或總開關關閉（安靜停用）；示範模式一律 on
  let avail = demo ? 'on' : live ? 'unknown' : 'off'
  // 第三輪 P2：可以同步獎勵（伺服器回 ok 的帳號）；訪客可以看線索但不同步獎勵、不送記號
  let rewardsOk = demo
  // 換角時序（P2）：實例有效＝還沒銷毀、初始化時的角色＝目前 rc_cid、分頁可寫入；失效就停止處理，待發與待送記號留給有效的實例
  const guard = createLifeGuard({
    cid: ctx.cid,
    // P2-4：rc_cid 被移除或讀取失敗＝無效（不回退成初始化時的角色）
    currentCid: () => {
      try {
        return globalThis.localStorage?.getItem('rc_cid') ?? null
      } catch (e) {
        return null
      }
    },
    writable: () => globalThis.RCMP?.writable !== false,
  })
  const valid = () => guard.valid()
  let sceneSig = '' // 場景互動點指紋（refresh 時更新）
  let server = 0
  const now = () => Date.now() + server + (demo ? D.offset : 0)
  // 雨夜的「雨」：用跟伺服器同一個天氣排程公式算這一刻（不看本機時鐘）
  const raining = () => (demo && D.rain !== null ? D.rain : segmentAt(now()).seg.kind === 'rain')
  const tide = () => (demo && D.tide) || ctx.tide()
  const H = createHidden(data, {
    // 示範模式用獨立的測試存檔（rcdemo_ 開頭，不會同步到雲端），限定物一律不寫進正式存檔
    key: (demo ? 'rcdemo_hidden_' : 'rc_hidden_') + ctx.cid,
    storage: ctx.store,
    ownsPermanent: (kind, id) => ctx.rewards?.()?.[kind === 'title' ? 'titles' : 'cosmetics']?.has(id) === true,
    now,
    tide,
    rain: raining,
    mainDone,
    writable: () => globalThis.RCMP?.writable !== false,
    demo,
    enabled: () => avail === 'on',
    alive: () => valid(), // P2-3：實例失效時引擎的任何寫入都安靜拒絕（對話回呼、延遲回呼、示範工具都擋得住）
  })
  // P2-2：送出前、等 Supabase client 回來後都檢查實例
  // 總開關關閉：任何 rpc 都不送（valid 恆為假）
  const roller = createRoller({ demo, client: ctx.sbClient, name: () => ctx.charName(), cid: () => ctx.cid, now, valid: () => live && valid() })
  // 進度依序送到伺服器（只收原步重送或前進一步；失敗會重送，定時器也會補送）；P2-1：每次送出、等待重送後都檢查實例
  const steps = createStepSender(roller.progress, { valid })
  async function syncClock() {
    if (!valid()) return // P3-1：分頁被接管、換角、已銷毀就不校時
    const o = await roller.offset()
    if (o !== null && valid()) server = o
  }
  const clockTimer = demo || !live ? 0 : setInterval(syncClock, 600000)
  if (!demo && live) syncClock()
  const T = data.targets
  const inv = () => ctx.inv()

  // ---------- 對話 ----------
  function say(speaker, lines, opts = {}) {
    if (!lines?.length || !valid()) return false
    if (qui.chat(speaker, lines, { title: '隱藏任務', endLabel: '繼續', ...opts })) return true
    qui.notify(lines.join(''))
    return false
  }
  H.subscribe((e) => {
    if (e.type === 'dialog') {
      const d = e.dialog
      setTimeout(() => {
        // P2-3：對話開著時換角／分頁被接管／銷毀，按鈕回呼不准再確認任務
        if (!valid()) return H.cancel()
        if (!qui.chat(d.speaker, d.lines, { title: '隱藏任務　' + d.title, endLabel: d.last ? '完成' : '繼續', done: () => (valid() ? H.confirm() : H.cancel()), cancel: () => H.cancel() })) H.cancel()
      }, 0)
    } else if (e.type === 'say') setTimeout(() => say(e.speaker || data.quests[e.quest]?.title || '隱藏任務', e.lines), 0)
    else if (e.type === 'hint') qui.notify(e.text)
    else if (e.type === 'near') nearMiss(e.quest, e.path)
    else if (e.type === 'started') {
      ctx.toast('隱藏任務：' + e.title)
      ctx.audio('quest/accept', 1)
      cloud()
    } else if (e.type === 'completed') done(e)
    else if (e.type === 'playEvent') play(e)
    // 保留中的進度記到伺服器（斷線、關遊戲回來接著做）
    // 最後一步看完時（已完成），把最終步驟記上去再請伺服器確認完成
    if (e.type === 'change' && !demo && avail === 'on') for (const id of ['ferry', 'eighth', 'letter']) if (H.step(id) !== undefined && H.res(id)) wantStep(id)
    if (e.type !== 'hint') refresh()
  })
  const cloud = () => {
    try {
      globalThis.__save?.now?.('quest')
    } catch (e) {}
  }

  // ---------- 擲骰 ----------
  let rolling = false
  async function roll(id, path) {
    if (rolling) return
    rolling = true
    try {
      if (!valid()) return
      const res = demo && D.full[id] ? await roller.demoFull(id) : await roller.roll(id, path)
      if (!valid()) return // 回應晚到、實例已失效：不動引擎
      H.rolled(id, res, path)
      if (id === 'eighth' && path === 'explore' && res?.result === 'win') lampReply(0)
      // v7：訪客擲中：先講清楚要綁定 Google 才能領獎、名額保留到什麼時候
      if (guest && !demo && res?.result === 'win') qui.notify('你目前是訪客：任務完成後要綁定 Google 帳號才能領取獎勵。名額保留到 ' + (Number.isFinite(res.held_until) ? twTime(res.held_until) + '（台灣時間）' : '48 小時後') + '。', '', 9000)
    } finally {
      rolling = false
    }
  }
  // 委託路：交件當下擲
  board.subscribe((e) => {
    if (e.type !== 'reward') return
    const r = H.bounty(e.card, board.card(e.card)?.done ?? 0)
    if (r) setTimeout(() => roll(r.roll, r.path), 1200)
  })

  // ---------- 獎勵（稱號、外觀、天賦球；接口還沒上線就留在待發清單） ----------
  const demoGot = []
  let lastWaiting = ''
  function flush(current = null) {
    if (!valid()) return H.pending().length // 實例失效（換角、分頁被接管、已銷毀）：不發，留給有效的實例
    const sent = [], waiting = []
    for (const p of H.pending()) {
      let ok = false
      if (demo) {
        // 示範模式：限定稱號、外觀、天賦球不寫進正式存檔，只記在示範紀錄
        demoGot.push(p.kind + ':' + p.id)
        H.settle(p.kind, p.id)
        continue
      }
      // 先查目前角色是否已正式持有（#316 的 __titles.has／__cosmetics.has）；已持有＝已發，直接走領獎記號
      if (!live || !rewardsOk || avail !== 'on' || !valid()) break
      ok = grantReward(p, { ...ctx.rewards?.(), inv: p.kind === 'item' ? inv() : null })
      // 發到身上才算數；領獎記號另外排進待確認清單，ACK 成功才拿掉（P1-3）
      if (ok && H.settle(p.kind, p.id)) sent.push(p)
      else waiting.push(p)

    }
    if (!demo) {
      ackNow()
      const signature = waiting.map(p=>p.kind+'/'+p.id).join(',')
      if (sent.length || current || signature !== lastWaiting) {
        lastWaiting = signature
        const line = []
        if (sent.length) line.push((current ? '獲得　' : '補發　') + sent.map(rewardName).join('、'))
        if (waiting.length) line.push('待補發　' + waiting.map(rewardName).join('、'))
        if (line.length) qui.notify(line.join('　'), '', 9000)
      }
    }
    return H.pending().length
  }
  let acking = false
  async function ackNow() {
    if (acking || demo || avail !== 'on' || !rewardsOk) return
    acking = true
    try {
      await sendAcks(H, roller, () => rewardsOk && valid())
    } finally {
      acking = false
    }
  }
  // 進度依序送；伺服器說保留過期：停掉這個任務的發送器、取消本機進度（P2-1）
  function wantStep(id) {
    const res = H.res(id)
    steps.want(id, res, H.step(id)).then((r) => {
      if (r.result === 'expired' && H.res(id) === res && valid()) {
        steps.drop(id)
        H.expire(id)
      }
    })
  }
  // v7：訪客（沒綁 Google）也能擲骰、保留名額、做任務；完成時要已綁定 Google 才發獎
  const guestWait = {},
    guestTold = {}
  const twTime = (ms) => {
    const d = new Date(ms + 8 * 3600e3)
    return d.getUTCMonth() + 1 + ' 月 ' + d.getUTCDate() + ' 日 ' + String(d.getUTCHours()).padStart(2, '0') + ':' + String(d.getUTCMinutes()).padStart(2, '0')
  }
  // 綁定入口：用設定裡現有的「綁定 Google（保留目前角色）」流程
  function linkGoogle() {
    const b = document.getElementById('linkGoogle')
    if (b && !b.disabled) {
      b.click()
      return true
    }
    qui.notify('請從選單的「設定」綁定 Google 帳號（保留目前角色）。')
    return false
  }
  function guestPrompt(id, until) {
    if (guestTold[id] || !valid()) return
    guestTold[id] = true
    const when = Number.isFinite(until) ? '名額保留到 ' + twTime(until) + '（台灣時間）' : '名額保留 48 小時'
    say(data.quests[id].title, ['你完成了這個隱藏任務。', '綁定 Google 帳號後才能領取獎勵。' + when + '，期限內沒有綁定，名額會放回去給別人。', '請用「沒玩過登界」的 Google 帳號綁定。如果那個帳號已經有角色，會綁定失敗，這次搶到的任務名額也會不見。'], {
      choices: ['綁定 Google（保留目前角色）', '晚點再說'],
      done: (i) => {
        if (i === 0 && valid()) linkGoogle()
      },
    })
  }
  // 完成要伺服器確認（保留中、未過期），確認了才發獎；沒連上的話之後再試
  let finishing = false
  async function confirmDone() {
    if (finishing || avail !== 'on' || !rewardsOk || !valid()) return
    finishing = true
    try {
      for (const id of H.unconfirmed()) {
        if (!valid()) break
        // 先把進度一步一步送到最終步驟（伺服器要恰好等於最終步驟才收交件）；沒送到就等下一輪定時器
        const pr = await steps.want(id, H.res(id), FINAL[id])
        if (!valid()) break
        if (pr.result === 'expired') {
          H.finished(id, false)
          continue
        }
        if (pr.result !== 'ok' && pr.result !== 'done') continue
        if (guestWait[id] > Date.now()) continue // v7：訪客還沒綁定，一分鐘問一次就好
        const r = await roller.finish(id, H.res(id))
        if (!valid()) break
        if (r.result === 'done') {
          delete guestWait[id]
          if (H.finished(id, true, r.parts)) flush(id)
        } else if (r.result === 'expired') H.finished(id, false)
        else if (r.result === 'need_google') {
          // v7：訪客完成了，但要綁定 Google 才發獎；名額保留到期限（期限內沒綁定，伺服器會放回名額）
          guestWait[id] = Date.now() + 60000
          guestPrompt(id, r.held_until)
        }
      }
    } finally {
      finishing = false
    }
  }
  function rewardName({quest, kind, id}) {
    const r = data.quests[quest].reward
    if (kind === 'title') return '稱號《' + r.titleName + '》'
    if (kind === 'cosmetic') return '外觀〈' + r.cosmeticName + '〉（' + r.stats + '）'
    return ITEM_NAME[id] || id
  }
  function demoReward(quest) {
    const r = data.quests[quest].reward
    const parts = ['title','cosmetic','item'].filter(k=>r[k]).map(kind=>rewardName({quest,kind,id:r[kind]}))
    flush()
    qui.notify('獲得　' + parts.join('、') + '　（示範模式：不寫入正式存檔）', '', 9000)
  }
  function done(e) {
    ctx.toast('隱藏任務完成：' + e.title)
    ctx.audio('quest/done', 1)
    cloud()
    dusk(false)
    if (demo) demoReward(e.quest)
    else confirmDone()
  }
  const flushTimer = setInterval(() => {
    if (!valid()) return
    if (!demo && avail !== 'on') return
    if (H.pending().length) flush()
    if (!demo && H.acks().length) ackNow()
    if (!demo && H.unconfirmed().length) confirmDone()
    // 進行中的：上一輪重送用完次數還沒送到的，再補送
    if (!demo) for (const id of ['ferry', 'eighth', 'letter']) if (H.step(id) !== undefined && H.res(id) && steps.behind(id)) wantStep(id)
  }, 5000)
  // 重連：伺服器保留中的名額接著做、本機進行中但保留已過期的取消、伺服器已完成但本機沒紀錄的補上
  // P1-1／P1-2：恢復一律照伺服器的紀錄、核對領獎角色（H.sync）；P1-4：伺服器沒有隱藏任務就安靜停用
  function setAvail(v) {
    if (avail === v) return
    avail = v
    refresh()
  }
  // 回 'on'／'off'／'error'（給輪詢器排下一次）
  let bindDone = false
  let guest = false // v7：伺服器說這個帳號還沒綁 Google
  async function syncStatus() {
    if (demo) return 'on'
    // v6：先登記目前角色（第一次登記時綁定到這個帳號；訪客也先綁，避免角色編號外流後被搶先綁走）
    //     有結果（登記好／已被別的帳號登記）就不再問；伺服器還是 v5（沒有這個函式）、沒登入、連不上：下次輪詢再試
    if (!bindDone) {
      const b = await roller.bind()
      bindDone = b?.result === 'ok' || b?.result === 'taken' || b?.result === 'limit'
    }
    // 送出前、回來後都檢查實例（syncOnce）；缺表：安靜停用；訪客（need_google）：可以看線索，但不同步獎勵（不發、不送記號）
    // 訪客、缺表回 'off' 給輪詢器（每 5 分鐘再問）；清舊待發時存檔寫不進去回 'error'（退避後再同步）
    const r = await syncOnce({
      roller,
      H,
      cid: ctx.cid,
      guard,
      onAccess: (acc) => {
        guest = !!acc.guest
        rewardsOk = acc.rewards
        setAvail(acc.avail)
      },
    })
    if (r === 'on' || (r === 'error' && rewardsOk)) {
      flush()
      refresh()
    }
    return r
  }
  // 第二輪 P2：暫時連不上 5、15、30、60 秒退避；確定缺表每 5 分鐘再問，建表後不用重整就恢復
  const poller = demo || !live ? null : createStatusPoller({ check: syncStatus })
  poller?.run()

  // ---------- 畫面：夜色、淡出、示範標示 ----------
  const css = document.createElement('style')
  css.textContent = `#rcHidDusk{position:fixed;inset:0;pointer-events:none;z-index:1;opacity:0;transition:opacity 2.5s;background:radial-gradient(ellipse at 50% 35%,rgba(40,50,95,.25),rgba(8,12,36,.62));mix-blend-mode:multiply}
#rcHidDusk.on{opacity:1}
#rcHidFade{position:fixed;inset:0;pointer-events:none;z-index:60;background:#05070d;opacity:0;transition:opacity .9s}
#rcHidFade.on{opacity:1}
#rcHidDemo{position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:61;pointer-events:none;font:600 13px system-ui;color:#ffe9a8;background:#2a1f3acc;border:1px solid #c9a6ff88;border-radius:12px;padding:2px 12px}
#rcHidCap{position:fixed;left:50%;bottom:150px;transform:translateX(-50%);z-index:62;pointer-events:none;max-width:86vw;text-align:center;font:700 26px/1.5 'Noto Sans TC',system-ui;color:#fff;text-shadow:0 2px 6px #000,0 0 16px #000;opacity:0;transition:opacity .6s}
#rcHidCap.on{opacity:1}
#rcHidCap small{display:block;font:500 17px/1.5 'Noto Sans TC',system-ui;color:#ffe9a8}`
  document.head.append(css)
  const dk = Object.assign(document.createElement('div'), { id: 'rcHidDusk' })
  const fd = Object.assign(document.createElement('div'), { id: 'rcHidFade' })
  document.body.append(dk, fd)
  if (demo) document.body.append(Object.assign(document.createElement('div'), { id: 'rcHidDemo', textContent: '隱藏任務示範模式（一律擲中、不寫入名額）' }))
  const dusk = (on) => dk.classList.toggle('on', !!on)
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  async function fade(fn) {
    fd.classList.add('on')
    await sleep(1000)
    try {
      await fn?.()
    } finally {
      await sleep(400)
      fd.classList.remove('on')
      await sleep(900)
    }
  }

  // ---------- 暫代人物（複製城裡的 NPC 模型，只在自己畫面） ----------
  const actors = {}
  async function actor(key, model, x, y, face, show) {
    let a = actors[key]
    if (!show) {
      if (a?.g) a.g.visible = false
      if (a) a.want = false
      return
    }
    if (!a) {
      a = actors[key] = { want: true, g: null }
      try {
        const o = await ctx.npcModel(model)
        a.g = o.g
        a.mx = o.mx
        scene.add(o.g)
      } catch (e) {
        console.log('hidden actor fail', model, e && e.message)
        return
      }
    }
    a.want = true
    if (!a.g) return
    a.g.visible = true
    a.g.position.copy(E(x, y, ground(x, y)))
    a.g.rotation.y = Math.atan2(face[0] - x, -(face[1] - y))
  }

  // ---------- 標記、互動點 ----------
  const marks = new Map()
  function label(key, x, y, text, lift = 3) {
    let o = marks.get(key)
    if (!o) {
      const d = document.createElement('div')
      d.className = 'lb qmk rcs-lb'
      d.style.borderLeftColor = COLOR
      d.style.color = COLOR
      o = { X: x, Y: y, y: ground(x, y) + lift, d, cat: 'quest', maxD: 160 }
      ctx.addLabel(o)
      marks.set(key, o)
    }
    o.X = x
    o.Y = y
    o.y = ground(x, y) + lift
    if (o.d.textContent !== text) o.d.textContent = text
  }
  const inter = new Map()
  function refresh() {
    if (guard.destroyed || !valid()) return // 已銷毀或失效的實例不再登記互動點
    sceneSig = sceneKey(H, board)
    const want = new Map(),
      keep = new Set()
    const pts = H.points()
    // 隱藏任務停用時，第二幕委託〈克雷渡的空魚簍〉的交件點還是要能互動（委託板把這個點交給隱藏任務接）
    if (basketForBounty(board, pts)) pts.push({ ...T.ferry_basket, target: 'ferry_basket', kind: 'basket', quest: 'ferry' })
    for (const p of pts) {
      const verb = p.kind === 'basket' ? '查看' : p.kind === 'lamp' ? '打燈號' : p.kind === 'mailbox' ? '查看' : p.target === 'ferry_old' || p.target === 'ferry_man' ? '對話' : '調查'
      want.set('hid:' + p.target, [p.x, p.y, verb + '（' + p.name + '）', p.radius ?? 2.6])
      if (p.kind === 'step') {
        keep.add('step:' + p.target)
        label('step:' + p.target, p.x, p.y, '◆ ' + p.name)
      }
    }
    // 名額滿了之後的痕跡（看得到，互動會念出完成者）
    // P2（複驗 e74784f）：隱藏任務停用（總開關關閉、伺服器缺表）時，舊存檔裡的進行中、名額滿紀錄不顯示任何場景（只留 b16 魚簍）
    const st = H.enabled() ? H.state() : { full: {}, done: {}, active: {} }
    if (st.full.ferry) keep.add('trace:ferry'), label('trace:ferry', T.ferry_stone.x, T.ferry_stone.y, '刻著名字的木板', 1.6)
    if (st.full.eighth) keep.add('trace:eighth'), label('trace:eighth', T.eighth_mark.x, T.eighth_mark.y, '第八道刻痕', 1.6)
    if (st.full.letter) keep.add('trace:letter'), label('trace:letter', T.letter_box.x, T.letter_box.y, '鎖孔上的小牌子', 2.2)
    if (H.enabled() && H.open('ferry') && !st.done.ferry) keep.add('npc:ferry_old'), label('npc:ferry_old', T.ferry_old.x, T.ferry_old.y, '老船工', 2.4)
    if (st.active.ferry !== undefined && st.active.ferry <= 3) keep.add('npc:ferry_man'), label('npc:ferry_man', T.ferry_man.x, T.ferry_man.y, '末班渡工', 2.4)
    for (const k of [...marks.keys()])
      if (!keep.has(k)) {
        ctx.removeLabel(marks.get(k))
        marks.delete(k)
      }
    for (const id of inter.keys())
      if (!want.has(id)) {
        ctx.removeInteract(id)
        inter.delete(id)
      }
    for (const [id, [x, y, t, r]] of want) {
      const sig = t + x + y + r
      if (inter.get(id) === sig) continue
      ctx.addInteract(id, x, y, t, r)
      inter.set(id, sig)
    }
    // 暫代人物與場景
    actor('old', 'sid', T.ferry_old.x, T.ferry_old.y, [T.ferry_basket.x, T.ferry_basket.y], H.enabled() && H.open('ferry') && !st.done.ferry)
    const fs = st.active.ferry
    const far = fs === 4
    actor('man', 'oren', far ? T.ferry_far.x + 1.5 : T.ferry_man.x, far ? T.ferry_far.y + 1 : T.ferry_man.y, far ? [T.ferry_far.x, T.ferry_far.y] : [T.ferry_rope.x, T.ferry_rope.y], fs !== undefined)
    ladder(st.active.eighth !== undefined)
    dusk(fs !== undefined || st.active.eighth !== undefined || st.active.letter !== undefined)
    if (st.active.letter === undefined && rainOn) rain(false)
  }

  // ---------- 演出 ----------
  let ladderG = null
  function ladder(on) {
    if (on && !ladderG) {
      const g = new THREE.Group()
      const mat = new THREE.MeshStandardMaterial({ color: 0x8a6a42, roughness: 0.9 })
      // 廣場外緣的互動點同時是梯腳。往塔心偏移會取到樓層。
      const { x, y } = T.eighth_ladder,
        g0 = ground(x, y),
        top = towerTop() - 2.15
      // 梯身留在牆外，兩條繩頭向內固定在上簷。
      const h = top - g0
      for (const s of [-0.28, 0.28]) {
        const r = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, h, 5), mat)
        r.position.set(s, h / 2, 0)
        g.add(r)
        const tie = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.45, 5), mat)
        tie.rotation.x = Math.PI / 2
        tie.position.set(s, h, 0.725)
        g.add(tie)
      }
      for (let k = 0.4; k < h; k += 0.42) {
        const r = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.04, 0.06), mat)
        r.position.set(0, k, 0)
        g.add(r)
      }
      g.position.copy(E(x, y, g0))
      g.rotation.y = Math.atan2(565 - x, -(255 - y))
      ladderG = g
      scene.add(g)
    }
    if (ladderG) ladderG.visible = !!on
  }
  const towerTop = () => ground(565, 255)
  let rainOn = false,
    rainPrev = null
  function rain(on) {
    const W = globalThis.__wx
    if (!W) return
    if (on && !rainOn) {
      rainPrev = W.forced ?? null
      W.force('rain')
    } else if (!on && rainOn) W.force(rainPrev)
    rainOn = on
  }
  // 紙鶴：小小的白色紙片，從 (x,y) 往上盤旋飛走
  const birds = []
  const birdGeo = new THREE.ConeGeometry(0.12, 0.34, 3)
  const birdMat = new THREE.MeshBasicMaterial({ color: 0xfaf6ea })
  function cranes(x, y, n, spread) {
    const g0 = ground(x, y) + 1.2
    for (let i = 0; i < n; i++) {
      const m = new THREE.Mesh(birdGeo, birdMat)
      m.rotation.x = Math.PI / 2
      m.position.copy(E(x, y, g0))
      scene.add(m)
      const a = Math.random() * 6.28
      birds.push({ m, t: -Math.random() * 1.5, a, r: 0.5 + Math.random() * spread, up: 1.2 + Math.random() * 2.2, w: (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random()), x, y, g0 })
    }
  }
  let seaLight = null
  function eighthLight() {
    // 河口外的海面上：一盞只在自己畫面的燈，閃三下
    const X = 625,
      Y = -60
    if (!seaLight) {
      seaLight = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 8), new THREE.MeshBasicMaterial({ color: 0xfff0b0, fog: false }))
      scene.add(seaLight)
    }
    seaLight.position.copy(E(X, Y, 6))
    seaLight.visible = true
    for (let k = 0; k < 3; k++) setTimeout(() => ctx.flash(E(X, Y, 6), 26, 0xfff0b0, 0.7), 900 + k * 800)
    setTimeout(() => ctx.beam(X, Y, 6, Math.atan2(T.eighth_eaves.x - X, T.eighth_eaves.y - Y), 4), 3400)
    setTimeout(() => {
      if (seaLight) seaLight.visible = false
    }, 14000)
  }
  function lampFlash(reply) {
    const g = ground(T.eighth_lamp.x, T.eighth_lamp.y)
    for (let k = 0; k < 3; k++) setTimeout(() => ctx.flash(E(565, 255, g + 4), 5, 0xffe3a0, 0.45), k * 650)
    if (reply) lampReply(2400)
  }
  function lampReply(delay) {
    for (let k = 0; k < 3; k++) setTimeout(() => valid() && ctx.flash(E(625, -60, 6), 18, 0xfff0b0, 0.5), delay + k * 650)
  }
  // 沒中：很淡的「差一點」——遠處閃一下就熄（不像擲中時的三下回光，也不出現人物）
  function nearMiss(id, path) {
    if (path !== 'explore' || !valid()) return
    if (id === 'eighth') setTimeout(() => valid() && ctx.flash(E(625, -60, 6), 9, 0xfff0b0, 0.16), 500)
    else if (id === 'ferry') {
      const p = T.ferry_far
      setTimeout(() => valid() && ctx.flash(E(p.x, p.y, ground(p.x, p.y) + 1.5), 3, 0xffd27a, 0.18), 400)
    } else if (id === 'letter') {
      const p = T.letter_box
      ctx.flash(E(p.x, p.y, ground(p.x, p.y) + 1.1), 1.2, 0xffe9b0, 0.14)
    }
  }
  async function play(e) {
    const id = e.id
    if (id === 'bowLight') {
      const p = T.ferry_lamp
      ctx.flash(E(p.x, p.y, ground(p.x, p.y) + 1.2), 4, 0xffd27a, 1.2)
      lamps.push({ x: p.x, y: p.y, until: Infinity, q: 'ferry' })
    } else if (id === 'cross') {
      await fade(() => valid() && ctx.teleport(T.ferry_far.x, T.ferry_far.y))
      if (!valid()) return
      refresh()
      H.pulse()
    } else if (id === 'climb') {
      await fade(() => valid() && ctx.teleport(564.4, 255.5))
      if (!valid()) return
      H.pulse()
    } else if (id === 'eighthLight') {
      ctx.cine(625, -60, 8, 9)
      eighthLight()
    } else if (id === 'descend') {
      await fade(() => valid() && ctx.teleport(T.eighth_ladder.x - 1.2, T.eighth_ladder.y - 1))
    } else if (id === 'rain') rain(true)
    else if (id === 'crane') {
      const [x, y] = e.target === 'crane1' ? [T.crane1.x, T.crane1.y] : ctx.where()
      cranes(x, y, 1, 0.3)
    } else if (id === 'cranes') {
      cranes(T.letter_box.x, T.letter_box.y, 140, 6)
      setTimeout(() => rain(false), 9000)
    } else if (id === 'springFound') return
  }
  // 船頭燈：做完的那段時間持續亮著
  const lamps = []

  // ---------- 互動 ----------
  const food = () => (inv()?.count('meat') ?? 0) > 0
  // 扣背包一律走 trade（一次寫入，失敗會回報）
  const takeFood = () => !!inv()?.trade?.({ remove: [['meat', 1]] })?.ok
  const paper = () => (inv()?.count('blank_letter') ?? 0) > 0
  const takePaper = () => !!inv()?.trade?.({ remove: [['blank_letter', 1]] })?.ok
  function onInteract(e) {
    const id = String(e.detail?.id || '')
    if (!id.startsWith('hid:')) return
    // P2-3：實例失效（換角、分頁被接管、已銷毀）不處理任何互動（魚簍投餵、b16 交件、潮燈、郵筒、線索）
    if (!valid()) return
    const target = id.slice(4)
    if (H.interact(target)) return
    if (target === 'ferry_basket') {
      // 委託〈克雷渡的空魚簍〉：先交委託的乾餅（不扣背包）
      if (board.card('b16')?.state === 'active' && board.reach('b16', 'basket1')) {
        ctx.audio('loot', 0.7)
        return say('空魚簍', ['你把蜜拉給的乾餅放進空魚簍。', '竹條輕輕晃了一下，像有人點了點頭。（回委託板交件）'])
      }
      const r = H.basket(food, takeFood)
      if (!r) return // 隱藏任務停用：只保留上面委託〈克雷渡的空魚簍〉的交件，不扣獸肉、不說話
      if (r.fed) ctx.audio('loot', 0.7)
      return say('空魚簍', r.lines)
    }
    if (target === 'eighth_lamp') {
      const r = H.lamp()
      if (!r) return
      if (r.press) {
        const g = ground(565, 255)
        ctx.flash(E(565, 255, g + 4), 3.5, 0xffe3a0, 0.35)
        ctx.audio('lampFlash', 0.5)
        return
      }
      if (r.flash) {
        // 對岸回光只在確定開始時（委託路擲中過的當晚）；要擲的等伺服器結果（擲中才回光，沒中只有很淡的一閃）
        lampFlash(!!r.reply)
        ctx.audio('lampFlash', 0.8)
      }
      if (r.climb) return say('鐘樓', ['你踩著繩梯又爬上了鐘樓頂。'], { done: () => valid() && fade(() => valid() && ctx.teleport(564.4, 255.5)) })
      if (r.roll) return setTimeout(() => roll(r.roll, r.path), 3200)
      if (r.lines?.length) setTimeout(() => say('鐘樓下的潮燈', r.lines), r.flash ? 3200 : 0)
      return
    }
    if (target === 'letter_box') {
      const r = H.mailbox(paper)
      if (!r) return H.enabled() ? say('落信郵筒', [...(data.quests.letter.clues.letter_box || []), '（平常的信投左邊那格就好。）']) : undefined
      if (r.roll) return roll(r.roll, r.path)
      if (r.post) {
        // 雨夜投信：伺服器核對夜晚與雨、記下投信時間（示範模式直接記）
        // 12-21 Astra 最終複驗 P2：送出前也要檢查實例有效（唯讀分頁、已銷毀、換角），不然會覆蓋伺服器上的投信時間
        if (!valid()) return
        roller.letterPost().then((res) => {
          if (!valid()) return
          if (res.result === 'posted') return say('落信郵筒', H.posted(res.posted_at, takePaper).lines)
          say('落信郵筒', [res.result === 'not_night' || res.result === 'not_rain' ? '投信口的第二道縫卡得死緊。也許要等一個下雨的夜晚。' : res.result === 'auth' ? '（要先登入才能投這封信。）' : '（連不上伺服器，等一下再試試。）'])
        })
        return
      }
      return say('落信郵筒', r.lines)
    }
    const c = H.clue(target)
    if (c) return say(T[target]?.name || '線索', c.lines)
  }
  addEventListener('rc:interact', onInteract)

  // 人物閒聊（線索）：伊蓮（第一幕完成後，還賣空白信紙）、博特（第二幕完成後，每天第一次）
  const chatted = {}
  function talk(npc) {
    if (!valid()) return false
    if (npc === 'elaine' && H.enabled() && H.open('letter') && H.status('letter') === 'open' && !paper()) {
      const lines = [...data.quests.letter.clues.elaine, '……你要不要也買一張空白信紙？五金。']
      return qui.chat('伊蓮', lines, {
        title: '郵管站',
        choices: ['買一張空白信紙（5 金）', '不用了'],
        done: (i) => {
          // P2-3：對話開著時換角／被接管，不准買
          if (i !== 0 || !valid()) return
          const ok = inv()?.buy('blank_letter')
          qui.notify(ok ? '買到〈空白信紙〉×1' : '金幣不夠或背包放不下')
        },
      })
    }
    if (npc === 'bort' && H.enabled() && H.open('eighth') && H.status('eighth') === 'open') {
      const day = new Date(now() - 5 * 3600e3).toDateString()
      if (chatted.bort === day) return false
      chatted.bort = day
      return qui.chat('博特', data.quests.eighth.clues.bort, { title: '閒聊', endLabel: '再見' })
    }
    return false
  }

  // ---------- 每 0.25 秒：石台（退潮時站上去）、自動步驟 ----------
  let onStone = false
  const tick = setInterval(() => {
    if (globalThis.RC_MODAL || document.hidden || !valid()) return
    const [x, y] = ctx.where()
    const s = T.ferry_stone
    // 進圈或原地等到低潮都只觸發一次。
    const inStone = Math.hypot(x - s.x, y - s.y) <= s.radius && tide() === 'low'
    if (inStone && !onStone) {
      const r = H.stone()
      if (r?.roll) roll(r.roll, r.path)
      else if (r?.lines) say('舊碼頭下的石台', r.lines)
    }
    onStone = inStone
  }, 250)
  let raf = 0,
    last = performance.now()
  function frame(t) {
    raf = requestAnimationFrame(frame)
    const dt = Math.min(0.1, (t - last) / 1000)
    last = t
    for (const a of Object.values(actors)) if (a.g?.visible && a.mx) a.mx.update(dt)
    for (let i = birds.length - 1; i >= 0; i--) {
      const b = birds[i]
      b.t += dt
      if (b.t < 0) continue
      const a = b.a + b.w * b.t
      const r = b.r + b.t * 1.4
      b.m.position.copy(E(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r, b.g0 + b.t * b.up))
      b.m.rotation.z = -a
      if (b.t > 9) {
        scene.remove(b.m)
        birds.splice(i, 1)
      }
    }
    for (const l of lamps) if (Math.random() < dt * 2) ctx.flash(E(l.x, l.y, ground(l.x, l.y) + 1.2), 2.2, 0xffc860, 0.6)
    if (lamps.length && H.status('ferry') === 'done') lamps.length = 0
  }
  raf = requestAnimationFrame(frame)
  refresh()
  // 第二輪 P1-1：正常模式不在初始化時發獎（等伺服器確認目前角色的領獎資格）；示範模式不連伺服器，直接發
  if (demo) flush()
  // 第二輪 P1-2：委託板接件、放棄、交件時重算互動點（停用時才接 b16，魚簍也要馬上出現）
  const unwatch = watchBoard(board, () => refresh())
  // v6：別的玩家畫面上的限定稱號以伺服器紀錄為準（#316 的稱號顯示「有就用」：window.__hiddenTitles?.check(角色, 名字, 稱號)）
  const titleCheck = createTitleVerifier({ lookup: (cids) => roller.titles(cids), live: () => live && valid() })
  globalThis.__hiddenTitles = titleCheck
  // v9：別的玩家畫面上的限定外觀（斗笠、提燈、郵差包）也以伺服器紀錄為準（mp.js：window.__hiddenCosmetics?.mask(角色, 名字, 外觀碼)）
  const cosmeticCheck = createCosmeticVerifier({ lookup: (cids) => roller.cosmetics(cids), live: () => live && valid() })
  globalThis.__hiddenCosmetics = cosmeticCheck
  // 預覽整合 P1-B：主線完成時也重新登記（主線條件剛完成，互動點要馬上出現）；另外每 5 秒比對場景指紋，補上沒收到事件的情況
  const unquest = watchQuest(ctx.quest, () => refresh())
  const sceneTimer = setInterval(() => {
    const k = sceneKey(H, board)
    if (k !== sceneSig) refresh()
  }, 5000)

  // ---------- 示範模式工具（拍片用；正式站沒有） ----------
  // P1-2（複驗 e74784f）：只在示範模式公開；正式模式回 null（side_game 的 globalThis.__hidden 也是 null）。
  //   示範模式也不放外觀發放（grantCosmetic 會寫進正式存檔）；示範的發獎只記在示範紀錄（flush）。
  const tools = {
    H,
    demo,
    flush,
    refresh,
    // 把時鐘撥到某個時刻（本機時間 'HH:MM'，加 dayAdd 天）
    // 把時鐘撥到台灣時間的某一刻（'HH:MM'，加 dayAdd 天）
    clock(hhmm, dayAdd = 0) {
      if (!demo) return false
      const [h, m] = hhmm.split(':').map(Number)
      const tw = new Date(Date.now() + server + 8 * 3600e3)
      const target = Date.UTC(tw.getUTCFullYear(), tw.getUTCMonth(), tw.getUTCDate() + dayAdd, h - 8, m)
      D.offset = target - Date.now() - server
      return new Date(now() + 8 * 3600e3).toISOString().slice(0, 16).replace('T', ' ') + '（台灣時間）'
    },
    forward(min) {
      if (!demo) return false
      D.offset += min * 60000
      return true
    },
    rain(on = true) {
      if (!demo) return false
      D.rain = on
      if (on) rain(true)
      return true
    },
    got: () => [...demoGot],
    tide(t) {
      if (!demo) return false
      D.tide = t
      ctx.setTide?.(t)
      return true
    },
    full(q, on = true) {
      if (!demo) return false
      D.full[q] = on
      return true
    },
    // 示範：直接顯示「名額滿了之後的痕跡」（完成者名字用示範名字）
    async trace(q) {
      if (!demo) return false
      const r = await roller.demoFull(q)
      if (!valid()) return false
      H.rolled(q, r)
      refresh()
      return true
    },
    caption(title, sub = '', ms = 4200) {
      let c = document.getElementById('rcHidCap')
      if (!c) document.body.append((c = Object.assign(document.createElement('div'), { id: 'rcHidCap' })))
      c.innerHTML = ''
      c.append(document.createTextNode(title))
      if (sub) c.append(Object.assign(document.createElement('small'), { textContent: sub }))
      c.classList.add('on')
      clearTimeout(c._t)
      if (ms) c._t = setTimeout(() => c.classList.remove('on'), ms)
    },
  }
  // P3-2：保留舊工具引用也不能動：實例失效時所有示範工具一律不做事（不寫舊示範存檔、不呼叫目前全域的發放介面、不改潮汐）
  for (const k of Object.keys(tools)) {
    const f = tools[k]
    if (typeof f === 'function') tools[k] = (...a) => (valid() ? f(...a) : false)
  }
  return {
    H,
    talk,
    tools: demo ? tools : null,
    destroy() {
      guard.destroy() // 一開始就讓這個實例失效（之後才回來的非同步回應一律停止）
      if (globalThis.__hiddenTitles === titleCheck) delete globalThis.__hiddenTitles
      if (globalThis.__hiddenCosmetics === cosmeticCheck) delete globalThis.__hiddenCosmetics
      clearInterval(tick)
      clearInterval(flushTimer)
      clearInterval(clockTimer)
      poller?.stop()
      unwatch?.()
      unquest?.()
      clearInterval(sceneTimer)
      cancelAnimationFrame(raf)
      removeEventListener('rc:interact', onInteract)
      for (const id of inter.keys()) ctx.removeInteract(id)
      for (const o of marks.values()) ctx.removeLabel(o)
      for (const a of Object.values(actors)) if (a.g) scene.remove(a.g)
      if (ladderG) scene.remove(ladderG)
      rain(false)
      dk.remove()
      fd.remove()
    },
  }
}

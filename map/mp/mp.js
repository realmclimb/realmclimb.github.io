/* 登界 REALMCLIMB 地圖試玩版：多人連線＋雲端存檔（12-15）
   沿用舊版（萬獸原野）同一套伺服器與資料表，不改伺服器、不開新表：
   - 連線：./room.js（js/sb/room.js 的複本，加了 rateHz 選項與聊天起始序號；原檔舊版在用不改）→ config.js 的 relayUrl（Cloudflare Durable Object 中繼，房間 realmclimb-08）。
     舊版遊戲也在同一房間：舊版只畫 presence 有數字 x 的人，所以這裡完全不用 x 這個鍵，改用 g（遊戲代號 'm1'）＋ s（狀態陣列）；
     這裡也只畫 g==='m1' 的人，兩邊互不干擾。
   - 身分／存檔：../../js/sb/client.js 匿名登入（session 存在這個瀏覽器的 localStorage）＋ db.js 的 players/<uid>。
     存在既有存檔 JSON 的 map1 欄位（進度）與 map1pos 欄位（位置）（player_update 淺合併，不會蓋掉舊版遊戲的其他欄位）；還沒有存檔列時才用 player_set 建立。
     12-15 起改成事件式即時存檔（升級、任務、配點、擊殺、位置分級合併，見 ./save.js），右上顯示存檔狀態。
   - 連不上（沒網路、伺服器擋、Supabase 掛了）：遊戲照常單機玩；本機 localStorage 照舊，重整一樣接續。
   presence 欄位：
     g：'m1'｜n：名字｜k：外觀設定碼（rc_look；room.js 只送有變的欄位，所以名字與外觀只在加入時（快照）與改變時送）
     style：單手劍款式（獨立於 k，缺值視為原劍）
     tt：稱號 id 或 null。
     ci：角色編號（rc_cid）或 null。0.17 v9：只有隱藏任務的核對打開、而且自己戴著限定稱號或限定外觀時才帶，別人用它向伺服器核對（./peer_verify.mjs）。
     cosmetics：頭、背、腰三個位元，缺值視為空。別人的限定稱號、限定外觀要伺服器核對通過才畫（./peer_verify.mjs；查詢中、失敗、總開關關閉＝不畫）。
     trialWeapon：手上那把「種類:款式」（'gs'、'st:2'），和 s 同一則送（./arm_look.mjs）；單手劍是空字串
     cloak：披肩 id（'cloak_wolf' 或空字串，12-17 起）
     s：[X, Y, 高度, 朝向(弧度，就是 hero.rotation.y), 動作片段名, 片段時間, 播放倍率, 只播一次(0/1), 重播序號, 拔劍進度（千分比，收劍為負）]
   網址參數：?mp=0 關閉｜?mp=1 自動化瀏覽器也開（預設 navigator.webdriver 時不連線，冒煙測試不受影響）｜?relay=wss://… 換中繼（room.js 原有）｜
     ?sbfake=… 假後端（client.js 原有，測試用）｜?nopos 進遊戲不回到上次位置。
   每幀執行的 tick() 不新建物件或陣列（字串、物件只在收到訊息、約每秒 10 次的送出時才建）。 */

import { nameService } from './name_service.mjs';
import { friends } from './friends.mjs';
const socialClient=friends({
  invite(peer){return remotes.has(peer)?window.RC_PARTY.invite(peer):{ok:false}},
  // 等級系統還沒載好就先不報，免得把存好的等級寫成 1
  card(){return window.__grow?{name:myName(),lv:myLv(),look:myLook()}:null},
  cancel(handle,peer){
    if(!peer)return
    PT.incoming.delete(peer)
    PT.inv=PT.inv.filter(v=>v.to!==peer)
    PT.answers=PT.answers.filter(v=>v.to!==peer)
    ptSend();room?.presence({pans:PT.answers.slice()});ptEmit('change')
  }
})
window.RC_FRIEND=socialClient.api
import { accepts, collect, progressOf, mergeProgress, perCharacter as PERCHAR } from './progress.mjs';
import { receivePose } from '../dev/animation/hero_life.mjs';
import { followMotion } from './follow_motion.mjs';
import { chatOutbox, receiveChat } from './chat.mjs';
import { appearance, peerCode } from '../dev/game/cosmetics.mjs';
import { createWear } from '../dev/game/cosmetic_wear.mjs';
import { swordStyle } from '../dev/game/sword_styles.mjs';
import { titleId, titleNode, createTitleFlow, appearanceDemo } from '../dev/game/titles.mjs';
/* 按鍵標示由輸入模組統一畫；沒載到就只剩滑鼠能按，不影響連線 */
let paintPrompts = null;
import('../dev/game/input.mjs').then(m => { paintPrompts = m.paintPrompts; paintPrompts(); }).catch(() => {});
import { vitals, publisher, describe, reconcile as reconcileParty, transfer } from './party_sync.mjs';
import { packArm, readArm } from './arm_look.mjs';
import { shownTitle, shownWear, wantCid, peerCid } from './peer_verify.mjs';
import { wsPhase, statusText, netClock } from './net_status.mjs';
import { cloudNote } from './cloud_note.mjs';
import { listen, createRetry, waitMs } from './cloud_retry.mjs';
import { createSaver, decide, KEY as SAVE_KEY, PKEY, K } from './save.js';   /* 事件式存檔佇列（版本、合併、重試、防過期覆蓋） */

const Q = new URLSearchParams(location.search);
const OFF = window.RC_BAL_TRIAL === true || Q.get('mp') === '0' || (navigator.webdriver && !Q.has('mp'));
const GAME = 'm1', POS_KEY = 'mp_pos', GUEST_KEY = 'mp_guest';
const SEND_MS = 100;            /* 自己狀態最多每秒 10 次（只在有變化時送） */
const INTERP_MS = 150;          /* 其他玩家：畫面落後 0.15 秒做內插，網路抖動也平順 */
const NEAR = 35, MID = 80, FAR = 150;
const LOG = (...a) => { try { console.log('[mp]', ...a); } catch (e) {} };
const ls = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} } };
const withTimeout = (p, ms, what) => new Promise((ok, no) => { const t = setTimeout(() => no(Object.assign(new Error((what || 'op') + ' timeout'), { code: 'timeout' })), ms); Promise.resolve(p).then(v => { clearTimeout(t); ok(v); }, e => { clearTimeout(t); no(e); }); });

/* 本頁一開始的角色 id：要在任務初始化之前記下（任務初始化發現沒有 rc_cid 會自動補一個新的，不能把它當成「玩家重新創角」） */
const CID0 = ls.get('rc_cid') || '';
/* 帳號還沒查清楚、先讓人玩本機進度的那一頁：確定登入的就是這份進度的主人（./entry.mjs）之前，不碰雲端、不連多人 */
const LATE = !OFF && !!window.RC_ENTRY;
let entry = null, netGo = () => {};
const netReady = LATE ? new Promise(ok => { netGo = ok; }) : null;
/* 還沒記過存檔內容的角色：證明不了進度沒變動過，先當成有新進度。恢復後雲端較新就會讓玩家選，不會直接蓋掉 */
if (LATE && ls.get('rc_name') && ls.get('rc_look') && !ls.get(K.hash)) ls.set(K.hash, '-');
async function entryReady() {
  entry ||= (await import('./entry.mjs')).createEntry({
    ls: { get: ls.get, set(k, v) { v == null ? localStorage.removeItem(k) : ls.set(k, v); } }, raw: window.RC_ENTRY.raw, used: window.RC_ENTRY.used,
    leaving: () => !!sessionStorage.getItem('realm.map.oauth'),
    client: async () => (await import('../../js/sb/client.js')).getClient(),
    back: () => { if (away !== 'full') dispatchEvent(new CustomEvent('rc:entry-back')); },
    tell: why => { if (away !== 'full') setAway(why); },
  });
  if (!await withTimeout(entry(), 40000, 'entry')) throw Object.assign(new Error('帳號還沒接上'), { code: 'entry' });
  window.RC_ENTRY = null; setAway(''); netGo();
}
/* 真的對齊雲端之後才說接上了 */
function entrySaid() { const say = LATE && saver.S.ready && document.getElementById('accountStatus'); if (say) say.textContent = '已接上雲端，進度會照常保存。'; }

/* ---------- 名字、外觀 ---------- */
let evName = '', evLook = null;
function myName() {
  const n = (evName || ls.get('rc_name') || '').trim();
  if (n) return n.slice(0, 16);
  let g = ls.get(GUEST_KEY); if (!g) { g = '旅人' + String(Math.floor(1000 + Math.random() * 9000)); ls.set(GUEST_KEY, g); }
  return g;
}
const myLook = () => (evLook != null ? evLook : ls.get('rc_look') || '');
addEventListener('rc:player', e => { const d = e && e.detail || {}; if (typeof d.name === 'string') evName = d.name; if (d.look != null) evLook = typeof d.look === 'string' ? d.look : (() => { try { return btoa(unescape(encodeURIComponent(JSON.stringify(d.look)))); } catch (x) { return ''; } })(); idSync(); saver.request('player'); });

/* ---------- 畫面右上：連線狀態＋存檔狀態（「線上 N 人｜已同步」） ---------- */
const hud = document.createElement('div'); hud.id = 'mpHud'; hud.innerHTML = '<i></i><span class="n"></span><span class="sv" hidden></span><button type="button" class="rt" data-rckey="yes" hidden>立即重試</button><div class="why" role="region" aria-label="進度只存在這台電腦" hidden><b></b><p></p><p class="how"></p><p class="say" role="status"></p><button type="button" class="do" data-rckey="yes"></button><button type="button" class="alt" data-rckey="no">收起</button></div>';
const hudN = hud.children[1], hudSv = hud.children[2], hudRt = hud.children[3], hudWhy = hud.children[4];
/* 伺服器要求等的時候，按了也不能提早：說還要多久，不要讓人以為按鈕壞了 */
hudRt.onclick = () => {
  hudRt.blur();
  if (away) { openWhy(true); if (awayNote()?.do === 'retry') hudWhy.querySelector('.do').click(); return; }   /* 只要重試就好的，按一下就先試，不用再按第二下 */
  const left = (HEARD?.until || 0) - Date.now();
  if (left > 0) return waitNote(left);
  cloudKick();
};
let noteT = 0;
function waitNote(ms) {
  const label = hudRt.firstChild, s = Math.ceil(ms / 1000);
  label.data = s < 90 ? '伺服器忙，' + s + ' 秒後再試' : '伺服器忙，約 ' + Math.ceil(s / 60) + ' 分鐘後再試';
  clearTimeout(noteT); noteT = setTimeout(() => { label.data = rtText(); }, 2500);
}
const rtText = () => away ? '怎麼接回雲端' : '立即重試';
/* 進度沒有存上雲端的原因（cloud_note.mjs 的代號，空的＝一切正常）。右上角一句話，點開才說明；不擋畫面，遊戲照玩、進度照樣存在這台電腦 */
let away = LATE ? window.RC_ENTRY.why || 'down' : '', svLast = '';
const ofGoogle = () => { const own = ls.get('realm.map.owner') || ls.get('mp_uid') || ''; return !!own && (ls.get('realm.map.kind') === 'google:' + own ||
  ['dengjie-sb-auth', 'realm.map.auth'].some(k => { try { const u = JSON.parse(ls.get(k))?.user; return u?.id === own && u.identities?.some(i => i.provider === 'google'); } catch (e) { return false; } })); };
const awayNote = () => cloudNote(away, ofGoogle());
function setAway(why) {
  if (away === why) return;
  away = why;
  if (!why) openWhy(false); else if (!hudWhy.hidden) paintWhy();
  hudRt.firstChild.data = rtText();
  svHud(svLast);
}
function paintWhy() {
  const n = awayNote(), [title, why, how, say] = hudWhy.children, go = hudWhy.querySelector('.do');
  title.textContent = n.title; why.textContent = n.why; how.textContent = n.how; say.textContent = '';
  go.hidden = !n.do; go.textContent = n.label;
}
function openWhy(on) {
  if (hudWhy.hidden === !on) return;
  if (on) paintWhy();
  hudWhy.hidden = !on; hudRt.hidden = on || !(away || svLast === 'offline'); paintPrompts?.();
}
hudSv.onclick = () => { if (away) openWhy(hudWhy.hidden); };
hudWhy.querySelector('.alt').onclick = () => openWhy(false);
hudWhy.querySelector('.do').onclick = () => {
  const say = hudWhy.querySelector('.say'), left = (HEARD?.until || 0) - Date.now();
  if (awayNote()?.do === 'retry') {
    say.textContent = left > 0 ? '伺服器忙，約 ' + Math.ceil(left / 1000) + ' 秒後會自動再試。' : '正在重試…接上後這裡會自動收起來。';
    if (!(left > 0)) cloudKick();
  } else if (window.__inFight?.()) say.textContent = '先離開戰鬥，再按一次。';
  else if (window.__saveLocal?.() === false) say.textContent = '進度還沒寫進這台電腦，先不要重新整理。請稍後再按一次。';
  else location.reload();
};
const css = document.createElement('style');
css.textContent = '#mpHud{position:fixed;top:10px;right:270px;z-index:11;pointer-events:none;font:600 12px system-ui,sans-serif;color:#e6eef5;background:rgba(15,27,38,.72);border-radius:10px;padding:3px 9px;white-space:nowrap}#mpHud i{display:inline-block;width:7px;height:7px;border-radius:50%;margin-right:5px;background:#888;vertical-align:1px}#mpHud.on i{background:#5fd07a}#mpHud.wait i{background:#e0b040}'
  + '#mpHud .sv{margin-left:8px;padding-left:8px;border-left:1px solid rgba(230,238,245,.28);font-weight:500;color:#b8c6d3}#mpHud .sv.ok{color:#9fdcb0}#mpHud .sv.busy{color:#ecd59a}#mpHud .sv.off,#mpHud .sv.stop{color:#f0b48a}#mpHud .rt{pointer-events:auto;margin:0 0 0 8px;padding:1px 9px!important;min-height:0!important;border:0!important;border-radius:7px;background:#e6c46a!important;color:#0f1b26!important;font:600 12px/1.4 system-ui,sans-serif!important;cursor:pointer}'
  + '#mpHud:has(.why:not([hidden])){z-index:41}#mpHud.away .sv{pointer-events:auto;cursor:pointer;text-decoration:underline dotted;text-underline-offset:3px}#mpHud .why{pointer-events:auto;position:absolute;top:calc(100% + 6px);right:0;width:min(320px,86vw);box-sizing:border-box;padding:12px 14px;border-radius:10px;background:rgba(15,27,38,.95);box-shadow:0 8px 26px rgba(0,0,0,.4);white-space:normal;font:500 13px/1.65 system-ui,sans-serif}#mpHud .why[hidden],#mpHud .why [hidden]{display:none}#mpHud .why b{color:#f0b48a;font-size:14px}#mpHud .why p{margin:5px 0 0}#mpHud .why .how{color:#fff}#mpHud .why .say:empty{display:none}#mpHud .why .say{color:#ecd59a}#mpHud .why button{margin:10px 8px 0 0;padding:4px 12px;border:0;border-radius:7px;background:#e6c46a;color:#0f1b26;font:600 13px/1.5 system-ui,sans-serif;cursor:pointer}#mpHud .why button.alt{background:#4a5b6a;color:#e6eef5}'
  + 'body:has(#load:not(.out)) #mpHud{display:none}'   /* 標題、載入中還沒進遊戲：先不說連線與存檔狀態，免得「連線中」和「已同步」同時出現 */
  + 'body:not(.dev) #mpHud{right:14px}@media(max-width:700px){#mpHud{top:auto;right:auto;left:50%;transform:translateX(-50%);bottom:6px;font-size:11px}#mpHud .why{top:auto;bottom:calc(100% + 6px)}}'
  + '#mpAsk{position:fixed;inset:0;z-index:60;display:grid;place-items:center;background:rgba(6,12,18,.55)}#mpAsk>div{max-width:min(420px,88vw);background:rgba(15,27,38,.94);color:#e6eef5;border-radius:12px;padding:18px 20px;font:500 14px/1.6 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.4)}#mpAsk b{display:block;font-size:15px;margin-bottom:6px}#mpAsk button.alt{background:#4a5b6a;color:#e6eef5}#mpAsk button{margin-top:12px;font:600 13px system-ui,sans-serif;color:#0f1b26;background:#e6c46a;border:0;border-radius:8px;padding:7px 16px;cursor:pointer}';
function hudSet(cls, txt) { const c = cls + (hud.classList.contains('away') ? ' away' : ''); if (hud.className !== c) hud.className = c; if (hudN.textContent !== txt) hudN.textContent = txt; }
const SVTXT = { synced: ['ok', '已同步'], saving: ['busy', '儲存中…'], offline: ['off', '離線（進度保存在本機）'], conflict: ['stop', '已暫停（有較新進度）'], tab: ['stop', '已暫停（另一個分頁）'] };
function svHud(s) {
  svLast = s;
  /* 沒接上雲端：不管存檔程式說什麼都是同一句。存檔被擋下（雲端較新、別的分頁）另有說明，照舊 */
  const off = away && s !== 'conflict' && s !== 'tab', rt = !(off || s === 'offline') || !hudWhy.hidden;
  hud.classList.toggle('away', !!off);
  if (hudRt.hidden !== rt) { hudRt.hidden = rt; paintPrompts?.(); }
  const v = off ? ['off', awayNote().title] : SVTXT[s]; if (!v) { hudSv.hidden = true; return; } hudSv.hidden = false; if (hudSv.className !== 'sv ' + v[0]) hudSv.className = 'sv ' + v[0]; if (hudSv.textContent !== v[1]) hudSv.textContent = v[1]; }
function mountHud() { if (!hud.parentNode && document.body) { document.head.appendChild(css); document.body.appendChild(hud); } }
if (OFF) { /* 關閉時不顯示 */ } else { mountHud(); hudSet(...statusText(LATE ? 'paused' : 'connecting')); if (away) { hudRt.firstChild.data = rtText(); svHud(''); } }

/* ---------- 等地圖建好（index.html 在初始化最後放 window.__mpHost） ---------- */
let H = null;
const hostP = new Promise(ok => { const t = () => { if (window.__mpHost) { H = window.__mpHost; ok(H); } else setTimeout(t, 200); }; t(); });

/* ============================== 雲端存檔 ==============================
   排程、版本、衝突判斷在 ./save.js；這裡接上 Supabase（db.js 的 players/<uid>）、localStorage、畫面提示。
   uid 一律來自 client.js 的 ensureSession（之後綁 Google 帳號 linkIdentity 時 uid 不變，存檔照用） */
function deviceId() { let v = ls.get('dengjie-device'); if (!v) { v = 'd' + Math.random().toString(36).slice(2, 12); ls.set('dengjie-device', v); } return v; }
const DEV = deviceId();
/* 雲端最後一次回應的狀態（429 會帶伺服器要求的等待時間），排重試用 */
const HEARD = OFF ? null : listen(window, u => /^https:\/\/[a-z0-9-]+\.supabase\.co\//.test(u) || !!(SV.base && u.startsWith(SV.base)));
const why = (e, since = 0) => ({ code: e?.code || '', status: HEARD && HEARD.at >= since ? HEARD.status : 0, after: HEARD && HEARD.at >= since ? HEARD.after : 0 });
let cloudKick = () => {}, baseline = async () => true, confirmNew = async () => 'ok';
const SV = { uid: null, db: null, doc: null, client: null, tok: '', base: '', key: '', err: '', passive: '' };
/* 雲端快照收哪些鍵：所有 rc_ 鍵，但「每個角色一份」的鍵（rc_<名稱>_<角色 id>）只收目前角色（rc_cid）的，
   舊角色（重新創角前）的任務、背包、掉落、商店…不收，免得重新創角幾次就把 40000 字元上限吃光。
   新增每角色的鍵請照 rc_<名稱>_<rc_cid> 命名並把名稱加進 PERCHAR。總量超過上限時，先收角色核心資料。 */

const SKIPPED = new Set();
const CORE = /^rc_(?:cid|name|look|grow)$/;
const collectLS = () => { try { return collect(localStorage, k => { if (!SKIPPED.has(k)) { SKIPPED.add(k); LOG('雲端快照超過上限，略過', k); } }); } catch (e) { return {}; } };
function curPos() {
  /* 12-15 Astra #94 審查 P1：創角中主角站在出生點，不是任何角色的位置：存檔照用本機記著的（舊角色）位置 */
  if (H && H.P && Number.isFinite(H.P.X) && !H.ccMode) { const P = H.P, r = P.rest; if (r) return { X: r.X, Y: r.Y, y: Math.round(r.y * 100) / 100, f: Math.round(P.head * 1000) / 1000 };   /* 被瀑布沖落的途中：記潭裡的落點 */
    return { X: Math.round(P.X * 100) / 100, Y: Math.round(P.Y * 100) / 100, y: Math.round(P.y * 100) / 100, f: Math.round(P.head * 1000) / 1000 }; }
  try { const p = JSON.parse(ls.get(POS_KEY) || 'null'); if (p && Number.isFinite(p.X)) return p; } catch (e) {}
  return null;
}
/* 本機位置：每 5 秒＋離開頁面（另一個分頁接手後就不寫，免得蓋掉它的位置） */
function keepPosLocal() {
  // 離線巡檢會傳送到各站，包含 pagehide 都不應把臨時座標寫入角色。
  if (OFF && Q.get('bench') === '1080' && window.__t204?.status === 'running') return;
  if (!activeOwner() || saver.S.conflict || !H || H.ccMode) return; const p = curPos(); if (p && H) { p.cid = ls.get('rc_cid') || ''; const j = JSON.stringify(p); if (j !== ls.get(POS_KEY)) { ls.set(POS_KEY, j); ls.set('mp_post', String(saver.moveT() > (+ls.get('mp_post') || 0) ? saver.moveT() : Date.now())); } } }   /* mp_post：本機位置最後變動時間（跟雲端 map1pos 比新舊）；12-15 #110：創角中不寫、位置綁 rc_cid */
const rpcErr = async (r, j) => { let D = null; try { D = await import('../../js/sb/db.js'); } catch (e) {} return D ? D.mapError((j && j.error) || j || { message: 'error' }, r && r.status) : Object.assign(new Error('error'), { code: 'error' }); };
/* 憑證作廢之後不再往雲端送：沒有登入身分，送了也不會收 */
const signedIn = () => { if (away === 'gone') throw Object.assign(new Error('登入已失效'), { code: 'signed_out' }); };
function currentPatch(patch) {
  if (window.RC_GENERATION !== 20) throw Error('存檔世代不同，請重新整理。');
  return { ...patch, generation: 20 };
}
const remote = {
  async get() { signedIn(); window.RC_ACCOUNT?.cool?.(); const g = await SV.doc.get(); return g && g.exists ? g.data() : null; },
  /* 沒有存檔列（not_found）才建立：建立前再讀一次確認還是沒有（舊版可能剛好建好角色），盡量不整列覆蓋（伺服器裝了 player_save_v 後由它原子建列，不走這裡） */
  async update(patch) { patch = currentPatch(patch); try { await SV.doc.update(patch); } catch (e) { if (!(e && e.code === 'not_found')) throw e; const d = await remote.get(); if (d) await SV.doc.update(patch); else await SV.doc.set(patch); } },
  /* 伺服器裝了 save_version.sql 的 player_save_v 才會成功；沒有 → schema_missing，save.js 之後改用讀取比對 */
  async saveV(patch, sv, base, dev) {
    signedIn();
    window.RC_ACCOUNT?.cool?.();   /* 憑證過期又換不到新的時，登入元件一分鐘內只回舊答案；這裡每次都真的問 */
    const res = await withTimeout(SV.client.rpc('player_save_v', { p_patch: currentPatch(patch), p_key: SAVE_KEY, p_sv: sv || null, p_base: base, p_dev: dev }), 7500, 'player_save_v');
    if (res && res.error) {
      if (res.error.message?.includes('請重新整理')) ask('存檔世代不同', '請關閉舊分頁並重新整理。', '重新載入');
      throw await rpcErr(res, res);
    }
    const d = res && res.data; if (d && d.ok === false) return { conflict: { sv: +d.sv, dev: d.dev, t: +d.t || 0 } };
    if (d && d.stale && sv) return { stale: +d.sv, pos: d.pos !== false };
    return { ok: true, pos: !(d && d.pos === false) };   /* pos:false＝伺服器判定這次的位置較舊、沒寫入 */
  },
  /* 離頁 keepalive：還不確定伺服器有沒有 player_save_v 時也先用它（useV）；HTTP 成功但伺服器判定過期（stale）或拒絕，都不算寫入成功 */
  keepalive(patch, sv, base, useV) {
    if (!SV.tok || !SV.base || away === 'gone') return null;
    const body = JSON.stringify(useV ? { p_patch: currentPatch(patch), p_key: SAVE_KEY, p_sv: sv || null, p_base: base, p_dev: DEV } : { p_patch: currentPatch(patch) }); if (body.length > 60000) return null;
    try { return fetch(SV.base + '/rest/v1/rpc/' + (useV ? 'player_save_v' : 'player_update'), { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', apikey: SV.key || '', Authorization: 'Bearer ' + SV.tok }, body }).then(async r => { if (!r.ok) return false; if (useV) { const j = await r.json().catch(() => null); return !!(j && j.ok === true && !j.stale && !(patch[PKEY] && j.pos === false)); } return true; }, () => false); } catch (e) { return null; }   /* 位置被伺服器判定較舊（pos:false）也不算送出 */
  },
};
// 登出、換帳號、分頁交接後，舊頁的定時器也不能再改共用的本機資料。
const OWNER0 = ls.get('realm.map.owner') || '';
function activeOwner(local = false) {
  const owner = ls.get('realm.map.owner');
  if (SV.passive || ls.get('realm.map.signout') || ls.get('realm.map.switch')) return false;
  if ((OWNER0 || (LATE && !SV.uid)) && (owner || '') !== OWNER0) return false;   /* 還不知道自己是誰時，用開頁當下的主人比對：另一個分頁換了主人就停手 */
  if (local && saver.S.paused === 'local') return !owner || owner === ls.get('mp_uid');
  return !saver.S.paused && (!owner || !SV.uid || owner === SV.uid);
}
/* 已和雲端對齊：起點可靠了 */
function proven() { try { localStorage.removeItem('mp_svu'); } catch (e) {} if (SV.uid) ls.set('mp_svo', SV.uid); }
function remember(m) {
  if (H?.ccNew && m?.cid === ls.get('rc_cid') && !performance.getEntriesByName('rc-cc-cloud').length) performance.mark('rc-cc-cloud');   /* 新角色已由雲端確認收到 */
  if (m?.sv && m.ls && activeOwner())
    ls.set('mp_common', JSON.stringify({ uid: SV.uid, sv: +m.sv, ls: progressOf(m) }));
}
// 只在版本 RPC 能原子拒絕過期寫入時重試一次。讀取期間有第三份更新就停止。
async function reconcile(m, mp) {
  if (!activeOwner() || !m?.sv || m.cid !== ls.get('rc_cid') || !m.ls || saver.S.vrpc === false) return false;
  let common;
  try { common = JSON.parse(ls.get('mp_common')); } catch { return false; }
  if (common?.uid !== SV.uid || common.sv !== saver.base() || common.sv >= +m.sv) return false;
  const merged = mergeProgress(common.ls, collectLS(), progressOf(m));
  if (!merged) return false;
  const sv = Math.max(saver.ver(), +m.sv) + 1;
  const pos = posOk(mp, +m.sv, m.cid) && (!m.pos || +mp.t >= +m.t) ? mp : m.pos;
  const snap = { ...m, sv, ls: merged, pos, dev: DEV, t: Date.now() };
  SV.reconciling = true;
  let r;
  try { r = await remote.saveV({ [SAVE_KEY]: snap }, sv, +m.sv, DEV); }
  finally { SV.reconciling = false; }
  if (!r.ok || !activeOwner()) return false;
  // 不能讓這頁記憶體中的舊背包、技能再覆蓋整合結果。交給重新載入走完整讀回流程。
  ls.set('mp_yield', String(sv));
  saver.pause('merged');
  ask('已合併兩台裝置的進度', '兩邊修改了不同的資料，已一起存到雲端。請重新載入以使用合併後的進度。', '重新載入');
  return true;
}
/* 雲端那份是別的角色、這台剛建立新角色：問清楚要留哪一個。1＝雲端的，2＝剛建立的 */
const foreign = m => !!(m && m.ls && m.cid !== ls.get('rc_cid'));
const askReplace = (m, name = myName(), lv = lvOf(collectLS())) => choose('雲端已經有一個角色', '雲端的角色：' + (m.ls.rc_name || '旅人') + '，Lv.' + lvOf(m.ls) + '（' + when(m.t) + '）。這台剛建立：' + name + '，Lv.' + lv + '。只能保留一個，另一個會被取代。', '保留雲端的角色', '改用剛建立的角色');
const setAside = () => { try { localStorage.setItem('realm.map.conflict.' + SV.uid, JSON.stringify(collectLS())); } catch { LOG('無法備份剛建立的角色'); } };
async function conflict(c) {
  if (!activeOwner()) return;
  try {
    const data = await remote.get();
    const m = data?.[SAVE_KEY];
    /* 確認重創之後雲端又變了（別台還在玩舊角色）：重新問，不自動決定 */
    if (H?.ccNew && foreign(m) && +m.sv) {
      const v = +m.sv === SV.agreed ? 2 : await askReplace(m);   /* 送出創角時已經看過這一版、選了新角色 */
      if (!activeOwner()) return;
      if (v === 2) { saver.S.conflict = null; saver.start({ base: +m.sv, minVer: +m.sv + 1 }); return; }
      setAside(); ls.set('mp_yield', String(+m.sv)); location.reload(); return;
    }
    if (await reconcile(data?.[SAVE_KEY], data?.[PKEY])) return;
  } catch (e) { LOG('無法安全合併存檔', e.message); }
  if (!activeOwner()) return;
  try {
    localStorage.setItem('realm.map.conflict.' + SV.uid, JSON.stringify(collectLS()));
    ls.set('mp_yield', String(c.sv));
  } catch { LOG('無法備份本機分歧，重開後再比較'); }
  ask('雲端有較新的進度', '兩邊的變更無法安全合併。已暫停存檔，重新載入會使用雲端進度。', '重新載入');
}
const saver = createSaver({ ls, onAck: remember, dev: DEV, collect: collectLS, cid: () => ls.get('rc_cid') || '', pos: curPos, remote, log: LOG, held: () => HEARD?.until || 0, retryIn: (e, n) => waitMs(why(e, Date.now() - 20000), n - 1), onState: s => { if (!OFF && !SV.passive) svHud(s); }, onConflict: conflict });

/* 提示框（分頁衝突、雲端較新）：擋住畫面與操作，免得繼續玩出會被丟掉的進度 */
function ask(title, text, btn) {
  if (document.getElementById('mpAsk')) return;
  const w = document.createElement('div'); w.id = 'mpAsk'; w.dataset.title = title; w.innerHTML = '<div><b></b><span></span><br><button type="button"></button></div>';
  w.querySelector('b').textContent = title; w.querySelector('span').textContent = text; const b = w.querySelector('button'); b.textContent = btn; b.onclick = () => location.reload();
  mountHud(); document.body.appendChild(w); window.RC_MODAL = window.RC_SAFE = true;
}
/* 二選一（進度分歧、換帳號）：選完才開始雲端存檔 */
function choose(title, text, a, b) {
  return new Promise(ok => {
    const w = document.createElement('div'); w.id = 'mpAsk'; w.dataset.title = title; w.innerHTML = '<div><b></b><span></span><br><button type="button"></button> <button type="button" class="alt"></button></div>';
    w.querySelector('b').textContent = title; w.querySelector('span').textContent = text;
    const [b1, b2] = w.querySelectorAll('button'); b1.textContent = a; b2.textContent = b;
    const was = [window.RC_MODAL, window.RC_SAFE];   /* 創角中也可能要選：選完還給原本的狀態 */
    const done = v => { w.remove(); [window.RC_MODAL, window.RC_SAFE] = was; ok(v); };
    w.done = done;
    b1.onclick = () => done(1); b2.onclick = () => done(2);
    mountHud(); document.body.appendChild(w); window.RC_MODAL = window.RC_SAFE = true;
  });
}
const sameProgress = m => { try { const a = progressOf(m), b = collectLS(); return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(k => a[k] === b[k]); } catch (e) { return false; } };
const lvOf = o => { try { return (JSON.parse((o && o.rc_grow) || 'null') || {}).lv || 1; } catch (e) { return 1; } };
const when = t => { try { return new Date(+t).toLocaleString('zh-TW'); } catch (e) { return ''; } };
/* 同一個瀏覽器開兩個分頁：本機資料共用，最後開的分頁接手，其他分頁暫停存檔並提示 */
const TAB = Math.random().toString(36).slice(2, 10);
try {
  const bc = new BroadcastChannel('rc_save');
  bc.onmessage = e => { const d = e && e.data; if (!d || d.t !== 'hi' || d.id === TAB || OFF || SV.passive) return; saver.leave(); SV.passive = 'tab'; saver.pause('tab'); svHud('tab'); leaveRoom(); ask('角色已在另一個分頁開啟', '同一個角色同時只能在一個分頁遊玩，這個分頁已暫停存檔（進度不會遺失）。要在這裡繼續，請按下方按鈕。', '在這裡繼續'); };
  if (!OFF) bc.postMessage({ t: 'hi', id: TAB });
} catch (e) {}

// 另一頁開始登出或換帳號時，停止舊角色的本機與雲端寫入，包含離頁補送。
addEventListener('storage', e => {
  if (OFF || (saver.S.paused && saver.S.paused !== 'local')) return;
  if ((e.key === 'realm.map.signout' || e.key === 'realm.map.switch') && e.newValue ||
      (e.key === 'realm.map.owner' && SV.uid && e.newValue !== SV.uid)) {
    saver.pause('uid'); leaveRoom();
    ask('登入身分已變更', '另一個分頁已切換帳號，請重新載入。', '重新載入');
  }
});
/* 遊戲中登入失效、或另一個分頁正在換憑證：不彈窗、不停下遊戲，右上角說明，進度照樣存在這台電腦、版本照記，接回後補送 */
addEventListener('rc:account-lost', () => { if (!OFF) setAway('gone'); });
addEventListener('rc:account-wait', () => { if (!OFF) setAway('used'); });
/* 新憑證到了、確認是同一個人：說明收起來，接著存檔。還沒接上雲端的那一頁由 entryReady 收 */
addEventListener('rc:account-back', () => { if (OFF) return; if (!window.RC_ENTRY) setAway(''); cloudKick(); });
async function cloudInit() {
  const C = await withTimeout(import('../../js/sb/client.js'), 10000, 'load client');
  if (!C.configured()) throw new Error('not_configured');
  const D = await withTimeout(import('../../js/sb/db.js'), 10000, 'load db');
  const me = await withTimeout(C.ensureSession(), 12000, 'session');
  /* 離線開頁、恢復連線後才拿到身分：不是這份進度的主人就停手，一個字都不送 */
  const own = ls.get('realm.map.owner');
  if ((own && own !== me.id) || (OWNER0 && OWNER0 !== me.id)) { saver.pause('uid'); svHud('conflict'); ask('登入身分已變更', '目前登入的帳號和這份進度不同，已暫停雲端存檔。重新載入就會讀取目前帳號的進度。', '重新載入'); return; }
  SV.uid = me.id; SV.db = D.createDb(); SV.doc = SV.db.doc('players/' + SV.uid);
  try { const { SB } = await import('../../js/sb/config.js'); SV.base = String(SB.url || '').replace(/\/+$/, ''); SV.key = C.sbKey(); } catch (e) {}
  try { const c = await C.getClient(); if (c.restBase) SV.base = c.restBase; /* 假後端 */ SV.client = c; await refreshTok(); socialClient.start(c,SV.uid).catch(()=>socialClient.reset());
    if (!SV.wired) SV.wired = true, c.auth.onAuthStateChange((ev, s) => { if (s?.user?.id === SV.uid && s.access_token) SV.tok = s.access_token;
      /* 登出由 account.mjs 判斷（可能只是服務故障）。換成另一個帳號（uid 不同）：這份本機進度屬於原帳號，停止寫入（綁定 Google 帳號 linkIdentity 的 uid 不變，不會走到這裡） */
      if (((ev === 'SIGNED_OUT' && !window.RC_ACCOUNT) || (s?.user && SV.uid && s.user.id !== SV.uid)) && !saver.S.paused) { saver.pause('uid'); svHud('conflict'); ask('登入身分已變更', '目前登入的帳號和這份進度不同，已暫停雲端存檔。重新載入就會讀取目前帳號的進度。', '重新載入'); } }); } catch (e) {}
  const d = await remote.get(); const m = d && d[SAVE_KEY], mp = d && d[PKEY];
  /* 12-15 Astra #110 二審 P1：雲端回應可能在創角途中或確認新角色之後才到。先拿到 GET 結果，再等創角結束（saver 還沒 start，不會存檔），
     之後每次要套用雲端資料前都重新問一次「這一頁是不是剛確認了新角色」（newChar＝本頁的 ccNew，不看 localStorage 的 cid）。
     是新角色、雲端那份是別的角色 → 一律先問要留哪一個（12-22 Astra：服務故障時重創，恢復後 8 級被 1 級蓋掉、一次都沒問）；雲端位置也不套用。換了帳號（otherUid）照 #109 的換帳號保護優先，不自動 push */
  const ccBusy = () => document.body.classList.contains('ccm') || !!(H && H.ccMode);
  while (ccBusy()) await new Promise(r => setTimeout(r, 500));
  if (SV.passive || saver.S.paused) return;   /* 等待期間另一個分頁接手了 */
  const newChar = () => !!(H && H.ccNew);
  const num = k => { const v = +ls.get(k); return Number.isFinite(v) ? v : 0; };
  const pk = saver.peek();
  /* 換了帳號（uid 跟上次同步的不同）：這台的本機進度屬於別的帳號，不能直接推上去 */
  const lastUid = ls.get('mp_uid') || '', otherUid = !!(lastUid && lastUid !== SV.uid);
  const L = { sv: pk.sv, base: otherUid ? 0 : num(K.base), t: pk.t, dev: DEV, cid: CID0, legacyT: num(K.legacyT),
    /* 起點不可靠、而且兩邊內容真的不同，才需要問（一樣就直接對齊） */
    unproven: ls.get('mp_svu') === '1' && !!m?.ls && !sameProgress(m) };
  let dec = decide(L, m);
  /* 上次在這台發現雲端較新、玩家按了重新載入：採用雲端 */
  const y = num('mp_yield'); if (y) { if (m && +m.sv >= y) dec = 'restore'; ls.set('mp_yield', ''); }
  const csv = m && Number.isFinite(+m.sv) ? +m.sv : 0;
  /* 標題畫面已經讓玩家看過雲端這一版、選了這台的（account.mjs）：同一版不再問第二次。雲端又變了就照常再問 */
  if (dec === 'diverge' && csv && num('mp_pick') === csv) dec = 'push';
  if (otherUid) dec = m && m.ls ? 'restore' : 'uid';
  LOG('雲端存檔：雲端版本', csv, '本機版本', L.sv, '→', dec);
  if (dec === 'diverge' && !(newChar() && !otherUid)) {
    try { if (await reconcile(m, mp)) return; } catch (e) { LOG('無法安全合併存檔', e.message); }
    if (SV.passive || saver.S.paused) return;
    const lsNow = collectLS();
    const v = await choose('兩邊的進度不一樣', '雲端（' + when(m.t) + '，Lv.' + lvOf(m.ls) + '）和這台（' + when(L.t) + '，Lv.' + lvOf(lsNow) + '）各有對方沒有的進度。請選擇要保留哪一份，另一份會被取代。', '用雲端的進度', '用這台的進度');
    dec = v === 1 ? 'restore' : 'push';
  } else if (dec === 'uid') {
    const v = await choose('換了登入帳號', '這台電腦的進度是另一個帳號的，目前登入的帳號在雲端還沒有存檔。要把這台的進度存到目前的帳號嗎？', '存到目前帳號', '先不要（只存在這台）');
    if (v !== 1) { saver.pause('local'); setAway('apart'); svHud('offline'); return; }
    dec = 'push';
  }
  if (SV.passive || saver.S.paused) return;
  /* 放在最後：前面的選擇框開著時才確認新角色也算。沒選之前 saver 還沒 start，一個字都不會寫 */
  if (newChar() && !otherUid) {
    if (foreign(m)) {
      dec = await askReplace(m) === 1 ? 'restore' : 'push';
      if (SV.passive || saver.S.paused) return;
      if (dec === 'restore') { setAside(); try { sessionStorage.removeItem('mp_reload'); } catch (e) {} }   /* 記憶體裡是新角色：讀回後一定要重新載入 */
    } else dec = 'push';
  }
  if (dec === 'restore' && restore(m, mp, csv)) return;   /* 重新載入中 */
  /* 進度相同或本機較新時，位置另外比：另一台裝置只移動（只更新 map1pos）也要接續（t＝實際移動時間；要是同一個角色） */
  if (!newChar() && dec !== 'restore' && posOk(mp, csv, CID0) && mp.dev !== DEV && +mp.t > num('mp_post')) {
    ls.set(POS_KEY, JSON.stringify({ X: mp.X, Y: mp.Y, y: mp.y, f: mp.f })); ls.set('mp_post', String(+mp.t));
    if (H && posDone && !Q.has('nopos')) try { placeAt(mp); } catch (e) {}
    saver.notePos(mp, +mp.t);
    LOG('雲端位置比本機新（另一台裝置），已讀回', mp.X, mp.Y);
  }
  ls.set('mp_uid', SV.uid);
  if (d) try { await withTimeout(saver.probe(), 5000, 'probe'); } catch (e) {}   /* 已有存檔列才探測（沒有列時 player_save_v 會建空列，交給第一次存檔） */
  if (saver.S.paused || SV.passive) return;
  if (csv && m.ls) remember(m);
  saver.start({ base: csv, minVer: dec === 'push' ? csv + 1 : 0 });
  if (ls.get('rc_name')) NAMES.claim(ls.get('rc_name'));
  proven();
  LOG('雲端存檔就緒', m ? '（雲端 ' + new Date(+m.t).toLocaleString() + '）' : '（雲端還沒有存檔）');
}
/* 雲端 map1pos 能不能採用：要有版本號與角色、版本不低於進度版本、是同一個角色（沒有版本號的舊位置不採用，Astra #109） */
function posOk(mp, csv, cid) { return !!(mp && Number.isFinite(mp.X) && Number.isFinite(mp.Y) && /^[0-9]{1,15}$/.test(String(mp.sv)) && +mp.sv >= csv && mp.cid && (!cid || mp.cid === cid)); }
async function refreshTok() { try { const g = await SV.client.auth.getSession(); const s = g && g.data && g.data.session; if (s?.user?.id === SV.uid && s.access_token) SV.tok = s.access_token; } catch (e) {} }
/* 雲端較新：寫回本機 rc_ 鍵，版本對齊雲端；遊戲一載入就讀過本機資料，所以重新載入一次（同一份雲端存檔只重載一次，不會循環） */
function restore(m, mp, csv) {
  let changed = false;
  const data = progressOf(m);
  ls.set('mp_yield', String(csv));   /* 寫到一半關頁：下次開頁一定再讀一次雲端，不會把半新半舊的內容當成新進度 */
  // 雲端快照可能在取得技能／物品之前建立。讀回時清掉本機獨有的舊值，避免復活已丟棄的錢袋等。
  for (const k of Object.keys(localStorage)) {
    if (accepts(k, data.rc_cid) && !(k in data) && (CORE.test(k) || PERCHAR.test(k) || ['rc_tut','rc_wp','rc_qual'].includes(k))) {
      localStorage.removeItem(k); changed = true;
    }
  }
  for (const [k,v] of Object.entries(data)) if (ls.get(k) !== v) { localStorage.setItem(k, v); changed = true; }
  /* 位置：map1pos 若比進度存檔新（而且是同一版或之後的進度）就用它 */
  const pp = posOk(mp, csv, m.cid) && (!m.pos || +mp.t >= +m.t) ? mp : m.pos;
  if (pp && Number.isFinite(pp.X)) {
    ls.set(POS_KEY, JSON.stringify({ X: pp.X, Y: pp.Y, y: pp.y, f: pp.f })); ls.set('mp_post', String(+pp.t || +m.t || 0));
    if (H && posDone && !Q.has('nopos')) try { placeAt(pp); } catch (e) {}
    saver.notePos(pp, +pp.t || +m.t || 0);
  }
  ls.set('mp_uid', SV.uid);
  remember(m);
  saver.adopt(csv, +m.t); proven(); ls.set(K.legacyT, String(+m.t || 0));
  ls.set('mp_yield', '');
  LOG('雲端存檔比本機新，已讀回', Object.keys(m.ls).length, '個欄位');
  if (changed) { let done = null; try { done = sessionStorage.getItem('mp_reload'); } catch (e) {} const tag = SV.uid + ':' + csv + ':' + m.t; if (done !== tag) { try { sessionStorage.setItem('mp_reload', tag); } catch (e) {} saver.pause('restore'); location.reload(); return true; } }
  return false;
}
/* 離開頁面：keepalive（save.js 決定送什麼） */
function onLeave() { keepPosLocal(); if (!OFF) saver.leave(); }
addEventListener('pagehide', onLeave);
document.addEventListener('visibilitychange', () => { if (document.hidden) onLeave(); else if (!OFF) cloudKick(); });
addEventListener('online', () => cloudKick());
/* 事件來源 → 存檔分級（save.js 的 classOf） */
addEventListener('rc:level', () => saver.request('level'));
addEventListener('rc:kill', () => saver.request('kill'));
addEventListener('rc:death', () => saver.request('death'));
addEventListener('rc:grow', e => saver.request((e && e.detail && e.detail.why) || 'exp'));   /* combat.js growSave：level｜exp｜kill｜death｜alloc */
for (const n of ['loot', 'pickup', 'item', 'equip', 'forge', 'shop', 'gold']) addEventListener('rc:' + n, () => saver.request(n));   /* 背包／商店／鍛造模組可直接發這些事件，或呼叫 window.__save.now(原因) */
window.__save = { now: r => saver.request(r || 'force'), get state() { return saver.state; } };
/* 背包、金幣、商店、鍛造、裝備、拾取（dev/game/inventory.mjs：每次變動先寫 rc_inv_<cid> 再通知 'change'）→ 立即排入雲端 */
(function invHook() {
  const v = window.__inv?.INV;
  if (v?.on && v !== invHook.v) {
    invHook.v = v;
    let style = v.P.style, cloak = v.P.cloak || '';
    v.on(k => {
      if (k !== 'change') return;
      saver.request('item');
      // 換劍不用等下一次名字、外觀輪詢，也不必等玩家移動。
      if (style !== v.P.style) { style = v.P.style; room?.presence({ style }); }
      // 12-17 披肩外觀同樣立即同步（遠端用 window.__cloak 掛到他的角色骨架上）。
      if (cloak !== (v.P.cloak || '')) { cloak = v.P.cloak || ''; room?.presence({ cloak }); }
    });
  }
  setTimeout(invHook, 1000);
})();
/* 任務引擎：每次推進先寫 localStorage 再發事件 */
(function qHook() { const q = window.__quest; if (q && q.subscribe) { if (q !== qHook.q) { qHook.q = q; q.subscribe(() => saver.request('quest')); } } setTimeout(qHook, 1000); })();

/* 移到存檔位置：teleport 會選最高的可站表面（橋面、屋頂）並在被擋住時往外找空地；
   存檔有高度時，改用「存檔高度」選所在樓層（橋下、屋簷下），而且那裡沒被擋住才用 */
function placeAt(p) {
  H.teleport(p.X, p.Y);
  const P = H.P;
  /* 落地和走路用同一套腳底範圍（heroLand），進場第一格才不會再升降；挪開超過兩公尺或不是那一層，就照 teleport 的結果 */
  if (Number.isFinite(p.y) && H.heroLand && Math.abs(P.X - p.X) < 1e-3 && Math.abs(P.Y - p.Y) < 1e-3) {
    H.heroLand(p.y + .3);
    if (Math.abs(P.y - p.y) >= 1 || Math.hypot(P.X - p.X, P.Y - p.Y) > 2) H.teleport(p.X, p.Y);
  }
  if (Number.isFinite(p.f)) P.head = p.f;
}
/* 進遊戲回到上次位置（本機或雲端讀回的）；位置被擋住時 teleport 自己會往外找空地 */
let posDone = false;
function applyPos() {
  if (posDone || !H) return;
  /* 12-15 Astra #94 審查 P1：創角中先不還原（等創角結束再決定）；確認了新角色 → 從出生點起步；位置是別的角色的（cid 不同）也不還原。
     創角失敗改用舊外觀進入時 ccMode 會關掉、ccNew 沒設 → 照舊回到上次位置 */
  if (H.ccMode) { setTimeout(applyPos, 500); return; }
  posDone = true;
  if (H.ccNew) { keepPosLocal(); return; }
  if (Q.has('nopos')) return;
  let p = null; try { p = JSON.parse(ls.get(POS_KEY) || 'null'); } catch (e) {}
  if (!p || !Number.isFinite(p.X) || !Number.isFinite(p.Y)) return;
  if (p.cid && p.cid !== (ls.get('rc_cid') || '')) return;
  try { placeAt(p); LOG('回到上次位置', p.X, p.Y); } catch (e) {}
}

/* ============================== 連線 ============================== */
let room = null, connected = false;
const remotes = new Map();      /* peer → 遠端玩家 */
const RL = [];                  /* 同一批遠端玩家的陣列：每格用索引走訪，不建迭代器 */
let nOnline = 0;
/* 分頁交接、換帳號後立刻離開房間：舊分頁不能再佔一個名額，也不讓別人看到站著不動的分身。要回來只能重新載入 */
function leaveRoom() { if (NET.left) return; NET.left = true; try { room?.destroy(); } catch (e) {} hudUpd(); }
async function netInit() {
  /* 背景載入不阻塞遊戲。慢裝置超過 10 秒才載好時，仍要建立房間；載入失敗照常交由外層處理。 */
  const R = await import('./room.js');
  if (NET.left) return;   /* 載入途中就被另一個分頁接手 */
  /* 12-21 晝夜系統（0.17 預設開啟；預覽站 ?daynight=0 關閉）：中繼的 welcome 帶伺服器時間，包一層 WebSocket 記下來給遊戲時鐘校正；關閉時完全照舊（不包） */
  let WS;
  if (!/[?&]daynight=0(&|$)/.test(location.search)) try { const G = await import('../dev/game/gametime.mjs'); WS = G.serverTimeSocket(globalThis.WebSocket, (t, at) => { if (G.serverClock.relay(t, at)) window.__relayNow = G.serverClock.now; }); } catch (e) {}
  if (NET.left) return;
  room = R.createRoom({
    sticky: ['k'],   /* 外觀碼約 600 字元，只在加入、改變、有人來要時送 */
    WebSocket: WS, onSocial: socialClient.receive,
    ambientId: () => H?.ambientPacket || 0,
    soundClock: () => !!(window.RC_SK020 && window.__cast20?.mix),
    getUid: async () => { try { const C = await import('../../js/sb/client.js'); if (!C.configured()) return deviceId(); return (await withTimeout(C.ensureSession(), 8000, 'uid')).id; } catch (e) { return deviceId(); } },
    rateHz: N => Math.max(3, Math.min(10, 100 / N)),   /* 10 人以內每秒 10 次；更多人自動降（伺服器每連線上限 30 則／秒） */
  });
  window.__mpRoom = room; NET.started = true;
  import('./mobsync.mjs').then(({createMobSync}) => { window.__mobSync = createMobSync(room, window.__mobWorld); }).catch(e => LOG('野獸同步停用', e.message));
  socialClient.attach(room);
  room.onConnection(syncConnection);
  room.onPeers(onPeers);
  idSync(true);
}
let idT = 0;
const myCosmetics = () => appearance(window.__inv?.INV?.P.cosmetics);
/* 0.17 v9：角色編號只在「核對打開＋自己戴著限定稱號或限定外觀」時才放進廣播（別人要拿它向伺服器核對） */
const myCi = (tt, code) => (wantCid(tt, code, window.__hiddenTitles, window.__hiddenCosmetics) ? ls.get('rc_cid') || null : null);
addEventListener('rc:cosmetics', () => { const c = myCosmetics(); room?.presence({ cosmetics: c, ci: myCi(window.__rcTitleOn, c) }); });
function idSync(force) { if (!room) return; const n = myName(), k = myLook(), c = myCosmetics(), tt = window.__rcTitleOn || null; room.presence({ g: GAME, n, k, cosmetics: c, style: window.__inv?.INV?.P.style || 'plain', cloak: window.__inv?.INV?.P.cloak || '', lv: myLv(), tt, ci: myCi(tt, c) }); }
addEventListener('rc:title', () => { const tt = window.__rcTitleOn || null; room?.presence({ tt, ci: myCi(tt, myCosmetics()) }); });
addEventListener('rc:title-save', () => saver.request('title'));
/* 12-17 製作人：隊伍介面要秀隊友等級 → 等級放進 presence，升級時立即送一次 */
function myLv() { try { return window.__grow?.get().lv || 1 } catch (e) { return 1 } }
addEventListener('rc:grow', e => { if (room && e.detail?.why === 'level') room.presence({ lv: myLv() }); });
/* 0.17 附魔開關：presence.enchant＝'fire'｜'ice'｜null（combat.js 狀態一變就發 rc:enchant；另外每 1.5 秒補送，換房、重連後也會帶上，沒變 room.js 會略過） */
const myEnchant = () => { const v = window.__rcEnchant; return v === 'fire' || v === 'ice' ? v : null; };
// 手上那把的外觀（./arm_look.mjs）和動作取樣放同一則送出（sendTick），對方才能在收劍收到底的那一刻換模型。
// 這裡只補送已經送過的那份，換房、斷線重連後才帶得上；不能比動作早到。
let armSent = null;
const enchantSync = () => room?.presence(armSent === null ? { enchant: myEnchant() } : { enchant: myEnchant(), trialWeapon: armSent });
addEventListener('rc:enchant', enchantSync);
setInterval(enchantSync, 1500);
setInterval(() => { if (room) idSync(); socialClient.note(); verifyAll(); hudUpd(); }, 1500);   /* 名字、外觀改了（創角、貼設定碼）才會真的送出；沒變 room.js 會略過。verifyAll：見 onPeers 後面 */
/* 連線狀態：連上、斷線、人數變動時更新，另外每 1.5 秒看一次（滿員、放棄重試只記在 stats，沒有事件） */
const NET = { started: false, left: false, clock: netClock() };
function hudUpd() {
  if (OFF) return;
  if (window.RC_ENTRY) return hudSet(...statusText('paused'));   /* 帳號還沒接上：還沒開始連，不說「連線中」 */
  const c = NET.clock(connected, room?.stats.wsError, !!room?.transport);
  /* 地圖還沒建好、連線程式還在排隊下載：算連線中。拿到房間卻三分鐘都載不到連線程式，才說多人暫停 */
  const waiting = !NET.started || !!(room && !room.transport && c.downFor < 180000);
  hudSet(...statusText(wsPhase({ ...c, waiting, room, moved: SV.passive === 'tab' }), nOnline + 1));
}

/* ---------- 送出自己的狀態 ---------- */
const SVEC = [0, 0, 0, 0, '', 0, 1, 0, 0, 0], SPATCH = { s: SVEC, trialWeapon: '' };
const last = { X: 1e9, Y: 1e9, h: 1e9, f: 1e9, n: '', ts: 1, t: 0, once: 0, rs: 0, acc: 0, at: null, at0: 0, confirm: 0 };
const r2 = v => Math.round(v * 100) / 100;
// 重連會先送整份 presence。不能讓其他玩家先看到斷線前的位置，再跳到目前的位置。
function syncConnection(c) {
  connected = !!c; hudUpd();
  if (c) {
    idSync(true);
    last.X = Infinity; last.acc = SEND_MS; sendTick(0);
  } else {
    outbox.clear(); room.presence({ say: null, s: null }); ptOffline();
  }
}
function sendTick(dt) {
  if (!room || !connected || !H) return;
  last.acc += dt * 1000; if (last.acc < SEND_MS) return; const elapsed = last.acc / 1000; last.acc = 0;
  const P = H.P, hero = H.hero, CB = H.CB; if (!P || !hero) return;
  let n = H.heroCur, a;
  if (n === '__split') { n = H.splitN || 'Idle'; a = H.splitA; } else a = H.heroActs[n];   /* 上下半身分開播（蓄力、邊跑邊擋）：送上半身的片段 */ const t = a ? a.time : 0, ts = a ? (a.paused || !a.enabled ? 0 : a.timeScale) : 1, once = a && a.loop === H.THREE.LoopOnce ? 1 : 0;
  /* 只播一次的片段：同一片段又從頭播（連段）→ 重播序號 +1 */
  if (a && a === last.at && once && t + 0.05 < last.at0) last.rs = (last.rs + 1) % 1000;
  last.at = a; last.at0 = t;
  const X = P.X, Y = P.Y, h = P.y + ((CB && CB.hop) || 0), f = hero.rotation.y;
  let df = Math.abs(f - last.f) % (2 * Math.PI); if (df > Math.PI) df = 2 * Math.PI - df;
  // 第十欄為拔出比例（千分比）。負值代表收劍，舊版九欄仍視為持劍。換手中送畫面上的姿勢進度，別人看到的才和自己一樣。
  const blade = CB?.blade, bp = blade ? Math.round((blade.show ?? blade.p) * 1000) * (blade.dir < 0 ? -1 : 1) : 1000;
  const wt = H.weaponTrial, arm = wt ? packArm(wt.choice, wt.grade) : '', armed = wt && arm !== armSent;
  if (armed) SPATCH.trialWeapon = armSent = arm;
  const ch = armed || once !== SVEC[7] || bp !== SVEC[9] || Math.abs(X - last.X) > 0.03 || Math.abs(Y - last.Y) > 0.03 || Math.abs(h - last.h) > 0.03 || df > 0.03 || n !== last.n || Math.abs(ts - last.ts) > 0.05 || last.rs !== SVEC[8] || (ts === 0 && Math.abs(t - last.t) > 0.03);
  /* 收招後完全站定，若唯一的待機更新遺失，對方只能等房間的整份快照。
     安靜 0.3 秒後補一次循環片段的當前時間。已有後續更新就不補，不增加待機常態流量。 */
  // 格擋、蓄力停步不換片段。再送一筆靜止位置，讓收端能區分站定和短缺包。
  if (ch && (n === 'Sword_Block' || n === H.heavyClip) && Math.hypot(X - last.X, Y - last.Y) > .03) last.confirm = .1;
  else if (ch) last.confirm = !once && ts > 0 && (n !== last.n || last.ts === 0 || SVEC[7]) ? .3 : 0;
  else {
    if (!(last.confirm > 0)) return;
    last.confirm -= elapsed;
    if (last.confirm > 1e-6) return;
    last.confirm = 0;
  }
  last.X = X; last.Y = Y; last.h = h; last.f = f; last.n = n; last.ts = ts; last.t = t;
  SVEC[0] = r2(X); SVEC[1] = r2(Y); SVEC[2] = r2(h); SVEC[3] = Math.round(f * 1000) / 1000; SVEC[4] = n || ''; SVEC[5] = r2(t); SVEC[6] = r2(ts); SVEC[7] = once; SVEC[8] = last.rs; SVEC[9] = bp;
  room.presence(SPATCH);
}

/* ============================== 其他玩家 ============================== */
const NS = 8;   /* 每人保留最近 8 筆位置（環狀） */
const AQ = 8;   /* 每人最多排 8 個待套用的動作變化 */
const outbox = chatOutbox()
function showChat(r, t) { chatLine(r.name, t, false); sayBubble(r.lab, t) }
function chatLine(name, text, me) { window.dispatchEvent(new CustomEvent('rc:chat', { detail: { name, text, me } })) }
function sayBubble(lab, text) {
  if (!lab || !lab.d || !lab.d.parentElement) return
  let b = lab.say; if (!b) { b = document.createElement('div'); b.className = 'rcSay'; lab.d.parentElement.appendChild(b); lab.say = b }
  b.textContent = text; b.classList.add('on'); clearTimeout(b.tm); b.tm = setTimeout(() => b.classList.remove('on'), 6000)
}
window.RC_CHAT = {
  say(text) {
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 80); if (!text) return false
    if (room && connected) room.presence({ say: outbox.push(text) })
    chatLine(myName(), text, true); return true
  },
  online() { return connected ? nOnline : 0 },
}
/* ===== 12-17 組隊（製作人：P 鍵；隊伍上限 6 人；可輸入名字邀請、指著玩家按滾輪＋右鍵邀請；攻略團 100 人先做介面）=====
   不改伺服器：跟聊天一樣放在 presence。
   - pty：{id, ld, m}——新版帶 v、term 與最後確認的名單 m，舊版隊員只帶 id 與 ld。
   - pinv：[{to, id, n, t}]——我送出、還沒回覆的邀請（最多 5 筆，60 秒過期）。
   - pans：[{to, id, ok, n, t}]——我對邀請的回覆清單（保留 15 秒）。逐筆帶序號，同一個送出週期內接受又婉拒別人也不會互相覆蓋（Astra #185 審查）。隊長看到 ok 才把人加進名單。
   - 到期清理（邀請 60 秒、等待隊長確認 8 秒、隊長離線）由本機每秒計時器處理，不依賴別人的 presence 事件。 */
const publishVitals=publisher()
const MV_BAD='雙方遊戲版本不同，請更新後再組隊。'
const MV_WAIT='等待雙方遊戲版本，請稍後再試。'
function ptVersion(r){
  const mine=window.__mobSync?.version
  return !Number.isInteger(mine)||!Number.isInteger(r?.mv)?0:r.mv===mine?1:-1
}
const PARTY_MAX = 6, INV_MS = 60000, ANS_MS = 15000
const PT = { established:false, term:0, back:false, names:new Map(), looks:new Map(), modern:false, id: '', ld: '', m: [], inv: [], n: 0, ans: 0, answers: [], last: null, timer: 0, incoming: new Map(), seen: new Set(), done: new Set(), wait: 0 }
const myPeer = () => (room && room.peerId) || ''
// 中繼校過的時間，兩台電腦的時鐘差多少都不影響。沒校到（舊中繼、關掉晝夜）就回 null
const ptClock = () => { const t = window.__relayNow?.(); return Number.isFinite(t) ? t : null }
// 邀請到幾點為止，換算成本機時間。對方沒帶、沒校時或數字離譜，就從收到時算 60 秒
function ptUntil(v, now) {
  const clock = ptClock(), left = clock !== null && Number.isFinite(v.x) ? v.x - clock : 0
  return now + (left > 0 && left <= INV_MS + 2000 ? Math.min(left, INV_MS) : INV_MS)
}
const ptLeft = until => Math.max(0, Math.min(INV_MS / 1000, Math.ceil((until - Date.now()) / 1000)))
function ptEmit(type, extra) { window.dispatchEvent(new CustomEvent('rc:party', { detail: Object.assign({ type }, extra || {}) })) }
function ptSend() {
  if (!room) return
  const me = myPeer(), now = Date.now()
  PT.inv = PT.inv.filter(v => now - v.t < INV_MS)
  room.presence({ pty: { v:2, back:PT.back, trial:PT.trial?.ld, term:PT.term, id:PT.id, ld:PT.ld, m:PT.m.slice() }, pinv: PT.inv.map(v => ({ ...v })) })
}
function ptAnswer(to, id, ok) {
  const now = Date.now()
  PT.answers = PT.answers.filter(v => now - v.t < ANS_MS).concat({ to, id, ok, n: ++PT.ans, t: now }).slice(-8)
  if (room) room.presence({ pans: PT.answers.map(v => ({ ...v })) })
}
/* 本機計時器：連線中每秒用最後一份名單重跑一次（seen／done 保證邀請與回覆不會重複處理），讓逾時與隊長離線不必等別人的事件 */
function ptTick() {
  if (!room || !connected) {
    if (PT.incoming.size) { PT.incoming.clear(); ptEmit('change') }
    if (!room) { clearInterval(PT.timer); PT.timer = 0 }
    return
  }
  const now = Date.now()
  if (PT.answers.some(v => now - v.t >= ANS_MS)) { PT.answers = PT.answers.filter(v => now - v.t < ANS_MS); room.presence({ pans: PT.answers.map(v => ({ ...v })) }) }
  if (PT.last) try { partyPeers(PT.last) } catch (e) { LOG('組隊同步失敗', e && e.message) }
}
function ptReset(msg) { PT.established=false;PT.term=0;PT.back=false;PT.trial=null;PT.names.clear();PT.looks.clear();PT.modern=false;PT.id = ''; PT.ld = ''; PT.m = []; PT.inv = []; PT.wait = 0; ptSend(); ptEmit('change', msg ? { msg } : null) }
// 中繼斷線就會通知其他玩家移除本機。保留已確認的隊籍，清空待處理邀請與回覆。
function ptOffline() {
  PT.last = null
  PT.incoming.clear()
  PT.answers = []
  room.presence({ pans: [] })
  if(PT.id&&!PT.wait&&PT.m.length>1&&(PT.back||PT.m.some(p=>remotes.get(p)?.pty?.id===PT.id))){
    PT.back=true
    PT.inv=[];ptSend();ptEmit('change');return
  }
  const msg = !PT.id ? '' : PT.wait ? '連線中斷，已取消加入隊伍'
    : PT.m.length === 1 ? '連線中斷，邀請已取消'
    : PT.ld === myPeer() ? '連線中斷，隊伍已解散' : '連線中斷，已離開隊伍'
  ptReset(msg)
}
function ptName(peer) { if (peer === myPeer()) return myName(); const r = remotes.get(peer); return r ? r.name : PT.names.get(peer)||'（已離線）' }
function ptFind(who) {
  if (remotes.has(who)) return who
  const k = String(who || '').trim().toLowerCase(); if (!k) return ''
  for (const [peer, r] of remotes) if ((r.name || '').toLowerCase() === k) return peer
  return ''
}
function visibleParty(){return PT.trial||PT}
function memberInfo(peer) {
  const me=peer===myPeer(),r=remotes.get(peer),online=connected&&(me?!PT.back||!!PT.trial:!!r&&(!visibleParty().m.includes(peer)||ptVersion(r)===1&&(!r.pty?.back||r.pty.trial===PT.ld)))
  const [x,y]=me?[H.P.X,H.P.Y]:online&&r.lastS?r.lastS:[]
  // 外觀碼本來就在房間狀態裡（k），這裡只是帶出來。離線的隊友沿用最後看到的
  const look=me?myLook():r?r.look||'':PT.looks.get(peer)||''
  return {peer,name:ptName(peer),look,online,lv:me?myLv():online?r.lv??null:null,
    ...describe(H,me?vitals(H):online?r.pv20:null,x,y)}
}
window.RC_PARTY = {
  get online() { return !!(room && connected) },
  state() { const me = myPeer(),view=visibleParty(); return { id: PT.id, leader: view.ld, provisional:!!PT.trial&&connected&&ptVersion(remotes.get(view.ld))===1&&remotes.get(view.ld)?.pty?.id===PT.id&&!remotes.get(view.ld).pty.back, me, isLeader: !!PT.id && !PT.back && PT.ld === me, pending: !!PT.wait||PT.back,
    members: view.m.slice().sort((a,b)=>Number(b===view.ld)-Number(a===view.ld)).map(peer => ({ ...memberInfo(peer), leader: peer === view.ld, me: peer === me })),
    invited: PT.inv.map(v => ({ peer: v.to, name: ptName(v.to), left: ptLeft(v.t + INV_MS) })),
    incoming: [...PT.incoming.values()].map(v => ({ peer: v.from, name: v.name, size: v.size, left: ptLeft(v.until) })) } },
  // 位置只在變動時廣播。站著不動並不代表斷線，依連線與有效座標判斷。
  distance(peer) {
    const r = remotes.get(peer)
    if (!connected || !H?.P || !r?.ns || !visibleParty().m.includes(peer)) return null
    const [x, y] = r.lastS
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null
    return Math.hypot(x - H.P.X, y - H.P.Y)
  },
  /* 隊友位置（小地圖畫藍點）；不在線上的隊友略過 */
  mates(out) { out.length = 0; if (!PT.id) return out; const me = myPeer(); for (const peer of visibleParty().m) { if (peer === me) continue; const r = remotes.get(peer); if (r) out.push(r) } return out },
  nearby() { const out = []; if (!H) return out; for (const [peer, r] of remotes) out.push({ ...memberInfo(peer), inParty: visibleParty().m.includes(peer) }); out.sort((a, b) => a.dist - b.dist); return out },
  invite(who) {
    if (!room || !connected) return { ok: false, msg: '目前沒有連線，無法組隊' }
    if(PT.back)return {ok:false,msg:'等待隊伍確認'}
    const me = myPeer(), peer = ptFind(who)
    if (!peer) return { ok: false, msg: '找不到線上玩家「' + String(who || '').trim() + '」' }
    if (peer === me) return { ok: false, msg: '不能邀請自己' }
    const version=ptVersion(remotes.get(peer))
    if(version!==1)return {ok:false,msg:version?MV_BAD:MV_WAIT}
    if (PT.id && PT.ld !== me) return { ok: false, msg: '只有隊長可以邀請' }
    if (PT.m.includes(peer)) return { ok: false, msg: ptName(peer) + ' 已經在隊伍裡' }
    if (PT.m.length + PT.inv.length >= PARTY_MAX) return { ok: false, msg: '隊伍已滿（上限 ' + PARTY_MAX + ' 人）' }
    if (PT.inv.some(v => v.to === peer)) return { ok: false, msg: '已經邀請過 ' + ptName(peer) + '，等對方回覆' }
    if (!PT.id) { PT.modern=true; PT.id = me + '.' + Date.now().toString(36); PT.ld = me; PT.m = [me] }
    PT.inv.push({ to: peer, id: PT.id, n: ++PT.n, t: Date.now(), x: ptClock() === null ? undefined : Math.round(ptClock() + INV_MS) }); if (PT.inv.length > 5) PT.inv.shift()
    ptSend(); ptEmit('change'); return { ok: true, msg: '已邀請 ' + ptName(peer) }
  },
  accept(from) {
    const v = PT.incoming.get(from); if (!v || !room) return false
    if (!connected) { ptEmit('change', { msg: '目前沒有連線，無法組隊' }); return false }
    if (PT.wait) { ptEmit('change', { msg: '正在等待隊長確認，無法接受其他邀請' }); return false }
    // 已經有隊友：照一般 MMORPG 做法，要先離開目前的隊伍才能接受別人的邀請（避免接受後原隊伍被解散）
    if (PT.id && PT.m.length > 1) { ptEmit('change', { msg: '你已經在隊伍裡，請先離開目前的隊伍再接受邀請' }); return false }
    // 對方已撤回或過期的邀請不能接受（Astra #185 審查）
    const r = remotes.get(from), live = r && Array.isArray(r.pinv) && r.pinv.some(q => q && q.to === myPeer() && q.id === v.id)
    const version=ptVersion(r)
    if(version!==1){
      if(version)PT.incoming.delete(from)
      ptEmit('change',{msg:version?MV_BAD:MV_WAIT});return false
    }
    PT.incoming.delete(from)
    if (!live || Date.now() > v.until) { ptEmit('change', { msg: '這個邀請已經失效' }); return false }
    if (PT.id && PT.ld === myPeer()) PT.inv = []
    PT.modern=r.pty?.v===2;PT.established=false;PT.term=0;PT.back=false;PT.trial=null;PT.names.clear();PT.looks.clear()
    PT.id = v.id; PT.ld = from; PT.m = []; PT.wait = Date.now()
    ptAnswer(from, v.id, 1); ptSend(); ptEmit('change', { msg: '已接受 ' + v.name + ' 的邀請，等待隊長確認…' }); return true
  },
  decline(from) {
    const v = PT.incoming.get(from); if (!v) return false
    PT.incoming.delete(from); if (room && connected) ptAnswer(from, v.id, 0); ptEmit('change'); return true
  },
  promote(peer) {
    if(!connected||!PT.id||PT.wait||PT.back||PT.ld!==myPeer())return {ok:false,msg:'只有隊長可以移交'}
    const q=remotes.get(peer)?.pty
    if(peer===myPeer()||!PT.m.includes(peer)||q?.id!==PT.id||q.back)return {ok:false,msg:'請選擇在線隊員'}
    const version=ptVersion(remotes.get(peer))
    if(version!==1)return {ok:false,msg:version?MV_BAD:MV_WAIT}
    if(q.v!==2)return {ok:false,msg:'對方版本不支援接任隊長'}
    transfer(PT,peer);ptSend();ptEmit('change')
    return {ok:true,msg:'已移交隊長'}
  },
  leave() { if (!PT.id) return false; ptReset('已離開隊伍'); return true },
  kick(peer) { if (!connected || PT.back || !PT.id || PT.ld !== myPeer() || peer === myPeer() || !PT.m.includes(peer)) return false; PT.m = PT.m.filter(q => q !== peer); ptSend(); ptEmit('change', { msg: '已將 ' + ptName(peer) + ' 移出隊伍' }); return true },
  /* 畫面座標（sx, sy）附近 70 px 內、最靠近的其他玩家（滾輪＋右鍵邀請用） */
  pick(sx, sy) {
    if (!H) return ''
    const v = new H.THREE.Vector3(); let best = '', bd = 70
    for (const [peer, r] of remotes) {
      if (!r.vis) continue
      v.set(r.x - 600, r.h + 1.2, 550 - r.y).project(H.camera); if (v.z > 1) continue
      const d = Math.hypot((v.x + 1) / 2 * innerWidth - sx, (1 - v.y) / 2 * innerHeight - sy); if (d < bd) { bd = d; best = peer }
    }
    return best
  },
}
/* 每次收到 presence：處理邀請、回覆、名單同步 */
function partyPeers(list) {
  if (!connected) return
  const me = myPeer(); if (!me) return
  PT.last = list; if (!PT.timer) PT.timer = setInterval(ptTick, 1000)
  const now = Date.now(); let dirty = false
  for (const p of list) {
    if (p.isMe) continue
    const pr = p.presence || {}, from = p.peer, r = remotes.get(from); if (!r) continue
    const version=ptVersion(r)
    if(version!==1){
      // 未收到版本時保留序號，下一次 presence 才處理。
      if(version<0&&PT.incoming.delete(from))ptEmit('change',{msg:MV_BAD})
      if(version<0){
        const had=PT.inv.length
        PT.inv=PT.inv.filter(v=>v.to!==from)
        let notify=had!==PT.inv.length
        if(notify)dirty=true
        for(const v of Array.isArray(pr.pinv)?pr.pinv:[]){
          if(v?.to!==me||PT.seen.has(from+':'+v.n))continue
          PT.seen.add(from+':'+v.n);notify=true
        }
        if(notify)ptEmit('change',{msg:MV_BAD})
      }
      continue
    }
    for (const v of Array.isArray(pr.pinv) ? pr.pinv : []) {
      if (!v || v.to !== me || typeof v.id !== 'string') continue
      const key = from + ':' + v.n; if (PT.seen.has(key)) continue
      PT.seen.add(key)
      if (PT.id === v.id) continue
      const size = Array.isArray(pr.pty?.m) ? pr.pty.m.length : 1
      PT.incoming.set(from, { from, name: r.name || '旅人', id: v.id, until: ptUntil(v, now), size }); ptEmit('invite', { from, name: r.name || '旅人' })
    }
    // 撤回或過期的邀請：對方的 pinv 已經沒有給我的這一筆，就把卡片撤下
    const iv = PT.incoming.get(from)
    if (iv && !(Array.isArray(pr.pinv) && pr.pinv.some(q => q && q.to === me && q.id === iv.id))) { PT.incoming.delete(from); ptEmit('change') }
    for (const a of Array.isArray(pr.pans) ? pr.pans : pr.pans ? [pr.pans] : []) {   // 舊版用戶端送單筆物件
      if (!a || a.to !== me || PT.done.has(from + ':' + a.n)) continue
      PT.done.add(from + ':' + a.n)
      const i = PT.inv.findIndex(v => v.to === from && v.id === a.id && now - v.t < INV_MS)   // 過期的邀請不算（Astra #185 審查）
      if (i >= 0) {
        PT.inv.splice(i, 1); dirty = true
        if (a.ok && r.pty?.id === a.id && r.pty.ld === me && PT.ld === me && PT.id === a.id && PT.m.length < PARTY_MAX && !PT.m.includes(from)) { PT.m.push(from); ptEmit('change', { msg: (r.name || '旅人') + ' 加入了隊伍' }) }
        else if (!a.ok) ptEmit('change', { msg: (r.name || '旅人') + ' 婉拒了邀請' })
      }
    }
  }
  for (const [from, v] of PT.incoming) if (now > v.until || !remotes.has(from)) { PT.incoming.delete(from); ptEmit('change') }
  if(PT.id&&PT.ld!==me&&remotes.has(PT.ld)){
    const version=ptVersion(remotes.get(PT.ld))
    if(version<0){ptReset(MV_BAD);return}
    if(!version)return
  }
  if(PT.id&&!PT.wait&&PT.m.includes(me)){
    for(const p of PT.names.keys())if(!PT.m.includes(p)){PT.names.delete(p);PT.looks.delete(p)}
    for(const p of PT.m)if(remotes.get(p)?.name){PT.names.set(p,remotes.get(p).name);PT.looks.set(p,remotes.get(p).look||'')}
    if(!PT.modern&&remotes.get(PT.ld)?.pty?.id===PT.id){if(PT.back)dirty=true;PT.back=false}
    else PT.modern=true
  }
  if(PT.id&&!PT.wait&&PT.modern&&PT.m.includes(me)){
    const result=reconcileParty(PT,me,remotes,new Set(list.map(p=>p.peer)),ptVersion)
    if(result==='incompatible'){ptReset(MV_BAD);return}
    if(result==='wait')return
    if(result==='removed'){ptReset('已離開隊伍');return}
    if(result==='change'){dirty=true;ptEmit('change')}
  }
  if (PT.id && PT.ld === me) {
    if(PT.m.length>1)PT.established=true
    if (PT.inv.some(v => now - v.t > INV_MS || !remotes.has(v.to))) { PT.inv = PT.inv.filter(v => now - v.t < INV_MS && remotes.has(v.to)); dirty = true; ptEmit('change') }
    if (PT.m.length <= 1 && !PT.inv.length && !PT.established) { ptReset(); return }
  } else if (PT.id && (PT.wait||!PT.modern)) {
    const L = remotes.get(PT.ld), lp = L && L.pty
    // 兩人互邀、同時接受：彼此都在等對方當隊長。peer id 較小的一方接手當隊長，用對方正在等的隊伍編號，另一方照常被確認（Astra #185 審查）
    if (PT.wait && L && lp && lp.ld === me && me < PT.ld && lp.id) { PT.id = lp.id; PT.ld = me; PT.modern=true; PT.m = [me, L.peer]; PT.wait = 0; ptSend(); ptEmit('change', { msg: (L.name || '旅人') + ' 加入了隊伍' }); return }
    if (!L || !lp || lp.id !== PT.id) { if (!PT.wait || now - PT.wait > 8000) { ptReset(L ? '隊伍已解散' : '隊長已離線，隊伍解散'); return } }
    else if (Array.isArray(lp.m) && lp.m.includes(me)) { const was = PT.wait; PT.wait = 0; const m = lp.m.slice(0, PARTY_MAX); if (was || m.join() !== PT.m.join()) { PT.m = m; if(was&&lp.v===2){PT.modern=true;PT.term=lp.term||0;dirty=true} ptEmit('change', was ? { msg: '已加入 ' + (L.name || '旅人') + ' 的隊伍' } : null) } }
    else if (!PT.wait || now - PT.wait > 8000) { ptReset(PT.wait ? '加入隊伍失敗（隊伍可能已滿）' : '你已被移出隊伍'); return }
  }
  if (dirty) ptSend()
}
function onPeers(list) {
  if (!H) return;
  const seen = new Set(); let n = 0;
  for (const p of list) {
    if (p.isMe && p.sameTab) continue;
    const pr = p.presence || {}; if (pr.g !== GAME || !Array.isArray(pr.s) || pr.s.length < 9) continue;
    n++; seen.add(p.peer);
    let r = remotes.get(p.peer); if (!r) { r = addRemote(p.peer); r.sayN = 0; remotes.set(p.peer, r); RL.push(r); }
    r.seenAt = performance.now();
    // 名字和稱號分開更新，避免改名時刪除稱號或重啟動畫。
    const name = typeof pr.n === 'string' && pr.n ? pr.n.slice(0, 16) : '旅人';
    if (name !== r.name) { r.name = name; r.nameText.data = name; }
    // 0.17 v9：對方廣播的稱號、外觀先記下來，限定的要伺服器核對通過才畫（showLimited）
    r.ttIn = titleId(pr.tt); r.ci = peerCid(pr.ci); r.cosIn = peerCode(pr.cosmetics);
    showLimited(r);
    if ((pr.k || '') !== r.look) { r.look = pr.k || ''; r.err = ''; r.gen++; r.retry = 0; }
    // 款式獨立於創角碼，換劍時不重建角色。未知款式也不擴充材質快取。
    const style = swordStyle(pr.style);
    if (style !== r.style) { r.style = style; styleSword(r); }
    receivePose(r, pr.ambientId, r.seenAt);
    enchantPeer(r, pr.enchant);
    // 披肩：角色重建（換外觀）後 root 會換新，apply 會自己判斷要不要重掛；重複呼叫無害。（r.cosmetics 是核對後的外觀碼，showLimited 設定）
    r.cloak = typeof pr.cloak === 'string' ? pr.cloak : '';
    r.lv = Number.isInteger(pr.lv) && pr.lv > 0 && pr.lv < 1000 ? pr.lv : null;
    if (r.root && r.sex) syncCloak(r);
    const arm = readArm(pr.trialWeapon), rearmed = arm !== r.armIn;
    if (rearmed) r.armIn = arm;
    if (pr.s !== r.lastS) { r.lastS = pr.s; ingest(r, pr.s); }
    else if (rearmed) ingestAct(r, pr.s, performance.now());
    r.mv=pr.mv; r.pv20=pr.pv20; r.pty = pr.pty; r.pinv = pr.pinv;
    receiveChat(r, p.sayBase, pr.say, showChat)
  }
  for (const [id, r] of remotes) if (!seen.has(id)) { removeRemote(r); remotes.delete(id); const i = RL.indexOf(r); if (i >= 0) RL.splice(i, 1); }
  nOnline = n; hudUpd();
  try { partyPeers(list) } catch (e) { LOG('組隊同步失敗', e && e.message) }
}
/* 0.17 v9：別人畫面上的限定稱號、限定外觀（./peer_verify.mjs）。核對介面由隱藏任務掛上（window.__hiddenTitles／__hiddenCosmetics）；
   查詢回來（onChange）、介面掛上或換掉、每 1.5 秒（快取過期時背景重查）都重新套一次。只有結果變了才動名牌或外觀。
   檢視端示範（本機、預覽站的 ?title=demo／?cosmetic=demo）照廣播顯示；正式站沒有這個例外。 */
const TDEMO = appearanceDemo('title'), CDEMO = appearanceDemo('cosmetic');
function showLimited(r) {
  const tt = shownTitle(r.ttIn, r.ci, r.name, window.__hiddenTitles, TDEMO);
  if (tt !== r.tt) {
    r.tt = tt;
    r.title?.remove();
    r.title = titleNode(tt);
    if (r.title) r.lab.d.prepend(r.title);
  }
  const code = shownWear(r.cosIn, r.ci, r.name, window.__hiddenCosmetics, CDEMO);
  if (code !== r.cosmetics) { r.cosmetics = code; if (r.root && r.sex) syncCloak(r); }
}
let verT = null, verC = null, offT = null, offC = null;
function verifyAll() {
  if (!H) return;
  const T = window.__hiddenTitles || null, C = window.__hiddenCosmetics || null;
  if (T !== verT) { try { offT?.() } catch (e) {} offT = null; verT = T; try { offT = T?.onChange?.(verifyAll) || null } catch (e) {} }
  if (C !== verC) { try { offC?.() } catch (e) {} offC = null; verC = C; try { offC = C?.onChange?.(verifyAll) || null } catch (e) {} }
  for (let i = 0; i < RL.length; i++) if (RL[i].lab) showLimited(RL[i]);
}
function addRemote(peer) {
  const THREE = H.THREE;
  const r = { peer, name: '', look: null, lastS: null, seenAt: 0, g: new THREE.Group(), cc: null, root: null, mix: null, acts: null, cur: null, grip: null, sword: null, building: false, gen: 0,
    tx: new Float64Array(NS), ty: new Float64Array(NS), th: new Float64Array(NS), tf: new Float64Array(NS), tm: new Float64Array(NS), ns: 0, hd: 0,
    armIn: '', trialWeapon: '',   /* armIn：最新收到的；trialWeapon：畫面上這一刻該畫的（remoteBlade 設定） */
    x: 0, y: 0, h: 0, f: 0, anim: { arm: '', blade: 1000, n: 'Idle', t: 0, ts: 1, once: 0, rs: -1 },
    aq: { arm: new Array(AQ).fill(''), blade: new Int16Array(AQ), n: new Array(AQ).fill(''), t: new Float64Array(AQ), ts: new Float64Array(AQ), once: new Uint8Array(AQ), rs: new Int32Array(AQ), at: new Float64Array(AQ), h: 0, cnt: 0, ln: '', lrs: -1, lts: 1, lt: 0 }, skip: 0, acc: 0, size: 0, retry: 0, hiddenAt: 0, lab: null, vis: true };
  H.scene.add(r.g);
  H.addLabel(0, 0, '旅人', 'pl', '#7fd4ff', 80, { abs: 0 }); r.lab = H.LB[H.LB.length - 1]; r.lab.d.classList.add('mpName');
  r.nameText = document.createTextNode('旅人'); r.lab.d.replaceChildren(r.nameText); r.tt = null; r.ttIn = null; r.ci = ''; r.cosIn = 0; r.cosmetics = 0;   /* r.tt：畫面上的稱號（核對後）；位置時間環改名 r.tm（12-21：兩者同名，稱號會把時間環蓋成 null，收到位置就報錯） */
  return r;
}
function removeRemote(r) {
  r.gen++;
  enchantPeer(r, null);
  if (r.lab) { const i = H.LB.indexOf(r.lab); if (i >= 0) H.LB.splice(i, 1); r.lab.d.remove(); r.lab = null; }
  H.scene.remove(r.g); disposeCC(r);
}
/* 遠端玩家的附魔：名牌下方一行字（火焰附魔／冰霜附魔），並發 rc:enchant-remote 給特效端接武器光效。
   欄位用完整名稱 enchantEl、enchantTag（12-21 踩雷：r.tt 撞名）。名牌文字被改名重寫時這裡會補掛回去。 */
function enchantPeer(r, v) {
  const el = v === 'fire' || v === 'ice' ? v : null;
  if (el !== (r.enchantEl ?? null)) { r.enchantEl = el; dispatchEvent(new CustomEvent('rc:enchant-remote', { detail: { peer: r.peer, element: el, remote: r } })); }
  let t = r.enchantTag;
  if (!el) { t?.remove(); return; }
  if (!t) { t = r.enchantTag = document.createElement('i'); t.className = 'mpEnch'; }
  if (t.dataset.el !== el) { t.dataset.el = el; t.textContent = el === 'fire' ? '火焰附魔' : '冰霜附魔'; }
  if (r.lab && t.parentNode !== r.lab.d) r.lab.d.append(t);
}
function ingest(r, s) {
  const X = +s[0], Y = +s[1], h = +s[2], f = +s[3]; if (!Number.isFinite(X) || !Number.isFinite(Y) || !Number.isFinite(h) || !Number.isFinite(f)) return;
  const now = performance.now();
  if (r.ns === 0) { r.x = X; r.y = Y; r.h = h; r.f = f; }
  else {
    const li = (r.hd + NS - 1) % NS;
    if (r.coastSpeed && now - r.tm[li] < 8) { r.hd = li; r.ns--; } // 補包同時到達只留最後一筆位置
    /* 停了一陣子又開始動：補一筆「剛剛還在原地」，才不會從很久以前的位置滑過來 */
    if (now - r.tm[li] > 250 && !(r.coastSpeed && now - r.tm[li] <= INTERP_MS + 300)) push(r, r.tx[li], r.ty[li], r.th[li], r.tf[li], now - SEND_MS);
    /* 跳太遠（傳送、重生）：直接到位 */
    if (Math.abs(X - r.tx[li]) + Math.abs(Y - r.ty[li]) > 15) { r.ns = 0; r.coastSpeed = 0; r.x = X; r.y = Y; r.h = h; r.f = f; }
  }
  push(r, X, Y, h, f, now);
  ingestAct(r, s, now);
}
function ingestAct(r, s, now) {
  /* 動作也跟位置一樣延後 0.15 秒才換（放進小佇列，tick 到時間才套用），起手、落地才會跟位置對得上 */
  const q = r.aq, n = String(s[4] || 'Idle'), rs = s[8] | 0, ts0 = +s[6], t0 = +s[5], ts = Number.isFinite(ts0) ? ts0 : 1, t = Number.isFinite(t0) ? t0 : 0;
  const blade = Number.isInteger(s[9]) && Math.abs(s[9]) <= 1000 ? s[9] : 1000;
  const arm = r.armIn;   /* 武器跟著動作一起排隊，不能收到就換：拔收進度還在 0.15 秒前 */
  if (!(arm !== q.lastArm || blade !== q.lastBlade || n !== q.ln || rs !== q.lrs || ts !== q.lts || !!s[7] !== q.lastOnce || (ts === 0 && t !== q.lt))) return;
  if (r.mix) prepareAction(r, n);
  q.lastOnce = !!s[7]; q.lastArm = arm; q.lastBlade = blade; q.ln = n; q.lrs = rs; q.lts = ts; q.lt = t;
  if (q.cnt === AQ) { q.h = (q.h + 1) % AQ; q.cnt--; }   /* 滿了丟最舊的 */
  const i = (q.h + q.cnt) % AQ; if (q.arm) q.arm[i] = arm; q.blade[i] = blade; q.n[i] = n; q.t[i] = t; q.ts[i] = ts; q.once[i] = s[7] ? 1 : 0; q.rs[i] = rs; q.at[i] = now; q.cnt++;
}
/* 每格：把畫面時間已到的動作變化套用上去 */
function animTick(r, now) {
  const q = r.aq, rt = now - INTERP_MS;
  while (q.cnt && q.at[q.h] <= rt) {
    const i = q.h, a = r.anim, restart = q.rs[i] !== a.rs;
    /* 同一段「手動對時」片段（ts=0）的連續兩筆：記下片段時間的前進速度，下一筆還沒到時用它補 */
    const continuous = !restart && a.ts === 0 && q.ts[i] === 0 && a.n === q.n[i];
    if (!continuous) a.drawAt = undefined;
    const same = continuous && q.at[i] > a.at;
    a.first = !continuous;
    a.rate = same ? Math.max(0, Math.min(3, (q.t[i] - a.t) / ((q.at[i] - a.at) / 1000))) : 0;
    a.arm = q.arm?.[i] || ''; a.blade = q.blade[i]; a.at = q.at[i]; a.n = q.n[i]; a.t = q.t[i]; a.ts = q.ts[i]; a.once = q.once[i]; a.rs = q.rs[i];
    q.h = (q.h + 1) % AQ; q.cnt--;
    playAnim(r, restart);
  }
  scrub(r, rt);
}
/* 12-18 製作人：其他玩家攻擊時動作卡卡的。
   主角的攻擊片段是程式逐格對時（timeScale 0、每格設 time，讓劍掃過正前方的時間對準判定），
   對方只送得出每秒最多 10 筆片段時間；原本收到一筆才跳一格，看起來像每秒 10 格的定格。
   改成在相鄰兩筆之間依畫面時間內插片段時間（同一片段、同一次重播）；下一筆還沒到時用前兩筆的速度往前補，最多補 0.15 秒。 */
function qNext(q, a, rt) {
  if (!q.cnt || (q.n[q.h] === a.n && q.rs[q.h] === a.rs)) return 0;
  return Math.max(.001, (q.at[q.h] - rt) / 1000);
}
function scrub(r, rt) {
  const a = r.anim, act = r.cur;
  // 手動對時的技能也要讀同一條含停格的動作軌，不能由技能的牆鐘搶先收招。
  if (!act || !a.at || (r.show20?.posing && (a.ts !== 0 || r.show20.track !== a.n))) return;
  if (a.ts !== 0) {
    // 翻滾落地後，若尚未收到收招，分攤最後 200 ms 的動作。收到換招仍在原本的幀切換。
    if (a.once && a.ts > 0 && a.n.startsWith('Dodge_')) {
      const left = Math.max(0, act.getClip().duration - act.time) / a.ts;
      const until = left < .2 ? qNext(r.aq, a, rt) : 0;
      act.timeScale = a.ts * (until > 0 ? Math.min(1, left / until) : Math.min(1, Math.max(.1, left / .2)));
    }
    return;
  }
  const q = r.aq, dur = act.getClip().duration;
  const j = q.h;
  let t = a.t;
  const age = Math.max(0, (rt - a.at) / 1000);
  if (q.cnt && q.n[j] === a.n && q.rs[j] === a.rs && q.ts[j] === 0 && q.at[j] > a.at) {
    // 相同時間值代表刻意停住。不能因為兩筆相等就改用外推。
    const u = Math.max(0, Math.min(1, (rt - a.at) / (q.at[j] - a.at)));
    t += (q.t[j] - a.t) * u;
  } else if (a.rate) {
    // 前 50 ms 按原速，餘下的預測額度慢慢用，避免瞬間衝到片尾。
    t += a.rate * (a.once && age > .05 ? Math.min(.15, .05 + (age - .05) / 3) : Math.min(.15, age));
  } else if (a.once && !q.cnt && a.first) {
    t += Math.min(.08, age * .35);
  }
  // 遲到的樣本可能落在已補出的姿勢後方。保留上次顯示值（playAnim 會寫入原始時間），
  // 同一刀只向前追，連續到包也不超過每秒三秒片段。換招、重播或離開對時都重新起算。
  if (a.drawAt !== undefined) {
    const step = Math.max(0, rt - a.drawAt) * .003;
    const dt = step / 3;
    // 真正同值的停頓、蓄力不猜測。單次揮刀預測超前時，短暫降到四分之一速讓樣本追上。
    const moving = a.once && age < .4 && (a.rate || a.first) && !(q.cnt && q.n[j] === a.n && q.rs[j] === a.rs && q.t[j] === a.t);
    const floor = moving && dt < .1 && t <= a.shown ? Math.min(.25 * dt, Math.max(0, a.t + .15 - a.shown)) : 0;
    const tail = moving && dt < .1 ? Math.max(0, dur - a.shown) * (1 - Math.exp(-dt / .085)) : step;
    t = a.shown + Math.min(step, tail, Math.max(floor, t - a.shown));
  }
  a.drawAt = rt;
  a.shown = act.time = Math.max(0, Math.min(t, dur - 1e-3));
}
function push(r, X, Y, h, f, t) { const i = r.hd; r.tx[i] = X; r.ty[i] = Y; r.th[i] = h; r.tf[i] = f; r.tm[i] = t; r.hd = (i + 1) % NS; if (r.ns < NS) r.ns++; }
const angLerp = (a, b, k) => { let d = (b - a) % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; else if (d < -Math.PI) d += 2 * Math.PI; return a + d * k; };
/* 內插：找出畫面時間（現在 −0.15 秒）前後兩筆 */
let pathAt = -1, pathMs = 0, pathWait = [];
const PATH_MAX = 1, PATHS = new Map();   /* 一格最多花這麼多毫秒開算讓路。算過的路段共用：很多人走同一段只算一次 */
const pathKey = (r, i, j) => r.tx[i] + ',' + r.ty[i] + ',' + r.th[i] + ',' + r.tx[j] + ',' + r.ty[j] + ',' + r.th[j];
const pathArgs = (r, i, j) => [r.tx[i], r.ty[i], r.th[i], r.tx[j], r.ty[j], r.th[j]];
function pathMake(k, a) { const t = performance.now(), p = H.remotePath(a[0], a[1], a[2], a[3], a[4], a[5]); pathMs += performance.now() - t; if (PATHS.size > 800) PATHS.delete(PATHS.keys().next().value); PATHS.set(k, p); return p; }
/* 這一對封包查過了沒：查過或輪得到就把路線放進 r.path 並回 true；這一格的時間用完就排隊，回 false */
function pathFor(r, i, j) {
  if (r.vis === false || !H?.remotePath) { r.path = null; r.pt0 = null; return true; }
  if (r.pt0 === r.tm[i] && r.pt1 === r.tm[j]) return true;
  const k = pathKey(r, i, j); let p = PATHS.get(k);
  if (p === undefined) { if (pathMs >= PATH_MAX) { pathWait.push([k, pathArgs(r, i, j)]); return false; } p = pathMake(k, pathArgs(r, i, j)); }
  r.pt0 = r.tm[i]; r.pt1 = r.tm[j]; r.path = p; return true;
}
function interp(r, now) {
  if (!r.ns) return;
  if (pathAt !== now) { pathAt = now; pathMs = 0; const q = pathWait; pathWait = []; for (const [k, a] of q) { if (PATHS.has(k)) continue; if (pathMs < PATH_MAX) pathMake(k, a); else pathWait.push([k, a]); } }   /* 上一格沒輪到的先算 */
  /* 還沒播到的那一對先算好，一格最多花 0.5 毫秒：很多人同時繞同一個角時分散到幾格做 */
  if (r.ns > 1 && pathMs < .5 && r.vis !== false && H?.remotePath) { const a = (r.hd - 2 + NS) % NS, b = (r.hd - 1 + NS) % NS; if (r.tm[a] > now - INTERP_MS && r.nt0 !== r.tm[a]) { r.nt0 = r.tm[a]; const k = pathKey(r, a, b); if (!PATHS.has(k)) pathMake(k, pathArgs(r, a, b)); } }
  /* 沒輪到的人停在原地（播放時間不動），輪到以後沿查過的路線追上：不走沒查過的直線，每格位移不超過正常衝刺的 1.5 倍 */
  const goal = now - INTERP_MS, step = r.seen === undefined ? 0 : Math.max(0, now - r.seen), from = r.at, X = r.x, Y = r.y, h = r.h, f = r.f; r.seen = now;
  let rt = Math.max(goal - 600, goal - Math.max(0, (r.late || 0) - step * .5)), ok = place(r, rt);
  if (ok && from !== undefined && rt <= r.tm[(r.hd + NS - 1) % NS]) for (let n = 0; n < 5; n++) {
    const d = Math.hypot(r.x - X, r.y - Y), cap = 1.49 * Math.max(9.94, r.mps || 0) * step / 1000; if (d <= cap + 1e-6 || rt <= from) break;
    rt = from + (rt - from) * Math.min(.97, cap / d * .99); if (!(ok = place(r, rt))) break;
  }
  if (ok) { if (r.got !== undefined) r.at = rt; else r.at = undefined; }
  else if (from === undefined) r.at = r.got; else { r.x = X; r.y = Y; r.h = h; r.f = f; }
  r.late = r.at === undefined ? 0 : Math.max(0, goal - r.at);
}
/* 把人放到播放時間 rt 的位置；那一段還沒查過就回 false。r.got＝實際放到的時間，r.mps＝那一段的速度 */
function place(r, rt) {
  let newer = -1;
  for (let k = 1; k <= r.ns; k++) {
    const i = (r.hd - k + NS) % NS;
    if (r.tm[i] <= rt) {
      if (newer < 0) { r.got = r.tm[i]; r.x = r.tx[i]; r.y = r.ty[i]; r.h = r.th[i]; r.f = r.tf[i]; return true; }   /* 最新一筆也比畫面時間舊：停在最新位置 */
      const T = Math.max(1, r.tm[newer] - r.tm[i]), u = (rt - r.tm[i]) / T;
      /* 直線會切過牆角、柱子時，沿讓開的折線走。每一對封包只算一次，頭尾仍是封包位置 */
      if (!pathFor(r, i, newer)) { r.got = r.tm[i]; r.x = r.tx[i]; r.y = r.ty[i]; r.h = r.th[i]; r.f = r.tf[i]; return false; }
      r.got = rt; r.mps = Math.hypot(r.tx[newer] - r.tx[i], r.ty[newer] - r.ty[i]) / T * 1000; r.f = angLerp(r.tf[i], r.tf[newer], u);
      if (r.path) { const p = r.path, at = u * p[p.length - 1]; let k = 4; while (k < p.length - 4 && p[k + 3] < at) k += 4; const v = (at - p[k - 1]) / Math.max(1e-6, p[k + 3] - p[k - 1]); r.x = p[k - 4] + (p[k] - p[k - 4]) * v; r.y = p[k - 3] + (p[k + 1] - p[k - 3]) * v; r.h = p[k - 2] + (p[k + 2] - p[k - 2]) * v; return true; }
      r.x = r.tx[i] + (r.tx[newer] - r.tx[i]) * u; r.y = r.ty[i] + (r.ty[newer] - r.ty[i]) * u; r.h = r.th[i] + (r.th[newer] - r.th[i]) * u; return true;
    }
    newer = i;
  }
  const o = (r.hd - r.ns + NS) % NS; r.got = undefined; r.x = r.tx[o]; r.y = r.ty[o]; r.h = r.th[o]; r.f = r.tf[o]; return true;   /* 全部都比畫面時間新（剛加入）：用最舊那筆 */
}
/* 12-22 別人邊格擋、邊蓄力邊走時，封包只有上半身的片段，畫面上整個人站著滑。
   不改封包：由對方位置的移動速度和面向，在這裡補下半身的走路片段（方向門檻和播放倍率同本機 splitPose、splitSpeed）。 */
const LEG_CLIPS = ['MH_WALK', 'Walking_Backwards', 'Running_Strafe_Left', 'Running_Strafe_Right'];
function legName(rel) { const a = Math.abs(rel); return a < .8 ? LEG_CLIPS[0] : a > 2.35 ? LEG_CLIPS[1] : rel < 0 ? LEG_CLIPS[2] : LEG_CLIPS[3]; }
function halfAction(r, n, low) {
  const key = n + (low ? '#L' : '#U');
  if (!r.acts[key]) {
    const c = r.clips[n]; if (!c || !H.LOWER) return null;
    const half = r.clips[key] ||= new H.THREE.AnimationClip(key, c.duration, c.tracks.filter(t => H.LOWER.test(t.name) === low));
    r.acts[key] = r.mix.clipAction(half);
  }
  return r.acts[key];
}
function remoteLegs(r, now) {
  if (!r.acts || !r.mix) return;
  const m = r.legs ||= { x: r.x, y: r.y, at: now, vx: 0, vy: 0, act: null };
  const dt = (now - m.at) / 1000;
  if (dt > 0) {
    const k = Math.min(1, dt * 12), dx = r.x - m.x, dy = r.y - m.y, far = Math.hypot(dx, dy) > 3;
    m.vx += ((far ? 0 : dx / dt) - m.vx) * k; m.vy += ((far ? 0 : dy / dt) - m.vy) * k;
    m.x = r.x; m.y = r.y; m.at = now;
  }
  const v = Math.hypot(m.vx, m.vy), A = r.anim;
  const upper = !A.once && (A.n === 'Sword_Block' || A.n === H.heavyClip) && !!r.clips.MH_WALK;
  const on = upper && v > (r.legsOn ? .2 : .4) && !!halfAction(r, A.n, false);
  if (on !== !!r.legsOn) { r.legsOn = on; playAnim(r, false); }
  if (!on) { if (m.act) { m.act.fadeOut(.15); m.act = null; } return; }
  let rel = (Math.atan2(m.vx, m.vy) - (Math.PI - r.f)) % (2 * Math.PI);
  if (rel > Math.PI) rel -= 2 * Math.PI; else if (rel < -Math.PI) rel += 2 * Math.PI;
  const n = legName(rel), act = halfAction(r, n, true); if (!act) return;
  if (m.act !== act) { m.act?.fadeOut(.15); act.reset().setLoop(H.THREE.LoopRepeat).fadeIn(.15).play(); m.act = act; }
  const baked = r.clips[n].stepRate;
  act.timeScale = v / (baked ? baked * r.root.scale.y : H.travelRate(n) || H.WALK_RATE);
}
function playAnim(r, restart) {
  if (!r.acts || r.show20?.posing) return;
  const THREE = H.THREE, A = r.anim;
  const act = r.legsOn && r.acts[A.n + '#U'] || r.acts[A.n] || (A.ts === 0 && r.skillPool?.sampledAction?.(A.n)) || r.acts.Idle; if (!act) return;
  const dur = act.getClip().duration;
  if (r.cur !== act || restart || !!A.once !== (act.loop === THREE.LoopOnce)) {
    const fade = A.n === 'TW_WHIRL' ? .035 : .15;
    if (r.cur && r.cur !== act) r.cur.fadeOut(fade);
    act.reset(); act.setLoop(A.once ? THREE.LoopOnce : THREE.LoopRepeat); act.clampWhenFinished = !!A.once;
    act.fadeIn(r.cur && r.cur !== act ? fade : 0).play(); r.cur = act;
    act.time = A.once ? Math.max(0, Math.min(A.t, dur - 1e-3)) : (dur > 0 ? A.t % dur : 0);   /* 已經延後到跟位置同一個畫面時間，直接用對方的片段時間 */
  }
  act.timeScale = A.ts;
  if (A.ts === 0) act.time = Math.max(0, Math.min(A.t, dur - 1e-3));
}

/* ---------- 遠端外觀：單一烘焙工作區，逐人排程，切換時保留舊外觀 ---------- */
const queue = [];
let building = false, runtime = null;
function queueBuild(r) {
  if (r.building) return;
  r.building = true;
  queue.push(r);
  if (!building) { building = true; setTimeout(pump, 0); }
}
async function pump() {
  if (!queue.length) { building = false; return; }
  const r = queue.shift(), gen = r.gen, code = r.look;
  try {
    if (remotes.get(r.peer) !== r) return;
    if (!r.vis) {
      if (r.cc && performance.now() - r.hiddenAt > 10000) disposeCC(r);
      return;
    }
    if (!runtime) {
      const { createAvatarRuntime } = await withTimeout(import('./avatar_runtime.mjs'), 30000, '外觀模組');
      runtime = await createAvatarRuntime(H, withTimeout);
    }
    if (gen !== r.gen) return;
    if (r.cc && r.ccLook === code) {
      if (r.cc.size !== r.size) runtime.resize(r.cc, r.size);
      if (needsSword(r)) attachSword(r);
    } else {
      const cc = await runtime.build(code, r.size);
      if (gen !== r.gen || !r.vis) { runtime.dispose(cc); return; }
      disposeCC(r);
      r.cc = cc; r.root = cc.root; r.sex = cc.look.sex; r.ccLook = code;
      syncCloak(r);
      r.g.add(r.root);
      r.ambientActor = H.actorLife?.(r.root);
      r.ambientPoint = { X: 0, Y: 0, head: 0 };
      buildActs(r); setupGrip(r); attachSword(r);
      playAnim(r, true);
      r.mix.update(0); remoteBlade(r, performance.now()); syncHair(r, 0);
    }
    if (r.sword) for (const o of r.sword.children) o.castShadow = r.cc.size === 512;
    r.err = '';
  } catch (e) {
    if (gen === r.gen) { r.err = e.message || 'error'; r.retry = performance.now() + 10000; LOG('其他玩家外觀重試', e.stack); }
  } finally {
    r.building = false;
    setTimeout(pump, 0);
  }
}
/* 取遠端腳下的地面，不跟著跳躍中的角色高度抬升。跨區或重現時清除慣性。 */
function syncHair(r, dt) {
  const c = r.cc, h = c.hairObj;
  if (!h?.userData.f1) return;
  if (!dt || Math.abs(c.lastX - r.x) + Math.abs(c.lastY - r.y) > 3) window.F1.resetSim(h);
  c.lastX = r.x; c.lastY = r.y;
  c.groundY = H.walkTop(r.x, r.y, r.h + .3);
  r.g.updateWorldMatrix(true, false);
  window.F1.update(c, h, dt || 1 / 60);
}

// 別人正在攻擊、蓄力或放技能：攻擊片段是逐格對時的（ts 0、只播一次）
const remoteActing = root => { const r = RL.find(o => o.root === root), a = r?.anim; return !!r && !!(r.show20?.posing || a?.n === H.heavyClip || (a?.once && a.ts === 0)); };
let cosmeticsWear;
function syncCloak(r) {
  if (cosmeticsWear === undefined) cosmeticsWear = createWear(H.THREE, location.search, { ...window.__wearModels, changed: () => { for (const o of RL) if (o.root && o.sex && o.cosmetics) syncCloak(o); }, acting: remoteActing });
  cosmeticsWear?.apply(r.root, r.sex, r.cosmetics, r.cc.hairObj, r.cloak === 'cloak_wolf', r.cc.look.hair);
  const hair = r.sex === 'f' && r.cc.look.hair === 8 ? r.cc.hairObj : null;
  window.__cloak?.apply(r.root, r.sex, r.cloak === 'cloak_wolf', hair);
}

function disposeCC(r) {
  r.show20?.dispose(); r.show20 = null; r.skillPool?.dispose();
  H?.weaponTrial?.drop(r);
  r.ambientActor?.restore(); r.ambientActor = null;
  cosmeticsWear?.clear(r.root);
  // 先取消尚在載入的披肩並釋放角色專屬幾何，材質與貼圖留給其他玩家共用。
  if (r.root) window.__cloak?.apply(r.root, r.sex, false);
  if (r.sword && r.sword.parent) r.sword.parent.remove(r.sword);
  if (r.mix) r.mix.stopAllAction();
  if (r.cc) { r.g.remove(r.root); runtime.dispose(r.cc); }
  r.bladeRig = r.bladeTurn = null; r.root = r.cc = r.sword = r.hand = r.mix = r.clips = r.acts = r.cur = r.grip = r.legs = null; r.legsOn = false;
}

/* 動作：跟主角 heroSet 同一套片段與轉接（舊測試身體片段＋骨頭方向修正、Meshy 片段、女性轉接、髖高換算）。
   解析好的片段依「性別＋髖高（0.01 為單位）」快取，同樣身形的人共用（AnimationClip 可以給多個 mixer 共用） */
const CLIPC = {};
function clipSet(sex, k, NN, root) {
  const key = sex + Math.round(k * 100); if (CLIPC[key]) return CLIPC[key];
  const ready = !!(H.HCJ && H.heroActs && H.heroActs.Idle);   /* 主角動作還沒載完：這次照建，但不快取 */
  const THREE = H.THREE, out = {}, RT = H.RTC[sex];
  const keep = c => { c.tracks = c.tracks.filter(t => NN.has(THREE.PropertyBinding.parseTrackName(t.name).nodeName)); return c; };
  const HCJ = H.HCJ || {};
  for (const n in HCJ) { try { const c = THREE.AnimationClip.parse(HCJ[n]); if (RT) H.rtClip(c, RT); keep(c); if (Math.abs(k - 1) > .005) for (const t of c.tracks) if (/Hips\.position$/.test(t.name)) for (let i = 0; i < t.values.length; i++) t.values[i] *= k; if ((n === 'Walking_Backwards' || n === 'Running_Strafe_Left' || n === 'Running_Strafe_Right') && RT && H.MHJ && H.localStride && !/oldmh/.test(location.search)) H.localStride(root, c); else if (H.travelRate(n)) H.prepareWalk(c); out[n] = c; } catch (e) {} }
  const MHJ = H.MHJ, MHF = H.MHF;
  if (MHJ && (sex === 'm' || (sex === 'f' && MHF)) && !/oldmh/.test(location.search)) {
    const f = k * .71327 / .4316;
    for (const n in MHJ) { try { const c = sex === 'f' ? MHF(MHJ[n]) : THREE.AnimationClip.parse(MHJ[n]); keep(c); if (sex === 'm') for (const t of c.tracks) if (/Hips\.position$/.test(t.name)) for (let i = 0; i < t.values.length; i++) t.values[i] *= f; out[n] = c; } catch (e) {} }
    if (out.MH_WALK) (H.localStride ? H.localStride(root, out.MH_WALK, sex) : H.prepareWalk(out.MH_WALK, sex));   /* 12-22 跟本機同一套落腳計算，原本只用備援版，別人看到的走路會滑 */
    if (out.MH_RUN) H.prepareRun?.(out.MH_RUN);   /* 12-22 跟本機主角同一套步幅，別人看到的衝刺才不會滑步 */
    for (const name of ['MH_IDLE0','MH_WALK','MH_RUN']) if (out[name]) H.balanceArms?.(THREE, root, out[name], sex);
    if (out.MH_ROLL) H.alignRoll(out.MH_ROLL);
    for (const kk in H.MHMAP) if (out[H.MHMAP[kk]]) out[kk] = out[H.MHMAP[kk]];
  }
  if (ready) CLIPC[key] = out;
  return out;
}
function buildActs(r) {
  const THREE = H.THREE, root = r.root;
  if (root.userData.hipK == null) { let hb = null; root.traverse(o => { if (o.isBone && /Hips$/.test(o.name) && !hb) hb = o; }); root.userData.hipK = hb ? hb.position.y / .71327 : 1; }
  const NN = new Set(); root.traverse(o => NN.add(o.name));
  r.clips = clipSet(r.sex, Math.round(root.userData.hipK * 100) / 100, NN, root);
  r.mix = new THREE.AnimationMixer(root); r.acts = Object.create(null);
  prepareAction(r, 'Idle'); prepareAction(r, r.anim.n);
  const q = r.aq;
  for (let i = 0; i < q.cnt; i++) prepareAction(r, q.n[(q.h + i) % AQ]);
}
/* 只為播過的片段建綁定，在收訊或外觀完成時處理，避開每格更新。 */
function prepareAction(r, n) {
  if (!r.acts[n] && Object.hasOwn(r.clips, n)) r.acts[n] = r.mix.clipAction(r.clips[n]);
}
/* 右手握劍（同主角 gripSetup：四指繞劍柄方向彎、拇指扣過來） */
const GRIPA = [1.25, 1.45, .95], GRIPT = [.35, .45, .35];
function setupGrip(r) {
  const THREE = H.THREE, root = r.root; r.grip = null;
  const RT = H.RTC[r.sex]; r.handc = RT && RT.mixamorigRightHand ? new THREE.Quaternion().fromArray(RT.mixamorigRightHand) : new THREE.Quaternion();
  let h = null; const by = {}; root.traverse(o => { if (o.isBone) { by[o.name] = o; if (/RightHand$/.test(o.name) && !h) h = o; } }); if (!h) return; r.hand = h;
  root.updateMatrixWorld(true);
  const hq = h.getWorldQuaternion(new THREE.Quaternion()).invert(), bq = new THREE.Quaternion(), L = [];
  const add = (b, axH, ang) => { bq.copy(hq).multiply(b.getWorldQuaternion(new THREE.Quaternion())); const ax = axH.clone().applyQuaternion(bq.clone().invert()).normalize(); L.push({ b, rest: b.quaternion.clone(), ax, ang, left: by[b.name.replace('Right', 'Left')] }); };
  const AX = new THREE.Vector3(0, 0, 1).applyQuaternion(r.handc.clone().invert());
  for (const F of ['Index', 'Middle', 'Ring', 'Pinky']) for (let j = 1; j <= 3; j++) { const b = by['mixamorigRightHand' + F + j]; if (b) add(b, AX, GRIPA[j - 1]); }
  for (let j = 1; j <= 3; j++) { const b = by['mixamorigRightHandThumb' + j]; if (b) add(b, new THREE.Vector3(0, 1, 0), GRIPT[j - 1]); }
  r.grip = L.length ? L : null;
}

/* 劍：複製主角手上那把（同模型、共用材質），照 cbHeroReady 的方法掛到右手 */
/* 本機蓄力會改寫劍的自發光。遠端共用另一份材質，幾何和貼圖仍沿用 SW1。 */
const swordMaterials = new WeakMap();
function swordMaterial(o, style, first) {
  let variants = swordMaterials.get(o.geometry);
  if (!variants) swordMaterials.set(o.geometry, variants = new Map());
  const variant = o.name === 'SW1' ? style : null;   // 只有 SW1 依款式染色；有自己模型的款式用原本貼圖
  let m = variants.get(variant);
  if (!m) {
    m = o.material.clone();
    if (first && H.CB.bem0) m.emissive.copy(H.CB.bem0);
    if (variant) m.color.setHex(variant.tint);
    variants.set(variant, m);
  }
  return m;
}
// 12-17 各款式可能是不同模型（SW1 染色、青鋼 SW2、赤銅 SW3）。只在還沒有劍、或手上還是示意劍而本機模型已載好時重掛。
const realSword = (o) => o && /^SW\d$/.test(o.name);
function needsSword(r) {
  const src = H.CB && H.CB.sword;
  return r.hand && src && src.children[0] && (!r.sword || (!realSword(r.sword.children[0]) && realSword(src.children[0])));
}
// 載入期間可能又換劍、重建外觀或離線。只替換原先的模型，不碰新角色。
async function styleSword(r) {
  const sw = r.sword, cur = sw?.children[0], style = r.style;
  if (!realSword(cur) || !H.swordMeshFor) return;
  if (cur.name === (style?.model || 'SW1')) {
    if (cur.name === 'SW1') cur.material = swordMaterial(cur, style, true);
    return;
  }
  const mesh = await H.swordMeshFor(style);
  if (!mesh || r.sword !== sw || r.style !== style || sw.children[0] !== cur) return;
  mesh.material = swordMaterial(mesh, r.style, true); mesh.castShadow = cur.castShadow;
  sw.remove(cur); sw.add(mesh);
  sw.userData.tipY = mesh.userData.tipY; sw.userData.baseY = mesh.userData.baseY;
}
function attachSword(r) {
  const THREE = H.THREE, src = H.CB && H.CB.sword, h = r.hand; if (!src || !h) return;
  r.bladeRig?.restore(); if (r.sword?.parent) r.sword.parent.remove(r.sword);
  const sw = src.clone(true);
  for (const o of sw.children) {
    o.material = swordMaterial(o, r.style, o === sw.children[0]);
  }
  sw.position.set(0, 0, 0); sw.quaternion.identity(); sw.rotation.set(Math.PI / 2, 0, 0);
  r.g.updateMatrixWorld(true); const ws = h.getWorldScale(new THREE.Vector3()), hs = r.g.getWorldScale(new THREE.Vector3());
  sw.scale.set(hs.x / ws.x, hs.y / ws.y, hs.z / ws.z); sw.position.set(0, .08 * hs.y / ws.y, .02 * hs.z / ws.z);
  const qi = r.handc.clone().invert(); sw.quaternion.premultiply(qi); sw.position.applyQuaternion(qi);
  h.add(sw); r.sword = sw;
  styleSword(r);
  r.bladeRig = H.swordRig(r.root, sw, r.clips.MH_DRAW, r.clips.MH_SHEATHE, r.cc.look);
  r.bladeTurn = r.sex === 'm' ? H.swordEdge?.(r.root) : null;
}
// 和位置共用 150 ms 緩衝。只在相鄰的連續取樣間內插，避免長時間站立後提早拔劍。
function remoteBlade(r, now) {
  const a = r.anim, q = r.aq;
  let p = Math.abs(a.blade), reverse = a.blade < 0, arm = a.arm || '', show = null;
  if (q.cnt && a.at) {
    const i = q.h, dt = q.at[i] - a.at, to = Math.abs(q.blade[i]);
    // 兩筆之間換了武器：中間一定收到底過。前半把舊的收下去，後半把新的拿出來，在最低點換模型。
    if (dt > 0 && dt <= 300 && q.arm && q.arm[i] !== arm) {
      const f = Math.max(0, Math.min(1, (now - INTERP_MS - a.at) / dt));
      // 畫面上只收到剛好離手（武器已在背上）就接下一把，手不必放回身側再伸一次（和自己換手的 look() 同一個道理）
      const low = (k) => 1000 * Math.max(0, (H.weaponTrial?.grab?.(k, r.sex) ?? .444) - .05);
      if (f < .5) { const e = Math.min(p, low(arm)); show = p + (e - p) * 2 * f; p *= 1 - 2 * f; reverse = true; }
      else { arm = q.arm[i]; const e = Math.min(to, low(arm)); show = e + (to - e) * (2 * f - 1); p = to * (2 * f - 1); reverse = false; }
    } else if (dt > 0 && dt <= 300 && Math.abs(to - p) < 600) {
      reverse = to < p;
      p += (to - p) * Math.max(0, Math.min(1, (now - INTERP_MS - a.at) / dt));
    }
  }
  r.trialWeapon = arm;
  r.showBlade = show === null ? null : show / 1000;
  const pose = r.showBlade ?? p / 1000;
  H.gripTick(r.grip, r.bladeRig ? pose : 1, 1);
  r.bladeRig?.pose(pose, reverse);
  H.weaponTrial?.remote(r, p / 1000, r.acc || 0);
  // 單手劍的刃口方向，和自己畫面上看到的同一份曲線
  r.bladeTurn?.(r.acc || 0, { sword: r.trialWeapon || r.mining ? null : r.sword, atk: r.anim.once }, r.anim.n, r.cur?.time || 0);
}

// 與畫面相同的插值位置。走路、翻滾共用 tryMove，只擋會加深重疊的小步。
// 斷線、創角、尚無模型、倒地與不同樓層不擋。整段只透過地圖的安全小步移動本機。
function solidPeer(r, h, height) {
  return r.vis && r.ns && r.cc && r.anim.n !== 'Death_A' && Math.abs(h - r.h) < height;
}
function blocks(x, y, h, width, height) {
  if (!connected || !H || H.ccMode || H.CB.dead) return false;
  const P = H.P;
  for (let i = 0; i < RL.length; i++) {
    const r = RL[i], dx = x - r.x, dy = y - r.y;
    if (Math.abs(dx) >= width || Math.abs(dy) >= width || !solidPeer(r, h, height)) continue;
    const d2 = dx * dx + dy * dy;
    if (d2 < width * width && d2 < (P.X - r.x) ** 2 + (P.Y - r.y) ** 2 - 1e-9) return true;
  }
  return false;
}
function separate(dt, step, width, height) {
  if (!connected || !H || dt <= 0) return;
  const P = H.P;
  for (let i = 0; i < RL.length; i++) {
    const r = RL[i], dx = P.X - r.x, dy = P.Y - r.y;
    if (Math.abs(dx) >= width || Math.abs(dy) >= width || !solidPeer(r, P.y, height)) continue;
    const d = Math.hypot(dx, dy);
    if (d >= width - 1e-5) continue;
    // 同一出生點重合，兩端依 peer 順序往反方向退。限制全幀總推量，避免人群連推。
    const u = d > 1e-6 ? dx / d : room.peerId < r.peer ? -1 : 1, v = d > 1e-6 ? dy / d : 0;
    const a = Math.min(width - d, dt * 3, .1);
    if (step(P.X + u * a, P.Y + v * a)) return;
  }
}
if (!OFF) window.__mpBodies = { blocks, separate };

/* ============================== 每格 ============================== */
const titleFlow = createTitleFlow();
let tAcc = 0;
function tick(dt) {
  if (!H) return;
  if(room&&connected)publishVitals(H,room,performance.now())
  sendTick(dt);
  window.__mobSync?.tick(dt);
  if (!RL.length) return;
  // 同一心跳抵達或同時躲雨時，後到的相同姿勢留在自然站姿，避免同屏齊動。
  let showing = 1 << H.ambientId, primed20=false;
  const now = performance.now(), P = H.P;
  for (let ri = 0; ri < RL.length; ri++) {
    const r = RL[ri];
    followMotion(r, now, INTERP_MS, interp); animTick(r, now); remoteLegs(r, now);
    const d = Math.hypot(r.x - P.X, r.y - P.Y), vis = d < FAR;
    const use20=connected && window.RC_SK020 && d<MID && r.mix
    if(!use20 && !r.show20)r.skillPool?.dispose()
    if(use20&&!primed20&&!r.show20)primed20=window.__cast20?.receive?.prepare?.(r)
    if (r.show20) {
      const s = r.show20;
      if (!connected || !window.RC_SK020 || d >= MID || !r.mix || !s.pose(now - INTERP_MS)) {
        if(use20&&s.retire)s.retire();else s.dispose()
        r.show20 = null; playAnim(r, false);
      } else if (s.released) playAnim(r, false);
    }
    if (vis !== r.vis) {
      if (vis && r.cc?.hairObj?.userData.f1) { window.F1.resetSim(r.cc.hairObj); r.skip = 6; }
      r.vis = vis; r.g.visible = vis; r.hiddenAt = now;
    }
    // 沿用角色近景距離，遠處保留稱號文字與顏色。邊界保留 3 m 避免反覆啟停。
    if (r.title) {
      const far = d >= (r.titleFar ? NEAR - 3 : NEAR);
      if (r.titleFar !== far) { r.titleFar = far; r.lab.d.classList.toggle('stillTitle', far); }
      titleFlow.consider(r, d);
    }
    if (r.lab) { r.lab.X = r.x; r.lab.Y = r.y; r.lab.y = r.h + (r.root ? 1.88 : 2.0); } // 12-17 製作人：名字離頭太遠，跟本機主角一樣貼近頭頂
    if (!vis) {
      /* 保留短暫跨界的角色。離開視野十秒才釋放個人資源，原型仍可再次使用。 */
      if (r.cc && now - r.hiddenAt > 10000) queueBuild(r);
      continue;
    }
    r.size = d < NEAR ? 512 : d < MID ? 256 : 64;
    if ((!r.cc || r.ccLook !== r.look || r.cc.size !== r.size || needsSword(r)) && now >= r.retry && H.heroActs && H.heroActs.Idle) queueBuild(r);
    r.g.position.set(r.x - 600, r.h, 550 - r.y); r.g.rotation.y = r.f;
    if (r.mix) {
      const bit = 1 << r.ambientId;
      const ambient = showing & bit ? 0 : r.ambientId;
      if (d < MID && !r.anim.blade && (r.anim.n === 'Idle' || r.anim.n === 'MH_IDLE0')) showing |= bit;
      r.acc += dt;
      // 中距離的混合器會跳格，進入受擊等片段時必須當格交回骨架。
      const stop = r.ambientActive && (r.ambientBlocked || !r.ambientActor?.allows(r.anim.n, r.anim.blade) || d >= MID);
      // 拔收武器、出招交接的那一小段更新得密一點，不然遠處看起來手會一格轉四、五十度
      const every = H.weaponTrial?.hot?.(r) ? (d < MID ? 1 : 2) : d < MID ? 3 : 6;
      if (stop || r.show20 || d < NEAR || ++r.skip >= every) {
        r.skip = 0; r.ambientActor?.restore(); H.weaponTrial?.restore(r); r.bladeRig?.restore(); r.mix.update(r.acc);
        remoteBlade(r, now);
        r.show20?.draw(r.acc);
        r.ambientActive = d < MID && !r.ambientBlocked && r.ambientActor?.allows(r.anim.n, r.anim.blade);
        r.ambientAge = Math.max(0, (now - r.ambientAt) / 1000);
        if (d < MID || stop) H.remoteLife?.(r, ambient, d < MID);
        syncHair(r, r.acc); r.acc = 0;
      }
    }
  }
  titleFlow.apply(RL);
}
window.__mpTick = tick;

/* ============================== 啟動 ============================== */
/* 測試／除錯用：等到雲端已同步（或失敗）才回傳 */
/* 角色名字：創角時檢查與登記；每次開頁接上雲端後再登記一次（先玩再連上的人補登記，也讓伺服器知道訪客還在玩） */
const NAMES = nameService({ client: () => (OFF || away === 'gone' ? null : SV.client), log: LOG });
window.RCMP = { nameCheck: NAMES.check, nameClaim: NAMES.claim, get cloudNote() { return awayNote(); }, baseline: () => baseline(), confirmNew: name => confirmNew(name), get writable() { return !SV.reconciling && !saver.S.conflict && activeOwner(true); }, dbg: () => ({ connected, building, queue: queue.length, cloud: SV.err, sv: { ready: saver.S.ready, state: saver.state, err: saver.S.err, ver: saver.ver(), base: saver.base(), sent: saver.S.sent, fail: saver.S.fail, vrpc: saver.S.vrpc, passive: SV.passive }, stats: window.__sbStats && { sent: window.__sbStats.sent, recv: window.__sbStats.recv }, remotes: [...remotes.values()].map(r => ({ name: r.name, cc: !!r.cc, mix: !!r.mix, err: r.err || '', n: r.anim.n, x: r.x, y: r.y })) }), get connected() { return connected; }, get online() { return nOnline + (connected ? 1 : 0); }, remotes, save: saver.flush, saver, off: OFF };
if (!OFF) {
  /* 雲端存檔與連線同時開始（不擋遊戲；失敗＝單機，進度照樣存在本機） */
  /* 第一次連不上雲端（離線開頁、伺服器暫時掛掉）：依錯誤性質排重試（cloud_retry.mjs）；回到前景、網路恢復、玩家按重試就馬上檢查一次。
     期間進度照樣存在本機，連上後補送 */
  let initing = false, tries = 0;
  const initCloud = () => { if (initing || saver.S.ready || saver.S.paused || SV.passive || SV.err === 'not_configured') return; initing = true; const t0 = Date.now(); window.RC_ACCOUNT?.cool?.();
    (window.RC_ENTRY ? entryReady().then(cloudInit) : cloudInit()).then(() => { initing = false; tries++; retry.ok(); entrySaid(); }, e => { initing = false; tries++; SV.err = (e && (e.code || e.message)) || 'error'; saver.baseline(); if (!SV.passive) svHud('offline');
      if (SV.err !== 'not_configured' && !saver.S.ready && !saver.S.paused) LOG('雲端存檔暫時無法使用（照常存在本機）', SV.err, Math.round(retry.fail(why(e, t0)) / 1000), '秒後重試'); }); };
  const held = () => HEARD.until;
  const retry = createRetry({ run: initCloud, held });
  cloudKick = () => { if (saver.S.ready) { window.RC_ACCOUNT?.cool?.(); saver.online(); } else retry.kick(); };
  /* 重新創角前要先看過雲端（true＝已對齊雲端，之後的寫入由伺服器比對版本；false＝現在看不到，不能重創） */
  baseline = async () => {
    if (saver.S.ready) return true;
    const n = tries, end = Date.now() + 25000;
    if (Date.now() < held()) return false;
    if (!retry.kick()) initCloud();
    while (Date.now() < end) { await new Promise(r => setTimeout(r, 100)); if (saver.S.ready) return true; if (tries > n) return false; }
    return false;
  };
  /* 按下「進入遊戲」、寫入新角色之前再看一次雲端。ok＝可以建立；offline＝看不到雲端；cloud＝玩家要留雲端那份（重新載入中） */
  confirmNew = async name => {
    if (!saver.S.ready || Date.now() < held()) return 'offline';
    let m;
    try { m = (await withTimeout(remote.get(), 9000, 'player_get'))?.[SAVE_KEY]; } catch (e) { LOG('建立角色前讀不到雲端', e.message); return 'offline'; }
    if (!m?.ls || !(+m.sv > saver.base()) || m.dev === DEV) return 'ok';
    if (await askReplace(m, name, 1) === 2) { SV.agreed = +m.sv; return 'ok'; }
    setAside(); ls.set('mp_yield', String(+m.sv)); saver.pause('restore'); location.reload(); return 'cloud';
  };
  initCloud();
  hostP.then(() => {
    H.catOn.pl = true;
    applyPos();
    (netReady ? netReady.then(netInit) : netInit()).catch(e => { room = null; NET.started = true; LOG('多人連線停用', e && e.message); hudUpd(); });
    setInterval(keepPosLocal, 5000);                        /* 位置：本機每 5 秒 */
    setInterval(() => saver.posTick(), 1000);               /* 位置：雲端移動中每 10 秒或位移超過 50 m（save.js） */
    setInterval(() => saver.request('poll'), 3000);         /* 保險：沒有發事件的變更（例如其他模組直接寫 rc_ 鍵）3 秒內也會記版本、2～3 秒合併上傳 */
  });
} else {
  /* 關閉多人時仍保留「重整接續位置」（只用本機） */
  hostP.then(() => { applyPos(); setInterval(keepPosLocal, 5000); addEventListener('pagehide', keepPosLocal); });
}

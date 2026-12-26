// Astra #110 二審 P1 模擬：抽出 mp.js 的 cloudInit（原文），換掉外部依賴，重現「舊角色雲端存檔在創角途中才回來」與「換帳號＋新角色」
import fs from 'fs'
const ROOT = process.argv[2] || new URL('../../../..', import.meta.url).pathname.replace(/\/$/, '')   /* 預設：儲存庫根目錄；node map/dev/test/mp/cc_save_sim.mjs */
const src = fs.readFileSync(ROOT + '/map/mp/mp.js', 'utf8')
const grab = (head) => { const i = src.indexOf(head); let d = 0, j = src.indexOf('{', i); for (let k = j; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) return src.slice(i, k + 1) } }
let ci = grab('async function cloudInit()'), po = grab('function posOk(')
const line = h => { const i = src.indexOf('\n' + h) + 1; if (!i) throw Error('找不到 ' + h); return src.slice(i, src.indexOf('\n', i)) }
const ask2 = ['const foreign = ', 'const askReplace = ', 'const setAside = ', 'const lvOf = '].map(line).join('\n')
ci = ci.replace("await withTimeout(import('../../js/sb/client.js'), 10000, 'load client')", 'ENV.C')
  .replace("await withTimeout(import('../../js/sb/db.js'), 10000, 'load db')", 'ENV.D')
  .replace("await import('../../js/sb/config.js')", '({SB:{url:""}})')
const { decide, K, KEY, PKEY } = await import(ROOT + '/map/mp/save.js')
async function run(name, opt) {
  const store = new Map(Object.entries(opt.ls)), out = { restore: 0, start: null, placed: null, prompts: [], texts: [] }
  const ENV = {
    C: { configured: () => true, ensureSession: async () => ({ id: opt.uid }), sbKey: () => '', getClient: async () => ({ auth: { onAuthStateChange() {}, getSession: async () => ({}) } }) },
    D: { createDb: () => ({ doc: () => ({}) }) },
  }
  const H = { ccMode: opt.ccStartMs === undefined, ccNew: false }
  if (opt.ccStartMs !== undefined) setTimeout(() => { H.ccMode = true }, opt.ccStartMs)
  const document = { body: { classList: { contains: c => c === 'ccm' && H.ccMode } } }
  const ls = { get: k => (store.has(k) ? store.get(k) : null), set: (k, v) => store.set(k, String(v)) }
  const SV = { passive: '' }, Q = new Set(), posDone = true, DEV = 'devA', CID0 = opt.ls.rc_cid || '', POS_KEY = 'mp_pos'
  const remote = { get: () => new Promise(r => setTimeout(() => r(opt.cloud), opt.getMs)) }
  const saver = { peek: () => ({ sv: opt.localSv, t: 1 }), probe: async () => {}, start: o => (out.start = o), notePos() {}, pause() {}, S: {} }
  const restore = () => { out.restore++; store.set('rc_cid', opt.cloud[KEY].cid); return false }
  const placeAt = p => (out.placed = [p.X, p.Y]), choose = async (t, x) => { out.prompts.push(t); out.texts.push(x); if (out.start) throw Error('還沒選就開始寫'); return opt.choose || 2 }
  const LOG = () => {}, collectLS = () => ({ rc_grow: '{"lv":1}' }), when = () => '', myName = () => '新', localStorage = { setItem: (k, v) => store.set(k, v) }, OWNER0 = '', refreshTok = async () => {}, svHud = () => {}, setAway = () => {}, ask = () => {}, withTimeout = p => p
  const f = new Function('ENV', 'H', 'document', 'ls', 'SV', 'Q', 'posDone', 'DEV', 'CID0', 'POS_KEY', 'remote', 'saver', 'restore', 'placeAt', 'choose', 'LOG', 'collectLS', 'when', 'myName', 'localStorage', 'OWNER0', 'refreshTok', 'svHud', 'setAway', 'ask', 'withTimeout', 'decide', 'K', 'SAVE_KEY', 'PKEY',
    'const remember=()=>{}, proven=()=>{}, sameProgress=()=>false, reconcile=async()=>false, NAMES={claim(){}};\n' + ask2 + '\n' + po + '\n' + ci + '\nreturn cloudInit()')
  // 創角：開頁就在創角，GET 等待中（opt.ccEndMs）玩家確認新角色
  setTimeout(() => { store.set('rc_cid', 'new1'); store.set('mp_pos', JSON.stringify({ X: 470, Y: 243, cid: 'new1' })); H.ccNew = true; H.ccMode = false }, opt.ccEndMs)
  await f(ENV, H, document, ls, SV, Q, posDone, DEV, CID0, POS_KEY, remote, saver, restore, placeAt, choose, LOG, collectLS, when, myName, localStorage, OWNER0, refreshTok, svHud, setAway, ask, withTimeout, decide, K, KEY, PKEY)
  const res = { rc_cid: store.get('rc_cid'), restore: out.restore, placed: out.placed, start: out.start, prompts: out.prompts, texts: out.texts }
  console.log(name, JSON.stringify(res))
  return res
}
const old = { [KEY]: { v: 1, sv: 5, t: 2, cid: 'old1', dev: 'devB', ls: { rc_cid: 'old1', rc_name: '舊' } }, [PKEY]: { X: 600, Y: 300, sv: 5, t: 9e12, cid: 'old1', dev: 'devB' } }
let ok = true
// 1. 本機舊角（old1，sv 3 已同步 base 3），GET 晚到（創角完成後才回）：雲端 sv5 較新
let r = await run('案例1 舊角色存檔晚到', { uid: 'u1', ls: { rc_cid: 'old1', mp_uid: 'u1', [K.base]: '3', mp_post: '1' }, localSv: 3, cloud: old, getMs: 300, ccEndMs: 100 })
ok &&= r.rc_cid === 'new1' && r.restore === 0 && r.placed === null
// 1b. 初始沒有 cid
r = await run('案例1b 初始無 cid', { uid: 'u1', ls: { mp_uid: 'u1', [K.base]: '0', mp_post: '1' }, localSv: 0, cloud: old, getMs: 300, ccEndMs: 100 })
ok &&= r.rc_cid === 'new1' && r.restore === 0 && r.placed === null
// 1c. GET 先回、創角後才確認（原本就會等）
r = await run('案例1c GET 先回', { uid: 'u1', ls: { rc_cid: 'old1', mp_uid: 'u1', [K.base]: '3', mp_post: '1' }, localSv: 3, cloud: old, getMs: 50, ccEndMs: 300 })
ok &&= r.rc_cid === 'new1' && r.restore === 0 && r.placed === null
// 1d. 開頁在標題（還沒進創角）就開始讀雲端，GET 等待中才進創角、確認新角色，之後 GET 才回（Astra 的案例）
r = await run('案例1d 標題時開始讀、創角後才回', { uid: 'u1', ls: { rc_cid: 'old1', mp_uid: 'u1', [K.base]: '3', mp_post: '1' }, localSv: 3, cloud: old, getMs: 400, ccStartMs: 50, ccEndMs: 200 })
ok &&= r.rc_cid === 'new1' && r.restore === 0 && r.placed === null
// 1e. 同版本（雲端 sv＝本機），只有遠端位置較新：不能把新角色移到舊位置
r = await run('案例1e 同版但遠端位置較新', { uid: 'u1', ls: { rc_cid: 'old1', mp_uid: 'u1', [K.base]: '5', mp_post: '1' }, localSv: 5, cloud: old, getMs: 400, ccStartMs: 50, ccEndMs: 200 })
ok &&= r.rc_cid === 'new1' && r.restore === 0 && r.placed === null
// 2. 換了帳號（mp_uid 是別的帳號）＋本頁創了新角色：不能自動 push 到目前帳號（換帳號保護優先，照 #109 讀回目前帳號的進度）
r = await run('案例2 換帳號＋新角色', { uid: 'u2', ls: { rc_cid: 'old1', mp_uid: 'u1', [K.base]: '3', mp_post: '1' }, localSv: 3, cloud: old, getMs: 300, ccEndMs: 100 })
ok &&= !(r.start && r.start.minVer > 0 && r.restore === 0)
// 2b. 換帳號、目前帳號雲端沒有存檔：要問玩家，不自動 push
r = await run('案例2b 換帳號＋雲端空', { uid: 'u2', ls: { rc_cid: 'old1', mp_uid: 'u1', [K.base]: '3', mp_post: '1' }, localSv: 3, cloud: null, getMs: 300, ccEndMs: 100, choose: 2 })
ok &&= r.prompts.length === 1 && r.start === null
// 3. 12-22 Astra：服務故障時重創，恢復後雲端 8 級不能一聲不響被 1 級蓋掉。雲端版本和本機最後看到的一樣（decide 會說直接上傳）也要問
const lv8 = { [KEY]: { v: 2, sv: 5, t: 2, cid: 'old1', dev: 'devB', ls: { rc_cid: 'old1', rc_name: '舊', rc_grow: '{"lv":8}' } } }
const outage = { uid: 'u1', ls: { rc_cid: 'old1', mp_uid: 'u1', [K.base]: '5', mp_post: '1' }, localSv: 6, cloud: lv8, getMs: 300, ccEndMs: 100 }
r = await run('案例3 恢復後先問，選剛建立的', { ...outage, choose: 2 })
ok &&= r.prompts.length === 1 && /Lv\.8/.test(r.texts[0]) && /Lv\.1/.test(r.texts[0]) && r.restore === 0 && r.start?.base === 5 && r.start.minVer === 6
r = await run('案例3b 恢復後先問，選雲端的', { ...outage, choose: 1 })
ok &&= r.prompts.length === 1 && r.restore === 1 && !(r.start?.minVer > 0)
r = await run('案例3c 雲端沒有角色就不用問', { ...outage, cloud: null })
ok &&= r.prompts.length === 0 && !!r.start
console.log(ok ? 'ALL PASS' : 'FAIL'); process.exitCode = ok ? 0 : 1

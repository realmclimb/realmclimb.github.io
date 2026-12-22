/* save.js 單元測試（node map/mp/save.test.mjs）：假時鐘、假雲端，驗證分級合併、單一佇列、退避重試、離線補送、防過期覆蓋、讀回決定 */
import { createSaver, decide, KEY, PKEY } from './save.js';
import assert from 'node:assert/strict';

let T = 0; const timers = [];
const sT = (f, ms) => { const o = { at: T + ms, f }; timers.push(o); return o; };
const cT = o => { const i = timers.indexOf(o); if (i >= 0) timers.splice(i, 1); };
const flush = () => new Promise(r => setImmediate(r));
async function adv(ms) { for (let i = 0; i < 5; i++) await flush(); const end = T + ms; for (;;) { timers.sort((a, b) => a.at - b.at); const o = timers[0]; if (!o || o.at > end) break; timers.shift(); T = o.at; o.f(); for (let i = 0; i < 5; i++) await flush(); } T = end; for (let i = 0; i < 5; i++) await flush(); }

function cloud() { return { data: null, writes: [], down: false, delay: 0 }; }
function mk(C, dev, store = new Map(), owned) {
  const ls = { get: k => (store.has(k) ? store.get(k) : null), set: (k, v) => store.set(k, String(v)) };
  const pos = { X: 0, Y: 0, y: 0, f: 0 };
  const states = []; const conflicts = [];
  const sv = createSaver({
    ls, now: () => T, dev, owned, setTimeout: sT, clearTimeout: cT,
    collect: () => { const o = {}; for (const [k, v] of store) if (k.startsWith('rc_')) o[k] = v; return o; },
    cid: () => ls.get('rc_cid') || '', pos: () => ({ ...pos }),
    remote: {
      async get() { if (C.down) throw Object.assign(new Error('x'), { code: 'unavailable' }); if (C.getDelay) await new Promise(r => sT(r, C.getDelay)); return C.data ? JSON.parse(JSON.stringify(C.data)) : null; },
      async update(p) { if (C.down) throw Object.assign(new Error('x'), { code: 'unavailable' }); if (C.delay) await new Promise(r => sT(r, C.delay)); C.data = { ...(C.data || {}), ...JSON.parse(JSON.stringify(p)) }; C.writes.push({ at: T, keys: Object.keys(p), sv: p[KEY] && p[KEY].sv }); },
      saveV: (...a) => C.saveV ? C.saveV(...a) : Promise.reject(Object.assign(new Error('x'), { code: 'schema_missing' })),
      keepalive(p) { if (C.down || C.kaDown) return Promise.resolve(false); C.data = { ...(C.data || {}), ...JSON.parse(JSON.stringify(p)) }; C.writes.push({ at: T, keys: Object.keys(p), ka: 1, sv: p[KEY] && p[KEY].sv }); return Promise.resolve(true); },
    },
    onState: s => states.push(s), onConflict: c => conflicts.push(c),
  });
  return { sv, ls, store, pos, states, conflicts };
}
let n = 0; const ok = (c, m) => { assert.ok(c, m); n++; console.log('通過', m); };

/* 1. 升級：立即送；擊殺：2 秒內合併；配點：0.6～1 秒合併 */
{
  T = 0; timers.length = 0; const C = cloud(); C.data = { other: 1 };
  const A = mk(C, 'dA'); A.sv.start({ base: 0 });
  await adv(10); const ws = C.writes.length;
  A.store.set('rc_grow', '{"lv":2}'); A.sv.request('level'); await adv(1);
  ok(C.writes.length === ws + 1 && C.writes[ws].sv === A.sv.ver(), '升級立即寫入雲端');
  ok(C.data.other === 1, '淺合併沒蓋掉其他欄位');
  for (let i = 0; i < 5; i++) { A.store.set('rc_grow', '{"lv":2,"exp":' + i + '}'); A.sv.request('kill'); await adv(300); }
  const w0 = C.writes.length; await adv(3000);
  ok(C.writes.length === w0 + 1, '連續擊殺合併成一次寫入（' + (C.writes.length - 1) + ' 次）');
  for (let i = 0; i < 4; i++) { A.store.set('rc_grow', '{"lv":2,"st":' + i + '}'); A.sv.request('alloc'); await adv(150); }
  const w1 = C.writes.length; await adv(1100);
  ok(C.writes.length === w1 + 1, '連續配點 1 秒內合併成一次');
  ok(A.sv.state === 'synced' && JSON.parse(JSON.stringify(C.data[KEY].ls)).rc_grow === '{"lv":2,"st":3}', '雲端是最新版、狀態已同步');
}
/* 1b. 12-23 換角保護：另一個分頁換了角色，舊頁排隊中的上傳、離頁補送都不送，也不編版本 */
{
  T = 0; timers.length = 0; const C = cloud(); C.data = {}; let mine = true;
  const A = mk(C, 'dA', new Map([['rc_cid', 'a'], ['rc_grow', '1']]), () => mine); A.sv.start({}); await adv(3000);
  A.store.set('rc_grow', '2'); A.sv.request('exp'); await adv(1);
  const w = C.writes.length, v = A.sv.ver();
  mine = false; A.store.set('rc_cid', 'b'); A.store.set('rc_grow', '9'); A.pos.X = 500;
  A.sv.request('level'); await adv(20000); A.sv.posTick(); await adv(20000);
  ok(A.sv.leave() === false && C.writes.length === w && A.sv.ver() === v, '換角後舊頁不上傳進度與位置、不編新版本');
}
/* 2. 單一佇列：送出中又有變更 → 結束後接著送最新版，不會同時兩份 */
{
  T = 0; timers.length = 0; const C = cloud(); C.data = {}; C.delay = 500;
  const A = mk(C, 'dA'); A.sv.start({}); await adv(10);
  await adv(1000); C.writes.length = 0;
  A.store.set('rc_q', '1'); A.sv.request('quest'); await adv(100);
  ok(A.sv.S.inflight, '第一份送出中');
  A.store.set('rc_q', '2'); A.sv.request('quest'); await adv(100);
  ok(C.writes.length === 0 && A.sv.S.inflight, '送出中不會再開第二份');
  await adv(2000);
  ok(C.writes.length === 2 && C.data[KEY].ls.rc_q === '2', '結束後接著送最新版');
}
/* 3. 斷線：退避重試，資料留在本機；連線後補送 */
{
  T = 0; timers.length = 0; const C = cloud(); C.data = {}; C.down = true;
  const A = mk(C, 'dA'); A.sv.start({}); await adv(10);
  A.store.set('rc_grow', '{"lv":3}'); A.sv.request('level'); await adv(100);
  ok(A.sv.state === 'offline' && A.sv.pending(), '斷線：顯示離線、進度留在本機待補送');
  await adv(20000);
  const tries = A.sv.S.fail; ok(tries >= 3 && tries <= 6, '指數退避重試（20 秒內 ' + tries + ' 次）');
  C.down = false; A.sv.online(); await adv(50);
  ok(C.data[KEY] && C.data[KEY].ls.rc_grow === '{"lv":3}' && A.sv.state === 'synced', '連線後補送成功');
}
/* 4. 防過期覆蓋：另一台裝置寫過較新的，不覆寫 */
{
  T = 0; timers.length = 0; const C = cloud(); C.data = {};
  const A = mk(C, 'dA'); A.sv.start({}); await adv(10);
  const B = mk(C, 'dB', new Map(A.store)); B.sv.start({ base: A.sv.base() }); await adv(10);   /* B＝另一台電腦讀回同一份存檔 */
  A.store.set('rc_grow', '{"lv":5}'); A.sv.request('level'); await adv(10);
  ok(C.data[KEY].dev === 'dA', 'A 寫入');
  B.store.set('rc_grow', '{"lv":2}'); B.sv.request('level'); await adv(10);
  ok(C.data[KEY].ls.rc_grow === '{"lv":5}' && B.sv.state === 'conflict' && B.conflicts.length === 1, 'B 發現雲端較新（另一裝置），不覆寫並提示');
  B.store.set('rc_grow', '{"lv":3}'); B.sv.request('level'); await adv(3000); B.sv.leave();
  ok(C.data[KEY].ls.rc_grow === '{"lv":5}', '衝突後 B 不再寫入（含離頁）');
}
/* 5. 位置分開：只移動時只送 map1pos；移動中每 10 秒；跳 50 m 以上最短 3 秒 */
{
  T = 0; timers.length = 0; const C = cloud(); C.data = {};
  const A = mk(C, 'dA'); A.sv.start({}); await adv(10); const w0 = C.writes.length;
  A.pos.X = 0.3; await adv(10000); A.sv.posTick(); await adv(10);
  ok(C.writes.length === w0, '位移不到 0.5 m 不送');
  A.pos.X = 1; A.sv.posTick(); await adv(10);
  ok(C.writes.length === w0 + 1 && C.writes[w0].keys.join() === PKEY, '只有位置時只送 map1pos');
  for (let i = 0; i < 25; i++) { A.pos.X += 1; A.sv.posTick(); await adv(1000); }
  const pw = C.writes.slice(w0 + 1).length; ok(pw === 2, '移動 25 秒送 2 次位置（每 10 秒）：' + pw);
  const before = C.writes.length; A.pos.X += 200; A.sv.posTick(); await adv(3100); A.sv.posTick(); await adv(10);
  ok(C.writes.length >= before + 1, '位移超過 50 m 在 3 秒內送出');
}
/* 6. 離頁 keepalive：升級後馬上關頁 */
{
  T = 0; timers.length = 0; const C = cloud(); C.data = {}; C.delay = 2000;
  const A = mk(C, 'dA'); A.sv.start({}); await adv(10);
  A.store.set('rc_grow', '{"lv":7}'); A.sv.request('level'); await adv(500);
  A.store.set('rc_grow', '{"lv":7,"exp":3}'); A.sv.leave(); await adv(1);
  ok(C.data[KEY].ls.rc_grow === '{"lv":7,"exp":3}', '0.5 秒內關頁：keepalive 送出最新版');
  await adv(5000);
  ok(C.data[KEY].ls.rc_grow === '{"lv":7,"exp":3}', '較早送出的那份晚到後，又補送最新版（不回溯）');
}
/* 6b. 只有位置的離頁 keepalive 失敗：之後要補送（Codex #109） */
{
  T = 0; timers.length = 0; const C = cloud(); C.data = {};
  const A = mk(C, 'dA'); A.sv.start({}); await adv(10);
  A.pos.X = 80; C.kaDown = true; A.sv.leave(); await adv(10); C.kaDown = false;
  await adv(3000);
  ok(C.data[PKEY] && C.data[PKEY].X === 80, '只有位置的 keepalive 失敗 → 之後自動補送位置');
}
/* 6c. 本機資料被清掉、雲端讀取還沒完成時先跑了輪詢：不能把空白資料當成較新進度（Codex #109） */
{
  T = 0; timers.length = 0; const C = cloud(); C.data = { [KEY]: { v: 2, sv: 10, t: 5, dev: 'dOther', cid: 'c1', ls: { rc_grow: '{"lv":20}' } } };
  const A = mk(C, 'dA'); A.store.set('rc_qual', '1'); A.sv.request('poll'); await adv(3000); A.store.set('rc_tut', 'x'); A.sv.request('poll'); await adv(10);
  const pk = A.sv.peek();
  const d = decide({ sv: pk.sv, base: A.sv.base(), t: pk.t, dev: 'dA', cid: '' }, C.data[KEY]);
  ok(d === 'restore' && pk.sv === 0, '本機資料清掉＋雲端讀取前輪詢：仍判定讀回雲端（' + d + '，本機版本 ' + pk.sv + '）');
  /* 本機原本有存檔記錄、開頁後雲端比較前真的有進度 → 算本機進度 */
  const C2 = cloud(); C2.data = {};
  const B = mk(C2, 'dA'); B.store.set('rc_grow', '{"lv":3}'); B.sv.start({}); await adv(10);
  const B2 = mk(C2, 'dA', B.store); B2.store.set('rc_grow', '{"lv":4}'); B2.sv.request('level'); await adv(10);
  const pk2 = B2.sv.peek();
  ok(pk2.sv === B.sv.ver() + 1, '本機原有存檔、雲端比較前升級：算成本機較新的一版');
  B2.sv.start({ base: B.sv.base() }); await adv(10);
  ok(C2.data[KEY].ls.rc_grow === '{"lv":4}' && C2.data[KEY].sv === pk2.sv, 'start 後上傳這一版');
}
/* 6d. 移動後在下一次每秒檢查前就離頁：送出的位置要帶新的移動時間（Codex #109） */
{
  T = 5000; timers.length = 0; const C = cloud(); C.data = {};
  const A = mk(C, 'dA'); A.sv.start({}); A.sv.posTick(); await adv(10); T = 10000; A.pos.X = 80; A.sv.posTick(); await adv(10);
  T = 20000; A.pos.X = 100; A.sv.leave(); await adv(1);
  ok(C.data[PKEY].X === 100 && C.data[PKEY].t >= 20000, '離頁前剛移動：位置帶新的移動時間（t=' + C.data[PKEY].t + '）');
}
/* 6e. 伺服器回 ok:true、pos:false（位置沒寫入）→ 不能記成已送出，之後要再送（Astra #109） */
{
  T = 0; timers.length = 0; const C = cloud(); C.data = {};
  let take = false;
  C.saveV = async (patch) => { const q = { ...patch }; if (!take) delete q[PKEY]; C.data = { ...C.data, ...JSON.parse(JSON.stringify(q)) }; return { ok: true, pos: take }; };
  const A = mk(C, 'dA'); A.sv.start({}); await adv(10); A.sv.posTick(); await adv(10);
  A.pos.X = 80; await adv(11000); A.sv.posTick(); await adv(10);
  ok(!C.data[PKEY] && A.sv.S.lastX !== 80, '位置被伺服器拒收 → 不記成已送出');
  take = true; await adv(11000); A.sv.posTick(); await adv(10);
  ok(C.data[PKEY] && C.data[PKEY].X === 80, '之後再送 → 寫入');
}
/* 7. 讀回決定 */
{
  const L = { sv: 5, base: 5, t: 100, dev: 'a', cid: 'c1' };
  {
    T = 0; timers.length = 0; const C = cloud(); const A = mk(C, 'dA'); A.store.set('rc_grow', '9'); A.sv.start({ base: 0 }); await adv(10); const v = A.sv.ver();
    C.data[KEY].sv = v - 1; C.data[KEY].ls.rc_grow = '8';   /* 模擬較舊的請求晚到、雲端退回舊版 */
    const A2 = mk(C, 'dA', A.store); A2.sv.start({ base: v - 1 }); await adv(10);
    ok(C.data[KEY].sv === v && C.data[KEY].ls.rc_grow === '9', '重開頁面：雲端比本機舊 → 自動補送');
  }
  {
    /* Codex #109：送出快照 A 後在讀雲端期間產生 B，同時讀到同裝置晚到的 keepalive（雲端版本＝A 的版本）→ 不能把 A 改標成 B 的版本 */
    T = 0; timers.length = 0; const C = cloud(); const A = mk(C, 'dA'); A.store.set('rc_x', '0'); A.sv.start({}); await adv(10);
    A.store.set('rc_x', 'A'); A.sv.request('level'); C.getDelay = 300;
    await adv(100);   /* A 已送出、正在讀雲端 */
    const vA = A.sv.ver(); C.data[KEY] = { ...C.data[KEY], sv: vA, dev: 'dA', ls: { rc_x: 'A' } };   /* 同裝置離頁 keepalive 晚到 */
    A.store.set('rc_x', 'B'); A.sv.request('kill');
    await adv(6000); C.getDelay = 0;
    ok(C.data[KEY].ls.rc_x === 'B' && !A.sv.pending() && A.sv.state === 'synced', '讀雲端期間有新進度＋同裝置版本相同：重新收集最新內容，雲端是 B（' + C.data[KEY].ls.rc_x + '）');
  }
  ok(decide(L, { sv: 6, dev: 'b', t: 50, cid: 'c1', ls: {} }) === 'restore', '雲端版本較新 → 讀回');
  ok(decide({ ...L, sv: 7 }, { sv: 5, dev: 'a', t: 50, cid: 'c1', ls: {} }) === 'push', '本機版本較新 → 上傳');
  ok(decide(L, { sv: 5, dev: 'a', t: 100, cid: 'c1', ls: {} }) === 'same', '一樣 → 不動');
  ok(decide({ ...L, sv: 8, t: 300 }, { sv: 6, dev: 'b', t: 200, cid: 'c1', ls: {} }) === 'diverge', '分歧（兩邊各有新進度）→ 讓玩家選，不自動覆蓋');
  ok(decide({ sv: 0, base: 0, t: 0, dev: 'a', cid: '' }, { sv: 3, dev: 'a', t: 1, cid: 'c1', ls: {} }) === 'restore', '本機資料不見 → 讀回');
  ok(decide({ ...L, sv: 5, base: 5 }, { sv: 9, dev: 'b', t: 900, cid: 'c2', ls: {} }) === 'restore', '另一台新創角色、這台舊角色沒有未上傳進度 → 讀回（Astra #109：不能墊高舊角色版本覆蓋）');
  ok(decide({ ...L, sv: 6, base: 5 }, { sv: 9, dev: 'b', t: 900, cid: 'c2', ls: {} }) === 'diverge', '不同角色而且這台也有未上傳進度 → 讓玩家選');
  ok(decide({ ...L, sv: 0, base: 0, legacyT: 10 }, { v: 1, t: 20, ls: {} }) === 'restore', '舊版存檔（沒有版本號）照時間比');
}
/* T149：已排定重試、正在重試兩個時點都不能把上次失敗當作這次結果。 */
{
  T = 0; timers.length = 0; const C = cloud(), A = mk(C, 'dA');
  A.sv.start(); await adv(10);
  C.down = true; A.store.set('rc_x', '1'); A.sv.request('force'); await adv(10);
  ok(A.sv.S.fail === 1 && A.sv.pending(), '第一次存檔失敗，保留待送進度');
  C.down = false; C.delay = 500; A.store.set('rc_x', '2');
  const waiting = A.sv.flush(); await adv(1200);
  assert.ok(A.sv.S.inflight);
  const sending = A.sv.flush(); await adv(600);
  ok(await waiting && await sending && A.sv.ver() === A.sv.base() && C.data[KEY].ls.rc_x === '2', '退避及重送期間要求存檔，收到最新版本確認才成功');
  C.down = true; A.store.set('rc_x', '3');
  const offline = A.sv.flush(); await adv(9100);
  ok(!await offline && A.sv.pending(), '持續離線回報失敗，仍保留待送進度');
  A.sv.pause(); const paused = A.sv.flush(); await adv(1);
  ok(!await paused, '暫停寫入時不等待重試');
}
console.log(`全部通過（${n} 項）`);

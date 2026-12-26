/* 登界 REALMCLIMB 地圖試玩版：事件式存檔佇列（12-15）
   mp.js 的雲端存檔核心。遊戲本身已經把進度寫進 localStorage（rc_grow、rc_quest_act1_<cid>、rc_inv_<cid>…＝本機立即），
   這裡負責「本機版本號」與「雲端寫入佇列」：
   - 版本：每次本機進度內容有變（所有 rc_ 鍵的雜湊不同）→ 版本號 +1（mp_sv），記下時間（mp_svt）。
     雲端已確認的版本記在 mp_svc（也是「最後看到的雲端版本」＝衝突判斷的基準）。
   - 事件分級（request(reason)）：
       now   ：任務推進、升級、重要拾取、創角、離開頁面 → 雲端立即排入
       soon  ：能力配點、裝備變更、鍛造、商店           → 合併 0.6 秒內連續操作（最多等 1 秒）
       normal：一般擊殺、經驗變動、倒下、定時檢查       → 合併 2 秒內（最多等 3 秒）
   - 單一寫入佇列：同時只送一份；送出中又有變更，結束後接著送最新版。失敗指數退避（1、2、4…最多 60 秒）重試；
     斷線時待存資料本來就在 localStorage（版本號 > 已確認版本＝待補送），重新連線或下次開頁就補送。
   - 位置與進度分開：進度存 map1（整份 rc_ 鍵），位置存 map1pos（幾十個位元組）；只有位置變時只送 map1pos。
   - 防過期覆蓋（伺服器還沒裝版本檢查 RPC 時）：寫入進度前先讀雲端，雲端版本比「最後看到的版本」新、而且是別的裝置寫的 → 不覆寫，回報衝突。
     伺服器裝了 map/dev/docs/save_version.sql 的 player_save_v 後，自動改用它（由資料庫原子拒絕過期寫入，少一次讀取）。
   這個檔不碰畫面、不碰 three.js，方便用 node 單元測試（save.test.mjs）。沒有每幀執行的函式（全部是事件與計時器）。 */

export const KEY = 'map1', PKEY = 'map1pos';
export const K = { ver: 'mp_sv', base: 'mp_svc', hash: 'mp_svh', t: 'mp_svt', legacyT: 'mp_saveT' };
/* [防抖毫秒, 最長等待毫秒] */
export const CLS = { now: [0, 0], soon: [600, 1000], normal: [2000, 3000] };
const REASON = {
  level: 'now', quest: 'now', loot: 'now', pickup: 'now', item: 'now', player: 'now', force: 'now', leave: 'now', online: 'now', boot: 'now',
  alloc: 'soon', stat: 'soon', equip: 'soon', hotbar: 'soon', quality: 'soon', forge: 'soon', shop: 'soon',
  kill: 'normal', exp: 'normal', death: 'normal', gold: 'normal', poll: 'normal',
};
export const classOf = r => CLS[REASON[r] || 'normal'];
export const POS = { minMs: 3000, everyMs: 10000, far: 50, moved: 0.5 };

import { fnv } from './progress.mjs';
export { fnv };

/* 讀回時的決定（純函式）：
   L：{ sv 本機版本, base 最後看到的雲端版本, t 本機最後變更時間, dev 本裝置, cid 本機角色, legacyT 舊版已同步時間 }
   L.unproven：這台沒有可靠的起點，證明不了進度沒變動過 → 任何「直接讀回雲端」都改成讓玩家選
   C：雲端 map1（可能是 null、或舊版 v1 沒有 sv）
   回傳 'restore'（雲端較新：讀回）｜'push'（本機較新：上傳）｜'same'｜'diverge'（兩邊各有對方沒有的進度：讓玩家選，不自動覆蓋） */
export function decide(L, C) {
  const way = compare(L, C);
  return way === 'restore' && L.unproven ? 'diverge' : way;
}
function compare(L, C) {
  if (!C || typeof C !== 'object' || !C.ls || typeof C.ls !== 'object') return 'push';
  const pend = L.sv > L.base;   /* 本機有還沒上傳的進度 */
  /* 不同角色：本機沒有未上傳的進度＝這台只是舊角色，讀回雲端（另一台新創的角色）；本機也有（例如這台剛重新創角）→ 讓玩家選 */
  if (L.cid && C.cid && L.cid !== C.cid) return pend ? 'diverge' : 'restore';
  if (!Number.isFinite(+C.sv)) return (+C.t > (L.legacyT || 0) && !pend) ? 'restore' : 'push';   /* 舊版存檔（沒有版本號）：照舊用時間比 */
  const csv = +C.sv;
  /* 分歧：雲端在「最後看到的版本」之後被別的裝置寫過，本機也有沒上傳的進度 → 讓玩家選（不自動墊高版本號覆蓋） */
  if (csv > L.base && C.dev !== L.dev && pend) return 'diverge';
  if (csv > L.sv) return 'restore';
  if (L.sv > csv) return 'push';
  return 'same';
}

/* E（環境）：
   ls {get,set}｜now()｜dev 裝置代號｜collect() → rc_ 鍵物件｜cid()｜pos() → {X,Y,y,f}|null
   remote：get() → 雲端整份資料（沒有列＝null）｜update(patch)｜saveV?(patch, sv, base, dev) → {ok}|{conflict}（伺服器有裝 RPC 才有）｜keepalive?(patch, sv, base) → Promise<bool>|null
   onState(state)：'synced'｜'saving'｜'offline'｜'conflict'｜onConflict(info)｜log(...)｜setTimeout/clearTimeout（測試可換） */
export function createSaver(E) {
  const st = setTimeout.bind(globalThis), ct = clearTimeout.bind(globalThis);
  const sT = E.setTimeout || st, cT = E.clearTimeout || ct, now = E.now || Date.now, log = E.log || (() => {});
  const num = k => { const v = +E.ls.get(k); return Number.isFinite(v) ? v : 0; };
  const S = {
    ready: false, paused: false, conflict: null, inflight: false, again: false, force: false, pre: false,
    due: Infinity, cap: Infinity, posDue: Infinity, timer: 0, armedAt: Infinity,
    fail: 0, retryAt: 0, err: '', state: '', vrpc: null,
    hash: E.ls.get(K.hash) || '', lastX: NaN, lastY: NaN, lastPosAt: 0, mq: false, mqCls: null,
    sent: 0, conflicts: 0, seenX: NaN, seenY: NaN, moveT: +(E.ls.get('mp_post') || 0) || 0,
  };
  const ver = () => num(K.ver), base = () => num(K.base);
  const pending = () => ver() > base();

  /* 本機：內容有變就版本 +1（不論雲端狀態；離線、未連線也記） */
  let cache = null;
  function commit() {
    if (S.paused || S.conflict) return {};
    let o; try { o = E.collect(); } catch (e) { o = {}; }
    const h = fnv(JSON.stringify(o)); cache = o;
    if (h !== S.hash) {
      S.hash = h;
      /* 雲端第一次比較完成前不編版本（Codex #109）：本機資料被清掉時，遊戲開頁自己寫的預設值不能被當成「較新的進度」蓋掉雲端。
         只有本機原本就有存檔記錄（mp_svh）而內容變了，才記成「開頁後有進度」，交給讀回比較（peek）與 start() 處理 */
      if (!S.ready) { if (E.ls.get(K.hash)) S.pre = true; return o; }
      bump(h);
    }
    return o;
  }
  function bump(h) { const v = Math.max(ver(), base()) + 1; E.ls.set(K.ver, String(v)); E.ls.set(K.hash, h); E.ls.set(K.t, String(now())); }
  function snap() { const o = cache || commit(); cache = null; return { generation: 20, v: 2, sv: ver(), t: num(K.t) || now(), dev: E.dev, cid: E.cid(), ls: o, pos: E.pos() }; }
  /* 位置的 t＝實際最後移動的時間（不是送出或落盤時間），跨裝置比新舊才準 */
  function posRec(p) { seen(p); return { generation: 20, X: p.X, Y: p.Y, y: p.y, f: p.f, t: S.moveT || now(), sv: ver(), dev: E.dev, cid: E.cid() }; }
  function ack(v, snapshot) {
    if (S.paused || v <= base()) return;
    E.ls.set(K.base, String(v));
    // 只記伺服器已接受的那份，不能用等待回覆期間可能已改過的本機資料。
    if (snapshot) E.onAck?.(snapshot);
  }

  function stateNow() {
    if (S.conflict || S.paused) return 'conflict';
    if (!S.ready || S.fail > 0) return 'offline';
    if (S.inflight || pending()) return 'saving';
    return 'synced';
  }
  function upd() { const s = stateNow(); if (s !== S.state) { S.state = s; try { E.onState && E.onState(s); } catch (e) {} } }

  function arm() {
    if (!S.ready || S.paused || S.conflict || S.inflight) { upd(); return; }
    let at = Math.min(S.due, S.posDue);
    if (at === Infinity) { if (S.timer) { cT(S.timer); S.timer = 0; S.armedAt = Infinity; } upd(); return; }
    at = Math.max(at, S.retryAt);
    if (S.timer && S.armedAt === at) { upd(); return; }
    if (S.timer) cT(S.timer);
    S.armedAt = at; S.timer = sT(pump, Math.max(0, at - now()));
    upd();
  }
  function schedule(c) {
    const t = now();
    S.cap = Math.min(S.cap, t + c[1]);
    S.due = Math.min(Math.max(S.due === Infinity ? 0 : S.due, t + c[0]), S.cap);
    arm();
  }

  /* 事件：同一輪事件迴圈內的多個事件合併一次（rc:level 在 rc_grow 寫入前發出，所以延到微任務才讀 localStorage） */
  function request(reason) {
    const c = classOf(reason);
    if (!S.mqCls || c[1] < S.mqCls[1]) S.mqCls = c;
    if (S.mq) return; S.mq = true;
    queueMicrotask(() => {
      const cls = S.mqCls; S.mq = false; S.mqCls = null;
      if (S.paused || S.conflict) return;
      commit(); cache = null;
      if (pending()) schedule(cls); else upd();
    });
  }

  async function write(patch, sn) {
    if (E.remote.saveV && S.vrpc !== false) {
      try { const r = await E.remote.saveV(patch, sn ? sn.sv : 0, base(), E.dev); S.vrpc = true; return r; }
      catch (e) { if (e && e.code === 'schema_missing') { S.vrpc = false; log('伺服器沒有 player_save_v，改用讀取後比對'); } else throw e; }
    }
    if (sn) {
      const d = await E.remote.get(); const c = d && d[KEY];
      if (S.paused) return;
      if (c && Number.isFinite(+c.sv) && +c.sv > base()) {
        if (c.dev !== E.dev) return { conflict: { sv: +c.sv, dev: c.dev, t: +c.t || 0 } };
        /* 同一台裝置較早的頁面（離頁 keepalive 晚到）寫的：算看過了，版本跳過它。
           讀取期間本機可能又有新進度：重新收集最新內容再編號（不能把舊快照改標成新版本，否則新進度會被誤認為已同步） */
        ack(+c.sv);
        if (sn.sv <= +c.sv) {
          commit();
          if (ver() <= +c.sv) E.ls.set(K.ver, String(+c.sv + 1));
          Object.assign(sn, snap()); patch[KEY] = sn; if (patch[PKEY]) patch[PKEY].sv = sn.sv;
        }
      }
    }
    await E.remote.update(patch);
    return { ok: true };
  }

  async function pump() {
    S.timer = 0; S.armedAt = Infinity;
    if (S.inflight || !S.ready || S.paused || S.conflict) return;
    const t = now();
    if (t < S.retryAt) { arm(); return; }
    let doProg = S.due <= t;
    const doPos = S.posDue <= t;
    if (doProg) { commit(); if (!pending() && !S.force) { doProg = false; S.due = S.cap = Infinity; } }
    if (!doProg && !doPos) { arm(); return; }
    const patch = {}; let sn = null;
    if (doProg) { sn = snap(); patch[KEY] = sn; S.due = S.cap = Infinity; S.force = false; }
    const p = E.pos(); if (p) patch[PKEY] = posRec(p);
    S.posDue = Infinity;
    S.inflight = true; upd();
    try {
      const r = await write(patch, sn);
      if (S.paused) return;
      if (r && r.stale && sn) {
        /* 伺服器已有同一台裝置更新的版本（本機版本號落後，例如版本記錄被清過）：版本跳過它，接著送最新內容 */
        ack(r.stale); if (ver() <= r.stale) E.ls.set(K.ver, String(r.stale + 1)); S.force = true; S.due = Math.min(S.due, now());
        return;
      }
      if (r && r.conflict) {
        S.conflict = r.conflict; S.conflicts++;
        log('雲端有別的裝置或分頁較新的進度，暫停雲端存檔', r.conflict);
        try { E.onConflict && E.onConflict(r.conflict); } catch (e) {}
        return;
      }
      S.fail = 0; S.retryAt = 0; S.err = ''; S.sent++;
      if (sn) ack(sn.sv, sn);
      /* 位置被伺服器判定較舊（pos:false）沒寫入：不記成已送出（只延後下次嘗試） */
      if (p) { if (r && r.pos === false) S.lastPosAt = now(); else { S.lastX = p.X; S.lastY = p.Y; S.lastPosAt = now(); } }
    } catch (e) {
      S.fail++; S.err = (e && (e.code || e.message)) || 'error';
      const back = E.retryIn ? E.retryIn(e, S.fail) : Math.min(60000, 1000 * Math.pow(2, S.fail - 1)) * (0.85 + 0.3 * Math.random());   /* 地圖依錯誤性質安排（cloud_retry.mjs） */
      S.retryAt = now() + back;
      if (sn) S.due = Math.min(S.due, now());   /* 進度沒送到：留著（版本號仍大於已確認版本），退避後重送最新版 */
      if (p) S.posDue = Math.min(S.posDue, now());
      log('雲端存檔失敗，' + Math.round(back / 1000) + ' 秒後重試', S.err);
    } finally {
      S.inflight = false;
      if (S.again) { S.again = false; S.force = true; S.due = Math.min(S.due, now()); }   /* 離頁 keepalive 期間有一份較舊的在送：它可能晚到蓋掉新的，再送一次最新版 */
      if (pending() && S.due === Infinity) S.due = now();   /* 送出途中又有變更：接著送最新版 */
      arm();
    }
  }

  /* 位置（約每秒呼叫一次，不是每幀）：移動中每 10 秒；一次移動超過 50 m（傳送、騎乘）最短 3 秒就送 */
  /* 記錄實際移動：座標跟上次看到的不同 → 移動時間＝現在（posTick 每秒、送出位置前都會先呼叫） */
  function seen(p) {
    if (!Number.isFinite(S.seenX)) { S.seenX = p.X; S.seenY = p.Y; }
    else if (Math.abs(p.X - S.seenX) + Math.abs(p.Y - S.seenY) > 0.05) { S.seenX = p.X; S.seenY = p.Y; S.moveT = now(); }
  }
  function posTick() {
    const p = E.pos(); if (!p) return;
    const t = now();
    seen(p);
    if (!S.ready || S.paused || S.conflict || S.posDue !== Infinity) return;
    const d = Number.isFinite(S.lastX) ? Math.hypot(p.X - S.lastX, p.Y - S.lastY) : Infinity;
    if ((d > POS.far && t - S.lastPosAt >= POS.minMs) || (d > POS.moved && t - S.lastPosAt >= POS.everyMs)) { S.posDue = t; arm(); }
  }

  /* 隱藏／離開頁面：一般請求會被中斷，改用 keepalive；成功才標記已確認（失敗就留著下次補送） */
  function leave() {
    if (S.paused || S.conflict) return false;
    commit(); cache = null;
    if (!S.ready || !E.remote.keepalive) return false;
    const patch = {}; let sv = 0;
    if (pending()) { const sn = snap(); patch[KEY] = sn; sv = sn.sv; }
    const p = E.pos();
    if (p && (sv || !Number.isFinite(S.lastX) || Math.hypot(p.X - S.lastX, p.Y - S.lastY) > POS.moved)) patch[PKEY] = posRec(p);
    if (!patch[KEY] && !patch[PKEY]) return false;
    const pr = E.remote.keepalive(patch, sv, base(), S.vrpc !== false);   /* 還不知道伺服器有沒有版本 RPC 時也先用它（沒有就失敗，資料留在本機下次補送；不會繞過版本檢查） */
    if (!pr) return false;
    if (S.inflight) S.again = true;   /* 送出中那份較舊、可能比這份晚到：完成後（頁面還在的話）再送一次最新版 */
    const pp = patch[PKEY];
    /* 成功才記「已送出的位置」與確認版本；失敗（頁面還在，例如只是切到背景）就留著待重送 */
    pr.then(ok => {
      if (ok) { if (sv) ack(sv, patch[KEY]); if (pp) { S.lastX = pp.X; S.lastY = pp.Y; S.lastPosAt = now(); } }
      else { if (sv) S.due = Math.min(S.due, now() + 1000); if (pp) S.posDue = Math.min(S.posDue, now() + 1000); }
      arm();
    }, () => { if (pp) S.posDue = Math.min(S.posDue, now() + 1000); arm(); });
    return true;
  }

  return {
    S, commit, request, posTick, leave, pending, ver, base,
    async flush() {
      const end = now() + 9000;
      request('force');
      await new Promise(r => sT(r, 0));   /* 先讓 request 的微任務記下這次進度 */
      while (now() < end) {
        const state = stateNow();
        if (state === 'synced') return true;
        if (state === 'conflict') return false;
        /* 上次失敗的記號在重試成功前都還在。沿用排程與退避，等不到確認仍回報失敗。 */
        if (S.fail && !S.inflight && (!S.timer || S.retryAt >= end)) return false;
        await new Promise(r => sT(r, 50));
      }
      return false;
    },
    /* 雲端就緒：b＝目前雲端實際的版本（讀回後的基準；可能比本機記的已確認版本低，例如較舊的請求晚到），minVer＞0 表示本機要蓋過雲端（版本至少要到這個數） */
    start({ base: b = 0, minVer = 0 } = {}) {
      E.ls.set(K.base, String(Math.max(0, b)));
      if (minVer > ver()) E.ls.set(K.ver, String(minVer));
      S.ready = true;
      if (S.pre) { S.pre = false; bump(S.hash); }
      commit(); cache = null;
      if (E.ls.get(K.hash) !== S.hash && !pending()) E.ls.set(K.hash, S.hash);   /* 第一次比較完成：記下目前內容的雜湊，下次開頁才分得出真正的進度變更（Codex #109） */
      if (pending()) schedule(CLS.now); else arm();
    },
    /* 只在 mp.js 讀回雲端後呼叫：把本機版本、雜湊對齊雲端（讀回不算本機變更） */
    /* 讀回比較用的本機狀態（開頁後、雲端比較前若有進度，視為版本 +1、時間＝現在） */
    peek() { commit(); cache = null; return S.pre ? { sv: ver() + 1, t: now() } : { sv: ver(), t: num(K.t) }; },
    /* 剛換完帳號就連不上雲端：這份進度來自雲端（base＞0），卻還沒記過內容雜湊，之後玩出來的進度會看不出來，
       恢復時若別台較新就被整份換掉。連不上的當下記一次起點，之後的變更才算「這台有新進度」 */
    baseline() { if (S.ready || S.paused || !base() || E.ls.get(K.hash)) return; commit(); cache = null; E.ls.set(K.hash, S.hash); },
    /* 讀回雲端位置後：當成已看過、已送過（不會被當成新的移動再上傳） */
    notePos(p, t) { S.seenX = S.lastX = p.X; S.seenY = S.lastY = p.Y; S.moveT = t || S.moveT; S.lastPosAt = now(); },
    moveT: () => S.moveT,
    /* 開頁時先確認伺服器有沒有 player_save_v（空的修改，不改任何資料），離頁 keepalive 才知道該用哪一支 */
    async probe() { if (!E.remote.saveV || S.vrpc !== null) return; try { await E.remote.saveV({}, 0, base(), E.dev); S.vrpc = true; } catch (e) { if (e && e.code === 'schema_missing') S.vrpc = false; } },
    adopt(v, t) { S.pre = false; E.ls.set(K.ver, String(v)); E.ls.set(K.base, String(v)); E.ls.set(K.t, String(t || now())); let o; try { o = E.collect(); } catch (e) { o = {}; } S.hash = fnv(JSON.stringify(o)); E.ls.set(K.hash, S.hash); },
    pause(why) { S.paused = why || true; if (S.timer) { cT(S.timer); S.timer = 0; S.armedAt = Infinity; } upd(); },
    resume() { S.paused = false; arm(); },
    /* 網路恢復：取消退避，立刻補送 */
    online() { S.retryAt = E.held?.() || 0;   /* 伺服器指定了等待時間：回前景、網路回來、按重試都不提早 */ if (S.fail) S.fail = Math.min(S.fail, 1); if (pending()) S.due = Math.min(S.due, now()); arm(); },
    now(reason) { request(reason || 'force'); },
    get state() { return stateNow(); },
  };
}

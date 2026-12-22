/* 12-22 人群測試入口：只有 mp.js 判斷是本機或預覽站時才會載入這個檔案，正式站沒有，也沒有任何網址參數能打開。
   控制台用法：
     __dbg.crowd.spawn(500)      在玩家附近（預設直徑約 50 公尺）放 500 個外觀隨機、會走動與出招的假玩家
     __dbg.crowd.bench()         依序量 100／200／300／500 人，各 8 秒，回傳每一檔的幀時間、面數、繪製次數
     __dbg.crowd.stats()         目前各級人數、面數、繪製次數、每格運算毫秒
     __dbg.crowd.level('假1', 1) 指定某人用哪一級（0 近、1 中、2 遠；null 還原）
     __dbg.crowd.off(true)       暫時不畫人群（同一場景量沒有人時的基準）
     __dbg.crowd.clear()         全部移除
   假玩家走和真玩家相同的入口（mp.js onPeers），所以收訊、內插、動作、名牌的成本都算在內。 */
export function rng(seed) { let s = seed >>> 0; return () => { s = (s + 0x6d2b79f5) >>> 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const SUR = '林陳黃張李王吳劉蔡楊許鄭謝郭洪曾邱廖賴周徐蘇葉莊呂江何蕭羅高', GIV = '風雨雪雲月星河山海燈火霜夜辰羽歌書青白玄墨晴嵐遠舟鹿狼鷹杉楓';
export function fakeLook(r) {
  const f = r() < .5, n = (a, b) => a + Math.floor(r() * (b - a + 1)), pick = a => a[Math.floor(r() * a.length)];
  return { sex: f ? 'f' : 'm', hair: f ? n(0, 11) : n(0, 11), hairColor: n(0, 9), hairColorP: n(0, 23), hairG: r() < .5 ? 1 : 0, hairC2: n(0, 23), height: .92 + r() * .16, head: .9 + r() * .2, skin: n(0, 7), eye: f ? n(1, 12) : pick([1, 2, 3, 4, 13, 14, 15, 16]), eyeColor: n(0, 8), brow: n(1, 7), browColor: n(0, 9), mouth: n(1, 8), nose: n(1, 6), face: n(0, 3), beard: f ? 0 : pick([0, 0, 0, 1, 2, 3, 4, 5, 6]), mark: pick([0, 0, 0, 1, 2, 3, 4, 5, 6, 7, 8]), makeup: f ? pick([0, 0, 1, 2, 3, 4, 6]) : 0 };
}
/* 會輪流做的事：[片段, 秒數, 倍率, 只播一次, 前進速度（公尺／秒，沿朝向；負＝倒退）, 側移速度] */
export const ACTS = [['Idle', 4, 1, 0, 0, 0], ['Sword_Idle', 3, 1, 0, 0, 0], ['MH_WALK', 5, 1, 0, 1.5, 0], ['MH_RUN', 4, 1, 0, 4.2, 0], ['Walking_Backwards', 2.5, 1, 0, -1.2, 0], ['Running_Strafe_Left', 1.5, 1, 0, 0, 2.4], ['Running_Strafe_Right', 1.5, 1, 0, 0, -2.4],
  ['Sword_Block', 2, 1, 0, 0, 0], ['MH_A1', .5, 1, 1, 0, 0], ['MH_A2', .47, 1, 1, 0, 0], ['MH_A3', .73, 1, 1, 0, 0], ['MH_HV', 1.13, 1, 1, 0, 0], ['Dodge_Forward', 1.1, 1, 1, 3.5, 0], ['Hit_Light', .6, 1, 1, 0, 0], ['Death_A', 3, 1, 1, 0, 0], ['MH_JUDGE', 1.13, 1, 1, 0, 0], ['MH_REAP', 1.03, 1, 1, 0, 0], ['MH_SPIN', .9, 1, 1, 0, 0]];
const WEIGHT = [6, 4, 8, 6, 1, 1, 1, 2, 3, 0, 0, 1, 1, 1, .4, .5, .5, .5];

export function install({ H, remotes, crowd, feed }) {
  H.catOn.pl = true;   /* 單機模式也看得到名牌 */
  const people = []; let timer = 0, home = null, R = 25, frozen = false;
  const enc = o => btoa(JSON.stringify(o));
  function make(i, r) {
    const a = r() * 6.283, d = Math.sqrt(r()) * R, X = home.X + Math.sin(a) * d, Y = home.Y + Math.cos(a) * d;
    const p = { i, r, X, Y, f: r() * 6.283, act: 0, left: r() * 3, t: 0, rs: 0, at: 0, tier: 1, blade: r() < .5 ? 1000 : 0 };
    p.y = H.walkTop(X, Y, home.y + 3);
    let name = SUR[Math.floor(r() * SUR.length)]; for (let k = 0, n = 1 + Math.floor(r() * 3); k < n; k++) name += GIV[Math.floor(r() * GIV.length)];
    p.peer = { peer: '假' + i, isMe: false, sayBase: 0, presence: { g: 'm1', n: name + i, k: enc(fakeLook(r)), style: ['plain', 'steel', 'copper'][Math.floor(r() * 3)], cloak: r() < .12 ? 'cloak_wolf' : '', tt: r() < .1 ? 'lamp1' : null, lv: 1 + Math.floor(r() * 20), s: null } };
    p.peer.presence.s = state(p); return p;
  }
  const state = p => { const A = ACTS[p.act]; return [Math.round(p.X * 100) / 100, Math.round(p.Y * 100) / 100, Math.round(p.y * 100) / 100, Math.round(p.f * 1000) / 1000, A[0], Math.round(p.t * 100) / 100, A[2], A[3], p.rs, p.blade]; };
  function next(p) {
    const r = p.r; if (ACTS[p.act][0] === 'MH_A1' || ACTS[p.act][0] === 'MH_A2') p.act++;       /* 三連擊接著打 */
    else { let k = r() * WEIGHT.reduce((a, b) => a + b); p.act = 0; for (let i = 0; i < WEIGHT.length; i++) if ((k -= WEIGHT[i]) < 0) { p.act = i; break; } }
    p.left = ACTS[p.act][1] * (ACTS[p.act][3] ? 1 : .6 + r() * .8); p.t = 0; if (ACTS[p.act][3]) { p.rs = (p.rs + 1) % 1000; p.blade = 1000; }
    if (Math.hypot(p.X - home.X, p.Y - home.Y) > R) p.f = Math.atan2(home.X - p.X, -(home.Y - p.Y)) + (r() - .5); else if (!ACTS[p.act][3]) p.f += (r() - .5) * 2.4;
  }
  /* 每 0.1 秒走一步；照伺服器分級送：近每秒 10 次、中 3.3 次、遠 1 次 */
  let step = 0;
  function tick() {
    if (frozen) return; step++;
    for (const p of people) {
      p.left -= .1; p.t += .1; if (p.left <= 0) next(p);
      const A = ACTS[p.act]; if (A[4] || A[5]) {
        const s = Math.sin(p.f), c = Math.cos(p.f), X = p.X + (s * A[4] + c * A[5]) * .1, Y = p.Y - (c * A[4] - s * A[5]) * .1;
        if (H.blocked(X, Y, p.y)) { p.f += 1.7; } else { p.X = X; p.Y = Y; p.y = H.walkTop(X, Y, p.y + .6); }
      }
    }
    if (step % 10 === 1) { const P = H.P; for (const p of people) p.d = Math.hypot(p.X - P.X, p.Y - P.Y); const o = people.slice().sort((a, b) => a.d - b.d); o.forEach((p, i) => { p.tier = i < 40 && p.d < 60 ? 1 : i < 140 && p.d < 110 ? 2 : 3; }); }
    for (const p of people) { const gap = p.tier === 1 ? 1 : p.tier === 2 ? 3 : 10; if ((step + p.i) % gap === 0) p.peer.presence.s = state(p); }
    feed(people.map(p => p.peer));
    for (const p of people) { const r = remotes.get(p.peer.peer); if (r) r.tier = p.tier; }
  }
  const wait = ms => new Promise(ok => setTimeout(ok, ms));
  const api = {
    people, act: ACTS,
    spawn(n = 500, { seed = 1, radius = 25, at = null, still = false } = {}) {
      api.clear(); R = radius; home = at || { X: H.P.X, Y: H.P.Y, y: H.P.y }; frozen = still;
      for (let i = 1; i <= n; i++) people.push(make(i, rng(seed * 7919 + i)));
      feed(people.map(p => p.peer)); timer = setInterval(tick, 100); return n;
    },
    clear() { clearInterval(timer); people.length = 0; feed(null); },
    hold(on = true) { frozen = on; }, step: tick, send() { for (const p of people) p.peer.presence.s = state(p); feed(people.map(p => p.peer)); }, resend() { feed(people.map(p => p.peer)); },
    level: (peer, lv) => crowd()?.level(peer, lv), stats: () => crowd()?.stats(),
    off(on) { const c = crowd(); if (c) { c.root.position.y = on ? -1e4 : 0; c.draws.forEach(d => { d.m.layers.mask = on ? 0 : 1; }); } for (const r of remotes.values()) r.g.scale.setScalar(on ? 1e-6 : 1); },
    async measure(sec = 8) {
      const t = [], end = performance.now() + sec * 1000; let last = 0;
      await new Promise(ok => { const f = now => { if (last) t.push(now - last); last = now; performance.now() < end ? requestAnimationFrame(f) : ok(); }; requestAnimationFrame(f); });
      const s = t.slice().sort((a, b) => a - b), q = k => Math.round(s[Math.min(s.length - 1, Math.floor(s.length * k))] * 10) / 10, i = H.renderer.info.render, c = crowd()?.stats() || {};
      return { fps: Math.round(1000 * t.length / t.reduce((a, b) => a + b, 0)), ms50: q(.5), ms95: q(.95), ms99: q(.99), max: q(1), sceneTris: i.triangles, sceneDraws: i.calls, crowdTris: c.tris, crowdDraws: c.draws, near: c.lv?.[0], mid: c.lv?.[1], far: c.lv?.[2], cpu: Math.round((c.cpu || 0) * 100) / 100 };
    },
    /* 每一檔等臉圖與近級都補齊（最多 60 秒）再量；0 人是同一地點的基準 */
    async bench(counts = [0, 100, 200, 300, 500], sec = 8) {
      const g = H.renderer.getContext(), x = g.getExtension('WEBGL_debug_renderer_info'), out = { gpu: x ? g.getParameter(x.UNMASKED_RENDERER_WEBGL) : '', size: [g.drawingBufferWidth, g.drawingBufferHeight], quality: H.quality, rows: [] };
      for (const n of counts) {
        const t0 = performance.now(); let load = 0; if (n) api.spawn(n); else api.clear();
        for (let i = 0; n && i < 600; i++) { await wait(100); const c = crowd(), s = c?.stats(); if (s?.lv[0] + s?.lv[1] + s?.lv[2] >= n && !load) load = performance.now() - t0; const L = [...(c?.members.values() || [])]; if (load && L.length >= n && L.every(m => m.faceOk || m.bad) && L.every(m => m.want !== 0 || m.lv === 0)) break; }
        await wait(1500); out.rows.push({ people: n, visibleMs: Math.round(load), settledMs: n ? Math.round(performance.now() - t0 - 1500) : 0, ...await api.measure(sec) }); console.table(out.rows);
      }
      api.clear(); return out;
    },
  };
  globalThis.__dbg.crowd = api;
}

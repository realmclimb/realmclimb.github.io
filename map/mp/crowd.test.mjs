/* 人群分級、輕量播放器、簡化模型檔。node --test map/mp/crowd.test.mjs */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { assign, BUDGET, DITHER, LiteMixer, nearest, spread, createCrowd, NEAR, MID, FAR, OUT } from './crowd.mjs';
import { ACTS, fakeLook, rng } from './crowd_test.mjs';
import { demoAllowed } from '../dev/game/hidden_quests.mjs';

const at = p => new URL(p, import.meta.url), read = p => readFileSync(at(p), 'utf8');
const crowd = (n, r = rng(3)) => Array.from({ length: n }, (_, i) => ({ peer: 'p' + i, d: Math.sqrt(r()) * 25, tier: 0, lv: undefined, force: null }));
const settle = (list, b) => { assign(list, b); for (const m of list) m.lv = m.want; };
const count = list => list.reduce((a, m) => (a[m.want]++, a), [0, 0, 0, 0]);

test('500 人擠在廣場：近、中照名額，其餘全部是遠級，沒有人被藏起來', () => {
  for (const [q, b] of Object.entries(BUDGET)) { const l = crowd(500); assign(l, b); assert.deepEqual(count(l), [b.near, b.mid, 500 - b.near - b.mid, 0], q); }
  assert.ok(BUDGET.low.near < BUDGET.high.near && BUDGET.high.near <= 30);
});
test('人少時不降級：20 人在 40 公尺內全部用完整模型', () => { const l = crowd(20); for (const m of l) m.d = 5 + Math.random() * 35; assign(l, BUDGET.high); assert.equal(count(l)[NEAR], 20); });
test('名額給最近的人；伺服器分到遠級（一秒一次）的人不用完整模型；指定級別優先', () => {
  const l = crowd(200); l[7].d = 1; l[7].tier = 3; l[9].d = 24; l[9].force = NEAR; assign(l, BUDGET.high);
  assert.equal(l.find(m => m.peer === 'p7').want, MID); assert.equal(l.find(m => m.peer === 'p9').want, NEAR);
  const worst = Math.max(...l.filter(m => m.want === NEAR && m.force == null).map(m => m.d)), best = Math.min(...l.filter(m => m.want !== NEAR && m.tier !== 3).map(m => m.d)); assert.ok(worst <= best);
});
test('同樣距離時，隊友與戴限定外觀的人優先用完整模型', () => {
  const l = crowd(200); for (const m of l) m.d = 20; l[150].mate = true; l[180].wear = true; assign(l, BUDGET.high);
  for (const p of ['p150', 'p180']) assert.equal(l.find(m => m.peer === p).want, NEAR);
});
test('頂點的骨頭權重是 0～255，用來當比例的地方都要先除以 255（12-22 漏了一處，頭放大成幾公尺）', () => {
  const src = read('./crowd.mjs'); assert.ok(src.match(/dot\(step\(abs\(aB-cHeadB\),vec4\(\.5\)\),aW\/255\.\)/g).length >= 3); assert.doesNotMatch(src, /vec4\(\.5\)\),aW\)/);
});
test('緩衝：站在邊界的人距離抖動 5%，不會來回換級', () => {
  const l = crowd(500), r = rng(5); settle(l, BUDGET.high); const base = new Map(l.map(m => [m.peer, m.d])); let swaps = 0;
  for (let k = 0; k < 50; k++) { for (const m of l) m.d = base.get(m.peer) * (1 + (r() - .5) * .1); assign(l, BUDGET.high); for (const m of l) { if (m.want !== m.lv) swaps++; m.lv = m.want; } }
  assert.ok(swaps < 25, '50 次重排只換了 ' + swaps + ' 次');
  /* 真的走近就換得到 */ const far = l.find(m => m.lv === FAR); far.d = .5; assign(l, BUDGET.high); assert.equal(far.want, NEAR);
});
test('超過 175 公尺才不畫，邊界也有緩衝', () => { const m = { d: 172, lv: FAR, tier: 0 }; assign([m], BUDGET.high); assert.equal(m.want, FAR); m.lv = OUT; assign([m], BUDGET.high); assert.equal(m.want, OUT); m.d = 160; assign([m], BUDGET.high); assert.equal(m.want, FAR); });

test('換級網點互補：每個進度下，每一點剛好由其中一級畫出', () => {
  const v = [...DITHER.matchAll(/i==(\d+)\?(\d+)\./g)].map(m => [+m[1], +m[2]]), t = Array(16); for (const [i, x] of v) t[i] = (x + .5) / 16; t[15] = 5.5 / 16;
  assert.equal(new Set(t).size, 16);
  const shown = (k, th) => !(k > 0 ? th >= k : th < 1 + k);
  for (let p = 0; p <= 1.0001; p += .05) for (const th of t) assert.equal(+shown(Math.min(1, p) || -1e-9, th) + +(p >= 1 ? false : shown(p - 1, th)), 1, p + ' ' + th);
});

test('輕量播放器：循環、只播一次、手動對時都和完整播放器一致', () => {
  const m = new LiteMixer(), a = m.clipAction({ name: 'MH_WALK', duration: 1 }); a.reset().setLoop(2201).play(); m.update(.7); m.update(.7); assert.ok(Math.abs(a.time - .4) < 1e-9);
  a.setLoop(2200); a.time = .9; m.update(.5); assert.equal(a.time, 1); a.timeScale = 0; a.time = .3; m.update(1); assert.equal(a.time, .3);
});
test('沒烘好的片段退回最接近的動作，不會定格', () => {
  const core = new Set(['Idle', 'MH_WALK', 'MH_RUN', 'Walking_Backwards', 'Running_Strafe_Left', 'Running_Strafe_Right', 'Sword_Block', 'MH_A1', 'MH_HV', 'Dodge_Forward', 'Hit_Light', 'Death_A']), has = k => core.has(k);
  const want = { MH_C2: 'MH_A1', MH_JUDGE: 'MH_HV', Walking_A: 'MH_WALK', Running_A: 'MH_RUN', Swim_Forward: 'MH_RUN', MH_BLOCKHIT: 'Sword_Block', Dodge_Left: 'Dodge_Forward', MH_HITH: 'Hit_Light', MH_DEAD: 'Death_A', 沒看過: 'Idle' };
  for (const [k, v] of Object.entries(want)) assert.equal(nearest(k, has), v, k); assert.equal(nearest('Idle', () => false), null);
});

const raw = readFileSync(at('../cc/crowd.bin')), len = raw.readUInt32LE(4), meta = JSON.parse(raw.subarray(8, 8 + len)), G = meta.geoms;
test('簡化模型：遊戲裡每一種髮型、三把劍、兩件肩披都有中、遠兩級，面數在預算內', () => {
  const src = read('./avatar_parts.mjs'), H = Function('return ' + /const HAIRS=(\{.*?\});const hairE/s.exec(src.replace(/\n/g, ''))?.[1])();
  const tri = k => { assert.ok(G[k], '缺 ' + k); return G[k].i / 3; };
  for (const sex of 'mf') { let n = 0; H[sex].forEach(([id], i) => { if (!id) return; n++; for (const [lod, cap] of [[1, 3700], [2, 700]]) assert.ok(tri('body_' + sex + lod) + tri(`hair_${sex}${i}_${lod}`) + tri('SW1_' + lod) <= cap); }); assert.ok(n >= 11); }
  for (const k of ['SW1', 'SW2', 'SW3', 'cloak_m', 'cloak_f']) for (const l of '12') tri(k + '_' + l);
});
test('簡化模型：骨頭權重有效、索引不越界、身高和底模一致', () => {
  const D = raw.subarray(8 + len);
  for (const [k, g] of Object.entries(G)) {
    for (let i = 0; i < g.i; i++) assert.ok(D.readUInt16LE(g.idx + i * 2) < g.n, k);
    let lo = 9, hi = -9; for (let i = 0; i < g.n; i++) { let s = 0; for (let j = 0; j < 4; j++) { s += D[g.bw + i * 4 + j]; assert.ok(D[g.bi + i * 4 + j] < meta.bones.length); } assert.equal(s, 255, k); const y = D.readInt16LE(g.pos + i * 8 + 2) / 16000; lo = Math.min(lo, y); hi = Math.max(hi, y); }
    if (k.startsWith('body')) assert.ok(Math.abs(lo) < .03 && hi > 1.4 && hi < 1.8, k + ' ' + lo + ' ' + hi);
  }
});
test('假玩家：外觀可重現、動作都在遊戲現有片段或對照表裡', () => {
  assert.deepEqual(fakeLook(rng(8)), fakeLook(rng(8)));
  const names = new Set(['hero', 'hero_combat', 'hero_meshy'].flatMap(f => Object.keys(JSON.parse(read('../c/' + f + '.json'))))); for (const [n] of ACTS) assert.ok(names.has(n), n);
});
test('測試入口只在本機與預覽站：正式站網域一律不載入，也不看網址參數', () => {
  for (const h of ['realmclimb.pages.dev', 'realmclimb.github.io', 'abc.realmclimb.pages.dev']) assert.equal(demoAllowed(h), false);
  const mp = read('./mp.js'); assert.match(mp, /if \(demoAllowed\(location\.hostname\)\)[^\n]*crowd_test\.mjs/); assert.equal(mp.match(/crowd_test\.mjs'/g).length, 1);
  assert.doesNotMatch(read('./crowd_test.mjs'), /location/); assert.doesNotMatch(read('./crowd.mjs'), /location\.|crowd_test/);
});
test('沒有 WebGL2 時回傳 null，照舊用完整模型', () => { assert.equal(createCrowd({ THREE: {}, renderer: { capabilities: { isWebGL2: false } } }), null); });

const box = q => [q.x - q.w / 2, q.x + q.w / 2, q.y - q.h, q.y], cross = (a, b) => { a = box(a); b = box(b); return a[0] < b[1] && a[1] > b[0] && a[2] < b[3] && a[3] > b[2]; };
test('名牌避讓：500 人擠在一起時，顯示出來的名牌互不重疊、也不蓋住 NPC；最近的人與游標指到的人一定有', () => {
  const r = rng(9), npc = [{ x: 500, y: 260, w: 90, h: 26 }], l = Array.from({ length: 500 }, (_, i) => ({ x: 200 + r() * 800, y: 200 + r() * 140, w: 50 + r() * 60, h: r() < .1 ? 40 : 21, pri: i === 444 ? -1000 : i, on: false }));
  const top = l[0], hover = l[444]; top.x = 300; top.y = 240; hover.x = 800; hover.y = 300; spread(l, npc); const on = l.filter(q => q.show); assert.ok(on.length > 25, on.length + ' 個'); assert.ok(top.show && hover.show);
  for (let i = 0; i < on.length; i++) { assert.ok(!cross(on[i], npc[0])); for (let j = 0; j < i; j++) assert.ok(!cross(on[i], on[j])); }
  /* 沒顯示的一定是真的放不下 */ for (const q of l) if (!q.show) assert.ok([...on, ...npc].some(o => cross({ ...q, w: q.w + 9, h: q.h + 5, y: q.y + 2.5 }, o)));
});
test('名牌避讓：兩人名次互換時不輪流閃；人少不重疊時全部顯示', () => {
  const a = { id: 'a', x: 100, y: 50, w: 60, h: 20, pri: 3, on: true }, b = { id: 'b', x: 110, y: 52, w: 60, h: 20, pri: 2, on: false }; spread([a, b]); assert.deepEqual([a.show, b.show], [true, false]);
  a.pri = 40; spread([a, b]); assert.deepEqual([a.show, b.show], [false, true]);
  const l = Array.from({ length: 20 }, (_, i) => ({ x: i * 100, y: 50, w: 80, h: 20, pri: i })); spread(l); assert.ok(l.every(q => q.show));
});

// 每一步重新整理：同一個角色從 01 第 0 步一路玩到 06 最後一步（不重新整理），每一步都另外拿當下的存檔重開一次，
// 逐項比對「重新整理之後看到的」和「沒有重新整理看到的」：人物位置與姿勢、斷木、觀測台斷了沒、燈亮幾盞、任務野獸、地上的信、
// 任務菱形與名牌、互動提示、對話、鏡頭看著誰、操作有沒有被鎖住。一步一題，兩條抉擇都走。
// 用的是 index.html 裡真正的那幾段程式（任務事件、讀檔還原、站位、菱形、對話鏡頭、點燈），不是另外寫的模型。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as T from 'three'
import * as cast from './act1_cast.mjs'
import * as RM from '../animation/rescue_motion.mjs'
import { createRescue, toWorld, VIEWS, SITE } from './act1_rescue.mjs'
import * as act2 from './act2.mjs'
import { createQuestEngine, linkActs } from './quest.mjs'

const url = (p) => new URL(p, import.meta.url), json = (p) => JSON.parse(readFileSync(url(p)))
const HTML = readFileSync(url('../../index.html'), 'utf8')
const cut = (a, b) => { const i = HTML.indexOf(a), j = HTML.indexOf(b, i); assert.ok(i > 0 && j > i, a); return HTML.slice(i, j) }
const QUEST = cut('const TIDE_NM=', '// ===================== 12-21 第二幕〈七燈舊渡〉')   // 任務事件、讀檔還原、站位、菱形、每格更新
const LIGHT = cut('const LAMPON=[];', 'async function wallModels()')                       // 七盞燈、信號柱
const TALK = cut('const CINE={X:0', 'function findNear()')                                  // 過場與對話鏡頭
const WALK = cut('function stepWalkers(dt){', 'let NPCC=null;')
const ACT2 = cut('function a2Pin(', 'let a2Leaving') + cut('// 說人走了的那一刻', '// ---- 第七盞燈柱') + cut('// ---- 每 0.25 秒依進度對一次場景', '// 倒下：斷口端')
const LYNX = '{' + cut('lynx(on,X,Y){window.__lynxWant', '// 一般遊走仍在出生地').replace(/\}\);\s*$/, '}')
const HOME = { lumi: [[583.6, 231.4, 5], [577.6, 234.2, 0]], gavin: [[504.6, 253.4, 7], [505.6, 250.2, 0]], elaine: [583.4, 225.2], kyle: [546.3, 242.4], maud: [513.4, 283.6], bort: [618.4, 296.6], selene: [515.3, 215.9], edmund: [535, 283.1] }
const DATA = linkActs(json('./quests_act1.json'), json('./quests_act2.json'))
const LAMPS = [[702, 352], [628, 400], [706, 440], [634, 497], [690, 548], [652, 600], [697, 655]]
const E = (X, Y, h = 0) => new T.Vector3(X - 600, h, 550 - Y)

function rig(file) {
  const { nodes, scenes, skins } = json('../../' + file), root = new T.Group(), all = []
  const add = (i, up) => { const n = nodes[i], b = skins[0].joints.includes(i) ? new T.Bone() : new T.Group(); b.name = (n.name || '').replace(':', ''); if (n.rotation) b.quaternion.fromArray(n.rotation); if (n.translation) b.position.fromArray(n.translation); if (n.scale) b.scale.fromArray(n.scale); all[i] = b; up.add(b); for (const c of n.children || []) add(c, b) }
  for (const i of scenes[0].nodes) add(i, root)
  root.updateMatrixWorld(true)
  const s = new T.SkinnedMesh(new T.BufferGeometry(), new T.MeshBasicMaterial()); s.skeleton = new T.Skeleton(skins[0].joints.map((i) => all[i])); root.add(s)
  return root
}

// 一份打開的遊戲頁：disk＝這台電腦的存檔，at＝角色站的位置
function open(disk, at, { late = 0, tab = new Map() } = {}) {   // tab＝這個分頁自己記的東西，重新整理還在
  const store = { getItem: (k) => disk.get(k) ?? null, setItem: (k, v) => disk.set(k, String(v)), removeItem: (k) => disk.delete(k) }
  const log = { toast: [], lynx: 0, cine: 0 }, timers = [], inter = new Map()
  let now = 1000, frozen = false
  const P = { X: at[0], Y: at[1], y: 0, head: 0 }, CB = { dead: false, shake: 0 }, cam = { yaw: 0.4, pitch: 0.3, dist: 6 }, camera = new T.PerspectiveCamera(55, 16 / 9, 0.1, 900)
  const hero = new T.Group(), heroRoot = rig('cc/base_m.json'); hero.add(heroRoot)
  const node = () => ({ style: {}, append() {}, textContent: '', classList: { s: new Set(), toggle(k, on) { on ? this.s.add(k) : this.s.delete(k) }, add(k) { this.s.add(k) }, remove(k) { this.s.delete(k) }, contains(k) { return this.s.has(k) } } })
  const mesh = (vis = true) => ({ root: { visible: vis, traverse() {} } })
  const ACT1 = { obs: null, obsB: null, lamps: [] }, light = () => ({ v: 0, set(v) { this.v = v }, flash() {} })
  const win = { RC_DEV: true, RC_MODAL: false, RC_AUDIO: { play() {}, prepare() {} }, dispatchEvent() {}, __demo: { addInteract: (id, X, Y, t, r) => inter.set(id, [X, Y, t, r]), removeInteract: (id) => inter.delete(id), } , __act1: { obsBroken(b) { if (ACT1.obs) { ACT1.obs.root.visible = !b; ACT1.obsB.root.visible = !!b } } } }
  const doc = { body: node(), head: node(), createElement: node, getElementById: () => null, querySelectorAll: () => [], querySelector: (q) => (/rcq-modal\[open\]/.test(q) && win.RC_MODAL ? node() : null) }
  const mob = (solo, sp) => ({ solo, sp, hide: true, X: 0, Y: 0, y: 0, g: { visible: false }, cb: { st: 'roam', hp: 100, max: 100, idle: 'i', t: 0 } })
  const WALKERS = [], person = (n) => { const g = new T.Group(); g.add(rig('g/npc_' + n + '.json')); const [X, Y] = HOME[n][0]; g.position.copy(E(X, Y)); return { n, g, X, Y, y: 0, rot: 0, i: 0, st: 'wait', t: 3, v: 0, cur: 'Idle', acts: { Walking_A: { timeScale: 1 } }, m: {}, lift: 2.4, R: { sp: 1, pts: HOME[n] } } }
  const A2ACT = {}, CUT = { style: { opacity: 0 } }
  const env = {
    THREE: { ...T, TextureLoader: class { load() { return new T.Texture() } } }, E, P, CB, cam, camera, CINE: null, WALKERS, NPCS: Object.keys(HOME).map((n) => [n, ...(Array.isArray(HOME[n][0]) ? HOME[n][0] : HOME[n]), 0, n]), NPCMIX: [], MOBS: [mob('q-boar', 'boar'), mob('q-wolf', 'wolf'), { ...mob('', 'lynx'), X: 585, Y: 362, hx: 585, hy: 362, rad: 6 }], SPAWN: [['lynx', 585, 362, 1, 6]], ACT1, A2ACT, CUT, mdl: async () => new T.Group(), A2M: act2, A2P: { hold: 0 }, A2ROD: {}, A2HOOK: {}, a2Npc: async () => ({ g: new T.Group(), tilt: new T.Group(), mx: {} }), hero, heroRoot, LAMPS,
    PH: { lamp: LAMPS.map(([x, y]) => ({ x, y, gl: [{ visible: false }] })), sig: [] }, SIGL: light(), FARL: light(), FARHOLD: 0, SIGFX: null, qPin: { visible: false, position: new T.Vector3(), rotation: {}, scale: new T.Vector3(), material: {} }, qLab: { d: node(), suppressed: false }, scene: new T.Scene(),
    window: win, document: doc, location: { search: '' }, localStorage: store, progressStore: store, sessionStorage: { getItem: (k) => tab.get(k) ?? null, setItem: (k, v) => tab.set(k, String(v)) }, performance: { now: () => now }, setTimeout: (f, ms = 0) => { timers.push([now + ms, f]) }, setInterval() {}, clearTimeout() {}, addEventListener() {}, dispatchEvent() {}, console,
    CL: (x, a, b) => Math.min(b, Math.max(a, x)), L: (a, b, t) => a + (b - a) * t, SS: (a, b, x) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u) }, ang: (a) => Math.atan2(Math.sin(a), Math.cos(a)),
    walkTop: () => 0, gridH: () => 0, soleGround: () => 0, waterAt: () => -9, blocked: () => false, solidAt: () => false, mobSpot: (x, y) => [x, y], mobSupport: () => 0, inCombat: () => false, slopeAt: () => 0,
    toast: (t) => log.toast.push(t), teleport: (x, y) => { P.X = x; P.Y = y }, GROW: { pts: 0, sk: [], core: true }, firstSkillReady: () => true, skillReadOnly: () => false, CCMODE: false, SMALL: null, tide: 'mid', first: false, SHOP: null, BEAMS: [], trial: null, FREE: { on: false, yaw: 0, pitch: 0 }, bladeState: { p: 0, dir: 0 },
    wPlay: (w, n) => { w.cur = n }, imp: (p) => (/act1_rescue/.test(p) ? Promise.resolve({ createRescue }) : /rescue_motion/.test(p) ? Promise.resolve(RM) : new Promise(() => {})),
    sideInit() {}, rcVersioned: (s) => s, vclamp: 0,
  }
  // 沒有列出來的名字一律給「什麼都不做」的替身：以後那幾段多用到別的東西，這份測試不必跟著改
  const none = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : none), apply: () => none, construct: () => none, set: () => true })
  const scope = new Proxy(env, { has: (_, k) => typeof k === 'string' && k !== 'arguments', get: (t, k) => (k === Symbol.unscopables ? undefined : k in t ? t[k] : k in win ? win[k] : k in globalThis ? globalThis[k] : none), set: (t, k, v) => { t[k] = v; return true } })
  const code = `with(scope){return (function(){
    var QST=null,QUI={update(){},chat(){return false}},qMk=null,qT=0,qTT=0,QLYNX=false,qMX=NaN,qMY=NaN,qWasCb=false,TUT=null,QCARD=null,camTZ=1.35,npcNear=null,intNear=null
    const qIsNpc=id=>NPCS.some(n=>n[0]===id),qNpcPos=id=>{const w=WALKERS.find(q=>q.n===id);if(w)return[w.X,w.Y];const n=NPCS.find(q=>q[0]===id);return n?[n[1],n[2]]:null}
    ${TALK.replace('function talkCam(dt){stepBeams(dt);SIGFX?.update(dt,scene.fog?.density);', 'function talkCam(dt){').replace(/function beam\(X[\s\S]*?\n(?=\/\/ 12-16 鏡頭轉場)/, '')}
    // 06 菱形依水門實際橋軸、護欄和坡腳選引導點。
    const ROUTES={${cut('sc1:{n:', '\n')}}
    ${cut('const PR=', '\n')}
    ${cut('const GATE_RAIL=', 'function gateDeck(')}
    ${WALK}
    ${LIGHT}
    ${QUEST.replaceAll('import(', 'imp(')}
    ${ACT2}
    let A2S=null,a2T=0;Object.assign(window.__demo,${LYNX})
    A1C=A
    const a2Step=dt=>{if(A2P.dim>0&&(A2P.dim-=dt)<=0)CUT.style.opacity=0;if(A2P.hold>0)A2P.hold-=dt;if((a2T+=dt)<.25)return;a2T=0;a2Sync(false);if(a2Leaving&&A2S)a2Actors(A2S.actors)}
    const a2Play=e=>{if(e.id==='a2GateLocked'||e.id==='a2WickDecided'&&e.flags?.a2Wick!=='confront')a2Dim()}
    return{a2Step,start(make){QST=window.__quest=make(qEvent);QST.sync();qRestore();RSC?.sync(QST.view())},questTick,talkCam,stepWalkers,castTick,sigSync,rsc:()=>RSC,cine:()=>CINE,talk:()=>TALKC,mark:()=>({m:qMk,x:qMX,y:qMY}),at:()=>({lumi:CASTAT.lumi.at,gavin:CASTAT.gavin.at}),letter:()=>!!A1LETTER?.visible}})()}`
  env.A = cast
  const api = new Function('scope', code)(scope)
  const Lk = new T.Vector3(), step = (dt = 1 / 20) => {
    if (frozen) return
    now += dt * 1000
    for (const t of timers.splice(0).sort((a, b) => a[0] - b[0])) t[0] <= now ? t[1]() : timers.push(t)
    api.rsc()?.restore()
    api.stepWalkers(dt)
    camera.position.copy(E(P.X - Math.sin(cam.yaw) * 5.7, P.Y - Math.cos(cam.yaw) * 5.7, 3.1)); camera.lookAt(E(P.X, P.Y, 1.35)); camera.updateMatrixWorld()
    api.talkCam(dt); camera.updateMatrixWorld()
    api.a2Step(dt)
    // 夜鉤猞倒下之後：照 combat.js 的重生規則（18 秒後、玩家離出生地 25 公尺外）
    for (const m of env.MOBS) if (m.sp === 'lynx' && m.cb.st === 'dead') { m.cb.t += dt; if (m.cb.t > 18 && !m.cb.noRespawn && Math.hypot(P.X - m.hx, P.Y - m.hy) > 25) { m.cb.st = 'roam'; m.cb.hp = 100; m.X = m.hx; m.Y = m.hy } }
    api.questTick(dt, now)
    win.RC_MODAL = !!q.view().dialog
  }
  let q
  api.start((onEvent) => (q = createQuestEngine(DATA, { key: 'k1', nextKey: 'k2', storage: store, onEvent })))
  win.RC_MODAL = !!q.view().dialog
  // 觀測台、燈、人物模型都比任務晚載好
  const load = () => { ACT1.obs = mesh(true); ACT1.obsB = mesh(false); (win.__act1.obsBroken)(!!q.view().flags?.obsBroken); WALKERS.push(person('lumi'), person('gavin')); for (const w of WALKERS) env.NPCMIX.push({ X: w.X, Y: w.Y, g: w.g }); api.sigSync(true) }
  if (late) env.setTimeout(load, late * 1000); else load()
  const run = async (sec) => { for (let i = 0; i < sec * 20; i++) { step(); if (i % 20 === 0) await null } }
  return { q, api, P, tab, CB, cam, camera, log, win, doc, inter, env, disk, step, run, look: Lk,
    async settle(sec) { await new Promise((r) => setTimeout(r, 0)); await run(sec) },
    // 看得到的東西，一項一項記下來
    see() {
      const v = q.view(), who = (n) => { const w = WALKERS.find((k) => k.n === n), R = api.rsc(), posed = w.held, b = posed && R.parts[n === 'gavin' ? 'gp' : 'lp']; return { 在哪: api.at()[n], 位置: [w.X, w.Y], 姿勢: posed ? (b.pos('Head').y < 0.65 ? '趴著' : b.at.Hips.y < 0.6 ? '跪著' : '站著') : (w.tilt && Math.abs(w.tilt.rotation.x) > 1 ? '躺平' : '站著'), 演出中: !!posed } }
      const k = api.talk(), t = k.t, dir = camera.getWorldDirection(new T.Vector3()), mk = api.mark(), R = api.rsc()
      return {
        任務: v.quest + '.' + v.step + '.' + v.count, 目標: v.objective, 露米: who('lumi'), 蓋文: who('gavin'),
        現場人物: Object.keys(A2ACT).sort().map((id) => id + '@' + A2ACT[id].mix.X + ',' + A2ACT[id].mix.Y),
        觀測台: ACT1.obsB.root.visible && !ACT1.obs.root.visible ? '斷了' : '完好', 斷木: R.st.log === 'none' ? '沒有' : R.st.log === 'rest' ? '壓著人' : '躺在地上', 斷木看得到: !!R.parts.log?.visible,
        信號燈: env.SIGL.v > 0, 第一盞: env.FARL.v > 0, 其他燈: env.PH.lamp.filter((l) => l.gl[0].visible).length,
        野獸: env.MOBS.filter((m) => m.solo && !m.hide).map((m) => m.solo), 夜鉤猞: env.MOBS.filter((m) => m.sp === 'lynx').map((m) => (m.hide ? '還沒出場' : m.cb.st === 'dead' ? '倒下了' : m.claim ? '任務中' : '在出生地走動'))[0], 地上的信: api.letter(),
        菱形: { 目標: mk.m?.target ?? null, 名牌: env.qLab.d.textContent, 顯示: env.qPin.visible, 位置: [mk.x, mk.y], 圖上: env.qPin.visible ? [env.qPin.position.x + 600, 550 - env.qPin.position.z] : null },
        互動: [...inter.keys()].filter((i) => i.startsWith('q:')).map((i) => i + ' ' + inter.get(i).join(' ')),
        對話: v.dialog ? [v.dialog.speaker, ...v.dialog.lines, ...v.dialog.choices] : null,
        鏡頭: v.dialog ? { 對著: t?.kind === 'npc' || t?.kind === 'obj' ? [t.X, t.Y] : t?.kind === 'shot' ? t.at : '沒有對象', 位置: camera.position.toArray(), 方向: dir.toArray() } : api.cine().t < api.cine().dur ? '過場還沒結束' : '跟著主角',
        鎖住操作: !!win.__a1Hold, 演出中: !!win.__a1Branch, 介面: [...doc.body.classList.s].filter((c) => c.startsWith('a1')).sort(),
      }
    } }
}

// 走到任務點旁邊（和真的玩家一樣站在互動距離內）
const STAND = { L2: [584, 346.5], a2Ledger: [614.05, 601.6], a2WickCase: [614.05, 601.6], a2Scratch: [629, 652.8], a2Caspar: [629.6, 652.6], lynxArea: [588, 346] }
const spot = (v) => { const m = v.marker; if (STAND[m.target]) return STAND[m.target]; if (m.on === 'enter') return [m.x + (m.radius ?? 3) + 5, m.y - 4]   // 走進圈裡就會往下一步，先站在圈外
  const n = cast.castOf(v)[m.target]; const [x, y] = n ? n.spots[0] : [m.x, m.y]; return [x + 1, y - 2] }
async function act(g, pick) {
  const v = g.q.view(), s = DATA.quests[v.quest].steps[v.step], t = DATA.targets[s.target], id = s.id ?? s.target
  if (s.on !== 'choice') assert.ok(s.on === 'enter' ? g.q.enter(t.x, t.y) : g.q[s.on](id), v.quest + '.' + v.step)
  for (let i = 0; g.q.view().dialog && g.q.view().step === v.step && i < 9; i++) { g.win.RC_MODAL = true; await g.run(0.3); const d = g.q.view().dialog; g.q.confirm(d.choices.length ? pick[v.quest + '.' + v.step] ?? 0 : undefined) }
  g.win.RC_MODAL = !!g.q.view().dialog
}
const near = (a, b, d) => Math.hypot(a[0] - b[0], a[1] - b[1]) <= d
function same(live, back, at) {
  for (const k of Object.keys(live)) {
    if (k === '露米' || k === '蓋文') {
      for (const j of ['在哪', '姿勢', '演出中']) assert.equal(back[k][j], live[k][j], `${at} ${k}的${j}`)
      // 平常在崗位附近走動的人只要在同一段路上；到了現場、照護廊的人要在同一個點
      assert.ok(near(back[k].位置, live[k].位置, live[k].在哪 === 'home' ? 12 : 0.1), `${at} ${k}在 ${back[k].位置.map(Math.round)}，沒有重新整理時在 ${live[k].位置.map(Math.round)}`)
    } else if (k === '菱形') {
      const { 位置: p, 圖上: q, ...x } = live[k], { 位置: r, 圖上: s, ...y } = back[k], walk = ['lumi', 'gavin'].includes(live[k].目標)
      assert.deepEqual(y, x, at + ' 菱形'); assert.ok(near(p, r, walk ? 12 : 0.1), at + ' 菱形位置'); if (q) assert.ok(near(q, s, 0.1), at + ' 菱形畫在哪')
    } else if (k === '鏡頭' && typeof live[k] === 'object') {
      assert.deepEqual(back[k].對著, live[k].對著, at + ' 鏡頭對著誰')
      assert.ok(Math.hypot(...back[k].位置.map((x, i) => x - live[k].位置[i])) < 0.3, at + ' 鏡頭位置'); assert.ok(back[k].方向.reduce((s, x, i) => s + x * live[k].方向[i], 0) > 0.999, at + ' 鏡頭方向')
    } else assert.deepEqual(back[k], live[k], `${at} ${k}`)
  }
}

for (const [reply, pick] of [['救人', { '04.3': 1 }], ['守燈', { '04.3': 0, '05.5': 1, '06.4': 1 }]]) {
  // 先把整條路走一遍，記下每一步的存檔、位置和看到的東西
  const steps = [], here = new Map()
  const ready = (async () => {
    const g = open(new Map(), [470, 243])
    await g.settle(2)
    while (g.q.view().quest < '07') {
      const v = g.q.view(), at = v.quest + '.' + v.step + (v.count ? '・做了 ' + v.count + ' 次' : '')
      ;[g.P.X, g.P.Y] = spot(v); g.cam.yaw = 0.4
      // 04 選完：演完、兩人走進城才記；其他步等人物換位置、鏡頭落定
      await g.run(at === '04.4' ? 75 : v.dialog ? 6 : 14)
      ;[g.P.X, g.P.Y] = spot(v); g.cam.yaw = 0.4
      await g.run(1.5)
      steps.push({ at, text: v.objective, disk: new Map(g.disk), tab: new Map(g.tab), pos: [g.P.X, g.P.Y], see: g.see() })
      if (v.marker?.target === 'lynxArea') { const m = g.env.MOBS.find((k) => k.sp === 'lynx'); m.cb.st = 'dead'; m.cb.hp = 0; m.cb.t = 0 }
      await act(g, pick)
      // 剛進到下一步、人還站在原地（演完、暗完再記）
      await g.run(g.q.view().quest === '04' && g.q.view().step === 4 ? 45 : g.q.view().dialog ? 6 : 10)
      { const w = g.q.view(); here.set(w.quest + '.' + w.step + (w.count ? '・做了 ' + w.count + ' 次' : ''), { disk: new Map(g.disk), tab: new Map(g.tab), pos: [g.P.X, g.P.Y], see: g.see() }) }
      assert.ok(steps.length < 60)
    }
  })()
  const names = ['01', '02', '03', '04', '05', '06'].flatMap((q) => DATA.quests[q].steps.flatMap((s, i) => Array.from({ length: s.count ?? 1 }, (_, c) => [q + '.' + i + (c ? '・做了 ' + c + ' 次' : ''), s.text])))
  names.forEach(([at, text], i) => test(`${reply}線・重新整理 ${at}「${text}」：看到的和沒有重新整理時一樣`, async () => {
    await ready
    const s = steps[i]
    assert.equal(s.at, at)
    assert.equal(s.see.鎖住操作, false, '走到這一步時操作在玩家手上')
    assert.notEqual(s.see.鏡頭, '過場還沒結束')
    // 剛進到這一步、還站在原地就重新整理
    if (here.has(at)) { const h = here.get(at), g = open(new Map(h.disk), h.pos, { tab: new Map(h.tab) }); await g.settle(4); same(h.see, g.see(), at + '（剛進到這一步，站在原地）') }
    // 兩種網路：模型馬上好、模型晚 2 秒（對話比人物先開）
    for (const late of [0, 2]) {
      const g = open(new Map(s.disk), s.pos, { late, tab: new Map(s.tab) })
      await g.settle(late + 4)
      same(s.see, g.see(), `${at}${late ? '（模型晚到）' : ''}`)
      assert.equal(g.api.rsc().st.then, null, '不會重演')
    }
  }))
  test(`${reply}線・每一步該有的東西：觀測台從抉擇起是斷的、信號燈裝好後亮、第一盞回光後亮、第二幕其他燈還沒亮`, async () => {
    await ready
    for (const s of steps) {
      const o = s.see, [q, n] = [s.at.slice(0, 2), s.at[3]]
      assert.equal(o.觀測台, q > '04' || (q === '04' && +n >= 3) ? '斷了' : '完好', s.at)
      assert.equal(o.信號燈, q > '04' || (q === '04' && +n >= 2), s.at); assert.equal(o.第一盞, q > '04' || (q === '04' && +n >= 3), s.at); assert.equal(o.其他燈, 0, s.at)
      assert.equal(o.斷木, q === '04' && +n === 3 ? '壓著人' : q === '04' && +n >= 4 ? '躺在地上' : '沒有', s.at)
      assert.equal(o.蓋文.姿勢, s.at === '04.3' ? '趴著' : '站著', s.at); assert.equal(o.露米.姿勢, s.at === '04.3' ? '跪著' : '站著', s.at)
      assert.equal(o.地上的信, s.at === '01.0', s.at)
      assert.deepEqual(o.野獸, s.at === '01.1' ? ['q-boar'] : ['02.1', '02.2'].includes(s.at) ? ['q-wolf'] : [], s.at)
    }
  })
}

test('抉擇對話開著、人卻不在現場（換裝置、位置沒存到）：直接接回現場，鏡頭看著要決定的事', async () => {
  const flags = { roadClear: true, letter: 'keep', mapNote: 'warning', obsBroken: true, injured: true, reply: 'partial', a2Warning: true, a2Chart: 'withhold', a2Service: true }
  for (const [quest, step, home, eye] of [['04', 3, [584, 346.5]], ['05', 5, [629.6, 652.6]], ['06', 4, [614.05, 601.6]], ['09', 4, [699.2, 652.9]]]) {
    const done = ['01', '02', '03', '04', '05', '06', '07', '08'].filter((x) => x < quest), disk = new Map([[quest > '04' ? 'k2' : 'k1', JSON.stringify({ version: 1, quest, step, count: 0, flags, completed: done })]])
    const g = open(disk, [470, 243], { late: 1 })
    await g.settle(5)
    assert.ok(near([g.P.X, g.P.Y], home, 0.1), quest + ' ' + g.P.X + ',' + g.P.Y)
    const s = g.see()
    assert.ok(s.對話 && s.鏡頭.對著 !== '沒有對象', quest)
    void eye
  }
})

test('抉擇的鏡頭：看著被壓住的蓋文和露米，兩人都在畫面上半，不被對話框擋住', async () => {
  const g = open(new Map([['k1', JSON.stringify({ version: 1, quest: '04', step: 3, count: 0, flags: { obsBroken: true }, completed: ['01', '02', '03'] })]]), [584, 346.5])
  await g.settle(4)
  g.camera.aspect = 16 / 9; g.camera.updateProjectionMatrix(); g.camera.updateMatrixWorld()
  const v = new T.Vector3()
  for (const [x, z, h] of [[0.68, 0.95, 0.45], [1, 1.6, 0.95], [0.4, 0, 0.35]]) { const [X, Y] = toWorld(x, z); v.copy(E(X, Y, h)).project(g.camera); assert.ok(Math.abs(v.x) < 0.75 && v.y > 0.02 && v.y < 0.85 && v.z < 1, `${x},${z} 在畫面 ${v.x.toFixed(2)},${v.y.toFixed(2)}`) }
  void VIEWS; void SITE
})

test('A 玩家觸發救人時，城裡 B 玩家看到的露米、蓋文照自己的進度走，跟沒有 A 的時候一模一樣', async () => {
  const rnd = Math.random
  Math.random = () => 0.5
  try {
    const run = async (withA) => {
      const b = open(new Map(), [583, 236]), path = []
      const a = withA ? open(new Map([['k1', JSON.stringify({ version: 1, quest: '04', step: 3, count: 0, flags: { obsBroken: true }, completed: ['01', '02', '03'] })]]), [584, 346.5]) : null
      await b.settle(1); await a?.settle(1)
      if (a) for (let i = 0; a.q.view().step === 3 && i < 9; i++) a.q.confirm(a.q.view().dialog.choices.length ? 1 : undefined)
      for (let i = 0; i < 400; i++) { a?.step(); b.step(); path.push(JSON.stringify([b.see().露米, b.see().蓋文])); if (i % 20 === 0) await null }
      return { path, a, b }
    }
    const one = await run(true), none = await run(false)
    assert.ok(one.a.see().夜鉤猞 === '任務中', 'A 真的演完了')
    assert.deepEqual(one.path, none.path)
    assert.equal(one.b.see().夜鉤猞, '還沒出場')
  } finally { Math.random = rnd }
  // 連線模組完全不碰這兩個人；夜鉤猞也不在同步名單裡
  for (const f of ['../../mp/mp.js', '../../mp/mobsync.mjs', '../../mp/room.js']) {
    let s
    try { s = readFileSync(url(f), 'utf8') } catch { continue }
    assert.doesNotMatch(s, /WALKERS|CASTAT|castOf|__rescue/, f)
  }
  assert.doesNotMatch(readFileSync(url('../../mp/mobsync.mjs'), 'utf8'), /'lynx'/)
})

test('對圖的紙不管視窗多大都放得下：左邊或上方挑放得大的，離邊與對話框都留空隙', async () => {
  const { layoutChart } = await import('./lamp_chart.mjs')
  // 對話框：寬 660（或 94%）、離底 6%，高約 170～250
  for (const [w, h] of [[1280, 720], [1366, 768], [1440, 900], [1440, 1080], [1280, 960], [1280, 1024], [1200, 1000], [1024, 768], [1600, 900], [1920, 1080], [2560, 1440], [900, 700]])
    for (const dh of [170, 250]) {
      const W = Math.min(660, w * 0.94), d = { left: (w - W) / 2, top: h * 0.94 - dh }, l = layoutChart(w, h, d), pw = l.h * (244 / 366) + 28, ph = l.h + 22, at = [w, h, dh, JSON.stringify(l)].join(' ')
      assert.ok(l.x >= 10 && l.y >= 10 && l.x + pw <= w - 10 && l.y + ph <= h - 10, at)
      assert.ok(l.x + pw <= d.left - 10 || l.y + ph <= d.top - 10, at)
      assert.ok(l.h >= 300, '字看得清楚 ' + at)
    }
})

const AT43 = () => new Map([['k1', JSON.stringify({ version: 1, quest: '04', step: 3, count: 0, flags: { obsBroken: true }, completed: ['01', '02', '03'] })]])
for (const [reply, pick] of [['救人', 1], ['守燈', 0]])
  test(`${reply}：演到任何一刻重新整理，都直接接到打夜鉤猞——不重演、不鎖操作、兩人在照護廊、斷木躺在地上`, async () => {
    const shot = async (sec) => {
      const g = open(AT43(), [584, 346.5]); await g.settle(1)
      for (let i = 0; g.q.view().step === 3 && i < 9; i++) g.q.confirm(g.q.view().dialog.choices.length ? pick : undefined)
      await g.run(sec)
      const b = open(new Map(g.disk), [g.P.X, g.P.Y], { late: sec % 2 ? 2 : 0, tab: new Map(g.tab) }); await b.settle(5)
      const s = b.see(); assert.equal(b.api.rsc().st.then, null); return s
    }
    const want = await shot(0.1)
    assert.ok(want.任務.startsWith('04.4') && want.露米.在哪 === 'ward' && want.蓋文.在哪 === 'ward' && want.斷木 === '躺在地上' && want.夜鉤猞 === '任務中' && !want.鎖住操作 && !want.演出中 && want.鏡頭 === '跟著主角', JSON.stringify(want))
    for (const sec of [0.5, 1, 2, 3, 4.5, 6, 9, 13]) { const s = await shot(sec); for (const k of ['任務', '觀測台', '斷木', '夜鉤猞', '鎖住操作', '演出中', '鏡頭', '介面', '露米', '蓋文']) assert.deepEqual(s[k], want[k], `演到 ${sec} 秒 ${k}`) }
  })

test('模型還在載入就再按一次重新整理：最後看到的一樣', async () => {
  for (const cutAt of [0.1, 0.6, 1.5, 2.1]) {
    const disk = AT43(), tab = new Map(), once = open(new Map(disk), [584, 346.5]); await once.settle(6)
    const half = open(disk, [584, 346.5], { late: 2, tab }); await half.settle(cutAt)
    const g = open(disk, [584, 346.5], { late: 2, tab }); await g.settle(8)
    same(once.see(), g.see(), '載入 ' + cutAt + ' 秒時重新整理')
  }
})

test('02 離城就指向露米可站的位置；超距按鍵只強調名牌，不搶互動', () => {
  const v = { quest: '02', step: 0 }, spots = cast.castOf(v).lumi.spots
  const w = { n: 'lumi', X: 583.6, Y: 231.4 }, P = { X: 421.24, Y: 250.32 }
  const CASTAT = { lumi: { at: 'home' } }, INTER = [], log = []
  const env = {
    WALKERS: [w], NPCS: [['lumi', w.X, w.Y]], P, CASTAT, INTER, CB: {},
    A1C: cast, QST: { view: () => v }, qMk: { target: 'lumi', on: 'talk' },
    qLab: { d: { animate: (_, o) => log.push(o.duration) && { cancel() {} } } },
    window: { dispatchEvent: e => log.push(e.type) }, walkTop: () => 0,
    blocked: x => x === spots[0][0], ropeNear: null, useRope() {},
  }
  const api = Function(...Object.keys(env), `
    let npcNear,intNear
    ${cut('function qIsNpc(', 'const TIDE_NM=')}
    ${cut('function qReach(', 'function qMarker(')}
    ${cut('function findNear()', 'window.__demo.useE=')}
    return {lumiGuide,press(){findNear();useE()}}
  `)(...Object.values(env))
  assert.deepEqual(api.lumiGuide(), spots[1])
  CASTAT.lumi.at = 'mailbox'
  ;[w.X, w.Y] = spots[0]
  assert.deepEqual(api.lumiGuide(), spots[0])
  api.press()
  assert.deepEqual(log, [850])
  INTER.push({ X: P.X, Y: P.Y, id: 'mail', r: 2 })
  api.press()
  INTER.pop()
  v.quest = '03'
  api.press()
  v.quest = '02'
  P.X = w.X - 2.61
  P.Y = w.Y
  api.press()
  P.X += .02
  api.press()
  assert.deepEqual(log, [850, 'rc:interact', 850, 'rc:talk'])
})

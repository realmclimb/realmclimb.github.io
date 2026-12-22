// 12-22 製作人試玩回饋：04 二選一之後「應該先結束動畫才出現夜鉤猞、露米應該扶蓋文走回城內」。
// 直接拿 index.html 裡站位與演出那一段原始碼，在 node 逐格跑：人沒到身邊不會自己起來、兩人走出 12 公尺夜鉤猞才出場、
// 走到看不見才收到照護廊；兩個玩家各自一份，A 觸發時 B 看到的露米一步都不動，也沒有任何東西送上網路。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as cast from './act1_cast.mjs'
import * as THREE from 'three'
const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const cut = (a, b) => { const i = HTML.indexOf(a), j = HTML.indexOf(b, i); assert.ok(i > 0 && j > i, a); return HTML.slice(i, j) }
const SRC = cut('let A1C=null;const CASTAT=', '// 任務野獸：走到那一步才在路上出現')
// 任務野獸、地上的信、菱形導引、每格的任務更新（讀檔後的擺位就是從這裡進去）
const REST = cut('const soloMob=id=>', '// 12-22 第一幕結尾卡') + cut('// 地上的信（暫代', '// 長路中段的一句話') + cut('const QGO=', '// ===================== 12-21 第二幕〈七燈舊渡〉')
const WALK = HTML.slice(HTML.indexOf('function stepWalkers(dt){'), HTML.indexOf('let NPCC=null;'))
const HOME = { lumi: [[583.6, 231.4, 5], [577.6, 234.2, 0]], gavin: [[504.6, 253.4, 7], [505.6, 250.2, 0]] }

function person(n) {
  const g = new THREE.Group(), root = new THREE.Group()
  const bone = (name, parent, y) => { const b = new THREE.Bone(); b.name = 'mixamorig' + name; b.position.set(...y); parent.add(b); return b }
  const hips = bone('Hips', root, [0, 0.9, 0]), sp = bone('Spine', hips, [0, 0.15, 0]), s1 = bone('Spine1', sp, [0, 0.15, 0]), s2 = bone('Spine2', s1, [0, 0.15, 0])
  for (const [s, x] of [['Left', 1], ['Right', -1]]) bone(s + 'Hand', bone(s + 'ForeArm', bone(s + 'Arm', s2, [0.2 * x, 0.1, 0]), [0.28 * x, 0, 0]), [0.26 * x, 0, 0])
  g.add(root)
  const [X, Y] = HOME[n][0], act = { time: 0, getClip: () => ({ duration: 1.8 }) }
  return { n, g, X, Y, y: 0, rot: 0, i: 0, st: 'wait', t: 3, v: 0, cur: 'Idle', acts: { Walking_A: act }, m: {}, R: { sp: 1, pts: HOME[n] } }
}
// 一個玩家的畫面：自己的任務進度、自己的露米和蓋文、自己的夜鉤猞
function client(quest, step, at, { wall = false, flags = {}, marker = null, absent = false } = {}) {
  const v = { quest, step, flags, completed: [] }
  const log = { cine: 0, toast: [], net: 0, lynx: 0 }
  const node = () => ({ style: {}, append() {}, classList: { add() {}, remove() {} } })
  const mob = (solo, sp) => ({ solo, sp, hide: true, X: 0, Y: 0, y: 0, g: { visible: false }, cb: { st: 'roam', hp: 100, max: 100, idle: 'idle', t: 0 } })
  const env = {
    MOBS: [mob('q-boar', 'boar'), mob('q-wolf', 'wolf')], marker,
    THREE, A: cast, v, log, P: { X: at[0], Y: at[1], y: 0, head: 0 }, WALKERS: absent ? [] : [person('lumi'), person('gavin')], CB: { dead: false }, cam: { yaw: 0 }, keys: {},
    CINE: { t: 9, dur: 0, X: 0, Y: 0, start: 0 }, document: { createElement: node, body: node(), head: node() }, window: { RC_DEV: true, RC_AUDIO: { play() {} }, RCMP: { send() { log.net++ } } },
    toast: (t) => log.toast.push(t), wall, seen: { on: true },
  }
  const make = new Function('env', `const{THREE,A,v,log,P,WALKERS,CB,cam,keys,CINE,document,window,toast,wall,seen,MOBS,marker}=env
    const E=(X,Y,h=0)=>new THREE.Vector3(X-600,h,550-Y),SS=(a,b,x)=>{let t=(x-a)/(b-a);t=t<0?0:t>1?1:t;return t*t*(3-2*t)},walkTop=()=>0,blocked=()=>false,solidAt=()=>false
    const v3=new THREE.Vector3(),camera=new THREE.PerspectiveCamera(),TALKC={t:null},FARL=null,SIGL=null,qPin={visible:true},qLab={},heroRoot=new THREE.Group(),hero=heroRoot,heroActs={},hHold=()=>{}
    const cine=(X,Y,z,dur,from)=>{log.cine++;Object.assign(CINE,{X,Y,z,dur,from,t:0})},teleport=(x,y)=>{P.X=x;P.Y=y}
    const wPlay=(w,n)=>{w.cur=n},QST={view:()=>v}
    const qMk=marker?{...marker}:null,scene={add(){}},mobSpot=(x,y)=>[x,y],mobSupport=()=>0,gridH=()=>0,mobAnim=()=>{},tutGate=()=>{},a2Tick=()=>{},learnTick=()=>{},wayTick=()=>{},inCombat=()=>false,qIsNpc=()=>true,QINT={},QUI={update(){}},qNpcPos=n=>{const w=WALKERS.find(q=>q.n===n);return w?[w.X,w.Y]:null}
    let qT=0,qTT=0,qMX=0,qMY=0,qWasCb=false;const seeTick=dt=>questTick(dt,0);QST.enter=()=>{}
    ${WALK}
    ${SRC.replace('function castSeen(X,Y,y){', 'function castSeen(X,Y,y){return seen.on;')}
    ${REST}
    A1C=A;qPin.position=new THREE.Vector3();qPin.rotation={};qPin.scale=new THREE.Vector3();qPin.material={}
    return{seeTick,letter:()=>!!A1LETTER?.visible,qAt:()=>[qMX,qMY],castTick,branchStart,stepWalkers,LEAVE,CASTAT,get branch(){return BRANCH},
     tick(dt){CINE.t+=dt;if(keys.KeyW&&!wall){P.X+=Math.sin(cam.yaw)*10*dt;P.Y+=Math.cos(cam.yaw)*10*dt}stepWalkers(dt);branchTick(dt)}}`)
  const api = make(env)
  let q = 0
  return Object.assign(api, env, {
    // lynx＝夜鉤猞出場那一刻
    choose(reply) { v.step = 4; v.flags.reply = reply; api.branchStart(reply, () => { log.lynx = this.time }) },
    time: 0,
    step(dt = 1 / 30) { this.time += dt; this.tick(dt); if ((q += dt) >= 0.25) { q = 0; api.castTick() } },
    who: (n) => env.WALKERS.find((w) => w.n === n),
  })
}
const setup = (at, opt) => {
  const c = client('04', 2, at, opt)
  c.castTick()
  c.v.step = 3
  c.castTick({ quest: '04', step: 3 })
  assert.equal(c.CASTAT.gavin.at, 'fallen')
  return c
}

for (const [reply, at, opt, name] of [['partial', [584, 346.5], {}, '救人'], ['partial', [588.6, 351.6], { wall: true }, '救人・路被擋住'], ['clear', [584, 346.5], {}, '守燈']])
  test(`${name}：拉起來 → 兩人走出 12 公尺 → 夜鉤猞才出場 → 看不見才收走`, () => {
    const c = setup(at, opt), g = c.who('gavin'), l = c.who('lumi'), from = [g.X, g.Y]
    c.choose(reply)
    let up = 0, near = 99, lead = 0
    while (!c.log.lynx && c.time < 25) {
      const before = g.tilt.rotation.x
      c.step()
      const helper = reply === 'partial' ? c.P : l
      if (g.tilt.rotation.x > before + 1e-4 && c.branch?.ph === 'lift') { up ||= c.time; near = Math.min(near, Math.hypot(helper.X - g.X, helper.Y - g.Y)) }
      if (!c.log.lynx) assert.ok(c.window.__a1Branch, '演出期間不跳提示')
      if (c.branch?.ph === 'leave' && g.v > 0.5) lead += Math.hypot(l.X - 575, l.Y - 306) < Math.hypot(g.X - 575, g.Y - 306) ? 1 : -1
    }
    // 從兩人起步到夜鉤猞出場，每一段空檔都有提示
    assert.ok(c.log.toast.some((t) => /回頭喊/.test(t)) && c.log.toast.some((t) => /低吼/.test(t)))
    assert.ok(up > 0, '有扶起來')
    assert.ok(near < 1.3 && near > 0.2, '扶的時候人就在旁邊 ' + near)
    assert.ok(c.log.lynx > up + 5, '扶完還要走一段')
    assert.ok(c.log.lynx < 16, '不能讓玩家空等太久 ' + c.log.lynx)
    assert.ok(Math.hypot(g.X - from[0], g.Y - from[1]) >= 12, '走出 12 公尺')
    assert.ok(lead > 0, '露米走在前面')
    assert.equal(g.cur, 'Walking_A')
    assert.ok(Math.abs(g.tilt.rotation.x) < 0.2, '蓋文是站著走的')
    assert.equal(c.window.__a1Branch, false)
    assert.equal(!!c.keys.KeyW, false, '操作交還給玩家')
    // 開打後還看得到就繼續走，不會憑空消失
    const at0 = [g.X, g.Y]
    for (let i = 0; i < 30; i++) c.step()
    assert.equal(c.CASTAT.gavin.at, 'leave')
    assert.ok(Math.hypot(g.X - at0[0], g.Y - at0[1]) > 1)
    // 畫面外、離玩家夠遠 → 收到照護廊，第 5、6 步都在那裡等
    c.seen.on = false
    for (let i = 0; i < 900 && c.CASTAT.gavin.at !== 'ward'; i++) c.step()
    for (let i = 0; i < 30; i++) c.step()
    for (const n of ['gavin', 'lumi']) {
      assert.equal(c.CASTAT[n].at, 'ward')
      assert.ok(Math.hypot(c.who(n).X - 515.3, c.who(n).Y - 215.9) < 8, n + ' 在藥草屋')
    }
    assert.equal(g.tilt.rotation.x, 0)
    assert.equal(c.log.net, 0)
  })

test('A 玩家觸發時，城裡 B 玩家看到的露米、蓋文照自己的進度走，跟沒有 A 的時候一模一樣', () => {
  const rnd = Math.random
  Math.random = () => 0.5
  try {
    const run = (withA) => {
      const b = client('02', 1, [583, 236]), alone = client('01', 0, [583, 236])
      const a = withA ? setup([584, 346.5]) : null
      a?.choose('partial')
      const path = []
      for (let i = 0; i < 600; i++) {
        a?.step(); b.step(); alone.step()
        path.push([b, alone].flatMap((c) => ['lumi', 'gavin'].map((n) => c.who(n)).flatMap((w) => [w.X, w.Y, w.cur])))
      }
      return { path, a, b, alone }
    }
    const one = run(true), none = run(false)
    assert.ok(one.a.log.lynx > 0, 'A 真的演完了')
    assert.deepEqual(one.path, none.path)
    assert.equal(one.alone.CASTAT.lumi.at, 'home')
    assert.ok(Math.hypot(one.alone.who('lumi').X - 583.6, one.alone.who('lumi').Y - 231.4) < 12, 'B 的露米還在郵管站')
    assert.equal(one.a.log.net, 0)
  } finally { Math.random = rnd }
  // 連線模組完全不碰這兩個人；夜鉤猞也不在同步名單裡
  for (const f of ['../../mp/mp.js', '../../mp/mobsync.mjs', '../../mp/room.js']) {
    let s
    try { s = readFileSync(new URL(f, import.meta.url), 'utf8') } catch { continue }
    assert.doesNotMatch(s, /WALKERS|CASTAT|BRANCH|castOf/, f)
  }
  assert.doesNotMatch(readFileSync(new URL('../../mp/mobsync.mjs', import.meta.url), 'utf8'), /'lynx'/)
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

test('救人段的動作只有一個入口：換成整套動作時只改 rescuePose 與 RESCUE', () => {
  const tick = SRC.slice(SRC.indexOf('function branchTick('), SRC.indexOf('// 側面鏡頭'))
  assert.doesNotMatch(tick, /\.tilt\.|castPose|hHold|armTo|bend\(|rescueHands/)
  assert.equal(SRC.match(/hHold\(/g).length, 1)
  assert.equal(SRC.match(/rescueHands\(/g).length, 3)
})

// ---- 12-23：每一步重新整理之後，現場的人、任務野獸、地上的信、鏡頭都要對 ----
const ACT1 = JSON.parse(readFileSync(new URL('./quests_act1.json', import.meta.url))), ACT2 = JSON.parse(readFileSync(new URL('./quests_act2.json', import.meta.url)))
const { scene: scene2 } = await import('./act2.mjs')
const HOMES = { lumi: [583.6, 231.4], gavin: [504.6, 253.4] }, BOX = [420, 250], CAPE = [585, 350], WARD = [518, 216]
// 任務.步 → [露米在哪、蓋文在哪、任務野獸、地上有信、第二幕現場人物]
const SEE = {
  '01.0': [HOMES.lumi, HOMES.gavin, null, true], '01.1': [HOMES.lumi, HOMES.gavin, 'q-boar', false],
  ...Object.fromEntries([2, 3, 4, 5, 6].map((s) => ['01.' + s, [HOMES.lumi, HOMES.gavin, null, false]])),
  '02.0': [BOX, HOMES.gavin, null, false], '02.1': [BOX, HOMES.gavin, 'q-wolf', false], '02.2': [BOX, HOMES.gavin, 'q-wolf', false], '02.3': [BOX, HOMES.gavin, null, false],
  '02.4': [BOX, BOX, null, false], '02.5': [BOX, BOX, null, false],
  ...Object.fromEntries([0, 1, 2, 3, 4].map((s) => ['03.' + s, [HOMES.lumi, HOMES.gavin, null, false]])),
  ...Object.fromEntries([0, 1, 2, 3].map((s) => ['04.' + s, [CAPE, CAPE, null, false]])), ...Object.fromEntries([4, 5, 6].map((s) => ['04.' + s, [WARD, WARD, null, false]])),
  ...Object.fromEntries([0, 1, 2, 3].map((s) => ['05.' + s, [HOMES.lumi, HOMES.gavin, null, false, []]])), '05.4': [HOMES.lumi, HOMES.gavin, null, false, ['caspar']], '05.5': [HOMES.lumi, HOMES.gavin, null, false, ['caspar']],
  '06.0': [HOMES.lumi, HOMES.gavin, null, false, ['edmund']], ...Object.fromEntries([1, 2, 3].map((s) => ['06.' + s, [HOMES.lumi, HOMES.gavin, null, false, []]])),
  '06.4': [HOMES.lumi, HOMES.gavin, null, false, ['warden']], '06.5': [HOMES.lumi, HOMES.gavin, null, false, ['warden']],
}
for (const [quest, q] of [...['01', '02', '03', '04'].map((k) => [k, ACT1.quests[k]]), ...['05', '06'].map((k) => [k, ACT2.quests[k]])])
  q.steps.forEach((st, step) => test(`重新整理 ${quest} 第 ${step} 步「${st.text}」：人、野獸、信、鏡頭都在該在的地方`, () => {
    const want = SEE[quest + '.' + step]
    assert.ok(want, '每一步都要列')
    const tg = (quest < '05' ? ACT1 : ACT2).targets[st.target], marker = { ...tg, target: st.target, on: st.on, id: st.id ?? st.target, radius: tg.radius ?? 3 }
    // 兩種回來的地方：人還在任務點旁邊、從城外（換裝置）回來。抉擇步驟一載入對話就開著；人物模型晚 3 秒才載好
    for (const at of [[tg.x + 1, tg.y - 2], [470, 243]]) {
      const c = client(quest, step, at, { marker, absent: true, flags: { obsBroken: quest > '04' || (quest === '04' && step > 2), a2Wick: 'confront' } })
      c.window.RC_MODAL = st.on === 'choice'
      for (let i = 0; i < 90; i++) c.seeTick(1 / 30)
      c.WALKERS.push(person('lumi'), person('gavin'))
      const cam = c.log.cine, yaw = c.cam.yaw
      for (let i = 0; i < 60; i++) c.seeTick(1 / 30)
      ;['lumi', 'gavin'].forEach((n, k) => {
        const w = c.who(n), d = Math.hypot(w.X - want[k][0], w.Y - want[k][1])
        assert.ok(d < 11, `${n} 應該在 ${want[k]}，結果在 ${w.X.toFixed(0)},${w.Y.toFixed(0)}`)
      })
      assert.deepEqual(c.MOBS.filter((m) => !m.hide).map((m) => m.solo), want[2] ? [want[2]] : [], '任務野獸')
      assert.equal(c.letter(), want[3], '地上的信')
      // 蓋文只有 04 抉擇那一步是躺著的
      assert.equal(!!c.who('gavin').tilt && c.who('gavin').tilt.rotation.x < -1, quest === '04' && step === 3)
      assert.equal(c.log.cine, cam, '讀檔不重播轉鏡頭')
      assert.equal(c.cam.yaw, yaw)
      assert.ok(!c.branch && !c.window.__a1Branch && c.log.lynx === 0)
      if (want[4]) assert.deepEqual(scene2(c.v).actors.map((a) => a.id), want[4])
      // 菱形指的就是這一步的目標（會走動的人指本人）
      assert.ok(c.qAt().every(Number.isFinite))
    }
  }))

for (const reply of ['partial', 'clear'])
  for (const [name, late, at] of [['人都載好了', false, [584, 346.5]], ['模型還沒載好就選了', true, [584, 346.5]], ['換裝置回來，人在城外', false, [470, 243]]])
    test(`04 抉擇時重新整理（${name}）→ 選${reply === 'partial' ? '救人' : '守燈'}：整段照演`, () => {
      const c = client('04', 3, at, { absent: true, marker: { ...ACT1.targets.L2, target: 'L2', on: 'choice', id: 'L2' } })
      c.window.RC_MODAL = true
      const both = () => c.WALKERS.push(person('lumi'), person('gavin'))
      if (!late) both()
      for (let i = 0; i < 40; i++) c.seeTick(1 / 30)
      if (!late) assert.equal(c.CASTAT.gavin.at, 'fallen')
      c.window.RC_MODAL = false
      c.choose(reply)
      if (late) { for (let i = 0; i < 90; i++) c.step(); assert.equal(c.log.lynx, 0); both() }
      let lifted = false, down = false
      while (!c.log.lynx && c.time < 30) { c.step(); down ||= c.who('gavin').tilt?.rotation.x < -1; lifted ||= c.branch?.ph === 'lift' }
      assert.ok(down && lifted, '看得到他躺著、被扶起來')
      assert.ok(c.log.lynx > 5)
      assert.ok(Math.hypot(c.who('gavin').X - 579.6, c.who('gavin').Y - 349.8) >= 11.5)
      assert.ok(Math.hypot(c.P.X - 580, c.P.Y - 350) < 20, '主角在現場')
    })

test('04 演到一半倒下：兩人照樣離場；第 4 步重新整理或離開再回來，兩人都不會回到戰場', () => {
  const c = setup([584, 346.5])
  c.choose('partial')
  while (c.branch?.ph !== 'lift') c.step()
  c.CB.dead = true
  c.step()
  assert.ok(c.log.lynx > 0)
  assert.equal(c.branch, null)
  c.CB.dead = false
  Object.assign(c.P, { X: 538, Y: 340 }) // 岬下的安全重生點
  c.seen.on = false
  for (let i = 0; i < 1200; i++) c.step()
  assert.equal(c.CASTAT.gavin.at, 'ward')
  // 離開城北一大圈再回來
  for (const [x, y] of [[470, 243], [300, 200], [590, 345]]) { Object.assign(c.P, { X: x, Y: y }); for (let i = 0; i < 300; i++) c.step() }
  for (const n of ['lumi', 'gavin']) assert.ok(Math.hypot(c.who(n).X - WARD[0], c.who(n).Y - WARD[1]) < 8)
})

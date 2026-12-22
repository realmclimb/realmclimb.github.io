// 12-22 製作人試玩回饋：04 二選一之後「應該先結束動畫才出現夜鉤猞、露米應該扶蓋文走回城內」。
// 直接拿 index.html 裡站位與演出那一段原始碼，在 node 逐格跑：人沒到身邊不會自己起來、兩人走出 12 公尺夜鉤猞才出場、
// 走到看不見才收到照護廊；兩個玩家各自一份，A 觸發時 B 看到的露米一步都不動，也沒有任何東西送上網路。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as cast from './act1_cast.mjs'
import * as THREE from 'three'
const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
const SRC = HTML.slice(HTML.indexOf('let A1C=null;const CASTAT='), HTML.indexOf('// 任務野獸：走到那一步才在路上出現'))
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
function client(quest, step, at, { wall = false } = {}) {
  const v = { quest, step, flags: {}, completed: [] }
  const log = { cine: 0, toast: [], net: 0, lynx: 0 }
  const node = () => ({ style: {}, append() {}, classList: { add() {}, remove() {} } })
  const env = {
    THREE, A: cast, v, log, P: { X: at[0], Y: at[1], y: 0, head: 0 }, WALKERS: [person('lumi'), person('gavin')], CB: { dead: false }, cam: { yaw: 0 }, keys: {},
    CINE: { t: 9, dur: 0, X: 0, Y: 0, start: 0 }, document: { createElement: node, body: node(), head: node() }, window: { RC_AUDIO: { play() {} }, RCMP: { send() { log.net++ } } },
    toast: (t) => log.toast.push(t), wall, seen: { on: true },
  }
  const make = new Function('env', `const{THREE,A,v,log,P,WALKERS,CB,cam,keys,CINE,document,window,toast,wall,seen}=env
    const E=(X,Y,h=0)=>new THREE.Vector3(X-600,h,550-Y),SS=(a,b,x)=>{let t=(x-a)/(b-a);t=t<0?0:t>1?1:t;return t*t*(3-2*t)},walkTop=()=>0,blocked=()=>false,solidAt=()=>false
    const v3=new THREE.Vector3(),camera=null,TALKC={t:null},FARL=null,SIGL=null,qPin={visible:true},qLab={},heroRoot=WALKERS[0].g.clone(),hero=heroRoot,heroActs={},hHold=()=>{}
    const cine=(X,Y,z,dur,from)=>{log.cine++;Object.assign(CINE,{X,Y,z,dur,from,t:0})},teleport=(x,y)=>{P.X=x;P.Y=y}
    const wPlay=(w,n)=>{w.cur=n},QST={view:()=>v}
    ${WALK}
    ${SRC.replace('function castSeen(X,Y,y){', 'function castSeen(X,Y,y){return seen.on;')}
    A1C=A
    return{castTick,branchStart,stepWalkers,LEAVE,CASTAT,get branch(){return BRANCH},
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

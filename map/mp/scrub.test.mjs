import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

// 12-18：其他玩家逐格對時的攻擊片段，在相鄰兩筆之間內插片段時間，不再每秒 10 格跳動
test('遠端攻擊片段（ts=0）依畫面時間內插，下一筆未到時依速度補最多 0.15 秒', () => {
  const src = readFileSync(new URL('./mp.js', import.meta.url), 'utf8')
  const a = src.indexOf('function animTick('),
    b = src.indexOf('function push(')
  const played = []
  const ctx = {
    AQ: 8,
    INTERP_MS: 150,
    Math,
    playAnim: (r, restart) => {
      played.push(restart)
      r.cur.time = r.anim.t
    },
  }
  const { animTick } = runInNewContext(src.slice(a, b) + ';({animTick})', ctx)
  const act = { time: 0, getClip: () => ({ duration: 0.8 }) }
  const r = {
    cur: act,
    anim: { n: 'A', t: 0, ts: 0, rs: 3, at: 1000, once: 1 },
    aq: {
      blade: new Int16Array(8),
      n: new Array(8).fill(''),
      t: new Float64Array(8),
      ts: new Float64Array(8),
      once: new Uint8Array(8),
      rs: new Int32Array(8),
      at: new Float64Array(8),
      h: 0,
      cnt: 0,
    },
  }
  const add = (t, at) => {
    const q = r.aq,
      i = (q.h + q.cnt) % 8
    q.n[i] = 'A'
    q.t[i] = t
    q.ts[i] = 0
    q.rs[i] = 3
    q.at[i] = at
    q.once[i] = 1
    q.cnt++
  }
  add(0.1, 1100)
  add(0.2, 1200)
  animTick(r, 1150 + 150) // 畫面時間 1150：介於 1100（0.1）與 1200（0.2）之間
  assert.ok(Math.abs(act.time - 0.15) < 1e-9, String(act.time))
  animTick(r, 1250 + 150) // 1250：最後一筆已套用（0.2），之後沒有新筆 → 依速度 1 秒／秒補 0.05
  assert.ok(Math.abs(act.time - 0.25) < 1e-9, String(act.time))
  animTick(r, 1600 + 150) // 補最多 0.15 秒
  assert.ok(Math.abs(act.time - 0.35) < 1e-9, String(act.time))
})

const src = readFileSync(new URL('./mp.js', import.meta.url), 'utf8')
function remote() {
  const ctx = {
    AQ: 8,
    INTERP_MS: 150,
    Math,
    playAnim(r) {
      r.cur.time = r.anim.t
    },
  }
  const { animTick } = runInNewContext(
    src.slice(src.indexOf('function animTick('), src.indexOf('function push(')) + ';({animTick})',
    ctx,
  )
  const q = { n: [], t: [], ts: [], at: [], blade: [], once: [], rs: [], h: 0, cnt: 0 }
  const r = { aq: q, cur: { time: 0, getClip: () => ({ duration: 1 }) }, anim: { rs: -1 } }
  function add(at, t, rs = 0, n = 'MH_A1', ts = 0) {
    const j = (q.h + q.cnt++) % 8
    q.n[j] = n
    q.rs[j] = rs
    q.ts[j] = ts
    q.at[j] = at
    q.t[j] = t
    q.once[j] = 1
  }
  return {
    add,
    frame(at) {
      animTick(r, at + 150)
      return r.cur.time
    },
  }
}

test('外推後的慢封包不倒帶，同值封包停住，同幀連到的封包不暴衝', () => {
  const { add, frame } = remote()
  add(1000, 0.05)
  add(1100, 0.25)
  assert.ok(Math.abs(frame(1130) - 0.31) < 1e-6)
  add(1300, 0.32)
  assert.equal(frame(1140), 0.3125)
  assert.equal(frame(1300), 0.32)
  add(1400, 0.38)
  add(1500, 0.38)
  assert.equal(frame(1450), 0.38)
  add(1501, 0.79)
  add(1502, 0.85)
  frame(1499)
  assert.ok(frame(1515) <= 0.428001)
  assert.equal(frame(1900), 0.999)
})

test('重播序號、片段切換及離開對時都不繼承上一刀的顯示時間', () => {
  const { add, frame } = remote()
  add(1000, 0.7, 999)
  add(1100, 0.02, 0)
  assert.equal(frame(1099), 0.7)
  assert.equal(frame(1100), 0.02)
  add(1200, 0.6)
  frame(1200)
  add(1300, 0.01, 0, 'MH_A2')
  assert.equal(frame(1300), 0.01)
  add(1400, 0.33, 0, 'MH_A2', 1)
  frame(1400)
  add(1500, 0, 0, 'MH_A2')
  assert.equal(frame(1500), 0)
})

test('收招後唯一的待機更新即使遺失，安靜時仍補一次且不持續重送', () => {
  const sent = []
  const act = { time: 0.2, timeScale: 0, enabled: true, loop: 1 }
  const H = {
    P: { X: 0, Y: 0, y: 0 },
    hero: { rotation: { y: 0 } },
    heroCur: 'MH_A1',
    heroActs: { MH_A1: act },
    THREE: { LoopOnce: 1 },
  }
  const ctx = { H, SEND_MS: 100, connected: true, room: { presence: (p) => sent.push(p.s.slice()) } }
  const send = runInNewContext(
    src.slice(src.indexOf('const SVEC ='), src.indexOf('/* ============================== 其他玩家')) + ';sendTick',
    ctx,
  )
  send(0.1)
  H.heroCur = 'Sword_Idle'
  const idle = (H.heroActs.Sword_Idle = { time: 0, timeScale: 1, enabled: true, loop: 2 })
  for (let i = 0; i < 100; i++) {
    idle.time = i * 0.1
    send(0.1)
  }
  assert.deepEqual(
    sent.map((s) => s[4]),
    ['MH_A1', 'Sword_Idle', 'Sword_Idle'],
  )
  assert.equal(sent[2][5], 0.3)
})

test('重連的第一份姿勢採用目前位置，角色未就緒時也不沿用舊座標', () => {
  const state = {}
  const H = { P:{X:578.3,Y:349,y:0},hero:{rotation:{y:0}},heroCur:'Idle',heroActs:{} }
  const ctx = {
    H, SEND_MS:100, connected:false, hudUpd(){}, idSync(){}, ptOffline(){}, outbox:new Map(),
    room:{presence:p=>Object.assign(state,structuredClone(p))},
  }
  const {syncConnection,sendTick}=runInNewContext(
    src.slice(src.indexOf('const SVEC ='),src.indexOf('/* ============================== 其他玩家'))+
      ';({syncConnection,sendTick})',ctx)
  syncConnection(true)
  assert.equal(state.s[0],578.3)
  syncConnection(false)
  assert.equal(state.s,null)
  H.P.X=581.22
  syncConnection(true)
  assert.equal(state.s[0],581.22)
  syncConnection(false)
  const hero=H.hero
  H.hero=null
  syncConnection(true)
  assert.equal(state.s,null)
  H.hero=hero
  sendTick(.1)
  assert.equal(state.s[0],581.22)
})

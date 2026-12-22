import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import { followMotion } from './follow_motion.mjs'

// 重播收訊時間，走正式位置環與 remoteLegs。只替代 Three 的動作播放器。
const src = readFileSync(new URL('./mp.js', import.meta.url), 'utf8')
const ingest = src.slice(src.indexOf('function ingest('), src.indexOf('function animTick('))
const draw = src.slice(src.indexOf('function push('), src.indexOf('function playAnim('))
const tick = src.match(/    (.*?); animTick\(r, now\); remoteLegs/)[1]
function replay(speed, name, gap, mode = '') {
  const r = { hd: 0, ns: 0, aq: { h: 0, cnt: 0 }, anim: { n: name }, acts: {}, clips: {}, root: { scale: { y: 1 } } }
  for (const k of ['tx', 'ty', 'th', 'tf', 'tm']) r[k] = new Float64Array(8)
  for (const k of ['blade', 'n', 't', 'ts', 'once', 'rs', 'at']) r.aq[k] = []
  for (const k of [name, 'MH_WALK', 'Walking_Backwards']) r.clips[k] = { tracks: [], stepRate: 1.78 }
  r.mix = { clipAction: () => ({ reset() { return this }, setLoop() { return this }, fadeIn() { return this }, play() {}, fadeOut() {} }) }
  const H = { LOWER: /Leg/, heavyClip: 'MH_HV', THREE: { AnimationClip: class {} } }
  let at = 0
  const api = runInNewContext(ingest + draw + ';({ingest,step(r,now){' + tick + ';remoteLegs(r,now)}})', {
    performance: { now: () => at }, NS: 8, AQ: 8, SEND_MS: 100, INTERP_MS: 150,
    prepareAction() {}, playAnim() {}, H, followMotion,
  })
  const frames = []
  for (let i = 0; i <= 132; ++i) {
    at = i * 1000 / 60
    if (!(i % 6) && (i <= 60 || (i >= 60 + gap && mode !== 'lost'))) {
      const send = (frame, action = name) => api.ingest(r, [0, frame * speed / 60, 0, Math.PI, action])
      if (mode === 'burst' && i === 60 + gap) for (let f = 66; f < i; f += 6) send(f)
      if (mode === 'stop' && i >= 60) send(60, 'Sword_Idle')
      else if (mode === 'warp' && i > 60) send(1000, 'Idle')
      else if (mode === 'turn' && i > 60) send(120 - i)
      else send(i)
    }
    const y = r.y || 0
    api.step(r, at)
    frames.push([r.y, (r.y - y) * 60, r.legsOn ? r.legs.act.timeScale * 1.78 : 0])
  }
  return frames
}
for (const [v, action] of [[2.14,'Sword_Block'], [2.14,'MH_HV'], [3.05,'MH_WALK'], [7.64,'MH_RUN']]) {
  test(action + ' 300 ms 缺包與漏三包，恢復不回拉、不追跳', () => {
    for (const gap of [18, 24]) {
      const result = replay(v, action, gap)
      for (const [, speed, feet] of result.slice(65, 110)) {
        assert.ok(Math.abs(speed - v) < .001, String(speed))
        if (v === 2.14) assert.ok(Math.abs(feet - v) < .01)
      }
    }
  })
}
test('滯留封包整批到達時不倒退、不跳位', () => {
  const frames = replay(3.05, 'MH_WALK', 24, 'burst')
  for (const [, v] of frames.slice(65,110)) assert.ok(v > -.001 && v < 4.13, String(v))
  assert.ok(Math.abs(frames[110][0] - 101 * 3.05 / 60) < .001)
})
test('停步、長斷線、真正折返與傳送仍能到正確位置', () => {
  const run = mode => replay(3, 'MH_WALK', 24, mode)
  assert.ok(run('stop').every(([y]) => y <= 3))
  assert.equal(run('lost').at(-1)[0], 3)
  assert.ok(run('turn').at(-1)[0] < 0)
  assert.equal(run('warp')[84][0], 50)
})
test('格擋、蓄力走到停只補一包靜止確認，不持續送', () => {
  for (const splitN of ['Sword_Block', 'MH_HV']) {
    const sent = []
    const H = {
      P: { X: 0, Y: 0, y: 0 }, hero: { rotation: { y: 0 } }, heavyClip: 'MH_HV', heroCur: '__split',
      splitN, splitA: { time: .1, enabled: true, timeScale: 0, loop: 2 }, THREE: { LoopOnce: 1 },
    }
    const send = runInNewContext(
      src.slice(src.indexOf('const SVEC ='), src.indexOf('/* ============================== 其他玩家')) + ';sendTick',
      { H, SEND_MS: 100, connected: true, room: { presence: p => sent.push(p.s[0]) } },
    )
    for (let i = 0; i < 40; ++i) {
      H.P.X = Math.min(i, 3) * .2
      send(.1)
    }
    assert.deepEqual(sent, [0, .2, .4, .6, .6])
  }
})

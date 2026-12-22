import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'

// 12-22 Astra 重播抓到：別人邊格擋邊走時每秒前進 2.14 公尺，腿卻站著不動。
const src = readFileSync(new URL('./mp.js', import.meta.url), 'utf8')
const code = src.slice(src.indexOf('const LEG_CLIPS'), src.indexOf('function playAnim('))
function setup(n = 'Sword_Block', once = 0) {
  const calls = []
  const act = (key) => ({ key, reset() { calls.push('+' + key); return this }, setLoop() { return this }, fadeIn() { return this }, play() { return this }, fadeOut() { calls.push('-' + key) } })
  const track = (name) => ({ name })
  const clip = () => ({ duration: 1, stepRate: 1.78, tracks: [track('mixamorigHips.position'), track('mixamorigLeftLeg.quaternion'), track('mixamorigSpine.quaternion')] })
  const H = {
    LOWER: /(Hips|UpLeg|Leg|Foot|ToeBase)\./, WALK_RATE: 3.6, heavyClip: 'MH_HV', travelRate: (k) => (k === 'Walking_Backwards' ? 3 : k === 'MH_WALK' ? 0 : 4),
    THREE: { LoopRepeat: 1, AnimationClip: function (name, duration, tracks) { Object.assign(this, { name, duration, tracks }) } },
  }
  const r = { x: 0, y: 0, f: Math.PI, anim: { n, once }, acts: {}, clips: {}, root: { scale: { y: 1 } }, mix: { clipAction: (c) => Object.assign(act(c.name), { clip: c }) } }
  for (const k of ['MH_WALK', 'Walking_Backwards', 'Running_Strafe_Left', 'Running_Strafe_Right', 'Sword_Block', 'MH_HV']) r.clips[k] = clip()
  const ctx = runInNewContext(code + ';({remoteLegs})', { H, Math, playAnim: () => calls.push('play') })
  const move = (vx, vy, sec = 1) => { for (let i = 0; i < sec * 60; i++) { r.x += vx / 60; r.y += vy / 60; now += 1000 / 60; ctx.remoteLegs(r, now) } }
  let now = 0
  ctx.remoteLegs(r, 0)
  return { r, calls, move }
}

test('格擋著往前走：補走路的下半身，步頻跟著實際速度', () => {
  const { r, move } = setup()
  move(0, 2.14)
  assert.equal(r.legsOn, true)
  assert.equal(r.legs.act.key, 'MH_WALK#L')
  assert.ok(Math.abs(r.legs.act.timeScale - 2.14 / 1.78) < 0.02, String(r.legs.act.timeScale))
  assert.deepEqual(r.legs.act.clip.tracks.map((t) => t.name), ['mixamorigHips.position', 'mixamorigLeftLeg.quaternion'])
  assert.deepEqual(r.acts['Sword_Block#U'].clip.tracks.map((t) => t.name), ['mixamorigSpine.quaternion'])
})
test('倒退與左右橫移用對應方向的片段', () => {
  for (const [vx, vy, key] of [[0, -2, 'Walking_Backwards#L'], [2, 0, 'Running_Strafe_Right#L'], [-2, 0, 'Running_Strafe_Left#L']]) {
    const { r, move } = setup()
    move(vx, vy)
    assert.equal(r.legs.act.key, key)
  }
})
test('停下後腿收回；揮刀與一般走路不介入', () => {
  const { r, move } = setup()
  move(0, 2)
  move(0, 0)
  assert.equal(r.legsOn, false)
  assert.equal(r.legs.act, null)
  for (const [n, once] of [['MH_HV', 1], ['MH_WALK', 0]]) {
    const o = setup(n, once)
    o.move(0, 3)
    assert.ok(!o.r.legsOn)
  }
})

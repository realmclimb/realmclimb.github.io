import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as M from './skill_motion.mjs'
import * as R from './skill_rules.mjs'
import { derive } from './stats_v2.mjs'

const D = (st = {}) => derive({ str: 5, agi: 5, acc: 5, int: 5, luk: 5, end: 5, ...st }, 1)
// 真的跑一次施放，把每個提示點發生的時間記下來
function cues(id, d = D(), dt = 1 / 240) {
  const m = { X: 0, Y: 2, head: Math.PI, cb: { hp: 1e9, body: 0.6, st: 'chase' } }, log = []
  let t = 0
  const W = { me: { X: 0, Y: 0, head: 0 }, shots: [], zones: [], enemies: () => [m], hit() {}, move() {}, place: () => true, cue: (name, from, data) => log.push({ name, t, data }) }
  const c = R.startCast(id, { d, me: W.me, target: m }), clip = []
  for (; t < 8;) {
    if (c.S.hold && c.held >= c.S.hold.full) R.release(c)
    t += dt
    if (R.stepCast(c, dt, W)) clip.push([t, R.clipTime(c)])
    W.shots = W.shots.filter(q => R.stepShot(q, dt, W)); W.zones = W.zones.filter(z => R.stepZone(z, dt, W))
  }
  return { log, clip, c }
}
test('接點文件和資料表一致：改了要重跑 node dev/game/skill_motion.mjs', () => assert.equal(readFileSync(M.DOC, 'utf8'), M.doc()))
test('寫在清單上的命中秒數、長度，就是規則真正觸發的時間（誤差一格內）', () => {
  for (const id in M.MOTION) {
    const { log } = cues(id), T = M.timesOf(id), at = n => log.filter(q => q.name === n).map(q => q.t), near = (a, b, why) => { assert.equal(a.length, b.length, id + why); a.forEach((x, i) => assert.ok(Math.abs(x - b[i]) < 1 / 60, `${id}${why} ${x} ${b[i]}`)) }
    near(at('swing'), T.hits, ' 命中'); near(at('end'), [T.length], ' 長度'); near(at('land'), T.lands, ' 落點')
    assert.equal(at('start').length, 1); assert.ok(log.every(q => M.CUES[q.name]), id)
  }
})
test('特效說明提到的提示點都真的會發生，而且寫了對應的說明', () => {
  for (const [id, m] of Object.entries(M.MOTION)) {
    const seen = new Set(cues(id).log.map(q => q.name)), said = [...m.fx.matchAll(/(start|full|counter|up|down|blink|swing|shot|mark|chain|land|end)(?= ?\d| ?[：、到（])/g)].map(q => q[1])
    assert.ok(said.length, id); for (const k of said) assert.ok(seen.has(k), id + ' 沒有 ' + k)
  }
})
test('動作時間：攻速 1 時和戰鬥時間相同；攻速快時蓄力、格擋段不變、其餘等比例加快，永遠往前不倒退', () => {
  const quick = D({ agi: 65, acc: 40 })
  for (const id in M.MOTION) {
    const S = R.NEW[id], fixed = S.guard?.win ?? S.charge ?? 0
    if (!S.hold) for (const [t, u] of cues(id).clip) assert.ok(Math.abs(t - u) < 1e-6, id)
    let was = -1; const { clip, log, c } = cues(id, quick)
    for (const [t, u] of clip) { assert.ok(u >= was && u <= S.cast + 1e-9, id); was = u; if (!S.hold && t < fixed) assert.ok(Math.abs(t - u) < 1e-6) }
    const hit = log.find(q => q.name === 'swing').t - (S.hold ? c.held : 0), near = clip.find(q => q[0] >= hit + (S.hold ? c.held : 0))
    if (near && !S.hold) assert.ok(Math.abs(near[1] - S.at) < 1 / 60, id + ' 命中格要對到動作的命中秒數')
  }
})
test('動作名不重複；暫代動作在正式版真的存在', () => {
  const src = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8'), clips = Object.keys(JSON.parse(readFileSync(new URL('../../c/hero_meshy.json', import.meta.url), 'utf8')))
  const names = Object.values(M.MOTION).map(m => m.clip); assert.equal(new Set(names).size, names.length)
  for (const [id, m] of Object.entries(M.MOTION)) assert.ok(clips.includes(m.fb) || src.includes("clip:'" + m.fb + "'"), id + ' ' + m.fb)
  assert.deepEqual(R.IDS.filter(id => ['gs', 'tw'].includes(R.NEW[id].wp) && !M.MOTION[id]), [])
})

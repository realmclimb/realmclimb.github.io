// 12-22 製作人定的兩層公式：能力值只影響物理／魔法攻擊；所有招式傷害＝攻擊力×招式倍率，再過防禦、暴擊。
// 出招程式是 combat.js 原文抽出來執行，不另外照抄。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as V from './stats_v2.mjs'

const SRC = readFileSync(new URL('../combat/combat.js', import.meta.url), 'utf8')
const line = (a) => { const i = SRC.indexOf('\n' + a) + 1; assert.ok(i > 0, a); return SRC.slice(i, SRC.indexOf('\n', i)) }
const base = { str: 5, agi: 5, acc: 5, int: 5, luk: 5, end: 5 }
const close = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, (m || '') + ' ' + a + ' ≠ ' + b)

// 真的 hitMob、skillHit：只留算傷害的前幾行，回傳扣掉的血
function game(st, { gear = 1, heavy = 1, crit = false, lvK = 1 } = {}) {
  const D = V.derive(st, 5)
  const env = {
    SV2: V, D, GEAR: { dmg: gear, heavy, crit: 0 }, rcRules: V, CB: { counter: 0, buff: null, cast: null }, SK: { warcry: { mul: 1.25 } }, PERFECT: { mul: 1.5 },
    growLvDeal: () => lvK, v2Stun: () => crit, v2CritP: () => 0, v2CritK: () => D.v2.critDmg, mobDef: () => 1,
  }
  const cut = (name, end) => { const i = SRC.indexOf('function ' + name + '('); const j = SRC.indexOf(end, i); assert.ok(i > 0 && j > i, name); return SRC.slice(i, j) + ';return ' + (name === 'hitMob' ? 'dmg' : 'd') + '}' }
  const f = new Function(...Object.keys(env), line('const atkOf=') + '\n' + line('const v2Def=') + '\n' + cut('hitMob', 'const big=') + '\n' + cut('skillHit', '\n const acting=') + '\nreturn{hitMob,skillHit}')
  return f(...Object.values(env))
}
const MOBS = Object.fromEntries(Object.entries(V.V2.mobs).map(([k, m]) => [k, { armor: m.def, st: 'roam', hp: 1e9, max: 1e9 }]))
const PLAIN = { 斜斬: [0, 12, V.MOVES.light[0]], 橫斬: [1, 12, V.MOVES.light[1]], 直劈: [2, 22, V.MOVES.light[2]], 輕放重劈: [8, 22, V.MOVES.heavy[0]], 蓄滿重劈: [8, 46, V.MOVES.heavy[1]], 踢擊: [10, 9, V.MOVES.kick], 迴旋斬: [11, 27, V.MOVES.spin], 躍斬: [12, 24, V.MOVES.leap], 翻身斬: [9, 15, V.MOVES.turn], 突進刺: [14, 20, V.MOVES.lunge] }
const SKILL = { cleave: 54, dash: 40, quake: 46, flurry: 12, pierce: 32, kick: 8, judge: 60, reap: 38, blade: 27, fire: 34, missile: 12 }

test('能力 5 點時，每一招打每一種野獸的傷害都和改版前逐一相同（含裝備、重擊加成、暴擊、等級差、技能段數）；放大後就是同一個數字乘上倍數', () => {
  const N = V.ATTACK.scale
  let n = 0
  for (const scale of new Set([1, N])) {
  V.ATTACK.scale = scale
  for (const [sp, mob] of Object.entries(MOBS)) for (const gear of [1, 1.1, 1.18, 1.18 * 1.12]) for (const crit of [false, true]) for (const lvK of [1, 0.92, 1.05]) {
    const g = game(base, { gear, heavy: 1.12, crit, lvK })
    // 改版前：基礎傷害×(1＋1%×加點)×裝備×等級差×(60÷(60＋防禦))，暴擊 1.5 倍
    const old = (dmg, hv = 1) => Math.max(1, Math.round(scale * dmg * gear * hv * lvK * (60 / (60 + mob.armor)) * (crit ? 1.5 : 1)))
    for (const [name, [code, dmg, pow]] of Object.entries(PLAIN)) {
      assert.equal(g.hitMob({ cb: { ...mob } }, { A: {}, code, pow }, 1, 0), old(dmg, [8, 10, 11].includes(code) ? 1.12 : 1), [sp, name, gear, crit, lvK].join(' '))
      n++
    }
    for (const [id, dmg] of Object.entries(SKILL)) for (const tier of [1, 1.15, 1.3, 1.6]) {
      assert.equal(g.skillHit({ cb: { ...mob } }, V.SKILL_POWER[id] * tier, { kind: id }), old(dmg * tier), [sp, id, gear, crit, lvK, tier].join(' '))
      n++
    }
  }
  assert.ok(n > 5000, String(n))
  // 〈千羽迴信〉每隻紙鶴
  const v = V.derive(base, 5).v2
  for (const armor of [0, 5, 10, 25, 30]) assert.equal(V.craneDamage(v, { armor }), Math.max(1, Math.round(scale * 28 * 1.05 * 60 / (60 + armor * 0.7))))
  }
})

test('倍率表就是遊戲真的用的：普攻、重擊、技能都從同一張表拿，程式裡沒有另外寫死的傷害', () => {
  const m1h = SRC.slice(SRC.indexOf('\nconst M1H={'), SRC.indexOf('\n// 12-14 主角 Meshy'))
  assert.equal((m1h.match(/MOVEX\.\w+/g) || []).length, 9)
  for (const id of Object.keys(SKILL)) assert.match(SRC, new RegExp('\\n ' + id + ':\\{name:[^\\n]*pow:SKP\\.' + id + '\\b'))
  assert.doesNotMatch(SRC, /dmgMul|spellMul|throwMul|skillPower/)
  assert.deepEqual(Object.keys(V.SKILL_POWER).sort(), [...Object.keys(SKILL), 'crane'].sort())
})

test('一個能力一個意思：力量只加物理攻擊、智力只加魔法攻擊；野獸的防禦不再因為力量、智力變弱', () => {
  const A = V.ATTACK, d = (o) => V.derive({ ...base, ...o }, 5)
  close(d({}).patk, 12 * A.scale), close(d({}).matk, 12 * A.scale)
  for (const s of [6, 15, 30, 100]) {
    close(d({ str: s }).patk, (12 + (s - 5) * A.per) * A.scale)
    close(d({ str: s }).matk, 12 * A.scale)
    close(d({ int: s }).matk, (12 + (s - 5) * A.per) * A.scale)
    close(d({ int: s }).patk, 12 * A.scale)
    for (const k of ['agi', 'acc', 'luk', 'end']) close(d({ [k]: s }).patk, 12 * A.scale)
    assert.equal(V.dealRatio({ armor: 30 }, d({ str: s, int: s }).v2), V.dealRatio({ armor: 30 }, d({}).v2))
  }
  assert.equal(V.kindOf('fire'), 'magic'), assert.equal(V.kindOf('missile'), 'magic')
  for (const id of ['cleave', 'quake', 'blade', undefined]) assert.equal(V.kindOf(id), 'phys')
})

test('裝備的攻擊加成直接加在攻擊力上：不隨力量放大，物理、魔法加一樣多', () => {
  for (const str of [5, 30, 100]) {
    const d = V.derive({ ...base, str }, 5)
    close(V.attack(d, undefined, 1.18) - V.attack(d), 12 * 0.18 * V.ATTACK.scale)
    close(V.attack(d, 'fire', 1.18) - V.attack(d, 'fire'), 12 * 0.18 * V.ATTACK.scale)
  }
})

test('整體放大只讓數字變大：生命、攻擊、治療、野獸一起乘，要幾刀不變；每張怪物表只乘一次', () => {
  const HTML = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  const keep = V.ATTACK.scale
  try {
    const kills = [1, 10].map((n) => {
      V.ATTACK.scale = n
      const st = { ...base, str: 25, end: 15 }, d = V.derive(st, 5), mobs = V.scaleMobs({ wolf: { hp: 310, dmg: 31, armor: 10 } })
      const hit = game(st).skillHit({ cb: { ...mobs.wolf, st: 'roam', hp: 1e9, max: 1e9 } }, V.SKILL_POWER.cleave, { kind: 'cleave' })
      return [mobs.wolf.hp / n, mobs.wolf.dmg / n, d.maxHp / n, V.burstDamage() / n, Math.abs(hit / n - 54 * 22 / 12 * 60 / 70) <= 0.5 / n]
    })
    assert.deepEqual(kills[0], kills[1])
    assert.equal(kills[0][4], true)
  } finally {
    V.ATTACK.scale = keep
  }
  assert.equal(HTML.split('rcRules.scaleMobs(MOBCB)').length, 2)
  assert.equal(HTML.split('rcRules.scaleMobs({marsh:MOBCB.marsh})').length, 2)
  assert.match(SRC, /heal:40\*rcRules\.ATTACK\.scale/)
})

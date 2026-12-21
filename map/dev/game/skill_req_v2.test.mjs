// 12-21 新數值 v2 技能學習條件（skill_req_v2.mjs）：公式、外觀疊加、試穿不算、缺什麼的中文訊息，以及「沒開 v2 時完全不變」。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as core from '../../../js/core.js'
import * as old from './act_stats.mjs'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
// 先記下原本的技能條件，再載入新模組（確認載入、呼叫都不會改到本體資料）
const before = JSON.stringify(Object.fromEntries(core.SKILL_IDS.map(k => [k, core.SKILLS[k].req])))
const R = await import('./skill_req_v2.mjs')
const V = await import('./stats_v2.mjs')
const { LEARN, skillReq, skillLearn, wearBonus, learnStats, learnText } = R

const base = patch => ({ str: 5, agi: 5, acc: 5, int: 5, luk: 5, end: 5, ...patch })
const ALL = ['ferry_hat', 'tide_lamp', 'mail_bag']

test('公式：基礎 8＋學習等級×2；稀有 12＋學習等級×3，副能力＝一半進位', () => {
  const want = {
    cleave: { str: 10 }, dash: { agi: 12 }, wall: { end: 14 }, heal: { int: 16 }, blade: { acc: 18 }, fire: { int: 20 },
    flurry: { str: 16 }, pierce: { str: 18 }, kick: { end: 20 }, missile: { int: 26 },
    quake: { end: 21, str: 11 }, // 21 的一半 10.5 → 11
    judge: { str: 33, end: 17 }, warcry: { str: 33, end: 17 }, // 16.5 → 17
    reap: { str: 36, agi: 18 }, blink: { agi: 36, acc: 18 }, // 整除
    quickshot: { agi: 10 }, chargeshot: { acc: 14 }, apshot: { acc: 20 }, icelance: { int: 16 }, thunder: { int: 22 },
    arrowrain: { acc: 39, agi: 20 }, thunderthrust: { agi: 42, int: 21 },
  }
  for (const id in want) {
    const r = skillReq(id)
    assert.deepEqual(r.req, want[id], id)
    assert.deepEqual(Object.keys(r.req), Object.keys(want[id]), id + ' 主能力在前')
  }
  // 每一招都照公式（不是手填）
  for (const id in LEARN.skills) {
    const s = LEARN.skills[id], r = skillReq(id), n = s.rare ? 12 + 3 * s.lv : 8 + 2 * s.lv
    assert.equal(r.req[s.main], n, id)
    assert.equal(r.rare, !!s.rare, id)
    assert.equal(r.orb, s.rare ? 'orbR' : 'orb', id)
    if (s.rare) assert.equal(r.req[s.sub], Math.ceil(n / 2), id)
    else assert.equal(Object.keys(r.req).length, 1, id + ' 基礎技能只看主能力')
  }
  assert.equal(skillReq('nope'), null)
  assert.equal(learnText('quake'), '學習條件：Lv.3・耐力 21・力量 11・稀有天賦球 ×1')
  assert.equal(learnText('cleave'), '學習條件：Lv.1・力量 10・天賦球 ×1')
})

test('等級條件沿用地圖 SK_UNLOCK；主副能力照 12-21 提案（第一項主能力、第二項副能力）', () => {
  const src = read('../combat/combat.js')
  const unlock = Function('return ' + src.match(/const SK_UNLOCK=(\{[^}]*\})/)[1])()
  assert.equal(Object.keys(unlock).length, 15)
  for (const id in unlock) assert.equal(LEARN.skills[id]?.lv, unlock[id], id)
  // 提案有寫能力的招式（SKW2_META／SKW2_PLAN）
  const doc = { cleave: ['str'], dash: ['agi'], blade: ['acc'], quake: ['end', 'str'], judge: ['str', 'end'], reap: ['str', 'agi'],
    fire: ['int'], wall: ['end'], heal: ['int'], warcry: ['str', 'end'], blink: ['agi', 'acc'],
    quickshot: ['agi'], chargeshot: ['acc'], apshot: ['acc'], arrowrain: ['acc', 'agi'], icelance: ['int'], thunder: ['int'],
    fireweapon: ['int'], frostweapon: ['int', 'str'], guardlight: ['int', 'end'], flameslash: ['str', 'int'], thunderthrust: ['agi', 'int'] }
  for (const id in doc) {
    const s = LEARN.skills[id]
    assert.equal(s.main, doc[id][0], id)
    if (s.rare) assert.equal(s.sub, doc[id][1], id)
    assert.ok(!s.guess, id)
  }
  // 提案沒寫的，Claude 建議（報告標出來）
  const guess = Object.keys(LEARN.skills).filter(id => LEARN.skills[id].guess).sort()
  assert.deepEqual(guess, ['backshot', 'flurry', 'kick', 'missile', 'nova', 'pierce', 'triple'])
  // 稀有：提案標「稀有」的招式
  const rare = Object.keys(LEARN.skills).filter(id => LEARN.skills[id].rare).sort()
  assert.deepEqual(rare, ['arrowrain', 'blink', 'flameslash', 'frostweapon', 'guardlight', 'judge', 'quake', 'reap', 'thunderthrust', 'warcry'])
  assert.equal(LEARN.free, 0) // 照製作人公式，不豁免
})

test('外觀加成可疊加；沒擁有、試穿、不認得的不算', () => {
  const zero = { str: 0, agi: 0, acc: 0, int: 0, luk: 0, end: 0 }
  assert.deepEqual(wearBonus({ wear: ALL, owned: ALL }), { ...zero, str: 3, agi: 3, acc: 2, end: 6 })
  assert.deepEqual(wearBonus({ wear: ['ferry_hat'], owned: ALL }), { ...zero, str: 2, end: 2 })
  assert.deepEqual(wearBonus({ wear: ['tide_lamp'], owned: ALL }), { ...zero, acc: 2, end: 2 })
  assert.deepEqual(wearBonus({ wear: ['mail_bag'], owned: ALL }), { ...zero, agi: 3, end: 2, str: 1 })
  // 欄位表寫法（cosmetics.mjs readSlots 的格式）
  assert.deepEqual(wearBonus({ wear: { head: 'ferry_hat', back: 'mail_bag', waist: '' }, owned: ALL }), { ...zero, str: 3, agi: 3, end: 4 })
  assert.deepEqual(wearBonus({ wear: ALL, owned: ['tide_lamp'] }), { ...zero, acc: 2, end: 2 }) // 沒擁有的不算
  assert.deepEqual(wearBonus({ wear: ALL }), zero)
  assert.deepEqual(wearBonus({ wear: ALL, owned: ALL, trying: true }), zero) // 整套試穿
  assert.deepEqual(wearBonus({ wear: ALL, owned: ALL, trying: ['mail_bag'] }), { ...zero, str: 2, acc: 2, end: 4 })
  assert.deepEqual(wearBonus({ wear: ['ferry_hat', 'ferry_hat', 'crown'], owned: ['ferry_hat', 'crown'] }), { ...zero, str: 2, end: 2 })
  assert.deepEqual(wearBonus(), zero)
  assert.deepEqual(learnStats({ st: base({ str: 12 }), wear: ALL, owned: ALL }), base({ str: 15, agi: 8, acc: 7, end: 11 }))
  assert.deepEqual(learnStats({ st: { str: 9 } }), base({ str: 9 })) // 缺的項目當起始 5
})

test('能不能學、缺什麼：等級、能力（含外觀）、天賦球，給玩家看的中文訊息', () => {
  // 新角色 Lv1：重斬要力量 10，只有 5
  let r = skillLearn('cleave', { lv: 1, st: base(), orb: 1 })
  assert.equal(r.ok, false)
  assert.deepEqual(r.miss, [{ k: 'stat', stat: 'str', need: 10, have: 5, wear: 0 }])
  assert.deepEqual(r.text, ['力量不足：需要 10（目前 5）'])
  // 斗笠 +2 仍不夠；斗笠＋郵差包疊加 +3 才夠（力量 7＋3）
  r = skillLearn('cleave', { lv: 2, st: base({ str: 7 }), orb: 1, wear: ['ferry_hat'], owned: ALL })
  assert.deepEqual(r.text, ['力量不足：需要 10（目前 9，含外觀 +2）'])
  r = skillLearn('cleave', { lv: 2, st: base({ str: 7 }), orb: 1, wear: ['ferry_hat', 'mail_bag'], owned: ALL })
  assert.equal(r.ok, true)
  assert.deepEqual(r.miss, [])
  assert.deepEqual(r.text, [])
  assert.equal(r.stats.str, 10)
  // 同一套改成試穿：不算，並提示試穿不算
  r = skillLearn('cleave', { lv: 2, st: base({ str: 7 }), orb: 1, wear: ['ferry_hat', 'mail_bag'], owned: ALL, trying: true })
  assert.equal(r.ok, false)
  assert.deepEqual(r.text, ['力量不足：需要 10（目前 7）', '試穿中的外觀不算進學習條件'])
  // 試穿的那件和缺的能力無關時，不多提示
  r = skillLearn('blade', { lv: 5, st: base({ acc: 10 }), orb: 1, wear: ['mail_bag'], owned: ALL, trying: ['mail_bag'] })
  assert.deepEqual(r.text, ['命中不足：需要 18（目前 10）'])
  // 稀有：等級、主副能力、稀有天賦球一起列
  r = skillLearn('quake', { lv: 2, st: base({ str: 11, end: 10 }), orb: 3, orbR: 0 })
  assert.deepEqual(r.miss.map(m => m.k + (m.stat || m.kind || '')), ['lv', 'statend', 'orborbR'])
  assert.deepEqual(r.text, ['等級不足：需要 Lv.3（目前 Lv.2）', '耐力不足：需要 21（目前 10）', '需要稀有天賦球 ×1（目前 0）'])
  // Lv3 力耐均分（15／15）三件都穿：耐力 21、力量 18 → 夠
  r = skillLearn('quake', { lv: 3, st: base({ str: 15, end: 15 }), orbR: 1, wear: ALL, owned: ALL })
  assert.equal(r.ok, true)
  r = skillLearn('quake', { lv: 3, st: base({ str: 15, end: 15 }), orbR: 1 })
  assert.deepEqual(r.text, ['耐力不足：需要 21（目前 15）'])
  r = skillLearn('judge', { lv: 7, st: base({ str: 33, end: 16 }), orbR: 1 })
  assert.deepEqual(r.text, ['耐力不足：需要 17（目前 16）']) // 副能力 16.5 進位成 17
  // 基礎技能用一般天賦球，稀有天賦球不能代替
  r = skillLearn('dash', { lv: 2, st: base({ agi: 12 }), orb: 0, orbR: 5 })
  assert.deepEqual(r.text, ['需要天賦球 ×1（目前 0）'])
  // 已學會、不認得
  assert.deepEqual(skillLearn('cleave', { lv: 9, st: base({ str: 50 }), orb: 1, learned: ['cleave'] }).text, ['已經學會'])
  assert.deepEqual(skillLearn('nope', {}).text, ['沒有這個技能'])
  // 條件剛好等於需求就可以學
  assert.equal(skillLearn('fire', { lv: 6, st: base({ int: 20 }), orb: 1 }).ok, true)
  assert.equal(skillLearn('fire', { lv: 6, st: base({ int: 19 }), orb: 1 }).ok, false)
})

test('free 開關：學習等級 ≤ free 的技能不看能力（預設 0＝照公式）', () => {
  const T = { ...LEARN, free: 1 }
  assert.deepEqual(skillReq('cleave', T).req, {})
  assert.deepEqual(skillReq('dash', T).req, { agi: 12 })
  assert.equal(skillLearn('cleave', { lv: 1, st: base(), orb: 1 }, T).ok, true)
  assert.equal(skillLearn('cleave', { lv: 1, st: base(), orb: 1 }).ok, false)
})

test('純函式：不改傳進來的資料，也不改本體的技能條件', () => {
  const freeze = o => { for (const k in o) if (o[k] && typeof o[k] === 'object') freeze(o[k]); return Object.freeze(o) }
  const ctx = freeze({ lv: 3, st: base({ str: 15, end: 15 }), orb: 1, orbR: 1, wear: [...ALL], owned: [...ALL], learned: ['cleave'] })
  for (const id of Object.keys(LEARN.skills)) skillLearn(id, ctx)
  wearBonus(ctx)
  learnStats(ctx)
  assert.equal(JSON.stringify(Object.fromEntries(core.SKILL_IDS.map(k => [k, core.SKILLS[k].req]))), before)
  assert.deepEqual(core.SKILLS.cleave.req, { str: 12 })
  assert.equal(core.meetsReq({ str: 12 }, base({ str: 12 })), true)
})

test('接點：只有 v2 模組有 skillLearn；沒開 v2 時（act_stats.mjs）沒有，技能視窗照原本規則', () => {
  for (const k of ['skillLearn', 'skillReq', 'learnStats', 'wearBonus', 'learnText']) {
    assert.equal(typeof V[k], 'function', 'stats_v2.mjs 要轉出 ' + k)
    assert.equal(old[k], undefined, 'act_stats.mjs 不能有 ' + k)
    assert.equal(core[k], undefined, 'core.js 不能有 ' + k)
  }
  assert.equal(V.skillLearn, skillLearn)
  // 技能視窗、戰鬥都還沒接（另一位在改技能視窗）：combat.js、index.html 都沒有呼叫
  const combat = read('../combat/combat.js'), html = read('../../index.html')
  for (const k of ['skillLearn', 'skill_req_v2', 'learnStats']) {
    assert.ok(!combat.includes(k), 'combat.js 不該出現 ' + k)
    assert.ok(!html.includes(k + '('), 'index.html 不該呼叫 ' + k)
  }
  // 原本的學習按鈕條件不變：只看等級與天賦球
  assert.ok(combat.includes('if(GROW.orb<1||!skLvOk(k)||!skLocked(k))return;GROW.orb--;GROW.sk.push(k);growSave(\'learn\')'))
})

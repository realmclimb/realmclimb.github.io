// 單隻野獸配對回歸。沿用 marsh_pace/paired 的簡化玩家手法，野獸跑 navsim 正式戰鬥。
// node map/dev/test/mob/lynx_audit.mjs lynx 9 60 mixed --compare 22d612ea
// 比較只換 index.html，固定本機地圖、數值表與模擬器。無提前量對照只拿掉瞄準偏角，仍保留半步轉身。
// 力耐平分，翻滾沿用原抽樣的無敵格與體力模型，不模擬滾動位移。數值表未覆蓋的血量、攻擊沿用物種設定。
import { readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { parseArgs } from 'node:util'
import { loadMap, build, compile, rng } from './navsim/world.mjs'
import { derive, dealRatio, hurtRatio } from '../../game/stats_v2.mjs'
import { V2 } from '../../game/stats_v2_table.mjs'

const usage = `node map/dev/test/mob/lynx_audit.mjs 野獸 等級 格率 打法 [--world 模擬頻率] [--breath 1/3|2/4|3/5] [--compare 提交或no-lead] [--runs 200] [--seed 1] [--csv]
野獸 wolf boar deer ibex lynx marsh
打法 stand 原地接戰、strafe 預警側移、roll 翻滾、orbit 貼身繞、mixed 預警側移加65%翻滾（原退件）
種子連號。限時240秒，逾時列未決。比較玩家勝率差絕對值超過5個百分點回傳1，未決或輸入錯誤回傳2。`
process.on('uncaughtException', (err) => {
  console.error(err.message)
  process.exitCode = 2
})
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: {
    compare: { type: 'string' },
    world: { type: 'string' },
    breath: { type: 'string' },
    runs: { type: 'string', default: '200' },
    seed: { type: 'string', default: '1' },
    csv: { type: 'boolean' },
    help: { type: 'boolean' },
  },
})
if (values.help) {
  console.log(usage)
  process.exit(0)
}
const [sp = 'lynx', lv = '9', fps = '60', style = 'mixed'] = positionals
const level = Number(lv),
  hz = Number(fps),
  count = Number(values.runs),
  first = Number(values.seed)
const valid = (v, min, max) => Number.isSafeInteger(v) && v >= min && v <= max
if (
  positionals.length > 4 ||
  !['wolf', 'boar', 'deer', 'ibex', 'lynx', 'marsh'].includes(sp) ||
  !['stand', 'strafe', 'roll', 'orbit', 'mixed'].includes(style) ||
  !valid(level, 1, 100) ||
  !valid(hz, 10, 360) || !valid(Number(values.world || hz), 10, 360) ||
  !valid(count, 1, 100000) ||
  !valid(first, 0, 1000000000) ||
  values.compare === ''
) {
  console.error(usage)
  process.exit(2)
}
const physics = Number(values.world || hz),
  dt = 1 / hz,
  frames = (n) => Math.max(1, Math.round((n * hz) / 60))
const stat = 5 + (level - 1) * 5
const d = derive({ str: stat, end: stat, int: 5, acc: 5, agi: 5, luk: 5 }, level)
const boss = V2.mobs[sp === 'marsh' ? 'swamp' : sp]
const at = (p) => new URL(p, import.meta.url)
let current = readFileSync(at('../../../index.html'), 'utf8')
// 只替換本次量測的記憶體副本，對照組仍用指定提交原樣。
if (values.breath) {
  const key = 'c.paceN%2?1:3'
  if (sp !== 'marsh' || !['1/3', '2/4', '3/5'].includes(values.breath) || current.split(key).length !== 2)
    throw Error('沼背獸喘息參數或版本不符')
  current = current.replace(key, 'c.paceN%2?' + values.breath.replace('/', ':'))
}
function baseline(ref) {
  if (ref === 'no-lead') {
    const target = 'face+(M.lead?c.lead||0:0)'
    if (sp !== 'lynx' || current.split(target).length !== 2) throw Error('無法唯一定位夜鉤猞提前量')
    return current.replace(target, 'face')
  }
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_./~-]*$/.test(ref)) throw Error('請指定本機 Git 提交')
  return execFileSync('git', ['show', ref + ':map/index.html'], {
    cwd: at('../../../../'),
    encoding: 'utf8',
    maxBuffer: 16 << 20,
  })
}
function batch(page) {
  const W = build(compile(page), loadMap(at('navsim/pins.json.gz')), { town: false, steps: 120 }),
    P = W.P
  P.onG = true
  globalThis.heroFloor = (x, y, z) => W.walkTop(x, y, z)
  globalThis.tryMove = (x, y) => {
    const z = W.walkTop(x, y, P.y + 0.05)
    if (W.blocked(x, y, z, true) || W.mobBlockHero(x, y, z)) return false
    Object.assign(P, { X: x, Y: y, y: z })
    return true
  }
  const original = Math.random
  try {
    return Array.from({ length: count }, (_, i) => fight(W, first + i))
  } finally {
    Math.random = original
  }
}
function fight(W, seed) {
  const { P } = W
  Math.random = rng(111111 + seed)
  const rnd = rng(7777 + seed * 231),
    crit = rng(3435 + seed * 59),
    harm = rng(5431 + seed * 101)
  W.reset()
  W.MOBS.length = 0
  const m = W.spawn(sp, 381.5, 826, Math.PI),
    c = m.cb,
    base = W.MOBCB[sp]
  const health = boss.hp ?? base.hp,
    attack = boss.dmg ?? base.dmg
  if (!(health > 0 && attack > 0)) throw Error('缺少野獸數值 ' + sp)
  Object.assign(c, { hp: health, max: health, armor: boss.def, offense: boss.offense, dmg: attack })
  Object.assign(P, { X: 381.5, Y: 818, y: W.gridH(381.5, 818), head: 0 })
  let counter = -1,
    hp = d.maxHp,
    st = d.maxSt,
    regen = 0,
    next = 0,
    combo = 0,
    hit = -1,
    roll = -1,
    ifr = -1,
    att = 0,
    loss = 0,
    num = 0
  for (let i = 0; i < 240 * hz; i++) {
    const dx = m.X - P.X,
      dy = m.Y - P.Y,
      r = Math.hypot(dx, dy)
    P.head = Math.atan2(dx, dy)
    if (i > regen) st = Math.min(d.maxSt, st + 11 / hz)
    if (i === roll && st >= 12) {
      ifr = i + frames(23)
      next = i + frames(34)
      hit = -1
      combo = 0
      st -= 12
      regen = i + frames(48)
    }

    // 原重現的斜向接近速度為 4.44 m/s。貼繞的切向與向心分量合計不超過此速。
    if (i >= ifr && r > 0) {
      const step = hz === 60 ? 0.074 : 4.44 / hz
      const side = (style === 'mixed' || style === 'strafe') && c.st === 'wind'
      const orbit = style === 'orbit' && r < 2.95
      if (orbit) {
        const inward = Math.min(1, Math.max(0, (r - 1.15) * 0.55)),
          tangent = Math.sqrt(1 - inward ** 2)
        if (!tryMove(P.X + ((dx * inward - dy * tangent) / r) * step, P.Y + ((dy * inward + dx * tangent) / r) * step))
          tryMove(P.X - (dy / r) * step, P.Y + (dx / r) * step)
      } else if (side || (style !== 'stand' && r > 2.15)) {
        const x = side ? -dy : style === 'mixed' ? dx * 0.866 - dy * 0.5 : dx
        const y = side ? dx : style === 'mixed' ? dy * 0.866 + dx * 0.5 : dy
        tryMove(P.X + (x / r) * step, P.Y + (y / r) * step)
      }
    }
    if (i >= next && r < 2.95) {
      let k = combo,
        cost = [0, 3, 7][k]
      if (st >= cost + 12) {
        st -= cost
        if (cost) regen = i + frames(42)
        hit = i + frames([13, 12, 18][k])
        next = i + frames([24, 23, 39][k])
        combo = (k + 1) % 3
      }
    }
    if (i === hit && r <= 3.15 && Math.abs(P.y - m.y) < 2) {
      c.hp -= Math.round(
        [22, 12, 12][combo] * d.dmgMul * dealRatio(c, d.v2) * (counter > i ? 1.5 * d.critDmg : crit() < d.crit ? d.critDmg : 1),
      )
      counter = -1
    }
    if (c.hp <= 0) return [1, (i + 1) / hz, loss, att, num, Math.max(0, hp), Math.max(0, c.hp)]
    W.log.length = 0
    let state = c.st
    // 假人與世界分開更新。兩次決策之間沿用上次輸入。
    for (let j = Math.floor(i * physics / hz); j < Math.floor((i + 1) * physics / hz); j++) W.step(1 / physics)
    if (c.st === 'wind' && state !== 'wind') {
      att++
      const M = c.moves[c.mv]
      roll =
        style === 'roll' || (style === 'mixed' && rnd() < 0.65)
          ? i + Math.max(1, Math.round(hz * (c.wind + (M.at || 0.12) - 0.15)))
          : -1
    }
    for (let [, M] of W.log)
      if (i < ifr) {
        st = Math.min(d.maxSt, st + 22)
        counter = i + frames(180)
      } else {
        let dmg = Math.round(Math.round(attack * M.dmg * (0.9 + 0.2 * harm())) * hurtRatio(c, d.v2))
        loss += Math.min(hp, dmg)
        hp -= dmg
        num++
        next = i + frames(M.heavy ? 38 : 18)
        hit = -1
        combo = 0
        if (hp <= 0) return [0, (i + 1) / hz, loss, att, num, Math.max(0, hp), Math.max(0, c.hp)]
      }
  }
  return [-1, 240, loss, att, num, Math.max(0, hp), Math.max(0, c.hp)]
}
const report = values.csv ? console.error : console.log
if (values.csv) console.log('version,seed,win,seconds,loss,starts,hits,playerHP,beastHP')
function run(label, page) {
  const rows = batch(page)
  let wins = 0,
    timeout = 0
  rows.forEach((row, i) => {
    if (!row.every(Number.isFinite)) throw Error('數值異常，種子 ' + (first + i))
    if (row[0] === 1) wins++
    if (row[0] === -1) timeout++
    if (values.csv) console.log([label, first + i, ...row].join(','))
  })
  report(label, '玩家勝', wins + '/' + count, ((100 * wins) / count).toFixed(2) + '%', '未決', timeout)
  if (timeout) process.exitCode = 2
  return wins
}
report(sp, 'Lv.' + level, hz + ' FPS', 'world', physics, style, '種子', first, '～', first + count - 1)
const old = values.compare ? run(values.compare, baseline(values.compare)) : null
const now = run('current', current)
if (old !== null) {
  report('玩家勝率變化', (((now - old) * 100) / count).toFixed(2), '個百分點')
  if (!process.exitCode && Math.abs(now - old) * 100 > 5 * count) process.exitCode = 1
}

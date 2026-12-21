// 12-21 新數值 v2：技能學習條件（只在 ?stats=v2 時用到；純函式，不讀寫存檔、不碰畫面與全域變數）。
// 製作人 12-21 定案：
//   基礎技能：主能力 ≥ 8＋技能學習等級×2
//   稀有技能：主能力 ≥ 12＋技能學習等級×3；副能力 ≥ 主能力需求的一半，有小數一律進位
//     （主能力需求是整數，一半只會是整數或 .5，所以「四捨五入」和「無條件進位」結果相同，例：21 → 11）
//   能力值＝自己配的點＋外觀加成。三件外觀可以疊加；只算「已擁有、正在穿、不是試穿」的外觀
//   原本的條件保留：等級到了才能學（地圖 SK_UNLOCK）、要用掉天賦球（基礎技能 1 顆天賦球，稀有技能 1 顆稀有天賦球）
// 接點：stats_v2.mjs 轉出 skillLearn／skillReq／learnStats／wearBonus／learnText。技能視窗用 GROW.core.skillLearn?.(…)；
//   沒開 v2 時 GROW.core 是 act_stats.mjs，沒有這些函式 → 照原本規則（等級＋天賦球），行為完全不變。
// 數值放在這個檔（LEARN），不放 stats_v2_table.mjs：那個檔要給試玩隔離在開場前讀怪物表，越小越好。

export const STAT_NAME = { str: '力量', agi: '敏捷', acc: '命中', int: '智力', luk: '幸運', end: '耐力' }
const KEYS = Object.keys(STAT_NAME)

export const LEARN = {
  basic: { base: 8, per: 2 }, // 基礎技能：主能力 8＋學習等級×2
  rare: { base: 12, per: 3 }, // 稀有技能：主能力 12＋學習等級×3
  sub: 0.5, // 稀有技能的副能力＝主能力需求×0.5，進位
  // 學習等級 ≤ free 的技能不看能力（0＝不豁免，照製作人公式）。
  // 注意：照公式 Lv1 技能要主能力 10，新角色六項都是 5、Lv1 沒有點數，斗笠也只到 7 → Lv1 學不到重斬。要讓起手技照舊 Lv1 可學就改成 1。
  free: 0,
  orb: { basic: 'orb', rare: 'orbR' }, // 用哪一種天賦球（存檔欄位：GROW.orb 天賦球、GROW.orbR 稀有天賦球）
  // 外觀加成（隱藏任務獎勵，id 與 cosmetics.mjs 相同）。學習條件用疊加：三件都穿＝力量 +3、耐力 +6、命中 +2、敏捷 +3
  wear: {
    ferry_hat: { name: '舊渡工斗笠', st: { str: 2, end: 2 } },
    tide_lamp: { name: '潮燈提燈', st: { acc: 2, end: 2 } },
    mail_bag: { name: '褪色郵差包', st: { agi: 3, end: 2, str: 1 } },
  },
  // lv＝學習等級：現有 15 招照地圖 SK_UNLOCK（原本的等級條件），提案中的新技能照《數值與技能系統提案（12-21）》。
  // main／sub＝主／副能力（副能力只有稀有技能看）。照提案的學習條件：第一項是主能力、第二項是副能力。
  // guess:1＝提案沒寫能力，Claude 建議的主能力（等製作人確認）。plan:1＝提案中、還沒做的技能（id 先暫定）。
  skills: {
    cleave: { name: '重斬', lv: 1, main: 'str' },
    dash: { name: '突進斬', lv: 2, main: 'agi' },
    quake: { name: '震地踏', lv: 3, main: 'end', sub: 'str', rare: 1 },
    flurry: { name: '連斬', lv: 4, main: 'str', guess: 1 },
    pierce: { name: '穿刺', lv: 5, main: 'str', guess: 1 },
    kick: { name: '破勢踢', lv: 6, main: 'end', guess: 1 },
    judge: { name: '審判之劍', lv: 7, main: 'str', sub: 'end', rare: 1 },
    reap: { name: '收割揮擊', lv: 8, main: 'str', sub: 'agi', rare: 1 },
    wall: { name: '鐵壁', lv: 3, main: 'end' },
    heal: { name: '治癒之光', lv: 4, main: 'int' },
    blade: { name: '飛刃', lv: 5, main: 'acc' },
    fire: { name: '火球術', lv: 6, main: 'int' },
    warcry: { name: '戰吼', lv: 7, main: 'str', sub: 'end', rare: 1 },
    blink: { name: '影步', lv: 8, main: 'agi', sub: 'acc', rare: 1 },
    missile: { name: '魔法飛彈', lv: 9, main: 'int', guess: 1 },
    // ↓ 提案中的新技能
    quickshot: { name: '快射', lv: 1, main: 'agi', plan: 1 },
    triple: { name: '三重箭', lv: 2, main: 'acc', guess: 1, plan: 1 },
    chargeshot: { name: '蓄力射', lv: 3, main: 'acc', plan: 1 },
    backshot: { name: '後躍射擊', lv: 4, main: 'agi', guess: 1, plan: 1 },
    apshot: { name: '穿甲箭', lv: 6, main: 'acc', plan: 1 },
    arrowrain: { name: '箭雨', lv: 9, main: 'acc', sub: 'agi', rare: 1, plan: 1 },
    icelance: { name: '冰槍', lv: 4, main: 'int', plan: 1 },
    nova: { name: '震退波', lv: 4, main: 'int', guess: 1, plan: 1 },
    thunder: { name: '雷擊', lv: 7, main: 'int', plan: 1 },
    fireweapon: { name: '火焰附魔', lv: 5, main: 'int', plan: 1 },
    frostweapon: { name: '冰霜附魔', lv: 8, main: 'int', sub: 'str', rare: 1, plan: 1 },
    guardlight: { name: '守護之光', lv: 9, main: 'int', sub: 'end', rare: 1, plan: 1 },
    flameslash: { name: '烈焰斬', lv: 9, main: 'str', sub: 'int', rare: 1, plan: 1 },
    thunderthrust: { name: '雷光突刺', lv: 10, main: 'agi', sub: 'int', rare: 1, plan: 1 },
  },
}

const list = v => (Array.isArray(v) ? v : v && typeof v === 'object' ? Object.values(v) : [])

// 外觀加成（疊加）。ctx.wear＝穿著中的外觀（id 陣列，或 {head:'ferry_hat', …} 欄位表）；ctx.owned＝已擁有的 id；
// ctx.trying＝試穿：true 表示目前穿的全是試穿，或試穿中的 id 陣列。試穿、沒擁有、不認得的都不算。
export function wearBonus(ctx = {}, T = LEARN) {
  const out = {}
  for (const k of KEYS) out[k] = 0
  if (ctx.trying === true) return out
  const owned = new Set(list(ctx.owned)), trying = new Set(list(ctx.trying))
  for (const id of new Set(list(ctx.wear))) {
    const w = T.wear[id]
    if (!w || !owned.has(id) || trying.has(id)) continue
    for (const k in w.st) out[k] += w.st[k]
  }
  return out
}

// 算學習條件用的能力值＝自己配的點（缺的項目當 5）＋外觀加成
export function learnStats(ctx = {}, T = LEARN) {
  const b = wearBonus(ctx, T), st = ctx.st || {}, out = {}
  for (const k of KEYS) out[k] = (st[k] == null ? 5 : Number(st[k]) || 0) + b[k]
  return out
}

// 一招的條件：{lv, req:{能力:數值}, rare, orb}（req 的形狀和 core.js SKILLS.req 一樣，主能力在前）。不認得的技能回傳 null
export function skillReq(id, T = LEARN) {
  const s = T.skills[id]
  if (!s) return null
  const req = {}
  if (!(s.lv <= T.free)) {
    const R = s.rare ? T.rare : T.basic, n = R.base + R.per * s.lv
    req[s.main] = n
    if (s.rare && s.sub) req[s.sub] = Math.ceil(n * T.sub)
  }
  return { lv: s.lv, req, rare: !!s.rare, orb: s.rare ? T.orb.rare : T.orb.basic }
}

const orbName = kind => (kind === 'orbR' ? '稀有天賦球' : '天賦球')

// 條件一行字（技能視窗列表用）：「學習條件：Lv.3・耐力 21・力量 11・稀有天賦球 ×1」
export function learnText(id, T = LEARN) {
  const r = skillReq(id, T)
  if (!r) return ''
  return '學習條件：' + ['Lv.' + r.lv, ...Object.keys(r.req).map(k => STAT_NAME[k] + ' ' + r.req[k]), orbName(r.orb) + ' ×1'].join('・')
}

// 能不能學、缺什麼。ctx＝{lv 角色等級, st 自己配的點, orb 天賦球數, orbR 稀有天賦球數, learned 已學會的 id, wear, owned, trying}
// 回傳 {ok, id, name, rare, need, stats 算條件用的能力值, bonus 外觀加成, miss:[…], text:[給玩家看的中文]}
//   miss 每項：{k:'lv', need, have}｜{k:'stat', stat, need, have, wear}｜{k:'orb', kind, need, have}｜{k:'learned'}｜{k:'unknown'}
export function skillLearn(id, ctx = {}, T = LEARN) {
  const need = skillReq(id, T)
  if (!need) return { ok: false, id, miss: [{ k: 'unknown' }], text: ['沒有這個技能'] }
  const s = T.skills[id], base = { ok: false, id, name: s.name, rare: need.rare, need }
  if (list(ctx.learned).includes(id)) return { ...base, miss: [{ k: 'learned' }], text: ['已經學會'] }
  const bonus = wearBonus(ctx, T), stats = learnStats(ctx, T), miss = [], text = []
  const lv = Math.max(1, ctx.lv | 0)
  if (lv < need.lv) {
    miss.push({ k: 'lv', need: need.lv, have: lv })
    text.push(`等級不足：需要 Lv.${need.lv}（目前 Lv.${lv}）`)
  }
  let tried = false
  for (const k in need.req) {
    if (stats[k] >= need.req[k]) continue
    miss.push({ k: 'stat', stat: k, need: need.req[k], have: stats[k], wear: bonus[k] })
    text.push(`${STAT_NAME[k]}不足：需要 ${need.req[k]}（目前 ${stats[k]}${bonus[k] ? '，含外觀 +' + bonus[k] : ''}）`)
    if (ctx.trying && wearBonus({ ...ctx, trying: false }, T)[k] > bonus[k]) tried = true
  }
  const have = Math.max(0, ctx[need.orb] | 0)
  if (have < 1) {
    miss.push({ k: 'orb', kind: need.orb, need: 1, have })
    text.push(`需要${orbName(need.orb)} ×1（目前 ${have}）`)
  }
  if (tried) text.push('試穿中的外觀不算進學習條件')
  return { ...base, ok: !miss.length, stats, bonus, miss, text }
}

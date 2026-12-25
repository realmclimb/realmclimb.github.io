// v0.20 新技能資料表：雙手劍、雙刀、弓、法杖。數值要改就改這裡；規則在 skill_rules.mjs，總表由 skills020_table.mjs 產生。
// 這個檔案不 import 任何東西，也不碰畫面。
// 單位：x＝倍率（1 倍＝輕擊第三段在物理攻擊 100 時的 22），秒、公尺、半角弧度。介面一律換算成實際傷害，不顯示倍率。
// mine＝這一招由代理提的初值欄位（製作人還沒定案）；沒列在 mine 的數字都是製作人 12-23 定案，改動要先問他。
// was＝被第三輪平衡（Claude 與 Astra 同意，map/dev/docs/skills020_round3.md 在 astra/skills-round3）改掉的製作人原定值，等他點頭；總表會並列新舊。

export const UNIT = 22 // 1 倍的傷害
export const FREE = '' // 不限武器

// kind：phys 物理攻擊、ranged 物理攻擊再乘命中的遠程加成、magic 魔法攻擊
// shape（判定範圍）
//   circle 自己周圍 r｜arc 前方 range、半角 arc｜lane 前方 len、寬 w｜path 突進走過的路、寬 w｜spot 前方最遠 dist、半徑 r
//   shot 飛行物 range／speed／半徑 w，pierce 可再穿過幾隻（Infinity＝全穿），boom 命中後爆開半徑，homing 追蹤
//   chain 射程 range，最多再跳 jumps 次、每次 hop 公尺內、傷害乘 fall
// guard：win 秒數、arc 格擋半角、cap 擋下的傷害最多加多少（依階級，固定值，不再乘攻擊力與升階）
// force 僵直條的招式力（規範 G 的單位：輕擊 1、重斬 4，多人封包上限 6）｜brk 能打斷預備動作｜push 推開力道
const T = 1.15 // 前方扇形的常用半角

export const NEW = {
  // ---------------- 雙手劍 ----------------
  gsSweep: {
    name: '迴身橫掃', wp: 'gs', col: 0x5b8df2, lv: 3, req: { str: 16 }, x: 1.9, cd: 5, mp: 9, cast: 0.75, at: 0.36,
    shape: { t: 'circle', r: 3.2 }, force: 2, brk: 1, push: 3, mine: ['mp', 'cast', 'at', 'force', 'brk', 'push'],
    was: { x: 1.5, cd: 6 },
    desc: '轉身橫掃一圈，周圍 {r} m 內的敵人都會受傷並被推開。',
  },
  gsCrag: {
    name: '崩山斬', wp: 'gs', col: 0xe9a94c, lv: 6, req: { str: 22, end: 14 }, x: 2.4, cd: 9, mp: 13, cast: 0.95, at: 0.52,
    shape: { t: 'lane', len: 5, w: 2.6 }, force: 6, brk: 1, push: 2, mine: ['mp', 'cast', 'at', 'w', 'force', 'brk', 'push'],
    desc: '高舉重劈，震裂前方 {len} m。累積的僵直是所有技能中最多的。',
  },
  gsLunge: {
    name: '貫虹突', wp: 'gs', col: 0x5fe0a0, lv: 5, req: { str: 20 }, x: 1.7, cd: 8, mp: 10, cast: 0.65, at: 0.34,
    shape: { t: 'path', w: 2.2 }, move: { dist: 7 }, force: 3, brk: 1, mine: ['lv', 'req', 'mp', 'cast', 'at', 'w', 'force'],
    desc: '挺劍突進 {dist} m，貫穿沿途的敵人，並打斷牠們的預備動作。',
  },
  gsGuard: {
    name: '鐵壁迎擊', wp: 'gs', rare: 1, col: 0xf0b45a, lv: 8, req: { str: 24, end: 18 }, x: 2, cd: 11, mp: 10, cast: 1.3, at: 0.95,
    shape: { t: 'arc', range: 4, arc: 2.15 }, guard: { win: 0.8, arc: 1.25, cap: [0, 32, 37, 42] }, force: 4, brk: 1, push: 4,
    mine: ['mp', 'cast', 'at', 'range', 'arc', 'force', 'brk', 'push', 'cap'],
    was: { x: 1.8, cd: 12 },
    desc: '橫劍格擋 {win} 秒，正面的攻擊完全擋下，接著反砍前方 {range} m；擋下的傷害會加進這一刀，最多加 {cap}。',
  },
  gsSever: {
    name: '斷岳斬', wp: 'gs', rare: 1, col: 0x4fd6b0, lv: 9, req: { str: 30 }, x: 2.7, cd: 11, mp: 11, cast: 0.82, at: 0.42,
    shape: { t: 'arc', range: 6, arc: 1.2 }, ignore: 0.4, force: 4, brk: 1, mine: ['lv', 'req', 'mp', 'cast', 'at', 'arc', 'force', 'brk'],
    was: { x: 2, cd: 13 },
    desc: '水平斬開前方 {range} m，無視目標 {ignore}% 防禦。',
  },
  gsWave: {
    name: '破空巨刃', wp: 'gs', rare: 1, col: 0x69e6c8, lv: 10, req: { str: 30 }, x: 3.0, cd: 14, mp: 16, cast: 1.45, at: 1.1,
    charge: 1, shape: { t: 'shot', range: 9, speed: 24, w: 1.3, pierce: Infinity }, force: 4, brk: 1,
    mine: ['mp', 'cast', 'at', 'speed', 'w', 'force', 'brk'],
    was: { cd: 16 },
    desc: '蓄力 {charge} 秒，揮出巨大的劍氣，貫穿前方 {range} m 的所有敵人。蓄力時被打中會中斷。',
  },
  gsSky: {
    name: '裂天劍', wp: 'gs', rare: 1, col: 0x7ce9c4, lv: 10, req: { str: 32, end: 16 }, x: 2.9, cd: 16, mp: 14, cast: 1.15, at: 0.7,
    shape: { t: 'spot', dist: 10, r: 4 }, force: 4, brk: 1, mine: ['lv', 'req', 'mp', 'cast', 'at', 'force', 'brk'],
    was: { x: 2.6, cd: 18 },
    desc: '召下光劍，劈在前方 {dist} m 內的目標上，周圍 {r} m 一起受傷。',
  },
  // ---------------- 雙刀 ----------------
  twCross: {
    name: '交叉斬', wp: 'tw', col: 0xf0416a, lv: 3, req: { agi: 14 }, x: 0.8, n: 2, gap: 0.14, cd: 4, mp: 7, cast: 0.5, at: 0.18,
    shape: { t: 'arc', range: 3.2, arc: T }, force: 1, mine: ['mp', 'cast', 'at', 'gap', 'range', 'arc', 'force'],
    desc: '雙刀交叉連斬 {n} 刀，掃過前方 {range} m。',
  },
  twFlow: {
    name: '流影步', wp: 'tw', col: 0x46d8ec, lv: 5, req: { agi: 20 }, x: 1.5, cd: 7, mp: 7, cast: 0.42, at: 0.28,
    shape: { t: 'path', w: 2.0 }, move: { dist: 4, pass: 'small' }, force: 2, mine: ['mp', 'cast', 'at', 'w', 'force'],
    was: { x: 1.3 },
    desc: '貼地滑行 {dist} m 並斬過沿途的敵人，可以穿過小型野獸。',
  },
  twWhirl: {
    name: '旋刃', wp: 'tw', col: 0xc06af0, lv: 6, req: { agi: 22 }, x: 0.55, n: 4, gap: 0.17, cd: 9, mp: 11, cast: 1.0, at: 0.26,
    shape: { t: 'circle', r: 3 }, air: [0.15, 0.85], force: 1, mine: ['lv', 'req', 'x', 'n', 'gap', 'cd', 'mp', 'cast', 'at', 'r', 'air', 'force'],
    desc: '升空旋轉，連斬周圍 {r} m {n} 次。在空中時，地面的攻擊打不到你。',
  },
  twSunder: {
    name: '裂甲', wp: 'tw', rare: 1, col: 0xd98a3a, lv: 7, req: { agi: 24, str: 10 }, x: 2.2, cd: 10, mp: 7, cast: 0.5, at: 0.24,
    shape: { t: 'arc', range: 3.2, arc: 0.9 }, sunder: { k: 0.5, dur: 5 }, force: 3, brk: 1,
    mine: ['lv', 'req', 'x', 'cd', 'mp', 'cast', 'at', 'range', 'arc', 'force', 'brk'],
    desc: '撕開護甲，目標防禦降低 {sunder}%，持續 {sdur} 秒。重複命中只會重新計時，不會疊加。',
  },
  twFlurry: {
    name: '亂舞', wp: 'tw', rare: 1, col: 0xb25cf0, lv: 8, req: { agi: 26, acc: 14 }, x: 0.42, n: 6, gap: 0.16, last: { crit: 1 }, cd: 11, mp: 13,
    cast: 1.12, at: 0.14, shape: { t: 'arc', range: 3.3, arc: 2.15 }, cancel: 'dodge', force: 0.5,
    mine: ['mp', 'cast', 'at', 'gap', 'range', 'arc', 'force'],
    was: { x: 0.45 },
    desc: '連斬 {n} 刀，最後一刀必定暴擊。途中可以翻滾取消。',
  },
  twBack: {
    name: '背襲', wp: 'tw', rare: 1, col: 0x9d5cf2, lv: 10, req: { agi: 32, acc: 18 }, x: 1.8, back: 0.5, cd: 14, mp: 13, cast: 0.55, at: 0.28,
    shape: { t: 'arc', range: 3, arc: 0.9 }, blink: { range: 10, at: 0.12, gap: 0.9 }, force: 3, brk: 1,
    mine: ['mp', 'cast', 'at', 'range', 'arc', 'blink', 'force', 'brk'],
    was: { x: 2 },
    desc: '閃到 {blink} m 內目標的背後刺出一擊；從背後命中時傷害提高 {back}%。',
  },
  // ---------------- 弓 ----------------
  bowQuick: {
    name: '快射', wp: 'bo', kind: 'ranged', col: 0xbfe6f0, lv: 2, req: { acc: 8, agi: 6 }, x: 0.6, n: 2, gap: 0.3, cd: 4, mp: 7, cast: 0.8, at: 0.28,
    shape: { t: 'shot', range: 24, speed: 46, w: 0.35, pierce: 0 }, force: 0.5, mine: '*',
    desc: '{gap} 秒內連射 {n} 箭，射程 {range} m。',
  },
  bowCharge: {
    name: '蓄力射', wp: 'bo', kind: 'ranged', col: 0xf2b04a, lv: 3, req: { acc: 14 }, x: 2.5, min: 1, hold: { min: 0.25, full: 1.2, max: 3, move: 0.45 }, cd: 8, mp: 12,
    cast: 0.4, at: 0.06, shape: { t: 'shot', range: 28, speed: 52, w: 0.4, pierce: 1 }, force: 3, brk: 1, mine: '*',
    desc: '按住拉滿弓再放開。拉滿時傷害最高，並會穿過第一隻敵人再打中一隻。',
  },
  bowPierce: {
    name: '穿甲箭', wp: 'bo', kind: 'ranged', col: 0x9ab4c8, lv: 6, req: { acc: 20 }, x: 1.7, cd: 8, mp: 12, cast: 0.85, at: 0.45, ignore: 0.5,
    shape: { t: 'shot', range: 26, speed: 50, w: 0.4, pierce: 0 }, force: 3, brk: 1, mine: '*',
    desc: '射出沉重的破甲箭，無視目標 {ignore}% 防禦。',
  },
  bowHop: {
    name: '後躍射擊', wp: 'bo', kind: 'ranged', col: 0x86d96a, lv: 4, req: { acc: 14, agi: 9 }, x: 1.4, cd: 7, mp: 10, cast: 0.6, at: 0.3,
    move: { dist: -5, until: 0.3 }, safe: [0, 0.3], shape: { t: 'shot', range: 24, speed: 46, w: 0.35, pierce: 0 }, force: 2, brk: 1, mine: '*',
    desc: '向後躍開 {dist} m，在半空射出一箭並打斷目標的預備動作。躍起時不會受傷。',
  },
  bowRain: {
    name: '箭雨', wp: 'bo', kind: 'ranged', rare: 1, col: 0xe8954a, lv: 9, req: { acc: 26, agi: 18 }, x: 0.5, n: 6, gap: 0.5, delay: 0.45, cd: 16, mp: 22, cast: 0.95, at: 0.45,
    shape: { t: 'spot', dist: 20, r: 4 }, stay: 1, force: 0.5, mine: '*',
    desc: '朝天放箭，{dist} m 內的指定地點落下 {n} 波箭雨，每波打中周圍 {r} m 的敵人。',
  },
  bowTriple: {
    name: '三重箭', wp: 'bo', kind: 'ranged', rare: 1, col: 0x57cfe0, lv: 6, req: { acc: 20, agi: 12 }, x: 1, n: 3, gap: 0.09, cd: 16, mp: 12, cast: 0.7, at: 0.28,
    shape: { t: 'shot', range: 24, speed: 46, w: 0.35, pierce: 0 }, force: 1, mine: '*',
    desc: '一口氣射出 {n} 箭，射程 {range} m。',
  },
  bowBind: {
    name: '縛影箭', wp: 'bo', kind: 'ranged', rare: 1, col: 0x9a5cf0, lv: 8, req: { acc: 24, agi: 14 }, x: 2.2, cd: 15, mp: 9, cast: 0.75, at: 0.38,
    shape: { t: 'shot', range: 22, speed: 44, w: 0.35, pierce: 0 }, root: { dur: 2, elite: 1 }, force: 2, brk: 1, mine: '*',
    desc: '射中影子，把目標釘在原地 {root} 秒（菁英 {rootE} 秒）；期間牠仍會攻擊身邊的人。',
  },
  bowEagle: {
    name: '穿雲鷹擊', wp: 'bo', kind: 'ranged', rare: 1, col: 0xf0c552, lv: 10, req: { acc: 32, agi: 18 }, x: 3.0, cd: 16, mp: 18, cast: 1.3, at: 0.9,
    shape: { t: 'shot', range: 30, speed: 40, w: 1.1, pierce: Infinity }, force: 4, brk: 1, mine: '*',
    desc: '射出化為巨鷹的一箭，貫穿 {range} m 直線上的所有敵人。',
  },
  // ---------------- 法杖（火球術、魔法飛彈沿用現有數值，見 KEEP） ----------------
  iceSpear: {
    name: '冰槍', wp: 'st', kind: 'magic', el: 'ice', col: 0x9fe3ff, lv: 4, req: { int: 16 }, x: 1.5, cd: 5, mp: 10, cast: 0.6, at: 0.32,
    shape: { t: 'shot', range: 22, speed: 28, w: 0.4, pierce: 0 }, slow: { k: 0.3, dur: 3, elite: 2, boss: 1 }, force: 1, mine: '*',
    desc: '投出冰槍，命中後目標移動變慢 {slow}%，持續 {sldur} 秒。',
  },
  thunder: {
    name: '雷擊', wp: 'st', kind: 'magic', el: 'bolt', col: 0xffe27a, lv: 7, req: { int: 22 }, x: 1.9, cd: 8, mp: 15, cast: 0.85, at: 0.48,
    shape: { t: 'spot', dist: 20, r: 1.6 }, stag: 0.8, force: 3, brk: 1, mine: '*',
    desc: '落雷劈中 {dist} m 內的目標，打斷預備動作並麻痺牠。',
  },
  nova: {
    name: '震退波', wp: 'st', kind: 'magic', el: 'none', col: 0xa58bf0, lv: 5, req: { int: 18 }, x: 1.2, cd: 8, mp: 14, cast: 0.6, at: 0.3,
    shape: { t: 'circle', r: 4.8 }, force: 3, brk: 1, push: 9, mine: '*',
    desc: '放出魔力震波，傷害並推開周圍 {r} m 內的敵人，打斷牠們的預備動作。',
  },
  frostBloom: {
    name: '霜華綻放', wp: 'st', kind: 'magic', el: 'ice', rare: 1, col: 0x86d4ff, lv: 8, req: { int: 26 }, x: 2.3, cd: 14, mp: 22, cast: 1.05, at: 0.58,
    shape: { t: 'spot', dist: 16, r: 4 }, slow: { k: 0.5, dur: 4, elite: 2.7, boss: 1.3 }, force: 3, brk: 1, mine: '*',
    desc: '冰晶在 {dist} m 內的目標腳下綻開，周圍 {r} m 受到冰傷，移動變慢 {slow}%，持續 {sldur} 秒。',
  },
  chainBolt: {
    name: '連鎖閃電', wp: 'st', kind: 'magic', el: 'bolt', rare: 1, col: 0xc48bff, lv: 9, req: { int: 28 }, x: 2.25, cd: 10, mp: 18, cast: 0.85, at: 0.42,
    shape: { t: 'chain', range: 18, jumps: 3, hop: 6, fall: 0.75 }, force: 2, brk: 1, mine: '*',
    desc: '閃電擊中 {range} m 內的目標，再跳到附近最多 {jumps} 隻敵人，每跳一次傷害減少 {fall}%。',
  },
  meteor: {
    name: '隕火', wp: 'st', kind: 'magic', el: 'fire', rare: 1, col: 0xff7a3a, lv: 10, req: { int: 34 }, x: 2.35, cd: 18, mp: 23, cast: 1.4, at: 0.9, delay: 0.5,
    shape: { t: 'spot', dist: 20, r: 4.5 }, stay: 1, force: 5, brk: 1, push: 3, mine: '*',
    desc: '召喚燃燒的隕石，砸向 {dist} m 內的目標，周圍 {r} m 受到重創。',
  },
}
for (const id in NEW) {
  const S = NEW[id]
  S.id = id
  S.kind ||= 'phys'
  S.n ||= 1
}

// ---------------- 現有技能 ----------------
// 傷害、魔力、冷卻仍以 combat.js 的 SK 為準，這裡只記「歸哪一類、要拿什麼、怎麼學」，不抄第二份數字。
// 學習條件照正式版：等級＋1 顆基礎天賦球，不看能力（任務 01 會教第一招）。wp 沒寫＝不限武器。
export const KEEP = {
  cleave: { name: '重斬', wp: 'sw', lv: 1 }, dash: { name: '突進斬', wp: 'sw', lv: 2 }, quake: { name: '震地踏', wp: 'sw', lv: 3 }, flurry: { name: '連斬', wp: 'sw', lv: 4 }, pierce: { name: '穿刺', wp: 'sw', lv: 5 },
  blade: { name: '飛刃', wp: 'sw', lv: 5 }, kick: { name: '破勢踢', wp: 'sw', lv: 6 }, judge: { name: '審判之劍', wp: 'sw', lv: 7 }, reap: { name: '收割揮擊', wp: 'sw', lv: 8 },
  fire: { name: '火球術', wp: 'st', el: 'fire', lv: 6 }, missile: { name: '魔法飛彈', wp: 'st', el: 'none', lv: 9 },
  wall: { name: '鐵壁', aid: 'guard', lv: 3 }, heal: { name: '治癒之光', aid: 'heal', lv: 4 }, warcry: { name: '戰吼', aid: 'buff', lv: 7 }, blink: { name: '影步', aid: 'buff', lv: 8 },
  enFire: { name: '火焰附魔', aid: 'ench', lv: 5, noTier: 1 }, enIce: { name: '冰霜附魔', aid: 'ench', lv: 8, noTier: 1 },
}

// 普攻體力係數：雙刀三段 0／3／7 → 0／1.5／3.5，再乘角色的體力消耗倍率，保留小數；技能、跳躍、翻滾不套
export const LIGHT_STAMINA = { tw: 0.5 }
export const lightCost = (hand, cost) => cost * (LIGHT_STAMINA[hand] ?? 1)

// ---------------- 等製作人點頭的既有招調整（第三輪） ----------------
// RULE.tune 沒開就完全照正式版。開了以後：收割揮擊半角、火球 8 級起的耗魔、魔法飛彈傷害、智力 44 以上的法術成長。
// 一律回傳新物件，不改 combat.js 共用的 SK。mpUp＝幾級起要多少魔力，介面用來提前說明
export const TUNE = { reap: { arc: 1.92 }, missile: { dmg: 10 }, fire: { mpUp: { lv: 8, mp: 22 } } }
export function tuned(id, S, lv) {
  const q = RULE.tune ? own(TUNE, id) : null
  return !q ? S : { ...S, ...q, ...(q.mpUp && lv >= q.mpUp.lv ? { mp: q.mpUp.mp } : {}) }
}
// 法術攻擊力倍率：第 6～44 點每點 +1.25%，之後每點 +0.1%。只給法杖攻擊用，治療等其他來源不動
export const spellGrowth = int => { const u = Math.max(0, int - 5); return 1 + 0.0125 * Math.min(u, 39) + 0.001 * Math.max(u - 39, 0) }

// ---------------- 學習與升階 ----------------
export const TIER = {
  max: 3,
  mul: [0, 1, 1.15, 1.3], // 傷害、治療（12-13 製作人定的三段）
  cd: [0, 1, 1, 0.9], // 冷卻
  orb: [0, 0, 1, 1], // 基礎技能第 2、3 階各 1 顆基礎天賦球；第一次學要不要球看 RULE.firstOrb
  rareOrb: [0, 1, 1, 1], // 稀有技能：學會與升階各 1 顆「自己那一招」的稀有天賦球
}
// 等製作人決定的五件事。改這裡，規則、提示與技能視窗一起變；目前的值＝還沒決定前的現況
//   firstOrb 基礎技能第一次學要幾顆球 [新技能, 現有技能]｜staffMagic 火球術、魔法飛彈要不要拿法杖｜missileLv 魔法飛彈幾級能學
//   swordRare 單手劍原有的哪幾招算稀有：改吃自己的稀有天賦球（學會與升階），拿單手劍打怪也掉這幾招的球。已經學會的不受影響
//   tune 既有招的第三輪調整（TUNE、spellGrowth）
export const RULE = { firstOrb: [0, 1], staffMagic: true, missileLv: 9, swordRare: ['judge', 'reap', 'blade'], tune: false }
// 稀有天賦球：[一般怪, 菁英]，再乘幸運倍率。每次擊倒只擲一次，中了才決定是哪一招
export const RARE_DROP = [0.01, 0.03]

// ---------------- 技能視窗分類（製作人 12-23 定案） ----------------
export const TABS = [
  { name: '劍技', subs: [['sw', '單手劍'], ['gs', '雙手劍'], ['tw', '雙刀']] },
  { name: '弓術', subs: [['bo', '']] },
  { name: '魔法', subs: [['fire', '火'], ['ice', '冰'], ['bolt', '雷'], ['none', '無屬性']] },
  { name: '輔助', subs: [['guard', '防禦'], ['heal', '治療'], ['buff', '增益'], ['ench', '附魔']] },
]
export const WEAPON = { sw: '單手劍', gs: '雙手劍', tw: '雙刀', bo: '弓', st: '法杖' }
export const STAT = { str: '力量', agi: '敏捷', acc: '命中', int: '智力', luk: '幸運', end: '耐力' }

const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : null)
export const IDS = Object.keys(NEW)
export const RARE = IDS.filter(id => NEW[id].rare)
export const isRare = id => !!own(NEW, id)?.rare || RULE.swordRare.includes(id)
export const rares = () => [...RARE, ...RULE.swordRare]
// 任何技能的共同資料；不認得的（別的版本、獨門來源）回 null，畫面與規則都當作沒有這招
export const infoOf = id => own(NEW, id) || own(KEEP, id)
export const weaponOf = id => (!RULE.staffMagic && (id === 'fire' || id === 'missile') ? FREE : infoOf(id)?.wp || FREE)
export const levelOf = id => (id === 'missile' ? RULE.missileLv : infoOf(id)?.lv)
export const subOf = id => {
  const S = infoOf(id)
  return !S ? '' : S.aid || (S.wp === 'st' ? S.el : S.wp)
}
// 一頁的內容：[{ sub, name, basic: [id], rare: [id] }]，照學習等級排
export function pageOf(tab) {
  const all = [...Object.keys(KEEP), ...IDS].sort((a, b) => levelOf(a) - levelOf(b))
  return TABS[tab].subs.map(([sub, name]) => {
    const ids = all.filter(id => subOf(id) === sub)
    return { sub, name, basic: ids.filter(id => !isRare(id)), rare: ids.filter(isRare) }
  })
}
// 這個欄位是不是代理提的初值（總表標「我提的」）
export const proposed = (id, key) => {
  const m = NEW[id]?.mine
  return m === '*' || !!m?.includes(key)
}

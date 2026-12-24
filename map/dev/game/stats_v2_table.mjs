// 12-21 新數值系統 v2 設定表（0.17 起為正式規則：六能力、千羽迴信、僵直條）。
// 數值要改就改這裡；公式在 stats_v2.mjs，戰鬥只留掛鉤（combat.js 搜尋 SV2）。
// 規格來源：製作人 12-21 決定、dev/docs/stats_v2/README.md（Astra 試算）、dev/docs/stats_v2/claude_draft.md。
// 這個檔案不 import 任何東西：index.html 在遊戲腳本開跑前就要讀它（正式規則的決定與怪物表）。

// 正式規則由發行版本決定，不看網址參數：玩家模組（combat.js 載入 stats_v2.mjs）與怪物表（applyMobs）共用這一個決定。
// 0.17 起新數值是正式預設；要退回舊制只能改這裡並重新發行，正式站有無參數結果完全一樣。
export const RELEASE = '0.17'
export const V2_RELEASE = true
// 12-22 製作人 22:07 同意：沼背獸和夜鉤猞一樣，主角倒下或逃開後停在剩下的血量，回來接著打；重新整理網頁才會從滿血開始。
export const MARSH_KEEP_HP = true

export const V2 = {
  // 六項能力：百分比加成從第 6 點起算（起始 5 點不算）；防禦分母、怪物攻勢、掉落用總點數（README「六項能力怎麼算」）。
  // 僵直條改照第一幕規範 G／IU：數值在 stagger.mjs（照 dev/docs/stagger/stagger.json），這張表不再放僵直值、配點比例與招式僵直力。
  per: {
    str: 0.0125, // 力量：每點物理攻擊 +1.25（面板起始 100；製作人 12-23 00:15，原本 +1）
    int: 0.0125, // 智力：每點魔法攻擊 +1.25（同上）
    ranged: 0.01, // 命中：遠程與弓術傷害 +1%／點
    crit: 0.001, // 命中：暴擊率 +0.1%／點
    pen: 0.001, // 命中：破甲 +0.1%／點
    critDmg: 0.005, // 幸運：暴擊傷害 +0.5%／點（+0.005 倍）
    cd: 0.005, // 智力：技能冷卻 −0.5%／點
  },
  crit: { base: 0.05, cap: 0.75, dmg: 1.5, dmgCap: 2.5 }, // 暴擊率 5% 起、上限 75%（先算裝備與招式倍率再封頂）；暴擊傷害 1.5 倍起、上限 2.5 倍
  cdCap: 0.2, // 技能冷卻最多 −20%
  miss: { slope: 0.005, cap: 0.3 }, // 敏捷缺命中支撐：每缺 1 點普攻失手 +0.5%，上限 30%（技能不擲失手）
  dodge: { every: 10, add: 0.01 }, // 敏捷：每 10 點（第 6 點起算）完美閃避判定 +0.01 秒
  // 防禦：剩餘傷害比例＝max(floor, B ÷ (B＋折後防禦))，B＝base＋k×攻擊方屬性，折後防禦＝防禦×(1−破甲率)。不跟等級算。
  // 玩家打怪：物理看力量、魔法看智力、純遠程看命中（README 建議）。怪物打玩家：屬性換成怪物「攻勢」，玩家防禦＝耐力總值。
  def: { base: 50, k: 2, floor: 0.1 },
  // 幸運掉落倍率＝min(cap, 1＋幸運總值×per)。12-21 製作人定案：每點 +0.1%，最多 1.5 倍
  luck: { per: 0.001, cap: 1.5 },
  // 怪物：hp 生命、def 防禦、offense 攻勢。hp、dmg 是最終值（取代 combat.js 的全域倍率結果）；沒寫 dmg 的怪物攻擊力不變。12-21 製作人確定採用。
  // dmg＝製作人說的「攻擊」：C.dmg × 招式倍率 × 0.9～1.1 再過防禦與等差，就是主角扣的血（mobHits → hurtHero）。
  // 第一幕四種的僵直條長（固定抗性 C）在 stagger.mjs 的 G.species（規範 G／IU），舊配點比例案的 full 已取消，不可再乘。
  mobs: {
    boar: { hp: 192, def: 25, offense: 9 },
    wolf: { hp: 310, def: 10, offense: 8 },
    deer: { hp: 178, def: 5, offense: 8 },
    capy: { hp: null, def: 5, offense: 8 }, // 普通草食獸沿用野鹿防禦與攻勢，血量隨等級
    // 12-22 製作人 16:30：血 3000 → 2500、攻擊 108 → 66
    lynx: { hp: 2500, dmg: 66, def: 30, offense: 8 },
    // 0.17 岩羊（野外怪）：待平衡（比照野鹿）——防禦 5、攻勢 8 照野鹿；生命維持岩羊自己的設定（hp: null 不改）。僵直條在 stagger.mjs 的 G.species.ibex
    ibex: { hp: null, def: 5, offense: 8 },
    // 沼背獸（第二幕主線 09 首領，地圖物種代號 marsh）：index.html 建好 MOBCB.marsh 後套這一列。
    // 防禦 25＝同野豬，待平衡。12-22 製作人 16:30：血 5600 → 4400、攻擊 64 → 56。原定僵直值 90（第二幕不在 G／IU 範圍，目前不建僵直條）
    swamp: { name: '沼背獸', hp: 4400, dmg: 56, def: 25, offense: 8, poise: 90 },
  },
  offense: 8, // 表外怪物的預設攻勢
  // 天賦球掉落（每樣各擲一次，機率×幸運倍率，最多 100%）：[一般怪, 菁英]。升級固定給的球照舊，不重複發
  // 稀有天賦球目前沒有用途：0.17 先關掉掉落（製作人 12-21 決定），rc_grow 的 orbR 欄位保留相容
  orbs: { basic: [0.05, 0.15], rare: [0, 0] },
  // 能力面板的技能預覽：以這個防禦的目標估算（灰狼）；「受到的傷害」以攻勢 8 估算
  preview: { def: 10, offense: 8 },
  // 〈千羽迴信〉12-21 製作人定案「中間版」。規則在 senba.mjs。
  senba: {
    cranes: 12, every: 0.6, dur: 8, range: 15, // 12 隻紙鶴、每 0.6 秒飛一隻、環繞 8 秒、找 15 公尺內的敵人
    fly: 0.3, // 紙鶴飛到目標的秒數（追蹤必中；畫面用，規格沒指定）
    dmg: 28, // 每隻 28×（1＋力量或智力較高者×1.25%），必中，無視 30% 防禦
    ignoreDef: 0.3,
    burstEvery: 4, burstMax: 3, burstR: 4, burstDmg: 80, burstPoise: 0.4, // 同一隻被 4 隻命中就爆裂：4 公尺 80、中心僵直條 +40%×條長（= G.fixedFraction.senbaCenterBurst）；每次施放最多爆 3 次
    guard: 0.2, // 環繞期間受到的傷害 −20%（與其他減傷相乘）
    mp: 40, cd: 60, tiers: 0, // 魔力 40、冷卻 60 秒、不能升階
  },
}

// 正式倍率結算後、建立第一隻野獸前套一次（index.html 戰鬥區塊之後；V2_RELEASE 為 true 才套）
export function applyMobs(mobs, table = V2.mobs) {
  for (const sp in table) {
    const t = table[sp], C = mobs[sp]
    if (!C) continue
    if (t.hp != null) C.hp = t.hp
    if (t.dmg != null) C.dmg = t.dmg
    if (t.def != null) C.armor = t.def
    C.offense = t.offense
  }
  return mobs
}

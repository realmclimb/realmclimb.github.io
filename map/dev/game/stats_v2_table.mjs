// 12-21 新數值系統 v2 設定表（只在網址加 ?stats=v2 時生效，預定 0.17 上線）。
// 數值要改就改這裡；公式在 stats_v2.mjs，戰鬥只留掛鉤（combat.js 搜尋 SV2）。
// 規格來源：製作人 12-21 決定、dev/docs/stats_v2/README.md（Astra 試算）、dev/docs/stats_v2/claude_draft.md。
// 這個檔案不 import 任何東西：試玩隔離（balance_trial.mjs）在遊戲腳本開跑前就要讀怪物表。

export const V2 = {
  // 六項能力：百分比加成從第 6 點起算（起始 5 點不算）；防禦分母、怪物攻勢、僵直、掉落用總點數（README「六項能力怎麼算」）
  per: {
    str: 0.01, // 力量：物理攻擊 +1%／點
    int: 0.01, // 智力：魔法攻擊 +1%／點
    ranged: 0.01, // 命中：遠程與弓術傷害 +1%／點
    crit: 0.001, // 命中：暴擊率 +0.1%／點
    pen: 0.001, // 命中：破甲 +0.1%／點
    critDmg: 0.005, // 幸運：暴擊傷害 +0.5%／點（+0.005 倍）
    cd: 0.005, // 智力：技能冷卻 −0.5%／點
    poise: 0.005, // 力量：每刀僵直累積 ×（1＋力量×0.5%），用總點數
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
  // 怪物：hp 生命、def 防禦、offense 攻勢、poise 僵直值、full 配點比例案「全投力量」時的僵直倍率。
  // hp 是最終值（取代 combat.js 的全域倍率結果）；攻擊力（dmg）不變。12-21 製作人確定採用。
  // 12-21 全表重算（dev/docs/stats_v2/monster_table.md；node dev/game/stats_v2_sim.mjs 第四節）：
  //   各怪在「主要遭遇等級」內，擊殺時間與承傷都在現行 ±10%。野豬照製作人定案；夜鉤猞維持現狀難度（不變簡單）。
  //   野鹿 178→160、灰狼 310→292：原值只對準初遇等級，Lv3（鹿）、Lv4～5（狼）會慢 13～20%，改成整段置中。
  mobs: {
    boar: { hp: 192, def: 25, offense: 9, poise: 10, full: 1.2 }, // 製作人定案
    wolf: { hp: 292, def: 10, offense: 8, poise: 20, full: 1.5 },
    deer: { hp: 160, def: 5, offense: 8, poise: 8, full: 1.5 },
    lynx: { hp: 3000, def: 30, offense: 8, poise: 60, full: 0.85 },
    // 沼背獸（第二幕主線 09 首領，物種代號 marsh，同 claude-act2 的 MOBCB.marsh）：現行 5,600 生命、防禦 ÷1.25 → 3,280／40。
    //   注意：claude-act2 在 trial?.apply(MOBCB) 之後才用野豬複製出 MOBCB.marsh，接 v2 時要在建立後再套一次 applyMobs，不然會帶到野豬的防禦與攻勢。
    marsh: { name: '沼背獸', hp: 3280, def: 40, offense: 8, poise: 90, full: 0.85 },
    // 岩羊（野外怪，claude-ibex 接線中，物種代號 ibex）：比野鹿難、比野豬簡單。現行系統建議值見 monster_table.md（Lv.2、生命 180、攻擊 15）
    ibex: { name: '岩羊', hp: 157, def: 15, offense: 8, poise: 8, full: 1.5 },
  },
  offense: 8, // 表外怪物的預設攻勢
  // 僵直條：被打累積，滿了僵直 stun 秒（不能攻擊、被打必暴擊、這段時間不加條）；
  // idle 秒沒被打後每秒回落僵直值的 decay；僵直結束後 half 秒內累積 ×halfK；致死刀不算僵直。
  poise: { stun: 1, idle: 3, decay: 0.15, half: 8, halfK: 0.5 },
  // 配點比例案（README 第 80 行）：看升級獲得的點數中投力量的比例（不含起始值、不含外觀）。
  // 比例 ≤ low.ratio 乘 low.mul；全投乘各怪物的 full；中間線性增加；Lv1 一律 low.mul。
  alloc: { ratio: 0.5, mul: 0.1, perLevel: 10 },
  // 招式僵直力（未列的招式不加條，但命中會中止回落）。heavy＝蓄力重劈沒蓄滿、heavyFull＝滿蓄，中間照蓄力比例
  force: { light: 1, light3: 2, heavy: 3, heavyFull: 5, kick: 4, cleave: 4, judge: 4, quake: 6, flurry: 0.5, missile: 0.5 },
  // 天賦球掉落（每樣各擲一次，機率×幸運倍率，最多 100%）：[一般怪, 菁英]。升級固定給的球照舊，不重複發
  orbs: { basic: [0.05, 0.15], rare: [0.01, 0.03] },
  // 能力面板的技能預覽：以這個防禦的目標估算（灰狼）；「受到的傷害」以攻勢 8 估算
  preview: { def: 10, offense: 8 },
  // 〈千羽迴信〉12-21 製作人定案「中間版」。第二階段才做技能本體，這裡先記常數。
  senba: {
    cranes: 12, every: 0.6, dur: 8, range: 15, // 12 隻紙鶴、每 0.6 秒飛一隻、環繞 8 秒、找 15 公尺內的敵人
    dmg: 28, // 每隻 28×（1＋力量或智力較高者×1%），必中，無視 30% 防禦
    ignoreDef: 0.3,
    burstEvery: 4, burstMax: 3, burstR: 4, burstDmg: 80, burstPoise: 0.4, // 同一隻被 4 隻命中就爆裂：4 公尺 80、僵直條 +40%；每次施放最多爆 3 次
    guard: 0.2, // 環繞期間受到的傷害 −20%（與其他減傷相乘）
    mp: 40, cd: 60, tiers: 0, // 魔力 40、冷卻 60 秒、不能升階
  },
}

// 試玩隔離套用：正式倍率結算後、建立各隻野獸前改怪物表（index.html 的 trial?.apply(MOBCB)）
export function applyMobs(mobs, table = V2.mobs) {
  for (const sp in table) {
    const t = table[sp], C = mobs[sp]
    if (!C) continue
    if (t.hp != null) C.hp = t.hp
    if (t.def != null) C.armor = t.def
    C.offense = t.offense
    C.poise = t.poise
  }
  return mobs
}

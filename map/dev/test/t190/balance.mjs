// 從 map/ 執行。只讀常數及地圖公式，不載入畫面、不寫存檔。
import { readFileSync } from 'node:fs'
import { runInNewContext } from 'node:vm'
import * as C from '../../game/act_stats.mjs'
import { SPECIES, rollKill } from '../../game/loot.mjs'
import { SHOPS } from '../../game/inventory.mjs'
import { ALL_SWORDS } from '../../game/sword_styles.mjs'
import { TIERS, CLOAKS } from '../../../../js/data06.js'
const code = readFileSync('dev/combat/combat.js', 'utf8')
const section = (a, b) => code.slice(code.indexOf(a), code.indexOf(b, code.indexOf(a)))
const {
  MOBCB: M,
  M1H,
  SK,
  SK_UNLOCK,
} = runInNewContext(
  [
    section('const MOBCB=', 'const mobDef='),
    section('const at=(name', 'const MHSET='),
    section('const SK={', 'const SK_KEYS='),
    section('Object.assign(SK,{', '// 技能圖示'),
    section('Object.assign(SK,{\n wall:', 'Object.assign(HCLIP,'),
    section('const SK_UNLOCK=', 'const skLocked='),
    '({MOBCB,M1H,SK,SK_UNLOCK})',
  ].join('\n'),
)
const log = console.log
const row = (...x) => log('|' + x.join('|') + '|')
const head = (...x) => {
  log('')
  row(...x)
  row(...x.map(() => '---'))
}
const round = Math.round,
  pct = (v) => round(v * 1000) / 10 + '%',
  fmt = (x) => +x.toFixed(2)
log(
  '# 會議附件　實算表與三個決定\n\n[回數值總表](README.md) · 以 map 為工作目錄，執行 node dev/test/t190/balance.mjs > dev/docs/t190/numbers.md 可重建。本頁草案全都沒有套入遊戲。',
)
log('\n## 野獸收益\n\n同級、幸運 5，金幣為最低至近上限取整。首殺／再殺已含試玩倍率。來源見總表「野獸」。')
head('生物', '等級', '血／攻／防除數', '速度／警戒 m', '基礎經驗', '首殺／再殺', '金幣', '每種獨立擲一次')
for (const [s, t] of Object.entries(SPECIES)) {
  const m = M[s],
    e = !!m.elite,
    l = m.lv,
    b = C.monStats(t, l, e).exp
  const xp = (n) => round(C.killExp(b, l, l, n, e) * 1.25)
  const gold = (k) => rollKill(s, l, e, 1, () => k).gold
  row(
    m.name,
    l,
    [m.hp, m.dmg, m.def].join('／'),
    m.speed + '／' + m.aggro,
    b,
    xp(0) + '／' + xp(1),
    gold(0) + '–' + gold(0.999999),
    C.MON[t].drops.map(([i, p]) => C.ITEMS[i].name + pct(p)).join('、'),
  )
}
log(
  '\n## 升級成本\n\n本體 core.js 480–493 與地圖 combat.js 76–96。等級越高，第一幕低等獸越難提供下一級的經驗。死亡欄是過保護期且當級經驗足夠時的上限。',
)
head('目前等級', '本體需求', '地圖到下一級', '到目前累計', '死亡最多扣')
let sum = 0
for (let i = 1; i <= C.LV_CAP; i++) {
  const b = C.expNeed(i),
    x = round(b * 2.625)
  if (i === C.LV_CAP) {
    row(i, '封頂', '—', sum, 0)
    break
  }
  row(i, b, x, sum, C.deathExp(i))
  sum += x
}
log('\n## 交易\n\n地圖 inventory.mjs 21–37、167–195 及 core.js 的 ITEMS。商店買得到的品項不列入出售頁。')
head('店家', '購入單價（金）')
for (const [k, list] of Object.entries(SHOPS))
  row(k === 'selene' ? '瑟琳' : '布洛克', list.map((i) => C.ITEMS[i].name + ' ' + C.ITEMS[i].buy).join('、'))
log(
  '\n野獸素材賣價（金）　' +
    [...new Set(Object.values(SPECIES).flatMap((t) => C.MON[t].drops.map((d) => d[0])))]
      .map((i) => C.ITEMS[i].name + ' ' + (C.ITEMS[i].sell || '不可賣'))
      .join('、') +
    '。',
)
log(
  '\n## 技能傷害驗算\n\n同級、能力全 5、原劍零階、無增益，照 act_stats.mjs 23–49 一次全中，計入 5% 暴擊及逐段取整。突進斬以主目標計。治癒列回血，其餘輔助不造成直接傷害。',
)
head('技能', '學習等級', '一段期望值', '每魔力收益', '假設三段冷卻（智 5／35）')
for (const [id, s] of Object.entries(SK)) {
  const x = C.expected(id, s, C.derive({ str: 5, end: 5, int: 5, acc: 5, luk: 5, agi: 5 }, 1), 5, { dmg: 1, crit: 0 })
  const tier = { ...s, cd: s.cd * 0.9, dur: s.dur ? s.dur + (id === 'warcry' ? 2 : 1) : 0 }
  row(
    s.name,
    SK_UNLOCK[id],
    x ? fmt(x) : '—',
    x ? fmt(x / s.mp) : '—',
    [0, 0.3].map((c) => fmt(C.cooldown(tier, c))).join('／'),
  )
}
log(
  '\n## 決定一　武器破防\n\n保留現有必破預備。甲只破預備、格擋，乙加試打斷普通獸已出手霸體，機率減半，只取消尚未命中的部分，不回溯已扣的血。只對原本不能破的攻擊，每次起手每個目標限擲一次，連斬不擲四次。假想獸格擋成功會擋八成，破防使這刀回到全傷。每百次預備各吃一刀、每刀都命中，另算每次有兩位玩家各一刀的情形。用機率窮舉，非真實遇敵率。',
)
head(
  '方案（原／青／赤）',
  '對象',
  '每百次中斷（單人／雙人）',
  '每百次已出手霸體中斷（單人）',
  '每刀原傷 100 打格擋平均傷害',
)
for (const [title, ps] of [
  ['現狀對照', [0, 0, 0]],
  ['甲・保守', [0.05, 0.08, 0.12]],
  ['乙・強分級', [0.1, 0.18, 0.25]],
]) {
  for (const [i, p] of ps.entries())
    row(
      title + ps.map(pct).join('／'),
      ALL_SWORDS[i].name,
      fmt(100 * p) + '／' + fmt(100 * (1 - (1 - p) ** 2)),
      title.startsWith('乙') ? fmt(50 * p) : 0,
      fmt(20 + 80 * p),
    )
}
log(
  '\n建議甲，雙人也不易跳過整段攻擊。乙讓換劍立刻有感，但兩把赤銅會斷近半預備。頭目可先排除或另測。現行野獸無舉盾，格擋欄只作未來設計比較。',
)
log(
  '\n## 決定二　防具和披肩\n\n等級 5、耐力 15，生命 220。假設鎧甲 10%、鞋 4%、手套 4%。維持現有 20% 硬上限，甲直接相加，乙把三件改為 8%、3%、3%，為披肩保留 6 個百分點。丙各件依序扣掉剩餘傷害。固定同級夜鉤猞飛撲，取浮動中點，無格擋、無回血。',
)
head('方案', '披肩', '裝備減傷', '單次失血', '倒下需要幾擊', '原始傷害承受量（不取整）')
const d = C.derive({ str: 15, agi: 10, acc: 10, int: 5, luk: 5, end: 15 }, 5)
for (const [label, fn] of [
  ['目前', (p) => p],
  ['甲', (p) => Math.min(0.2, p + 0.18)],
  ['乙', (p) => Math.min(0.2, p + 0.14)],
  ['丙', (p) => Math.min(0.2, 1 - (1 - p) * 0.9 * 0.96 * 0.96)],
]) {
  for (const [key, p] of [
    ['無', 0],
    ['狼', CLOAKS.cloak_wolf.dr],
    ['虎（未開）', CLOAKS.cloak_tiger.dr],
  ]) {
    const dr = fn(p),
      factor = d.defMul * (1 - dr),
      hit = round(M.lynx.dmg * M.lynx.moves.tiger_pounce.dmg * factor)
    row(label, key, pct(dr), hit, Math.ceil(d.maxHp / hit), fmt(d.maxHp / factor))
  }
}
log(
  '\n甲好懂，但穿滿後狼和虎等效。乙保留升級差距，虎仍有 4 個百分點溢出。丙計算較難解釋，狼也碰頂。建議乙並在換裝前列實際減傷及溢出。',
)
log(
  '\n## 決定三　三把劍的成長\n\n每把分別模擬零、一、二階。固定等級 5、力量 15、耐力 15、敏捷與命中各 10、其餘 5。反覆斜斬、橫斬、直劈，全中、無暴擊、不考慮體力與走位。逐刀依等差、防禦和武器倍率取整並扣血，最後一刀溢傷不沿用。這是命中刀數，不能直接當作秒數。',
)
head('方案', '劍', '底加成', '階加成', '總倍率', '一套打狼', '狼／豬／猞所需刀數')
for (const [label, base, steps] of [
  ['目前', ALL_SWORDS.map((s) => s.base), [0, TIERS[1].dmg, TIERS[2].dmg]],
  ['甲・換劍差距縮小', [0, 0.06, 0.12], [0, 0.08, 0.16]],
  ['乙・換劍優先', [0, 0.12, 0.25], [0, 0.05, 0.1]],
]) {
  for (const [i, b] of base.entries())
    for (const t of steps) {
      const k = (1 + b) * (1 + t)
      const sim = (m) => {
        const a = M1H.light.map((z) => round((z.dmg * d.dmgMul * k * C.lvDeal(m.lv - 5)) / m.def))
        let hp = m.hp,
          n = 0
        while (hp > 0) hp -= a[n++ % 3]
        return [a.reduce((x, y) => x + y), n]
      }
      row(
        label,
        ALL_SWORDS[i].name,
        pct(b),
        pct(t),
        k.toFixed(4),
        sim(M.wolf)[0],
        [M.wolf, M.boar, M.lynx].map((m) => sim(m)[1]).join('／'),
      )
    }
}
log(
  '\n甲讓原劍值得養，代價是換劍的驚喜較小。乙能凸顯赤銅，但 120 金直接買底傷可能比先花 210 金整備更划算。建議先看原劍二階對赤銅零階，決定要鼓勵養劍還是存錢直跳。',
)

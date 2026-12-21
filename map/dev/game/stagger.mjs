// 12-21 第一幕僵直條規範 G／IU（Astra 定案，規格在 dev/docs/stagger/README.md，數值在同目錄 stagger.json）。
// 0.17 起正式規則（stats_v2_table.mjs 的 V2_RELEASE）：stats_v2.mjs 轉出這裡的函式，combat.js 只做接線與畫面。
// G 是 stagger.json 逐字抄寫（stagger.test.mjs 逐項比對兩邊一致）；要改數值請先改規範，再同步這裡。
// 這個檔案不 import 任何東西。所有每幀會呼叫的函式（poiseTick、barStep）不建立新物件。
export const G = {
  version: 'G-IU',
  specialization: {
    attributes: ['str', 'agi', 'acc', 'int', 'luk', 'end'],
    minSpentDenominator: 10,
    minFloorDenominator: 20,
    includeUnspent: false,
    includeAppearance: false,
  },
  interpolation: 'linear',
  species: {
    wolf: {
      max: 20,
      quakeForce: 4,
      earlyDistanceDecay: true,
      breakSeconds: 0.6,
      preserveInterrupt: true,
      curve: [
        [0, 0.2], [0.5, 1.356], [0.55, 1.435], [0.6, 1.441],
        [0.65, 1.479], [0.7, 1.487], [0.75, 1.54], [0.8, 1.542],
        [0.85, 1.59], [0.9, 1.597], [0.95, 1.608], [1, 1.619],
      ],
    },
    boar: {
      max: 10,
      quakeForce: 4,
      earlyDistanceDecay: true,
      breakSeconds: 0.35,
      overflowSecondsPerBar: 1,
      breakCapSeconds: 0.65,
      preserveInterrupt: true,
      curve: [
        [0, 0.2], [0.5, 0.768], [0.55, 0.834], [0.6, 0.87],
        [0.64, 0.881], [0.666, 0.889], [0.7, 0.8925], [0.727, 0.9],
        [0.75, 0.903], [0.77, 0.905], [0.8, 0.9105], [0.82, 0.915],
        [0.85, 0.926], [0.9, 0.9275], [0.94, 0.9385], [0.95, 0.948],
        [1, 0.969],
      ],
      investmentFloor: [
        [0, 0.2], [0.5, 0.75], [0.55, 0.86], [0.6, 0.892],
        [0.65, 0.914], [0.7, 0.933], [0.75, 0.954], [0.8, 0.976],
        [0.85, 1.03], [0.9, 1.16], [0.95, 1.32], [1, 1.505],
      ],
    },
    deer: {
      max: 8,
      quakeForce: 4,
      earlyDistanceDecay: true,
      breakSeconds: 1,
      preserveInterrupt: false,
      curve: [[0, 0.2], [0.5, 0.75], [1, 1.25]],
    },
    // 0.17 岩羊（野外怪）：待平衡（比照野鹿）——曲線、條長 C＝8、距離回穩都照 deer（製作人 12-21 決定）
    ibex: {
      max: 8,
      quakeForce: 4,
      earlyDistanceDecay: true,
      breakSeconds: 1,
      preserveInterrupt: false,
      curve: [[0, 0.2], [0.5, 0.75], [1, 1.25]],
    },
    lynx: {
      max: 60,
      quakeForce: 6,
      earlyDistanceDecay: false,
      breakSeconds: 1,
      preserveInterrupt: false,
      curve: [[0, 0.9], [1, 1.4]],
    },
  },
  force: {
    light: 1, light3: 2, heavy: 3, heavyFull: 5,
    kick: 4, cleave: 4, judge: 4, flurry: 0.5, missile: 0.5,
    unlisted: 0,
  },
  fixedFraction: { senbaCenterBurst: 0.4 },
  interruptFloor: { minRawForce: 4, windSeconds: 0.6, vulnerableSeconds: 0.4 },
  decay: {
    earlySeconds: 3,
    nearMeters: 1.5,
    farMeters: 3.5,
    earlyMaxFractionPerSecond: 0.3,
    lateFractionPerSecond: 0.15,
  },
  recovery: { seconds: 8, gainMultiplier: 0.5 },
  bar: {
    heightPx: 7, gapPx: 4, fillMs: 75, fadeOutMs: 150,
    nearEnter: 0.8, nearExitBelow: 0.75, nearPulseHz: 1,
    breakPulseHz: 2, breakDimBrightness: 0.65,
    colors: {
      track: '#102129', outline: '#071219', normal: '#39D6BB',
      near: '#FFB647', break: '#FFF2C2', recovery: '#86A6C0',
    },
    showNumbers: false,
  },
}

// ---------- 1　從配點算出本刀倍率 ----------
// 折線查值：節點間直線內插，兩端取端點；剛好落在節點上直接回表值（0.666、0.727 這類不經過運算）
export function lin(curve, u) {
  const n = curve.length
  if (!(u > curve[0][0])) return curve[0][1]
  for (let i = 1; i < n; i++) {
    const c = curve[i][0]
    if (u === c) return curve[i][1]
    if (u < c) {
      const a = curve[i - 1][0], b = curve[i - 1][1]
      return b + (curve[i][1] - b) * (u - a) / (c - a)
    }
  }
  return curve[n - 1][1]
}

// 實投點數：永久能力逐屬性扣掉起始值（最低 0）。start＝起始能力（遊戲是每項 5）。
// 只能傳「已分配的永久能力」：外觀、裝備、暫時增益、未使用點數都不能算進來。
export function spentPoints(st, start) {
  let T = 0
  for (const k of G.specialization.attributes) T += Math.max(0, (st[k] ?? start[k]) - start[k])
  return { P: Math.max(0, (st.str ?? start.str) - start.str), T }
}

// 專精 x 與實投比例 r（0 ≤ P ≤ T）
export const specX = (P, T) => (T === 0 ? 0 : Math.min(1, P / Math.max(G.specialization.minSpentDenominator, T)))
export const specR = (P, T) => P / Math.max(G.specialization.minFloorDenominator, T)

// 本刀倍率 M：野豬取基礎表與實投下限表較高者，其他物種只看基礎表。已含完整配點效果，不能再乘別的配點倍率。
export function staggerMul(sp, P, T) {
  const S = G.species[sp]
  if (!S) return 0
  const B = lin(S.curve, specX(P, T))
  return S.investmentFloor ? Math.max(B, lin(S.investmentFloor, specR(P, T))) : B
}

// ---------- 招式力 F ----------
// 普通攻擊：code 0、1＝前兩刀，2＝第三刀，8＝蓄力重劈（k＝蓄力比例，夾在 0～1）；其餘未列招式 0
export function attackForce(code, k = 0) {
  const F = G.force
  if (code === 0 || code === 1) return F.light
  if (code === 2) return F.light3
  if (code === 8) return F.heavy + (F.heavyFull - F.heavy) * Math.min(1, Math.max(0, k || 0))
  return F.unlisted
}
const SKILL_FORCE = ['kick', 'cleave', 'judge', 'flurry', 'missile']
// 技能：震地踏依物種取表值，kick／cleave／judge 4，flurry／missile 每次有效命中 0.5，其餘 0
export function skillForce(id, sp) {
  if (id === 'quake') return G.species[sp]?.quakeForce ?? G.force.unlisted
  return SKILL_FORCE.includes(id) ? G.force[id] : G.force.unlisted
}

// ---------- 2　條狀態、命中與破綻 ----------
// 每隻生物一份：v 條量、max 條長 C（固定抗性）、idle 停打秒數、stun 破綻剩餘、half 恢復剩餘、D 本次破綻秒數（畫面閃爍相位用）
export function poiseNew(sp) {
  const S = G.species[sp]
  return S ? { sp, v: 0, max: S.max, idle: 0, stun: 0, half: 0, D: 0 } : null
}

const recoveryK = s => (s.half > 0 ? G.recovery.gainMultiplier : 1)
// 一般招式增量 g＝F×M×h（破綻中為 0）
export function poiseGain(F, M, s) {
  return F > 0 && M > 0 && !(s.stun > 0) ? F * M * recoveryK(s) : 0
}
// 固定比例事件（〈千羽迴信〉中心爆裂）：g＝比例×C×h，不乘 M
export function poiseFixed(frac, s) {
  return frac > 0 && !(s.stun > 0) ? frac * s.max * recoveryK(s) : 0
}

// 實際破綻秒數 D。over＝溢出比例 (raw−C)/C；st、keep、immune＝打斷前的怪物狀態（keep＝原有 stag 剩餘秒數）；
// rawF＝原始招式力（固定比例事件傳 0，不具重擊打斷下限）。野鹿、夜鉤猞直接用表值。
export function breakSeconds(sp, over, st = '', keep = 0, immune = 0, rawF = 0) {
  const S = G.species[sp]
  if (!S.preserveInterrupt) return S.breakSeconds
  let base = S.breakSeconds
  if (S.overflowSecondsPerBar) base = Math.min(S.breakCapSeconds, base + S.overflowSecondsPerBar * Math.max(0, over))
  const I = G.interruptFloor
  let floor = 0
  if (rawF >= I.minRawForce) {
    if (st === 'wind') floor = I.windSeconds
    else if (st !== 'strike' && !(immune > 0)) floor = I.vulnerableSeconds
  }
  return Math.max(base, keep > 0 ? keep : 0, floor)
}

// 非致死命中（失手不要呼叫、致死直接清掉狀態）：一律重置 idle；破綻中或 g ≤ 0 不推條。
// 滿條（raw ≥ C）當格破條一次：條鎖在 C，算出 D、設定 stun＝D，回傳 D；沒破條回傳 0。超量不結轉。
export function poiseHit(s, g, st = '', keep = 0, immune = 0, rawF = 0) {
  s.idle = 0
  if (s.stun > 0 || !(g > 0)) return 0
  const raw = s.v + g
  if (raw < s.max - EPS) {
    s.v = raw
    return 0
  }
  s.v = s.max
  const D = breakSeconds(s.sp, Math.max(0, raw - s.max) / s.max, st, keep, immune, rawF)
  s.stun = D
  s.D = D
  return D
}

// 本機與多人交棒都先取原有打斷的剩餘時間，再寫入同一段破綻。
export function poiseImpact(c, s, gain, rawF) {
  const keep = c.st === 'stag' ? Math.max(0, (c.stagD || 0) - (c.t || 0)) : 0
  return poiseHit(s, gain, c.st, keep, c.immune || 0, rawF)
}

// ---------- 3　戰鬥時間、回落與恢復 ----------
// 每個戰鬥步進在生物更新外層呼叫一次。dt＝戰鬥秒數；d＝玩家與怪物水平中心距離（不扣碰撞半徑）。
const EPS = 1e-9 // 浮點累加誤差：破綻、恢復剩不到十億分之一秒視為到期
export function poiseTick(s, dt, d) {
  if (!(dt > 0)) return
  if (s.stun > 0) {
    s.stun -= dt
    if (s.stun <= EPS) {
      s.v = 0
      s.idle = 0
      s.stun = 0
      s.half = G.recovery.seconds
    }
    return
  }
  if (s.half > 0) s.half = s.half - dt > EPS ? s.half - dt : 0
  const Y = G.decay
  const early = Math.min(dt, Math.max(0, Y.earlySeconds - s.idle))
  const late = dt - early
  let k = 0
  if (G.species[s.sp].earlyDistanceDecay) {
    const u = (d - Y.nearMeters) / (Y.farMeters - Y.nearMeters)
    if (u > 0) k = Y.earlyMaxFractionPerSecond * Math.min(1, u)
  }
  if (s.v > 0) s.v = Math.max(0, s.v - s.max * (k * early + Y.lateFractionPerSecond * late))
  s.idle += dt
}

// ---------- 4　畫面（只讀戰鬥狀態，不顯示數字） ----------
// 外觀代碼：0 收起、1 累積（青綠）、2 快滿（琥珀）、3 破條（白金滿寬）、4 恢復（灰藍斜紋）、5 恢復中快滿（灰藍＋琥珀菱角）
export const BAR = { HIDE: 0, NORMAL: 1, NEAR: 2, BREAK: 3, RECOVER: 4, RECOVER_NEAR: 5 }
// 快滿的呼吸明暗（規範只說「輕柔」，這是實作建議值）
export const NEAR_DIM = 0.82

// 依優先順序：破條 → 恢復 → 快滿 → 累積。prev＝上一格的外觀代碼（快滿遲滯：80% 進入，低於 75% 才撤銷）
export function barLook(s, prev = 0) {
  if (!s) return BAR.NORMAL
  if (s.stun > 0) return BAR.BREAK
  const p = s.v / s.max, B = G.bar
  const near = p + EPS >= B.nearEnter || ((prev === BAR.NEAR || prev === BAR.RECOVER_NEAR) && p + EPS >= B.nearExitBelow)
  if (s.half > 0) return near ? BAR.RECOVER_NEAR : BAR.RECOVER
  return near ? BAR.NEAR : BAR.NORMAL
}

// 畫面狀態：m 外觀代碼、w 顯示寬度（0～1）、from／to 補間起訖、k 補間已過毫秒、o 不透明度、t 快滿明暗時鐘（秒）、lit 亮度
export const barUi = () => ({ m: BAR.HIDE, w: 0, from: 0, to: 0, k: Infinity, o: 0, t: 0, lit: 1 })
const fill = s => (!s ? 0 : s.stun > 0 ? 1 : s.v / s.max)
const shown = (m, w) => m === BAR.BREAK || m === BAR.RECOVER || m === BAR.RECOVER_NEAR || w > 0

// 換目標、重新出現：直接讀新目標的狀態，取消舊補間、不帶快滿記憶
export function barReset(u, s) {
  u.m = barLook(s, BAR.HIDE)
  u.w = u.from = u.to = fill(s)
  u.k = Infinity
  u.o = shown(u.m, u.w) ? 1 : 0
  u.t = 0
  u.lit = 1
}

// 每格畫面更新。dt＝畫面秒數（補間、淡出、快滿呼吸），破條閃爍相位用戰鬥時間（D−stun）。still＝減少動態模式
export function barStep(u, s, dt, still = false) {
  const B = G.bar, m = barLook(s, u.m), a = fill(s)
  if (m === BAR.BREAK || u.m === BAR.BREAK) {
    // 破條當格跳到滿寬；到期當格清空。兩者都中止補間
    u.w = u.from = u.to = a
    u.k = Infinity
  } else {
    if (a > u.to) {
      // 命中當格起動補間，連擊從現在顯示寬度接續
      u.from = u.w
      u.to = a
      u.k = 0
    } else if (a < u.to) {
      // 回落追隨實際條量
      u.to = a
      if (u.w > a) u.w = a
    }
    if (u.k < B.fillMs) {
      u.k += dt * 1000
      u.w = u.k >= B.fillMs ? u.to : u.from + (u.to - u.from) * (u.k / B.fillMs)
    } else u.w = u.to
  }
  // 空條且無恢復期：淡出；其他狀態立即顯示
  u.o = shown(m, u.w) ? 1 : Math.max(0, u.o - (dt * 1000) / B.fadeOutMs)
  // 亮度：破條整條亮暗（從亮相開始，100%↔65%，每秒兩週期）；快滿每秒輕柔明暗一次；減少動態模式一律不閃
  u.t = m === BAR.NEAR && u.m === BAR.NEAR ? u.t + dt : 0
  if (still) u.lit = 1
  else if (m === BAR.BREAK) u.lit = 1 - ((1 - B.breakDimBrightness) * (1 - Math.cos(2 * Math.PI * B.breakPulseHz * (s.D - s.stun)))) / 2
  else if (m === BAR.NEAR) u.lit = 1 - ((1 - NEAR_DIM) * (1 - Math.cos(2 * Math.PI * B.nearPulseHz * u.t))) / 2
  else u.lit = 1
  u.m = m
}

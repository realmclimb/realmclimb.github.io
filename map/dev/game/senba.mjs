// 12-21 全服唯一技能〈千羽迴信〉（0.17 起正式規則）。數值在 stats_v2_table.mjs 的 V2.senba（製作人定案「中間版」：每隻 28、爆裂 80，這是唯一現行表）。
// 這個檔案只放規則（時間、選目標、傷害、爆裂、僵直、減傷），畫面與套用傷害在 combat.js 的 v2Senba* 掛鉤。
//
// 規則：手動施放（魔力 40、冷卻 60 秒，智力冷卻縮減照常），12 隻紙鶴環繞自己 8 秒。
//   每 0.6 秒檢查一次：15 公尺內有敵人就飛出一隻（鎖定目標優先，否則最近的），追蹤必中，飛行 fly 秒後命中。
//   命中傷害＝28×（1＋力量、智力較高者（總點數）×1.25%）× 等差，走新防禦公式，無視 30% 防禦（與命中破甲相乘）。不擲暴擊、不打斷、不停頓。
//   同一隻被打中 4 隻就爆裂：牠周圍 4 公尺內每隻 80 傷害（固定值，照 Astra 主試算；不算防禦與等差），牠的僵直條 +40%（不乘配點倍率，僵直中不加、僵直後 8 秒減半照舊）。
//   每次施放最多爆 3 次。環繞 8 秒內受到的傷害 −20%（與其他減傷相乘）。8 秒到就結束，還沒飛出去的紙鶴消失。不能升階。
//   學習：要持有〈千羽迴信〉天賦球（隱藏任務獎勵，道具代號 orb_thousand_cranes），學會時用掉。
//
// 多人：共享野獸的紙鶴命中交給 mobsync 主控計數、選取爆裂目標與結算。
// 私有目標在施放端結算，仍把命中位置交給主控處理波及的共享野獸。護身只影響自己。
// 尚待其他工作處理：共享野獸的爆裂僵直同步。
// 學會跟著角色存檔（rc_grow 的 sk）；冷卻和一般技能一樣只在當頁有效（CB.skCd 不存檔，重新整理就歸零）。
import { V2 } from './stats_v2_table.mjs'
import { remain } from './stats_v2.mjs'

export const SENBA_ID = 'thousand_cranes'
export const SENBA_ORB = 'orb_thousand_cranes'
const C = V2.senba

// 技能列與技能視窗用的資料（combat.js 載入新數值模組後登記進 SK）。施放與紙鶴見 fx_senba.mjs。
export const SENBA_SKILL = {
  name: '千羽迴信', glyph: '羽', col: 0xf3e7b0, mp: C.mp, cd: C.cd, cast: 0.5, at: 0.25,
  clip: 'SENBA_OPEN', fb: 'Spellcast_Raise',
  senba: 1, noTier: 1, orbItem: SENBA_ORB,
  desc:
    '獨特技能。' + C.cranes + ' 隻紙鶴環繞 ' + C.dur + ' 秒，每 ' + C.every + ' 秒飛向 ' + C.range + ' m 內一個敵人（鎖定目標優先），' +
    '必中、無視 ' + C.ignoreDef * 100 + '% 防禦，每隻 ' + C.dmg + '×（1＋力量或智力較高者×' + +(V2.per.str * 100).toFixed(2) + '%）。同一隻被打中 ' + C.burstEvery +
    ' 隻就爆裂：' + C.burstR + ' m 內 ' + C.burstDmg + ' 傷害、僵直條 +' + C.burstPoise * 100 + '%（最多 ' + C.burstMax + ' 次）。' +
    '環繞期間受到的傷害 −' + C.guard * 100 + '%。不能升階。',
}

// 每隻紙鶴的傷害：v＝derive 的 v2 欄位，mob＝野獸 cb（armor＝v2 防禦），lvK＝等差倍率
export function craneDamage(v, mob, lvK = 1) {
  const attr = Math.max(v.str, v.int)
  const raw = C.dmg * (1 + attr * V2.per.str) * lvK
  return Math.max(1, Math.round(raw * remain(attr, ((mob && mob.armor) || 0) * (1 - C.ignoreDef), v.armorPen)))
}
export const burstDamage = () => C.burstDmg

// 選目標：鎖定目標還活著、在射程內就打牠；否則射程內最近的一隻。dist(m)＝距離（公尺）
export function pickTarget(enemies, lock, dist, alive) {
  if (lock && alive(lock) && dist(lock) <= C.range) return lock
  let best = null, bd = Infinity
  for (const m of enemies) {
    if (!alive(m)) continue
    const d = dist(m)
    if (d <= C.range && d < bd) { bd = d; best = m }
  }
  return best
}

// 施放開始（施法動作命中點）。cranes：每隻紙鶴 { m 目標, t 飛出時間, done 已命中或消失 }
let castSeq = 0
export function senbaStart() {
  return { seq: ++castSeq, t: 0, next: C.every, left: C.cranes, cranes: [], hits: new Map(), bursts: 0, active: true }
}

// 環繞中受到的傷害倍率（與其他減傷相乘）
export const senbaGuard = s => (s && s.active && s.t < C.dur ? 1 - C.guard : 1)

// 每幀推進。w：{ enemies() 可迭代的敵人、lock 鎖定目標、dist(m)、alive(m)、
//   launch(crane) 飛出、hit(m, dmg) 紙鶴命中、burst(center, victims, dmg) 爆裂、poise(m, frac) 僵直條 +比例、damage(m) 紙鶴傷害 }
export function senbaStep(s, dt, w) {
  if (!s || !s.active) return false
  s.t += dt
  if (Math.abs(s.t - C.dur) < 1e-9) s.t = C.dur
  land(s, w)
  // 每 0.6 秒檢查一次射程，有敵人就飛出一隻
  while (s.t >= s.next && s.next < C.dur) {
    if (s.left > 0) {
      const m = pickTarget(w.enemies(), w.lock, w.dist, w.alive)
      if (m) {
        const k = { m, gen: m.net?.gen, t: s.next, done: false, i: C.cranes - s.left }
        s.left--
        s.cranes.push(k)
        w.launch(k)
      }
    }
    s.next += C.every
  }
  // 低幀率可能同時跨過發射與命中。8 秒只收掉護身和未發射的紙鶴。
  if (dt >= C.fly) land(s, w)
  if (s.t >= C.dur && s.cranes.every(k => k.done)) s.active = false
  return s.active
}

function land(s, w) {
  // 飛行中的紙鶴：到點命中（追蹤必中；目標在途中死掉就消失）
  for (const k of s.cranes) {
    if (k.done || s.t + 1e-9 < k.t + C.fly) continue
    k.done = true
    if (!w.alive(k.m) || k.gen !== k.m.net?.gen) continue
    if (k.m.g?.position?.clone) {
      k.landed = k.m.g.position.clone()
      k.landed.y += k.m.cb.h || .6
    }
    const d = w.damage(k.m)
    if (w.submit?.(s.seq, k, d)) {
      // 網路傷害仍只由主控結算，這裡只選紙片爆散的大小。
      k.burst = s.cranes.filter(q => q.landed && q.m === k.m && q.gen === k.gen).length % C.burstEvery === 0
      continue
    }
    w.hit(k.m, d)
    const n = (s.hits.get(k.m) || 0) + 1
    if (n >= C.burstEvery && s.bursts < C.burstMax) {
      s.hits.set(k.m, 0)
      k.burst = true
      s.bursts++
      const victims = []
      for (const m of w.enemies()) if (w.alive(m) && w.distTo(m, k.m) <= C.burstR) victims.push(m)
      if (!victims.includes(k.m) && w.alive(k.m)) victims.push(k.m)
      w.burst(k.m, victims, burstDamage())
      if (w.alive(k.m)) w.poise(k.m, C.burstPoise)
    } else s.hits.set(k.m, n)
  }
}

export {letterStart,flightPacket,openLetter,letterFlock,peerLetters} from '../render/fx_senba.mjs'

// 私有怪沒有對方可跟隨的實體，只在飛行中補送座標。不得由畫面事件提交命中。
export function guideLetters(s,w,send){
  for(const k of s.cranes){
    if(k.done||k.m.net||k.closed)continue
    if(!w.alive(k.m)){
      send(SENBA_ID,s.seq,1+C.cranes+k.i,0)
      k.closed=true
      continue
    }
    if(s.t-k.t<.07||s.t-k.lastGuide<.075)continue
    const p=k.m.g.position
    if(Math.hypot(k.gx-p.x,k.gy-p.y,k.gz-p.z)<.025)continue
    k.gx=p.x;k.gy=p.y;k.gz=p.z;k.lastGuide=s.t
    send(SENBA_ID,s.seq,1+C.cranes+k.i,[p.x,p.y+(k.m.cb.h||.6)-.6,p.z].map(v=>Math.round(v*100)))
  }
}

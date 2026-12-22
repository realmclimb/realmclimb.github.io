/* 單一世界協定 v2：前端與伺服器共用。這支不碰網路、不碰計時器。
   位置與動作走二進位，其他（名字、外觀、聊天、名單、野獸）走文字 JSON。
   每人一筆：
     基本 11 位元組＝編號 2｜旗標 1｜資料年齡 1（4 毫秒為單位）｜X 2｜Y 2（2 公分一格）｜高度 2｜朝向 1
     動作 +6 位元組＝片段代號 1｜片段時間 2（百分之一秒）｜播放倍率 1｜只播一次＋重播序號 1｜拔劍進度 1（只在動作有變時帶）
   上行：[1][已收到的拍號 2][旗標 1][X Y 高 朝向 7][動作 6]＝17 位元組；心跳 [1][拍號 2]＝3 位元組。
   下行：[2][拍號 2][建議頻率×10 1][筆數 2][文字序號低位 1] 後面接每人一筆。文字序號讓前端發現中間漏了一則，主動要一份完整名單。
   註解只用區塊註解。 */

export const V = 2
export const POS = 11, FULL = 17, UP = 17, BEAT = 3, HEAD = 7
/* 旗標：最低位＝帶動作；第 2、3 位＝下行放分級（1 近 2 中 3 遠），上行第 2 位＝可當野獸主控 */
export const F_ANIM = 1, F_TIER = 6, F_READY = 2, F_MODE = 8, F_SAFE = 16, F_AWAY = 32
export const TICK_MS = 100
/* 片段代號表：前端送代號、伺服器只轉不看。新增動作片段一律接在最後，不可改舊順序；test/attack.test.mjs 會掃遊戲的片段檔，漏登記就失敗。
   不讓玩家在連線時登記新名字：有心人可以把表塞滿，害別人的動作都變成待機。 */
export const CLIPS = ['Idle', '', '__split', 'Sword_Idle', 'Walking_A', 'Walking_Backwards', 'Running_A', 'Running_Strafe_Left', 'Running_Strafe_Right', 'Jump_Full_Short',
  'Dodge_Forward', 'Dodge_Left', 'Dodge_Right', 'Dodge_Backward', 'Sword_Block', 'Sword_BlockHit', 'Hit_Light', 'Hit_Heavy', 'Death_A', 'Swim_Idle', 'Swim_Forward', 'Spellcast_Shoot', 'Spellcast_Raise',
  'MH_IDLE', 'MH_IDLE0', 'MH_WALK', 'MH_RUN', 'MH_TURN', 'MH_ROLL', 'MH_STEP', 'MH_BACK', 'MH_BLOCK', 'MH_BLOCKHIT', 'MH_HITL', 'MH_HITH', 'MH_DEAD',
  'MH_A1', 'MH_A2', 'MH_A3', 'MH_B1', 'MH_B2', 'MH_B3', 'MH_C1', 'MH_C2', 'MH_C3', 'MH_HV', 'MH_JUDGE', 'MH_KICK', 'MH_REAP', 'MH_SPIN', 'MH_THRUST',
  'MH_JUMP', 'MH_JUMP_START', 'MH_JUMP_AIR', 'MH_JUMP_LAND', 'MH_DRAW', 'MH_SHEATHE',
  'Interact', '1H_Melee_Attack_Slice_Diagonal', '1H_Melee_Attack_Slice_Horizontal', '1H_Melee_Attack_Chop', '1H_Melee_Attack_Stab', 'Unarmed_Melee_Attack_Kick', 'Throw', 'Cheer']

const TAU = Math.PI * 2
const clamp = (v, a, b) => (v > a ? (v < b ? v : b) : a) /* 不是數字時落在 a */
const w16 = (b, o, v) => { b[o] = v & 255; b[o + 1] = v >> 8 }
export const r16 = (b, o) => b[o] | (b[o + 1] << 8)
export const qx = v => Math.round(clamp((v + 50) * 50, 0, 65535))
export const ux = q => Math.round(q * 2 - 5000) / 100
export const age = ms => (ms > 1016 ? 254 : ms > 0 ? (ms / 4) | 0 : 0)

/* 片段名字 ↔ 代號 */
const CODES = new Map(CLIPS.map((n, i) => [n, i]))
export const clipCode = n => CODES.get(n) ?? -1

/* s＝mp.js 的狀態陣列 [X, Y, 高度, 朝向, 片段名, 片段時間, 倍率, 只播一次, 重播序號, 拔劍進度]；o 起寫 13 位元組（X 開始） */
export function putState(b, o, s, clip) {
  w16(b, o, qx(s[0])); w16(b, o + 2, qx(s[1])); w16(b, o + 4, Math.round(clamp((s[2] + 200) * 50, 0, 65535)))
  b[o + 6] = Math.round(((((s[3] % TAU) + TAU) % TAU) / TAU) * 256) & 255
  b[o + 7] = clip; w16(b, o + 8, Math.round(clamp(s[5] * 100, 0, 65535)))
  b[o + 10] = Math.round(clamp((s[6] + 1) * 50, 0, 255))
  b[o + 11] = (s[7] ? 128 : 0) | ((s[8] | 0) & 127)
  b[o + 12] = Math.round(clamp((s[9] ?? 1000) / 8, -125, 125)) + 128
}
export function packUp(ack, flags, s, clip) {
  const b = new Uint8Array(UP); b[0] = 1; w16(b, 1, ack); b[3] = flags; putState(b, 4, s, clip); return b
}
export function packBeat(ack) { const b = new Uint8Array(BEAT); b[0] = 1; w16(b, 1, ack); return b }
/* 解一筆下行資料到 out；回傳下一筆的位置 */
export function readEntry(b, o, out) {
  out.id = r16(b, o); out.flags = b[o + 2]; out.age = b[o + 3] * 4
  out.x = ux(r16(b, o + 4)); out.y = ux(r16(b, o + 6)); out.h = Math.round(r16(b, o + 8) * 2 - 20000) / 100; out.f = (b[o + 10] / 256) * TAU
  out.anim = !!(out.flags & F_ANIM); if (!out.anim) return o + POS
  out.clip = b[o + 11]; out.time = r16(b, o + 12) / 100; out.rate = Math.round(b[o + 14] * 2 - 100) / 100
  out.once = b[o + 15] >> 7; out.rs = b[o + 15] & 127; out.blade = (b[o + 16] - 128) * 8
  return o + FULL
}

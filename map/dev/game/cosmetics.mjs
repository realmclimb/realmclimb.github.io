// 三個試玩欄位各一件。存檔只收錄白名單 id，網路只傳外觀狀態，不接收遠端能力值。
export const pieces = [
  {slot:'head', label:'頭部', id:'ferry_hat', name:'舊渡工斗笠', stat:'end', ability:'耐力', add:3, bit:1},
  {slot:'back', label:'背部', id:'mail_bag', name:'褪色郵差包', stat:'luk', ability:'幸運', add:5, bit:2},
  {slot:'waist', label:'腰部', id:'tide_lamp', name:'潮燈提燈', stat:'acc', ability:'命中', add:3, bit:4},
]
export function readSlots(saved) {
  const slots = {}
  for (const p of pieces) slots[p.slot] = saved?.[p.slot] === p.id ? p.id : ''
  return slots
}
export function appearance(slots) {
  let code = 0
  for (const p of pieces) if (slots?.[p.slot] === p.id) code |= p.bit
  return code
}
export function peerCode(code) {
  return Number.isInteger(code) && code >= 0 && code <= 7 ? code : 0
}
export function bonuses(slots) {
  const out = {end:0, luk:0, acc:0}
  for (const p of pieces) if (slots?.[p.slot] === p.id) out[p.stat] = p.add
  return out
}
export function effective(base, bonus) {
  const out = {...base}
  for (const p of pieces) out[p.stat] += bonus?.[p.stat] || 0
  return out
}

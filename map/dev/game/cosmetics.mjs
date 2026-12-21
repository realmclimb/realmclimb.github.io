// 三個試玩欄位各一件。存檔只收錄白名單 id，網路只傳外觀狀態，不接收遠端能力值。
export const pieces = [
  {slot:'head', label:'頭部', id:'ferry_hat', name:'舊渡工斗笠', quest:'最後一班渡船', stats:{str:2,end:2}, bit:1},
  {slot:'back', label:'背部', id:'mail_bag', name:'褪色郵差包', quest:'舊郵筒裡的第二封信', stats:{agi:3,end:2,str:1}, bit:2},
  {slot:'waist', label:'腰部', id:'tide_lamp', name:'潮燈提燈', quest:'第八盞燈', stats:{acc:2,end:2}, bit:4},
]
export function readOwned(ids) {
  return pieces.map(p=>p.id).filter(id=>Array.isArray(ids) && ids.includes(id))
}
export function readSlots(saved, owned=[]) {
  const slots = {}
  for (const p of pieces) slots[p.slot] = owned.includes(p.id) && saved?.[p.slot] === p.id ? p.id : ''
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
const statKeys = ['str','agi','end','int','acc','luk']
export function bonuses(slots) {
  const out = Object.fromEntries(statKeys.map(k=>[k,0]))
  for (const p of pieces) if (slots?.[p.slot] === p.id) {
    for (const [k,n] of Object.entries(p.stats)) out[k] += n
  }
  return out
}
export function effective(base, bonus) {
  const out = {}
  for (const k of statKeys) out[k] = (base?.[k] || 0) + (bonus?.[k] || 0)
  return out
}

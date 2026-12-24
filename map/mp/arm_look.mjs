// 手上那把的外觀在連線裡只佔一個欄位：presence.trialWeapon＝「種類:款式」。
// 種類：'' 單手劍、gs 雙手劍、tw 雙刀、bo 弓、st 法杖、sh 劍盾。款式：0 基礎、1 進階、2 高階，0 就省略不寫，舊版也看得懂。
// 例：'gs'、'st'（基礎法杖）、'st:2'（高階法杖）。單手劍的款式仍走原本的 presence.style。
// 種類與款式同一個字串，跟著同一筆動作取樣排隊，不會先換一半。畫的時候由 weapon_trial.mjs 的 look() 拆開。
const KINDS = ['gs', 'sh', 'tw', 'bo', 'st']   // 和 weapon_trial.mjs 一致（測試會核對）。不直接載那個檔：它載不到時多人連線還要能用
const GRADES = { st: 3 }   // 有款式的武器與款數，以後別種武器有款式就加在這裡
export function packArm(kind, grade = 0) {
  if (!KINDS.includes(kind)) return ''
  return Number.isInteger(grade) && grade > 0 && grade < (GRADES[kind] || 0) ? kind + ':' + grade : kind
}
// 任何收到的東西 → 一定合法；款式缺了（舊版）或不認得就是 0
export function readArm(v) {
  if (typeof v !== 'string') return ''
  const [kind, tail] = v.split(':')
  return packArm(kind, /^\d$/.test(tail) ? +tail : 0)
}

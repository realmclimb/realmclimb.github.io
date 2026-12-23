// 別人畫面上你手裡那把長什麼樣：presence.arm＝{ k: 種類, s: 款式 }。要加新的外觀（例如左手的盾），在 READ 加一個字母就好，舊版會略過不認得的字母。
// k：'' 單手劍、gs 雙手劍、tw 雙刀、bo 弓、st 法杖。單手劍的款式仍走原本的 presence.style。
// s：模型代號，'' 是基礎款。收到的值只當成查表的鑰匙，不在表裡就當基礎款，不能拿去組網址。
const KINDS = ['gs', 'sh', 'tw', 'bo', 'st']   // 和 weapon_trial.mjs 的代號一致（測試會核對）。不直接載那個檔：它載不到時多人連線還要能用
export const STYLES = { st: ['STA', 'ST2', 'ST3'] }   // 每種武器可以有哪些款式，第一個是基礎款
export const styleOf = (k, s) => (typeof s === 'string' && Object.hasOwn(STYLES, k) && STYLES[k].indexOf(s) > 0 ? s : '')
const READ = {
  k: (v) => (KINDS.includes(v.k) ? v.k : ''),
  s: (v) => styleOf(v.k, v.s),
}
export const BARE = Object.freeze({ k: '', s: '' })
// 任何收到或要送的東西 → 一定合法的外觀
export function readArm(v) {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return BARE
  const out = {}
  for (const key in READ) out[key] = READ[key](v)
  return out
}
// 對方是舊版（只有 trialWeapon 種類）也讀得懂
export const peerArm = (pr) => readArm(pr.arm ?? { k: pr.trialWeapon })
export const sameArm = (a, b) => { for (const key in READ) if (a[key] !== b[key]) return false; return true }

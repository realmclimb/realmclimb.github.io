/* 名字能不能用（本機這一半）。伺服器的 dev/creator/install.sql 用同一套規則再查一次，兩邊要一起改；postgres.test.mjs 會逐一比對。
   回傳 [可以嗎, 說明] */
export const OFFICIAL = ['登界', '管理員', '客服', '官方', '系統', 'admin', 'realmclimb']   // 名字裡有這些字就不行
export const PEOPLE = ['伊蓮', '露米', '蓋文', '凱爾', '莫德', '莫德婆婆', '博特', '布洛克', '蜜拉', '錫德', '老錫德', '歐黛', '埃德蒙', '卡斯帕', '瑟琳', 'GM']   // 遊戲人物等：整個名字一樣才擋
const HAN = '\u3005\u3007\u3400-\u4dbf\u4e00-\u9fff\u{20000}-\u{3ffff}'
const OK = new RegExp(`[${HAN}A-Za-z0-9・]`, 'u')
export const nameKey = (n) => n.normalize('NFKC').toLowerCase().replace(/・/g, '')
export function judgeName(raw) {
  const n = String(raw ?? '').normalize('NFKC').trim(), cs = [...n], odd = cs.find((c) => !/\s/.test(c) && !OK.test(c))
  if (!n) return [false, '請先取一個名字，2 到 12 個字。']
  if (/\s/.test(n)) return [false, '名字中間不能有空格。']
  if (odd) return [false, `「${odd}」不能用。可以用中文、英文字母、數字和「・」。`]
  if (cs.length < 2) return [false, '太短了，至少要 2 個字。']
  if (cs.length > 12) return [false, `太長了，最多 12 個字，現在是 ${cs.length} 個字。`]
  const k = nameKey(n)
  if (!k) return [false, '名字裡至少要有一個字。']
  if (!/[^0-9]/.test(k)) return [false, '不能全部都是數字，加一個字就可以。']
  if (PEOPLE.some((x) => nameKey(x) === k) || OFFICIAL.some((x) => k.includes(nameKey(x)))) return [false, '這個名字留給遊戲人物或官方，請換一個。']
  return [true, '']
}

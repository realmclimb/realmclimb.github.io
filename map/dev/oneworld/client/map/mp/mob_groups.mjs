/* 野獸編號 → 群。分群規則與伺服器同一份（core/mobs.mjs，部署時兩邊複製同一檔）。註解只用區塊註解。 */
import { buildGroups } from './mobs.mjs'
export const GROUPS = buildGroups()
const G = new Map(); for (const g of GROUPS) for (const id of g.ids) G.set(id, g.gid)
export const groupOf = id => G.get(id) ?? -1

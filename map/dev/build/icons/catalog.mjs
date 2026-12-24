// 從地圖實際載入的登記表整理，避免把本體另行載入的配方群組當成背包物品。
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { SHOPS } from '../../game/inventory.mjs'
import { ALL_SWORDS } from '../../game/sword_styles.mjs'
import { SPECIES } from '../../game/loot.mjs'
import { ITEMS, MON } from '../../../../js/core.js'
import { CHARM_IDS, CLOAKS } from '../../../../js/data06.js'

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8')
// 只在清點程序暴露原有的 SVG 路徑名稱，不改遊戲匯出。
const original = read('../../game/item_icons.mjs').split('// T189 圖集開始')[0]
  .replace('function oldItemIcon(', 'export function itemIcon(')
  .replace('function oldWeaponIcon(', 'export function weaponIcon(')
const icons = await import('data:text/javascript;base64,' +
  Buffer.from(original + '\nexport { P }').toString('base64'))
const swords = new Map(ALL_SWORDS.map(s => [s.id, s]))
const from = {plain:'創角自帶', steel:'布洛克售劍', copper:'布洛克售劍', cloak_wolf:'布洛克訂做'}
for (const [shop,ids] of Object.entries(SHOPS))
  for (const id of ids) from[id] = shop === 'selene' ? '瑟琳藥草屋' : '布洛克鐵匠鋪'
from.qpot += '、任務贈送'
from.ore_iron += '、採礦'
for (const id of CHARM_IDS) from[id] = '製作，二階劍可裝'
for (const [sp,key] of Object.entries(SPECIES)) {
  const species = {lynx:'夜鉤猞',deer:'野鹿',wolf:'灰狼',boar:'野豬'}[sp]
  for (const [id] of MON[key].drops) from[id] = [from[id], species].filter(Boolean).join('、')
}
const plans = read('art.txt').trim().split(/\r?\n/).filter(s => s && !s.startsWith('#'))
assert.equal(plans.length,64)
const rows = []
for (const [i,line] of plans.entries()) {
  const [pattern,desc] = line.split(' ')
  const ids = pattern.endsWith('*') ? Object.keys(ITEMS).filter(id => id.startsWith(pattern.slice(0,-1))) : pattern.split('/')
  assert(ids.length && desc?.endsWith('。'),line)
  for (const id of ids) {
    const sword = swords.get(id)
    const it = sword || ITEMS[id]
    assert(it,id)
    const color = sword ? sword.tint === 0xffffff ? '#dfe6ee' :
      '#' + [16,8,0].map(k => Math.round(((sword.tint >> k)&255)*.65+255*.35).toString(16).padStart(2,'0')).join('') : it.color
    const svg = sword ? icons.weaponIcon(sword.icon, color) : icons.itemIcon(id,it)
    const path = svg && Object.keys(icons.P).find(k => svg.includes(' d="'+icons.P[k]+'"'))
    assert(!svg || path, id)
    const phase = from[id] ? '可取得' : CLOAKS[id] ? '三幕預告' : '資料預留'
    const place = id === 'plain' ? 'E' : sword || CLOAKS[id] || CHARM_IDS.includes(id) ? 'I / E' : 'I'
    const art = 'ABCD'[Math.floor(i/16)] + String(i%16+1).padStart(2,'0')
    const note = id.startsWith('trophy_') ? it.name+'以短緞帶獸爪徽章代表，物件原形見品名。' :
      id.startsWith('orb_') ? it.name.slice(4)+'的晶球以 '+color+' 為主色，明亮光核外繞一圈細光帶。' : desc
    rows.push({id, name:it.name, place, phase, source:from[id] || (CLOAKS[id] ? '鐵匠鋪鎖定' : '尚未確認取得途徑'),
      color, svg, path:path ? 'P.'+path : '文字「'+it.glyph+'」', glyph:it.glyph, art, note, desc,
      alias:ids.length, key:sword ? 'w:'+(sword.icon || 'sword') : 'i:'+id})
  }
}
// 隱藏任務的空白信紙沿用文字「箋」，不占 T189 的 64 張原畫。仍逐項檢查道具覆蓋。
assert.equal(ITEMS.blank_letter.glyph, '箋')
assert.equal(icons.itemIcon('blank_letter', ITEMS.blank_letter), '')
assert.deepEqual([...rows.map(r=>r.id), 'blank_letter'].sort(), [...Object.keys(ITEMS),...swords.keys()].sort())
for (const row of rows) row.uses = rows.filter(r=>r.path===row.path).length
console.log(JSON.stringify(rows))

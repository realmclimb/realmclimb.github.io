// 12-16 製作人：「能力值的小圖示畫得不錯，背包裡的道具也做」
//   → 第一版畫成彩色立體小圖，製作人：「太 Q 版，不能用；參考六大能力值的風格」
//   → 改成和能力值同一套畫法：24×24、單色線條（線寬 1.6、圓頭圓角、不填色），每個道具一個淡色調。
// 第一幕會拿到的道具各一張：治療藥水、傳送卷軸、獸肉、狼皮、野豬獠牙、虎皮、虎牙；
// 其他道具（本體 js/core.js 的素材、獸飾、藥劑、天賦球…）依「字」分類共用一張，顏色取道具本身的 color（調淡）。
// 用法：itemIcon(id, ITEMS[id]) 回傳 <svg> 字串；沒有對應時回傳 ''，呼叫端改用原本的字。

const svg = (d, c) =>
  `<svg class="rcIco" viewBox="0 0 24 24" aria-hidden="true" style="color:${c}"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.6" d="${d}"/></svg>`

// 道具原色往白色拉，讓線條在深色格子上和能力值圖示一樣是淡色調
function pale(hex, k = 0.42) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '')
  if (!m) return '#e8dcc0'
  const n = parseInt(m[1], 16)
  const f = (c) => Math.round(c + (255 - c) * k)
  return '#' + [f(n >> 16), f((n >> 8) & 255), f(n & 255)].map((c) => c.toString(16).padStart(2, '0')).join('')
}

const HIDE = 'M12 3c1.5 0 2.4 1 2.9 2.4 1.5-.8 3-.8 4 .5-.4 1.5-1.4 2.2-2.4 2.6.6 1.4.8 3 .6 4.6 1.6.4 3 1.4 3.2 3-1.4.4-2.6.2-3.6-.3-.4 1.6-1.2 3-2.3 3.9.4 1.4 1.2 2.4.6 3.7-1.4-.1-2.4-1.2-3-2.3h-.8c-.6 1.1-1.6 2.2-3 2.3-.6-1.3.2-2.3.6-3.7-1.1-.9-1.9-2.3-2.3-3.9-1 .5-2.2.7-3.6.3.2-1.6 1.6-2.6 3.2-3-.2-1.6 0-3.2.6-4.6-1-.4-2-1.1-2.4-2.6 1-1.3 2.5-1.3 4-.5C9.6 4 10.5 3 12 3Z'
const P = {
  // 圓底藥瓶：瓶口、瓶身、液面、兩顆氣泡
  potion: 'M10 3h4M10.5 3v4.6C7 8.8 5 11.6 5 15a7 7 0 0 0 14 0c0-3.4-2-6.2-5.5-7.4V3M5.4 13.4c2.2.9 4.4.9 6.6 0s4.4-.9 6.6 0M10 17h.01M13.6 18.4h.01',
  // 捲軸：上下兩捲，中間一個傳送符文
  scroll: 'M7 4h11.5a2 2 0 0 1 0 4H17M7 4a2 2 0 0 0 0 4h1M8 6v12M17 8v10M5.5 20H17a2 2 0 0 0 0-4H6.5M5.5 20a2 2 0 0 1 0-4h2.5M12.5 9.6l2 2.4-2 2.4-2-2.4ZM12.5 8v1.6M12.5 14.4V16',
  // 帶骨腿肉
  meat: 'M10 14C7.5 11.5 8 6.5 11.2 4.6s7.8-1 9 1.8c1.2 3-1.2 7.2-4.8 8.4-2 .6-4 .6-5.4-.8ZM10 14l-4.2 4.2M5.8 18.2a1.6 1.6 0 1 0-1.4 2.6 1.6 1.6 0 1 0 2.6-1.4M13 7.4c1.6-1 3.4-1 4.6 0M12.4 11c1 .6 2.2.6 3.2 0',
  // 攤開的獸皮＋背脊
  pelt: HIDE + 'M12 7.4v10',
  // 虎皮：同上加條紋
  tiger: HIDE + 'M9 9.6l2 1M15 9.6l-2 1M8.6 13.4l2.4 1.2M15.4 13.4 13 14.6M10 17.2l1.4.6M14 17.2l-1.4.6',
  // 彎獠牙＋根部
  tusk: 'M5 19.5C11 18.5 16.5 12.5 18.2 3.6c2 4.4 1.4 10-1.6 13.6-2.8 3.4-7 4.8-11 4.4ZM5 19.5l.6 2.1M8.4 19.2c.6.6.9 1.4 1 2.3M15.6 8.6c-.8 3.2-2.8 6.4-5.6 8.4',
  // 尖犬齒
  fang: 'M6.6 4h10.8M7 4l.6 2.8C8.8 12 10.2 16.6 11.4 20.4c.2.7 1 .7 1.2 0 1.2-3.8 2.6-8.4 3.8-13.6L17 4M9.8 7.6c.6 3.6 1.4 7 2.2 9.8',
  // 彎角＋環紋
  horn: 'M4 20c2.2-.8 4-.6 5.4.4C10.6 14.6 13.4 10 17.6 7 19 6 20 4.4 20.4 2.6c1.6 3 1.4 6.4-.6 9.4-2.4 3.6-5.8 6-7.8 10.2-2.6.4-5.8 0-8-2.2ZM10.6 17.4l2.6 1.4M12 14.2l2.4 1.2M14 11.4l2.2 1M16.2 8.8l2 .8',
  // 戰利品徽章：綬帶＋圓牌＋星
  medal: 'M8 2.6 10.4 8M16 2.6 13.6 8M12 8.6a6.4 6.4 0 1 0 .01 0M12 11.4l1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3Z',
  // 膽：水滴形＋束口
  gall: 'M10.4 4.6h3.2M12 4.6v2C15.6 8 18 11.4 18 15a6 6 0 0 1-12 0c0-3.6 2.4-7 6-8.4M9 13.2c.4-1.4 1.4-2.6 2.6-3.2',
  // 天賦球：圓＋內圈光芒
  orb: 'M12 3.6a8.4 8.4 0 1 0 .01 0M12 7.6l1.2 3.2 3.2 1.2-3.2 1.2L12 16.4l-1.2-3.2L7.6 12l3.2-1.2Z',
  // 寶箱
  chest: 'M3.6 11h16.8v8.4a1.2 1.2 0 0 1-1.2 1.2H4.8a1.2 1.2 0 0 1-1.2-1.2ZM3.6 11C3.6 7 6.6 4.6 12 4.6S20.4 7 20.4 11M7.6 5.4v15.2M16.4 5.4v15.2M10.6 10h2.8v3.6h-2.8Z',
  // 披肩
  cloak: 'M8 4Q12 2 16 4L19 7 21 19Q12 22 3 19L5 7ZM8 4Q8 9 12 9T16 4M10 10 8 17M14 10 16 17',
  // 獸飾墜子
  charm: 'M5 3.6c2.4 3 4.6 4.2 7 4.2s4.6-1.2 7-4.2M12 7.8v1.4M12 9.2c-2.6 3.2-3.4 7.2-1.6 11.6.8-1.6 1.8-2.6 3.4-3.4 1.6-3 .8-6-1.8-8.2Z',
  // 藥劑試管
  vial: 'M9 3.4h6M10 3.4v13.2a2 2 0 0 0 4 0V3.4M10 11h4M11.2 14.4h.01',
  // 鐵塊
  ingot: 'M3 18 6 10h12l3 8ZM6 10l1.6 3.6h8.8L18 10M7.6 13.6 3 18M16.4 13.6 21 18',
  // 斷項圈
  collar: 'M17.6 7.4A7 7 0 1 0 19 12.6M15.4 5.2l3.4 1.2-.8 3.6M8 7.6l1 1.4M12 5v1.8M16 16l1.4 1',
  // 長刺
  // 12-17 製作人：裝備欄的劍只有一個「劍」字 → 單手劍：劍身（含血槽）、護手、握柄、劍首，同一套線條畫法
  // 12-23 其他武器的線條圖示（有原畫之前先用）
  great: 'M21 3 18.2 3.7 7.4 14.5l2.1 2.1L20.3 5.8ZM18.9 5.1 8.6 15.4M4.7 12.6l6.7 6.7M5 11.7l-.7 1.2M12.3 19l-1.2.7M7.6 16.4l-3.5 3.5M2.9 20a1.2 1.2 0 1 0 1.2 1.2',
  twin: 'M20.5 3.5 18 4 9.6 12.4l2 2L20 6ZM8 11l5 5M9.6 14.4 6.4 17.6M3.5 3.5 6 4l8.400 8.400-2 2L4 6ZM16 11l-5 5M14.400 14.400l3.200 3.200M5.600 18.400l.8-.8M18.400 18.400l-.8-.8',
  bow: 'M6 2.500C14 4 20 10 21.500 18M6 2.500 5 3.800M21.500 18l-1.300 1M5.500 3.200 20.800 18.500M3 21 15.500 8.500M15.500 8.500l-3.300.5M15.500 8.500l-.5 3.300M3 21l.4-2.800M3 21l2.800-.4',
  staff: 'M4 20 14.500 9.500M14.500 9.500c-1.500-3 .5-6.500 4-6.500 2.500 0 3.500 3 1.500 4.500M18 5.200a1.600 1.600 0 1 0 .1 0M8.500 13.500l2 2M10.500 11.500l2 2',
  sword: 'M20.4 3.6 17.6 4.2 8.6 13.2l2.2 2.2 9-9ZM18.6 5.4 10.6 13.4M6.6 11.8l5.6 5.6M9.6 14.4l-4 4M4.6 18.4a1.1 1.1 0 1 0 1 1.1',
  // 12-17 青鋼劍（照製作人 Meshy 模型 SW2）：細長直劍身＋中央血槽、護手兩端往劍尖翹、纏繩握把、六角柄頭
  sword_steel: 'M7.90 14.33 16.39 5.85 19.25 4.75 18.15 7.61 9.67 16.10ZM9.63 14.37L16.70 7.30M6.80 12.25L6.38 13.52L10.48 17.62L11.75 17.20M5.32 18.68L8.43 15.57M5.71 17.23L7.26 17.80M6.63 16.31L8.18 16.88M5.28 18.72 5.61 19.92 4.72 20.81 3.52 20.48 3.19 19.28 4.08 18.39Z',
  // 12-17 赤銅劍（照製作人 Meshy 模型 SW3）：葉形劍身（中段最寬）＋中脊、護手兩端圓捲、纏繩握把、圓盤柄頭
  sword_copper: 'M8.01 14.44C10.06 11.82 11.97 8.78 14.58 7.15L19.25 4.75L16.85 9.42C15.22 12.03 12.18 13.94 9.56 15.99ZM9.21 14.79L17.55 6.45M6.59 13.87L10.13 17.41M5.37 13.77a0.55 0.55 0 1 0 1.10 0a0.55 0.55 0 1 0 -1.10 0M9.68 18.08a0.55 0.55 0 1 0 1.10 0a0.55 0.55 0 1 0 -1.10 0M5.46 18.54L8.43 15.57M5.78 17.16L7.33 17.73M6.70 16.24L8.25 16.81M2.95 19.60a1.45 1.45 0 1 0 2.90 0a1.45 1.45 0 1 0 -2.90 0M4.05 19.60a0.35 0.35 0 1 0 0.70 0a0.35 0.35 0 1 0 -0.70 0',
  quill: 'M4 20 20 4M17 4h3v3M4 20l2.6-.6M4 20l.6-2.6M8.6 15.4l-1.6-1.6M11.6 12.4 10 10.8',
  // 12-17 鐵礦石：多面岩塊＋三道鏽色礦紋
  ore: 'M4.6 15.2 7 8.6 12.2 5.4l5.6 2 2.6 6.2-2.2 5.4-7 1.6ZM7 8.6l4.8 3.6 6-4.8M11.8 12.2l-1.4 7.4M11.8 12.2l8.6 1.4M14.2 15.8l1.4-.9M7.6 14.4l1.2.7M15 10.6l1.3-.3',
  // 12-17 礦鎬：斜柄＋彎鎬頭＋鐵箍
  pickaxe: 'M4.6 20.4 16 9M11.4 4.6Q19.8 5 20.4 13.6M14.4 7.4l3.2 3.2',
}

// 第一幕道具：各自一張、各自的色調（和能力值一樣偏淡）
const BY_ID = {
  potion: ['potion', '#ff9a86'],
  tpscroll: ['scroll', '#92bffb'],
  meat: ['meat', '#f4b58c'],
  pelt_wolf: ['pelt', '#c8d0d6'],
  tusk: ['tusk', '#f2e2bd'],
  pelt_tiger: ['tiger', '#f9c27a'],
  fang: ['fang', '#f6ead0'],
  ore_iron: ['ore', '#e0a888'],
  pickaxe: ['pickaxe', '#d8c4a8'],
}

// 其他道具：依字分類
const BY_GLYPH = { 皮: 'pelt', 牙: 'tusk', 角: 'horn', 徽: 'medal', 膽: 'gall', 飾: 'charm', 劑: 'vial', 藥: 'potion', 箱: 'chest', 鐵: 'ingot', 圈: 'collar', 刺: 'quill', 肉: 'meat', 傳: 'scroll' }

function oldItemIcon(id, it) {
  if (!it) return ''
  const own = BY_ID[id]
  if (own) return svg(P[own[0]], own[1])
  if (it.kind === 'cloak') return svg(P.cloak, pale(it.color))
  if (/^orb_/.test(id)) return svg(P.orb, pale(it.color))
  const k = /tiger/.test(id) ? 'tiger' : BY_GLYPH[it.glyph]
  return k ? svg(P[k], pale(it.color)) : ''
}

// 12-17 武器圖示（裝備欄、鐵匠鋪）：目前只有單手劍
function oldWeaponIcon(kind = 'sword', color = '#dfe6ee') {
  return svg(P[kind] || P.sword, color)
}

// T189 圖集開始
const iconSlots = {"i:antler": 16, "i:berry": 24, "i:charm_antler": 5, "i:charm_fang": 6, "i:charm_horn": 58, "i:charm_tusk": 4, "i:chest_rare": 60, "i:cloak_bear": 19, "i:cloak_tiger": 20, "i:cloak_wolf": 7, "i:collar": 51, "i:cress": 26, "i:drink_mint": 44, "i:egg": 34, "i:fang": 17, "i:food_cake": 37, "i:food_feast": 42, "i:food_jerky": 43, "i:food_pie": 40, "i:food_skewer": 35, "i:food_soup": 38, "i:food_steak": 39, "i:food_stew": 36, "i:food_tea": 41, "i:gall": 22, "i:ginseng": 29, "i:herb_bleed": 23, "i:honey": 33, "i:horn": 48, "i:horn_ibex": 57, "i:iron_collar": 52, "i:meat": 11, "i:mint": 32, "i:moss": 28, "i:mushroom": 27, "i:orb_backshot": 89, "i:orb_blade": 78, "i:orb_blink": 83, "i:orb_cleave": 75, "i:orb_dash": 76, "i:orb_fire": 79, "i:orb_flurry": 87, "i:orb_gather": 91, "i:orb_heal": 80, "i:orb_kick": 90, "i:orb_missile": 85, "i:orb_nova": 88, "i:orb_pierce": 84, "i:orb_quake": 82, "i:orb_triple": 86, "i:orb_wall": 77, "i:orb_warcry": 81, "i:ore_iron": 15, "i:ore_upper": 53, "i:pelt_ape": 55, "i:pelt_bear": 21, "i:pelt_croc": 56, "i:pelt_deer": 13, "i:pelt_tiger": 18, "i:pelt_wolf": 12, "i:pgall": 49, "i:pickaxe": 3, "i:potion": 8, "i:potion_mana": 47, "i:potion_strong": 46, "i:pyskin": 50, "i:qpot": 9, "i:quill": 54, "i:recipe_steak": 45, "i:salt": 30, "i:scrap": 31, "i:tonic_fighter": 62, "i:tonic_gall": 61, "i:tonic_python": 59, "i:tpscroll": 10, "i:trophy_bison": 66, "i:trophy_blackridge": 69, "i:trophy_cliffhorn": 74, "i:trophy_croc": 71, "i:trophy_frost": 63, "i:trophy_irontooth": 68, "i:trophy_python": 67, "i:trophy_scar": 64, "i:trophy_shadow": 65, "i:trophy_warden": 73, "i:trophy_whiteback": 72, "i:trophy_whitecrest": 70, "i:tusk": 14, "i:wheat": 25, "w:bow": 94, "w:great": 92, "w:staff": 95, "w:sword": 0, "w:sword_copper": 2, "w:sword_steel": 1, "w:twin": 93}
const iconSheet = 'ui/items.png?v=0c6edb8009'

// 有原畫的項目使用圖集，其餘沿用原本圖示或文字。保留 SVG 讓快捷列沿用既有尺寸。
function paintedIcon(key) {
  const n = iconSlots[key]
  if (n === undefined) return ''
  return `<svg class="rcIco" aria-hidden="true" style="overflow:hidden;width:90%;height:90%;pointer-events:none" viewBox="${n%10*96} ${Math.floor(n/10)*96} 96 96"><image href="${iconSheet}" width="960" height="960"/></svg>`
}

export function itemIcon(id, it) {
  return it ? paintedIcon('i:'+id) || oldItemIcon(id, it) : ''
}
export function weaponIcon(kind = 'sword', color) {
  return paintedIcon('w:'+kind) || oldWeaponIcon(kind, color)
}
// T189 圖集結束

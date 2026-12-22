/* 野獸分群與「每群一位主控」的指派。只用到位置與連線品質，不碰戰鬥內容。
   編號與出生點照 map/index.html 的 SPAWN（只列共享的四種）；地圖改了要一起改（test/mobs.test.mjs 會比對）。
   註解只用區塊註解。 */
export const HOMES = [ /* [物種, X, Y, 隻數, 範圍, 第一隻編號] */
  ['boar', 385, 215, 3, 22, 0], ['boar', 330, 150, 3, 40, 3], ['boar', 250, 330, 2, 30, 6], ['wolf', 300, 262, 3, 18, 100], ['wolf', 535, 392, 3, 18, 103],
  ['deer', 480, 420, 3, 40, 150], ['deer', 360, 460, 2, 30, 153], ['wolf', 200, 650, 3, 35, 106], ['ibex', 440, 575, 3, 18, 160], ['ibex', 548, 476, 3, 16, 163], ['ibex', 474, 503, 2, 16, 166],
  ['boar', 385, 215, 1, 22, 8], ['boar', 360, 285, 3, 24, 9], ['boar', 490, 365, 2, 20, 12], ['wolf', 535, 392, 1, 18, 109], ['wolf', 255, 220, 3, 18, 110],
  ['boar', 415, 185, 2, 24, 14], ['boar', 285, 300, 3, 26, 16], ['boar', 465, 330, 2, 20, 19], ['wolf', 325, 320, 3, 20, 113], ['wolf', 505, 425, 3, 20, 116], ['deer', 420, 455, 3, 32, 155]]
export const LINK = 45 /* 出生點相距 45 公尺內併成一群，避免同一場戰鬥的兩隻由不同人計算 */

export function buildGroups(homes = HOMES, link = LINK) {
  const p = homes.map((_, i) => i), find = i => (p[i] === i ? i : (p[i] = find(p[i])))
  for (let i = 0; i < homes.length; i++) for (let j = 0; j < i; j++) if (Math.hypot(homes[i][1] - homes[j][1], homes[i][2] - homes[j][2]) <= link) p[find(i)] = find(j)
  const by = new Map()
  homes.forEach((h, i) => { const k = find(i); if (!by.has(k)) by.set(k, []); by.get(k).push(h) })
  return [...by.values()].map((hs, gid) => {
    const x = hs.reduce((a, h) => a + h[1], 0) / hs.length, y = hs.reduce((a, h) => a + h[2], 0) / hs.length
    const r = Math.max(...hs.map(h => Math.hypot(h[1] - x, h[2] - y) + h[4] / 2)), ids = []
    for (const h of hs) for (let i = 0; i < h[3]; i++) ids.push(h[5] + i)
    return { gid, x, y, r, ids }
  })
}

/* 主控資格與交接規則（距離都從群中心算）：
   120 公尺內、前端回報已就緒、在線滿三秒、不在背景、下行沒有停住、最近 1.5 秒有上傳 → 有資格；都沒有人合格就先沒人主持，不勉強指派；
   超過 160 公尺、斷線或退背景 → 立刻交出。
   有更近的人不馬上換：要近 40 公尺以上而且維持 3 秒，才換手。 */
export const TAKE_R = 120, KEEP_R = 160, SWAP_GAP = 40, SWAP_MS = 3000, STALE_MS = 3500, FRESH_MS = 1500, READY_MS = 3000
export function pickOwner(g, own, ents, now) {
  const dist = e => Math.hypot(e.x - g.x, e.y - g.y)
  const able = e => e && !e.lost && e.at && !e.away && !e.stall && !e.off /* 位置不被承認的人不能主持 */
  const cur = own.ent && able(own.ent) && now - own.ent.at <= STALE_MS && dist(own.ent) <= KEEP_R ? own.ent : null
  let best = null, bs = Infinity
  for (const e of ents) {
    if (!able(e) || !e.ready || now < (e.banned || 0) || now - (e.born || 0) < READY_MS || now - e.at > FRESH_MS) continue
    const d = dist(e); if (d > TAKE_R) continue
    /* 上傳間隔不穩（網路慢）每多 100 毫秒當作多 10 公尺 */
    const s = d + Math.max(0, (e.gap || 0) - 250) / 10
    if (s < bs || (s === bs && best && e.slot < best.slot)) { bs = s; best = e }
  }
  if (!cur) { own.want = null; return best }
  if (!best || best === cur || dist(cur) - bs < SWAP_GAP) { own.want = null; return cur }
  if (own.want !== best) { own.want = best; own.since = now; return cur }
  return now - own.since >= SWAP_MS ? best : cur
}

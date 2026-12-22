// 放棄追擊後跑回家、城門口進進出出。node home.mjs 地圖資料.json.gz [--html 舊版] [--n 每群幾次]
// 出生點、離家上限、城牆都用正式的；玩家把野獸引到上限外，再走開。
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadMap, compile, build, rng } from './world.mjs'
import { NAME } from './run.mjs'

const DT = 1 / 60
const walker = (W, stop) => (dir, v) => {
  const { P } = W
  for (const o of [0, 0.4, -0.4, 0.9, -0.9, 1.5, -1.5, 2.2, -2.2]) {
    const x = P.X + Math.sin(dir + o) * v * DT, y = P.Y + Math.cos(dir + o) * v * DT
    if (W.blocked(x, y, W.walkTop(x, y, P.y + 0.05), true) || W.walkTop(x, y, P.y + 0.05) - W.gridH(x, y) < 0.3 && (W.slopeAt(x, y) > 0.7 || W.waterAt(x, y) - W.gridH(x, y) > 0.3) || stop?.(x, y)) continue
    P.X = x; P.Y = y; P.y = W.walkTop(x, y, P.y + 0.05)
    return true
  }
  return false
}
// 每群出生點朝不同方向引出去，直到牠放棄；然後玩家不動（牠自己回家），量回程
export function homeRun(map, factory, zone, a, seed) {
  const old = Math.random
  Math.random = rng(seed)
  try {
    const W = build(factory, map), { P } = W, [sp, hx, hy, rad] = zone, r = rng(seed + 9)
    let x = hx, y = hy, m = W.spawn(sp, x, y, r() * 6.283)
    for (let k = 0; k < 200 && (!W.mobFree(x, y, m, m.head, W.gridH(x, y) + 0.4) || W.slopeAt(x, y) > 0.6 || W.waterAt(x, y) > W.gridH(x, y)); k++) (m.X = x = hx + (r() - 0.5) * rad), (m.Y = y = hy + (r() - 0.5) * rad), (m.y = W.gridH(x, y))
    m.hx = hx; m.hy = hy; m.rad = rad; m.cb.max = m.cb.hp = 1000
    P.X = x + Math.sin(a) * 5; P.Y = y + Math.cos(a) * 5; P.y = W.gridH(P.X, P.Y)
    if (W.blocked(P.X, P.Y, P.y, true) || W.townGap(P.X, P.Y) < 0) return null
    const go = walker(W), out = { sp, hx, hy, a, gave: 0, back: 0, stuckN: 0, stuck: 0, far: 0, clip: 0, path: [] }
    let ox = 0, oy = 0, slow = 0, bad = false
    for (let i = 0; i < 60 * 90; i++) {
      const c = m.cb
      if (!c.leash && !out.gave) { if (Math.hypot(P.X - m.X, P.Y - m.Y) < 9) go(a, 6) } else out.gave ||= i * DT
      if (out.gave && c.leash === false) { out.back = i * DT - out.gave; break }
      if (out.gave) { P.X = m.X + 200; P.Y = m.Y; if (c.warnT > 0) { ox = m.X; oy = m.Y } }
      if (out.gave && c.warnT <= 0) {
        const v = Math.hypot(m.X - ox, m.Y - oy) / DT
        slow = v < 0.3 ? slow + DT : 0
        const b = slow > 0.2
        if (b) { if (!bad) { out.stuckN++; out.stuck += 0.2 } out.stuck += DT }
        bad = b
      }
      ox = m.X; oy = m.Y
      if (W.mobClipN(m.X, m.Y, m, m.head)) out.clip++
      out.far = Math.max(out.far, Math.hypot(m.X - hx, m.Y - hy))
      if (i % 30 === 0) out.path.push([+m.X.toFixed(1), +m.Y.toFixed(1)])
      // 玩家在 45 公尺外時主遊戲仍會跑牠；這裡玩家放遠處但保持模型更新距離
      if (out.gave) { P.X = m.X + 60; P.Y = m.Y }
      W.step(DT)
    }
    return out
  } finally { Math.random = old }
}
// 城門：玩家在門洞正中間（西門 X 490、北門 Y 172…）每隔一段時間進出，野獸在門外
const HOME = { wolf: [300, 262], boar: [385, 215], lynx: [585, 362], ibex: [440, 575], marsh: [705, 678] }
export const GATES = [['西門', 490, 245, -1, 0], ['北門', 540, 172, 0, -1], ['東門', 632, 262, 1, 0], ['南門', 575, 320, 0, 1]]
export function gateRun(map, factory, sp, [name, gx, gy, ux, uy], seed, seconds = 40) {
  const old = Math.random
  Math.random = rng(seed)
  try {
    const W = build(factory, map), { P } = W, go = rng(seed + 3), out = { name, sp, inside: 0, stuckN: 0, stuck: 0, spin: 0, turns: 0, strikeIn: 0, gave: 0, clip: 0, cries: 0, wind: 0 }
    let m
    for (let r = 9; r < 24 && !m; r += 1) for (let k = -4; k <= 4 && !m; k++) {
      const x = gx + ux * r + uy * k * 1.5, y = gy + uy * r + ux * k * 1.5, t = W.spawn(sp, x, y, Math.atan2(gx - x, gy - y))
      t.y = W.walkTop(x, y, 99)   // 北門外是橋，要站在橋面上
      if (W.mobFree(x, y, t, t.head, t.y + 0.05) && (t.y > W.gridH(x, y) + 0.3 || W.slopeAt(x, y) < 0.6 && W.waterAt(x, y) <= W.gridH(x, y))) { m = t; m.hx = gx + ux * 22; m.hy = gy + uy * 22; W.MOBS.length = 0; W.MOBS.push(m) }
    }
    if (!m) return null
    P.X = gx + ux * 3; P.Y = gy + uy * 3; P.y = W.walkTop(P.X, P.Y, 99)
    const step = walker(W)
    let to = -3, left = 1, ox = m.X, oy = m.Y, slow = 0, bad = false, w0 = 0, ret = false, last = 0, sinceTurn = 9
    for (let i = 0; i < seconds * 60; i++) {
      if ((left -= DT) < 0) { to = [-3, 3, 0.4, -0.4, 6][Math.floor(go() * 5)]; left = 0.6 + go() * 2 }
      const tx = gx + ux * to, ty = gy + uy * to
      if (Math.hypot(tx - P.X, ty - P.Y) > 0.12) step(Math.atan2(tx - P.X, ty - P.Y), 5.2)
      const h = m.head, was = m.cb.st
      W.step(DT)
      const c = m.cb, v = Math.hypot(m.X - ox, m.Y - oy) / DT, w = Math.atan2(Math.sin(m.head - h), Math.cos(m.head - h)) / DT
      if (W.townGap(m.X, m.Y) < 0) out.inside++
      if (was === 'chase' && c.st === 'wind') { out.wind++; if (W.townGap(P.X, P.Y) < 0) out.strikeIn++ }
      if (Math.abs(w - w0) > 3) out.spin++
      if (W.mobClipN(m.X, m.Y, m, m.head)) out.clip++
      if (!!c.returning !== ret) { ret = !!c.returning; if (ret) out.gave++; if (sinceTurn < 1) out.turns++; sinceTurn = 0 }
      sinceTurn += DT
      const moving = c.st === 'chase' ? c.cd <= 0 : c.returning && !(c.warnT > 0)
      slow = moving && v < 0.3 ? slow + DT : 0
      const b = slow > 0.2
      if (b) { if (!bad) { out.stuckN++; out.stuck += 0.2 } out.stuck += DT }
      bad = b; w0 = w; ox = m.X; oy = m.Y
      if (Math.hypot(P.X - m.X, P.Y - m.Y) > 44 && c.st === 'roam') m.cb.agg = false
    }
    return out
  } finally { Math.random = old }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1] }
  const map = loadMap(process.argv[2]), f = compile(readFileSync(arg('html', fileURLToPath(new URL('../../../../index.html', import.meta.url))), 'utf8')), n = +arg('n', 8)
  const zones = new Map()
  for (const m of map.MOBS) if (['wolf', 'boar', 'lynx', 'marsh', 'ibex'].includes(m.sp)) {
    // 倒資料時每種的第一隻被挪去量身形，換回正式出生點
    const [hx, hy] = m.hx === 290 && m.hy === 262 ? HOME[m.sp] : [m.hx, m.hy]
    zones.set([m.sp, hx, hy].join(), [m.sp, hx, hy, m.rad])
  }
  const rows = []
  for (const z of zones.values()) for (let k = 0; k < n; k++) { const r = homeRun(map, f, z, (k + 0.3) * 6.283 / n, 1000 + k + z[1] * 7); if (r) rows.push(r) }
  for (const sp of ['wolf', 'boar', 'ibex', 'lynx', 'marsh']) { const l = rows.filter((r) => r.sp === sp && r.gave); if (l.length) console.log(`回家 ${NAME[sp]} ${l.length}次｜到家 ${l.filter((r) => r.back).length}｜卡住 ${l.reduce((a, r) => a + r.stuckN, 0)}次 ${l.reduce((a, r) => a + r.stuck, 0).toFixed(1)}秒｜最久 ${Math.max(...l.map((r) => r.back)).toFixed(0)}秒｜最遠 ${Math.max(...l.map((r) => r.far)).toFixed(0)}公尺｜穿模 ${l.reduce((a, r) => a + r.clip, 0)}`) }
  console.log('沒放棄', rows.filter((r) => !r.gave).map((r) => `${r.sp} ${r.hx},${r.hy} ${r.a.toFixed(1)}`).join('｜') || '無')
  console.log('沒到家', rows.filter((r) => r.gave && !r.back).map((r) => `${r.sp} ${r.hx},${r.hy} ${r.a.toFixed(1)} ${r.path.at(-1)}`).join('｜') || '無')
  console.log('卡最久', rows.sort((a, b) => b.stuck - a.stuck).slice(0, 6).map((r) => `${r.sp} ${r.hx},${r.hy} ${r.a.toFixed(1)} ${r.stuck.toFixed(1)}秒`).join('｜'))
  const g = []
  for (const G of GATES) for (const sp of ['wolf', 'boar', 'lynx']) for (let s = 1; s <= 3; s++) { const r = gateRun(map, f, sp, G, s * 77); if (r) g.push(r) }
  for (const G of GATES) { const l = g.filter((r) => r.name === G[0]), t = (k) => l.reduce((a, r) => a + r[k], 0); console.log(`${G[0]} ${l.length}場×40秒｜進城格 ${t('inside')}｜折返 ${t('gave')}｜一秒內反覆 ${t('turns')}｜卡住 ${t('stuckN')}次 ${t('stuck').toFixed(1)}秒｜轉速突跳 ${t('spin')}｜出招 ${t('wind')}（對城內 ${t('strikeIn')}）｜穿模 ${t('clip')}`) }
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify({ rows, g }))
}

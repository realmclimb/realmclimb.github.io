// 全圖實體物件普查：每一種東西挑幾個，六種野獸單隻與三隻狼各追打一回，記下卡住、身體埋進物件、招式被擋掉。
// node survey.mjs 地圖資料.json.gz [--n 每種幾個] [--only 名稱片段] [--sp wolf,boar] [--html 舊版] [--out 檔.json] [--list]
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadMap, compile, build, rng } from './world.mjs'
import { play } from './run.mjs'
import { TEAMS, team } from './course.mjs'

const BODY = JSON.parse(readFileSync(new URL('bodies.json', import.meta.url)))
const inTown = (x, y) => x > 484 && x < 638 && y > 166 && y < 326
const LINE = [[/lamp|LAMP|燈/i, '燈柱'], [/fence|柵|pen/i, '柵欄']]

// 碰撞體 → 種類名稱
export function kindOf(c) {
  if (c.mesh) return '模型 ' + (c.name || '?')
  if (c.tree) return '樹 ' + (c.last > 60 ? '大' : '') + c.T.length + '-' + c.T[0]
  const who = (c.who || '').split('<').map((w) => w.split(':')[0]).filter((w) => !/^(addCol|colBox|colCircle|\?)$/.test(w))[0]
  const at = (c.who || '').split('<').map((w) => w.split(':')).find((w) => !/^(addCol|colBox|colCircle)$/.test(w[0]))
  return (c.circle ? '柱 ' : '牆 ') + (who || '主程式') + ':' + (at?.[1] || '')
}
export function objects(map, n, seed = 3) {
  const all = new Map(), rand = rng(seed), seen = new Set(), put = (k, o) => (all.get(k) || all.set(k, []).get(k)).push(o)
  for (const l of map.COLS.values()) for (const c of l) if (!seen.has(c)) { seen.add(c); if (c.top > -1e8 || c.mesh) put(kindOf(c), { x: c.x, y: c.y, r: c.tree ? c.tr : (c.r ?? Math.hypot(c.hl, c.hw)), c }) }
  for (const l of map.rockGrid.values()) for (const e of l) put(e.radius > 1.2 ? '岩石 大' : e.radius > 0.6 ? '岩石 中' : '岩石 小', { x: e.x, y: e.y, r: e.radius, c: e })
  for (const l of map.CVG.values()) for (const e of l) if (e.t === 'sb') put('灌木', { x: e.x, y: e.y, r: e.s * 0.82, c: e })
  for (const w of map.WALK) { const k = Math.min(w.hl, w.hw) > 0.9 && w.hl > 3 ? (w.sf === 'stone' ? '石板橋、步道' : '橋、棧道') : null; if (k) for (const s of [-1, 0, 1]) put(k, { x: w.x + s * w.hl * w.c, y: w.y + s * w.hl * w.s, r: w.hw, c: w }) }
  // 樁屋：板上、板下是同一個平面座標，分開測
  for (const [kind, l] of [...all]) if (/W3/.test(kind)) for (const o of l) for (const w of map.WALK) if (w.th && Math.hypot(w.x - o.x, w.y - o.y) < 12 && Math.max(w.ta ?? w.top, w.tb ?? w.top) > 1.6) { put('樁屋 板上', { x: w.x, y: w.y, r: 1, up: ((w.ta ?? w.top) + (w.tb ?? w.top)) / 2, c: w }); break }
  const out = []
  for (const [kind, l] of all) {
    // 牆、柵欄很長：取端點與中間
    const wide = l.flatMap((o) => (o.c.hl > 2 && !o.c.sf ? [-1, 0, 1].map((s) => ({ ...o, x: o.x + s * o.c.hl * o.c.c, y: o.y + s * o.c.hl * o.c.s, r: 0.5 })) : [o])).filter((o) => o.x > 60 && o.x < 1100 && o.y > 70 && o.y < 1060)
    const free = wide.filter((o) => !inTown(o.x, o.y))
    for (let i = free.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [free[i], free[j]] = [free[j], free[i]] }
    out.push({ kind, total: l.length, town: wide.length - free.length, list: free, want: n })
  }
  return out
}
// 玩家與野獸都在樁屋的板子上：沿著板面來回跑
function above(W, o, sp, n, id) {
  const l = [], rand = rng(id * 97 + 5)
  for (let a = -9; a <= 9; a += 0.4) for (let b = -9; b <= 9; b += 0.4) { const x = o.x + a, y = o.y + b, z = W.walkTop(x, y, o.up + 0.3); if (Math.abs(z - o.up) < 0.7 && z - W.gridH(x, y) > 1 && !W.blocked(x, y, z, true)) l.push([x, y, z]) }
  if (l.length < 40) return null
  const pick = () => l[Math.floor(rand() * l.length)]
  for (let t = 0; t < 400; t++) {
    const p = pick(), mobs = []
    W.MOBS.length = 0
    for (let i = 0; i < 60 && mobs.length < n; i++) { const [x, y, z] = pick(), h = Math.atan2(p[0] - x, p[1] - y); if (Math.hypot(x - p[0], y - p[1]) < 3.5) continue; const m = W.spawn(sp, x, y, h); m.y = z; if (W.mobFree(x, y, m, h, z + 0.05)) mobs.push([x, y, h, z]); else W.MOBS.pop() }
    if (mobs.length < n) continue
    return { id, seed: 5, tag: '普查', sp, mobs, px: p[0], py: p[1], pz: p[2], cx: o.x, cy: o.y, open: true, hunt: sp === 'deer', path: Array.from({ length: 9 }, (_, i) => { const q = pick(); return [q[0], q[1], 5.04, i % 2 ? 2 : 0.01] }) }
  }
  return null
}
// 玩家貼著物件站 → 繞半圈 → 再貼著站 → 跑開 → 回頭站到另一側；野獸從物件背後過來
export function scene(W, o, sp, n, id) {
  if (o.up !== undefined) return above(W, o, sp, n, id)
  const { P } = W, R = Math.min(o.r, 9), ok = (x, y) => { const g = W.gridH(x, y), t = W.walkTop(x, y, g + 0.6); return !W.blocked(x, y, t, true) && (t > g + 0.3 || (W.slopeAt(x, y) < 0.6 && W.waterAt(x, y) - g < 0.3)) }
  const ring = []
  for (let k = 0; k < 24; k++) { const a = (k * Math.PI) / 12; for (let r = R * 0.4 + 0.5; r < R + 3; r += 0.2) if (ok(o.x + r * Math.sin(a), o.y + r * Math.cos(a)) && ok(o.x + (r + 0.1) * Math.sin(a), o.y + (r + 0.1) * Math.cos(a))) { ring.push([a, r, o.x + (r + 0.1) * Math.sin(a), o.y + (r + 0.1) * Math.cos(a)]); break } }
  if (ring.length < 5) return null
  const at = (a) => ring.reduce((p, q) => (Math.abs(Math.atan2(Math.sin(p[0] - a), Math.cos(p[0] - a))) < Math.abs(Math.atan2(Math.sin(q[0] - a), Math.cos(q[0] - a))) ? p : q))
  for (let t = 0; t < 24; t++) {
    const a0 = id * 2.4 + t * 0.7, p = at(a0), mobs = []
    W.MOBS.length = 0
    for (let k = 0; k < n; k++) for (let i = 0; i < 40; i++) {
      const b = a0 + Math.PI + (i % 9 - 4) * 0.25, d = p[1] + 4 + i * 0.12, x = o.x + d * Math.sin(b) + k * 2.6 * Math.cos(b), y = o.y + d * Math.cos(b) - k * 2.6 * Math.sin(b)
      if (!ok(x, y)) continue
      const g = W.gridH(x, y), z = W.walkTop(x, y, g + 0.6), h = Math.atan2(p[2] - x, p[3] - y)
      // 生在平地或橋上，不生在箱子頂；和玩家同一層，不隔著懸崖
      if ((z > g + 0.1 && !o.c.sf) || Math.abs(z - W.walkTop(p[2], p[3], W.gridH(p[2], p[3]) + 0.6)) > 3) continue
      const m = W.spawn(sp, x, y, h)
      m.y = z
      if (W.mobFree(x, y, m, h, m.y + 0.05) && !hull(W, m).length) { mobs.push([x, y, h, z]); break }
      W.MOBS.pop()
    }
    if (mobs.length < n) continue
    const v = 5.04, out = (a, d) => { const q = at(a); for (let r = d; r > 1; r -= 0.5) { const x = o.x + (q[1] + r) * Math.sin(q[0]), y = o.y + (q[1] + r) * Math.cos(q[0]); if (ok(x, y)) return [x, y, v] } return [q[2], q[3], v] }
    const go = (a, s) => { const q = at(a); return s ? [q[2], q[3], v, s] : [q[2], q[3], v] }
    return { id, seed: 5, tag: '普查', sp, mobs, px: p[2], py: p[3], cx: o.x, cy: o.y, open: true, hunt: sp === 'deer', path: [go(a0, 2.4), go(a0 + 0.8), go(a0 + 1.6), go(a0 + 2.4), go(a0 + 3.1, 2.2), out(a0 + 3.1, 6), out(a0 + 4.4, 5), go(a0 + 4.7, 2.4), go(a0 + 5.5), go(a0 + 6.3, 2)] }
  }
  return null
}
// 身體外殼埋進實體超過 5 公分的點
export function hull(W, m, limit = 0.05) {
  const B = BODY[m.sp], v = m.va || 0, L = B[v < 0.4 ? '站' : v < 4 ? '小跑' : '奔跑'], fx = Math.sin(m.head), fy = Math.cos(m.head), l = [], y = m.y + (m.cb.lift || 0)
  for (const [a, w1, w2, h0, h1] of L) for (const s of [-w1, 0, w2]) { const q = W.sunk(m.X + fx * a + fy * s, m.Y + fy * a - fx * s, y + Math.max(0.3, h0), y + h1); if (q && q.deep > limit) l.push({ a, s, deep: q.deep, c: q.c }) }
  return l
}
// 近身招的射程：站在這個距離內盯著人，是兩次出招之間的空檔
const near = (c) => Math.max(...Object.values(c.moves).filter((M) => M.shape !== 'leap' && !(M.dash > 3)).map((M) => M.max || 0), 0)
// 衝到一半停下來，是撞到同伴、玩家在預備期間閃到東西後面（本來就該落空），還是一開始就對著東西衝
function blame(W, m, q) {
  const h = m.head, x = m.X + 0.3 * Math.sin(h), y = m.Y + 0.3 * Math.cos(h), all = [...W.MOBS]
  W.MOBS.length = 0; W.MOBS.push(m)
  const alone = W.mobFree(x, y, m, h) && !(W.slopeAt(x, y) > 0.75) && W.waterAt(x, y) - W.gridH(x, y) < 0.5
  W.MOBS.length = 0; W.MOBS.push(...all)
  return alone ? 'mate' : q.clear && Math.hypot(W.P.X - q.px, W.P.Y - q.py) > 0.8 ? 'dodged' : 'wasted'
}
export function check(map, factory, S) {
  const out = { stall: [], deep: [], wasted: [], dodged: [], mate: [], slow: [], through: [], guard: 0, wind: 0, hit: 0 }
  let W; const st = new Map()
  const r = play(map, factory, S, {
    seconds: S.hunt ? 12 : 17, steps: 600, world: (w) => (W = w),
    after(i, mobs) {
      mobs.forEach((m, k) => {
        const c = m.cb, q = st.get(m) || st.set(m, { still: 0, deep: null, st: 'chase', aim: 0, X: m.X, Y: m.Y }).get(m), d = Math.hypot(W.P.X - m.X, W.P.Y - m.Y), face = Math.abs(Math.atan2(Math.sin(Math.atan2(W.P.X - m.X, W.P.Y - m.Y) - m.head), Math.cos(Math.atan2(W.P.X - m.X, W.P.Y - m.Y) - m.head)))
        const v = Math.hypot(m.X - q.X, m.Y - q.Y) * 60, want = Math.max(2.2, c.capF + c.capW + 0.36) + 0.65, turning = Math.abs((m.head - (q.h ?? m.head)) * 60) > 0.6
        // 一、想動卻動不了。全找過了、確定搆不到人（箱子圍住、懸崖上）而停下來盯著人，另外記
        const shut = c.route?.short && !c.route.job && c.vx1 === m.X && c.vy1 === m.Y
        if (c.guard || shut) out.guard += 1 / 60
        const idle = c.st === 'chase' && !c.returning && v < 0.3 && !turning && !(c.guard || shut) && !(d <= Math.max(want, near(c)) && (c.cd > 0 || face < 0.4)) && !(c.timid && d > 7) && !(mobs.length > 1 && d < 6.5)
        q.still = idle ? q.still + 1 / 60 : 0
        if (q.still > 0.5 && q.still - 1 / 60 <= 0.5) out.stall.push({ i, k, x: +m.X.toFixed(1), y: +m.Y.toFixed(1), s: 0.5 })
        else if (q.still > 0.5) out.stall.at(-1).s += 1 / 60
        // 二、身體埋進物件
        const deep = hull(W, m)
        if (deep.length) { const top = deep.reduce((a, b) => (a.deep > b.deep ? a : b)); if (!q.deep) out.deep.push((q.deep = { i, k, x: +m.X.toFixed(1), y: +m.Y.toFixed(1), n: 0, cm: 0, at: '', st: c.st, mv: c.mv })); q.deep.n++; if (top.deep * 100 > q.deep.cm) { q.deep.cm = Math.round(top.deep * 100); q.deep.at = top.a > 0.6 ? '頭' : top.a < -0.4 ? '臀' : '身'; q.deep.what = top.c.rock ? '岩石' : top.c.name || (top.c.tree ? '樹' : '牆柱') } } else q.deep = null
        // 三、招式：起手後被物件擋掉，或面前隔著東西硬打
        if (c.st === 'wind' && q.st === 'chase') { out.wind++; const M = c.moves[c.mv], go = M.shape === 'leap' ? 4 : M.dash || 0, need = Math.min(go, d - c.capF - c.capW - 0.36)
          q.from = [m.X, m.Y]; q.hit = 0; q.px = W.P.X; q.py = W.P.Y
          // 起手那一刻，直線衝得到人嗎
          q.clear = need < 0.3 || W.mobReach(m.X, m.Y, Math.atan2(W.P.X - m.X, W.P.Y - m.Y), need, m) > need - 0.55
           if (M.shape !== 'leap' && W.P.y - m.y < 0.6) for (let u = 0.15; u < 0.9; u += 0.1) if (W.solidAt(m.X + (W.P.X - m.X) * u, m.Y + (W.P.Y - m.Y) * u, m.y + 0.7, m.y + 0.9)) { out.through.push({ i, k, mv: c.mv, x: +m.X.toFixed(1), y: +m.Y.toFixed(1) }); break } }
        if (W.log.some(([o]) => o === m)) (q.hit = 1), out.hit++
        if (c.st === 'recover' && q.st === 'strike') { const M = c.moves[c.mv], go = M.shape === 'leap' ? 4 : M.dash || 0, did = Math.hypot(m.X - q.from[0], m.Y - q.from[1]); if (go > 3 && did < go * 0.3 && !q.hit && d > want) out[blame(W, m, q)].push({ i, k, mv: c.mv, m: +did.toFixed(1), clear: q.clear, moved: +Math.hypot(W.P.X - q.px, W.P.Y - q.py).toFixed(1), x: +m.X.toFixed(1), y: +m.Y.toFixed(1) }) }
        // 四、輪到牠、距離也夠，卻一直瞄不準
        const aim = c.st === 'chase' && c.aimKey && c.cd <= 0 && v < 0.5
        q.aim = aim ? q.aim + 1 / 60 : 0
        if (q.aim > 1 && q.aim - 1 / 60 <= 1) out.slow.push({ i, k, mv: c.aimKey, x: +m.X.toFixed(1), y: +m.Y.toFixed(1) })
        q.X = m.X; q.Y = m.Y; q.h = m.head; q.st = c.st
      })
    },
  })
  return out
}
// pins：只跑指定座標的物件 [[種類開頭, x, y, 名稱]]，回歸測試用
export function survey(map, factory, { n = 2, only, sps, seen, pins } = {}) {
  const res = []
  let kinds = objects(map, n)
  if (pins) kinds = pins.map(([k, x, y, name]) => {
    const o = kinds.filter((K) => K.kind.startsWith(k)).flatMap((K) => K.list).find((o) => Math.hypot(o.x - x, o.y - y) < 0.3)
    if (!o) throw Error(`地圖資料裡找不到 ${name} (${x}, ${y})，重新倒一份`)
    return { kind: name, total: 1, town: 0, list: [o] }
  })
  for (const K of kinds) {
    if (only && !K.kind.includes(only)) continue
    let used = 0, bad = 0
    const row = { kind: K.kind, total: K.total, town: K.town, tried: 0, runs: 0, stall: [], deep: [], wasted: [], dodged: [], mate: [], slow: [], through: [], guard: 0, wind: 0, hit: 0 }
    for (const o of K.list) {
      if (used >= n || bad > 40) break
      const W = build(factory, map, { town: false })
      if (!scene(W, o, 'wolf', 1, used)) { bad++; continue }
      used++
      for (const [sp, k] of TEAMS) {
        if (pins && (res.length + TEAMS.findIndex((t) => t[0] === sp && t[1] === k)) % 7 > 3) continue   // 回歸測試每處輪四隊，全部物種都輪得到
        if (sps && !sps.includes(sp + (k > 1 ? k : ''))) continue
        const S = scene(W, o, sp, k, used)
        if (!S) continue
        const r = check(map, factory, S)
        row.runs++; row.wind += r.wind; row.guard += r.guard; row.hit += r.hit
        for (const key of ['stall', 'deep', 'wasted', 'dodged', 'mate', 'slow', 'through']) for (const e of r[key]) row[key].push({ who: team(sp, k), o: [+o.x.toFixed(1), +o.y.toFixed(1)], id: used, ...e })
      }
    }
    row.tried = used
    res.push(row); seen?.(row)
  }
  return res
}
export const brief = (r) => `${r.kind}（全圖 ${r.total}，城內 ${r.town}）試 ${r.tried} 個 ${r.runs} 場｜卡住 ${r.stall.length}｜穿模 ${r.deep.length}（最深 ${Math.max(0, ...r.deep.map((e) => e.cm))} 公分）｜招式被擋 ${r.wasted.length}（玩家閃到後面 ${r.dodged.length}、同伴擋 ${r.mate.length}）｜瞄不準 ${r.slow.length}｜隔物出招 ${r.through.length}｜搆不到守候 ${r.guard.toFixed(0)} 秒｜出招 ${r.wind} 命中 ${r.hit}`
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i < 0 ? d : process.argv[i + 1] }
  const map = loadMap(process.argv[2]), f = compile(readFileSync(arg('html', fileURLToPath(new URL('../../../../index.html', import.meta.url))), 'utf8'))
  if (process.argv.includes('--list')) { for (const K of objects(map, 1)) console.log(K.kind, K.total, '城內', K.town, K.list[0] ? K.list[0].x.toFixed(0) + ',' + K.list[0].y.toFixed(0) + ' r' + K.list[0].r.toFixed(1) : ''); process.exit() }
  const res = survey(map, f, { n: +arg('n', 2), only: arg('only'), sps: arg('sp')?.split(','), seen: (r) => console.log(brief(r)) })
  const t = (k) => res.reduce((a, r) => a + r[k].length, 0), e = (k) => res.reduce((a, r) => a + r[k], 0)
  console.log(`合計 ${res.length} 種 ${e('tried')} 個 ${e('runs')} 場｜卡住 ${t('stall')}｜穿模 ${t('deep')}｜招式被擋 ${t('wasted')}（玩家閃到後面 ${t('dodged')}、同伴擋 ${t('mate')}）｜瞄不準 ${t('slow')}｜隔物出招 ${t('through')}｜搆不到守候 ${e('guard').toFixed(0)} 秒｜出招 ${e('wind')} 命中 ${e('hit')}`)
  if (arg('out')) writeFileSync(arg('out'), JSON.stringify(res))
}

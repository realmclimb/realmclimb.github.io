// 首領不呆站普查：玩家貼著柵欄、牆、水邊、碼頭站三十秒（站著不動／一直黏在牠正面），看多久沒出手、連續站著多久。
// node boss_idle.mjs 地圖.json.gz [每種幾處] [marsh|lynx] [--html 舊版]
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadMap, compile, build } from './world.mjs'
import { play } from './run.mjs'
import { objects, scene } from './survey.mjs'
import { watch, faults } from './idle.mjs'

const GROUPS = [['柵欄', /act1Models:8438/], ['牆', /^牆 主程式|seg:|placeM:|house:|buildObjects:|bridgeBase:15/], ['碼頭', /^橋、棧道|^樁屋 板上|piles:|deckPosts/]]
export function sites(map, factory, n) {
  const W = build(factory, map, { town: false }), all = objects(map, n), out = []
  for (const [name, re] of GROUPS) {
    const l = all.filter((K) => re.test(K.kind)).map((K) => K.list), mix = []
    for (let i = 0; mix.length < l.reduce((a, b) => a + b.length, 0); i++) for (const a of l) if (a[i]) mix.push(a[i])
    out.push([name, mix])
  }
  // 水邊：地圖裁切範圍裡，水深剛好走不下去的點
  const near = all.filter((K) => /橋、棧道|bridge|piles/.test(K.kind)).flatMap((K) => K.list), water = []
  for (const o of near) for (let k = 0; k < 12; k++) {
    const x = o.x + 7 * Math.sin(k / 2), y = o.y + 7 * Math.cos(k / 2), deep = W.waterAt(x, y) - W.gridH(x, y)
    if (W.gridH(x, y) !== 0 && deep > 0.45 && deep < 1.2 && water.every((p) => Math.hypot(p.x - x, p.y - y) > 4)) water.push({ x, y, r: 1, c: {} })
  }
  out.push(['水邊', water])
  return out
}
// 不靠遊戲的尋路：半公尺格點一格一格走，看牠的身體到底進不進得了出手距離。回傳要走幾公尺（只找 limit 公尺內），圍欄圈住、隔著牆的場合回傳 Infinity
export function reachable(map, factory, S, sp = 'marsh', limit = 14) {
  const W = build(factory, map, { town: false }), [x0, y0, h, z] = S.mobs[0], m = W.spawn(sp, x0, y0, h), q = [[0, 0, 0]], seen = new Set(['0,0'])
  if (z !== undefined) m.y = z
  const near = Math.max(...Object.values(m.cb.moves).filter((M) => !(M.dash > 3)).map((M) => M.max || 0))
  const turn = (x, y) => [0, 2, 4, 6].some((k) => W.mobFree(x, y, m, (k * Math.PI) / 8, m.y + 0.6))
  for (let i = 0; i < q.length && i < 6000; i++) {
    const [a, b, n] = q[i], x = x0 + a / 2, y = y0 + b / 2, d = Math.hypot(S.px - x, S.py - y)
    if (d < near && (!W.contactClear || W.contactClear(m, x, y, S.px, S.py, d))) return n / 2
    if (n >= limit * 2) continue
    for (const [u, v] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const k = a + u + ',' + (b + v), X = x + u / 2, Y = y + v / 2
      if (seen.has(k) || Math.hypot(X - S.px, Y - S.py) > 24) continue
      seen.add(k)
      if (W.slopeAt(X, Y) < 0.75 && W.waterAt(X, Y) - W.gridH(X, Y) < (m.wade || 0.5) && turn((x + X) / 2, (y + Y) / 2) && turn(X, Y)) q.push([a + u, b + v, n + 1])
    }
  }
  return Infinity
}
export function stand(map, factory, S, { hug = false, seconds = 30, sp = 'marsh', see } = {}) {
  let W, hit = 0
  const T = { ...S, path: [[S.px, S.py, 5, 999]] }, w = watch()
  play(map, factory, T, {
    seconds, steps: 600, world: (o) => (W = o),
    after(i, [m]) {
      const P = W.P
      w.tick(m, P, W.contactClear(m, m.X, m.Y, P.X, P.Y, Math.hypot(P.X - m.X, P.Y - m.Y)))
      hit += W.log.length
      see?.(i, m, W)
      if (!hug) return
      // 黏在正面兩公尺：照跑速追過去，走不過去就站著
      const x = m.X + 2.1 * Math.sin(m.head) - P.X, y = m.Y + 2.1 * Math.cos(m.head) - P.Y, d = Math.hypot(x, y), v = Math.min(5 / 60, d)
      if (d < 0.05) return
      const X = P.X + (x / d) * v, Y = P.Y + (y / d) * v, z = W.walkTop(X, Y, P.y + 0.05)
      if (Math.abs(z - P.y) < 0.6 && !W.blocked(X, Y, z, true) && !W.mobBlockHero(X, Y, z) && W.waterAt(X, Y) - z < 0.45) Object.assign(P, { X, Y, y: z })
    },
  })
  return { ...w.done(), hit }
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , file, count = 6, sp = 'marsh'] = process.argv, k = process.argv.indexOf('--html')
  const map = loadMap(file), base = loadMap(fileURLToPath(new URL('pins.json.gz', import.meta.url))), f = compile(readFileSync(k > 0 ? process.argv[k + 1] : fileURLToPath(new URL('../../../../index.html', import.meta.url)), 'utf8'))
  // 只倒了地形的檔沒有野獸尺寸：用回歸測試那份的
  if (!map.caps?.marsh) (map.caps = base.caps), (map.MOBS = base.MOBS)
  for (const [name, list] of sites(map, f, +count)) {
    let used = 0
    for (const o of list) {
      if (used >= +count) break
      const S = scene(build(f, map, { town: false }), o, sp, 1, used + 1)
      if (!S) continue
      const far = reachable(map, f, S, sp)
      if (far === Infinity) { console.log(name, `(${o.x.toFixed(1)}, ${o.y.toFixed(1)})`, '身體進不去，不算'); continue }
      used++
      for (const hug of [false, true]) {
        const r = stand(map, f, S, { hug, sp })
console.log(name, `(${o.x.toFixed(1)}, ${o.y.toFixed(1)})`, hug ? '黏正面' : '站著', `出手 ${r.n} 命中 ${r.hit} 首次 ${r.first.toFixed(1)} 短歇後 ${r.short.toFixed(1)} 長歇後 ${r.long.toFixed(1)} 沒做事 ${r.calm.toFixed(1)} 秒`, faults(r, { detour: true }).join('；'))
      }
    }
    if (!used) console.log(name, '沒有可用的位置')
  }
}

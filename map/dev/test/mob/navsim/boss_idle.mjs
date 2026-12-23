// 首領不呆站普查：玩家貼著柵欄、牆、水邊、碼頭站三十秒（站著不動／一直黏在牠正面），看多久沒出手、連續站著多久。
// node boss_idle.mjs 地圖.json.gz [每種幾處] [marsh|lynx] [--html 舊版]
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { loadMap, compile, build } from './world.mjs'
import { play } from './run.mjs'
import { objects, scene } from './survey.mjs'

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
export function stand(map, factory, S, { hug = false, seconds = 30, sp = 'marsh' } = {}) {
  let W, last = 0, gap = 0, n = 0, st = '', at, still = 0, calm = 0, hit = 0, spin = 0, h
  const T = { ...S, path: [[S.px, S.py, 5, 999]] }
  play(map, factory, T, {
    seconds, steps: 600, world: (w) => (W = w),
    after(i, [m]) {
      const c = m.cb, P = W.P
      if (h !== undefined) spin = Math.max(spin, Math.abs(Math.atan2(Math.sin(m.head - h), Math.cos(m.head - h))) * 57.3)
      h = m.head
      if (c.st === 'wind' && st !== 'wind') n++, (gap = Math.max(gap, i / 60 - last)), (last = i / 60)
      if (c.st !== 'chase') last = i / 60
      st = c.st
      hit += W.log.length
      still = at && c.st === 'chase' && Math.hypot(m.X - at[0], m.Y - at[1]) < 0.0025 && Math.abs(m.head - at[2]) < 0.005 ? still + 1 / 60 : 0
      calm = Math.max(calm, still)
      at = [m.X, m.Y, m.head]
      if (!hug) return
      // 黏在正面兩公尺：照跑速追過去，走不過去就站著
      const x = m.X + 2.1 * Math.sin(m.head) - P.X, y = m.Y + 2.1 * Math.cos(m.head) - P.Y, d = Math.hypot(x, y), v = Math.min(5 / 60, d)
      if (d < 0.05) return
      const X = P.X + (x / d) * v, Y = P.Y + (y / d) * v, z = W.walkTop(X, Y, P.y + 0.05)
      if (Math.abs(z - P.y) < 0.6 && !W.blocked(X, Y, z, true) && !W.mobBlockHero(X, Y, z) && W.waterAt(X, Y) - z < 0.45) Object.assign(P, { X, Y, y: z })
    },
  })
  return { n, gap: Math.max(gap, seconds - last), calm, hit, spin }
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
      used++
      for (const hug of [false, true]) {
        const r = stand(map, f, S, { hug, sp })
        console.log(name, `(${o.x.toFixed(1)}, ${o.y.toFixed(1)})`, hug ? '黏正面' : '站著', `出手 ${r.n} 命中 ${r.hit} 最長空檔 ${r.gap.toFixed(1)} 秒 連續站著 ${r.calm.toFixed(1)} 秒 單格轉 ${r.spin.toFixed(0)} 度`, r.gap > 7.5 || r.calm > 1 ? '★' : '')
      }
    }
    if (!used) console.log(name, '沒有可用的位置')
  }
}

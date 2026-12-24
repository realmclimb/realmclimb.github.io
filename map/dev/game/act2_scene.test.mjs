// 12-21 第二幕場景狀態：依任務進度重建暫代人物、第七盞燈柱、個人暴雨、任務首領與任務曲（讀檔重整同一結果）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { scene, lampOn, spot, codeHint, checkCode, castHook, CODE, GATED, L7, PIN, LAT, shaftLen, stumpH, shaftR, fallenPose, heldPose, shaftCols, postPose, slackPath, bortPin, deckEdge, ROD, rodHeld, rodWithSid, rodLocal, rodPitch, hookFly, HOUSE, MILL, houseBase, houseWindow, houseToMap, millHub, millWindow, millBase, bladeLen } from './act2.mjs'
const v = (quest, step, flags = {}, completed = []) => ({ quest, step, flags, completed })
const ids = (s) => s.actors.map((a) => a.id + (a.pose ? ':' + a.pose : ''))
test('暫代人物只在該段出現', () => {
  assert.deepEqual(ids(scene(v('05', 3))), [])
  assert.deepEqual(ids(scene(v('05', 4))), ['caspar'])
  assert.deepEqual(ids(scene(v('05', 5))), ['caspar'])
  assert.deepEqual(ids(scene(v('06', 0))), ['caspar', 'edmund'])   // 卡斯帕留在岸邊，玩家走到水門說完話才收
  assert.deepEqual(ids(scene(v('06', 1))), [])
  for (const s of [0, 1]) assert.deepEqual(ids(scene(v('07', s))), ['sid'])
  assert.deepEqual(ids(scene(v('07', 2))), [])
  assert.deepEqual(ids(scene(v('09', 0))), ['bort'])
  assert.deepEqual(ids(scene(v('09', 1))), ['bort', 'lumi'])
  assert.deepEqual(ids(scene(v('09', 3))), ['bort:pinned', 'lumi'])
  assert.deepEqual(ids(scene(v('09', 4))), ['bort:pinned', 'lumi'])
  assert.deepEqual(ids(scene(v('09', 5))), ['bort:sit', 'lumi'])
  assert.deepEqual(ids(scene(v('09', 7))), ['bort', 'lumi'])
  assert.deepEqual(ids(scene(v('09', 9))), [])
  assert.deepEqual(scene(null), scene(v(null, 0)))
})
test('第七盞燈柱、暴雨、首領依 09 進度與抉擇重建', () => {
  const east = { a2West: true, a2East: true }
  assert.equal(scene(v('09', 2, { a2West: true })).pillar, null)
  assert.equal(scene(v('09', 2, { a2West: true })).storm, false)
  for (const s of [3, 4]) assert.equal(scene(v('09', s, east)).pillar, 'fallen')
  assert.equal(scene(v('09', 3, east)).storm, true)
  assert.equal(scene(v('09', 5, { ...east, a2Priority: 'lamp' })).pillar, 'held')
  assert.equal(scene(v('09', 5, { ...east, a2Priority: 'bort' })).pillar, 'fallen')
  assert.equal(scene(v('09', 6, { ...east, a2Priority: 'bort' })).boss, 'fight')
  assert.equal(scene(v('09', 5, east)).boss, null)
  assert.equal(scene(v('09', 7, { ...east, a2Defeated: true })).boss, null)
  assert.equal(scene(v('09', 7, { ...east, a2Defeated: true })).storm, false)
  for (const p of ['bort', 'lamp']) assert.equal(scene(v('09', 9, { ...east, a2Priority: p, a2Defeated: true, lamp7: p === 'lamp' })).pillar, p === 'lamp' ? 'held' : 'fallen', '交件前玩家還在西岸看得到，柱子不能憑空跳直')
  const done = ['01', '02', '03', '04', '05', '06', '07', '08', '09']
  assert.equal(scene(v(null, 0, { a2Priority: 'bort' }, done)).pillar, null, '結束後都看到燈柱修好')
  assert.equal(scene(v(null, 0, { a2Priority: 'lamp' }, done)).pillar, null)
  assert.equal(scene(v(null, 0, {}, done)).storm, false)
  assert.equal(scene(v('04', 3, {}, [])).pillar, null, '第一幕不受影響')
})
test('任務曲：06 潛入、08 比對才播，離開現場就交還', () => {
  assert.equal(spot(v('06', 0), 628, 594), null)
  assert.equal(spot(v('06', 3), 623, 598), 'sneak')
  assert.equal(spot(v('06', 3), 628, 700), null)
  assert.equal(spot(v('08', 1), 700, 465), 'sneak')
  assert.equal(spot(v('08', 2), 700, 465), null)
  assert.equal(spot(v('09', 6), 705, 678), null)
})
test('兩岸燈號：clear 看全句，partial 中間要試；錯了只重試這一岸', () => {
  assert.equal(codeHint('clear', 'west'), '長、短、長')
  assert.equal(codeHint('partial', 'west'), '長、？、長')
  assert.equal(codeHint('partial', 'east'), '短、？、短')
  assert.deepEqual(checkCode('west', CODE.west), { ok: true, wrong: -1 })
  assert.equal(checkCode('west', ['long', 'long', 'long']).wrong, 1)
  assert.equal(checkCode('east', ['short']).ok, false)
  assert.deepEqual(Object.keys(GATED), ['a2WestSignal', 'a2EastSignal', 'a2Hook'])
})
test('拋鉤失手原地重拋，第三次一定掛上', () => {
  assert.equal(castHook(0, 0.1), true)
  assert.equal(castHook(0, 0.9), false)
  assert.equal(castHook(1, 0.99), false)
  assert.equal(castHook(2, 0.99), true)
})
// 12-21 第七盞新模型（斷座 LS1、柱身 LF1）：尺寸、貼地、碰撞框與任務互動點
const T = JSON.parse(readFileSync(new URL('./quests_act2.json', import.meta.url))).targets
const PR = 0.35 // 主角碰撞半徑（同 index.html）
const grounds = {
  平地: () => 1,
  // 實測：第七盞所在的陡岸（往南每公尺降約 1.1 m，Y≈650 以南是河床，北邊 Y≈661 以上是 11.6 m 的岸頂平台）
  陡岸: (X, Y) => Math.min(11.6, Math.max(0.1, 4.93 + (Y - 655) * 1.12)),
  // 12-21 驗收實測的陡岸（1 m 格點、雙線性內插）：第七盞西南側往河溝的坡，溝底 Y≈650 一帶 0.2～0.4 m（棧道底下不算）
  實測: (() => {
    const X0 = 686, Y0 = 649, G = [
      [3.0, 2.2, 1.5, 0.98, 0.69, 0.42, 0.33, 0.3, 0.3, 0.3, 0.3, 0.3, 0.29], // Y 649（棧道北緣以南的溝底，取地形不取板面）
      [2.4, 1.5, 1.0, 0.7, 0.4, 0.3, 0.3, 0.3, 0.3, 0.3, 0.2, 0.2, 0.2], // Y 650
      [3.0, 2.2, 1.7, 1.4, 1.14, 1.11, 1.08, 1.05, 1.03, 1.0, 0.98, 0.95, 0.93], // Y 651
      [3.7, 3.0, 2.5, 2.2, 1.91, 1.87, 1.83, 1.8, 1.77, 1.73, 1.71, 1.68, 1.65], // Y 652
      [4.5, 3.8, 3.4, 3.1, 2.86, 2.82, 2.78, 2.75, 2.71, 2.68, 2.65, 2.62, 2.59], // Y 653
      [5.5, 4.9, 4.5, 4.2, 4.01, 3.97, 3.93, 3.9, 3.86, 3.83, 3.8, 3.77, 3.74], // Y 654
      [6.5, 5.9, 5.5, 5.4, 5.15, 5.12, 5.08, 5.05, 5.02, 4.98, 4.96, 4.93, 4.9], // Y 655
      [7.5, 7.0, 6.7, 6.5, 6.37, 6.34, 6.31, 6.29, 6.26, 6.23, 6.21, 6.18, 6.16], // Y 656
    ]
    return (X, Y) => {
      const x = Math.min(G[0].length - 1.001, Math.max(0, X - X0)), y = Math.min(G.length - 1.001, Math.max(0, Y - Y0)), i = Math.floor(x), j = Math.floor(y), u = x - i, w = y - j
      return (G[j][i] * (1 - u) + G[j][i + 1] * u) * (1 - w) + (G[j + 1][i] * (1 - u) + G[j + 1][i + 1] * u) * w
    }
  })(),
  起伏: (X, Y) => 1 + Math.sin(X * 0.9) * 0.35 + Math.cos(Y * 1.3) * 0.2 + (X - 697) * 0.1,
}
test('第七盞新模型尺寸：柱身木身同原燈 LP1、斷座石座對齊原燈中段', () => {
  assert.ok(Math.abs(shaftLen() - 6.66) < 0.05)
  assert.ok(Math.abs(stumpH() - 4.19) < 0.05)
  const wood = shaftR(0.3, true), lp1 = (0.14 * 8) / 1.903 // LP1 木身半徑 0.14 模型單位、全高 8 m
  assert.ok(Math.abs(wood - lp1) / lp1 < 0.06, `木身半徑 ${wood.toFixed(2)} vs LP1 ${lp1.toFixed(2)}`)
  assert.equal(L7.prof.length, 50)
  assert.equal(L7.side.length, 50)
})
test('倒下的柱身貼地：不穿地、不懸空、長度不變（平地、陡岸、起伏）', () => {
  for (const [name, g] of Object.entries(grounds)) {
    const f = fallenPose(g), [ax, ay, ah] = f.a, [bx, by, bh] = f.b
    const L = Math.hypot(bx - ax, by - ay, bh - ah), cos = Math.hypot(bx - ax, by - ay) / L
    assert.ok(Math.abs(L - shaftLen()) < 1e-6, `${name} 長度 ${L}`)
    let gap = Infinity
    const nx = -L7.fall[1], ny = L7.fall[0]
    for (let i = 0; i <= 200; i++) {
      const t = i / 200, X = ax + (bx - ax) * t, Y = ay + (by - ay) * t, h = ah + (bh - ah) * t, r = shaftR(Math.min(t, 0.999))
      // 柱身左右兩側（圓截面；側坡上靠上坡那一側先貼地）
      for (const k of LAT) {
        const under = h - (r * Math.sqrt(1 - k * k)) / cos - g(X + nx * k * r, Y + ny * k * r)
        assert.ok(under >= -L7.fallen.sink - 0.02, `${name} t=${t} k=${k} 穿地 ${under.toFixed(3)}`)
        gap = Math.min(gap, under)
      }
    }
    assert.ok(gap < 0.03, `${name} 懸空 ${gap.toFixed(3)} m`)
  }
})
test('倒下：斷口靠近斷座、往西南順著陡岸、頂端落進河溝，柱身不壓進斷座、不碰棧道 SC2', () => {
  const g = grounds.實測, f = fallenPose(g), [sx, sy] = L7.at, [ax, ay] = f.a, [bx, by, bh] = f.b
  assert.ok(Math.hypot(ax - sx, ay - sy) < 2.5, '斷口離斷座太遠')
  assert.ok(bx < ax && by < ay, '往西南（河溝）倒')
  assert.ok(g(bx, by) < 0.8, `頂端要落進河溝（中潮水面約 0.8 m）：地面 ${g(bx, by).toFixed(2)}`)
  assert.ok(bh < f.a[2], '頂端比斷口低（順坡）')
  // 12-21 驗收：柱身整根（含左右半寬、頂端鐵蓋）在棧道北緣以北至少 0.3 m，而且比棧道板面低（不從棧道底下穿過、不壓到棧道）
  const nx = -L7.fall[1], ny = L7.fall[0]
  for (let i = 0; i <= 100; i++) {
    const t = i / 100, X = ax + (bx - ax) * t, Y = ay + (by - ay) * t, w = shaftR(Math.min(t, 0.999), true)
    for (const k of [-1, 0, 1]) { const x = X + nx * k * w, y = Y + ny * k * w; assert.ok(y - deckEdge(x) > 0.3, `t=${t} 太靠近棧道：${x.toFixed(1)},${y.toFixed(2)}（北緣 ${deckEdge(x).toFixed(2)}）`) }
  }
  assert.ok(bh + shaftR(0.99) < L7.deck.top, '頂端鐵蓋比棧道板面低')
  // 斷座中心到柱軸的最短水平距離 ≥ 斷座半徑＋柱身左右半寬（不重疊）
  for (let i = 0; i <= 100; i++) {
    const t = i / 100, X = ax + (bx - ax) * t, Y = ay + (by - ay) * t
    assert.ok(Math.hypot(X - sx, Y - sy) >= L7.stumpR + shaftR(Math.min(t, 0.999), true) - 0.05, `t=${t} 與斷座重疊`)
  }
})
test('碰撞框：斷座、倒下柱身擋路，但第二幕要走到的互動點都還站得到', () => {
  const f = fallenPose(grounds.實測), boxes = shaftCols(f)
  const blocked = (X, Y) => Math.hypot(X - L7.at[0], Y - L7.at[1]) < L7.stumpR + PR || Math.hypot(X - L7.anchor[0], Y - L7.anchor[1]) < L7.post.r + PR ||
    boxes.some((b) => { const dx = X - b.x, dy = Y - b.y, u = dx * Math.cos(b.ang) + dy * Math.sin(b.ang), v = -dx * Math.sin(b.ang) + dy * Math.cos(b.ang)
      return Math.abs(u) < b.hl + PR && Math.abs(v) < b.hw + PR })
  // 柱身中段、斷座擋住
  assert.ok(blocked(...L7.at))
  for (const t of [0.2, 0.5, 0.8]) assert.ok(blocked(f.a[0] + (f.b[0] - f.a[0]) * t, f.a[1] + (f.b[1] - f.a[1]) * t), 't=' + t)
  // 互動點：半徑內要有一大片站得到的地方（至少 60%）
  for (const id of ['a2EastSignal', 'a2Rescue', 'a2Dry', 'a2Arena']) {
    const t = T[id], r = t.radius - 0.3
    let ok = 0, n = 0
    for (let x = -r; x <= r; x += 0.25) for (let y = -r; y <= r; y += 0.25) if (x * x + y * y <= r * r) { n++; if (!blocked(t.x + x, t.y + y)) ok++ }
    assert.ok(ok / n > 0.6, `${id} 只剩 ${((ok / n) * 100).toFixed(0)}% 站得到`)
  }
  // 博特（受困、坐、站）與露米的位置不在碰撞框裡；纜繩綁點離互動點夠遠
  for (const [x, y] of [[707.5, 667.5], [705, 669], [T.a2BortAfter.x, T.a2BortAfter.y]]) assert.ok(!blocked(x, y), `${x},${y}`)
  // 倒柱前博特站的位置：那時候柱子還立著（倒下柱身的碰撞沒開），只要不在燈座裡
  assert.ok(Math.hypot(bortPin().x - L7.at[0], bortPin().y - L7.at[1]) > L7.stumpR + PR)
  // 救人：互動點在博特旁邊（受困的博特在互動半徑內），博特身邊上坡那一側站得到人
  const b = bortPin(), head = [b.x + b.down[0] * 1.0, b.y + b.down[1] * 1.0]
  assert.ok(Math.hypot(b.x - T.a2Rescue.x, b.y - T.a2Rescue.y) < T.a2Rescue.radius, '受困的博特在救人互動點半徑內')
  let free = 0
  for (let a = 0; a < 16; a++) if (!blocked(head[0] + Math.cos((a * Math.PI) / 8) * 0.9, head[1] + Math.sin((a * Math.PI) / 8) * 0.9)) free++
  assert.ok(free >= 6, `博特頭邊只有 ${free}/16 個方向站得到`)
  for (const id of ['a2EastSignal', 'a2Dry', 'a2BortAfter']) assert.ok(Math.hypot(L7.anchor[0] - T[id].x, L7.anchor[1] - T[id].y) > (T[id].radius || 2) + 0.5, id)
  // 每段碰撞框都蓋得住那段柱身（頂面不低於柱身軸心、半寬至少到木身）
  for (const b of boxes) assert.ok(b.top > Math.min(f.a[2], f.b[2]) && b.hw >= shaftR(0.3, true) * 0.9 - 1e-9)
})
test('拉住：斷口卡在斷座尖刺上、斜 22° 往河溝倒，纜繩從柱身上段往反方向拉到岸頂', () => {
  const base = 3.6, h = heldPose(base)
  assert.ok(h.a[2] > base + stumpH() * 0.8 && h.a[2] < base + stumpH(), '斷口在斷座頂端尖刺之間')
  const tilt = Math.atan2(Math.hypot(h.b[0] - h.a[0], h.b[1] - h.a[1]), h.b[2] - h.a[2])
  assert.ok(Math.abs(tilt - 0.38) < 1e-6)
  assert.ok(h.b[1] < h.a[1], '往南（河面）斜')
  assert.ok(h.rope[2] > base + stumpH() + 3 && h.rope[1] > h.b[1], '纜繩綁在柱身上段、靠岸那一側')
  assert.ok(L7.anchor[1] > L7.at[1] + 5, '繩樁在北邊岸頂平台')
  // 纜繩水平方向跟柱身傾倒方向相反（夾角 > 150°），才拉得住
  const rx = L7.anchor[0] - h.rope[0], ry = L7.anchor[1] - h.rope[1], c = (rx * L7.fall[0] + ry * L7.fall[1]) / Math.hypot(rx, ry)
  assert.ok(c < Math.cos((150 * Math.PI) / 180), `纜繩與傾倒方向夾角 ${((Math.acos(c) * 180) / Math.PI).toFixed(0)}°`)
})
test('繩樁：埋進土裡露出約 0.8～1 m、坡上不懸空，綁結朝燈柱；倒下時纜繩鬆垂繞過斷座接到柱身', () => {
  const g = grounds.陡岸, base = 3.6, h = heldPose(base)
  for (const [name, gr] of [['平地', grounds.平地], ['陡岸', g]]) {
    const pp = postPose(gr, h.rope), [x, y] = L7.anchor
    for (let i = 0; i < 16; i++) {
      const a = (i * Math.PI) / 8, X = x + Math.cos(a) * L7.post.r, Y = y + Math.sin(a) * L7.post.r
      assert.ok(pp.base <= gr(X, Y) - L7.post.bury + 1e-9, `${name} 樁底懸空`)
    }
    const out = pp.top - gr(x, y)
    if (name === '平地') assert.ok(out > 0.8 && out < 1.0, `露出 ${out.toFixed(2)} m`)
    // 綁結在樁的正面、朝向纜繩起點（同 placeM：rot 0＝正面朝南）
    const d = [h.rope[0] - x, h.rope[1] - y], l = Math.hypot(...d), f = [Math.sin(pp.rot), -Math.cos(pp.rot)]
    assert.ok((d[0] * f[0] + d[1] * f[1]) / l > 0.999, '綁結朝燈柱')
    assert.ok(Math.hypot(pp.knot[0] - x, pp.knot[1] - y) > 0.2 && pp.knot[2] > gr(x, y) + 0.2, '綁結在樁身正面、地面以上')
  }
  const f = fallenPose(grounds.實測), pp = postPose(g, h.rope), sp = slackPath(f, pp.knot), b = bortPin()
  assert.deepEqual(sp.pts[0], [pp.knot[0], pp.knot[1]])
  for (let i = 0; i + 1 < sp.pts.length; i++) {
    const [x0, y0] = sp.pts[i], [x1, y1] = sp.pts[i + 1]
    for (let u = 0; u <= 1; u += 0.02) {
      const X = x0 + (x1 - x0) * u, Y = y0 + (y1 - y0) * u
      assert.ok(Math.hypot(X - L7.at[0], Y - L7.at[1]) > L7.stumpR + 0.1, `鬆垂纜繩穿過斷座 ${X.toFixed(1)},${Y.toFixed(1)}`)
      // 也不壓過受困的博特（腳底到頭頂一段，身寬 0.3 m）
      const along = Math.max(0, Math.min(1.2, (X - b.x) * b.down[0] + (Y - b.y) * b.down[1]))
      assert.ok(Math.hypot(X - b.x - b.down[0] * along, Y - b.y - b.down[1] * along) > 0.5, `鬆垂纜繩壓過博特 ${X.toFixed(1)},${Y.toFixed(1)}`)
    }
  }
  // 終點在柱身上段（72%）表面
  const m = [f.a[0] + (f.b[0] - f.a[0]) * L7.rope, f.a[1] + (f.b[1] - f.a[1]) * L7.rope]
  assert.ok(Math.abs(Math.hypot(sp.end[0] - m[0], sp.end[1] - m[1]) - shaftR(L7.rope, true) * 0.9) < 1e-6)
})
test('倒下時的纜繩：貼著坡面躺、不鑽進土裡也不懸空，轉彎沒有折角，兩頭從綁結和柱身垂下來', async () => {
  const { slackLine } = await import('./act2.mjs')
  for (const g of [grounds.陡岸, grounds.實測]) {
    const f = fallenPose(g), pp = postPose(g, heldPose(2.74).rope), sp = slackPath(f, pp.knot), L = slackLine(g, sp, pp.knot), n = L.length, b = bortPin()
    assert.ok(Math.hypot(L[0][0] - pp.knot[0], L[0][1] - pp.knot[1], L[0][2] - pp.knot[2]) < 0.02 && Math.hypot(...L[n - 1].map((v, k) => v - sp.end[k])) < 0.02, '兩頭接在綁結與柱身')
    let run = 0; const at = [0]; for (let i = 1; i < n; i++) at.push(run += Math.hypot(L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]))
    for (let i = 0; i + 1 < n; i++) for (let u = 0; u < 1; u += 0.25) {
      const [X, Y, h] = L[i].map((v, k) => v + (L[i + 1][k] - v) * u), up = h - g(X, Y), d = Math.min(at[i], run - at[i + 1])
      assert.ok(up > 0.02, `鑽進土裡 ${X.toFixed(1)},${Y.toFixed(1)} ${up.toFixed(3)}`); if (d > 0.8) assert.ok(up < 0.24, `懸空 ${X.toFixed(1)},${Y.toFixed(1)} ${up.toFixed(2)}`)
      assert.ok(Math.hypot(X - L7.at[0], Y - L7.at[1]) > L7.stumpR + 0.05, '不穿過斷座')
      const along = Math.max(0, Math.min(1.2, (X - b.x) * b.down[0] + (Y - b.y) * b.down[1])); assert.ok(Math.hypot(X - b.x - b.down[0] * along, Y - b.y - b.down[1] * along) > 0.4, '不壓過博特')
    }
    for (let i = 1; i + 1 < n; i++) { const p = [L[i][0] - L[i - 1][0], L[i][1] - L[i - 1][1]], q = [L[i + 1][0] - L[i][0], L[i + 1][1] - L[i][1]], t = Math.abs(Math.atan2(p[0] * q[1] - p[1] * q[0], p[0] * q[0] + p[1] * q[1])) * 57.3; assert.ok(t < 22, `折角 ${t.toFixed(0)} 度`) }
  }
})
test('捆繩繞在木面上：每一圈的繩面都貼著木頭（陷入不到 1 公分、離開不到 3 公分），圓滑沒有尖角', async () => {
  const { WRAP, wrapRing, TIES } = await import('./act2.mjs')
  for (const [name, k] of [['stump', L7.stumpK], ['shaft', L7.shaftK]]) for (const w of WRAP[name]) {
    const R = wrapRing(w, k, 0.065); assert.equal(R.length, w[1].length)
    R.forEach(([x, h, z], i) => {
      const gap = Math.hypot(x, z) - 0.065 - w[1][i] * k; assert.ok(gap > -0.01 && gap < 0.03, `${name} ${w[0]} 第 ${i} 格 ${gap.toFixed(3)}`); assert.ok(Math.abs(h - w[0] * L7.h * k) < 1e-9)
      const a = R.at(i - 1), b = R[(i + 1) % R.length], t = Math.atan2(z - a[2], x - a[0]), u = Math.atan2(b[2] - z, b[0] - x), d = Math.abs(Math.atan2(Math.sin(u - t), Math.cos(u - t))) * 57.3
      assert.ok(d < 32, `${name} 折 ${d.toFixed(0)} 度`)
    })
  }
  for (const [a, b] of TIES) assert.ok(a < 24 && b < 24)
})
test('第七盞坡腳土肩：石座全蓋住、鐵箍露得出來；外圍平順收回原坡；散石埋深過半、不懸空，不頂到倒柱與博特', async () => {
  const { shoulder, SHOULDER, screeAt, SHOULDER_COL } = await import('./act2.mjs'), g = grounds.實測, base = 2.735, f = fallenPose(g), b = bortPin(), at = (r, d) => { const q = (d * Math.PI) / 180, X = 697 + Math.sin(q) * r, Y = 655 + Math.cos(q) * r; return [shoulder(g, base, X, Y), g(X, Y), X, Y] }
  for (let d = 0; d < 360; d += 5) {
    // 兩個模型的石座外緣：高 4.24 以下半徑到 1.17、4.40 以下到 1.06（量自 LS1、LP1）
    assert.ok(at(1.18, d)[0] > 4.3 && at(1.06, d)[0] > 4.41, `石座露出 ${d}`)
    if (at(1, d)[1] < 4.4) assert.ok(at(1, d)[0] < 4.62, '鐵箍（4.44～4.95）要看得到')
    for (let r = 0.6; r < SHOULDER.reach; r += 0.05) { const [h, low] = at(r, d); assert.ok(h >= low - 1e-9); const n = at(r + 0.05, d)[0]; assert.ok(Math.abs(n - h) < 0.2, `折角 ${d} ${r.toFixed(2)}`) }
    const [h, low] = at(SHOULDER.reach - 0.05, d); assert.ok(h - low < 0.03, `外緣沒收回原坡 ${d} ${(h - low).toFixed(3)}`)
  }
  for (const s of screeAt(g, base)) {
    const top = shoulder(g, base, s.x, s.y); assert.ok(s.h < top, '中心在土裡，露出不到一半'); assert.ok(s.h + s.s * 0.5 > top + 0.05, '看得到')
    assert.ok(Math.hypot(s.x - b.x, s.y - b.y) - s.s > 0.5, '壓到博特')
    const ab = f.b.map((v, k) => v - f.a[k]), t = Math.max(0, Math.min(1, [s.x, s.y, s.h].reduce((n, v, k) => n + (v - f.a[k]) * ab[k], 0) / ab.reduce((n, v) => n + v * v, 0)))
    assert.ok(Math.hypot(...[s.x, s.y, s.h].map((v, k) => v - f.a[k] - ab[k] * t)) > shaftR(t) + s.s * 0.8, '頂到倒柱')
  }
  assert.ok(Math.hypot(SHOULDER_COL.x - b.x, SHOULDER_COL.y - b.y) - SHOULDER_COL.r > 0.3)
})
// 12-21 驗收：博特受困＝被撞倒、頭朝下坡，小腿壓在倒下柱身底下（柱身底面離地剛好是小腿的厚度），身體其他地方不被柱身蓋住、不穿模
test('博特受困：小腿在倒下柱身底下、頭朝下坡，柱身底面離地 0.1～0.35 m，身體不穿進柱身', () => {
  for (const g of [grounds.陡岸, grounds.實測]) {
    const f = fallenPose(g), b = bortPin(), [ax, ay, ah] = f.a, [bx, by, bh] = f.b, L = Math.hypot(bx - ax, by - ay), cs = L / Math.hypot(L, bh - ah)
    const slope = g(b.x, b.y) - g(b.x + b.down[0], b.y + b.down[1]), c = 1 / Math.hypot(1, slope)
    // 沿身體 s 公尺（從腳底）的水平位置、離柱軸的水平距離（往下坡為正）、那一點的柱軸高
    const at = (s) => { const X = b.x + b.down[0] * s * c, Y = b.y + b.down[1] * s * c, t = ((X - ax) * (bx - ax) + (Y - ay) * (by - ay)) / (L * L)
      return { X, Y, t, off: (X - ax - (bx - ax) * t) * b.down[0] + (Y - ay - (by - ay) * t) * b.down[1], h: ah + (bh - ah) * t } }
    const p = at(PIN.shin)
    assert.ok(Math.abs(p.off) < 0.12, `小腿離柱軸 ${p.off.toFixed(2)} m`)
    assert.ok(p.t > 0.08 && p.t < 0.3, `壓在斷口那一段（t=${p.t.toFixed(2)}）`)
    const under = p.h - shaftR(p.t) / cs - g(p.X, p.Y)
    assert.ok(under > 0.1 && under < 0.35, `小腿上方柱身底面離地 ${under.toFixed(2)} m`)
    // 膝蓋以上（沿身體 0.55 m 起到頭頂）：柱身底面高過身體（地面＋0.35 m），不穿模
    for (let s = 0.55; s <= PIN.len; s += 0.05) {
      const q = at(s), r = shaftR(Math.min(Math.max(q.t, 0), 0.999))
      if (Math.abs(q.off) >= r) continue
      const bottom = q.h - Math.sqrt(r * r - q.off * q.off) / cs
      assert.ok(bottom > g(q.X, q.Y) + 0.35, `沿身體 ${s.toFixed(2)} m 穿進柱身（底面 ${bottom.toFixed(2)}，地面 ${g(q.X, q.Y).toFixed(2)}）`)
    }
    // 身體跟柱身垂直、頭朝下坡、腳尖朝上坡
    assert.ok(Math.abs(b.down[0] * L7.fall[0] + b.down[1] * L7.fall[1]) < 1e-9)
    assert.ok(g(b.x + b.down[0], b.y + b.down[1]) < g(b.x, b.y) - 0.3, '頭朝下坡')
    assert.ok(g(b.face[0], b.face[1]) > g(b.x, b.y), '腳尖朝上坡')
    // 頭不在河溝裡（高潮 1.6 m 也淹不到）、離棧道遠
    const head = at(PIN.len)
    assert.ok(g(head.X, head.Y) > 1.8 && head.Y - deckEdge(head.X) > 2, `頭的位置 ${head.X.toFixed(1)},${head.Y.toFixed(1)} 地面 ${g(head.X, head.Y).toFixed(2)}`)
  }
  // 倒柱前博特就站在燈柱倒的那一側（倒下時壓得到），而且離燈柱不遠
  const d = [bortPin().x - L7.at[0], bortPin().y - L7.at[1]], l = Math.hypot(...d)
  assert.ok((d[0] * L7.fall[0] + d[1] * L7.fall[1]) / l > 0.8 && l < 3.5)
})
// 12-21 07 老錫德的釣竿 RD1（製作人 Meshy 建模）
const MAP = new URL('../../', import.meta.url)
test('釣竿模型 RD1：近遠兩級檔案齊全、幾何與貼圖都在、蓋過版本章', () => {
  const ver = JSON.parse(readFileSync(new URL('dev/render/model_versions.json', MAP)))
  for (const n of ['RD1', 'RD1f']) {
    const j = JSON.parse(readFileSync(new URL('m/' + n + '.json', MAP)))
    assert.equal(j.nodes[0].name, n)
    const prim = j.meshes[0].primitives[0]
    assert.deepEqual(Object.keys(prim.attributes).sort(), ['NORMAL', 'POSITION', 'TEXCOORD_0'], n + ' 要有頂點法線（原檔沒有，轉檔時重算）')
    const bin = readFileSync(new URL('m/' + j.buffers[0].uri, MAP))
    assert.equal(bin.length, j.buffers[0].byteLength)
    assert.deepEqual(j.images.map((i) => i.uri), [n + '_0.jpg', n + '_1.jpg'])
    for (const f of [n + '.json', n + '.bin', n + '_0.jpg', n + '_1.jpg']) assert.ok(ver['m/' + f], 'model_versions 缺 ' + f)
    // 竿身沿 +x、全長 1.90 模型單位（量化範圍 ±32767 × scale）
    const a = j.accessors[prim.attributes.POSITION], s = j.nodes[0].scale[0]
    assert.ok(Math.abs((a.max[0] - a.min[0]) * s - 1.902) < 0.01, n + ' 長度')
    assert.ok((a.max[1] - a.min[1]) * s < 0.25 && (a.max[2] - a.min[2]) * s < 0.16, n + ' 截面')
  }
  const near = JSON.parse(readFileSync(new URL('m/RD1.json', MAP))), far = JSON.parse(readFileSync(new URL('m/RD1f.json', MAP)))
  assert.ok(near.accessors[near.meshes[0].primitives[0].indices].count / 3 <= 14000 && far.accessors[far.meshes[0].primitives[0].indices].count / 3 <= 3500)
})
test('釣竿握點、竿尖：握點在繩把上段、竿尖在鐵環，竿尖離握點約 1.5 m（不為零）', () => {
  assert.ok(ROD.grip[0] > -0.9 && ROD.grip[0] < -0.62, '握點在繩把（x −0.90～−0.62）')
  assert.ok(ROD.tip[0] > 0.86, '竿尖在鐵環（x > 0.86）')
  const t = rodLocal(ROD.tip), l = Math.hypot(...t)
  assert.ok(l > 1.4 && l < 1.6, `竿尖離握點 ${l.toFixed(2)} m`)
  assert.ok(t[0] > 1.4 && Math.abs(t[2]) < 0.05, '竿尖在竿身前方（+x），不往左右偏')
  assert.deepEqual(rodLocal(ROD.grip), [0, 0, 0])
  // 全長 1.71 m、繩把直徑約 11 cm（比劍柄粗：握的時候手指放鬆）
  assert.ok(Math.abs(1.902 * ROD.k - 1.71) < 0.02)
  assert.ok(ROD.grip_s > 0.4 && ROD.grip_s < 1)
  // 手掌拉到右肩前下方：距離肩膀在手臂長度內（約 0.6 m）
  const r = Math.hypot(...ROD.hand)
  assert.ok(r > 0.35 && r < 0.58, `手掌離肩 ${r.toFixed(2)} m`)
})
test('釣竿：07 借到竿到標好去向（第 1～4 步）拿在主角手上；07.0 在老錫德手上；其他時候都不出現', () => {
  for (let s = 0; s <= 5; s++) {
    assert.equal(rodHeld(v('07', s)), s >= 1 && s <= 4, '07.' + s)
    assert.equal(rodWithSid(v('07', s)), s === 0, '老錫德 07.' + s)
  }
  for (const q of ['05', '06', '08', '09', null]) assert.ok(!rodHeld(v(q, 2)) && !rodWithSid(v(q, 0)))
  assert.ok(!rodHeld(null))
  // 拋竿：持竿角度開始、結束（不跳）；先往後舉、再甩到竿尖朝下；鉤子在甩的時候才離開竿尖
  assert.equal(rodPitch(0), ROD.pitch)
  assert.ok(Math.abs(rodPitch(ROD.cast[ROD.cast.length - 1][0] - 1e-6) - ROD.pitch) < 1e-4)
  assert.equal(rodPitch(-1), ROD.pitch)
  assert.ok(rodPitch(0.35) > 1.2 && rodPitch(0.6) < 0, '舉竿、甩竿')
  // 甩竿那一下最快（0.25 秒甩 86°），每 0.05 秒仍不超過 0.5 rad（20 fps 下一格不會跳到看不出軌跡）
  for (let t = 0; t < 1.2; t += 0.05) assert.ok(Math.abs(rodPitch(t + 0.05) - rodPitch(t)) < 0.5, '拋竿每 0.05 秒轉不超過 0.5 rad')
  assert.equal(hookFly(0.3), 0)
  assert.equal(hookFly(1.1), 1)
  for (let t = 0; t < 1.2; t += 0.05) assert.ok(hookFly(t + 0.05) >= hookFly(t))
})
test('地圖接線：釣線從竿尖接出、持竿每格更新、載入 RD1 兩級', () => {
  const html = readFileSync(new URL('index.html', MAP), 'utf8')
  assert.match(html, /a=A2ROD\.on\?A2ROD\.tip\.clone\(\)/)
  assert.match(html, /function a2Tick\(dt\)\{[^]*?a2RodTick\(dt\)/)
  // 倒柱演出期間先不換場景：hold 比倒下計時（1.6 秒）＋倒下動畫（1.4 秒）長
  assert.match(html, /a2StormOn=true;A2P\.hold=3\.1;/)
  assert.match(html, /\['RD1','RD1f'\]\.map\(lv\)/)
  assert.match(html, /A2ROD\.want=A2M\.rodHeld\(v\)/)
})
// 12-21 v0.17 場景模型：燈房 LH1＋背面窗 LH2、風車塔 WM1＋背面窗 WM2（製作人 Meshy 建模）
test('v0.17 場景模型：八個檔（近遠兩級）齊全、有頂點法線、蓋過版本章、面數在預算內', () => {
  const ver = JSON.parse(readFileSync(new URL('dev/render/model_versions.json', MAP)))
  for (const [n, max] of [['LH1', 40000], ['LH1f', 10000], ['LH2', 8000], ['LH2f', 2000], ['WM1', 40000], ['WM1f', 10000], ['WM2', 8000], ['WM2f', 2000]]) {
    const j = JSON.parse(readFileSync(new URL('m/' + n + '.json', MAP))), prim = j.meshes[0].primitives[0]
    assert.deepEqual(Object.keys(prim.attributes).sort(), ['NORMAL', 'POSITION', 'TEXCOORD_0'], n)
    assert.equal(readFileSync(new URL('m/' + j.buffers[0].uri, MAP)).length, j.buffers[0].byteLength, n)
    assert.ok(j.accessors[prim.indices].count / 3 <= max, n + ' 面數')
    for (const f of [n + '.json', n + '.bin', n + '_0.jpg', n + '_1.jpg']) assert.ok(ver['m/' + f], 'model_versions 缺 ' + f)
  }
})
test('燈房：牆身約 6 m、背面朝 a2Ledger（西）、門朝東；背面窗貼背牆正中、窗台離地 1.2 m、寬約牆寬 28%、正好在 a2Ledger', () => {
  const H = HOUSE, wallW = (0.633 + 0.71) * H.k, wallD = (0.61 + 0.63) * H.k
  assert.ok(Math.abs(wallW - 6) < 0.1 && Math.abs(wallD - 5.6) < 0.2)
  const back = houseToMap([0, 0, -2.8]), front = houseToMap([0, 0, 2.8]), L = T.a2Ledger
  assert.ok(Math.hypot(back[0] - L.x, back[1] - L.y) < Math.hypot(front[0] - L.x, front[1] - L.y), '背面朝 a2Ledger')
  assert.ok(front[0] > back[0], '門朝東（維修道那一側）')
  const w = houseWindow(), m = houseToMap(w.pos)
  assert.ok(Math.hypot(m[0] - L.x, m[1] - L.y) < 0.2, `窗在 ${m[0].toFixed(2)},${m[1].toFixed(2)}`)
  assert.ok(Math.abs(w.pos[1] - H.win.h * H.win.k - H.win.sill) < 1e-9 && H.win.sill === 1.2, '窗台底緣離地 1.2 m')
  assert.ok(Math.abs((1.902 * H.win.k) / wallW - 0.28) < 0.01, '窗寬約牆寬 28%')
  // 窗背面（−d）貼在背牆石面上：不浮空、不陷入
  assert.ok(Math.abs(w.pos[2] + H.win.d * H.win.k - (H.back - H.c[2]) * H.k) < 1e-9)
  assert.equal(w.rotY, Math.PI)
  // 燈房不壓到水門牆頂的維修道（板面 Y 589.75～594.25）
  const ys = [houseToMap([-0.71 * H.k, 0, 0])[1], houseToMap([0.633 * H.k, 0, 0])[1]]
  assert.ok(Math.min(...ys) > 594.25 + 0.3, `燈房南緣 ${Math.min(...ys).toFixed(2)}`)
})
test('風車塔：全高 11 m、正面朝西北、石基坡地用最低點貼地；葉片轉軸在軸孔前、葉尖不穿地；背面窗跟著斜牆貼齊、跟側面窗同高', () => {
  const M = MILL
  assert.ok(Math.abs(1.901 * M.k - 11) < 0.05)
  const f = [Math.sin(M.rot), -Math.cos(M.rot)]
  assert.ok(f[0] < -0.7 && f[1] > 0.7, '正面朝西北')
  const slope = (X, Y) => 10 + (X - 900) * 0.25 + Math.sin(Y) * 0.3
  const b = millBase(slope, 900, 330)
  for (let i = 0; i < 32; i++) { const a = (i * Math.PI) / 16; assert.ok(b <= slope(900 + Math.cos(a) * M.r, 330 + Math.sin(a) * M.r) - 0.1, '石基懸空') }
  const h = millHub()
  assert.ok(h[1] > 8 && h[1] < 8.7 && h[2] > M.hub[2] * M.k, '軸心高約 8.3 m、在軸端前')
  for (const g of [slope, () => 10, (X, Y) => 10 + (X - 900) * 0.6]) {
    const base = millBase(g, 900, 330), L = bladeLen(g, 900, 330, base)
    assert.ok(L >= 2 && L <= M.blade.max)
    const cx = 900 + f[0] * h[2], cy = 330 + f[1] * h[2], lx = -f[1], ly = f[0]
    for (let i = 0; i <= 48; i++) { const a = (i / 48) * Math.PI * 2, tip = base + h[1] + Math.sin(a) * L; assert.ok(tip >= g(cx + lx * Math.cos(a) * L, cy + ly * Math.cos(a) * L) + M.blade.clear - 0.05, '葉尖穿地') }
  }
  const w = millWindow()
  assert.ok(Math.abs(w.tilt - Math.atan(0.19)) < 1e-9 && w.tilt > 0.15 && w.tilt < 0.22, '窗跟著背牆往上收窄的角度')
  assert.ok(Math.abs(w.pos[1] - (0.08 + 0.951) * M.k) < 0.05, '跟側面窗同高（約離地 6 m）')
  // 窗背面中心落在背牆面上
  const back = [w.pos[1] - Math.sin(w.tilt) * M.win.d * M.win.k, w.pos[2] + Math.cos(w.tilt) * M.win.d * M.win.k]
  assert.ok(Math.abs(back[1] - M.win.z * M.k) < 1e-9 && Math.abs(back[0] - (M.win.y - M.c[1]) * M.k) < 1e-9)
})
test('地圖接線：v0.17 模型在場景就緒後載入，暫代不進靜態合批（載好後才藏得起來）', () => {
  const html = readFileSync(new URL('index.html', MAP), 'utf8')
  assert.match(html, /sceneryReady=true;a17Models\(\)/)
  assert.match(html, /\['LH1','LH1f','LH2','LH2f','WM1','WM1f','WM2','WM2f'\]\.map\(lv\)/)
  assert.match(html, /for\(const o of A17PH\.lh\)o\.userData\.placeholder=true/)
  assert.match(html, /tw\.userData\.placeholder=r\.userData\.placeholder=true/)
})

test('09 從東岸回應到受困原地倒下，重建場景也不改腳跟與朝向', () => {
  const { x, y, face } = bortPin()
  for (let step = 0; step <= 4; step++) {
    const b = scene(v('09', step, { a2East: step >= 3 })).actors.find(a => a.id === 'bort')
    assert.deepEqual([b.x, b.y, b.face], [x, y, face])
    assert.equal(b.pose, step >= 3 ? 'pinned' : undefined)
  }
})
test('LH1 石基四角都入土，連屋簷也避開水門，門前留四公尺、兩個互動點在西窗', () => {
  const { at: [x, y], col: [dx, dy] } = HOUSE
  assert.ok(dx >= 3.04 && dy >= 3.29)
  // LH1 含簷南端距中心 3.52 m，水門石牆北端在 596.5 m。
  assert.ok(y - 3.52 > 596.5 + 2)
  assert.ok(x + dx + 4 <= 625.5)
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
    const ground = (u, v) => 11.4 + sx * (u - x) * 0.015 + sy * (v - y) * 0.02
    assert.ok(Math.abs(houseBase(ground) + .05 - ground(x - sx * dx, y - sy * dy)) < 1e-6)
  }
  const [u, v] = houseToMap(houseWindow().pos)
  for (const t of [T.a2Ledger, T.a2WickCase]) {
    assert.ok(Math.hypot(t.x - u, t.y - v) < .01)
    assert.ok(Math.hypot(t.x - (x - dx - 1), t.y - y) < t.radius)
  }
})

// 直接跑地圖使用的放置、落地、退場函式，包含 Three r128 的實際弧長取樣。
test('倒柱連續轉身、原地落地，救出後抽腿到高地與起身都沒有跳格', async () => {
  const { createRequire } = await import('node:module')
  const THREE = createRequire(import.meta.url)(process.env.THREE || 'three')
  const html = readFileSync(new URL('index.html', MAP), 'utf8')
  const section = (s, e) => html.slice(html.indexOf(s), html.indexOf(e, html.indexOf(s)))
  const source = section('function a2Pin(', 'let a2Leaving') + section('function a2PillarAnim(', 'function a2Tick(')
  for (const fps of [20, 30, 60]) {
    const dt = 1 / fps, mx = new THREE.AnimationMixer(new THREE.Group())
    const action = () => mx.clipAction(new THREE.AnimationClip('', 1, []))
    const o = { g: new THREE.Group(), tilt: new THREE.Group(), idle: action().play(), walk: action() }
    const a = { obj: o, mix: {} }, pose = () => ({ p: new THREE.Vector3(), q: new THREE.Quaternion() })
    const pillar = { anim: { t: 0, dur: 1.4, s: pose(), to: pose() }, g: new THREE.Group(), slack: {}, fl: { b: [690, 650] } }
    const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
    const env = { THREE, A2P: pillar, A2M: { PIN }, A2ACT: { bort: a }, CB: { shake: 0 }, window: {},
      SS: (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) },
      L: (a, b, t) => a + (b - a) * t, E: (x, y, z) => new THREE.Vector3(x - 600, z, 550 - y), CL: clamp, ang: r => Math.atan2(Math.sin(r), Math.cos(r)),
      gridH: grounds.實測, walkTop: grounds.實測, waterAt: () => 0, burst() {}, a2Cols() {} }
    const [place, fall, move] = Function(...Object.keys(env), source + '\nreturn [a2Place,a2PillarAnim,a2Retreat]')(...Object.values(env))
    const at = step => scene(v('09', step)).actors.find(q => q.id === 'bort')
    place(a, at(2))
    const root = o.g.position.clone()
    let prev = 0
    for (let i = 0; i <= 1.4 * fps; i++) {
      fall(dt)
      assert.equal(o.g.position.distanceTo(root), 0)
      assert.ok(o.tilt.rotation.x <= prev && o.tilt.rotation.x >= prev - 7 * dt)
      prev = o.tilt.rotation.x
    }
    assert.equal(pillar.anim, null)
    assert.ok(prev < -1.5)
    place(a, at(3))
    assert.equal(o.tilt.rotation.x, prev)
    assert.equal(o.g.position.distanceTo(root), 0)
    for (const step of [5, 7]) {
      const goal = at(step)
      place(a, goal)
      assert.equal(o.g.position.distanceTo(root), 0)
      for (let i = 0; i < 15 * fps && a.move; i++) {
        move(a, dt)
        assert.ok(Math.hypot(o.g.position.x - root.x, o.g.position.z - root.z) <= 3 * dt, '抽腿／起身不跳位')
        assert.ok(Math.abs(o.tilt.rotation.x - prev) < 7 * dt)
        prev = o.tilt.rotation.x
        root.copy(o.g.position)
      }
      assert.equal(a.move, null)
      assert.equal(root.x + 600, goal.x)
      assert.equal(550 - root.z, goal.y)
    }
  }
})

// 12-21 風車葉片 WB1（製作人 Meshy Agent）：換掉程式木板葉片
test('風車葉片 WB1：兩級檔齊全、面數在預算內；轂背面貼在軸端前 5 cm；葉尖半徑照 bladeLen', async () => {
  const ver = JSON.parse(readFileSync(new URL('dev/render/model_versions.json', MAP)))
  for (const [n, max] of [['WB1', 16000], ['WB1f', 4000]]) {
    const j = JSON.parse(readFileSync(new URL('m/' + n + '.json', MAP))), prim = j.meshes[0].primitives[0]
    assert.ok(j.accessors[prim.indices].count / 3 <= max, n + ' 面數')
    for (const f of [n + '.json', n + '.bin', n + '_0.jpg', n + '_1.jpg']) assert.ok(ver['m/' + f], 'model_versions 缺 ' + f)
  }
  const A = await import('./act2.mjs'), k = 6.6 / A.MILL.sail.r
  assert.ok(Math.abs(A.sailZ(k) + A.MILL.sail.back * k - (-0.25 + 0.05)) < 1e-9, '轂背面在軸端前 5 cm')
  const html = readFileSync(new URL('index.html', MAP), 'utf8')
  assert.match(html, /\['WB1','WB1f'\]\.map\(/)
  assert.match(html, /a17Sails\(M\);console\.log\('a17 models ok'\)/)
  assert.match(html, /for\(const a of p\.hub\.children\)a\.children\[0\]\.visible=false;p\.hub\.add\(l\)/)
})
// 12-21 瓦登會巡守 N19：06 第 4 步出現在燈房東門前；當面要他開箱才留到第 5 步
test('瓦登會巡守：06 找到清單後出現在燈房東門前，選當面才留下', async () => {
  const A = await import('./act2.mjs'), sc = (step, wick) => A.scene({ quest: '06', step, flags: wick ? { a2Wick: wick } : {} })
  const ids = o => o.actors.map(a => a.id)
  assert.ok(!ids(sc(3)).includes('warden'))
  assert.ok(ids(sc(4)).includes('warden'))
  assert.ok(ids(sc(5, 'confront')).includes('warden'))
  assert.ok(!ids(sc(5, 'quiet')).includes('warden'))
  const w = sc(4).actors.find(a => a.id === 'warden'), H = A.HOUSE
  assert.ok(w.x > H.at[0] + H.col[0] + 1 && Math.abs(w.y - H.at[1]) < 0.5, '站在東門外')
  const all = JSON.parse(readFileSync(new URL('c/npc_all.json', MAP)))
  assert.ok(all.warden && all.warden.Idle, '巡守待機動作')
  const g = JSON.parse(readFileSync(new URL('g/npc_warden.json', MAP)))
  assert.ok(g.meshes.some(m => m.name === 'Mesh_0_far'), '巡守近遠兩級')
})

test('06 先躲開會移除門前已載入的巡守和動畫，當面開箱保留，其他近處人物仍等到 40 m', async () => {
  const { createRequire } = await import('node:module')
  const THREE = createRequire(import.meta.url)(process.env.THREE || 'three')
  const html = readFileSync(new URL('index.html', MAP), 'utf8')
  const section = (s, e) => html.slice(html.indexOf(s), html.indexOf(e, html.indexOf(s)))
  const source = section('let a2Leaving=', '// ---- 第七盞燈柱') + section('function a2Sync(', 'function a2PillarAnim(')
  for (const choice of ['confront', 'quiet']) {
    const world = new THREE.Scene(), P = { X: 614, Y: 603 }, A2ACT = {}, NPCMIX = []
    let view = v('06', 4)
    const noop = () => {}
    const env = { scene: world, P, A2ACT, NPCMIX, A2M: { scene, rodHeld, rodWithSid }, QST: { view: () => view },
      A2P: {}, A2ROD: {}, A2HOOK: {}, a2Boss: noop, a2Line: noop, a2Scraps: noop, a2Pillar: noop,
      a2Npc: async () => { const g = new THREE.Group(); return { g, mx: new THREE.AnimationMixer(g) } },
      a2Place(a, s) { a.spec = JSON.stringify(s) } }
    const sync = Function(...Object.keys(env), 'let A2S;\n' + source + '\nreturn a2Sync')(...Object.values(env))
    sync()
    await Promise.resolve()
    const guard = A2ACT.warden
    assert.ok(guard.obj.g.parent === world && NPCMIX.includes(guard.mix))
    // 同在門口的另一名演員仍受一般退場規則保護。
    const g = new THREE.Group(), mix = { g, X: 622, Y: 603 }
    world.add(g)
    NPCMIX.push(mix)
    A2ACT.sid = { obj: { g }, mix }
    view = v('06', 5, { a2Wick: choice })
    sync()
    const keep = choice === 'confront'
    assert.equal(guard.obj.g.parent === world, keep, choice + ' 的巡守模型')
    assert.equal(NPCMIX.includes(guard.mix), keep)
    assert.equal(!!A2ACT.warden, keep)
    assert.ok(g.parent === world && NPCMIX.includes(mix))
    P.X = 662
    sync(true)
    assert.ok(g.parent === null && !NPCMIX.includes(mix))
  }
})

// 12-23 製作人：任務結束後所有人都看到燈柱修好亮著，先救人或先穩燈的差別只留在博特的態度
const ALL9 = ['01', '02', '03', '04', '05', '06', '07', '08', '09']
test('09 完成後：兩種選擇（含舊存檔）燈柱都立回原位、第七盞都亮；第六盞不亮，旗標不補寫；進行中照舊', async () => {
  for (const pick of ['bort', 'lamp', undefined]) {
    const flags = Object.freeze({ a2Priority: pick, a2West: true, a2East: true, a2Defeated: true, ...(pick === 'lamp' ? { lamp7: true } : {}) }), end = v(null, 0, flags, ALL9)
    assert.equal(scene(end).pillar, null); assert.deepEqual(scene(end).actors, [])
    assert.equal(lampOn(end, 7), true); assert.equal(lampOn(end, 6), false)
  }
  for (let s = 0; s <= 9; s++) {
    const now = (p) => v('09', s, { a2Priority: p, ...(s === 9 && p === 'lamp' ? { lamp7: true } : {}) }, ALL9.slice(0, 8))
    assert.equal(scene(now('bort')).pillar, s <= 2 ? null : 'fallen'); assert.equal(scene(now('lamp')).pillar, s <= 2 ? null : s <= 4 ? 'fallen' : 'held')
    for (const p of ['bort', 'lamp']) assert.equal(lampOn(now(p), 7), false, '交件前第七盞不亮')
  }
})

test('09 完成那一刻：倒柱模型、繩子、碰撞全部收掉，原燈放回來而且亮著（跑地圖真正的函式）', async () => {
  const A = await import('./act2.mjs'), html = readFileSync(new URL('index.html', MAP), 'utf8'), cut = (a, b) => html.slice(html.indexOf(a), html.indexOf(b, html.indexOf(a)))
  const source = cut('const LAMPON=[];', 'function sigSync(') + cut('function a2Hide(', '// 拉起時纜繩從柱身上段')
  const LAMPS = html.match(/const LAMPS=(\[\[.*?\]\]);/)[1]
  for (const pick of ['bort', 'lamp']) {
    const obj = () => ({ visible: true, position: { copy() {} }, quaternion: { copy() {} } }), root = () => ({ root: { visible: false } }), gl = [{ visible: false }], lamps = eval(LAMPS)
    const A2P = { g: obj(), stump: obj(), rope: obj(), slack: obj(), stake: obj(), tie: obj(), fall: {}, held: {}, state: undefined, cols: { stump: { h: 4 }, stake: { h: 2 }, shaft: [{ h: 1 }, { h: 1 }] } }
    let view = v('09', 8, { a2Priority: pick }, ALL9.slice(0, 8))
    const ACT1 = { lamps: lamps.map(() => ({ ok: root(), bk: root(), gl })) }, PH = { lamp: lamps.map(([x, y], i) => ({ x, y, gl: i === 6 ? gl : [{ visible: false }] })) }
    const env = { A2P, ACT1, PH, LAMPS: lamps, A2M: A, QST: { view: () => view }, A2S: null, window: {}, a2Lamp7: () => 6, a2RopeTo() {}, burst() {} }
    const pillar = Function(...Object.keys(env), source + '\nreturn a2Pillar')(...Object.values(env))
    pillar(A.scene(view).pillar)
    assert.ok(A2P.g.visible && A2P.cols.stump.top === 4 && !ACT1.lamps[6].ok.root.visible)
    view = v(null, 0, view.flags, ALL9)
    pillar(A.scene(view).pillar)
    for (const k of ['g', 'stump', 'rope', 'slack', 'stake', 'tie']) assert.equal(A2P[k].visible, false, k)
    for (const c of [A2P.cols.stump, A2P.cols.stake, ...A2P.cols.shaft]) assert.ok(c.top < -1e8, '碰撞收掉')
    assert.ok(ACT1.lamps[6].ok.root.visible && gl[0].visible, pick + ' 原燈放回、亮著')
    assert.equal(PH.lamp[5].gl[0].visible, false, '第六盞照舊不亮')
  }
})

test('09 結尾的話：兩條線都說「連夜立了回去」，每一句都等前一句收掉才出來', () => {
  const html = readFileSync(new URL('index.html', MAP), 'utf8'), tell = html.match(/id==='act2Complete'.*?a2Tell\((\[.*?\])\)\}\}\n/)[1]
  const lines = () => Function('return ' + tell)()   // 不看選了哪一條
  assert.deepEqual(lines(), ['瓦登會的人連夜把第七盞的燈柱立了回去，燈又亮了。', '第二幕〈七燈舊渡〉完成'])
  const source = html.match(/function a2Tell\(.*\n/)[0], said = []
  let tick, stopped = false
  const env = { window: { RC_MODAL: true }, document: { hidden: false }, toast: (t) => said.push(t), setInterval: (f) => ((tick = f), 1), clearInterval: () => (stopped = true) }
  const box = Function(...Object.keys(env), 'let toastNow="任務完成",toastQ=[];' + source + 'return{tell:a2Tell,show:(t)=>{toastNow=t}}')(...Object.values(env))
  box.tell(lines())
  tick(); box.show(''); tick(); assert.equal(said.length, 0, '提示還在、對話還開著：先不說')
  env.window.RC_MODAL = false; tick(); box.show(said[0]); tick(); assert.equal(said.length, 1, '第一句還在畫面上')
  box.show(''); tick(); assert.equal(said.length, 2); assert.ok(stopped)
})

test('重新整理：進度和模組晚到，第七盞直接亮、不響點燈聲；任務中點亮才響', () => {
  const html = readFileSync(new URL('index.html', MAP), 'utf8'), source = html.slice(html.indexOf('const LAMPON=[];'), html.indexOf('function sigSync('))
  const lamps = eval(html.match(/const LAMPS=(\[\[.*?\]\]);/)[1]), PH = { lamp: lamps.map(([x, y]) => ({ x, y, gl: [{ visible: false }] })) }
  let rings = 0
  const env = { LAMPS: lamps, PH, window: { RC_AUDIO: { play: () => rings++ } } }
  const box = Function(...Object.keys(env), 'let A2M=null;' + source + 'return{sync:lampsSync,load:(m)=>{A2M=m}}')(...Object.values(env))
  const old = v(null, 0, { a2Priority: 'bort', lamp2: true }, ALL9)
  box.sync(undefined); box.sync(old); box.load({ lampOn }); box.sync(old)
  assert.ok(PH.lamp[6].gl[0].visible && PH.lamp[1].gl[0].visible); assert.equal(rings, 0)
  box.sync(v(null, 0, { ...old.flags, lamp3: true }, ALL9)); assert.equal(rings, 1)
})

// 09 從頭走到完：兩條線、兩個人各走各的，每一步（含對話講到一半）都丟掉重開
test('09 走完兩條線：每一步、每一句對話中途重開都接得上；兩人選不同互不影響；柱子不憑空跳直；博特的態度照選擇', async () => {
  const { createQuestEngine, linkActs } = await import('./quest.mjs'), { pick } = await import('./npc_talk.mjs')
  const json = (f) => JSON.parse(readFileSync(new URL(f, import.meta.url))), data = linkActs(json('./quests_act1.json'), json('./quests_act2.json')), after = json('./npc_talk.json').bort?.after ?? Object.values(json('./npc_talk.json')).find((x) => x?.bort)?.bort.after
  const player = (choice) => {
    const m = new Map([['b', JSON.stringify({ version: 1, quest: '09', step: 0, count: 0, flags: { reply: 'partial', a2Record: 'publish' }, completed: ALL9.slice(0, 8) })]])
    const boot = () => createQuestEngine(data, { key: 'a', nextKey: 'b', storage: { getItem: (k) => m.get(k) ?? null, setItem: (k, x) => m.set(k, x) }, onEvent: (e) => log.push(e) })
    const log = [], seen = []
    let q = boot()
    const start = () => { const st = data.quests['09'].steps[q.view().step], t = data.targets[st.target]; return st.on === 'choice' || (st.on === 'enter' ? q.enter(t.x, t.y) : q[st.on](st.id ?? st.target)) }
    return { log, seen, get view() { return q.view() }, step() {
      const n = q.view().step, steps = data.quests['09'].steps
      seen.push(scene(q.view()).pillar)
      // 對話講到第 k 句就斷線：回到同一步、同一個場景，重講一次
      for (let k = 0; k < 6; k++) {
        const save = m.get('b'), look = JSON.stringify(scene(q.view()))
        assert.ok(start(), '09.' + n)
        let i = 0
        for (; i < k && q.view().dialog && !q.view().dialog.choices.length && q.view().step === n; i++) q.confirm()
        if (q.view().step !== n || q.view().quest !== '09') break
        if (q.view().dialog?.choices.length) { q = boot(); assert.equal(q.view().step, n); assert.ok(q.view().dialog.required); assert.ok(q.confirm(choice)); break }
        assert.equal(m.get('b'), save, '沒講完不存檔'); q = boot(); assert.equal(JSON.stringify(scene(q.view())), look)
      }
      assert.ok(q.view().quest === null || q.view().step === n + 1, '09.' + n + ' 沒有前進')
      const v0 = JSON.stringify(scene(q.view())); q = boot(); assert.equal(q.view().error, null); assert.equal(JSON.stringify(scene(q.view())), v0); void steps
    } }
  }
  const A = player(0), B = player(1)
  for (let i = 0; i < 10; i++) { const b = JSON.stringify(B.view); A.step(); assert.equal(JSON.stringify(B.view), b); B.step() }
  assert.deepEqual(A.seen, [null, null, null, ...Array(7).fill('fallen')]); assert.deepEqual(B.seen, [null, null, null, 'fallen', 'fallen', ...Array(5).fill('held')])
  for (const [p, k] of [[A, 'bort'], [B, 'lamp']]) {
    assert.equal(p.view.quest, null); assert.equal(p.view.flags.a2Priority, k); assert.equal(scene(p.view).pillar, null); assert.equal(lampOn(p.view, 7), true)
    assert.equal(p.log.filter((e) => e.type === 'giveXP').length, 1)
    assert.deepEqual(Array.from({ length: 3 }, () => pick('bort', p.view)), after[k])
  }
})

test('帶博特退到高處：用正式的地形函式算，救人處到高地一路都不陡到會滑（坡度 ≤ 1.05），燈座與高地不動', () => {
  const html = readFileSync(new URL('index.html', MAP), 'utf8'), cut = (a, b) => { const i = html.indexOf(a); return html.slice(i, html.indexOf(b, i)) }
  const H = Function(cut('const SS=(a,b,x)', 'const E=(X,Y,h') + cut('const CLIFF=', 'const RIV=[') + cut('const RIV=[', '\nconst STELE=') + cut('\nconst STELE=', 'const tf=s=>') + 'const banksAt=()=>RIV;return H')(), R = 2.5, node = (i, j) => H(i * R, j * R)
  const slope = (X, Y) => { const i = Math.round(X / R), j = Math.round(Y / R); return Math.hypot(node(i + 1, j) - node(i - 1, j), node(i, j + 1) - node(i, j - 1)) / (2 * R) }
  for (const X of [700.5, 702.5, 705]) for (let Y = 650; Y <= 670; Y += 1.25) assert.ok(slope(X, Y) <= 1.05, `${X},${Y} 坡 ${slope(X, Y).toFixed(2)}`)
  H.old = true; const was = [[697.5, 655], [697.5, 657.5], [695, 652.5], [692.5, 650], [705, 667.5], [707.5, 670], [702.5, 647.5]].map(([x, y]) => H(x, y)); H.old = false
  assert.deepEqual([[697.5, 655], [697.5, 657.5], [695, 652.5], [692.5, 650], [705, 667.5], [707.5, 670], [702.5, 647.5]].map(([x, y]) => H(x, y)), was)
})
test('倒下的柱身碰撞：每一段都包住木身左右與頂端鐵蓋的下緣，人不會陷進去', () => {
  const f = fallenPose(grounds.實測), C = shaftCols(f), [ax, ay, ah] = f.a, [bx, by, bh] = f.b, L = Math.hypot(bx - ax, by - ay), len = Math.hypot(L, bh - ah)
  const inside = (X, Y, pad) => C.some((c) => { const u = (X - c.x) * Math.cos(c.ang) + (Y - c.y) * Math.sin(c.ang), v = -(X - c.x) * Math.sin(c.ang) + (Y - c.y) * Math.cos(c.ang); return Math.abs(u) <= c.hl + pad && Math.abs(v) <= c.hw + pad })
  for (let t = 0.02; t < 1; t += 0.02) for (const k of [-1, 1]) { const w = shaftR(t, true) * k; assert.ok(inside(ax + (bx - ax) * t - ((by - ay) / L) * w, ay + (by - ay) * t + ((bx - ax) / L) * w, 0.02), `t=${t.toFixed(2)}`) }
  const e = (shaftR(0.99) * Math.abs(bh - ah)) / len; assert.ok(inside(bx + ((bx - ax) / L) * e, by + ((by - ay) / L) * e, 0.02), '頂端鐵蓋')
})

// 倒柱的整段流程，跑地圖真正的程式（載入、備援、倒下、拉起、碰撞、鎖操作），只有模型檔與畫面是假的
async function pillarStage({ step = 2, pick, models, move = () => true, late = false }) {
  const { createRequire } = await import('node:module'), THREE = createRequire(import.meta.url)(process.env.THREE || 'three'), M = await import('./act2.mjs')
  const html = readFileSync(new URL('index.html', MAP), 'utf8'), cut = (a, b) => { const i = html.indexOf(a), j = html.indexOf(b, i + 9); assert.ok(i > 0 && j > i, a); return html.slice(i, j) }
  const src = cut('const A2ACT={}', '\n') + '\n' + cut('let A2L7=undefined;', '// ---- 07 釣線') + cut('function a2Pin(', '// 說人走了的那一刻') + cut('// ---- 每 0.25 秒依進度對一次場景', '// 互動前的小遊戲與高度檢查') + cut('function a2Play(e)', '// 結尾的話一句一句說')
  let view = v('09', step, { a2West: true, ...(step >= 3 ? { a2East: true } : {}), ...(pick ? { a2Priority: pick } : {}) }, ALL9.slice(0, 8)), tries = 0
  const win = { RC_AUDIO: { play() {} } }, cols = [], log = { toast: [], reset: 0 }, scene3 = new THREE.Scene(), CB = { dead: false, shake: 0 }, CINE = { t: 9, dur: 0, shot: null, from: [0, 0, 0] }, P = { X: 701.2, Y: 657.6, y: 8 }
  const actor = () => { const mx = new THREE.AnimationMixer(new THREE.Group()), a = () => mx.clipAction(new THREE.AnimationClip('', 1, [])); return { g: new THREE.Group(), tilt: new THREE.Group(), mx, idle: a().play(), walk: a() } }
  const lamp = { ok: { root: new THREE.Group(), base: 2.74, top: 10.74 }, bk: { root: new THREE.Group() }, gl: [] }; lamp.ok.root.position.set(97, 2.74, -105)
  const env = {
    THREE, A2M: M, QST: { view: () => view }, window: win, scene: scene3, CB, CINE, P, STEP: 0.6, NPCMIX: [], ACT1: { lamps: late ? [] : [lamp] }, A2E: [697, 655], A2W: [630, 660], CUT: { style: {} }, RSCRUN: false, jv: { x: 0, y: 0 }, gameInput: { reset() { log.reset++ } },
    gridH: grounds.實測, walkTop: grounds.實測, waterAt: () => 0, slopeAt: () => 0, tryMove: (x, y) => move(P, x, y), E: (x, y, z = 0) => new THREE.Vector3(x - 600, z, 550 - y), L: (a, b, t) => a + (b - a) * t, CL: (x, a, b) => Math.min(b, Math.max(a, x)), SS: (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }, ang: (r) => Math.atan2(Math.sin(r), Math.cos(r)),
    addCol: (c) => cols.push(c), mdl: async (n) => { if (n === 'LS1') tries++; await models(tries, n); const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, M.L7.h, 0.4), new THREE.MeshBasicMaterial())); g.name = '真'; return g },
    cine: (x, y, z, d, from) => Object.assign(CINE, { t: 0, dur: d, shot: null, from: from || [0, 0, 0] }), toast: (t) => log.toast.push(t), focusTick() {}, a2T: 0, a2StormOn: false, setTimeout: (f) => f(), a2Actors(list) { for (const s of list) { const a = (scope.A2ACT ?? {})[s.id]; void a } }, A2B: { actor: null, m: null, shown: false }, A2S: null, LAMPV: false, lampsSync() {}, // 地形：3×3 格就夠（格距放大到 600 公尺，四個角數值相同）
    terrMat: new THREE.MeshBasicMaterial(), soleGround: (x, z) => grounds.實測(x + 600, 550 - z), R: 600, NX: 3, colNat: new Float32Array(27).fill(0.4), AW: new Float32Array(36).fill(0.25), AW2: new Float32Array(18), groundView: { full: null }, colCircle: (x, y, r, top) => cols.push({ x, y, r, top }), console: { log() {}, warn() {} },
  }
  const none = new Proxy(function () {}, { get: (_, k) => (k === Symbol.toPrimitive ? () => 0 : k === 'then' ? undefined : none), apply: () => none, construct: () => none, set: () => true })
  const scope = new Proxy(env, { has: (_, k) => typeof k === 'string', get: (t, k) => (k === Symbol.unscopables ? undefined : k in t ? t[k] : k in globalThis ? globalThis[k] : none), set: (t, k, x) => ((t[k] = x), true) })
  const api = Function('scope', 'with(scope){return(function(){' + src.replaceAll('async function a2Npc', 'async function unused') + ';return{A2P,A2PL,A2ACT,a2Tick,a2Play,a2Floor,a2Pen,a2Pillar,a2Free}})()}')(scope)
  // 博特已在場：只要骨架，不載模型
  const b = M.scene(view).actors.find((a) => a.id === 'bort'); if (b) api.A2ACT.bort = { obj: actor(), mix: {}, spec: null, want: b, pose: b.pose }
  const on = () => { const C = api.A2P.cols; return C ? { 斷座: C.stump.top > 0, 柱身: C.shaft.some((c) => c.top > -1e8), 繩樁: C.stake.top > 0 } : null }
  return { ...api, M, win, CB, CINE, P, log, on, scene3, cols, terr: env.terrMat, addLamp: () => env.ACT1.lamps.push(lamp), get tries() { return tries }, set view(x) { view = x }, get view() { return view },
    async run(sec, each) { for (let i = 0; i < Math.round(sec * 60); i++) { if (CINE.t < CINE.dur && !CINE.shot) CINE.t += 1 / 60; api.a2Tick(1 / 60); each?.(i / 60); for (let k = 0; k < 14; k++) await null } } }
}
const east = (g) => { g.view = v('09', 3, { a2West: true, a2East: true }, ALL9.slice(0, 8)); g.a2Play({ id: 'a2EastLit', flags: g.view.flags }); g.a2Play({ id: 'a2Storm', flags: g.view.flags }) }

test('倒下：柱子立著、落下途中地上都沒有障礙，玩家不能動也不受傷；躺平那一刻才有碰撞、才放開', async () => {
  const g = await pillarStage({ models: async () => {} }); await g.run(1); assert.ok(g.A2PL.real)
  east(g); let end = 0, moving = 0
  await g.run(5, (t) => {
    if (g.A2P.anim) moving++
    if (!g.A2P.anim && g.A2P.state === 'fallen' && !end) end = t
    if (!end) { assert.equal(g.win.__a1Hold, true); assert.deepEqual(g.on(), { 斷座: false, 柱身: false, 繩樁: false }, t.toFixed(2)); assert.equal(g.a2Floor(693, 652.2), -Infinity) }
  })
  assert.ok(moving > 60 && end > 2.5 && end < 3.6, end); assert.deepEqual(g.on(), { 斷座: true, 柱身: true, 繩樁: true }); assert.equal(g.win.__a1Hold, false); assert.ok(g.a2Floor(693, 652.2) > 2)
})
test('拉起：演出中鎖住操作，結束才套斜柱的碰撞；選救人不拉、柱身捆在斷座上', async () => {
  const g = await pillarStage({ step: 4, models: async () => {} }); await g.run(1); assert.deepEqual(g.on(), { 斷座: true, 柱身: true, 繩樁: true })
  g.view = v('09', 5, { a2West: true, a2East: true, a2Priority: 'lamp' }, ALL9.slice(0, 8)); g.a2Play({ id: 'a2PriorityDecided', flags: g.view.flags })
  let held = 0
  await g.run(3, () => { if (g.A2P.anim) { held++; assert.equal(g.win.__a1Hold, true); assert.equal(g.on().柱身, true, '還在拉的時候不先撤掉'); assert.equal(g.a2Pen(693, 652.2, 0), 0, '不把人擠開') } })
  assert.ok(held > 80); assert.deepEqual(g.on(), { 斷座: true, 柱身: false, 繩樁: true }); assert.equal(g.win.__a1Hold, false); assert.equal(g.A2P.tie.visible, false)
  const b = await pillarStage({ step: 4, models: async () => {} }); await b.run(1); assert.equal(b.A2P.tie.visible, false)
  b.view = v('09', 5, { a2West: true, a2East: true, a2Priority: 'bort' }, ALL9.slice(0, 8)); b.a2Play({ id: 'a2PriorityDecided', flags: b.view.flags }); await b.run(2)
  assert.equal(b.A2P.tie.visible, true); assert.equal(b.A2P.state, 'fallen'); assert.notEqual(b.win.__a1Hold, true)
})
test('倒下途中倒下（死亡）、鏡頭被取消：都會放開操作，碰撞照樣在躺平後才套', async () => {
  for (const what of ['死亡', '取消鏡頭']) for (const at of [0.5, 1.8, 2.6]) {
    const g = await pillarStage({ models: async () => {} }); await g.run(1); east(g); await g.run(at)
    if (what === '死亡') g.CB.dead = true; else Object.assign(g.CINE, { t: 0, dur: 0, shot: null })
    await g.run(0.05); if (what === '死亡') assert.equal(g.win.__a1Hold, false, what + at)
    await g.run(4); assert.equal(g.win.__a1Hold, false, what + at); assert.deepEqual(g.on(), { 斷座: true, 柱身: true, 繩樁: true }); assert.equal(g.A2P.anim, null)
  }
})
test('模型載不到：失敗會重新下載，最多五次；柱子一定看得到倒下（簡化外形），不會只有博特躺著；真模型到了原地換上', async () => {
  // 一直沒回應：等兩秒就用簡化外形倒下，操作八秒內一定還給玩家
  let ok; const slow = await pillarStage({ models: () => new Promise((r) => (ok = r)) }); await slow.run(0.6); assert.equal(slow.A2P.g, null)
  east(slow); let hold = 0; await slow.run(7, () => { if (slow.win.__a1Hold) hold += 1 / 60 })
  assert.ok(slow.A2P.g.visible && slow.A2P.stump.visible); assert.equal(slow.A2P.state, 'fallen'); assert.ok(hold > 3 && hold < 6, hold); assert.deepEqual(slow.on(), { 斷座: true, 柱身: true, 繩樁: true })
  // 失敗兩次、第三次成功：先有簡化外形，再換成真的，位置一樣、舊的收掉
  const g = await pillarStage({ step: 3, models: async (n) => { if (n < 3) throw Error('斷線') } }); await g.run(2.6)
  assert.ok(g.A2P.g?.visible && !g.A2PL.real, '兩秒多就有柱子'); const old = g.A2P.g, at = old.position.clone(), n0 = g.scene3.children.length
  await g.run(12); assert.equal(g.tries, 3); assert.ok(g.A2PL.real && g.A2P.g !== old && g.A2P.g.visible && !g.scene3.children.includes(old)); assert.ok(g.A2P.g.position.distanceTo(at) < 1e-6); assert.equal(g.scene3.children.length, n0); assert.deepEqual(g.on(), { 斷座: true, 柱身: true, 繩樁: true })
  // 一直失敗：只試五次就停
  const bad = await pillarStage({ step: 6, pick: 'lamp', models: async () => { throw Error('404') } }); await bad.run(90); assert.equal(bad.tries, 5); assert.ok(bad.A2P.g.visible); assert.equal(bad.A2P.state, 'held')
})
test('倒柱對主角：照圓木身的實際高度踩（不會浮在方框頂上），站得到的地方身體不陷進去，太高就擋、擋的邊界在木身外 0.33 公尺', async () => {
  const { shaftAt, SHAFT_STEP } = await import('./act2.mjs'), html = readFileSync(new URL('index.html', MAP), 'utf8'), f = fallenPose(grounds.實測), [ax, ay, ah] = f.a, [bx, by, bh] = f.b, L = Math.hypot(bx - ax, by - ay), k = Math.hypot(L, bh - ah) / L
  assert.equal(html.split('P.onG?' + String(SHAFT_STEP).slice(1) + ':.25').length, 2, '走路判定用同一個跨步高度')
  for (let t = 0.05; t <= 0.95; t += 0.05) for (const q of [-1.4, -0.8, -0.3, 0, 0.3, 0.8, 1.4]) {
    const X = ax + (bx - ax) * t - ((by - ay) / L) * q, Y = ay + (by - ay) * t + ((bx - ax) / L) * q, s = shaftAt(f, X, Y), axis = ah + (bh - ah) * t
    assert.ok(s.top >= axis + shaftR(t) * k - 1e-9 && s.top < axis + 1.4 * k, `${t} 頂面`)
    if (Math.abs(q) < 0.1 && t > 0.3) { assert.ok(s.floor <= s.top && s.top - s.floor < 0.45 && Math.abs(s.floor - axis - shaftR(t) * k) < 0.26, `${t} 腳底 ${(s.floor - axis).toFixed(2)}`); assert.ok(s.pen > 0.3) }
    if (Math.abs(q) > 1.3) { assert.equal(s.floor, -Infinity); assert.ok(s.pen < 0) }
    if (s.pen > 0 && s.pen < 0.3) { const p = shaftAt(f, X + s.out[0] * s.pen, Y + s.out[1] * s.pen); assert.ok(p.pen < 0.12, '往外推就離開') }
  }
})
test('從柱身上走下來掉進斷口和斷座中間：正面推不動就斜著推，一秒多內身體離開木頭，不會一直夾著', async () => {
  // 斷座石座擋住半徑 1.6 公尺（1.25＋人的 0.35）以內；已經貼著時只准往外
  const far = (x, y) => Math.hypot(x - 697, y - 655), move = (P, x, y) => { if (far(x, y) < 1.6 && far(x, y) < far(P.X, P.Y)) return false; P.X = x; P.Y = y; return true }
  const g = await pillarStage({ step: 3, models: async () => {}, move }); await g.run(1); assert.equal(g.A2P.state, 'fallen')
  Object.assign(g.P, { X: 695.6, Y: 653.98, y: 3.79 }); assert.ok(g.a2Pen(g.P.X, g.P.Y, 4.24) > 0.4, '一開始陷在斷口裡')
  await g.run(1.5); assert.ok(g.a2Pen(g.P.X, g.P.Y, 4.24) < 0.02, `還陷 ${g.a2Pen(g.P.X, g.P.Y, 4.24).toFixed(2)}`); assert.ok(far(g.P.X, g.P.Y) > 1.55)
})
test('坡腳土肩：地形和原燈擺好之後才放、只放一次、貼著現場高度；用地形同一個材質、面朝上；三種狀態都在；主角踩在上面', async () => {
  const g = await pillarStage({ step: 1, models: async () => {}, late: true }), all = (n) => g.scene3.children.filter((o) => o.name === n)
  await g.run(1); assert.equal(all('a2Shoulder').length, 0, '原燈還沒擺好就先不放')
  g.addLamp(); await g.run(1); assert.equal(all('a2Shoulder').length, 1); await g.run(1); assert.equal(all('a2Shoulder').length, 1, '只放一次'); assert.equal(all('a2Scree').length, 5)
  const o = all('a2Shoulder')[0], p = o.geometry.attributes.position, n = o.geometry.attributes.normal, ix = o.geometry.index
  assert.equal(o.material, g.terr, '和地形同一個材質，晴雨日夜才會同色'); for (const k of ['color', 'aw', 'aw2']) assert.equal(o.geometry.attributes[k].count, p.count)
  for (let i = 0; i < p.count; i++) assert.ok(p.getY(i) > 0.3 && p.getY(i) < 9 && n.getY(i) > 0.2)
   const V = (i) => [p.getX(i), p.getY(i), p.getZ(i)]
  for (let i = 0; i < ix.count; i += 3) { const [a, b, c] = [0, 1, 2].map((k) => V(ix.getX(i + k))), y = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]); assert.ok(y > 0, '面朝上') }
  assert.ok(g.a2Floor(697, 653.6) > grounds.實測(697, 653.6) + 0.4, '踩在土肩上，不陷進去'); assert.equal(g.a2Floor(697, 648), -Infinity)
  for (const [step, f, st] of [[3, {}, 'fallen'], [5, { a2Priority: 'lamp' }, 'held']]) { g.view = v('09', step, { a2West: true, a2East: true, ...f }, ALL9.slice(0, 8)); await g.run(1); assert.equal(g.A2P.state, st); assert.ok(all('a2Shoulder')[0].visible) }
  g.view = { quest: null, step: 0, flags: { a2Priority: 'lamp' }, completed: ALL9 }; await g.run(1); assert.equal(g.A2P.state, null); assert.equal(all('a2Shoulder').length, 1)
})
test('坡腳散石各載各的：少一種模型只少那幾顆，看不到的石頭不留碰撞；全部載不到也只剩土肩', async () => {
  const { screeAt } = await import('./act2.mjs'), at = screeAt(grounds.實測, 2.735)
  for (const bad of [['RK2'], ['RK1', 'RK2', 'RK3'], []]) {
    const g = await pillarStage({ step: 1, models: async (_, n) => { if (bad.includes(n)) throw Error('404') } }); await g.run(1)
    const seen = g.scene3.children.filter((o) => o.name === 'a2Scree').map((o) => [o.position.x + 600, 550 - o.position.z])
    assert.equal(seen.length, at.filter((s) => !bad.includes('RK' + (s.kind + 1))).length)
    for (const s of at) { const near = ([x, y]) => Math.hypot(x - s.x, y - s.y) < 1e-6; assert.equal(g.cols.some((c) => near([c.x, c.y])), seen.some(near), `第 ${s.kind + 1} 種 碰撞要跟著看得到的石頭`) }
    assert.equal(g.scene3.children.filter((o) => o.name === 'a2Shoulder').length, 1)
  }
})
test('備援換成真模型：自己做的繩子與簡化外形的幾何、材質、貼圖全部釋放；模型檔共用的不動', async () => {
  const g = await pillarStage({ step: 3, models: async (t, n) => { if (/^L/.test(n) && t < 3) throw Error('404') } })
  await g.run(4); assert.ok(g.A2P.g && !g.A2P.g.getObjectByName('真'), '先擺備援')
  const own = new Map(), watch = (r) => r.addEventListener('dispose', () => own.set(r, own.get(r) + 1)), add = (r) => { if (r && !own.has(r)) { own.set(r, 0); watch(r) } }
  for (const k of ['stump', 'g', 'stake', 'rope', 'slack', 'tie']) g.A2P[k].traverse((o) => { if (o.isMesh) { add(o.geometry); add(o.material); add(o.material.map) } })
  assert.ok(own.size > 12); await g.run(20); assert.ok(g.A2P.g.getObjectByName('真'), '換成真模型'); for (const [r, n] of own) assert.equal(n, 1, (r.type || r.constructor.name) + ' 沒釋放')
  let shared = 0; g.A2P.g.traverse((o) => { if (o.isMesh) { assert.ok(!o.userData.a2own); o.geometry.addEventListener('dispose', () => shared++) } }); g.a2Free(g.A2P.g); assert.equal(shared, 0, '共用模型不能被收掉')
})

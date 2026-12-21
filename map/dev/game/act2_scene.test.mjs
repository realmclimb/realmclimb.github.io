// 12-21 第二幕場景狀態：依任務進度重建暫代人物、第七盞燈柱、個人暴雨、任務首領與任務曲（讀檔重整同一結果）。
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { scene, spot, codeHint, checkCode, castHook, CODE, GATED, L7, shaftLen, stumpH, shaftR, fallenPose, heldPose, shaftCols, postPose, slackPath } from './act2.mjs'
const v = (quest, step, flags = {}, completed = []) => ({ quest, step, flags, completed })
const ids = (s) => s.actors.map((a) => a.id + (a.pose ? ':' + a.pose : ''))
test('暫代人物只在該段出現', () => {
  assert.deepEqual(ids(scene(v('05', 3))), [])
  assert.deepEqual(ids(scene(v('05', 4))), ['caspar'])
  assert.deepEqual(ids(scene(v('05', 5))), ['caspar'])
  assert.deepEqual(ids(scene(v('06', 0))), ['edmund'])
  assert.deepEqual(ids(scene(v('06', 1))), [])
  assert.deepEqual(ids(scene(v('07', 0))), ['sid'])
  assert.deepEqual(ids(scene(v('09', 0))), ['bort'])
  assert.deepEqual(ids(scene(v('09', 1))), ['bort', 'lumi'])
  assert.deepEqual(ids(scene(v('09', 3))), ['bort:down', 'lumi'])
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
  assert.equal(scene(v('09', 9, { ...east, a2Priority: 'lamp', a2Defeated: true })).pillar, null, '先穩燈：柱子修好立回原位')
  const done = ['01', '02', '03', '04', '05', '06', '07', '08', '09']
  assert.equal(scene(v(null, 0, { a2Priority: 'bort' }, done)).pillar, 'fallen', '先救人：燈柱留待修復')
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
    for (let i = 0; i <= 200; i++) {
      const t = i / 200, X = ax + (bx - ax) * t, Y = ay + (by - ay) * t, h = ah + (bh - ah) * t
      const under = h - shaftR(Math.min(t, 0.999)) / cos - g(X, Y)
      assert.ok(under >= -L7.fallen.sink - 0.02, `${name} t=${t} 穿地 ${under.toFixed(3)}`)
      gap = Math.min(gap, under)
    }
    assert.ok(gap < 0.03, `${name} 懸空 ${gap.toFixed(3)} m`)
  }
})
test('倒下：斷口靠近斷座、頂端順著陡岸落進河道，柱身不壓進斷座', () => {
  const g = grounds.陡岸, f = fallenPose(g), [sx, sy] = L7.at, [ax, ay] = f.a, [bx, by, bh] = f.b
  assert.ok(Math.hypot(ax - sx, ay - sy) < 2.5, '斷口離斷座太遠')
  assert.ok(by < 651 && g(bx, by) < 0.8, `頂端要落到河道邊（中潮水面約 0.8 m）：${by.toFixed(1)}, 地面 ${g(bx, by).toFixed(2)}`)
  assert.ok(bh < f.a[2], '頂端比斷口低（順坡）')
  // 斷座中心到柱軸的最短水平距離 ≥ 斷座半徑＋柱身左右半寬（不重疊）
  for (let i = 0; i <= 100; i++) {
    const t = i / 100, X = ax + (bx - ax) * t, Y = ay + (by - ay) * t
    assert.ok(Math.hypot(X - sx, Y - sy) >= L7.stumpR + shaftR(Math.min(t, 0.999), true) - 0.05, `t=${t} 與斷座重疊`)
  }
})
test('碰撞框：斷座、倒下柱身擋路，但第二幕要走到的互動點都還站得到', () => {
  const f = fallenPose(grounds.陡岸), boxes = shaftCols(f)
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
  for (const [x, y] of [[704.5, 657.5], [700.2, 657.2], [707.5, 667.5], [705, 669], [T.a2BortAfter.x, T.a2BortAfter.y]]) assert.ok(!blocked(x, y), `${x},${y}`)
  for (const id of ['a2EastSignal', 'a2Dry', 'a2BortAfter']) assert.ok(Math.hypot(L7.anchor[0] - T[id].x, L7.anchor[1] - T[id].y) > (T[id].radius || 2) + 0.5, id)
  // 每段碰撞框都蓋得住那段柱身（頂面不低於柱身軸心、半寬至少到木身）
  for (const b of boxes) assert.ok(b.top > Math.min(f.a[2], f.b[2]) && b.hw >= shaftR(0.3, true) * 0.9 - 1e-9)
})
test('拉住：斷口卡在斷座尖刺上、斜 22° 往河面倒，纜繩從柱身上段往北拉到岸頂', () => {
  const base = 3.6, h = heldPose(base)
  assert.ok(h.a[2] > base + stumpH() * 0.8 && h.a[2] < base + stumpH(), '斷口在斷座頂端尖刺之間')
  const tilt = Math.atan2(Math.hypot(h.b[0] - h.a[0], h.b[1] - h.a[1]), h.b[2] - h.a[2])
  assert.ok(Math.abs(tilt - 0.38) < 1e-6)
  assert.ok(h.b[1] < h.a[1], '往南（河面）斜')
  assert.ok(h.rope[2] > base + stumpH() + 3 && h.rope[1] > h.b[1], '纜繩綁在柱身上段、靠岸那一側')
  assert.ok(L7.anchor[1] > L7.at[1] + 5, '繩樁在北邊岸頂，才拉得住往南倒的柱身')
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
  const f = fallenPose(g), pp = postPose(g, h.rope), sp = slackPath(f, pp.knot)
  assert.deepEqual(sp.pts[0], [pp.knot[0], pp.knot[1]])
  for (let i = 0; i + 1 < sp.pts.length; i++) {
    const [x0, y0] = sp.pts[i], [x1, y1] = sp.pts[i + 1]
    for (let u = 0; u <= 1; u += 0.02) {
      const X = x0 + (x1 - x0) * u, Y = y0 + (y1 - y0) * u
      assert.ok(Math.hypot(X - L7.at[0], Y - L7.at[1]) > L7.stumpR + 0.1, `鬆垂纜繩穿過斷座 ${X.toFixed(1)},${Y.toFixed(1)}`)
    }
  }
  // 終點在柱身上段（72%）表面
  const m = [f.a[0] + (f.b[0] - f.a[0]) * L7.rope, f.a[1] + (f.b[1] - f.a[1]) * L7.rope]
  assert.ok(Math.abs(Math.hypot(sp.end[0] - m[0], sp.end[1] - m[1]) - shaftR(L7.rope, true) * 0.9) < 1e-6)
})

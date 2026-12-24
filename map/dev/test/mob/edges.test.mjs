// 邊界情況：格率 20～120、低畫質、走過近景層的遠近邊界、三段出招各插硬直與死亡、急轉後起手、出水途中換潮、同一格連中好幾下。
// 括號裡是 12-23 修前（d7145abf）同一段量到的數字。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { scene, roam, NAME } from './edges.mjs'
import { marshShore } from './boss_close/landing.mjs'

const max = (l) => Math.max(...l)
for (const sp in NAME)
  test(`${NAME[sp]}走跑停轉：每秒 20～120 格與低畫質，踩著的腳都不滑（修前 60 格時一百多格在滑）`, async () => {
    for (const [hz, rich] of [[20, true], [30, true], [60, true], [60, false], [120, true]])
      await scene(sp, { hz, rich }, async (o) => {
        o.drive(roam(sp))
        const r = []
        for (let i = 0; i < 7 * hz; i++) r.push(o.tick())
        const s = r.slice(hz), slide = s.filter((q) => q.slip > 1800 / hz).length, tag = `每秒 ${hz} 格${rich ? '' : '低畫質'}`
        assert.ok(slide <= s.length * 0.025, `${tag} 有 ${slide}／${s.length} 格貼著地滑超過每秒 1.8 公尺`)
        assert.ok(Math.min(...s.map((q) => q.low)) > -30, `${tag} 掌插進地裡 ${-Math.min(...s.map((q) => q.low)).toFixed(0)} 毫米`)
        // 沼背獸邊慢走邊轉彎，身體曾經被頂高再一格掉下 109 毫米（修前 46）
        if (sp === 'marsh' && hz === 60) assert.ok(max(s.map((q) => Math.abs(q.dy))) < 40, `${tag} 身體單格上下 ${max(s.map((q) => Math.abs(q.dy))).toFixed(0)} 毫米`)
      })
  })
for (const sp in NAME)
  test(`${NAME[sp]}走過近景邊界（高畫質 24／32 公尺、低畫質 16／21 公尺）：身體與腿不比近處跳得多`, async () => {
    // 同一段路走兩次：一次玩家全程待在八公尺，一次走遠再走近
    const walk = (rich, far) => scene(sp, { rich }, async (o) => {
      o.drive((q, dt) => { q.v1 = 1.5; q.Y += 1.5 * dt })
      for (let i = 0; i < 90; i++) o.tick()
      const r = []
      for (const [a, b] of [[8, 34], [34, 8]]) for (let d = a; Math.abs(d - b) > 0.06; d += Math.sign(b - a) * 0.06) (o.dist = far ? d : 8), r.push(o.tick())
      return r
    })
    for (const rich of [true, false]) {
      const [near, far] = [await walk(rich, false), await walk(rich, true)]
      for (const k of ['dy', 'hop', 'turn']) {
        const f = (l) => max(l.map((q) => Math.abs(q[k]))), limit = f(near) * 1.25 + { dy: 5, hop: 8, turn: 8 }[k]
        assert.ok(f(far) <= limit, `${rich ? '高' : '低'}畫質 ${k} 近處 ${f(near).toFixed(0)}，走過邊界 ${f(far).toFixed(0)}`)
      }
    }
  })
for (const sp in NAME)
  test(`${NAME[sp]}預備、出招、收招中被打斷或打死：身體不瞬移、不一格跳高，踩著的腳不拖`, async () => {
    const moves = await scene(sp, {}, async (o) => Object.keys(o.c.moves))
    for (const k of moves)
      for (const [st, at] of [['wind', 0.5], ['strike', 0.4], ['recover', 0.4]])
        for (const kind of ['硬直', '死亡'])
          await scene(sp, {}, async (o) => {
            o.drive((q) => { q.v1 = 0 })
            for (let i = 0; i < 40; i++) o.tick()
            o.drive(null)
            o.S.start(o.m, k)
            const M = o.c.moves[k], len = { wind: Math.max(0.4, M.wind), strike: M.strike, recover: M.recover }[st], r = []
            let hit = -1
            for (let i = 0; i < 240 && (hit < 0 || i < hit + 60); i++) {
              if (hit < 0 && o.c.st === st && o.c.t >= len * at) (hit = i), kind === '死亡' ? o.S.mobDie(o.m, 0) : o.S.mobStagger(o.m, 0.45)
              r.push(o.tick())
            }
            assert.ok(hit > 0, k + ' 沒有走到 ' + st)
            const s = r.slice(hit), tag = `${k} ${st} ${kind}`, drag = s.filter((q) => q.feet.some((f) => f.mm > 30 && f.low < 12)).length
            assert.ok(drag <= 4, `${tag} 有 ${drag} 格貼著地拖`)
            // 野鹿、岩羊：近景的出招姿勢一格放手，整隻往前瞬移 38～74 公分、上下跳 14 公分
            if (sp === 'deer' || sp === 'ibex') {
              assert.ok(max(s.map((q) => q.hop)) < 80, `${tag} 身體單格移 ${max(s.map((q) => q.hop)).toFixed(0)} 毫米`)
              assert.ok(max(s.map((q) => Math.abs(q.dy))) < 60, `${tag} 身體單格上下 ${max(s.map((q) => Math.abs(q.dy))).toFixed(0)} 毫米`)
            }
          })
  })
test('野豬衝撞起步：四蹄貼著地跑，不被腳守門整條往後翻起來（曾經頭五格就抬到 30 公分，臀部跟著變形）', () =>
  scene('boar', {}, async (o) => {
    o.drive((q) => { q.v1 = 0 })
    for (let i = 0; i < 40; i++) o.tick()
    o.drive(null)
    o.S.start(o.m, 'boar_charge')
    let n = 0
    for (let i = 0; i < 80 && n < 6; i++) {
      const r = o.tick()
      if (o.c.st !== 'strike') continue
      n++
      assert.ok(max(r.feet.map((f) => f.low)) < 110, `出招第 ${n} 格蹄離地 ${max(r.feet.map((f) => f.low)).toFixed(0)} 毫米`)
    }
    assert.equal(n, 6)
  }))
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)) * 57.3
for (const [sp, mv] of [['wolf', 'wolf_snap'], ['boar', 'boar_charge'], ['boar', 'boar_kick'], ['deer', 'deer_kick'], ['ibex', 'ibex_butt'], ['lynx', 'tiger_swipe'], ['marsh', 'boar_spin']])
  test(`${NAME[sp]}急轉半圈馬上起手（${mv}）：頭一格頭尾和預警差不到 13 度（野豬原本 27 度）`, async () => {
    for (const turn of [2, -3])
      await scene(sp, {}, async (o) => {
        const { m, skin } = o, find = (re) => skin.skeleton.bones.find((b) => re.test(b.name)), hips = find(/^hips/i), tails = skin.skeleton.bones.filter((b) => /tail/i.test(b.name))
        let left = Math.abs(turn), w = 0, i = 0
        o.drive((q) => {
          if (++i > 60 && left > 0) {
            w = Math.max(0, w + Math.max(-34 / 60, Math.min(34 / 60, Math.min(7, Math.sqrt(1.4 * 34 * left)) - w)))
            const d = Math.min(w / 60, left)
            q.head += d * Math.sign(turn)
            left -= d
          }
          q.v1 = 0
        })
        while (left > 0.12) o.tick()
        o.drive(null)
        o.S.start(m, mv)
        o.tick()
        const at = (b) => [b.matrixWorld.elements[12], -b.matrixWorld.elements[14]], [x, y] = at(hips), dir = (b) => { const [u, v] = at(b); return Math.atan2(u - x, v - y) }
        for (const [name, off] of [['頭', wrap(dir(find(/^head/)) - m.head)], ['尾', wrap(dir(tails.at(-1)) - m.head + Math.PI)]])
          assert.ok(Math.abs(off) < 13, `轉 ${(turn * 57.3).toFixed(0)} 度，${name}偏 ${off.toFixed(0)} 度`)
      })
  })
test('沼背獸上岸途中換潮：身體跟著現在的水面升降，不一格跳過去；踩上岸後不受影響', async () => {
  const still = await marshShore('mid')
  for (const to of ['high', 'low']) {
    const rows = await marshShore('mid', undefined, (i) => (i > 20 ? to : 'mid')), sign = to === 'high' ? 1 : -1
    const off = rows.map((r, i) => r.y - still[i].y), step = (l) => max(l.slice(1).map((r, i) => Math.abs(r.y - l[i].y)))
    // 沒換潮時上岸最快一格 53 毫米
    assert.ok(step(rows) < step(still) + 15, `${to} 一格移 ${step(rows).toFixed(0)} 毫米，沒換潮時 ${step(still).toFixed(0)}`)
    assert.ok(off[20] === 0 && off[45] * sign > 60, `${to} 換潮 0.4 秒後只跟了 ${off[45].toFixed(0)} 毫米`)
    assert.ok(Math.abs(off[120]) < 5, `${to} 站定後還差 ${off[120].toFixed(0)} 毫米`)
  }
})
test('同一格連中好幾下：照方向加總，對向抵消、同向更重；剛走進近景就挨的第一下也看得到', async () => {
  const run = (hits, first = false) => scene('wolf', {}, async (o) => {
    o.drive((q) => { q.v1 = 0 })
    const chest = o.skin.skeleton.bones.find((b) => /chest|spine_04/.test(b.name)), out = []
    if (first) o.dist = 40
    for (let i = 0; i < 50; i++) o.tick()
    if (first) o.dist = 3
    // 和 combat.js 的 feelHit 同一組欄位
    for (const [ux, uy, k] of hits) {
      const c = o.c
      if (c.hitSeen === c.hitN) c.hitX = c.hitY = 0
      c.hitX = (c.hitX || 0) + ux * k
      c.hitY = (c.hitY || 0) + uy * k
      Object.assign(c, { hitN: (c.hitN || 0) + 1, hitK: k, rcX: ux, rcY: uy })
    }
    for (let i = 0; i < 20; i++) o.tick(), out.push(chest.matrixWorld.elements[12])
    return out
  })
  const none = await run([]), push = async (...a) => { const r = await run(...a); return max(r.map((x, i) => Math.abs(x - none[i]))) * 100 }
  const one = await push([[1, 0, 0.5]]), two = await push([[1, 0, 0.5], [1, 0, 0.5]]), both = await push([[1, 0, 0.5], [-1, 0, 0.5]])
  assert.ok(one > 2, `單下只推 ${one.toFixed(1)} 公分`)
  assert.ok(two > one * 1.2, `兩下同向 ${two.toFixed(1)}，單下 ${one.toFixed(1)}`)
  assert.ok(both < one * 0.35, `一左一右還推了 ${both.toFixed(1)}`)
  const base = await run([], true), late = await run([[1, 0, 0.5]], true)
  assert.ok(max(late.map((x, i) => Math.abs(x - base[i]))) * 100 > 2, '剛走近的第一下沒有反應')
})
test('出現或播放中夾到一格極短的時間：模型不會飛起來或沉下去', async () => {
  for (const sp of ['ibex', 'deer', 'wolf', 'boar', 'lynx', 'marsh']) for (const dt of [1e-4, 1e-3]) for (const at of [0, 20])
    await scene(sp, {}, async (o) => {
      o.drive((q) => { q.v1 = 1.2; q.X += (Math.sin(q.head) * 1.2) / 60; q.Y += (Math.cos(q.head) * 1.2) / 60 })
      const y = []
      for (let i = 0; i < 60; i++) {
        o.S.P.X = o.m.X
        o.S.P.Y = o.m.Y + 4
        o.S.tick(i === at ? dt : 1 / 60)
        if (i >= at) y.push(o.m.g.children[0].position.y)
      }
      assert.ok(max(y) - Math.min(...y) < 0.3, `${sp} ${dt} 秒那一格之後高度差 ${(max(y) - Math.min(...y)).toFixed(2)} 公尺`)
    })
})

test('沼背獸 20 Hz 急停轉身，限角後右前掌仍離地，腿骨不超過 35 度', async () => {
  await scene('marsh', { hz: 20 }, async o => {
    o.drive(roam('marsh'))
    for (let i = 0; i < 81; i++) o.tick()
    const frame = o.tick()
    assert.ok(frame.feet[1].low > 0, '右前掌最低點 mm ' + frame.feet[1].low)
    assert.ok(frame.turn < 35, '轉角 ' + frame.turn)
  })
})

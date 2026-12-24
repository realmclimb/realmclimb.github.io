import test from 'node:test'
import assert from 'node:assert/strict'
import { stage, probe, THREE } from './stage.mjs'

test('貼身退步第 35～55 格，後掌接地滑移累計不超過兩公分', async () => {
  const S = await stage({ fight: true, separation: true })
  // 啟動遊戲的首領近景骨架及掌墊鎖定，首格後才取修正過的蒙皮權重。
  const scene = new THREE.Scene(), wildlife = S.env.motion.wildlife, show = wildlife.show
  const fx = { scene: () => scene, rich: () => true, surface: () => 'grass' }
  wildlife.show = (...args) => show(...args, fx)
  for (const a of [Math.PI, Math.PI / 2, -Math.PI / 2, 2.5, -2.5]) {
    const m = await S.spawn('lynx')
    Object.assign(m.cb, { cd: 0, agg: true, st: 'chase', introT: 0, closeT: .8 })
    let reader, contacts = 0
    const slip = [0, 0]
    for (let i = 1; i <= 55; i++) {
      Object.assign(S.P, { X: m.X + Math.sin(a) * 1.3, Y: m.Y + Math.cos(a) * 1.3, onG: true })
      S.tick(1 / 60)
      reader ??= probe(m)
      const frame = reader.read()
      if (i < 35) continue
      assert.ok(m.cb.give > 0)
      if (Math.min(...frame.feet.slice(2)) < .025) contacts++
      for (let j = 0; j < 2; j++) slip[j] += frame.slide[j + 2]
    }
    assert.ok(contacts >= 5, '缺少接地樣本')
    console.log(a, '接地格', contacts, '後掌累計公分', slip.map(x => (100 * x).toFixed(3)))
    assert.ok(Math.max(...slip) <= .02)
  }
})

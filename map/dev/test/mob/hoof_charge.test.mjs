// 正式的選定招式、位移、擊中和蒙皮。重播條件和 hoof_record 相同，不讀回烘焙工具的成績。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { stage, probe } from './stage.mjs'
import clips from '../../animation/hoof_clips.mjs'

for (const sp of ['deer', 'ibex']) {
  const deer = sp === 'deer'
  test(sp + ' ‧ 四蹄衝刺首尾接合，相位落點完整', () => {
    const d = clips[sp],
      n = 7 + (d.bones.length - d.fixed.length) * 4
    assert.deepEqual(d.run.slice(0, n), d.run.slice(-n))
    assert.equal(d.pads.length, 4)
    assert.equal(new Set(d.contacts).size, 4)
    assert.ok(d.run.every(Number.isFinite))
  })
  for (const variant of ['hit', 'close', 'miss']) {
    test(sp + ' ‧ 60 Hz 逐擊與蹄底 ' + variant, async (t) => {
      let seed = 44
      t.mock.method(Math, 'random', () => (seed = (seed * 16807) % 2147483647) / 2147483647)
      const S = await stage(),
        m = await S.spawn(sp),
        c = m.cb,
        p = probe(m)
      const aim = (d) => {
        S.P.X = m.X + Math.sin(m.head) * d
        S.P.Y = m.Y + Math.cos(m.head) * d
      }
      const hits = []
      let i = 0
      function step() {
        S.tick(1 / 60)
        if (S.hits.length > hits.length) hits.push(i)
        i++
        return p.read(1 / 60)
      }
      S.env.window.RC_SAFE = true
      for (let i = 0; i < 30; i++) {
        aim(5)
        step()
      }
      S.env.window.RC_SAFE = false
      for (const [mv, M] of Object.entries(c.moves)) {
        const dash = M.shape === 'line'
        Object.assign(c, { agg: true, st: 'chase', cd: 99, t: 0, show: null, flee: false })
        for (let i = 0; i < (dash ? 36 : 24); i++) {
          aim(dash ? 8 : 3.5)
          step()
        }
        aim(
          dash
            ? variant === 'miss'
              ? 15
              : variant === 'close'
                ? 4
                : deer
                  ? 7.8
                  : 10.5
            : M.behind
              ? -1.9
              : 1.95,
        )
        S.start(m, mv)
        let air = 0,
          count = 0
        const landed = new Set()
        const slide = []
        for (let j = 0; j < 240 && ['wind', 'strike', 'recover'].includes(c.st); j++) {
          const f = step()
          if (c.st === 'chase') break
          assert.ok(Math.min(...f.feet) > -0.01, mv + ' 穿地 ' + i)
          const ds = f.slip.map((x) => (x * 1000) / 60)
          slide.push(...ds)
          if (c.st !== 'strike') continue
          count += ds.length
          air = Math.min(...f.feet) > 0.025 ? air + 1 : 0
          assert.ok(air <= 10, mv + ' 持續騰空 ' + i)
          f.feet.forEach((h, k) => {
            if (h < 0.025) landed.add(k)
          })
          assert.ok(Math.max(0, ...ds) < 10, mv + ' 出手滑蹄 ' + i + ' ' + ds)
        }
        assert.equal(c.st, 'chase')
        assert.ok(count >= 4, mv + ' 沒有連續支撐')
        if (dash && variant !== 'close') assert.equal(landed.size, 4)
        slide.sort((a, b) => a - b)
        assert.ok(slide[Math.floor(slide.length * 0.95)] < 8, mv + ' 全段滑移 P95')
        Object.assign(c, { st: 'chase', t: 0, cd: 99, agg: true })
        for (let j = 0; j < 36; j++) {
          aim(7)
          step()
        }
      }
      // fdd5a74bc 的擊中幀。檢測接近中途提早停下、衝完全程仍然撲空兩條路徑。
      const expected = [deer ? 82 : 91]
      if (variant !== 'miss') expected.push(variant === 'close' ? (deer ? 230 : 257) : deer ? 243 : 278)
      assert.deepEqual(hits, expected)
    })
  }
}

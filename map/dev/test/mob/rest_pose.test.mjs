import test from 'node:test'
import assert from 'node:assert/strict'
import { stage, probe, THREE as T } from './stage.mjs'
import patches from '../../animation/belly_weights.mjs'
import { poseFinish } from '../../animation/pose_finish.mjs'

test('兩種腹側補丁只改局部四骨權重，總和仍為 255', () => {
  for (const sp of ['wolf', 'boar']) {
    const [count, b64] = patches[sp],
      bytes = Buffer.from(b64, 'base64')
    assert.equal(bytes.length % 10, 0)
    assert.ok(bytes.length > 0 && bytes.length / 10 < count / 2)
    for (let k = 0; k < bytes.length; k += 10) {
      assert.ok(bytes.readUInt16LE(k) < count)
      assert.equal(
        bytes.subarray(k + 6, k + 10).reduce((a, b) => a + b, 0),
        255,
      )
    }
  }
})

test('實際短停與長停在近地處嗅聞，姿勢層不移動腳掌', async () => {
  const S = await stage()
  S.env.window.RC_SAFE = true
  for (const sp of ['wolf', 'boar'])
    for (const duration of [0.8, 2.6]) {
      const m = await S.spawn(sp),
        p = probe(m)
      m.restFor = m.t = duration
      m.restSide = 1
      S.P.X = m.X
      S.P.Y = m.Y + 10
      const id = p.names.reduce(
        (k, n, i) =>
          /head|neck|jaw/.test(n) &&
          p.skin.geometry.attributes.position.getZ(i) > p.skin.geometry.attributes.position.getZ(k)
            ? i
            : k,
        0,
      )
      const toes = ['frontToeL', 'frontToeR', 'rearToeL', 'rearToeR'].map((n) => p.bone(n))
      const fx = poseFinish(T, m, p.skin)
      let low = 10,
        high = 0,
        error = 0
      for (let f = 0; f < duration * 60 - 1; f++) {
        S.stepMobs(1 / 60)
        m.g.updateMatrixWorld(true)
        const points = toes.map((b) => b.getWorldPosition(new T.Vector3()))
        fx.show(1 / 60, f, 1, S.ground)
        m.g.updateMatrixWorld(true)
        const y = p.vertex(id).y
        low = Math.min(low, y)
        if (f > duration * 60 * 0.55 && f < duration * 60 * 0.72) high = Math.max(high, y)
        // 比較同一格的姿勢前後，排除底層呼吸與落腳控制器的移動。
        toes.forEach(
          (b, i) => (error = Math.max(error, b.getWorldPosition(new T.Vector3()).distanceTo(points[i]))),
        )
        fx.restore()
      }
      console.log(sp, duration, low, high, error)
      assert.ok(low > 0.03 && low < 0.08, sp + ' ' + low)
      assert.ok(high > low + 0.05)
      assert.ok(error < 0.005, sp + ' ' + error)
    }
})

test('灰狼失衡的胸廓轉向不傳給伸直的肘，下一格肩胛位置還原', async () => {
  const S = await stage(),
    m = await S.spawn('wolf'),
    p = probe(m),
    fx = poseFinish(T, m, p.skin)
  S.P.X = m.X
  S.P.Y = m.Y + 10
  S.env.window.RC_SAFE = true
  for (let f = 0; f < 10; f++) S.tick()
  S.env.motion.wildlife.restore()
  S.mobStagger(m, 0.65)
  const arms = ['frontLwrR', 'frontLwrL', 'frontToeR', 'frontToeL'].map((n) => p.bone(n))
  const clav = p.bone('clavicleL')
  let moved = 0
  for (let f = 0; f < 36; f++) {
    S.stepMobs(1 / 60)
    const position = clav.position.clone()
    const points = arms.map((b) => b.getWorldPosition(new T.Vector3()))
    fx.show(1 / 60, f, 1, S.ground)
    moved = Math.max(moved, position.distanceTo(clav.position))
    arms.forEach((b, i) => assert.ok(b.getWorldPosition(new T.Vector3()).distanceTo(points[i]) < 0.001))
    fx.restore()
    assert.ok(clav.position.equals(position))
  }
  assert.ok(moved > 0.0001)
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { stage, THREE as T } from './stage.mjs'
import { bossPresence } from '../../animation/boss_presence.mjs'
import { bossMotion, prepareShore } from '../../animation/boss_motion.mjs'
import data from '../../animation/lynx_sculpt.mjs'

test('顯示層不改共享骨架、材質權重、移動或戰鬥時鐘，離開可見範圍會重置', async () => {
  const S = await stage(),
    m = await S.spawn('lynx'),
    c = m.cb
  const scene = new T.Scene(),
    p = { X: m.X, Y: m.Y },
    fx = bossPresence(T, { scene: () => scene, rich: () => true, surface: () => 'grass' })
  const mesh = m.g.getObjectByProperty('isSkinnedMesh', true)
  const { bones } = mesh.skeleton,
    geo = mesh.geometry
  const original = bones.map((b) => b.quaternion.clone())
  assert.equal(bossMotion(T, { sp: 'wolf' }, mesh), null)
  assert.equal(bossMotion(T, { sp: 'marsh' }, mesh), null)
  assert.equal(bossMotion(T, m, null), null)
  Object.assign(c, { st: 'roam', introT: 0 })
  m.g.visible = true
  m.hide = false
  const pos = m.g.position.clone(),
    clock = [m.X, m.Y, m.y, m.head, c.t, c.hp]
  for (let j = 0; j < 170; j++) {
    const hidden = j >= 80 && j < 85
    p.X = m.X + (hidden ? 62 : 1)
    fx.show(m, p, 1 / 60, () => 0)
    assert.equal(mesh.geometry === geo, hidden)
    assert.ok(Number.isFinite(m.g.position.y))
    if (!j) {
      const w = mesh.geometry.attributes.skinWeight.array
      for (let i = 0; i < w.length; i += 4)
        assert.ok(Math.abs(w[i] + w[i + 1] + w[i + 2] + w[i + 3] - 1) < 1e-5)
      assert.notEqual(w, geo.attributes.skinWeight.array)
      assert.deepEqual(
        bones.map((b) => b.name),
        data.names,
      )
    }
    if (j === 75) assert.ok(bones.some((b, i) => b.quaternion.angleTo(original[i]) > 0.01))
    fx.restore()
    assert.equal(mesh.geometry, geo)
    assert.ok(m.g.position.equals(pos))
    assert.deepEqual([m.X, m.Y, m.y, m.head, c.t, c.hp], clock)
    bones.forEach((b, i) => assert.ok(b.quaternion.equals(original[i])))
  }
})

test('建立顯示幾何不抽走 AI 亂數，保留獨立的渲染識別', async () => {
  const S = await stage(),
    m = await S.spawn('lynx')
  const mesh = m.g.getObjectByProperty('isSkinnedMesh', true)
  const original = mesh.geometry,
    rand = Math.random
  let n = 0
  try {
    Math.random = () => {
      n++
      return 0.5
    }
    const p = bossMotion(T, m, mesh)
    p.show(1 / 60, () => 0)
    assert.equal(n, 0)
    assert.notEqual(mesh.geometry.id, original.id)
    assert.notEqual(mesh.geometry.uuid, original.uuid)
    assert.equal(mesh.geometry.index, original.index)
    assert.ok(mesh.geometry.isBufferGeometry)
    p.restore()
    assert.equal(mesh.geometry, original)
  } finally {
    Math.random = rand
  }
})

test('沼背獸只改出水分身的局部旋轉。重看不重複疊加，原時間軸、根位移、首尾鍵保留', () => {
  const times = [0, 0.5, 1, 1.5, 2]
  const rot = new T.QuaternionKeyframeTrack(
    'neck1.quaternion',
    times,
    times.flatMap(() => [0, 0, 0, 1]),
  )
  const root = new T.VectorKeyframeTrack(
    'root.position',
    times,
    times.flatMap((x) => [0, x, 0]),
  )
  const clip = new T.AnimationClip('marsh_emerge', 2, [rot, root])
  const original = clip.clone()
  const m = { marsh: { acts: { emerge: { getClip: () => clip } } } }
  prepareShore(T, {})
  prepareShore(T, m)
  assert.equal(rot.times.length, 121)
  assert.equal(rot.times[0], 0)
  assert.equal(rot.times.at(-1), 2)
  assert.equal(clip.duration, 2)
  assert.deepEqual(root.times, original.tracks[1].times)
  assert.deepEqual(rot.values.slice(0, 4), original.tracks[0].values.slice(0, 4))
  assert.deepEqual(rot.values.slice(-4), original.tracks[0].values.slice(-4))
  assert.ok(rot.values.some((v, i) => i % 4 !== 3 && Math.abs(v) > 0.02))
  assert.deepEqual(root.values, original.tracks[1].values)
  const changed = rot.values.slice()
  prepareShore(T, m)
  assert.deepEqual(rot.values, changed)
})

test('出水換潮位從原鍵重算，三個末格都有自己的坡面支撐', () => {
  const track = new T.QuaternionKeyframeTrack(
    'hips.quaternion',
    [0, 1, 2],
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1],
  )
  const clip = new T.AnimationClip('marsh_emerge', 2, [track])
  const m = { marsh: { acts: { emerge: { getClip: () => clip } } } }
  function final(tide) {
    prepareShore(T, m, tide)
    assert.ok(track.values.every(Number.isFinite))
    assert.deepEqual(Array.from(track.values.slice(0, 4)), [0, 0, 0, 1])
    return track.values.slice(-4)
  }
  const low = final('low'),
    mid = final('mid'),
    high = final('high')
  assert.notDeepEqual(low, mid)
  assert.notDeepEqual(mid, high)
  assert.deepEqual(final('low'), low)
})

test('急退為左右對角換步，保持骨長，撤回後不留髖偏移', async () => {
  const S = await stage()
  const m = await S.spawn('lynx')
  const mesh = m.g.getObjectByProperty('isSkinnedMesh', true)
  const bones = mesh.skeleton.bones
  const orig = bones.map((b) => [b.position.clone(), b.quaternion.clone()])
  const fx = bossMotion(T, m, mesh)
  m.head = 0
  Object.assign(m.cb, { st: 'chase', introT: 0 })
  const pads = ['frontToeL', 'frontToeR', 'rearToeL', 'rearToeR'].map((n) => bones.find((b) => b.name === n))
  const vec = new T.Vector3()
  let left = 0,
    right = 0
  for (let i = 0; i < 52; i++) {
    m.Y -= 0.26
    const pos = m.g.position.clone()
    fx.show(1 / 60, () => 0)
    if (i >= 8) {
      const [a, b, c, d] = pads.map((t) => t.getWorldPosition(vec).y)
      if (a + 0.09 < b && d + 0.09 < c) left++
      if (b + 0.09 < a && c + 0.09 < d) right++
    }
    fx.restore()
    m.g.position.copy(pos)
    bones.forEach((b, k) => {
      assert.ok(b.position.equals(orig[k][0]))
      assert.ok(b.quaternion.equals(orig[k][1]))
    })
  }
  assert.ok(left >= 7 && right >= 7, JSON.stringify({ left, right }))
})

test('低潮分步只改內部取樣，切回中潮與高潮不殘留後足鍵', () => {
  const names = ['rearFootR', 'frontLwrL', 'rearHorselinkR', 'tail1']
  function build() {
    const tracks = names.map(
      (n) =>
        new T.QuaternionKeyframeTrack(n + '.quaternion', [0, 1, 2], [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]),
    )
    const clip = new T.AnimationClip('marsh_emerge', 2, tracks)
    return { tracks, marsh: { acts: { emerge: { getClip: () => clip } } } }
  }
  const changed = build()
  for (const tide of ['low', 'mid', 'low', 'high', 'low']) {
    const clean = build()
    prepareShore(T, clean, tide)
    prepareShore(T, changed, tide)
    for (const [i, t] of changed.tracks.entries()) {
      assert.deepEqual(t.times, clean.tracks[i].times)
      assert.deepEqual(t.values, clean.tracks[i].values)
      if (tide === 'low') {
        assert.equal(t.times.length, 121)
        for (let k = 0; k <= 120; k++)
          assert.ok(Math.abs(new T.Quaternion().fromArray(t.values, k * 4).length() - 1) < 1e-5)
      }
    }
    const ankle = changed.tracks[0]
    if (tide === 'low') {
      assert.deepEqual([...ankle.values.slice(0, 4)], [0, 0, 0, 1])
      assert.deepEqual([...ankle.values.slice(-4)], [0, 0, 0, 1])
      assert.ok(ankle.values.some((x, k) => k % 4 === 0 && Math.abs(x) > 0.02))
    } else assert.equal(ankle.times.length, 3)
  }
})

test('低潮曲線守角加速度上限，出水分身複製失敗仍須還原本體幾何', async () => {
  const { default: d } = await import('../../animation/marsh_sculpt.mjs')
  const tracks = Object.keys(d.shallow).map(
    (n) => new T.QuaternionKeyframeTrack(n + '.quaternion', [0, 1, 2], [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1]),
  )
  const clip = new T.AnimationClip('marsh_emerge', 2, tracks)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(new Float32Array(3 * d.count), 3))
  geo.setAttribute('skinIndex', new T.BufferAttribute(new Uint16Array(4 * d.count), 4))
  geo.setAttribute('skinWeight', new T.BufferAttribute(new Float32Array(4 * d.count), 4))
  const mesh = { geometry: geo, skeleton: { bones: d.names.map((name) => ({ name })) } }
  const m = { g: { getObjectByProperty: () => mesh }, marsh: { acts: { emerge: { getClip: () => clip } } } }
  let view
  assert.throws(
    () =>
      prepareShore(T, m, 'low', () => {
        view = mesh.geometry
        throw new Error('停止複製')
      }),
    /停止複製/,
  )
  assert.notEqual(view, geo)
  assert.equal(mesh.geometry, geo)
  assert.equal(
    prepareShore(T, m, 'low', () => mesh.geometry),
    view,
  )
  assert.equal(mesh.geometry, geo)
  const a = new T.Quaternion(),
    b = new T.Quaternion(),
    c = new T.Quaternion()
  for (const track of tracks) {
    for (let i = 1; i < 120; i++) {
      a.fromArray(track.values, (i - 1) * 4).normalize()
      b.fromArray(track.values, i * 4).normalize()
      c.fromArray(track.values, (i + 1) * 4).normalize()
      const jump = (2 * a.slerp(c, 0.5).angleTo(b) * 60 * 180) / Math.PI
      assert.ok(jump < 150, track.name + ' ' + jump)
    }
  }
})

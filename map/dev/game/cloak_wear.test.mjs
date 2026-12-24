import test from 'node:test'
import assert from 'node:assert/strict'
import { remapJoints, bodyMesh, createCloakWear } from './cloak_wear.mjs'

test('披肩骨名換成主角骨架索引，找不到的退回 Spine2', () => {
  const bones = ['mixamorigHips', 'mixamorigSpine', 'mixamorigSpine2', 'mixamorigLeftArm'].map((name) => ({ name }))
  assert.deepEqual(remapJoints(['mixamorigLeftArm', 'mixamorigSpine', 'mixamorigNope'], bones), [3, 1, 2])
})

test('身體 mesh 取骨頭 50 根以上、頂點最多的蒙皮 mesh（不會抓到頭髮或劍）', () => {
  const mk = (n, bones, skinned = true) => ({ isSkinnedMesh: skinned, skeleton: { bones: Array(bones) }, geometry: { attributes: { position: { count: n } } } })
  const hair = mk(30000, 3), body = mk(19530, 66), sword = mk(500, 0, false)
  const root = { traverse: (fn) => [hair, body, sword].forEach(fn) }
  assert.equal(bodyMesh(root), body)
  assert.equal(bodyMesh(null), null)
})

test('換角取消尚未完成的披肩載入，重複同步與移除不重複釋放', async () => {
  let resolve, disposed = 0, detached = 0
  const loader = class { load(url, ok) { resolve = ok } }
  const wear = createCloakWear({ GLTFLoader: loader }, 'cloak.glb')
  const root = { userData: {}, traverse: () => assert.fail('舊角色不應再找骨架') }
  wear.apply(root, 'f', true)
  wear.apply(root, 'f', false)
  resolve({})
  await wear.load()
  assert.equal(root.userData.cloakWant, null)
  assert.equal(wear.worn(root), false)

  const mesh = { parent: { remove() { detached++ } }, geometry: { dispose() { disposed++ } } }
  const original = {}, hair = { geometry: {} }
  let released = 0
  root.userData.cloak = { mesh, sex: 'f', hair, original, bent: { dispose() { released++ } } }
  wear.apply(root, 'f', true, hair)
  assert.equal(released, 0)
  wear.apply(root, 'f', false)
  wear.apply(root, 'f', false)
  assert.equal(hair.geometry, original)
  assert.deepEqual([detached, disposed, released], [1, 1, 1])
})

test('滿街披肩：每幀最多重算兩件，最近的一件每幀都算，其他輪得到，太遠的只算第一次', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('./cloak_wear.mjs', import.meta.url), 'utf8')
  const body = src.slice(src.indexOf('  // 要重算的回傳離鏡頭多遠'), src.indexOf('  function correction('))
  const V = class { constructor(d = 0) { this.d = d } setFromMatrixPosition(m) { this.d = m.d; return this } distanceTo(o) { return Math.abs(this.d - o.d) } }
  const actors = new Set(), runs = new Map()
  const render = new Function('actors', 'sphere', 'frustum', 'clip', 'eye', 'let turn=0;\n' + body.replace(/let clip.*\n/, '') + '\nreturn render')(
    actors, { center: new V(), radius: 0 }, { setFromProjectionMatrix() {}, intersectsSphere: () => true }, { multiplyMatrices() {} }, new V())
  const scene = {}
  for (const d of [4, 7, 9, 12, 30, 60]) {
    const root = { userData: { cloak: { mesh: { matrixWorld: { d }, parent: scene, visible: true }, fit: () => runs.set(d, (runs.get(d) || 0) + 1) } } }
    actors.add(root)
  }
  for (let i = 0; i < 60; i++) {
    const before = [...runs.values()].reduce((a, b) => a + b, 0)
    render(null, scene, { matrixWorld: { d: 0 } })
    assert.ok([...runs.values()].reduce((a, b) => a + b, 0) - before <= 2)
  }
  assert.equal(runs.get(4), 60)
  for (const d of [7, 9, 12]) assert.ok(runs.get(d) >= 15)
  for (const d of [30, 60]) assert.equal(runs.get(d), 1)
})

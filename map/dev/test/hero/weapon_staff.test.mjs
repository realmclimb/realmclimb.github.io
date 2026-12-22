import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { spells } from '../../arsenal19/spells.mjs'
import { crown, STAFF } from '../../animation/weapon_staff.mjs'

const T = createRequire(import.meta.url)(process.env.THREE || 'three')
const V = () => new T.Vector3()
function stage() {
  const scene = new T.Scene(),
    hero = new T.Group(),
    staff = new T.Group(),
    axis = V().set(0, 1, 0)
  hero.position.set(4, 1, 7)
  hero.rotation.y = 0.37
  scene.add(hero)
  const original = globalThis.document
  try {
    globalThis.document = {
      createElement: () => ({
        getContext: () => ({ createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} }),
      }),
    }
    const cast = spells(T, hero)
    return { hero, staff, axis, cast, orb: scene.children[1], ring: scene.children[2] }
  } finally {
    if (original === undefined) delete globalThis.document
    else globalThis.document = original
  }
}
for (const [id, at] of [
  ['st-fire', 0.64],
  ['st-bolt', 0.52],
  ['st-wave', 0.53],
]) {
  test(id + ' 發射與收杖分離，施法後轉身、移動或跳格不會拖著光球或震波', () => {
    const { hero, staff, axis, cast, orb, ring } = stage()
    const wave = id === 'st-wave'
    const direction = V().set(0, 0, 1).applyQuaternion(hero.quaternion)
    cast({ id, u: at - 0.04 }, staff, axis)
    staff.position.set(0.25, 1.1, 0.6)
    cast({ id, u: at }, staff, axis)
    const start = orb.getWorldPosition(V())
    const target = wave
      ? hero.position.clone().add(V().set(0, 0.039, 0))
      : hero.localToWorld(staff.position.clone().addScaledVector(axis, STAFF.crystal))
    assert.ok(start.distanceTo(target) < 1e-6)
    for (const t of [0.01, 0.043, 0.112, 0.18, 0.26, 0.31]) {
      staff.position.add(V().set(0.196, -0.378, -0.02))
      hero.position.x += 0.4
      hero.rotation.y += 0.5
      axis.set(1, 0, 0)
      cast({ id, u: at + t }, staff, axis)
      const expected = start.clone().addScaledVector(direction, wave ? 0 : 8.2 * t)
      assert.ok(orb.getWorldPosition(V()).distanceTo(expected) < 1e-6)
      if (wave) assert.ok(ring.getWorldPosition(V()).distanceTo(start) < 1e-6)
    }
    cast({ id, u: at - 0.1 }, staff, axis)
    cast({ id, u: at + 0.012 }, staff, axis)
    assert.ok(orb.getWorldPosition(V()).distanceTo(start) > 0.5)
  })
}
test('原 ST1 加上切面晶石與四爪後全長 1.37 m，無光源與自發光', () => {
  const src = JSON.parse(readFileSync(new URL('../../weapons/m/ST1.json', import.meta.url)))
  const bin = Buffer.from(src.buffers[0].uri.split(',')[1], 'base64')
  const geom = new T.BufferGeometry()
  const pos = src.accessors[0],
    index = src.accessors[3]
  const xyz = new T.Float32BufferAttribute(new Float32Array(pos.count * 3), 3)
  for (let i = 0; i < pos.count; i++) {
    const off = 8 * i
    xyz.setXYZ(i, bin.readInt16LE(off), bin.readInt16LE(off + 2), bin.readInt16LE(off + 4))
  }
  geom.setAttribute('position', xyz)
  const offset = src.bufferViews[index.bufferView].byteOffset + (index.byteOffset || 0)
  geom.setIndex(Array.from({ length: index.count }, (_, i) => bin.readUInt16LE(offset + 2 * i)))
  const mesh = new T.Mesh(geom),
    socket = new T.Group()
  const factor = 1.2 / 1.9
  mesh.scale.fromArray(src.nodes[0].scale).multiplyScalar(factor)
  mesh.position
    .fromArray(src.nodes[0].translation)
    .add(V().set(0.002, 0.054, 0.018))
    .multiplyScalar(factor)
  socket.add(mesh)
  crown(T, socket, mesh)
  const bounds = new T.Box3().setFromObject(socket)
  assert.ok(Math.abs(bounds.getSize(V()).y - STAFF.length) < 0.001)
  assert.ok(socket.getObjectByName('talons') && socket.getObjectByName('cut-crystal'))
  socket.traverse((o) => {
    assert.ok(!o.isLight && !o.material?.emissive?.getHex())
  })
})

test('實機火球沿用 PROJ，發射後不再讀取施法者與杖頭', () => {
  const src = readFileSync(new URL('../../combat/combat.js', import.meta.url), 'utf8')
  const fns = src.slice(src.indexOf('const PROJ=[];'), src.indexOf('function explode('))
  const shots = [],
    fx = {
      magic: {
        fly(q) {
          shots.push([q.x, q.y, q.h])
        },
      },
    }
  const P = { X: 250, Y: 385, head: 0.72 },
    CB = { weaponFX: new T.Object3D() }
  const launch = Function('P', 'CB', 'gridH', 'cbEnemies', 'skillFX', 'townGap', fns + ';return {proj,stepProj}')
  const game = launch(
    P,
    CB,
    () => 0,
    () => [],
    fx,
    () => 1e3,
  )
  const angle = P.head,
    startX = P.X,
    startY = P.Y
  game.proj('fire', P.X, P.Y, 1.2, P.head, { speed: 20, range: 22 })
  let elapsed = 0
  for (const dt of [1 / 60, 1 / 60, 0, 0.07, 0.15, 0.3]) {
    elapsed += dt
    P.X -= 0.3
    P.Y += 0.8
    P.head += 0.6
    CB.weaponFX.position.set(12 * elapsed, 8, 0)
    game.stepProj(dt)
    const [x, y, h] = shots.at(-1)
    assert.ok(
      Math.hypot(x - startX - Math.sin(angle) * elapsed * 20, y - startY - Math.cos(angle) * elapsed * 20) <
        1e-6,
    )
    assert.equal(h, 1.2)
  }
})

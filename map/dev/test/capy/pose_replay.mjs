import assert from 'node:assert/strict'
import { T, scene, g, clips } from './fixture.mjs'
import { capyMotion } from '../../game/capy_motion.mjs'
import { stretchGuard } from './stretch.mjs'
import { readFileSync } from 'node:fs'
const frames = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const floor = (x, z) => -Math.min(0.95, Math.max(0, (-z - 2) * 0.53))
const times = []
const herd = frames[0].mobs.map(() => {
  const a = new T.Group()
  a.add(T.SkeletonUtils.clone(scene))
  a.scale.setScalar((g.scale.x * 1.7) / 1.15)
  const rig = capyMotion(T, a, clips)
  return { a, rig, guard: stretchGuard(T, a.getObjectByProperty('isSkinnedMesh', true), a.scale.x) }
})
for (const [k, { mobs }] of frames.entries()) {
  const t = performance.now()
  for (const [i, [x, y, h, phase, time, mv]] of mobs.entries()) {
    const { a, rig } = herd[i]
    a.position.set(x, floor(x, -y), -y)
    a.rotation.y = Math.PI - h
    rig.drive(1 / 30, floor, (phase === 'rest' || phase === 'delay') && a.position.y === 0, 0, {
      phase,
      st: phase,
      t: time,
      mv,
    })
  }
  times.push(performance.now() - t)
  for (const { guard } of herd) guard.sample(k)
}
times.sort((a, b) => a - b)
console.log(
  '4 rigs',
  times.reduce((a, b) => a + b) / times.length,
  times[Math.floor(0.95 * times.length)],
  times.at(-1),
)
for (const { guard } of herd) console.log(guard.max, guard.where)

for (const { guard } of herd) assert(guard.max <= 1.6, '群體過岸拉伸')

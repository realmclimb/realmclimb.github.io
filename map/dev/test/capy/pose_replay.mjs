import assert from 'node:assert/strict'
import { T, scene, g, clips } from './fixture.mjs'
import { execFileSync } from 'node:child_process'
import { ease } from '../../animation/timing.mjs'
const baseline = process.argv.includes('--old')
const file = new URL('../../game/capy_motion.mjs', import.meta.url)
let source = baseline
  ? execFileSync('git', ['show', 'd7e16853:map/dev/game/capy_motion.mjs'], { encoding: 'utf8' })
  : readFileSync(file, 'utf8')
const stats = { feet: [], skin: [], extra: [] }
let frame
function instrument(key, code) {
  assert(source.includes(key), key)
  source = source.replace(key, code + key)
}
instrument('for (const leg of legs)', 'const startFeet=performance.now();')
instrument(
  'const points = settle',
  'measure("feet",performance.now()-startFeet);const startSkin=performance.now();',
)
instrument('if (dead) topple', 'measure("skin",performance.now()-startSkin);')
instrument('for (let pass = 0; pass < passes; pass++)', 'let late;')
if (baseline) {
  instrument('let peak = 1,', 'if(pass===120)late=performance.now();')
  instrument('if (!dirty[i] && !changed[i])', 'if(!i&&late)measure("extra",performance.now()-late);')
} else {
  instrument('let written = 0', 'if(pass===120)late=performance.now();')
  instrument('  }\n  function write(', 'if(late)measure("extra",performance.now()-late);')
}
const capyMotion = Function(
  'ease',
  'measure',
  source.replace(/^import .*$/gm, '').replaceAll('export ', '') + ';return capyMotion',
)(ease, (key, v) => (frame[key] += v))

import { stretchGuard } from './stretch.mjs'
import { readFileSync } from 'node:fs'
const frames = JSON.parse(readFileSync(process.argv[2], 'utf8'))
const gentle = frames[0].terrain === 'river'
const floor = (x, z) => -Math.min(0.95, Math.max(0, (-z - (gentle ? 1.45 : 2)) * (gentle ? 0.36 : 0.53)))
const times = []
const herd = frames[0].mobs.map(() => {
  const a = new T.Group()
  a.add(T.SkeletonUtils.clone(scene))
  a.scale.setScalar((g.scale.x * 1.7) / 1.15)
  const rig = capyMotion(T, a, clips)
  return { a, rig, guard: stretchGuard(T, a.getObjectByProperty('isSkinnedMesh', true), a.scale.x) }
})
if (process.argv.includes('--place')) {
  const started = performance.now()
  for (const [i, { a, rig }] of herd.entries()) {
    frame = { feet: 0, skin: 0, extra: 0 }
    const [x, y, h] = frames[0].mobs[i]
    a.position.set(x, floor(x, -y), -y)
    a.rotation.y = Math.PI - h
    rig.place(floor, 0)
  }
  console.log('載入落腳四隻合計', performance.now() - started)
}
if (process.argv.includes('--warm')) {
  for (let k = 0; k < 120; k++) {
    frame = { feet: 0, skin: 0, extra: 0 }
    for (const { rig } of herd) rig.update(1 / 30, floor, true, 0)
  }
  for (const { a, rig } of herd) {
    a.position.z = 10
    rig.update(0.16, floor, false, 0)
  }
}
// 可用 node --expose-gc 排除載入四份模型和建表的暫存，計時期間不手動回收。
globalThis.gc?.()
for (const [k, { mobs }] of frames.entries()) {
  frame = { feet: 0, skin: 0, extra: 0 }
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
  frame.skin -= frame.extra
  for (const key in frame) stats[key].push(frame[key])
  for (const { guard } of herd) guard.sample(k)
}
for (const [key, a] of Object.entries(stats))
  if (a.length) {
    a.sort((a, b) => a - b)
    console.log(
      key,
      ...[a.reduce((s, v) => s + v) / a.length, a[Math.floor(0.95 * a.length)], a.at(-1)].map((v) =>
        v.toFixed(3),
      ),
    )
  }
console.log('最慢格', times.indexOf(Math.max(...times)))
times.sort((a, b) => a - b)
console.log(
  '4 rigs',
  times.reduce((a, b) => a + b) / times.length,
  times[Math.floor(0.95 * times.length)],
  times.at(-1),
)
for (const { guard } of herd) console.log(guard.max, guard.where)

for (const { guard } of herd) assert(guard.max <= 1.6, '群體過岸拉伸')

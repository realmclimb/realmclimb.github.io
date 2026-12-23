// 每招各跑完整攻擊與三段中斷。重用 capture 的真模型、命中紀錄與升級後的動作播放器。
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import fs from 'node:fs'
const src = new URL('../../../lab/boss_motion/capture.mjs', import.meta.url)
const file = readFileSync(src, 'utf8')
const part = file.indexOf('if (pressure) {')
if (part < 0) throw Error('找不到擷取入口')
let setup = file
  .slice(0, part)
  .replace(
    "'../../animation/motion_v2.mjs'",
    JSON.stringify(new URL('../../animation/motion_v2.mjs', src).href),
  )
const play = `
let scenario = ''
const tick = () => {
  S.tick(dt)
  if (!Number.isFinite(m.g.position.y))
    throw Error(
      [rows.length, m.X, m.Y, m.y, m.head, c.lift].join(',') +
        '非有限高度 ' +
        scenario +
        ' ' +
        c.st +
        ' ' +
        c.anim,
    )
  record(scenario + '|' + c.st)
}
function idle(n) {
  m.hx = m.X
  m.hy = m.Y
  c.leash = c.returning = c.gated = false

  S.env.window.RC_SAFE = true
  Object.assign(c, { agg: false, st: 'roam', cd: 99, show: null })

  for (let i = 0; i < n; i++) {
    aim(9)
    tick()
  }
}
function chase(n) {
  S.env.window.RC_SAFE = false
  Object.assign(c, { agg: true, st: 'chase', cd: 99, show: null })
  for (let i = 0; i < n; i++) {
    aim(6)
    tick()
  }
}
function stun(duration) {
  S.mobStagger(m, duration)
  for (let i = 0; i < 70 && c.st === 'stag'; i++) {
    aim(5)
    tick()
  }
  chase(24)
}
Object.assign(c, { noRespawn: true, introT: cat ? 2.9 : 1.6, show: cat ? 'roar' : null, showT: 0, cd: 99 })
m.restFor = m.t = 999
for (let i = 0; i < (cat ? 174 : 96); i++) {
  aim(9)
  S.tick(dt)
  m.g.updateMatrixWorld(true)
  if (!Number.isFinite(m.g.position.y)) throw Error('intro' + i)
}
scenario = 'idle'
idle(40)
stun(0.2)
idle(24)
chase(28)
stun(0.65)
for (const direct of [false, true]) {
  if (direct) {
    scenario = 'idle_alt'
    idle(40)
    stun(0.65)
    idle(24)
    chase(28)
    stun(0.2)
  }
  for (const [name, M] of Object.entries(c.moves)) {
    for (const at of ['full', 'wind', 'strike', 'recover']) {
      scenario = name + '_' + at + (direct ? '_direct' : '')
      idle(24)
      if (!direct) chase(34)
      else S.env.window.RC_SAFE = false
      aim(M.shape === 'leap' ? 9 : M.shape === 'line' ? 5 : 3.1, M.behind ? Math.PI : 0)
      S.start(m, name)
      for (let i = 0; i < 220 && ['wind', 'strike', 'recover'].includes(c.st); i++) {
        if (c.st === at && c.t >= M[at] * 0.45) break
        tick()
      }
      if (at === 'full') chase(22)
      else stun((at === 'strike') !== direct ? 0.65 : 0.2)
    }
  }
}
fs.closeSync(fd)
fs.writeFileSync(out + '.jsn', JSON.stringify(rows))
fs.writeFileSync(out + '.logic', JSON.stringify(logic))
`
const run = Object.getPrototypeOf(async () => {}).constructor
await new run('fs', 'resolve', setup.replace(/^import .*$/gm, '') + play)(fs, resolve)

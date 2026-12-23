// 走過實測低潮岸坡，沿等深線轉彎後再上岸。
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
setup = setup
  .replace('const floor = () => 0', '')
  .replace(
    'const S = await stage({',
    `
const terrain = JSON.parse(text('dev/test/perf/marsh_ground.json'))
const water=terrain.site[0][1]
const floor=(x,z)=>{
  const a=terrain.banks,X=(x-65)/2.5,Y=(-z-112.5)/2.5
  const u=Math.floor(X),v=Math.floor(Y),s=X-u,t=Y-v
  if(!a[v]||!a[v+1]||u<0||u>=a[0].length-1)return 0
  return s+t<=1?(1-s-t)*a[v][u]+s*a[v][u+1]+t*a[v+1][u]:(s+t-1)*a[v+1][u+1]+(1-t)*a[v][u+1]+(1-s)*a[v+1][u]
}
fx.surface=(x,z,h)=>h<=water?'water':'mud'

const S = await stage({ground:floor,`,
  )
  .replace('gridH: floor', 'gridH: (x,y)=>floor(x-600,550-y)')
  .replace('waterAt: () => -100', 'waterAt: () => water')
const play = `
Object.assign(c, { agg: true, st: 'chase', cd: 99, introT: 0 })
Object.assign(m, { X: 672.65, Y: 667.55, head: -Math.PI / 2 })
m.y = floor(m.X - 600, 550 - m.Y)
S.env.waterAt = () => water
let speed = 0,
  turn = 0
m.net = {
  seen: true,
  follow: true,
  view(o, dt) {
    o.head += turn * dt
    o.X += Math.sin(o.head) * speed * dt
    o.Y += Math.cos(o.head) * speed * dt
    o.y = floor(o.X - 600, 550 - o.Y)
    o.v1 = speed
  },
}
for (const [phase, n, v, angle] of [
  ['ready', 30, 0, 0],
  ['enter', 90, 0.96, 0],
  ['bend', 60, 0, 2.05],
  ['wade', 72, 0.78, 0],
  ['turn', 48, 0, Math.PI - 2.05],
  ['exit', 90, 0.96, 0],
  ['stop', 30, 0, 0],
]) {
  S.mobAnim(m, v ? c.walk : c.idle)
  for (let i = 0; i < n; i++) {
    speed = v * Math.min(1, i / 8, (n - 1 - i) / 8)
    turn = (angle * 60) / n
    run('bank0', 1, 6)
    logic[logic.length - 1].push(phase, water)
  }
}
fs.closeSync(fd)
fs.writeFileSync(out + '.jsn', JSON.stringify(rows))
fs.writeFileSync(out + '.logic', JSON.stringify(logic))
`
const run = Object.getPrototypeOf(async () => {}).constructor
await new run('fs', 'resolve', setup.replace(/^import .*$/gm, '') + play)(fs, resolve)

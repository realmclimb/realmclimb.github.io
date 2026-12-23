// 套用同一套實際首領建模、動作更新與骨架輸出，另餵定速後退、轉向及解卡角度。
import { readFileSync } from 'node:fs'
const src = new URL('../../../lab/boss_motion/capture.mjs', import.meta.url)
const file = readFileSync(src, 'utf8')
const cut = file.indexOf('if (pressure) {')
if (cut < 0) throw Error('capture 場景入口已改')
const setup = file
  .slice(0, cut)
  .replace(
    "'../../animation/motion_v2.mjs'",
    JSON.stringify(new URL('../../animation/motion_v2.mjs', src).href),
  )
const script = `
Object.assign(c, {agg:true,st:'chase',cd:99,introT:0})
let velocity=0, delta=0
m.net={ seen:true, follow:true, view(o, step) {
  o.head+=delta
  o.X+=Math.sin(o.head)*velocity*step
  o.Y+=Math.cos(o.head)*velocity*step
  o.v1=Math.abs(velocity)
}}
for(const [label,frames,speed,spin] of [
  ['idle',36,0,0],['back',100,-1.35,0],['halt',30,0,0],
  ['pivot',90,0,1.6],['reverse',90,0,-1.6],['halt',32,0,0],
  ['escape',94,0,0],['halt',36,0,0],
]){
  S.mobAnim(m,speed?c.walk:c.idle)
  const from=velocity
  for(let i=0;i<frames;i++){
    velocity=from+(speed-from)*Math.min(1,(i+1)/10)
    delta=label==='escape'?(i===10||i===28?Math.PI/8:i===55?-Math.PI/8:0):spin*dt
    run(label,1,6)
  }
}
fs.closeSync(fd)
fs.writeFileSync(out+'.jsn',JSON.stringify(rows))
fs.writeFileSync(out+'.logic',JSON.stringify(logic))
`
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
await new AsyncFunction('fs', 'resolve', setup.replace(/^import .*$/gm, '') + script)(
  await import('node:fs'),
  (await import('node:path')).resolve,
)

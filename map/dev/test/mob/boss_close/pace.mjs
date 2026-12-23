// 近身收招 → 繞步喘息 → 再出招。位移照 combat.js marshPace：面向玩家，側向每秒 0.9 公尺、前後照距離 ±0.6。
import { readFileSync } from 'node:fs'
const src = new URL('../../../lab/boss_motion/capture.mjs', import.meta.url), file = readFileSync(src, 'utf8'), cut = file.indexOf('if (pressure) {')
if (cut < 0) throw Error('capture 場景入口已改')
const setup = file.slice(0, cut).replace("'../../animation/motion_v2.mjs'", JSON.stringify(new URL('../../animation/motion_v2.mjs', src).href))
const script = `
Object.assign(c, {agg:true,st:'chase',cd:99,introT:0})
const wrap=a=>Math.atan2(Math.sin(a),Math.cos(a)), hero=[m.X,m.Y+3]
let back=false, side=1, spin=0, rest=false, sv=0, fv=0
const place=()=>{S.P.X=hero[0];S.P.Y=hero[1]}
const net={ seen:true, follow:true, view(o, step) {
  const dx=hero[0]-o.X, dy=hero[1]-o.Y, d=Math.hypot(dx,dy), face=Math.atan2(dx,dy), e=wrap(face-o.head)
  const want=rest?Math.max(-4,Math.min(4,e/step*.5)):0; spin+=Math.max(-14*step,Math.min(14*step,want-spin)); o.head+=spin*step
  const x=Math.sin(face), y=Math.cos(face), v0=!rest?0:back?-.6:Math.max(-.6,Math.min(.6,d-2.5)), s0=rest?side*SPEED:0; sv+=Math.max(-3*step,Math.min(3*step,s0-sv)); fv+=Math.max(-3*step,Math.min(3*step,v0-fv)); const v=fv, s=sv
  o.X+=(x*v+y*s)*step; o.Y+=(y*v-x*s)*step; o.v1=0
  if(rest)o.cb.pacing=true
  S.locoAnim?.(o)
}}
const SPEED=+(process.env.SIDE||.9)
const pace=(label,sec,d,flip)=>{ rest=true; side=d; sv=fv=0; m.net=net; for(let i=0;i<sec*60;i++){ if(flip&&i===Math.round(flip*60))side=-side; Object.assign(c,{st:'chase',cd:99,agg:true}); place(); S.tick(dt); record(label) } rest=false }
const hit=(mv)=>{ m.net=null; m.v1=0; place(); S.start(m,mv); for(let i=0;i<240&&['wind','strike','recover'].includes(c.st);i++){c.cd=99;place();S.tick(dt);record(mv+'_'+c.st)} }
S.env.window.RC_SAFE=false
pace('起步',.6,1)
hit('boar_kick'); pace('繞步左',4.35,-1)
hit('boar_spin'); pace('繞步右',4.35,1)
hit('boar_kick'); pace('換邊',3,-1,1.5)
// 身前有草叢、箱子時邊退邊繞
back=true; hit('boar_kick'); pace('退步繞',2.5,-1); back=false
fs.closeSync(fd)
fs.writeFileSync(out+'.jsn',JSON.stringify(rows))
fs.writeFileSync(out+'.logic',JSON.stringify(logic))
`
const AsyncFunction = Object.getPrototypeOf(async function () {}).constructor
await new AsyncFunction('fs', 'resolve', setup.replace(/^import .*$/gm, '') + script)(await import('node:fs'), (await import('node:path')).resolve)

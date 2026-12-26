// 只替換初速作對照，兩組共用正式世界的碰撞和衰減。stdout 為 Markdown。
import {readFileSync} from 'node:fs'
import {loadMap,compile,build,rng} from './navsim/world.mjs'
import {NEW} from '../../game/skill_rules.mjs'
const read=p=>new URL(p,import.meta.url)
const page=readFileSync(read('../../../index.html'),'utf8')
const W=build(compile(page),loadMap(read('navsim/pins.json.gz')),{town:false,steps:120})
// 以正式技能入口的判定和 skillHit 推力段建立量測，不複製其常數。
const up=page.match(/strong:!!S.brk,up:([^,]+),critSure/)[1]
const impulse=page.match(/if\(!m\.net\?\.follow&&o\.up&&res!=='armor'\)\{[^}]+\}/)[0]
const apply=Function('m','S',`const c=m.cb,dx=0,dy=1,l=1,res='hit',o={up:${up}};${impulse}`)
function distance(sp,S,table){
  Math.random=rng(112)
  W.reset();W.MOBS.length=0
  Object.assign(W.P,{X:381.5,Y:818,y:W.gridH(381.5,818),onG:true})
  const m=W.spawn(sp,381.5,826,Math.PI)
  Object.assign(m.cb,{st:'stag',stagD:3,t:0})
  if(table)m.cb.vy=S.push??0
  else apply(m,S)
  const speed=m.cb.vy
  for(let i=0;i<60;i++)W.step(1/60)
  return [speed,Math.hypot(m.X-381.5,m.Y-826).toFixed(3)]
}
console.log(`# 新技能單次命中推力

每格為「現行 → 按表」，距離單位為公尺。初速單位為公尺／秒。未填推力按 0 計。

|招式|表列初速|現行初速|野豬|灰狼|沼背獸|
|---|---:|---:|---:|---:|---:|`)
for(const S of Object.values(NEW)){
  let speed
  const cells=['boar','wolf','marsh'].map(sp=>{
    const [v,before]=distance(sp,S,false)
    speed=v
    return before+' → '+distance(sp,S,true)[1]
  })
  console.log('|'+[S.name,S.push??'—',speed,...cells].join('|')+'|')
}
console.log(`
在 map/ 執行 \`node dev/test/mob/status_push.mjs\`。navsim 載入正式 index.html 與地圖碰撞，野獸從 (381.5,826) 往 +Y 推，60 Hz 跑一秒。測試把野獸維持在僵直姿勢，排除自行走位。現行套用 skillHit 的一般命中推力，對照只在測試記憶體內將表列 push 當作初速。兩邊都走 mobSweep，每格速度乘 exp(−8Δt)，低於 0.05 停止。牆面、霸體、死亡、定身與連續命中不在這次比較內。這段擊退不按體重縮放。`)

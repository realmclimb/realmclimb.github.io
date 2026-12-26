// 用法：node dev/tools/collide/col-last.mjs 地圖目錄 > 掃描.json
// 兩版各跑一次。沿直徑 20 公尺的圓盤取樣，走、跑、翻滾、向前跳，停止後試八向脫離。
// 只計原地走得到的起點。被擋但可以繞開不算卡住，另帶出各阻擋位置以查模型。
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { open, Near, collect } from './solid.mjs'
import { measure } from './measure.mjs'
import { reach } from './reach.mjs'
import { spawn, jump, tick, WALK, RUN } from './play.mjs'

const map = path.resolve(process.argv[2] || '.')
const w = await open({map, models:path.join(map,'m')}), P=w.P
w.WALKERS.length=0
const html=readFileSync(path.join(map,'index.html'),'utf8')
const travel=new Function(html.slice(html.indexOf('function rollSegment('),html.indexOf('function stepDodge('))+'return rollTravel')()
const [,dur,dist]=html.match(/const DODGES=\{roll:\{[^}]*?dur:([.\d]+),dist:([.\d]+)/).map(Number)
const areas=[[888.667424,1086.904197],[691.08,518.24],[440,597.5],[438.72,599.17],[438.93,600.26],[315,525],[90,810]]
const dirs=Array.from({length:8},(_,k)=>[Math.sin(k*Math.PI/4),Math.cos(k*Math.PI/4)])
const out={areas:[],stuck:[],blocks:[],roll:[]}
function escape(x,y,h){
 for(const [a,b] of dirs){
  spawn(w,x,y,h)
  for(let j=0;j<5;j++)tick(w,a,b,WALK,1/60)
  if(Math.hypot(P.X-x,P.Y-y)>.2)return true
 }
 return false
}
function run(x,y,h,a,b,fps,mode){
 spawn(w,x,y,h)
 if(mode===3)jump(w)
 for(let k=0;k<fps*.9;k++){
  const v=mode===2?dist*fps*(travel(Math.min(1,(k+1)/(fps*dur)))-travel(Math.min(1,k/(fps*dur)))):mode===1?RUN:WALK
  tick(w,a,b,v,1/fps,mode===2)
 }
 if(!Number.isFinite(P.X+P.Y+P.y))throw Error('位置錯誤')
 return Math.hypot(P.X-x,P.Y-y)
}
for(const [cx,cy] of areas){
 const n=new Near(await collect(w,{box:[cx-14,cy-14,cx+14,cy+14]}))
 const row={cx,cy,starts:0,actions:0,blocked:0}
 for(let i=-10;i<=10;i+=2)for(let j=-10;j<=10;j+=2){
  if(i*i+j*j>100)continue
  const x=cx+i,y=cy+j,h=w.heroFloor(x,y,w.gridH(x,y)+.05)
  spawn(w,x,y,h)
  if(!w.heroStands()||w.heroWater(x,y,h)-h>1.108||w.blocked(x,y,h,true))continue
  row.starts++
  for(const [a,b] of dirs)for(const fps of [30,60,120])for(let m=0;m<4;m++){
   const d=run(x,y,h,a,b,fps,m)
   row.actions++
   if(d<.05){
    row.blocked++
    if(!escape(x,y,h))out.stuck.push([x,y,a,b,m,fps])
   }
   const X=P.X,Y=P.Y,H=P.y
   if(d>=.05&&P.onG&&!P.swim&&Math.hypot(X-cx,Y-cy)<=10&&!escape(X,Y,H))out.stuck.push([x,y,a,b,m,fps,X,Y])
  }
 }
 // 地表每 10 公分核對實心。樹另由正式樹幹碰撞判定，三角面資料不含樹幹。
 for(let i=-100;i<=100;i++)for(let j=-100;j<=100;j++){
  if(i*i+j*j>10000)continue
  const x=cx+i/10,y=cy+j/10,h=w.gridH(x,y)
  if(w.solidHit(x,y,h)&&!w.treeBlocked(x,y,h)&&n.dist(x,y,h,.76,-.45,2.15)>.75)
   out.blocks.push([cx,cy,i,j])
 }
 console.error(row)
 out.areas.push(row)
}
for(const f of [30,60,120])out.roll.push(run(90,810,w.gridH(90,810),Math.sin(2.8),Math.cos(2.8),f,2))
const box=[888,1072,962,1097],nodes=reach(w,{box,seeds:[[925,1078,null]]})
const {gap}=await measure(w,{box,nodes,tile:60})
out.gate=gap.filter(p=>Math.hypot(p.x-888.6674,p.y-1086.904)<1&&p.src.some(s=>typeof s==='string')).sort((a,b)=>b.v-a.v)[0]
console.log(JSON.stringify(out))

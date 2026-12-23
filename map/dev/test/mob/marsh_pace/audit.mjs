import {setup,spawn,wrap,rng} from './lib.mjs'
import {hull} from '../navsim/survey.mjs'
export const sites={
 house:[260,330,4,0.21], fence:[228,426.5714,1.5,.02], tree:[326.51868,329.52732,2.05,0.13], rock:[443.3083,992.6655,2.15,.15], bush:[201.41897,275.8659,3.4,.18],bridge:[659,262,5,0],walk:[745,651.333,5,Math.atan(1/15)],pile:[822.55982,572.95332,3.65,0]}
const list=['wolf','boar','lynx','ibex','deer','marsh']
const f=n=>+n.toFixed(3)
const valid=(w,x,y,z)=>!w.blocked(x,y,z,true)&&(z>w.gridH(x,y)+.35||(w.slopeAt(x,y)<.70&&w.waterAt(x,y)-z<.49))
export function init(w,sp,k,back=false){
 let [x,y,d,a]=sites[k], deck=['bridge','walk'].includes(k)
 const ground=(u,v)=>w.walkTop(u,v,deck?99:w.gridH(u,v)+.05)
 for(let i=0;i<64;i++){
  let theta=a+Math.ceil(i/2)*.09817477*(i%2?1:-1)
  if(deck&&i>0)break
  let c=Math.cos(theta),s=Math.sin(theta),X=x+d*c,Y=y+d*s,z=ground(X,Y)
  if(!valid(w,X,Y,z))continue
  for(let j=0;j<18;j++){
   const r=6.5+j*.28,u=x-r*c,v=y-r*s,b=ground(u,v)
   if(!valid(w,u,v,b)||Math.abs(z-b)>3)continue
   Object.assign(w.P,{X,Y,y:z,head:Math.atan2(-c,-s)})
   const m=spawn(w,sp,u,v,Math.atan2(c,s)+(back?Math.PI:0),b)
   if(!w.mobFree(u,v,m,m.head,b)||hull(w,m).length){w.MOBS.length=0;continue}
   return [m,[x,y,c,s,deck],[[u,v,b,m.head].map(f),[X,Y,z].map(f)]]
  }
 }
 throw Error(sp+' '+k+' invalid')
}
export function go(sp,k,seed,opt={}){
 Math.random=rng(seed)
 const W=opt.W||setup(),P=W.P
 const [m,[cx,cy,c,s,deck],start]=(opt.init||init)(W,sp,k,opt.back)
 const t=m.cb,px=P.X,py=P.Y
 const state={sp,k,seed,start,frames:0,stall:0,att:0,hits:0,starts:0,inside:0,partial:0,turn:0}
 let slow=0,atk,leg=-1
 const path=deck?[[px+5*c,py+5*s],[cx-6*c,cy-6*s],[px,py]]:[[px-4*s,py+4*c],[px+3*s,py-3*c],[px,py]]
 for(let i=0;i<(opt.n||3600);i++){
  const p=i/60
  if(!opt.static&&(p>=20||sp==='deer')){
   leg=Math.min(2,Math.max(0,Math.floor((p-20)/7)))
   const [u,v]=sp==='deer'?[m.X,m.Y]:path[leg]
   const D=Math.hypot(u-P.X,v-P.Y)
   if(D>(sp==='deer'?2.05:.1)){
    const a=Math.atan2(u-P.X,v-P.Y)
    for(const o of [0,.4,-.4,.85,-.85,1.35,-1.35]){
     const len=Math.min(D,(sp==='deer'?9.9:4.6)/60),x=P.X+Math.sin(a+o)*len,y=P.Y+Math.cos(a+o)*len,z=W.walkTop(x,y,P.y+.05)
     if(Math.abs(z-P.y)>.6||!valid(W,x,y,z)||W.mobBlockHero(x,y,z))continue
     Object.assign(P,{X:x,Y:y,y:z,head:a});break
    }
   }
  }
  const X=m.X,Y=m.Y,h=m.head,st=t.st
  W.log.length=0
  W.step(1/60)
  const v=Math.hypot(X-m.X,Y-m.Y)*60,rot=wrap(m.head-h)*60
  // 含冷卻、警戒，每格直接比較位置與朝向。
  slow=st==='chase'&&t.st==='chase'&&!t.returning&&v<.3&&Math.abs(rot)<.8?slow+1:0
  state.stall=Math.max(slow,state.stall)
  state.turn=Math.max(state.turn,Math.abs(rot)*3/Math.PI)
  if(t.st==='wind'&&st!=='wind'){
   state.starts++
   atk={hit:false}
   // 獨立掃所有灌木，不依賴遊戲的格子查詢。
   const inside=[...W.CVG.values()].some(row=>row.some(e=>Math.hypot(e.x-m.X,e.y-m.Y)<e.s*(e.t==='sb'?.82:1.02)))
   if(inside)state.inside++
   else if(W.bushHit(m,m.X,m.Y,m.head,P)>0)state.partial++
  }
  if(atk){
   atk.hit||=W.log.length>0
   if(t.st==='recover'){state.att++;if(atk.hit)state.hits++;atk=null}
   else if(!['wind','strike'].includes(t.st))atk=null
  }
  state.frames++
 }
 return state
}
for(const [j,k] of Object.keys(sites).entries())for(const [i,sp] of list.entries())
 console.log(JSON.stringify(go(sp,k,9137+j*101+i)))
sites.bush=[...sites.bush.slice(0,2),1.25,6*2.4]
console.log(JSON.stringify(go('lynx','bush',6,{static:true})))

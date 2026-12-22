import {setup,spawn,wrap,rng,level,make} from './lib.mjs'
import {hull} from './map/dev/test/mob/navsim/survey.mjs'
import fs from 'node:fs'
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
 const state={sp,k,seed,start,frames:0,stall:[],no:[],breaks:0,att:0,hits:0,miss:0,stationary:0,stationaryHits:0,first:null,deep:0,deepN:0,clip:0,turn:0,jerks:0,pin:0,retreat:0,bush:0,inside:0,guard:0}
 const trace=[]
 let waiting=0,slow=0,lastRot=0,atk,leg=-1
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
  opt.before?.(W,m,i)
  W.step(1/60)
  opt.after?.(W,m,i)
  const d=Math.hypot(m.X-P.X,m.Y-P.Y),v=Math.hypot(X-m.X,Y-m.Y)*60,rot=wrap(m.head-h)*60
  const loc=[f(p),f(m.X),f(m.Y),f(P.X),f(P.Y)]
  const chase=st==='chase'&&t.st==='chase'&&!t.returning
  const eligible=chase&&t.cd<=0&&!t.guard&&(!t.timid||d<=4)
  if(chase&&t.guard)state.guard++
  if(chase&&v<.3&&Math.abs(rot)<.8&&(!t.timid||d<=7)&&!(d<Math.max(2.8,t.capF+t.capW+1)&&t.cd>0)){
   slow++
   if(slow===31)state.stall.push([.517,...loc,!!t.guard])
   if(slow>31)state.stall.at(-1)[0]=f(slow/60)
  }else slow=0
  if(eligible&&d<=Math.max(...Object.values(t.moves).filter(x=>!x.dash&&x.shape!=="leap").map(x=>x.max))){
   if(++waiting===61)state.no.push(loc)
  }else waiting=0
  if(t.st==='wind'&&st!=='wind'){
   state.first??=f(p)
   atk={hit:false,px:P.X,py:P.Y,still:true,loc,mv:t.mv}
   if(W.bushHit(m,m.X,m.Y,m.head,P)>0){state.bush++;state.bushloc??=loc}
   if(W.wildCover(m.X,m.Y,0,0,0,0)&&!WOLFRock(W,m)){state.inside++;state.inloc??=loc}
  }
  if(atk){
   atk.hit||=W.log.length>0
   if(Math.hypot(P.X-atk.px,P.Y-atk.py)>.05)atk.still=false
   if(t.st==='recover'){state.att++;if(atk.hit)state.hits++;else{state.miss++;state.missloc??=atk}
    if(atk.still){state.stationary++;if(atk.hit)state.stationaryHits++;else state.staticMiss??=atk}
    atk=null
   }else if(!['wind','strike'].includes(t.st)){state.breaks++;atk=null}
  }
  if(t.pinT>1){state.pin++;state.pinloc??=loc;if(t.route?.escape)state.retreat++}
  const hit=hull(W,m)
  if(hit.length){
   state.deepN++
   for(const q of hit)if(q.deep>state.deep){state.deep=q.deep;state.deeploc=[...loc,t.st,q.a,q.s,q.c.x,q.c.y,q.c.tree?'tree':q.c.rock?'rock':q.c.mesh?'mesh':'solid']}
  }
  if(W.mobClipN(m.X,m.Y,m,m.head))state.clip++
  if(Math.abs(rot)>state.turn){state.turn=Math.abs(rot);state.turnloc=[...loc,t.st]}
  if(Math.abs(rot-lastRot)>3){state.jerks++;state.jerkloc??=[...loc,st,t.st,f(lastRot),f(rot)]}
  lastRot=rot
  trace.push([i,f(m.X),f(m.Y),f(m.y),f(m.head),t.st,t.mv||'',f(P.X),f(P.Y),f(P.y),f(v),f(rot),+(t.guard||false),f(t.pinT||0),W.log.length,hit.length,+(t.route?.escape||false),f(t.cd||0)])
  state.frames++
 }
 state.turn=f(state.turn*180/Math.PI/60);state.deep=f(state.deep);state.guard=f(state.guard/60);state.end=trace.at(-1)
 if(opt.trace)fs.writeFileSync(opt.trace,JSON.stringify(trace))
 return state
}
function WOLFRock(w,m){return (w.rockGrid.get(Math.floor(m.X/16)*1000+Math.floor(m.Y/16))||[]).some(o=>Math.hypot(o.x-m.X,o.y-m.Y)<o.radius)}
if(process.argv[1].endsWith('/audit.mjs'))for(const [j,k] of Object.keys(sites).entries())for(const [i,sp] of list.entries()){
 if(process.argv[2]&&sp!==process.argv[2])continue
 try{console.log(JSON.stringify(go(sp,k,9137+j*101+i,{trace:'tr/'+sp+'-'+k+'.json'})))}catch(e){console.error(k,sp,e.stack.slice(0,430))}
}

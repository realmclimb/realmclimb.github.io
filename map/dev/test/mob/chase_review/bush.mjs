import {go,sites} from './audit.mjs'
import {level,setup} from './lib.mjs'
const [x,y]=sites.bush
let found={}
for(let j=0;j<56;j++)for(let sp of ['lynx','marsh']){
 let d=[2,2.6,3,3.5,4,1.6,1.25][j%7]
 sites.bush=[x,y,d,j*2.4]
 let opt={static:true,after(W,m,i){if(m.cb.st==='wind'&&m.cb.t===0){const a=(W.CVG.get(Math.floor(m.X/16)*1000+Math.floor(m.Y/16))||[]).find(e=>Math.hypot(e.x-m.X,e.y-m.Y)<e.s*(e.t==='sb'?.82:1.02));if(a){let r=a.s*(a.t==='sb'?.82:1.02);events.push([i,m.X,m.Y,a.x,a.y,r,Math.hypot(W.P.X-a.x,W.P.Y-a.y)-r,W.bushHit(m,m.X,m.Y,m.head,W.P)])}}}}
 let events=[]
 try{
 let q=go(sp,'bush',j,{...opt,n:650})
 if(events.length||q.bush>=2){
 events=[];q=go(sp,'bush',j,{...opt,trace:'tr/b'+sp+j+'.json'})
 console.log(JSON.stringify({q,events,site:sites.bush}))
 if(events.length>=3)found[sp]=true
 }
 }catch(e){console.error(e.message)}
 if(found.lynx&&found.marsh)process.exit()
}

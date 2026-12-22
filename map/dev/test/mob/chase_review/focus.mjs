import {go,sites} from './audit.mjs'
import {setup,level} from './lib.mjs'
import fs from 'node:fs'
let w=setup()
for(let [x,y] of [[664.23,260.03],[743.96,651.82]])console.log('deck',x,y,w.gridH(x,y),w.walkTop(x,y,99))
let rock=[...w.rockGrid.values()].flat().find(o=>Math.hypot(o.x-443.3083,o.y-992.6655)<.02)
let min=100,minloc
go('marsh','rock',9445,{after(W,m,i){
let x=rock.x-m.X,y=rock.y-m.Y,fx=Math.sin(m.head),fy=Math.cos(m.head),a=Math.max(-.27,Math.min(1.76863761-.35-.06+.22,x*fx+y*fy)),gap=Math.hypot(x-fx*a,y-fy*a)-rock.radius-.68
if(gap<min){min=gap;minloc=[i,m.X,m.Y,m.cover,m.rig?.on]}
}})
console.log('marsh',min,minloc)
for(let a of fs.readFileSync('bushout','utf8').trim().split('\n').map(JSON.parse)){
sites.bush=a.site
let last
go(a.q.sp,'bush',6,{static:true,after(W,m,i){
if(a.events.some(e=>e[0]===i)){
let c=m.cb,found
for(let r=2;r<=4.3&&!found;r+=.2)for(let j=0;j<72;j++){
let h=j*Math.PI/36,x=W.P.X-Math.sin(h)*r,y=W.P.Y-Math.cos(h)*r
if(W.slopeAt(x,y)<.65&&W.waterAt(x,y)<W.gridH(x,y)&&W.mobFree(x,y,m,h)&&W.bushHit(m,x,y,h,W.P)===0&&W.contactClear(m,x,y,W.P.X,W.P.Y,r)&&!W.wildCover(x,y,0,0,0,0)){found=[x,y,r];break}}
console.log(a.q.sp,i,c.mv,[c.bushOff,c.spotH,c.bush,c.bushN,c.shiftT],found)
}}})
}

// 逐層核實水路與 SC2。橋頂命中碰撞不能當成橋下也被堵住。
import path from 'node:path'
import {loadWorld} from './world.mjs'
process.on('unhandledRejection',()=>{})
const map=path.resolve(process.argv[2]||'map')
const w=await loadWorld({map})
for(const [k,start,end,lo,hi] of [['sc2',833,855,-1,1],['water',225,268,-2,2]]){
 let row=0,n=0,min=Infinity,where,hit=0
 for(let i=0;i<=Math.round((end-start)*10);i++){
  let u=start+i*.1,count=0,run=0
  for(let j=lo*10;j<=hi*10;j++){
   const x=k==='sc2'?u:640+j*.1,y=k==='sc2'?648+(u-695)/15+j*.1:u
   const h=k==='sc2'?w.walkTop(x,y,99):w.waterAt(x,y)
   if(k==='water'&&h<w.gridH(x,y)){run=0;continue}
   if(w.blocked(x,y,h,true)){run=0;if(j===0)hit++}else count=Math.max(count,++run)
  }
  if(count<min){min=count;where=u}
  n++;if(!count)row++
 }
 console.log(k,{n,row,min,where,hit})
}
process.exit(0)

import {build,compile} from './map/dev/test/mob/navsim/world.mjs'
import {level,page} from './lib.mjs'
import {go,sites} from './audit.mjs'
import fs from 'node:fs'
const fn=compile(page.replace('if(q&&!k){const far','if(!q)c.empty=1;if(q&&!k){c.refused=1;const far').replace('if(!aimMove(m,M,face,dt)){','if(!aimMove(m,M,face,dt)){c.turnWait=1;').replace('if(mobFree(m.X,m.Y,m,h,z)){m.head=h;return}', 'if(mobFree(m.X,m.Y,m,h,z)){m.snapTurn=1;m.head=h;return}'))
for(let file of ['matrix2','edges','bushout']){
for(let row of fs.readFileSync(file,'utf8').trim().split('\n')){
const a=JSON.parse(row),s=a.q||a
if(a.site)sites.bush=a.site
if(file==='edges'){sites[s.k][2]=s.k==='tree'?1.38:2.65;sites[s.k][3]=1.57*(s.seed-121)+.2}
let stats={empty:[],refused:[],turnWait:[],snapTurn:[]},last={}
let q=go(s.sp,s.k,s.seed,{static:file!=='matrix2',W:build(fn,level,{steps:120}),after(W,m,i){
for(let k in stats){
let c=k==='snapTurn'?m:m.cb
if(c[k]){
if(!last[k])stats[k].push([i,m.X,m.Y,W.P.X,W.P.Y,1])
else stats[k].at(-1)[5]++
}
last[k]=c[k];c[k]=0
}
}})
if(JSON.stringify(q)!==JSON.stringify(s))console.error('diff',s.k,s.sp,s.seed)
console.log(JSON.stringify({file,k:s.k,sp:s.sp,seed:s.seed,stats}))
}}

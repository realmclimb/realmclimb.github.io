import {sites,go,init} from './audit.mjs'
import {setup,level,wrap,rng} from './lib.mjs'
let W=setup()
for(let k in sites)for(let sp of ['croc','bison','capy','heron','porc']){
 Math.random=rng(917)
 W.MOBS.length=0; W.reset()
 let [m,_,start]=init(W,'boar',k),spec=level.SPEC[level.K.indexOf(sp)]
 Object.assign(m,{sp,cb:null,rig:null,cover:false,spec:{...spec,clips:[]},v:sp==='croc'?.43152:spec.v,r:Math.max(.4,(spec.len||1.15)*.3),rad:10,t:.2})
 let body=0,first=null;let still=0,max=0,turn=0,deep=0,moved=0,jerks=0,last=0,loc
 for(let i=0;i<3600;i++){
 let {X,Y,head}=m;W.stepMobs(1/60);let rot=wrap(m.head-head)*60
 if(Math.abs(rot-last)>3)jerks++
 last=rot;turn=Math.max(turn,Math.abs(rot))
 let d=Math.hypot(X-m.X,Y-m.Y);moved+=d
 if(d<.0005&&m.st==='walk'&&Math.abs(rot)<.8){if(++still>max){max=still;loc=[i,m.X,m.Y]}}else still=0
 let half=W.mobHalf(m),n=Math.max(1,Math.ceil(half/.2)),fx=Math.sin(m.head),fy=Math.cos(m.head)
 outer:for(let j=-n;j<=n;j++)for(let [a,b] of [[0,0],[0,.35],[0,-.35],[j===n?.35:j===-n?-.35:0,0]]){
 let x=m.X+(j*half/n+a)*fx+b*fy,y=m.Y+(j*half/n+a)*fy-b*fx
 let q=W.sunk(x,y,m.y+.3,m.y+.65)
 if(q?.deep>.05){body++;first??=[i,m.X,m.Y,x,y,q.deep,q.c.rock?'rock':q.c.tree?'tree':'solid'];break outer}}
 if(W.sunk(m.X,m.Y,m.y+.3,m.y+.65)?.deep>.05)deep++
 }
 console.log(JSON.stringify({sp,k,start,max,loc,moved,jerks,body,first,turn:turn*3/Math.PI,deep}))
}

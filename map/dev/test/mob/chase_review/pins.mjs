import {setup,spawn,rng} from './lib.mjs'
import {go,sites} from './audit.mjs'
import {hull} from './map/dev/test/mob/navsim/survey.mjs'
let w=setup(),n=0,got=0
for(let k of ['fence','house','tree','pile','rock','walk','bridge','bush','market','crate']){
let [x,y]=({market:[373.74,301.82],crate:[310,447.5]})[k]||sites[k],deck=['walk','bridge'].includes(k)
for(let j=0;j<240;j++){
let a=j*2.39996,r=.5+(j%27)*.16,X=x+r*Math.sin(a),Y=y+r*Math.cos(a),h=deck?(j%2?1.57:-1.57):j*.834,u=X-9*Math.sin(h),v=Y-9*Math.cos(h),z=w.walkTop(X,Y,deck?99:w.gridH(X,Y)+.05),b=w.walkTop(u,v,deck?99:w.gridH(u,v)+.05)
if(Math.abs(b-z)>2||w.blocked(u,v,b,true)||w.waterAt(u,v)-b>.46||w.slopeAt(u,v)>.7&&!deck)continue
let sp=['lynx','boar','marsh','lynx'][j%4]
function init(W){Object.assign(W.P,{X:u,Y:v,y:b});return [spawn(W,sp,X,Y,h,z),[x,y,1,0,deck],[[X,Y,z,h],[u,v,b]]]}
w.MOBS.length=0;w.reset()
let [m]=init(w)
if(!w.mobFree(X,Y,m,h,z)||hull(w,m).length||w.waterAt(X,Y)-z>.46||!deck&&w.slopeAt(X,Y)>.7)continue
n++
Math.random=rng(j)
for(let t=0;t<144;t++){w.step(1/60);if(m.cb.pinT>1){
let log=[]
let q=go(sp,k,j,{init,static:true,trace:'tr/p'+got+'.json',after(W,m,i){if(i<360&&i%15===0)log.push([i,+m.cb.pinT?.toFixed(2),!!m.cb.route,!!m.cb.route?.escape,m.cb.route?.points?.length])}})
if(q.pin){console.log(JSON.stringify({q,log}));got++;if(got>=8)process.exit()}
break}}
}}
console.error({n,got})

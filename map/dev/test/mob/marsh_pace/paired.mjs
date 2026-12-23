import {setup,spawn,rng} from './lib.mjs'
import {derive,dealRatio,hurtRatio} from '../../../game/stats_v2.mjs'
import {V2} from '../../../game/stats_v2_table.mjs'
const t=Number(process.argv[4]),W=setup(),P=W.P
const d=derive({str:45,end:45,int:5,acc:5,agi:5,luk:5},9),boss=V2.mobs.swamp
function fight(seed){
 Math.random=rng(111111+seed)
 let rnd=rng(7777+seed*231),crit=rng(3435+seed*59),harm=rng(5431+seed*101)
 W.reset();W.MOBS.length=0;let m=spawn(W,'marsh',705,678,Math.PI,W.gridH(705,678)),c=m.cb
 Object.assign(c,{hp:boss.hp,max:boss.hp,armor:boss.def,offense:boss.offense,dmg:boss.dmg})
 Object.assign(P,{X:705,Y:670,y:W.gridH(705,670),head:0})
 let counter=-1,hp=d.maxHp,st=d.maxSt,regen=0,next=0,combo=0,hit=-1,roll=-1,ifr=-1,att=0,loss=0,num=0
 for(let i=0;i<14400;i++){
  const dx=m.X-P.X,dy=m.Y-P.Y,r=Math.hypot(dx,dy);P.head=Math.atan2(dx,dy)
  if(i>regen)st=Math.min(d.maxSt,st+11/60)
  if(i===roll&&st>=12){ifr=i+23;next=i+34;hit=-1;combo=0;st-=12;regen=i+48}
  if(r>2.15&&i>=ifr){const x=P.X+dx/r*.074,y=P.Y+dy/r*.074,z=W.walkTop(x,y,P.y+.05);if(!W.blocked(x,y,z,true)&&!W.mobBlockHero(x,y,z))Object.assign(P,{X:x,Y:y,y:z})}
  if(i>=next&&r<2.95){
   let k=combo,cost=[0,3,7][k]
   if(st>=cost+12){st-=cost;if(cost)regen=i+42;hit=i+[13,12,18][k];next=i+[24,23,39][k]+[5,2,0][t];combo=(k+1)%3}
  }
  if(i===hit&&r<=3.15&&Math.abs(P.y-m.y)<2){c.hp-=Math.round([22,12,12][combo]*d.dmgMul*dealRatio(c,d.v2)*(counter>i?1.5*d.critDmg:crit()<d.crit?d.critDmg:1));counter=-1}
  if(c.hp<=0)return [1,(i+1)/60,loss,att,num]
  W.log.length=0;let state=c.st;W.step(1/60)
  if(c.st==='wind'&&state!=='wind'){att++;const M=c.moves[c.mv];roll=rnd()<[.15,.5,.85][t]?i+Math.round(60*(c.wind+(M.at||.12)-.15)):-1}
  for(let [,M] of W.log)if(i<ifr){st=Math.min(d.maxSt,st+22);counter=i+180}else{
    let dmg=Math.round(Math.round(boss.dmg*M.dmg*(.9+.2*harm()))*hurtRatio(c,d.v2))
    loss+=Math.min(hp,dmg);hp-=dmg;num++;next=i+(M.heavy?38:18);hit=-1;combo=0
    if(hp<=0)return [0,(i+1)/60,loss,att,num]
  }
 }
 return [-1,240,loss,att,num]
}
for(let j=1;j<=100;j++)console.log(JSON.stringify(fight(j)))

// 從 map/ 執行 node dev/test/mob/status_balance.mjs [場數] [物種] [武器] [單一等級]
// lynx_audit 的 mixed、地圖、種子和 60 Hz，改用 skills020_table 的配點和可學技能。
// 單體近身假人。忽略位移技、擊退與僵直條，保留飛行、範圍、受擊打斷及狀態。
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import {build,compile,loadMap,rng} from './navsim/world.mjs'
import {build as stats,learned,FOES} from '../../game/skills020_table.mjs'
import * as R from '../../game/skill_rules.mjs'
import * as V from '../../game/stats_v2.mjs'
import {staffSlow} from '../../game/staff_slow.mjs'

const at=p=>new URL(p,import.meta.url)
const count=Number(process.argv[2]||50)
const old=execFileSync('git',['show','0f6ec9bd:map/index.html'],{cwd:at('../../../'),encoding:'utf8',maxBuffer:16e6})
const current=readFileSync(at('../../../index.html'),'utf8')
const map=loadMap(at('navsim/pins.json.gz'))
let now=0
globalThis.__cast20={slow:staffSlow}
performance.now=()=>now*1000
function version(page){
  const W=build(compile(page),map,{town:false,steps:120})
  const defense=page.slice(page.indexOf('const v2Def='),page.indexOf('const v2CritK='))
  const power=page.slice(page.indexOf('function skillHit(m,dmg,o)')).match(/const power=(.*?),boost=/)[1]
  const damage=Function('SV2','D','GEAR','growLvDeal',defense+'\nreturn (c,dmg,mk,o)=>'+power)
  return {W,damage,roll:page.includes('canAct(true)||CB.dodge')}
}
// DEER_AUDIT=1 重播上輪野鹿樣本，第二組只更換玩家追擊角度。
const audit=process.env.DEER_AUDIT==='1'
const versions=audit?[false,true].map(direct=>({direct,...version(execFileSync('git',['show','2e59f12c:map/index.html'],{encoding:'utf8',maxBuffer:16e6}))})):[version(old),version(current)]
const dt=1/60,frames=s=>Math.round(s*60)
function fight(v,sp,wp,lv,seed,skills,d,foe){
  const {W}=v,{P}=W
  globalThis.heroFloor=(x,y,z)=>W.walkTop(x,y,z)
  globalThis.tryMove=(x,y)=>{
    const z=W.walkTop(x,y,P.y+.05)
    if(W.blocked(x,y,z,true)||W.mobBlockHero(x,y,z))return false
    Object.assign(P,{X:x,Y:y,y:z});return true
  }
  Math.random=rng(111111+seed)
  const rnd=rng(7777+seed*231),crit=rng(3435+seed*59),harm=rng(5431+seed*101)
  W.reset();W.MOBS.length=0
  const m=W.spawn(sp,381.5,826,Math.PI),c=m.cb
  const spec=V.V2.mobs[sp==='marsh'?'swamp':sp]
  Object.assign(c,{hp:foe.hp,max:foe.hp,armor:spec.def,offense:spec.offense,dmg:spec.dmg??W.MOBCB[sp].dmg})
  const start=['deer','ibex'].includes(sp)?823.5:818
  Object.assign(P,{X:381.5,Y:start,y:W.gridH(381.5,start),head:0,onG:true})
  const power=v.damage(V,d,{dmg:1},()=>V.lvDeal(foe.lv-lv))
  let hp=d.maxHp,mp=d.maxMp,st=d.maxSt,roll=-1,ifr=-1,regen=0,next=0,hit=-1,combo=0,counter=-1,gcd=0,cast=null,seq=0,i=0
  let min=Infinity,max=0,blocked=0,last=-1,prev=c.hp
  const states=new Set()
  const ready={},enemies=[m]
  function land(_,h){
    const S=R.NEW[h.id],kind=S.kind==='magic'?'missile':S.kind==='ranged'?'blade':'cleave'
    const raw=h.x*R.UNIT*(h.back?1+S.back:1)
    const k=power(c,raw,V.skillPower(kind,d,0),{kind,ignore:S.ignore,guardAdd:h.add})
    c.hp-=Math.max(1,Math.round(k*(counter>i?1.5*d.critDmg:h.sure||crit()<d.crit?d.critDmg:1)))
    counter=-1
    if(S.slow||S.root||S.sunder)staffSlow.hit(m,h.id,'solo',h.cast)
  }
  const world={me:P,enemies:()=>enemies,hit:land,move(){},place(){},zones:[],shots:[]}
  for(;i<14400;i++){
    now=i*dt
    const dx=m.X-P.X,dy=m.Y-P.Y,r=Math.hypot(dx,dy)
    if(audit){
      if(c.hp<prev)last=i
      prev=c.hp
      if(i>=10800){min=Math.min(min,r);max=Math.max(max,r);states.add(c.st)}
    }
    P.head=Math.atan2(dx,dy)
    if(i>regen)st=Math.min(d.maxSt,st+11*dt)
    mp=Math.min(d.maxMp,mp+d.mpRegen*dt)
    if(i===roll&&st>=12&&(!cast||v.roll&&R.canCancel(cast,'dodge'))){
      ifr=i+23;next=i+34;hit=-1;combo=0;st-=12;regen=i+48;cast=null
    }
    if(i>=ifr&&r>0&&(c.st==='wind'||r>2.15)){
      const side=c.st==='wind'
      const x=P.X+(side?-dy:v.direct?dx:dx*.866-dy*.5)/r*.074,y=P.Y+(side?dx:v.direct?dy:dy*.866+dx*.5)/r*.074
      if(!tryMove(x,y)&&audit&&i>=10800)blocked++
    }
    if(!cast&&i>=next&&r<2.95){
      const S=i>=gcd&&skills.find(s=>s.mp<=mp&&!(ready[s.id]>i)&&(!s.guard||c.st==='wind'))
      if(S){
        mp-=S.mp;gcd=i+60;ready[S.id]=i+frames(V.cooldown(S,d.cooldownCut))
        cast=S.live?{S,t:0,n:0}:R.startCast(S.id,{tier:1,d,me:P,target:m,cast:++seq})
        combo=0
      }else{
        const cost=[0,3,7][combo]
        if(st>=cost+12){
          st-=cost;if(cost)regen=i+42
          hit=i+[13,12,18][combo];next=i+[24,23,39][combo];combo=(combo+1)%3
        }
      }
    }
    if(cast?.S.live){
      const S=cast.S,k=S.kind==='magic'?d.castMul:1/d.atkSpeed
      cast.t+=dt
      while(cast.n<S.base.length&&cast.t>=(S.at+cast.n*S.gap)*k){
        const n=cast.n++
        const raw=power(c,S.base[n],S.mul(d,d.v2.def),{kind:S.id})
        c.hp-=Math.round(raw*(counter>i?1.5*d.critDmg:S.sure(n)||crit()<d.crit?d.critDmg:1))
        counter=-1
      }
      if(cast.t>=S.cast*k)cast=null
    }else if(cast){
      if(cast.S.hold&&cast.held>=cast.S.hold.full)R.release(cast)
      if(!R.stepCast(cast,dt,world))cast=null
    }
    for(const [list,step] of [[world.shots,R.stepShot],[world.zones,R.stepZone]])
      for(let j=list.length-1;j>=0;j--)if(!step(list[j],dt,world))list.splice(j,1)
    if(i===hit&&r<=3.15&&Math.abs(P.y-m.y)<2){
      const kind=wp==='bo'?'blade':wp==='st'?'missile':'cleave'
      c.hp-=Math.round(power(c,[22,12,12][combo],V.skillPower(kind,d,0),{kind})*(counter>i?1.5*d.critDmg:crit()<d.crit?d.critDmg:1))
      counter=-1
    }
    if(c.hp<=0)return 0
    W.log.length=0
    const state=c.st
    W.step(dt)
    if(c.st==='wind'&&state!=='wind'){
      const M=c.moves[c.mv]
      roll=rnd()<.65?i+Math.max(1,frames(c.wind+(M.at||.12)-.15)):-1
    }
    for(const [,M] of W.log){
      if(i<ifr){st=Math.min(d.maxSt,st+22);counter=i+180;continue}
      if(cast&&R.evades(cast,M))continue
      const loss=Math.round(Math.round(c.dmg*M.dmg*(.9+.2*harm()))*V.hurtRatio(c,d.v2)*V.lvHurt(foe.lv-lv))
      if(cast&&R.guardHit(cast,loss,P.head,P.head,i))continue
      hp-=loss;next=i+(M.heavy?38:18);cast=null;hit=-1;combo=0
      if(hp<=0)return 1
    }
  }
  if(audit)console.error(JSON.stringify({wp,lv,seed,direct:v.direct,min,max,blocked,last,states:[...states].sort()}))
  return -1
}
for(const sp of audit?['deer']:process.argv[3]?[process.argv[3]]:['deer','ibex','boar','wolf','lynx','marsh'])
for(const wp of process.argv[4]?[process.argv[4]]:['sw','gs','tw','bo','st'])
for(let lv=1;lv<=10;lv++){
  if(process.argv[5]&&lv!==Number(process.argv[5]))continue
  const st=stats(wp,lv),d=V.derive(st,lv),foe=FOES[sp==='marsh'?'swamp':sp]
  const rank=s=>s.guard?Infinity:(s.base?s.base.reduce((a,b)=>a+b):s.x*s.n*R.UNIT)/s.cast
  const skills=learned(wp,lv,st,true).map(q=>q.isNew||q).sort((a,b)=>rank(b)-rank(a))
  const results=versions.map(v=>Array.from({length:count},(_,n)=>fight(v,sp,wp,lv,n+1,skills,d,foe)))
  const [a,b]=results.map(rows=>rows.filter(x=>x===1).length)
  console.log([sp,wp,lv,count,a,b,100*(b-a)/count,...results.map(rows=>rows.filter(x=>x<0).length)].join(','))
}

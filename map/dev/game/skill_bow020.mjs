import {arrow,HOOK,stringer,ARROW} from '../animation/weapon_bow.mjs'
import {layers} from './skill_layers020.mjs'
import {NEW,clipTime,timing} from './skill_rules.mjs'

export const bows=Object.fromEntries(Object.keys(NEW).filter(id=>id.startsWith("bow")).map(id=>[id,{clip:'BO_'+id.slice(3).toUpperCase(),gear:['trial-bow']}]))
export function bowTime(c){
  if(!c.S.hold)return clipTime(c)
  return c.t>0 ? c.S.hold.full+clipTime(c) : Math.min(c.held,c.S.hold.full)
}
// 飛箭一直使用地圖座標。只在場景根轉換一次，碰牆與收據才和傷害共用同一條線。
export function archery(host){
  const {T,scene}=host, group=new T.Group(), arrows=[], forward=new T.Vector3(0,0,1)
  group.position.set(-600,0,550);group.scale.z=-1;scene.add(group)
  const make=tier=>layers.createBowFX(T,group,{tier,night:host.night,height:(x,y)=>host.height(x-600,550-y)})
  const tails=[]
  let tier=host.grade(),fx=make(tier)
  // 只在下一次起手換筆，搭箭與弓弦共用。上次已射出的箭、箭雨及定身各自播完。
  function prepare(){
    const next=host.grade()
    if(next===tier)return
    if(fx.lingering)tails.push(fx)
    else fx.dispose()
    tier=next
    fx=make(tier)
  }
  function drain(dt){
    for(let i=tails.length-1;i>=0;i--){
      const old=tails[i]
      old.update(dt,null)
      if(!old.lingering){old.dispose();tails.splice(i,1)}
    }
  }
  let hand,bow,cord,root,rest=0
  function pose(actor,base,motion,time,dt=0,facing=host.P?.head){
    const next=actor.getObjectByName('trial-bow')
    if(root!==actor||bow!==next){
      root=actor;bow=next;hand=null
      actor.traverse(o=>{if(o.isBone&&o.name.endsWith('RightHand'))hand=o})
      const str=bow?.getObjectByName('bowString')
      cord=str&&stringer(T,str)
    }
    arrows.forEach(a=>a.visible=false)
    if(!bow||!hand)return {base,tip:[base[0],base[1]+1,base[2]]}
    const vec=(o,v)=>group.worldToLocal(o.localToWorld(new T.Vector3(...v)))
    group.updateWorldMatrix(true,false)
    const string=vec(hand,HOOK.hand),dir=vec(bow,[HOOK.side,HOOK.lift,0]).sub(string).normalize()
    let drawn=false
    motion?.nock.forEach(([lo,hi],i)=>{
      if(time<lo||time>=hi)return
      if(!arrows[i]){arrows[i]=arrow(T);group.add(arrows[i])}
      const a=arrows[i]
      a.visible=drawn=true
      a.position.copy(string)
      a.quaternion.setFromUnitVectors(forward,dir)
      if(motion.nock.length===3)a.rotateY((i-1)*.035)
    })
    cord?.(drawn?bow.worldToLocal(group.localToWorld(string.clone())):null,dt)
    return {base,facing,string:string.toArray(),tip:string.clone().addScaledVector(dir,ARROW).toArray(),
      ends:[1,-1].map(i=>vec(bow,[0,.531*i,-.1945]).toArray())}
  }
  function hide(){arrows.forEach(a=>a.visible=false);cord?.(null,1)}
  function dispose(){
    for(const old of tails)old.dispose()
    tails.length=0
    hide();fx.dispose();group.removeFromParent?.();scene.remove(group)
    // 遠端可能從第二箭才入鏡。只釋放實際搭過的箭，跳過空索引。
    arrows.forEach(a=>a.traverse(o=>{o.geometry?.dispose();o.material?.dispose()}))
  }
  return {get fx(){return fx},prepare,drain,pose,hide,dispose,get live(){return tails.length>0||fx.mesh.visible||arrows.some(a=>a.visible)}}
}

export function remoteArchery(host,r,clip,motion,serial,id,at,k,mobs,old,sound){
  const {T}=host,S=NEW[id],time=timing(id,{atkSpeed:1/k}),origin=[r.x,r.y,Math.PI-r.f]
  const rig=old?.rig||archery(host)
  old?.dispose(!!old.rig)
  rig.prepare()
  const act=r.mix.clipAction(clip)
  let stopAt=0,elapsed=-1,pose,cut=false,begun=false,rows,mark,readOnce=false,held=S.hold?.max||0
  const expiry=S.cast*k+(S.hold?.max||0)+(S.delay||0)+(S.n-1)*time.gap+(S.shape.range||0)/(S.shape.speed||1)+2.5
  let lastRelease=-Infinity
  const fx=id==='bowTriple'&&sound?{...rig.fx,
    hit(n,p,info){rig.fx.hit(n,p,info);sound('hit'+info.shot)},
    shot(n,q,pos){rig.fx.shot(n,q,pos);lastRelease=elapsed;sound('arrow'+q.hit.i)}
  }:rig.fx
  const shot=layers.remoteBow(fx,{id,serial,k,origin,pose:()=>pose,held})
  const near=m=>m?.g&&Math.hypot(m.X-r.x,m.Y-r.y)<(S.shape.range||S.shape.dist)+8
  return {
    rig,id,serial,fx:rig,posing:false,released:false,
    covers:m=>near(m)&&(!rows||rows.some(q=>q[0]===m.net?.id&&q[1]===m.net?.gen)),
    read(phase,v,stamp){
      if(cut||stamp-at>expiry*1000)return
      if(phase===2&&!stopAt){
        if(v===0){cut=true;return}
        if(Number.isSafeInteger(v)&&v>0&&v<S.n&&S.shape.t==='shot'){
          stopAt=v;shot.limit(v)
        }
        return
      }
      if(phase===3&&!readOnce){
        if(S.hold&&Number.isInteger(v)&&v>=250&&v<=3000){held=v/1000;shot.releaseAt(held);readOnce=true}
        if((S.shape.t==='spot'||S.move)&&Array.isArray(v)&&v.length===2&&v.every(Number.isSafeInteger)){
          const x=v[0]/100,y=v[1]/100
          if(Math.hypot(x-origin[0],y-origin[1])>(S.shape.dist||5)+2)return
          mark=[x,0,y];shot.markAt(mark);readOnce=true
        }
      }
      if(phase!==1||rows||!Array.isArray(v)||!v.length||v.length>16)return
      for(const q of v){
        if(!Array.isArray(q)||q.length!==5||!q.every(Number.isSafeInteger)||q.some(n=>n<0))return
        const [n,g,grade,ms,i]=q
        if(n>199||g>1e9||grade>3||ms>expiry*1000||ms<time.at*1000-2||i>=S.n)return
      }
      rows=v
      rows.forEach(([n,g,grade,ms,i],j)=>{
        const m=mobs[n]
        if(near(m)&&m.net?.gen===g)shot.receipt(j,[m.X,m.g.position.y+(id==='bowRain'?.75:(m.cb.h||.6)),m.Y],{shot:i,elite:!!m.cb.elite,...(id==='bowBind'?{target:m}:{})})
      })
    },
    pose(now){
      elapsed=(now-at)/1000
      this.released=false
      if(cut||r.anim.n==='Death_A'||elapsed>expiry)return false
      if(r.armIn!=='bo'&&!stopAt){
        if(!shot.fired)return false
        stopAt=shot.fired;shot.limit(stopAt)
      }
      if(elapsed<0)return true
      // 旁聽頁卡格後不可一次追播三箭，否則 60 ms 的同音間隔會吞掉下一箭。
      // 只移動旁聽端弓姿勢和離弦的共同時鐘，施放端與傷害照舊。
      if(id==='bowTriple'&&sound&&shot.fired<(stopAt||S.n)&&elapsed<time.cast){
        const next=time.at+shot.fired*time.gap
        if(elapsed>=next){
          if(elapsed-lastRelease<.06)elapsed=next-1e-5
          else if(elapsed-next>Math.max(0,time.gap-.065)){
            const excess=elapsed-next
            at+=excess*1000
            elapsed=next
          }
        }
      }
      if(!begun){
        begun=this.posing=true;r.cur?.fadeOut(.05)
        act.reset().setLoop(T.LoopOnce,1).fadeIn(.05).play();act.timeScale=0;r.cur=act
      }
      if(this.posing){
        act.time=bowTime({S,time,held:elapsed,t:Math.max(0,elapsed-held)})
        if(elapsed>=held+time.cast||(stopAt&&shot.fired>=stopAt)){this.posing=false;this.released=true;rig.hide()}
      }
      return true
    },
    draw(dt){
      if(!begun||cut)return
      const base=S.move&&mark?mark:[r.x,r.g.position.y,r.y]
      pose=this.posing?rig.pose(r.root,base,motion,act.time,dt,origin[2]):null
      shot.update(elapsed)
      rig.drain(dt)
    },
    dispose(keep=false){
      if(r.cur===act){act.stop();r.cur=null}
      if(keep)rig.hide();else rig.dispose()
    }
  }
}

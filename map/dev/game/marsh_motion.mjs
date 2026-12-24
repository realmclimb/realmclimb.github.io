import {MARSH_STEP,pivotFeet,calibratedClip,fitMarsh,seatMarsh,marshFloor} from './marsh_rig.mjs'
import {limbReach,limbFeet} from '../animation/limb_reach.mjs'
// 沼背獸沿用既有首領 AI 與動作鍵。只重排片段，不動預警、命中、位移或收招的計時。
function remap(T,source,keys,name){
  const time=t=>{
    let i=1
    while(i<keys.length-1&&t>keys[i][0])i++
    const [a,b]=keys[i-1],[c,d]=keys[i]
    return b+(d-b)*(t-a)/(c-a)
  }
  const tracks=source.tracks.map(track=>{
    const next=track.clone()
    for(let i=0;i<next.times.length;i++)next.times[i]=time(next.times[i])
    return next
  })
  return new T.AnimationClip(name,-1,tracks)
}
export function movesFor(T,raw,moves){
  const clips={}
  for(const [id,c] of Object.entries(raw)){
    const clip=calibratedClip(T,id,c)
    clip.name='marsh_'+id
    clips[id]=clip
  }
  const {idle,walk,hit,death,emerge,warn,tailswipe,lunge}=clips
  const run=calibratedClip(T,'walk',raw.walk,true)
  const out={boar_idle:idle,boar_walk:walk,boar_trot:run,boar_hit1:hit,boar_hitHeavy:hit,
    boar_deathL:death,boar_deathR:death,emerge,warn}
  for(const [id,m] of Object.entries(moves)){
    const off=m.off||0,start=off+m.wind,end=start+m.strike,stop=end+m.recover
    if(id==='boar_charge'){
      // 先壓低，最後 0.14 秒接到起跑姿勢，0.90～1.25 的衝咬走完 AI 的突進區間。
      const charge=remap(T,lunge,[[0,off],[.90,start],[1.25,end],[2.30,stop]],id)
      const pre=new Map(warn.tracks.map(t=>[t.name,t.createInterpolant()]))
      for(const track of charge.tracks){
        const it=pre.get(track.name),size=track.getValueSize()
        for(let i=0;i<track.times.length;i++){
          const t=track.times[i]
          if(t>=start)break
          const v=it.evaluate(t-off),k=Math.min(1,(start-t)/.14),j=i*size
          if(size===4)T.Quaternion.slerpFlat(track.values,j,track.values,j,v,0,k)
          else for(let n=0;n<size;n++)track.values[j+n]+=(v[n]-track.values[j+n])*k
        }
      }
      // A line attack has no fixed contact key. Keep the lips apart until
      // the actual sweep hits, or close on the way into recovery on a miss.
      const mouth=charge.tracks.find(t=>t.name==='marshSkin.morphTargetInfluences[0]')
      mouth.times.forEach((t,i)=>{
        if(t>=start&&t<end)mouth.values[i]=Math.max(mouth.values[i],.32)
      })
      out[m.clip]=charge
    }else{
      const attack=id==='boar_kick'?calibratedClip(T,'kick',raw.tailswipe):tailswipe
      out[m.clip]=remap(T,attack,[[0,off],[.4,start],[.53,start+m.at],[.75,end],[1.6,stop]],id)
    }
  }
  return out
}
export async function marshModel(ctx){
  const {THREE:T,loadGLB,loadJSON,prepModel,SPEC,MOBCB}=ctx
  const [base,raw]=await Promise.all([loadGLB('g/marsh.json'),loadJSON('g/marsh_moves.json')])
  const spec={...SPEC.boar,len:SPEC.boar.len*1.45}
  const {g,k}=prepModel({scene:T.SkeletonUtils.clone(base.scene)},spec)
  fitMarsh(T,g,k)
  const mix=new T.AnimationMixer(g.children[0]),acts={}
  for(const [key,clip] of Object.entries(movesFor(T,raw,MOBCB.marsh.moves)))acts[key]=mix.clipAction(clip)
  acts.boar_idle.play()
  const combat=marshCombat(ctx,MOBCB.marsh,mix,acts)
  function ground(baseY=ctx.gridH(g.position.x+600,550-g.position.z)){
    seatMarsh(g,ctx.gridH,baseY)
  }
  // 走、跑依這一格實際位移推進步相。切換時保留對角腳，不沿用野豬的隨機起步相位。
  const pivot=pivotFeet(T,g)
  let previous=null,lastYaw=g.rotation.y
  function advance(m,dt,distance){
    const c=m.cb,action=acts[c.anim]
    const yaw=g.rotation.y
    const turn=Math.abs(Math.atan2(Math.sin(yaw-lastYaw),Math.cos(yaw-lastYaw)))
    lastYaw=yaw
    const turning=distance<dt*2&&turn>dt*.45
    if(action===acts.boar_walk||action===acts.boar_trot){
      const duration=action.getClip().duration
      if(action!==previous)action.time=previous?previous.time:0
      action.timeScale=0
      action.time=(action.time+Math.min(turning?Math.max(distance,turn*.76):distance,dt*10)*duration/(action===acts.boar_walk?MARSH_STEP.walk:MARSH_STEP.run))%duration
      previous=action
    }else previous=null
    mix.update(dt)
    combat.sync(m,dt)
    const locomotion=!!previous||action===acts.boar_idle
    pivot(yaw,turning&&locomotion,dt,locomotion)
    ground(previous?ctx.gridH(m.X,m.Y):-Infinity)
    g.position.y-=c.sink||0
  }
  return {spec,g,k,mix,acts,combat,ground,advance}
}

// 出水只使用演出模型，不把戰鬥實體放入深水。落點在水門東岸的真實水線。
// 原鏡頭 (694,680) 已屬高地；同一河岸隨潮位向東西移動。
export function riseSite(gridH,waterAt){
  const y=668
  let x=667
  while(x<675 && waterAt(x,y)-gridH(x,y)>.1)x+=.05
  if(x>=675||x<=667)return null
  return {x:x-.05,y,w:waterAt(x-.05,y)}
}

function bankOf(site,gridH){
  // The water mask can end before the slope rises above high tide.
  // Carry the forepaws onto dry terrain and release buoyancy as they land.
  let bank=site.x
  while(bank<site.x+2&&gridH(bank,site.y)<site.w+.16)bank+=.05
  return bank
}
export function emergePose(g,site,seconds,gridH){
  const t=Math.max(0,Math.min(2,seconds))
  const t1=Math.min(t/.85,1),t2=Math.max(0,Math.min(1,(t-.45)/1.55))
  const rise=t1*t1*(3-2*t1),step=t2*t2*(3-2*t2)
  const bank=bankOf(site,gridH)
  const x=site.x-2.35+(bank-site.x+2.35)*step
  // lift：演出途中換潮，還浮著的時候跟著現在的水面，踩上岸後交還給坡面
  const z=site.w+(site.lift||0)*(1-step)-1.42+rise*.94-step*step*1.05
  g.position.set(x-600,z,550-site.y)
  const along=(gridH(x+.95,site.y)-gridH(x-.95,site.y))/1.9
  const across=(gridH(x,site.y+.7)-gridH(x,site.y-.7))/1.4
  g.rotation.set(-Math.atan(along)+.015*step**3,Math.PI/2,Math.atan(across/Math.hypot(1,along)),'YXZ')
  seatMarsh(g,gridH,z)
}

// 上岸的四隻腳。原片只有身體在坡上滑，腳的姿勢幾乎不變：照身體走過的距離一對一對往前跨，踩著的腳釘在坡面上不動。
// 每半步身體走三十六公分上下，走完剛好一對收在身體底下；還浮在水裡、腳搆不到河床時照原片划水。
export function shoreSteps(T,g){
  const skin=g.getObjectByProperty('isSkinnedMesh',true)
  if(!skin)return{step(){},restore(){}}
  g.updateMatrixWorld(true)
  const reach=limbReach(T),feet=limbFeet(T,skin,skin.getWorldScale(new T.Vector3()).x),home=new T.Vector3()
  const joints=skin.skeleton.bones.map(b=>[b,new T.Quaternion()]),at=new T.Vector3(),hip=new T.Vector3(),ahead=new T.Vector3(),inv=new T.Quaternion(),flat=new T.Quaternion()
  const sat=x=>Math.max(0,Math.min(1,x)),ease=x=>(x=sat(x),x*x*(3-2*x))
  let used=false,last=-1,grip=0,sag=0,sink=0,bump=0
  function restore(){if(used)for(const[b,q]of joints)b.quaternion.copy(q);used=false}
  function step(site,seconds,gridH){
    let dt=0
    if(seconds<last)grip=sag=sink=bump=0
    const start=site.x-2.35-600,total=bankOf(site,gridH)-site.x+2.35,half=Math.max(4,Math.round(total/.36)),h=total/half,gone=sat((g.position.x-start)/total)*half,j=Math.min(half-1,Math.floor(gone)),u=gone-j
    const floor=(x,z)=>marshFloor(gridH,x,z)   // 踩在畫面上看得到的三角坡面，不是雙線性高度，斜岸兩者差到六公分
    for(const o of joints)o[1].copy(o[0].quaternion)
    used=true
    for(const f of feet){
      const swing=(f.front===(f===feet[0]||f===feet[2]))===(j%2===0)
      // 這一對踩著：釘在半步中間；跨著：從上一個落點走到下一個，頭尾直上直下
      const from=(swing?j-.5:j+.5),to=Math.min(half,swing?j+1.5:j+.5),k=swing?ease((u-.14)/.66):0
      home.set(f.home[0],0,f.home[1]*(f.front?.7:1)).applyQuaternion(g.quaternion)   // 坡很陡，前後腳的水平距離跟著縮短
      const x=start+h*(from+(to-from)*k)+home.x,z=550-site.y+home.z
      f.x=x;f.z=z;f.y=swing?.1*Math.sin(Math.PI*u)**1.2:0
    }
    // 一次跳很遠（重看、跳段）就直接擺好，不從上一次的狀態接
    const cut=last<0||seconds<last||seconds-last>.12
    dt=cut?1:seconds-last;last=seconds
    g.updateMatrixWorld(true)
    let need=0,near=0
    for(const f of feet){
      hip.setFromMatrixPosition(f.upper.matrixWorld)
      const flatness=Math.hypot(f.x-hip.x,f.z-hip.z),room=.95*f.len
      f.goal=floor(f.x,f.z)+f.high+f.y
      const low=hip.y-f.goal-Math.sqrt(Math.max(0,room*room-Math.min(room*.9,flatness)**2))
      if(!f.y)need=Math.max(need,low)
      if(low<.8)near++
    }
    // 至少兩隻腳快碰到河床才開始站：之前浮在水裡。身體跟著放低一點，不是把腿拉直去搆
    if(near<2&&!grip){for(const f of feet)if(f.last)for(const o of f.last)o.q.copy(o.b.quaternion);return}
    grip=cut?1:Math.min(1,grip+dt*9)
    const to=Math.max(0,Math.min(.2,need))
    if(cut){sag=to;sink=0}else for(let n=Math.ceil(dt*90),k=0;k<n;k++){sink+=((to-sag)*420-sink*40)*(dt/n);sag=Math.max(0,sag+sink*dt/n)}
    if(cut)bump=0;else bump*=Math.exp(-dt*11)
    g.position.y+=bump-sag*ease(grip)
    g.updateMatrixWorld(true)
    const w=ease(grip)
    for(const f of feet){
      at.setFromMatrixPosition(f.end.matrixWorld)
      f.end.parent.getWorldQuaternion(inv).invert()
      f.end.quaternion.slerp(inv.multiply(flat.copy(g.quaternion).multiply(f.flat)),w)
      for(const o of f.toes)o.b.quaternion.slerp(o.q,w)
      f.end.updateMatrixWorld(true)
      ahead.set(0,0,f.front?-1:1).applyQuaternion(g.quaternion)
      reach(f,(f.x-at.x)*w,(f.goal-at.y)*w,(f.z-at.z)*w,ahead,w)
      const miss=(f.y+.002-f.lowest(floor))*w
      if(Math.abs(miss)>.001)reach(f,0,miss,0,ahead,w)
      // 每節一格最多轉三十三度（六十分之一秒），換步再快也不甩腿
      f.last??=[f.upper,f.end.parent,f.end].map(b=>({b,q:new T.Quaternion()}))
      let late=false
      for(const o of f.last){
        const a=o.b.quaternion.angleTo(o.q),most=.576*Math.max(1,dt*60)
        if(!cut&&a>most)o.b.quaternion.slerp(o.q,1-most/a)
        if(!cut&&a>most)late=true
      }
      f.upper.updateMatrixWorld(true)
      // 被限住、還沒追到落點的腳先提著，不准半路擦到坡面
      at.setFromMatrixPosition(f.end.matrixWorld)
      const low=f.lowest(floor)
      if(late&&low<.034&&Math.hypot(at.x-f.x,at.z-f.z)>.012)reach(f,0,.034-low,0,ahead,w)
      for(const o of f.last)o.q.copy(o.b.quaternion)
    }
    // 身體落到坡上那一兩格，腿來不及屈：由身體頂高一點再慢慢沉下去，腳不插進坡裡
    const deep=-Math.min(0,...feet.map(f=>f.lowest(floor)))*w
    if(deep>.001){bump+=deep;g.position.y+=deep;g.updateMatrixWorld(true)}
  }
  return{step,restore}
}

// 獨立的演出分身只共用網格與材質。即使正式首領在 1.4 秒時生成，也不會搶走出水骨架。
export function riseActor({THREE:T,scene,gridH,waterAt},boss){
  const site=riseSite(gridH,waterAt)
  if(!site)return null
  const g=T.SkeletonUtils.clone(boss.g)
  const mix=new T.AnimationMixer(g.children[0])
  const act=mix.clipAction(boss.acts.emerge.getClip())
  act.setLoop(T.LoopOnce,1)
  act.clampWhenFinished=true
  act.play()
  const paws=shoreSteps(T,g)
  let done=false,last=-1
  function dispose(){
    if(done)return
    done=true
    scene.remove(g)
    mix.stopAllAction()
    mix.uncacheRoot(g.children[0])
  }
  function sample(t){
    if(done)return
    if(t>=2.2){dispose();return}
    const next=Math.max(0,Math.min(2,t))
    // r128 setTime 會先清零；LoopOnce 已暫停時重設會卡回首格。
    if(next===last)return
    paws.restore()
    if(next<last)act.reset().play()
    // 換潮時水面一格就升降一公尺，身體慢慢跟上，不一格跳過去，也不留在原本的水位半沉半浮
    const gap=waterAt(site.x,site.y)-site.w-(site.lift||0),dt=next>last&&last>=0?next-last:0
    site.lift=(site.lift||0)+Math.max(-1.6*dt,Math.min(1.6*dt,gap*(1-Math.exp(-dt*7))))
    mix.setTime(next)
    emergePose(g,site,next,gridH)
    paws.step(site,next,gridH)
    last=next
  }
  g.visible=true
  scene.add(g)
  sample(0)
  return {site,sample,dispose,g}
}

// 只給個人首領。地圖共用扇形判定會外加 0.12 rad，並保留近身全向命中。
// 甩尾用實際後半圓，近身同樣驗方向；後蹬及其他野獸沿用原規則。
const padding=.12
export function marshMoves(moves){
  const spin={...moves.boar_spin,shape:'cone',behind:1,dir:Math.PI,arc:Math.PI/2-padding,track:0}
  return {...moves,boar_spin:spin}
}
export function sweepHits(m,target){
  const c=m.cb,move=c.moves.boar_spin
  const x=target.X-m.X,y=target.Y-m.Y
  const radius=move.r+c.body*.5+.35
  return x*x+y*y<radius*radius && x*Math.sin(m.head)+y*Math.cos(m.head)<-1e-9
}

// 以真實預備段進度取樣。只有 wind 段縮短，出手與收招依原始秒數。
// 遊戲會將 c.t 歸零切段，不能以整段動畫乘上固定狂暴倍率。
export function actionTime(c,M){
  const off=M.off||0
  if(c.st==='wind')return off+M.wind*Math.min(1,c.t/c.wind)
  if(c.st==='strike')return off+M.wind+Math.min(c.t,M.strike)
  return off+M.wind+M.strike+Math.min(c.t,M.recover)
}

// 後掌踢出的兩束泥與碎草。落地弧沿兩腳各自的半邊扇面延展，
// 最外沿只取既有判定半徑，位置不回寫 AI。整場只配置一批碎片。
function kickSpray({THREE:T,scene,gridH},root){
  const feet=['rearFootL','rearFootR'].map(name=>root?.getObjectByName(name))
  if(!feet.every(Boolean))return
  const geo=new T.BufferGeometry(),count=36,segments=24,vertices=count*3+segments*6
  const pos=new T.BufferAttribute(new Float32Array(vertices*3),3)
  const colors=new T.BufferAttribute(new Float32Array(vertices*3),3)
  const seeds=[]
  for(let i=0;i<count;i++){
    const grass=i%3===0
    const color=new T.Color(grass?0xb7be54:i%3===1?0x714529:0xb78147)
    for(let j=0;j<3;j++)colors.setXYZ(3*i+j,color.r,color.g,color.b)
    seeds.push({start:new T.Vector3(),u:(i*13%count+.5)/count,speed:3+i*7%11,
      vy:.6+(i*17%11)*.19,w:grass?.015:.044,h:grass?.14:.063})
  }
  for(let i=count*3;i<vertices;i++)colors.setXYZ(i,.93,.61,.25)
  geo.setAttribute('position',pos);geo.setAttribute('color',colors)
  const mat=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,transparent:true,depthWrite:false})
  const mesh=new T.Mesh(geo,mat)
  mesh.frustumCulled=false;mesh.visible=false
  scene.add(mesh)
  let age=1,heading,half,radius,cx,cz
  function wave(i,side,u,progress,inner){
    const a=heading+(side?-1:1)*half*u
    const start=seeds[side].start
    const r=radius-(inner?.12:0)
    const x=start.x+(cx+Math.sin(a)*r-start.x)*progress
    const z=start.z+(cz-Math.cos(a)*r-start.z)*progress
    pos.setXYZ(i,x,gridH(x+600,550-z)+.092,z)
  }
  function tick(dt){
    if(age>=.36)return
    age+=dt
    mesh.visible=age<.36
    mat.opacity=Math.min(1,Math.max(0,(.36-age)*8))
    for(let i=0;i<count;i++){
      const {start,dx,dz,speed,vy,w,h}=seeds[i]
      const x=start.x+age*speed*dx,z=start.z+age*speed*dz
      const y=Math.max(gridH(x+600,550-z)+.025,start.y+age*(vy-11*age))
      const a=i+age*19,dy=Math.cos(a)*h,r=Math.sin(a)*h
      pos.setXYZ(3*i,x-w*dz,y,z+w*dx)
      pos.setXYZ(3*i+1,x+w*dz,y,z-w*dx)
      pos.setXYZ(3*i+2,x+dx*r,y+dy,z+dz*r)
    }
    // 兩道泥浪在原有判傷弧前收束，判傷格的提示線仍立即顯示。
    const progress=1-(1-Math.min(1,age/.29))**2
    for(let j=0;j<segments;j++){
      const i=count*3+j*6,side=j%2,u=(j-side)/segments,v=u+2/segments
      wave(i,side,u,progress,true);wave(i+1,side,u,progress,false);wave(i+2,side,v,progress,true)
      wave(i+3,side,v,progress,true);wave(i+4,side,u,progress,false);wave(i+5,side,v,progress,false)
    }
    pos.needsUpdate=true
  }
  function show(m,M){
    heading=m.head+M.dir;half=M.arc+padding;radius=M.r+m.cb.body*.5+.35
    cx=m.X-600;cz=550-m.Y
    for(let i=0;i<count;i++){
      const b=seeds[i]
      if(i<2)feet[i].getWorldPosition(b.start)
      else b.start.copy(seeds[i%2].start)
      const a=heading+(i%2?-1:1)*half*(.06+.89*b.u)
      b.dx=Math.sin(a);b.dz=-Math.cos(a)
    }
    age=0;tick(0)
  }
  return {show,tick,dispose(){scene.remove(mesh);geo.dispose();mat.dispose()}}
}

function groundPulse({THREE:T,scene,gridH}){
  const geo=new T.BufferGeometry(),segments=48
  const pos=new T.BufferAttribute(new Float32Array((segments+1)*6),3)
  const idx=[]
  for(let i=0;i<segments;i++){
    const j=2*i
    idx.push(j,j+1,j+2,j+2,j+1,j+3)
  }
  geo.setAttribute('position',pos)
  geo.setIndex(idx)
  const mat=new T.MeshBasicMaterial({color:0xffcb74,transparent:true,depthWrite:false,side:T.DoubleSide})
  const arc=new T.Mesh(geo,mat)
  arc.frustumCulled=false
  arc.visible=false
  scene.add(arc)
  let age=1
  function show(m,M){
    const radius=M.r+m.cb.body*.5+.35,half=M.arc+padding
    for(let i=0;i<=segments;i++){
      const a=m.head+M.dir+half*(2*i/segments-1)
      const dx=Math.sin(a),dy=Math.cos(a)
      for(let j=0;j<2;j++){
        const r=radius-(j?0:.19)
        const x=m.X+r*dx,y=m.Y+r*dy
        pos.setXYZ(i*2+j,x-600,gridH(x,y)+.08,550-y)
      }
    }
    pos.needsUpdate=true
    age=0
    arc.visible=true
    mat.opacity=.95
  }
  function tick(dt){
    if(!arc.visible)return
    age+=dt
    arc.visible=age<.28
    mat.opacity=.95*Math.max(0,1-age/.28)
  }
  return {show,tick,dispose(){scene.remove(arc);geo.dispose();mat.dispose()}}
}

// 演練與正式接線共用。初始化時將 moves 給此首領的 mobInit 建立預警，
// 判傷點用 sweepHits；每次 AI 更新後同步姿勢。提示獨立於命中或閃避，只播一次。
export function marshCombat(ctx,config,mix,acts){
  const moves=marshMoves(config.moves)
  const mouth=mix?.getRoot().getObjectByName('marshSkin')?.morphTargetInfluences
  let pulse,spray,fired=false
  function sync(m,dt){
    const c=m.cb,M=moves[c.mv]
    pulse?.tick(dt)
    spray?.tick(dt)
    if(!M||m.hide||(c.st!=='wind'&&c.st!=='strike'&&c.st!=='recover')){
      fired=false
      return
    }
    const act=acts[M.clip]
    if(c.st==='wind')fired=false
    const contact=!fired&&c.st==='strike'&&c.hitDone&&(c.mv==='boar_spin'||c.mv==='boar_kick')
    act.timeScale=0
    // 60 Hz 的第一個判傷格會略過 .14 或 .08，當格固定到接觸姿勢。
    act.time=contact?(M.off||0)+M.wind+M.at:actionTime(c,M)
    mix.update(0)
    if(mouth&&c.mv==='boar_charge'&&c.hitDone&&c.st!=='wind')mouth[0]=0
    if(contact){
      fired=true
      pulse??=groundPulse(ctx)
      pulse.show(m,M)
      if(c.mv==='boar_kick'){
        spray??=kickSpray(ctx,mix.getRoot())
        spray?.show(m,M)
      }
    }
  }
  // 在甩尾的命中分支使用，取代共用扇形的近身全向捷徑。傷害仍由呼叫端結算。
  function resolveSweep(m,target,onHit){
    const c=m.cb,M=moves.boar_spin
    if(m.hide||c.mv!=='boar_spin'||c.st!=='strike'||c.hitDone||c.t<M.at)return
    c.hitDone=true
    if(sweepHits(m,target))onHit(m,M)
    else c.miss=true
  }
  return {moves,sync,resolveSweep,dispose(){pulse?.dispose();spray?.dispose();pulse=spray=null}}
}

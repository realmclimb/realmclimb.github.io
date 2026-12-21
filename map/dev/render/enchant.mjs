// 附魔只消費戰鬥狀態，不計算傷害、魔力或持有時間。每個武器掛點一個通道。
import * as shader from './enchant_shaders.mjs'

export function swordSocket(sword, base, tip) {
  if (!sword?.parent || !sword.visible || sword.userData.pick) return false
  const {baseY, tipY} = sword.userData
  if (!(tipY > baseY)) return false
  sword.updateWorldMatrix(true, false)
  base.set(0,baseY,0).applyMatrix4(sword.matrixWorld)
  tip.set(0,tipY,0).applyMatrix4(sword.matrixWorld)
  return true
}

export function detailTier(distance, rank, low) {
  if (distance > (low ? 20 : 38) || rank >= (low ? 6 : 16)) return 0
  return !low && rank < 3 && distance < 13 ? 2 : 1
}

// 劍技另有原本的技能光效，不能用原拖影開關判斷普攻。
const bladeCasts=new Set(['cleave','pierce','dash','reap','flurry','judge','quake'])
export function swingWindow(atk, cast) {
  if (atk) {
    if (atk.A.fx === 'p' || atk.t < atk.hit-.125 || atk.t > atk.hit+.155) return 0
    return atk.A.heavy ? 2 : 1
  }
  if (!cast || !bladeCasts.has(cast.id)) return 0
  const s=cast.S, t=cast.t-s.at
  if (cast.id==='flurry') return t>=-.1 && t<=(s.n-1)*s.gap+.12 ? 1 : 0
  return t>=-.13 && t<=.15 ? (cast.id==='cleave' || cast.id==='judge' ? 2 : 1) : 0
}

const clamp=x=>Math.min(1,Math.max(0,x))
const uniform=value=>({value})
const count=24, subdivisions=4
function ribbon(T, uniforms) {
  const g=new T.BufferGeometry(), points=new T.BufferAttribute(new Float32Array(count*6*subdivisions),3)
  const uv=new T.BufferAttribute(new Float32Array(count*4*subdivisions),2)
  g.setAttribute('position',points.setUsage(T.DynamicDrawUsage))
  g.setAttribute('uv',uv.setUsage(T.DynamicDrawUsage))
  const indices=[]
  for(let j=0;j<count*subdivisions-1;j++){const i=j*2;indices.push(i,i+1,i+2,i+2,i+1,i+3)}
  g.setIndex(indices)
  const m=new T.Mesh(g,new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,blending:T.AdditiveBlending,uniforms,
    vertexShader:shader.ribbonVertex,fragmentShader:shader.ribbonFragment,
  }))
  m.visible=m.frustumCulled=false
  m.renderOrder=8
  const time=new Float32Array(count), last=new T.Vector3(),p=last.clone()
  const samples=new Float32Array(count*6)
  let n=0, length=.2, token=null
  function step(dt,kind,id,base,tip){
    for(let i=0;i<n;i++) time[i]+=dt
    while(n && time[n-1]>=length)n--
    if(kind && (id!==token || last.distanceToSquared(tip)>4)){ n=0; token=id }
    if(kind && (!n || last.distanceToSquared(tip)>.000008)){
      length=kind===2?.31:.205
      last.copy(tip)
      samples.copyWithin(6,0,(count-1)*6)
      time.copyWithin(1,0,count-1)
      time[0]=0
      p.lerpVectors(base,tip,kind===2?-.07:.17)
      p.toArray(samples,0)
      p.lerpVectors(base,tip,kind===2?1.46:1.16)
      p.toArray(samples,3)
      n=Math.min(count,n+1)
      points.needsUpdate=true
    }
    m.visible=n>1
    if(!m.visible)return
    // 兩刃各自做 Catmull-Rom，低幀率下也避免刀弧呈多邊形。
    let k=0
    for(let i=0;i<n-1;i++){
      const a=Math.max(0,i-1)*6,b=i*6,c=b+6,d=Math.min(n-1,i+2)*6
      for(let j=0;j<subdivisions;j++,k++){
        const t=j/subdivisions,t2=t*t,t3=t2*t
        const w0=t2-.5*(t+t3), w1=1-2.5*t2+1.5*t3, w2=.5*t+2*t2-1.5*t3, w3=.5*(t3-t2)
        for(let h=0;h<6;h++){
          points.array[6*k+h]=samples[a+h]*w0+samples[b+h]*w1+samples[c+h]*w2+samples[d+h]*w3
        }
        const age=(time[i]+(time[i+1]-time[i])*t)/length
        uv.setXY(k*2,0,age)
        uv.setXY(k*2+1,1,age)
      }
    }
    for(let h=0;h<6;h++)points.array[6*k+h]=samples[6*(n-1)+h]
    uv.setXY(k*2,0,1)
    uv.setXY(k*2+1,1,1)
    points.needsUpdate=uv.needsUpdate=true
    g.setDrawRange(0,k*6)
  }
  return {mesh:m,step,clear(){n=0;token=null;m.visible=false}}
}

// 僅高畫質本機火劍取樣 256² 的當前畫面，不另繪場景，不取樣上一幀。
function heatPatch(T,blade,u) {
  const xy=new T.Vector2(),p=new T.Vector3()
  // 地圖 WebGL 畫布不帶 alpha，WebGL2 從 RGB 畫布拷貝到 RGBA 會報 INVALID_OPERATION。
  const patch=new T.DataTexture(null,256,256,T.RGBFormat)
  patch.magFilter=patch.minFilter=T.LinearFilter
  patch.generateMipmaps=false
  u.screenPatch=uniform(patch)
  u.corner=uniform(xy)
  u.warp=uniform(0)
  blade.onBeforeRender=(renderer,scene,camera)=>{
    u.warp.value=0
    if(u.ice.value || blade.material.defines.SIMPLE || renderer.getRenderTarget())return
    const {width:w,height:h}=renderer.domElement
    if(w<256||h<256)return
    p.lerpVectors(u.base.value,u.tip.value,.5).project(camera)
    if(Math.abs(p.x)>1.1||Math.abs(p.y)>1.1||Math.abs(p.z)>1)return
    xy.set(Math.max(0,Math.min(w-256,Math.floor((1+p.x)*w*.5)-128)),
           Math.max(0,Math.min(h-256,Math.floor((1+p.y)*h*.5)-128)))
    renderer.copyFramebufferToTexture(xy,patch)
    u.warp.value=1
  }
  return patch
}

function surface(T,quad,burn) {
  const uniforms={burn:uniform(+burn),level:uniform(0),ice:uniform(0)}
  const mesh=new T.Mesh(quad,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:burn?T.NormalBlending:T.AdditiveBlending,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:shader.surfaceVertex,fragmentShader:shader.surfaceFragment,
  }))
  mesh.visible=false
  mesh.rotation.x=-Math.PI/2
  return mesh
}

// 避免把骨架或材質寫回怪物。只留三筆可見的命中殘效，重打同一隻會刷新。
function residue(T,group,quad) {
  const burn=surface(T,quad,true)
  const frost=new T.SkinnedMesh(quad,new T.ShaderMaterial({
    skinning:true,uniforms:{level:uniform(0),scale:uniform(1)},transparent:true,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-1,depthWrite:false,
    vertexShader:shader.skinVertex,fragmentShader:shader.skinFragment,
  }))
  frost.frustumCulled=frost.visible=false
  frost.matrixAutoUpdate=false
  const flare=new T.Mesh(quad,new T.ShaderMaterial({
    uniforms:{ice:uniform(0),level:uniform(0)},transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,vertexShader:shader.flareVertex,fragmentShader:shader.flareFragment,
  }))
  flare.visible=false
  flare.renderOrder=9
  group.add(burn,frost,flare)
  let source=null,age=0,life=0,owner=null
  function clear(){
    burn.visible=frost.visible=flare.visible=false
    source=owner=frost.skeleton=null
    frost.geometry=quad
    life=0
  }
  function show(ice,root,point,floor,heavy){
    clear()
    age=0
    owner=root
    flare.visible=true
    flare.position.copy(point)
    flare.scale.setScalar(heavy?1.78:1.21)
    flare.material.uniforms.ice.value=+ice
    if(!ice){
      burn.position.set(point.x,floor+.016,point.z)
      burn.scale.setScalar(heavy?1.85:1.32)
      burn.visible=true
      life=1.65
    }else{
      root?.traverseVisible(o=>{
        if(o.isSkinnedMesh && (!source || o.geometry.attributes.position.count>source.geometry.attributes.position.count))source=o
      })
      if(!source){life=.29;return}
      frost.geometry=source.geometry
      frost.skeleton=source.skeleton
      frost.bindMatrix.copy(source.bindMatrix)
      frost.visible=true
      life=.86
    }
  }
  function step(dt){
    if(!life)return
    age+=dt
    if(age>=life || (source && (!source.parent || !owner.visible || !source.visible))){clear();return}
    flare.material.uniforms.level.value=clamp(1-age/.29)
    flare.visible=age<.29
    if(source){
      source.updateWorldMatrix(true,false)
      frost.matrix.copy(source.matrixWorld)
      frost.matrixWorldNeedsUpdate=true
      frost.bindMatrixInverse.copy(source.bindMatrixInverse)
      frost.material.uniforms.scale.value=frost.matrix.getMaxScaleOnAxis()
      frost.material.uniforms.level.value=clamp(age*18)*clamp(1.5-age/life*1.5)
    }else burn.material.uniforms.level.value=1-age/life
  }
  return {show,step,clear,get target(){return owner},get active(){return life>0}}
}

export function createEnchantFX(T,scene,contact) {
  const group=new T.Group(),quad=new T.PlaneGeometry(1,1)
  group.name='weaponEnchant'
  scene.add(group)
  const slots=new Map(), marks=[], order=[]
  let cursor=0,clock=0,low=false
  const tmp=new T.Vector3()
  function slot(local){
    const base=new T.Vector3(),tip=base.clone()
    const u={clock:uniform(0),base:uniform(base),tip:uniform(tip),ice:uniform(0),
      width:uniform(.032),level:uniform(0),pulse:uniform(0)}
    const material=defines=>new T.ShaderMaterial({
      defines,uniforms:u,transparent:true,depthWrite:false,
      vertexShader:shader.bladeVertex,fragmentShader:shader.bladeFragment,
    })
    const full=material(local?{HEAT:1}:{}),simple=material({SIMPLE:1})
    const blade=new T.Mesh(quad,full)
    blade.frustumCulled=false
    blade.renderOrder=9
    // 把冰晶與熾熱邊緣投在原武器三角面，保持刀尖與護手的實際輪廓。
    const steel=new T.Mesh(quad,new T.ShaderMaterial({
      uniforms:u,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
      vertexShader:shader.steelVertex,fragmentShader:shader.steelFragment,
    }))
    steel.matrixAutoUpdate=false
    steel.frustumCulled=false
    steel.renderOrder=10
    const patch=local?heatPatch(T,blade,u):null
    const trail=ribbon(T,u),light=surface(T,quad,false)
    group.add(blade,trail.mesh,light,steel)
    let element=null,level=0,opening=false,pending=false,elapsed=0,positioned=false,last=null
    function set(next){
      if(next!=='ice' && next!=='fire' && next!==null)return false
      if(next===(opening?element:null))return false
      if(next){
        if(element && element!==next){
          if(positioned)contact?.element(base,element==='ice','end',6)
          trail.clear()
          level=0
        }
        element=next
        u.ice.value=+(next==='ice')
      }
      opening=!!next
      pending=true
      return true
    }
    function hide(){
      blade.visible=light.visible=steel.visible=positioned=false
      steel.geometry=quad
      trail.clear()
    }
    hide()
    function sample(item,read,floor,kind,token,width){
      if(item!==last){hide();last=item}
      if(!element || !item || !read(item,base,tip)){hide();return false}
      const model=item.children?.[0]
      steel.visible=false
      if(model?.isMesh && read===swordSocket){
        model.updateWorldMatrix(false,false)
        steel.matrix.copy(model.matrixWorld)
        steel.matrixWorldNeedsUpdate=true
        steel.geometry=model.geometry
        steel.visible=true
      }
      s.floor=floor
      s.kind=kind
      s.token=token
      u.width.value=width
      return true
    }
    function step(dt,tier){
      const ice=element==='ice'
      level=clamp(level+dt*(opening?3.4:-2.75))
      if(!tier || !element || (!level && !opening)){
        hide()
        if(!level && !opening)element=null
        return
      }
      positioned=blade.visible=true
      steel.visible=steel.visible && tier===2
      blade.material=tier===2?full:simple
      u.level.value=level
      u.pulse.value=1-Math.abs(level*2-1)
      u.clock.value=clock
      light.visible=tier===2 || local
      light.position.lerpVectors(base,tip,.55)
      light.position.y=s.floor+.025
      light.scale.setScalar(1.54+.55*u.pulse.value)
      light.material.uniforms.ice.value=+ice
      light.material.uniforms.level.value=level*(.63+.6*u.pulse.value)
      if(pending){
        tmp.lerpVectors(base,tip,.57)
        contact?.element(tmp,ice,opening?'start':'end',tier===1?4:14)
        pending=false
      }
      if(tier===2 || local){
        trail.step(dt,opening?s.kind:0,s.token,base,tip)
        elapsed+=dt
        const gap=s.kind?.022:ice?.086:.036
        if(elapsed>gap && opening && level>.45){
          elapsed%=gap
          tmp.lerpVectors(base,tip,s.kind?.95: .18+.79*((clock*9.13)%1))
          contact?.element(tmp,ice,s.kind?'slash':'idle',tier===1?1:s.kind?3:1)
        }
      }else trail.clear()
    }
    function dispose(){
      group.remove(blade,light,trail.mesh,steel)
      for(const m of [full,simple,steel.material,trail.mesh.material,trail.mesh.geometry,light.material,patch])m?.dispose()
    }
    const s={set,sample,step,dispose,local,base,kind:0,token:null,distance:0,floor:0,ready:false,
      get active(){return !!element},get enabled(){return opening?element:null}}
    return s
  }
  function set(id,value,local=false){
    let s=slots.get(id)
    if(!s){
      if(value!=='ice' && value!=='fire')return false
      s=slot(local)
      slots.set(id,s)
    }
    return s.set(value)
  }
  // read(item,base,tip) 可換成弓臂、杖頭或自訂骨點；雙刀各用一個 id。
  function sample(id,item,floor,kind=0,action=null,read=swordSocket,width=.023){
    const s=slots.get(id)
    if(s)s.ready=s.sample(item,read,floor,kind,action,width)
  }
  function hit(id,root,point,floor,heavy=false){
    const s=slots.get(id)
    if(!s?.enabled)return
    const ice=s.enabled==='ice'
    contact?.element(point,ice,'hit',low?9:heavy?30:19)
    if(low && !s.local)return
    let effect=marks.find(m=>m.target===root)
    if(!effect){
      if(marks.length<3){effect=residue(T,group,quad);marks.push(effect)}
      else effect=marks[cursor++%marks.length]
    }
    effect.show(ice,root,point,floor,heavy)
  }
  function remove(id){
    slots.get(id)?.dispose()
    slots.delete(id)
  }
  function step(dt,camera,isLow=false){
    low=isLow
    clock+=dt
    order.length=0
    for(const [id,s] of slots){
      if(!s.active){remove(id);continue}
      s.distance=s.local?-1:s.ready?s.base.distanceTo(camera.position):Infinity
      order.push(s)
    }
    if(order.length>1)order.sort(nearer)
    for(let i=0;i<order.length;i++){
      const s=order[i]
      s.step(dt,s.ready?detailTier(s.distance,i,low):0)
      s.ready=false
    }
    for(const m of marks)m.step(dt)
  }
  function dispose(){
    for(const s of slots.values())s.dispose()
    slots.clear()
    scene.remove(group)
    for(const m of marks)m.clear()
    group.traverse(o=>o.material?.dispose())
    quad.dispose()
    order.length=marks.length=0
  }
  return {group,set,sample,hit,step,remove,dispose,get active(){return slots.size>0||marks.some(hasMark)}}
}
function nearer(a,b){return a.distance-b.distance}
function hasMark(m){return m.active}

// 本機單劍轉接。共用現有角色與接觸點，沒有攻擊時的格擋、彈反不產生附魔命中。
export function playerChannel(T,scene,contact) {
  const fx=createEnchantFX(T,scene,contact)
  return {
    set(value){return fx.set('hero',value,true)},
    get active(){return fx.active},
    step(dt,camera,cb,floor,low,creating) {
      fx.sample('hero',cb.dead||creating?null:cb.sword,floor,swingWindow(cb.atk,cb.cast),cb.atk||cb.cast)
      fx.step(dt,camera,low)
    },
    hit(m,point,heavy) {fx.hit('hero',m.g,point,m.y,heavy)},
    dispose:fx.dispose,
  }
}

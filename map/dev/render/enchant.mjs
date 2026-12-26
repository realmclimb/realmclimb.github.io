// 附魔只消費戰鬥狀態，不計算傷害、魔力或持有時間。每個武器掛點一個通道。
import { strikeClip } from '../game/strike_times.mjs'
import * as shader from './enchant_shaders.mjs'
import * as rich from './enchant_rich.mjs'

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
    if (atk.A.fx === 'p' || atk.t < (atk.strike??atk.hit)-.125 || atk.t > (atk.strike??atk.hit)+.155) return 0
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
function ribbon(T, uniforms, quad) {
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
  // 顏色已乘透明度：亮處的火保有自己的顏色，不會在白天的草地上洗成一片白
  const plain=m.material,sheet=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,uniforms,vertexShader:rich.sheetVertex,fragmentShader:rich.sheetFragment,
    blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,blendEquation:T.AddEquation,
  })
  const time=new Float32Array(count), last=new T.Vector3(),p=last.clone()
  // 取歷史軌跡外緣的位置長出火舌，揮刀停止後隨原弧一起消退。
  const tongues=new T.InstancedMesh(quad,new T.ShaderMaterial({
    uniforms:{age:uniforms.clock,level:uniform(.82)},transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,vertexShader:shader.flameVertex,fragmentShader:shader.flameFragment,
  }),count)
  tongues.frustumCulled=tongues.visible=false
  tongues.renderOrder=8
  tongues.instanceMatrix.setUsage(T.DynamicDrawUsage)
  const samples=new Float32Array(count*6),outer=p.clone(),mat=new T.Matrix4()
  let n=0, length=.2, token=null
  function step(dt,kind,id,base,tip,full,bridge=false){
    for(let i=0;i<n;i++) time[i]+=dt
    while(n && time[n-1]>=length)n--
    if(kind && (id!==token || (!bridge && last.distanceToSquared(tip)>4))){ n=0; token=id }
    if(kind && (!n || last.distanceToSquared(tip)>.000008)){
      length=kind===2?.355:.242
      last.copy(tip)
      samples.copyWithin(6,0,(count-1)*6)
      time.copyWithin(1,0,count-1)
      time[0]=0
      p.lerpVectors(base,tip,kind===2?-.07:.17)
      p.toArray(samples,0)
      p.lerpVectors(base,tip,kind===2?2.03:1.52)
      p.toArray(samples,3)
      n=Math.min(count,n+1)
      points.needsUpdate=true
    }
    m.visible=n>1
    if(uniforms.born)uniforms.born.value=n>1?Math.min(1,time[n-1]/length):1
    tongues.visible=m.visible && full && !uniforms.ice.value
    if(!m.visible)return
    if(tongues.visible){
      tongues.count=n-1
      for(let i=1;i<n;i++){
        const phase=(uniforms.clock.value-time[i])*56.
        const h=(length>.3?.51:.34)*(1-time[i]/length)*(.78+.29*Math.sin(phase))
        p.fromArray(samples,6*i).lerp(outer.fromArray(samples,6*i+3),.76+.08*Math.sin(phase*4))
        mat.makeScale(h,h,h).setPosition(p)
        tongues.setMatrixAt(i-1,mat)
      }
      tongues.instanceMatrix.needsUpdate=true
    }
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
  return {mesh:m,tongues,step,plain,sheet,rich(on){m.material=on?sheet:plain},clear(){n=0;token=null;tongues.visible=m.visible=false}}
}

// 僅高畫質本機火劍取樣 256² 的當前畫面，不另繪場景，不取樣上一幀。
function heatPatch(T,blade,u,full0) {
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
    if(u.ice.value || blade.material!==full0 || renderer.getRenderTarget())return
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

function surface(T,quad) {
  const uniforms={level:uniform(0),ice:uniform(0)}
  const mesh=new T.Mesh(quad,new T.ShaderMaterial({
    uniforms,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    vertexShader:shader.surfaceVertex,fragmentShader:shader.surfaceFragment,
  }))
  mesh.visible=false
  mesh.rotation.x=-Math.PI/2
  return mesh
}

// 只在命中時找皮膚上的落點。固定綁定姿勢上的位置，
// 因此保留頂點編號即可在下一幀跟隨同一塊毛皮，不需修改原網格。
function residue(T,group,quad,contact) {
  const center=new T.Vector3(),p=center.clone(),dir=p.clone(),location=p.clone()
  const u={center:uniform(center),radius:uniform(1),age:uniform(0),ice:uniform(0),growth:uniform(0),level:uniform(0)}
  const skin=new T.SkinnedMesh(quad,new T.ShaderMaterial({
    skinning:true,uniforms:u,transparent:true,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-1,depthWrite:false,
    vertexShader:shader.skinVertex,fragmentShader:shader.skinFragment,
  }))
  skin.matrixAutoUpdate=false
  const flare=new T.Mesh(quad,new T.ShaderMaterial({
    uniforms:{ice:u.ice,level:uniform(0)},transparent:true,depthWrite:false,
    blending:T.AdditiveBlending,vertexShader:shader.flareVertex,fragmentShader:shader.flareFragment,
  }))
  flare.renderOrder=9
  const capacity=14,indices=new Uint32Array(capacity),distance=new Float32Array(capacity)
  const bins=new Uint16Array(64),matrix=new T.Object3D()
  const spikes=new T.InstancedMesh(new T.OctahedronGeometry(1),new T.MeshBasicMaterial({color:0xffffff}),capacity)
  const flames=new T.InstancedMesh(quad,new T.ShaderMaterial({
    uniforms:u,transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:shader.flameVertex,fragmentShader:shader.flameFragment,
  }),capacity)
  for(const mesh of [spikes,flames]){
    mesh.frustumCulled=false
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
  }
  // 每面不同亮度，逆光面仍有清晰的藍白稜線。
  const colors=new Float32Array(spikes.geometry.attributes.position.count*3)
  const palette=[0xeaffff,0x65c7ef,0xbdf4ff,0x409acc,0xffffff,0x8bdef9,0x52b5ec,0xe5ffff]
  for(let i=0;i<colors.length/3;i++)new T.Color(palette[Math.floor(i/3)]).toArray(colors,3*i)
  spikes.geometry.setAttribute('color',new T.BufferAttribute(colors,3))
  spikes.material.vertexColors=true
  skin.frustumCulled=false
  group.add(skin,flare,spikes,flames)
  let source=null,owner=null,age=0,life=0,ice=false,large=false,count=0,drops=0,local=false
  function clear(){
    skin.visible=flare.visible=spikes.visible=flames.visible=false
    source=owner=skin.skeleton=null
    skin.geometry=quad
    life=0
  }
  clear()
  const bind=p.clone(),bone=p.clone(),indices4=new T.Vector4(),weights=new T.Vector4()
  function world(i,out){
    const a=source.geometry.attributes
    bind.fromBufferAttribute(a.position,i)
    if(!a.skinIndex || !a.skinWeight)return out.copy(bind).applyMatrix4(source.matrixWorld)
    // r128 的 boneTransform 不解正規化。野豬的權重是 Uint8，要先除以總和，
    // 否則世界座標也跟著放大 255 倍，命中鼻子會錯貼到尾巴。
    indices4.fromBufferAttribute(a.skinIndex,i)
    weights.fromBufferAttribute(a.skinWeight,i)
    const total=weights.x+weights.y+weights.z+weights.w || 1
    bind.applyMatrix4(source.bindMatrix)
    const skeleton=source.skeleton
    out.set(0,0,0)
    for(let j=0;j<4;j++){
      const w=weights.getComponent(j)
      if(!w)continue
      const k=indices4.getComponent(j)
      bone.copy(bind).applyMatrix4(skeleton.boneInverses[k]).applyMatrix4(skeleton.bones[k].matrixWorld)
      out.addScaledVector(bone,w/total)
    }
    if(source.bindMode==='detached')out.applyMatrix4(source.bindMatrixInverse).applyMatrix4(source.matrixWorld)
    return out
  }
  function place(point){
    const geo=source.geometry,pos=geo.attributes.position
    // 本機維持第二版精度。遠端近景減少搜尋點，冰刺仍固定在真實頂點。
    const stride=Math.max(1,Math.ceil(pos.count/(local?768:192)))
    let nearest=Infinity,index=0
    for(let i=0;i<pos.count;i+=stride){
      const d=world(i,p).distanceToSquared(point)
      if(d<nearest){nearest=d;index=i}
    }
    center.fromBufferAttribute(pos,index)
    indices[0]=index
    distance[0]=0
    // 用綁定姿勢下的表面取樣分位估算範圍，避免固定半徑吞掉小型野獸。
    if(!geo.boundingBox)geo.computeBoundingBox()
    const size=Math.max(.001,geo.boundingBox.getSize(p).length())
    bins.fill(0)
    let samples=0
    for(let i=0;i<pos.count;i+=stride){
      bins[Math.min(63,Math.floor(64*p.fromBufferAttribute(pos,i).distanceTo(center)/size))]++
      samples++
    }
    let target=samples*(ice?(large?.53:.26):(large?.17:.095)),bin=0
    while(bin<63 && (target-=bins[bin])>0)bin++
    // 野獸頭部的頂點密度比軀幹高，按實際三角面積校正取樣半徑。
    const radius=u.radius.value=size*(bin+1)/64*(ice?(large?1.16:1.27):1.15)
    count=1
    // 在表面分散選取冰刺的根部，生長時間取決於離中心的距離。
    const limit=ice?(local?(large?14:10):7):local?6:4
    for(let i=0;i<pos.count && count<limit;i+=stride){
      const d=p.fromBufferAttribute(pos,i).distanceTo(center)/radius
      if(d>.79)continue
      let ok=true
      for(let k=0;k<count;k++)if(dir.fromBufferAttribute(pos,indices[k]).distanceTo(p)<radius*.21){ok=false;break}
      if(ok){indices[count]=i;distance[count++]=d}
    }
  }
  function show(cold,root,point,heavy,isLocal){
    clear()
    age=drops=0
    ice=cold
    large=heavy
    local=isLocal
    owner=root
    location.copy(point)
    flare.visible=true
    flare.position.copy(point)
    flare.scale.setScalar(heavy?1.62:1.05)
    u.ice.value=+ice
    root?.updateWorldMatrix(true,true)
    root?.traverseVisible(o=>{
      if(o.isSkinnedMesh && (!source || o.geometry.attributes.position.count>source.geometry.attributes.position.count))source=o
    })
    if(!source){life=.26;return}
    place(point)
    skin.geometry=source.geometry
    skin.skeleton=source.skeleton
    skin.bindMode=source.bindMode
    skin.bindMatrix.copy(source.bindMatrix)
    skin.visible=true
    life=ice?1.52:.92
  }
  function step(dt){
    if(!life)return
    age+=dt
    if(age>=life || (source && (!source.parent || !owner.visible || !source.visible))){clear();return}
    flare.material.uniforms.level.value=clamp(1-age/.26)
    flare.visible=age<.26
    if(!source)return
    owner.updateWorldMatrix(true,true)
    skin.matrix.copy(source.matrixWorld)
    skin.matrixWorldNeedsUpdate=true
    skin.bindMatrixInverse.copy(source.bindMatrixInverse)
    u.age.value=age
    const fade=clamp((life-age)/(ice?.65:.27))
    const growth=clamp(age/(ice?.30:.075))*(ice?.52+.48*fade:1)
    u.growth.value=growth
    u.level.value=fade
    const mesh=ice?spikes:flames
    mesh.visible=ice || age<.64
    if(!mesh.visible)return
    mesh.count=count
    const scale=large?1.35:1
    for(let i=0;i<count;i++){
      world(indices[i],p)
      if(!i)location.copy(p)
      const grow=clamp((growth-distance[i])/.26)
      const h=scale*grow*(.11+.09*Math.cos(i*2.4)**2)*(ice?fade:clamp((.64-age)*4))
      matrix.position.copy(p)
      if(ice){
        // 稜柱沿身體向外並稍微朝上，根部埋在表面內。
        dir.setFromMatrixPosition(owner.matrixWorld)
        dir.y=p.y-.58
        dir.subVectors(p,dir).normalize()
        dir.x+=.38*Math.sin(i*3.9)
        dir.z+=.38*Math.cos(i*3.9)
        dir.normalize()
        matrix.lookAt(dir.add(p))
        matrix.translateZ(h*.24)
        matrix.scale.set(h*.25,h*.21,h*.75)
        if(age>1.04+drops*.12 && i===drops && drops<3){
          contact?.element(p,true,'drip',1)
          drops++
        }
      }else matrix.scale.setScalar(h*1.56)
      matrix.updateMatrix()
      mesh.setMatrixAt(i,matrix.matrix)
    }
    mesh.instanceMatrix.needsUpdate=true
  }
  function dispose(){
    clear()
    spikes.geometry.dispose()
    spikes.dispose()
    flames.dispose()
  }
  return {show,step,clear,dispose,location,get local(){return local},get target(){return owner},get active(){return life>0}}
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
    const u={clock:uniform(0),jitter:uniform(0),base:uniform(base),tip:uniform(tip),ice:uniform(0),
      width:uniform(.032),level:uniform(0),pulse:uniform(0),vBase:uniform(base.clone()),vTip:uniform(tip.clone()),ground:uniform(-99),born:uniform(1)}
    const material=defines=>new T.ShaderMaterial({
      defines,uniforms:u,transparent:true,depthWrite:false,
      vertexShader:shader.bladeVertex,fragmentShader:shader.bladeFragment,
    })
    const full=material(local?{HEAT:1}:{}),simple=material({SIMPLE:1})
    const volume=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,side:T.DoubleSide,
      vertexShader:rich.volumeVertex,fragmentShader:rich.volumeFragment,
      blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,blendEquation:T.AddEquation})
    const frost=rich.crystals(T),lastBase=base.clone(),lastTip=tip.clone(),speed=tip.clone()
    group.add(frost.mesh)
    const blade=new T.Mesh(quad,full)
    blade.frustumCulled=false
    blade.renderOrder=9
    // 把冰晶與熾熱邊緣投在原武器三角面，保持刀尖與護手的實際輪廓。
    const steel=new T.Mesh(quad,new T.ShaderMaterial({
      uniforms:u,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
      vertexShader:shader.steelVertex,fragmentShader:shader.steelFragment,
    }))
    const thin=steel.material,molten=new T.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,
      vertexShader:shader.steelVertex,fragmentShader:rich.steelFragment})
    steel.matrixAutoUpdate=false
    steel.frustumCulled=false
    steel.renderOrder=10
    const patch=local?heatPatch(T,blade,u,full):null
    const trail=ribbon(T,u,quad),light=surface(T,quad)
    group.add(blade,trail.mesh,light,steel,trail.tongues)
    const previous=tip.clone(),grip=base.clone(),tangent=tip.clone()
    let element=null,level=0,opening=false,pending=false,elapsed=0,positioned=false,last=null,lastMesh=null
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
    function dim(){if(local && scene.userData.bladeLight)scene.userData.bladeLight.power=0}
    function hide(){
      dim()
      blade.visible=light.visible=steel.visible=positioned=frost.mesh.visible=false
      steel.geometry=quad
      trail.clear()
    }
    hide()
    function sample(item,read,floor,kind,token,width){
      previous.copy(tip)
      grip.copy(base)
      const mesh=item?.children?.[0]
      if(item!==last || mesh!==lastMesh){hide();last=item;lastMesh=mesh}
      if(!element || !item || !read(item,base,tip)){hide();return false}
      if(positioned)tangent.subVectors(tip,previous).normalize()
      else tangent.set(0,0,0)
      const model=mesh
      steel.visible=false
      if(model?.isMesh && read===swordSocket){
        model.updateWorldMatrix(false,false)
        steel.matrix.copy(model.matrixWorld)
        steel.matrixWorldNeedsUpdate=true
        steel.geometry=model.geometry
        steel.visible=true
      }
      // 同一次遠端揮擊才補起點。握把和劍尖都要在原地附近，換武器或重新可見不補。
      s.seed=positioned && !local && kind && !s.kind && s.token===token &&
        grip.distanceToSquared(base)<2.56 && previous.distanceToSquared(tip)<10.24
      s.floor=floor
      s.kind=kind
      s.token=token
      u.width.value=width
      return true
    }
    function step(dt,tier){
      s.tier=tier
      const ice=element==='ice'
      level=clamp(level+dt*(opening?3.4:-2.75))
      if(!tier || !element || (!level && !opening)){
        hide()
        if(!level && !opening)element=null
        return
      }
      positioned=blade.visible=true
      steel.visible=steel.visible && tier===2
      // 超高、極限：自己與最近兩人用體積火焰、立體冰晶
      const deep=tier===2 && scene.userData.fxTier>0
      blade.material=deep?volume:tier===2?full:simple
      trail.rich(deep);steel.material=deep?molten:thin;u.ground.value=s.floor
      if(deep){
        const k=1-Math.exp(-dt*16)
        if(dt>0 && lastTip.distanceToSquared(tip)<9){
          u.vBase.value.lerp(speed.subVectors(base,lastBase).divideScalar(dt).clampLength(0,9),k)
          u.vTip.value.lerp(speed.subVectors(tip,lastTip).divideScalar(dt).clampLength(0,14),k)
        }
        if(ice && last?.children[0])frost.step(last,level,clock);else frost.mesh.visible=false
      }else{frost.mesh.visible=false;dim()}
      lastBase.copy(base);lastTip.copy(tip)
      if(local && deep){
        const b=scene.userData.bladeLight||(scene.userData.bladeLight={power:0,at:new T.Vector3(),color:new T.Color()})
        b.at.lerpVectors(base,tip,.6)
        b.power=level*(ice?.8:.86+.10*Math.sin(clock*13.)+.08*Math.sin(clock*29.+1.))*(1+.7*u.pulse.value+(s.kind?.35:0))
        b.color.setRGB(...(ice?[.46,.76,1]:[1,.47,.14]))
      }
      u.level.value=level
      u.pulse.value=1-Math.abs(level*2-1)
      u.clock.value=clock%300;u.jitter.value=clock*37.7%1   // 低精度的顯示卡最大只到六萬多，乘上倍率前先收在小範圍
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
      if(tier===2 || local || (!low && s.distance<18)){
        if(opening && s.seed)trail.step(0,s.kind,s.token,grip,previous,false)
        trail.step(dt,opening?s.kind:0,s.token,base,tip,tier===2 && !deep,s.seed)
        elapsed+=dt
        const gap=(s.kind?.022:ice?.086:.036)*(deep?.45:1)
        if(elapsed>gap && opening && level>.45){
          elapsed%=gap
          tmp.lerpVectors(base,tip,s.kind?.95: .18+.79*((clock*9.13)%1))
          contact?.element(tmp,ice,s.kind?'slash':'idle',tier===1?1:s.kind===2?5:s.kind?3:1,tangent)
        }
      }else trail.clear()
    }
    function dispose(){
      dim()
      group.remove(blade,light,trail.mesh,steel,trail.tongues)
      trail.tongues.dispose()
      trail.tongues.material.dispose()
      frost.dispose();group.remove(frost.mesh)
      for(const m of [full,simple,volume,trail.plain,trail.sheet,thin,molten,trail.mesh.material,trail.mesh.geometry,light.material,patch])m?.dispose()
    }
    const s={set,sample,step,dispose,local,base,clip:null,serial:null,action:0,tier:0,kind:0,token:null,distance:0,floor:0,ready:false,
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
    if(!s?.enabled || (!s.local && !s.tier))return
    const ice=s.enabled==='ice'
    // 先按顯示預算分流。不能十個人都做骨架搜尋，最後只保留三筆。
    const simple=!s.local && (low || s.tier<2)
    contact?.element(point,ice,'hit',simple?3:low?9:heavy?30:19)
    if(simple)return
    // 同一小塊重擊就刷新，不同地方可以並存。先重用過期的槽位。
    let effect=null,first=null
    for(const mark of marks){
      if(mark.target!==root)continue
      if(mark.local && !s.local)return
      if(!heavy && mark.location.distanceToSquared(point)<.08){effect=mark;break}
      if(first)effect=first
      else first=mark
    }
    // 同一野獸最多兩個普通斑塊，重擊用較大的單一斑塊取代。
    if(heavy && first){
      for(const mark of marks)if(mark.target===root && mark!==first)mark.clear()
      effect=first
    }
    if(!effect)effect=marks.find(m=>!m.active)
    if(!effect){
      if(marks.length<3){effect=residue(T,group,quad,contact);marks.push(effect)}
      else {
        // 遠端封包抵達順序不應讓本機剛命中的效果消失。
        for(let i=0;i<marks.length;i++){
          const candidate=marks[cursor++%marks.length]
          if(s.local || !candidate.local){effect=candidate;break}
        }
        if(!effect)return
      }
    }
    effect.show(ice,root,point,heavy,s.local)
  }
  function remove(id){
    slots.get(id)?.dispose()
    slots.delete(id)
  }
  function step(dt,camera,isLow=false,feed){
    low=isLow
    clock+=dt
    order.length=0
    for(const [id,s] of slots){
      if(!s.active || (feed && !feed(id,s))){remove(id);continue}
      s.distance=!s.ready?Infinity:s.local?-1:s.base.distanceTo(camera.position)
      order.push(s)
    }
    // 開啟期間每幀最多多備一組，避免第一刀同時建立三套材質與實例。
    if(feed && marks.length<Math.min(order.length,low?1:3))marks.push(residue(T,group,quad,contact))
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
    for(const m of marks)m.dispose()
    group.traverse(o=>o.material?.dispose())
    quad.dispose()
    order.length=marks.length=0
  }
  return {group,set,sample,hit,step,remove,dispose,get active(){return slots.size>0||marks.some(hasMark)}}
}
function nearer(a,b){return a.distance-b.distance}
function hasMark(m){return m.active}

// mp.js 已經做過動作內插。用顯示中的片段時間，不能拿最後一包的位置或時間畫刀弧。
const contacts=new Map(Object.entries({
  MH_A1:.188,MH_A2:.26,MH_A3:.336,MH_HV:.657,
  MH_B1:.22,MH_B2:.20,MH_B3:.30,MH_C1:.22,MH_C2:.20,MH_C3:.30,
  MH_JUMP:.45,MH_SPIN:.35,MH_TURN:.2,MH_THRUST:.3,
  '1H_Melee_Attack_Slice_Diagonal':.175,'1H_Melee_Attack_Slice_Horizontal':.172,
  '1H_Melee_Attack_Chop':.235,'1H_Melee_Attack_Stab':.215,
}))
export function remoteSwing(r,previous){
  const a=r.anim,at=strikeClip(a?.n,String(r.trialWeapon||'').split(':')[0],r.sex,contacts.get(a?.n))
  if(at===undefined)return 0
  const t=r.cur?.time ?? a.shown ?? a.t
  const heavy=a.n==='MH_HV' || a.n==='MH_JUMP' || a.n==='MH_SPIN'
  // 插值遇到低幀率，可能一幀跨過整個揮擊區間。用實際兩個姿勢連一次。
  const start=at-(heavy?.27:.15)
  return t>=start && (t<=at+.19 || previous<start) ? (heavy?2:1) : 0
}

function equipped(actor){
  const sword=actor?.weaponFX||actor?.sword
  if(!sword?.parent || !sword.visible || sword.userData.pick || actor.mining ||
     actor.dead || actor.vis===false || actor.anim?.n==='Death_A' || actor.anim?.n==='MH_DEAD')return null
  // 重建中、換武器或隱藏祖先時，不把舊武器的殘影留在場景。
  if(!sword.children.length || !sword.children[0].visible)return null
  for(let o=sword.parent;o;o=o.parent){
    if(!o.visible)return null
    if(o===actor.g)return sword
  }
  return actor.g?null:sword
}

// null 表示本機。其他鍵直接用 mp.js 的玩家物件，換模型時仍保留同一通道。
export function playerChannel(T,scene,contact) {
  const fx=createEnchantFX(T,scene,contact)
  let local,floor,creating
  function feed(id,s){
    if(id?.g && !id.g.parent)return false
    const actor=id??local
    const item=creating?null:equipped(actor)
    let kind=0,action=null
    if(actor?.atk || actor?.cast){
      kind=swingWindow(actor.atk,actor.cast)
      action=actor.atk||actor.cast
    }else if(id?.anim){
      if(s.clip!==id.anim.n || s.serial!==id.anim.rs){
        s.lastTime=undefined
        s.action++
        s.clip=id.anim.n
        s.serial=id.anim.rs
      }
      kind=remoteSwing(id,s.lastTime)
      s.lastTime=id.cur?.time ?? id.anim.shown ?? id.anim.t
      action=s.action
    }
    s.ready=s.sample(item,swordSocket,id?(id.h??id.g?.position.y??0):floor,kind,action,.023)
    return true
  }
  return {
    set(id,value){return fx.set(id,value,id===null)},
    remove:fx.remove,
    get active(){return fx.active},
    step(dt,camera,cb,y,low,hidden) {
      local=cb
      floor=y
      creating=hidden
      fx.step(dt,camera,low,feed)
    },
    hit(id,m,point,heavy){
      if(!creating && m?.g && point && equipped(id??local))fx.hit(id,m.g,point,m.y,heavy)
    },
    dispose:fx.dispose,
  }
}

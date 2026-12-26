import { appearanceDemo } from './appearance_demo.mjs'
import { peerCode } from './cosmetics.mjs'

// 頭骨局部座標。以每個頂點到斗笠內側斜面的距離求最低可戴高度。
// 帽頂有平面容納髮髻，帽緣向下包住頭髮。光頭採男女基礎頭型量得的高度。
const segments=48
const standard={brim:.345,crown:.145,rise:.115,z:-.065}
const high={brim:.4,crown:.235,rise:.15,z:-.105}
const twin={brim:.5,crown:.27,rise:.125,z:-.06}
// 正式斗笠（m/ferry_hat）：高是帽緣半徑的 .845 倍。帽緣要比頭髮寬才壓得到額頭，所以比示意物大。
const tall=.845
// 每種髮型都戴在同一個高度：帽底蓋到額頭上緣、前緣略往下壓。頂到帽殼的頭髮由 tuck 收進帽子裡。
const straws={brim:.46,rise:.46*tall,z:-.065,base:.295,tilt:2*Math.PI/180,straw:true}
// 模型內面（半徑、高，帽緣半徑＝1），含帽緣竹圈與內側頭環
const inside=[[1,0],[.905,0],[.9049,.075],[.625,.355],[.375,.525],[.31,.525],[0,.545]]
function ceiling(r) {
  let i=1
  while (r<inside[i][0]) i++
  const [a,b]=inside[i-1],[c,d]=inside[i]
  return d+(b-d)*(r-c)/(a-c)
}
function profile(sex,style,straw) {
  const p=dummy(sex,style)
  return straw ? straws : p
}
function dummy(sex,style) {
  if (sex==='f' && style===4) return twin
  return (sex==='m' ? style===9 : style===2) ? high : standard
}
const fits = new WeakMap()
export function hatHeight(hair,sex,style,angle=0,azimuth=0,straw=false) {
  const {rise,crown,brim,z:offset}=profile(sex,style,straw)
  const scalp = sex==='f' ? .503 : .496
  const low=straw ? straws.base+rise : scalp
  if (!hair?.geometry) return low+.002
  if (!fits.has(hair.geometry)) fits.set(hair.geometry,new Map())
  const cache=fits.get(hair.geometry)
  const key=angle*100+azimuth+(straw ? 1000 : 0)
  if (cache.has(key)) return cache.get(key)
  const c=Math.cos(angle),s=Math.sin(angle),sx=Math.sin(azimuth),sz=Math.cos(azimuth)
  const p=hair.geometry.attributes.position, m=hair.matrix.elements
  let top=low
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i)
    const dy=m[1]*x+m[5]*y+m[9]*z+m[13]-.27,dz=m[2]*x+m[6]*y+m[10]*z+m[14]
    const dx=m[0]*x+m[4]*y+m[8]*z+m[12],along=dx*sx+dz*sz
    const h=.27+dy*c-along*s
    if (h<top-rise) continue
    const r=Math.hypot(dx-sx*along+sx*(dy*s+along*c),dz-sz*along+sz*(dy*s+along*c)-offset)
    if (r>brim) continue
    top=Math.max(top,straw ? h+rise-brim*ceiling(r/brim) : h+Math.max(0,r-crown)*rise/(brim-crown))
  }
  cache.set(key,top+.002)
  return top+.002
}

// 戴斗笠時把頭髮收進帽子：帽內高過帽殼的頂點壓到殼下，從帽緣外穿出去的馬尾整條往下移，從帽底垂出來。
// 只換頂點位置，其他屬性和原來的髮型共用；脫帽時換回原本的幾何。
const tucked=new WeakMap()
const ease01=x=>(x=Math.min(1,Math.max(0,x)),x*x*(3-2*x))
function tuck(T,hair) {
  const from=hair?.geometry
  if (!from) return null
  if (tucked.has(from)) return tucked.get(from)
  const {brim,rise,z,base,tilt}=straws
  const q=new T.Quaternion().setFromAxisAngle(new T.Vector3(1,0,0),tilt)
  const pos=new T.Vector3(0,base-.27,z).applyQuaternion(q)
  pos.y+=.27
  // 頭髮座標 → 帽子座標（原點在帽底中心）
  const into=new T.Matrix4().compose(pos,q,new T.Vector3(1,1,1)).invert().multiply(hair.matrix)
  const back=into.clone().invert()
  const p=from.attributes.position,out=new Float32Array(p.count*3),v=new T.Vector3()
  const sectors=72,edge=new Float32Array(sectors),room=.006
  const sector=()=>Math.floor((Math.atan2(v.x,v.z)/(2*Math.PI)+1)*sectors)%sectors
  for (let i=0;i<p.count;i++) {
    v.fromBufferAttribute(p,i).applyMatrix4(into)
    const r=Math.hypot(v.x,v.z)/brim
    if (r>.86 && r<1.06) {
      const k=sector()
      edge[k]=Math.max(edge[k],v.y+room)
    }
  }
  // 往兩旁各擴兩格再抹平，馬尾才不會被切成一片片
  const wide=edge.map((_,k)=>Math.max(...[-2,-1,0,1,2].map(d=>edge[(k+d+sectors)%sectors])))
  const drop=wide.map((_,k)=>[-1,0,1].reduce((a,d)=>a+wide[(k+d+sectors)%sectors],0)/3)
  for (let i=0;i<p.count;i++) {
    v.fromBufferAttribute(p,i).applyMatrix4(into)
    let r=Math.hypot(v.x,v.z)/brim
    const w=Math.min(1,Math.max(0,(r-.72)/.14))
    const lower=drop[sector()]*w*w*(3-2*w)
    // 臉的正前方不往下壓（會蓋住眼睛）：高過帽緣的瀏海改往帽內收，帽緣以下的原樣不動
    const face=ease01((v.z/(Math.hypot(v.x,v.z)||1)-.1)/.35)
    v.y-=lower*(1-face)
    if (lower>0 && face>0) {
      const k=1-face*ease01((v.y+.05)/.05)*(1-Math.min(1,(.72+(r-.72)*.35)/r))
      v.x*=k
      v.z*=k
      r=Math.hypot(v.x,v.z)/brim
    }
    if (r<1) v.y=Math.min(v.y,brim*ceiling(r)-room)
    v.applyMatrix4(back).toArray(out,i*3)
  }
  const geometry=new T.BufferGeometry()
  for (const [k,a] of Object.entries(from.attributes)) geometry.setAttribute(k,a)
  geometry.setAttribute('position',new T.BufferAttribute(out,3))
  geometry.morphAttributes=from.morphAttributes
  geometry.morphTargetsRelative=from.morphTargetsRelative
  geometry.setIndex(from.index)
  for (const g of from.groups) geometry.addGroup(g.start,g.count,g.materialIndex)
  geometry.setDrawRange(from.drawRange.start,from.drawRange.count)
  geometry.userData=from.userData
  geometry.computeBoundingSphere()
  tucked.set(from,geometry)
  return geometry
}

// 示意背帶印在衣服表面，和身體共用蒙皮，不跨空連接兩個會獨立轉動的掛點。
// 以綁定姿勢的髖骨為原點，正反兩面都從左肩經過背劍內側到右腰。
export function strapProjection(T,body,hips,sex) {
  const i=body.skeleton.bones.indexOf(hips)
  if (i<0) return null
  const bind=body.skeleton.boneInverses[i].clone().multiply(body.bindMatrix)
  const slope=sex==='f' ? .66 : .61
  return new T.Matrix4().set(1,-slope,0,.13, 0,1,0,0, 0,0,1,0, 0,0,0,1).multiply(bind)
}
// 正式背帶（m/mail_strap_男女.json）：貼著身體建好的皮帶，和身體共用骨架，兩端跟著髖骨接到銅環
function realStrap(T,root,data,material) {
  let body
  root.traverse(o=>{ if (!body && o.isSkinnedMesh && o!==root.userData.cloak?.mesh && o.skeleton.bones.length===data.bones.length && o.geometry.attributes.position.count>3000) body=o })
  if (!body) return
  if (!data.geometry) {
    const g=data.geometry=new T.BufferGeometry()
    for (const [k,n] of [['position',3],['normal',3],['uv',2],['skinWeight',4]]) g.setAttribute(k,new T.Float32BufferAttribute(data[k],n))
    g.attributes.uv.array.forEach((v,i,a)=>{ if (i%2) a[i]=1-v })
    g.setAttribute('skinIndex',new T.Uint16BufferAttribute(data.skinIndex,4))
    g.setIndex(data.index)
    // 三個方向的變形：靠近包的兩端整段跟著平移，往肩膀逐漸不動
    const at=body.skeleton.bones.findIndex(b=>b.name==='mixamorigHips')
    const toBind=body.skeleton.boneInverses[at].clone().invert(),center=new T.Vector3(...data.hang.o).applyMatrix4(toBind)
    const p=g.attributes.position,unit=toBind.getMaxScaleOnAxis(),v=new T.Vector3()
    const share=[...Array(p.count)].map((_,i)=>1-T.MathUtils.smoothstep(v.fromBufferAttribute(p,i).distanceTo(center)/unit,.1,.3))
    g.morphTargetsRelative=true
    g.morphAttributes.position=[0,1,2].map(i=>{
      const d=new T.Vector3().setFromMatrixColumn(toBind,i)
      return new T.Float32BufferAttribute(share.flatMap(f=>[d.x*f,d.y*f,d.z*f]),3)
    })
  }
  const pliant=material.clone()
  pliant.morphTargets=true
  pliant.skinning=true
  const m=new T.SkinnedMesh(data.geometry,pliant)
  m.userData.slide=v=>{ m.morphTargetInfluences[0]=v.x; m.morphTargetInfluences[1]=v.y; m.morphTargetInfluences[2]=v.z }
  m.name='mail_strap'
  m.castShadow=m.receiveShadow=true
  m.frustumCulled=false
  m.bind(body.skeleton,body.bindMatrix)
  body.add(m)
  return m
}
function strap(T,root,sex) {
  const hips=root.getObjectByName('mixamorigHips')
  let body,projection
  root.traverse(o=>{
    if (!body && o.isSkinnedMesh && o!==root.userData.cloak?.mesh) {
      projection=strapProjection(T,o,hips,sex)
      if (projection) body=o
    }
  })
  if (!body) return
  const mat=new T.MeshBasicMaterial({color:0x79432a,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  mat.onBeforeCompile=shader=>{
    shader.uniforms.strap={value:projection}
    shader.vertexShader='uniform mat4 strap; varying vec2 band;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>', '#include <begin_vertex>\n band=(strap*vec4(position,1.)).xy;')
    shader.fragmentShader='varying vec2 band;\n'+shader.fragmentShader.replace(
      '#include <clipping_planes_fragment>', 'if(abs(band.x)>.018 || band.y<.035 || band.y>.49)discard;')
  }
  mat.skinning=true
  const layer=new T.SkinnedMesh(body.geometry,mat)
  layer.name='cosmetic_strap'
  layer.frustumCulled=false
  layer.bind(body.skeleton,body.bindMatrix)
  body.add(layer)
  return layer
}

// 用實際手持劍的中線作為避讓參考。背掛時沒有手持劍。
function heldBlade(T,root,parent) {
  const hand=root.getObjectByName('mixamorigRightHand')
  const m=new T.Matrix4(),line=new T.Line3()
  return ()=>{
    const sword=hand?.children.find(o=>o.userData.tipY)
    if (!sword?.visible) return null // 拿雙手劍、雙刀時單手劍只是藏起來，不用躲它
    sword.updateWorldMatrix(true,false)
    m.copy(parent.matrixWorld).invert().multiply(sword.matrixWorld)
    line.start.set(0,-.24*sword.userData.tipY,0).applyMatrix4(m) // 連柄尾一起算
    line.end.set(0,sword.userData.tipY,0).applyMatrix4(m)
    return line
  }
}

// 刀刃接近帽緣時，以頭型為支點向離劍的一側傾斜。每個候選姿勢仍需貼髮。
// 在帽子座標中裁出劍段與帽高重合的區間，再測它到帽軸的最短距離。
function tipHat(T,root,hat,hair,sex,style,straw) {
  const blade=heldBlade(T,root,hat.parent)
  const {rise,z,brim,tilt}=profile(sex,style,straw)
  const margin=!straw && brim>.45 ? .085 : .04
  // 正式斗笠是尖的：下半用帽緣半徑、上半用中圈半徑
  const rings=straw ? [[-rise/2,-rise*.03,brim],[-rise*.03,rise/2,brim*.68]] : [[-rise/2,rise/2,brim]]
  const poses=[],a=new T.Vector3(),b=new T.Vector3(),staff=straw && sex==='m' && clearStaff(T,root,hat)
  function pose(angle,az) {
    const q=new T.Quaternion().setFromAxisAngle(new T.Vector3(-Math.cos(az),0,Math.sin(az)),angle)
    const y=hatHeight(hair,sex,style,angle,az,straw)-rise/2
    const pos=new T.Vector3(0,y-.27,z).applyQuaternion(q)
    pos.y+=.27
    poses.push({pos,q,inv:q.clone().invert()})
  }
  if (tilt) pose(tilt,Math.PI)
  for (const angle of [0,.25,.5,.75,1,1.2]) {
    for (let j=0;j<(angle?8:1);j++) pose(angle,j*Math.PI/4)
  }
  // 刀離帽子多遠（已扣安全距離），負的就是太近
  function space(line,{pos,inv}) {
    a.copy(line.start).sub(pos).applyQuaternion(inv)
    b.copy(line.end).sub(pos).applyQuaternion(inv).sub(a)
    return Math.min(...rings.map(ring=>spaceOf(...ring)))
  }
  function spaceOf(from,to,radius) {
    from-=margin
    to+=margin
    let lo=0,hi=1
    if(Math.abs(b.y)<1e-6) {
      if(a.y<from || a.y>to)return 1
    } else {
      const t=(from-a.y)/b.y,u=(to-a.y)/b.y
      lo=Math.max(0,Math.min(t,u))
      hi=Math.min(1,Math.max(t,u))
      if(lo>hi)return 1
    }
    const t=T.MathUtils.clamp(-(a.x*b.x+a.z*b.z)/(b.x*b.x+b.z*b.z||1),lo,hi)
    return Math.hypot(a.x+t*b.x,a.z+t*b.z)-radius-margin
  }
  hat.updateMatrix=function() {
    if (staff) staff()
    const line=blade()
    let pose=poses[0],most=-Infinity
    if (line) for (const p of poses) {
      const d=space(line,p)
      if (d>most) [pose,most]=[p,d]
      if (d>0) break // 照順序第一個夠遠的；都不夠就用離刀最遠的
    }
    this.quaternion.copy(pose.q)
    this.position.copy(pose.pos)
    T.Object3D.prototype.updateMatrix.call(this)
  }
}

// 背著的法杖會從帽簷穿過去：戴正式斗笠時，法杖以握把處為軸往右外側多斜 18 度，剛好從帽簷外面過。
// 右手離杖越近收得越多，拿到手上就完全照原本的姿勢，不影響出招。
function clearStaff(T,root,hat) { // 女角的法杖本來就離帽簷 4 公分以上，不用斜
  const spine=root.getObjectByName('mixamorigSpine2'),hand=root.getObjectByName('mixamorigRightHand')
  if (!spine || !hand) return
  const axis=new T.Vector3(),from=new T.Vector3(),to=new T.Vector3(),grip=new T.Vector3(),inverse=new T.Matrix4(),turn=new T.Matrix4()
  const line=new T.Line3()
  function lean() {
    T.Object3D.prototype.updateMatrix.call(this)
    if (!hat.parent) return
    // 法杖自己的座標：杖身沿 z，尾端 -.57、杖頭 .81（公尺）
    line.start.set(0,0,-.57).applyMatrix4(this.matrix)
    line.end.set(0,0,.81).applyMatrix4(this.matrix)
    inverse.copy(spine.matrixWorld).invert()
    grip.setFromMatrixPosition(hand.matrixWorld).applyMatrix4(inverse)
    const gap=line.closestPointToPoint(grip,true,to).distanceTo(grip)
    const angle=.32*T.MathUtils.smoothstep(gap,.07,.17)
    if (!angle) return
    axis.set(0,0,1).transformDirection(root.matrixWorld).transformDirection(inverse)
    from.setFromMatrixPosition(this.matrix)
    to.copy(from).applyMatrix4(turn.makeRotationAxis(axis,angle))
    turn.setPosition(from.sub(to))
    this.matrix.premultiply(turn)
  }
  return ()=>{ // 換武器會重建法杖，所以每格看一次
    for (const o of spine.children) if (o.name==='trial-staff' && o.updateMatrix!==lean) o.updateMatrix=lean
  }
}

// 潮燈：左側褲腰有塊皮片，短銅鉤從皮片撐出來，皮帶扣掛在鉤上、皮帶直直垂到燈環，燈身貼著大腿外側。
// 出招、翻滾、走跑時手臂和刀會掃過前側，整組沿著腰滑到左後腰，停下來再滑回來；碰到大腿、手臂或刀時燈身再自己擺開。
const lampSize=.044
const spinCap=15*Math.PI/180 // 燈身一格最多轉幾度
// 角度 0 是正前方、90 度是正左方。r 是燈環離髖骨軸多遠，waist 是皮片那裡的腰面，rear 是出招時的位置，ahead 是預看幾格
const belt={
  m:{ahead:3,y:-.012,yaw:.87,r:.213,waist:.119,rear:{y:.005,yaw:2.69,r:.26,waist:.116}},
  f:{ahead:2,y:-.022,yaw:.99,r:.222,waist:.106,rear:{y:-.07,yaw:2.76,r:.24,waist:.09}},
}
const drop=.062 // 銅鉤比燈環高多少
function hangLamp(T,lamp,root,spot,acting) {
  let stuck=0,held=0
  const hips=lamp.parent,{body,arm}=lamp.userData,inverse=new T.Matrix4(),pt=new T.Vector3(),bob=new T.Vector3(),dir=new T.Vector3(),trial=new T.Vector3()
  const down=new T.Vector3(0,-1,0),turn=new T.Quaternion(),up=new T.Vector3(0,1,0)
  let yaw=spot.yaw,spin=spinCap
  const reach=2.95*lampSize,ball=1.34*lampSize // 掛點到燈身中心、燈身半徑（含銅條和鉚釘）
  const limbs=[],blade=heldBlade(T,root,hips),bone=n=>root.getObjectByName('mixamorig'+n)
  for(const side of ['Left','Right']) for(const [from,to,r] of [['UpLeg','Leg',.062],['Leg','Foot',.055],['Arm','ForeArm',.067],['ForeArm','Hand',.057],['Hand','HandPinky3',.046],['Hand','HandMiddle2',.057],['Hand','HandThumb3',.037]]) {
    const a=bone(side+from),b=bone(side+to)
    if (a && b) limbs.push({a,b,r,line:new T.Line3(),hand:from==='Hand',shin:from==='Leg'})
  }
  limbs.push({a:hips,b:bone('Spine1'),r:.127,line:new T.Line3()})
  // 雙手劍不在手骨底下，另外抓：刃從握把往上約 1.45 公尺
  const great=new T.Line3(),gm=new T.Matrix4()
  function greatBlade() {
    const g=root.getObjectByName('trial-sword')
    if (!g?.visible) return null
    g.updateWorldMatrix(true,false)
    gm.copy(inverse).multiply(g.matrixWorld)
    great.start.set(0,-.3,0).applyMatrix4(gm)
    great.end.set(0,1.45,0).applyMatrix4(gm)
    return great
  }
  let edge,broad
  // last 是上一格畫出來的方向。一格裡會重算好幾次，都從 last 起算，轉動上限才是「每格」
  const last=down.clone(),shown=down.clone()
  const turned=new T.Quaternion()
  let drawn=true
  body.traverse(o=>{ if (o.isMesh) o.onAfterRender=()=>{ drawn=true } })
  // 照這一格的速度預看兩三格後的位置，手臂或刀揮過來以前就先讓開
  const trails=new Map()
  function ahead(key,line,next) {
    let t=trails.get(key)
    if (!line) { trails.delete(key); return null }
    if (!t) trails.set(key,t={from:line.clone(),to:line.clone(),line:new T.Line3()})
    if (next) t.from.copy(t.to)
    t.to.copy(line)
    for (const end of ['start','end']) t.line[end].subVectors(line[end],t.from[end]).clampLength(0,.12).multiplyScalar(spot.ahead).add(line[end])
    return t.line
  }
  const soon=[]
  // 單擺：在世界座標記住燈身中心，掛點一動，燈身因慣性落後再盪回來。最多盪 25 度
  const at=new T.Vector3(),was=new T.Vector3(),weight=new T.Vector3(),speed=new T.Vector3(),pull=new T.Vector3()
  const posed=new T.Matrix4()
  let clock=0
  function swing() {
    at.copy(lamp.position).applyMatrix4(hips.matrixWorld)
    const length=reach*hips.matrixWorld.getMaxScaleOnAxis(),time=performance.now()
    if (!clock || at.distanceTo(was)>.5) { // 剛掛上或傳送：直接垂好
      weight.copy(at).y-=length
      speed.set(0,0,0)
    } else if (!posed.equals(hips.matrixWorld)) { // 同一格算好幾次時只走一步
      const dt=Math.min(1/30,Math.max(1/144,(time-clock)/1000))
      speed.y-=9.8*dt
      speed.lerp(pull.subVectors(at,was).divideScalar(dt),1-Math.exp(-5*dt))
      pull.copy(weight).addScaledVector(speed,dt).sub(at)
      const side=Math.hypot(pull.x,pull.z),angle=Math.min(.44,Math.atan2(side,Math.max(-pull.y,0)))
      pull.set(pull.x/(side||1)*Math.sin(angle),-Math.cos(angle),pull.z/(side||1)*Math.sin(angle)).multiplyScalar(length).add(at)
      speed.subVectors(pull,weight).divideScalar(dt)
      weight.copy(pull)
    }
    clock=time
    was.copy(at)
    posed.copy(hips.matrixWorld)
    return dir.copy(weight).applyMatrix4(inverse).sub(lamp.position).normalize()
  }
  // 避讓再急，燈一格也只轉 15 度，沿腰滑的轉動也算在裡面。量的是整個燈的轉動：燈快倒過來時，方向差一點、燈身就轉很多
  // 出招 0.2 秒滑到左後腰，出完 0.2 秒滑回來。同一格算好幾次只走一步
  // 轉到上限還碰到，就把整個吊飾往外推開，最多 6 公分，之後每格收回兩成
  const home=lamp.position.clone(),shove=new T.Vector3(),shoved=new T.Vector3(),start=new T.Vector3()
  const balls=[[reach,ball],[3.6*lampSize,1.25*lampSize],[1.1*lampSize,.8*lampSize]],tip=new T.Vector3()
  let hook=1,stepped=0
  function stepAside() {
    start.copy(place())
    for (let i=0;i<8;i++) {
      let hit=false
      for (const {line,r:wide,hand,shin} of [...limbs,...(edge ? [{line:edge,r:.03}] : []),...(broad ? [{line:broad,r:.075}] : [])]) {
        const r=wide+(hand ? .01 : shin ? .006 : 0)
        for (const [down,size] of balls) { // 燈身、燈底、燈蓋各用一顆球代表
          tip.copy(bob).addScaledVector(dir,down-reach)
          const d=gap(tip,line,r+size-ball)
          if (d>=-.001) continue
          hit=true
          bob.add(pt.subVectors(tip,pt).setLength(-d+.0005))
        }
      }
      if (!hit) break
    }
    shove.copy(shoved).multiplyScalar(.8).add(bob).sub(start).clampLength(0,.06)
    lamp.position.copy(home).add(shove)
    arm.scale.z=hook+Math.max(0,shove.x*Math.sin(yaw)+shove.z*Math.cos(yaw))/(spot.r-spot.waist)
    T.Object3D.prototype.updateMatrix.call(lamp)
    lamp.matrixWorld.multiplyMatrices(hips.matrixWorld,lamp.matrix)
  }
  const seat=new T.Matrix4(),spotNow=new T.Vector3(),spotWas=new T.Vector3()
  let slide=0,slid=0,pace=0
  function seatLamp() {
    if (seat.equals(hips.matrixWorld)) return
    seat.copy(hips.matrixWorld)
    const time=performance.now(),dt=slid ? Math.min(.034,(time-slid)/1000) : 0,before=yaw
    slid=time
    spotNow.setFromMatrixPosition(hips.matrixWorld)
    const moved=Math.hypot(spotNow.x-spotWas.x,spotNow.z-spotWas.z)
    spotWas.copy(spotNow)
    if (dt>.001) pace+=(Math.min(moved/dt,8)*(moved<1)-pace)*Math.min(1,dt*20)
    slide=acting?.(root) || pace>(slide>.5 ? .5 : .7) ? Math.min(1,slide+dt/.2) : Math.max(0,slide-dt/.2)
    const k=slide+.35*(slide*slide*(3-2*slide)-slide),mix=n=>spot[n]+(spot.rear[n]-spot[n])*k
    yaw=mix('yaw')
    if (dt>.001) spin=Math.max(.02,spinCap-Math.abs(yaw-before)) // 沿腰滑的那幾格，燈身自己少轉一點
    const r=mix('r')+.05*Math.sin(Math.PI*k),out=r-mix('waist')
    home.set(Math.sin(yaw)*r,mix('y'),Math.cos(yaw)*r)
    hook=out/(spot.r-spot.waist)
    arm.rotation.y=yaw
    turn.setFromAxisAngle(up,yaw)
    limbs[0].r=.062+.028*k // 站著時照大腿實際粗細；動起來多留一點
  }
  lamp.updateMatrix=function() {
    seatLamp()
    lamp.position.copy(home).addScaledVector(shoved,.8)
    T.Object3D.prototype.updateMatrix.call(this)
  }
  const from=new T.Quaternion(),now=new T.Quaternion(),frame=new T.Matrix4()
  function ease() {
    now.setFromUnitVectors(down,dir)
    const angle=from.angleTo(now)
    if (angle>spin) now.slerp(from,1-spin/angle)
    dir.copy(down).applyQuaternion(now)
  }
  const gap=(v,line,r)=>line.closestPointToPoint(v,true,pt).distanceTo(v)-r-ball
  function room(v) { // 離最近的身體或刀還有多少空間，負的就是碰到
    let d=Math.min(edge ? gap(v,edge,.03) : 1,broad ? gap(v,broad,.075) : 1)
    for(const {line,r} of limbs) d=Math.min(d,gap(v,line,r))
    for(const {line,r} of soon) d=Math.min(d,gap(v,line,r))
    return d
  }
  const clear=v=>room(v)>-.002
  // 轉到上限還是碰到：在這一格轉得到的範圍裡，挑碰得最淺的方向
  const side=new T.Vector3(),lift=new T.Vector3(),pick=new T.Vector3(),tried=new T.Quaternion()
  function escape() {
    const ahead=soon.splice(0)
    let most=room(place())
    if (most>=-.004) stuck=0
    if (most<-.004 && stuck<3) {
      pick.copy(dir)
      side.set(1,0,0).cross(last).normalize()
      lift.crossVectors(last,side)
      for (const far of [0,.19,.38,.57]) for (let a=0;a<(far ? 16 : 1);a++) {
        const h=a*Math.PI/8
        dir.copy(last).multiplyScalar(Math.cos(far)).addScaledVector(side,Math.sin(far)*Math.cos(h)).addScaledVector(lift,Math.sin(far)*Math.sin(h))
        if (dir.y>.1 || from.angleTo(tried.setFromUnitVectors(down,dir))>spin) continue
        const space=room(place())
        if (space>most+.001) {
          most=space
          pick.copy(dir)
          now.copy(tried)
        }
      }
      dir.copy(pick)
    }
    soon.push(...ahead)
  }
  const place=()=>bob.copy(dir).multiplyScalar(reach).add(lamp.position)
  body.updateMatrix=function() {
    if (this.levels[2].object.visible && !this.levels[0].object.visible) { // 遠到換最簡模型（預設 14 公尺外）：直直掛著，不算避讓
      clock=stepped=0
      frame.identity()
      this.quaternion.copy(turn)
      return T.Object3D.prototype.updateMatrix.call(this)
    }
    edge=blade()
    inverse.copy(hips.matrixWorld).invert()
    broad=greatBlade()
    for(const {a,b,line} of limbs) {
      line.start.setFromMatrixPosition(a.matrixWorld).applyMatrix4(inverse)
      line.end.setFromMatrixPosition(b.matrixWorld).applyMatrix4(inverse)
    }
    const next=drawn && performance.now()-stepped>3.5 && !frame.equals(hips.matrixWorld) // 同一格畫好幾遍（陰影、倒影）也只算一格
    if (next) {
      stepped=performance.now()
      last.copy(shown)
      stuck=held ? stuck+1 : 0
      held=0
      from.copy(turned)
      shoved.copy(shove)
      lamp.position.copy(home).addScaledVector(shoved,.8)
      frame.copy(hips.matrixWorld)
      drawn=false
    }
    soon.length=0
    for (const limb of limbs) soon.push({line:ahead(limb,limb.line,next),r:limb.r})
    for (const [key,line,r] of [['edge',edge,.03],['broad',broad,.075]]) {
      const to=ahead(key,line,next)
      if (to) soon.push({line:to,r})
    }
    const rest=lamp.userData.rest=swing().clone()
    for(let i=0;i<14;i++) {
      place()
      let hit=false
      for(const {line,r} of [...limbs,...soon]) {
        const d=gap(bob,line,r)
        if(d>=0) continue
        hit=true
        bob.add(pt.subVectors(bob,pt).setLength(-d+.0005))
      }
      if (!hit) break
      dir.subVectors(bob,lamp.position).normalize()
    }
    place()
    // 夾住了，或一格轉太多：找離上一格最近、又不碰到的方向
    if (!clear(bob) || dir.dot(last)<.94) {
      let best=clear(bob) ? dir.distanceToSquared(last)+.3*dir.distanceToSquared(rest) : Infinity
      let widest=-Infinity
      trial.copy(best<Infinity ? dir : last)
      for(let tilt=0;tilt<=84;tilt+=6) for(let a=-105;a<=105;a+=15) {
        const s=Math.sin(tilt/57.3),h=yaw+a/57.3
        dir.set(Math.sin(h)*s,-Math.cos(tilt/57.3),Math.cos(h)*s)
        const d=dir.distanceToSquared(last)+.3*dir.distanceToSquared(rest)
        if(d>=best) continue
        const space=room(place())
        if(space>-.002) {
          best=d
          trial.copy(dir)
        } else if(best===Infinity && space>widest) { // 哪裡都碰到：先挑碰最少的
          widest=space
          trial.copy(dir)
        }
      }
      dir.copy(trial)
    }
    ease()
    escape()
    soon.length=0
    if (room(place())<-.004) held=1
    stepAside()
    shown.copy(dir)
    turned.copy(now)
    this.quaternion.copy(now).multiply(turn)
    T.Object3D.prototype.updateMatrix.call(this)
  }
}

// 右腿往後抬會頂到包背：包以銅環那條線為軸，下緣跟著往外掀。
// 斜率和起點是照男女所有走跑、攻擊動作逐格量出來的
// 腿整條往後掃（雙手劍技能）時不再多掀，改成整個包連背帶往外、往後平移，剛好讓開大腿和小腿
const lift={m:[72,.03],f:[90,.25]}
const steepest=60,away=[-.81,.36,-.46]
function liftBag(T,bag,root,sex,size,strap) {
  const [hip,knee,foot]=['UpLeg','Leg','Foot'].map(n=>root.getObjectByName('mixamorigRight'+n))
  if (!hip || !knee || !foot) return
  const o=bag.position.clone(),flat=bag.quaternion.clone(),out=new T.Vector3(0,0,1).applyQuaternion(flat)
  const inverse=new T.Matrix4(),a=new T.Vector3(),b=new T.Vector3(),axis=new T.Vector3(1,0,0),turn=new T.Quaternion()
  const ring=.3*size,[steep,start]=lift[sex]
  const side=new T.Vector3(...away).normalize(),unturn=new T.Quaternion(),step=new T.Vector3()
  const spots=[...Array(10)].map(()=>new T.Vector3())
  // 腿上十個點進到包裡多深（包的座標，公尺）
  function depth(slide) {
    let most=-1
    spots.forEach((p,i)=>{
      a.copy(p).sub(bag.position).addScaledVector(side,-slide).applyQuaternion(unturn)
      const r=i<6 ? .075-.002*i : .075
      most=Math.max(most,Math.min(size*.5+r-Math.abs(a.x),size*.36+r-Math.abs(a.y),a.z+r))
    })
    return most
  }
  bag.updateMatrix=function() {
    inverse.copy(this.parent.matrixWorld).invert()
    const h=a.setFromMatrixPosition(hip.matrixWorld).applyMatrix4(inverse).clone()
    const k=b.setFromMatrixPosition(knee.matrixWorld).applyMatrix4(inverse).clone()
    const back=b.sub(a).normalize().dot(out)
    const angle=T.MathUtils.clamp(steep*(back-start)+110*Math.max(0,back-.42),0,steepest)*Math.PI/180
    turn.setFromAxisAngle(axis,-angle)
    this.quaternion.copy(flat).multiply(turn)
    this.position.set(0,ring,0).sub(a.set(0,ring,0).applyQuaternion(turn)).applyQuaternion(flat).add(o)
    let slide=0
    if (back>.3) {
      b.setFromMatrixPosition(foot.matrixWorld).applyMatrix4(inverse)
      spots.forEach((p,i)=>i<6 ? p.lerpVectors(h,k,.25+.15*i) : p.lerpVectors(k,b,(i-5)*.18))
      unturn.copy(this.quaternion).invert()
      while (slide<.15 && depth(slide)>.006) slide+=.004
    }
    this.position.addScaledVector(side,slide)
    strap?.(step.copy(side).multiplyScalar(slide))
    T.Object3D.prototype.updateMatrix.call(this)
  }
}

// 腰燈靠在腰帶前方。抬腿和揮臂時沿腰帶側移，僅示意物計算，沒有改動骨骼。
function swingLamp(T,lamp,root) {
  const hips=lamp.parent, inverse=new T.Matrix4(),pt=new T.Vector3()
  const limbs=[],blade=heldBlade(T,root,hips)
  const bone=n=>root.getObjectByName('mixamorig'+n)
  for(const side of ['Left','Right']) {
    for(const [from,to,r] of [['Arm','ForeArm',.067],['UpLeg','Leg',.103],['Hand','HandPinky3',.044],['ForeArm','Hand',.055],['Hand','HandMiddle2',.055],['Hand','HandThumb3',.035]]) {
      const a=bone(side+from),b=bone(side+to)
      if (a && b) limbs.push({a,b,r,line:new T.Line3()})
    }
  }
  limbs.push({a:hips,b:bone('Spine1'),r:.118,line:new T.Line3()})
  const base=lamp.position.clone()
  const trial=new T.Vector3()
  let edge
  function safe(v) {
    if (edge && edge.closestPointToPoint(v,true,pt).distanceToSquared(v)<.102**2) return false
    for(const {line,r} of limbs) {
      line.closestPointToPoint(v,true,pt)
      if (pt.distanceToSquared(v)<(r+.055)**2) return false
    }
    return true
  }
  lamp.updateMatrix=function() {
    edge=blade()
    inverse.copy(hips.matrixWorld).invert()
    this.position.copy(base)
    for(const {a,b,line} of limbs) {
      line.start.setFromMatrixPosition(a.matrixWorld).applyMatrix4(inverse)
      line.end.setFromMatrixPosition(b.matrixWorld).applyMatrix4(inverse)
    }
    for(let i=0;i<10;i++) {
      for(const {line,r} of limbs) {
        line.closestPointToPoint(this.position,true,pt)
        pt.subVectors(this.position,pt)
        const d=pt.length()
        if(d<r+.055 && d>0) this.position.addScaledVector(pt,(r+.055-d)/d)
      }
      this.position.x=Math.max(.022,this.position.x)
      this.position.z=Math.max(.085,this.position.z)
      const d=Math.hypot(this.position.x,this.position.z)
      if(d<.175) {
        this.position.x*=.175/d
        this.position.z*=.175/d
      }
    }
    // 軀幹、手臂與膝蓋夾住燈時，在左前方找離原掛點最近的空隙。
    if (!safe(this.position)) {
      let best=Infinity
      for (let i=0;i<9;i++) for(let j=-4;j<=3;j++) for(let k=0;k<10;k++) {
        trial.set(.025+i*.032,.025+j*.033,.1+k*.025)
        const d=trial.distanceToSquared(base)
        if(d<best && safe(trial)) {
          this.position.copy(trial)
          best=d
        }
      }
    }
    T.Object3D.prototype.updateMatrix.call(this)
  }
}

// 正式模型交付前，只有檢視端指定 cosmetic=demo 才能建立示意物。
// 本機與遠端共用幾何及材質，卸下時只移除該角色的節點。
// loadHat、loadLamp、loadBag、loadStrap(性別) 各回傳一份模型。有人穿上那一件才呼叫，沒人穿就不下載。
// 下載中先不畫，載到後呼叫 changed 讓外面重戴一次；失敗先戴示意物，30 秒後再試。grade 回傳畫質 0～4。
export function createWear(T, search = location.search, {loadHat, loadLamp, loadBag, loadStrap, changed, acting, grade} = {}) {
  if (!appearanceDemo('cosmetic', search)) return null
  const mounted = new WeakMap(), assets = new Map(), parts = new Map()
  const linear = (...maps) => { for (const t of maps) if (t) t.encoding = T.LinearEncoding } // 和其他裝備一樣
  function part(key, load, prepare) {
    if (!parts.has(key)) parts.set(key,{model:null,state:load ? '' : 'none',retry:0})
    const s = parts.get(key)
    if (!load || s.model || s.state==='busy' || performance.now()<s.retry) return s
    if (s.state!=='failed') s.state = 'busy'
    s.retry = Infinity
    load().then(g => {
      s.model = prepare(g)
      s.state = 'ready'
    }).catch(e => {
      console.warn('外觀模型載入失敗，先用示意物', key, e)
      s.state = 'failed'
      s.retry = performance.now()+30000
    }).then(() => changed?.())
    return s
  }
  const byLevel = g => {
    const levels = []
    g.scene.traverse(o => { if (o.isMesh) levels[+o.name.slice(-1)] = o })
    return levels
  }
  const hatPart = () => part('斗笠',loadHat,g => {
    const levels = byLevel(g)
    for (const {material} of levels) {
      material.side = T.DoubleSide
      linear(material.map,material.normalMap)
    }
    return levels
  })
  // 潮燈（m/tide_lamp.json）：三級，每級分皮環 strap、燈身 lamp、玻璃 glass，原點都在銅環掛進皮環的那一點
  const lampPart = () => part('提燈',loadLamp,g => {
    const levels = [{},{},{}]
    g.scene.traverse(o => {
      const [,kind,i] = /^(lamp|strap|glass)_lod(\d)$/.exec(o.name)||[]
      if (o.isMesh && kind) levels[i][kind] = o
    })
    for (const {material:m} of [levels[0].lamp,levels[0].glass]) linear(m.map,m.normalMap,m.emissiveMap)
    levels[0].glass.material.depthWrite = false
    levels[0].lamp.material.emissiveIntensity = 2.6 // 燭火：只發光、不加燈
    levels[0].glass.material.emissiveIntensity = 2.8
    return levels
  })
  // 郵差包（m/mail_bag.json）：三級，原點在包背面中心、寬＝1
  const bagPart = () => part('郵差包',loadBag,g => {
    const levels = byLevel(g), {material} = levels[0]
    linear(material.map,material.normalMap)
    const leather = material.clone()   // 會彎的背帶要另一份材質，不帶法線圖（沒有切線）
    leather.normalMap = null
    leather.skinning = true
    leather.side = T.DoubleSide
    return {levels,leather}
  })
  // 背帶男女各一條，只載穿的那一性別；掛點寫在背帶檔裡
  const strapPart = sex => part('背帶'+sex,loadStrap && (()=>loadStrap(sex)),d => d)
  // 遠近換級：低畫質提早換簡單的模型，高畫質晚一點換
  const far = [.5,.75,1,1.5,2]
  function levelsAt(lod, steps) {
    lod.update = function(camera) {
      const k = far[grade?.() ?? 2] || 1
      for (let i=0;i<steps.length;i++) this.levels[i].distance = steps[i]*k
      T.LOD.prototype.update.call(this,camera)
    }
    return lod
  }
  function mailBag(levels,{th,roll,size}) {
    const bag = levelsAt(new T.LOD(),[0,5,14])
    levels.forEach((l,i) => {
      const part = new T.Mesh(l.geometry,l.material)
      part.castShadow = part.receiveShadow = true
      bag.addLevel(part,[0,5,14][i])
    })
    bag.name = 'cosmetic_back'
    bag.scale.setScalar(size)
    bag.rotation.set(0,th*Math.PI/180,roll*Math.PI/180,'YXZ')
    return bag
  }
  // 模型的帽緣半徑＝1、底面＝0。三種髮型尺寸只差比例，共用同一份幾何與貼圖。
  function strawHat(straw,{brim,rise}) {
    const hat = levelsAt(new T.LOD(),[0,7,20])
    straw.forEach((o,i) => {
      const part = new T.Mesh(o.geometry,o.material)
      part.scale.setScalar(brim)
      part.position.y = -rise/2
      part.castShadow = part.receiveShadow = true
      hat.addLevel(part,[0,7,20][i])
    })
    return hat
  }
  function mesh(slot, make, color) {
    if (!assets.has(slot)) assets.set(slot, [make(),new T.MeshStandardMaterial({color,roughness:.84})])
    const obj = new T.Mesh(...assets.get(slot))
    obj.name = 'cosmetic_' + slot
    obj.castShadow = obj.receiveShadow = true
    return obj
  }
  function clear(root) {
    const old = mounted.get(root)
    if (!old) return
    for (const obj of old.nodes) {
      obj.parent?.remove(obj)
      if (obj.name==='cosmetic_strap' || obj.name==='mail_strap') obj.material.dispose()
    }
    if (old.loose && old.hair.geometry===old.tight) old.hair.geometry=old.loose
    mounted.delete(root)
  }
  // 火焰外的一圈柔光：永遠朝鏡頭的發光面片，不加燈。留在燈的中心，被燈身擋住的地方不染色，銅綠才看得出來
  function halo() {
    if (!assets.has('halo')) {
      const n=64,px=new Uint8Array(n*n*4)
      for (let i=0;i<n*n;i++) {
        const d=Math.min(1,Math.hypot(i%n-31.5,Math.floor(i/n)-31.5)/31.5)
        const k=(1-d)**2*(.62+.38*(1-d)**4)
        px.set([255*k,150*k,52*k,255],i*4)
      }
      const map=new T.DataTexture(px,n,n,T.RGBAFormat)
      map.magFilter=map.minFilter=T.LinearFilter
      map.needsUpdate=true
      const m=new T.SpriteMaterial({map,blending:T.AdditiveBlending,depthWrite:false,transparent:true,fog:false})
      assets.set('halo',m)
    }
    const o=new T.Sprite(assets.get('halo'))
    o.position.y=(1.42-4.35)*lampSize
    o.scale.setScalar(.36)
    o.raycast=()=>{}
    return o
  }
  // 皮帶：從銅鉤直直垂到皮環。座標以燈環為原點，z 朝外
  function hangingStrap(tide,{r,waist}) {
    const flat=waist-r+.004,line=[.6*lampSize,.034,.044,.054,drop].map(y=>new T.Vector2(0,y))
    const half=.0125,thick=.0032,P=[],N=[],U=[],I=[]
    const quad=(a,b,c,d,n)=>{
      const k=P.length/3
      P.push(...a,...b,...c,...d)
      for (let i=0;i<4;i++) N.push(...n)
      I.push(k,k+1,k+2,k,k+2,k+3)
    }
    let run=0
    const ways=line.map((p,i)=>new T.Vector2().subVectors(line[Math.min(i+1,line.length-1)],line[Math.max(i-1,0)]).normalize())
    for (let i=0;i<line.length-1;i++) {
      const [a,b]=[line[i],line[i+1]],[da,db]=[ways[i],ways[i+1]],u0=run,u1=run+=a.distanceTo(b)
      const at=(p,d,x,side)=>[x,p.y+d.x*thick*side,p.x-d.y*thick*side],m=new T.Vector2().addVectors(da,db).normalize()
      const uv=(u,v)=>[.42+u*1.5,.13+v*.055]
      quad(at(a,da,-half,1),at(b,db,-half,1),at(b,db,half,1),at(a,da,half,1),[0,m.x,-m.y])
      U.push(...uv(u0,0),...uv(u1,0),...uv(u1,1),...uv(u0,1))
      quad(at(a,da,half,-1),at(b,db,half,-1),at(b,db,-half,-1),at(a,da,-half,-1),[0,-m.x,m.y])
      U.push(...uv(u0,0),...uv(u1,0),...uv(u1,1),...uv(u0,1))
      for (const x of [-half,half]) {
        const s=Math.sign(x)
        quad(at(a,da,x,s),at(b,db,x,s),at(b,db,x,-s),at(a,da,x,-s),[s,0,0])
        U.push(...uv(u0,0),...uv(u1,0),...uv(u1,.08),...uv(u0,.08))
      }
    }
    // 褲腰上的皮片
    const patch=new T.BoxGeometry(.03,.046,.005)
    // 銅扣：四根圓邊方條圍住皮帶。銅鉤：從皮片撐出來，尖端往上收
    const frame=new T.TorusGeometry(.0165,.0026,6,4)
    frame.rotateZ(Math.PI/4)
    frame.scale(1.3,.95,1)
    const hook=new T.TubeGeometry(new T.CatmullRomCurve3([[0,drop-.012,flat],[0,drop-.006,flat*.7],[0,drop-.003,flat*.3],[0,drop,.001],[0,drop+.008,.0075]].map(v=>new T.Vector3(...v))),14,.0042,7)
    const pad=new T.TorusGeometry(.009,.003,6,10)
    const brassAt=(u,v)=>[.945+.02*u,.395+.03*v]
    for (const [part,x,y,z,uv] of [
      [patch,0,drop-.012,flat,(u,v)=>[.45+.05*u,.13+.055*v]],
      [frame,0,.045,.002,brassAt],[hook,0,0,0,brassAt],[pad,0,drop-.012,flat+.003,brassAt],
    ]) {
      const base=P.length/3,{position:q,normal:n,uv:t}=part.attributes
      for (let i=0;i<q.count;i++) {
        P.push(q.getX(i)+x,q.getY(i)+y,q.getZ(i)+z)
        N.push(n.getX(i),n.getY(i),n.getZ(i))
        U.push(...uv(t.getX(i),t.getY(i)))
      }
      for (const i of part.index.array) I.push(base+i)
    }
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(P,3))
    g.setAttribute('normal',new T.Float32BufferAttribute(N,3))
    g.setAttribute('uv',new T.Float32BufferAttribute(U,2))
    g.setIndex(I)
    if (!assets.has('tongue')) { // 沒有切線，不能用法線圖，不然整條發黑
      const skin=tide[0].strap.material.clone()
      skin.normalMap=null
      skin.vertexTangents=false
      skin.side=T.DoubleSide
      assets.set('tongue',skin)
    }
    const m=new T.Mesh(g,assets.get('tongue'))
    m.castShadow=m.receiveShadow=true
    return m
  }
  function tideLamp(tide,sex) {
    const lamp = new T.Group(), body = levelsAt(new T.LOD(),[0,5,14]), loop = levelsAt(new T.LOD(),[0,5,14]), at = belt[sex]
    tide.forEach(({lamp:shell,strap,glass},i) => {
      const part = new T.Group()
      for (const [o,to] of [[shell,part],[glass,part],[strap,loop]]) {
        const m = new T.Mesh(o.geometry,o.material)
        m.scale.setScalar(lampSize)
        m.castShadow = o!==glass
        m.receiveShadow = true
        if (to===part) part.add(m)
        else loop.addLevel(m,[0,5,14][i])
      }
      body.addLevel(part,[0,5,14][i])
    })
    const arm=new T.Group()
    arm.rotation.y=at.yaw
    arm.add(loop,hangingStrap(tide,at))
    lamp.add(body,arm)
    body.add(halo())
    lamp.name = 'cosmetic_waist'
    lamp.userData = {body,arm}
    return lamp
  }
  function apply(root, sex, mask, hair, cloak, style) {
    if (!root) return
    const code = peerCode(mask), old = mounted.get(root)
    if (!code || (sex!=='m' && sex!=='f')) return clear(root)
    // 只碰穿在身上的那幾件，沒穿的不會開始下載
    const wearing = [code&1 && hatPart(),code&2 && bagPart(),code&2 && strapPart(sex),code&4 && lampPart()].filter(Boolean)
    const loaded = wearing.map(p=>p.state).join()
    if (old && old.code===code && old.hair===hair && old.cloak===cloak && old.sex===sex && old.style===style && old.loaded===loaded) return
    clear(root)
    const show = p => p.state!=='busy' // 下載中先不畫
    const straw = code&1 ? hatPart().model : null, tide = code&4 ? lampPart().model : null
    const sack = code&2 ? bagPart() : null, sling = code&2 ? strapPart(sex) : null
    const nodes = []
    let loose,tight
    function attach(name, obj, x,y,z) {
      const bone = root.getObjectByName('mixamorig'+name)
      if (!bone?.isBone) return
      obj.position.set(x,y,z)
      bone.add(obj)
      nodes.push(obj)
    }
    if (code&1 && show(hatPart())) {
      if (straw && (tight=tuck(T,hair))) {
        loose=hair.geometry
        hair.geometry=tight
      }
      const {rise,crown,brim,z:offset}=profile(sex,style,!!straw)
      const hat=straw ? strawHat(straw,{brim,rise}) : mesh('head'+brim+':'+rise,()=>{
        const g=new T.CylinderGeometry(crown,brim,rise,segments)
        // 保留頂面與側壁，移除底蓋。
        g.setDrawRange(0,g.groups[2].start)
        return g
      },0xd9a45d)
      hat.name='cosmetic_head'
      if (!straw) hat.material.side=T.DoubleSide
      attach('Head',hat,0,hatHeight(hair,sex,style,0,0,!!straw)-rise/2,offset)
      if(hat.parent) tipHat(T,root,hat,hair,sex,style,!!straw)
    }
    if (sack?.model && sling.model) {
      const {hang}=sling.model
      const bag=mailBag(sack.model.levels,hang)
      attach('Hips',bag,...hang.o)
      const band=realStrap(T,root,sling.model,sack.model.leather)
      if (band) nodes.push(band)
      if (bag.parent) liftBag(T,bag,root,sex,hang.size,band?.userData.slide)
    } else if (sack && show(sack) && show(sling)) {
      const bag=mesh('back',()=>new T.BoxGeometry(.14,.10,.048),0x965837)
      const long=sex==='f' && style===10
      attach('Hips',bag,-.13,long ? -.076 : -.002,long ? -.186 : -.171)
      bag.rotation.y=.32
      const band=strap(T,root,sex)
      if (band) nodes.push(band)
    }
    if (code&4 && show(lampPart())) {
      const {r,y,yaw} = belt[sex]
      const lamp = tide ? tideLamp(tide,sex) : mesh('waist',()=>new T.CylinderGeometry(.028,.031,.074,6),0xf6bd54)
      if (!tide) lamp.material.emissive.setHex(0x9f4809)
      if (tide) attach('Hips',lamp,Math.sin(yaw)*r,y,Math.cos(yaw)*r)
      else attach('Hips',lamp,.1,.025,.143)
      if (lamp.parent) (tide ? hangLamp : swingLamp)(T,lamp,root,belt[sex],acting)
    }
    mounted.set(root,{code,hair,cloak,sex,style,loaded,nodes,loose,tight})
  }
  return {apply,clear}
}

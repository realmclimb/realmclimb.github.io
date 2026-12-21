import { appearanceDemo } from './appearance_demo.mjs'
import { peerCode } from './cosmetics.mjs'

// 頭骨局部座標。以每個頂點到斗笠內側斜面的距離求最低可戴高度。
// 帽頂有平面容納髮髻，帽緣向下包住頭髮。光頭採男女基礎頭型量得的高度。
const segments=48
const standard={brim:.345,crown:.145,rise:.115,z:-.065}
const high={brim:.4,crown:.235,rise:.15,z:-.105}
const twin={brim:.5,crown:.27,rise:.125,z:-.06}
function profile(sex,style) {
  if (sex==='f' && style===4) return twin
  return (sex==='m' ? style===9 : style===2) ? high : standard
}
const fits = new WeakMap()
export function hatHeight(hair,sex,style,angle=0,azimuth=0) {
  const {rise,crown,brim,z:offset}=profile(sex,style)
  const scalp = sex==='f' ? .503 : .496
  if (!hair?.geometry) return scalp+.002
  if (!fits.has(hair)) fits.set(hair,new Map())
  const cache=fits.get(hair)
  const key=angle*100+azimuth
  if (cache.has(key)) return cache.get(key)
  const c=Math.cos(angle),s=Math.sin(angle),sx=Math.sin(azimuth),sz=Math.cos(azimuth)
  const p=hair.geometry.attributes.position, m=hair.matrix.elements
  let top=scalp
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i)
    const dy=m[1]*x+m[5]*y+m[9]*z+m[13]-.27,dz=m[2]*x+m[6]*y+m[10]*z+m[14]
    const dx=m[0]*x+m[4]*y+m[8]*z+m[12],along=dx*sx+dz*sz
    const h=.27+dy*c-along*s
    if (h<top-rise) continue
    const r=Math.hypot(dx-sx*along+sx*(dy*s+along*c),dz-sz*along+sz*(dy*s+along*c)-offset)
    if (r>brim) continue
    top=Math.max(top,h+Math.max(0,r-crown)*rise/(brim-crown))
  }
  cache.set(key,top+.002)
  return top+.002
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
    if (!sword) return null
    sword.updateWorldMatrix(true,false)
    m.copy(parent.matrixWorld).invert().multiply(sword.matrixWorld)
    line.start.set(0,0,0).applyMatrix4(m)
    line.end.set(0,sword.userData.tipY,0).applyMatrix4(m)
    return line
  }
}

// 刀刃接近帽緣時，以頭型為支點向離劍的一側傾斜。每個候選姿勢仍需貼髮。
// 在帽子座標中裁出劍段與帽高重合的區間，再測它到帽軸的最短距離。
function tipHat(T,root,hat,hair,sex,style) {
  const blade=heldBlade(T,root,hat.parent)
  const {rise,z,brim}=profile(sex,style)
  const margin=brim>.45 ? .085 : .04
  const poses=[],a=new T.Vector3(),b=new T.Vector3()
  for (const angle of [0,.25,.5,.75,1,1.2]) {
    for (let j=0;j<(angle?8:1);j++) {
      const az=j*Math.PI/4
      const q=new T.Quaternion().setFromAxisAngle(new T.Vector3(-Math.cos(az),0,Math.sin(az)),angle)
      const y=hatHeight(hair,sex,style,angle,az)-rise/2
      const pos=new T.Vector3(0,y-.27,z).applyQuaternion(q)
      pos.y+=.27
      poses.push({pos,q,inv:q.clone().invert()})
    }
  }
  function clear(line,{pos,inv}) {
    a.copy(line.start).sub(pos).applyQuaternion(inv)
    b.copy(line.end).sub(pos).applyQuaternion(inv).sub(a)
    const h=rise/2+margin
    let lo=0,hi=1
    if(Math.abs(b.y)<1e-6) {
      if(Math.abs(a.y)>h)return true
    } else {
      const t=(-h-a.y)/b.y,u=(h-a.y)/b.y
      lo=Math.max(0,Math.min(t,u))
      hi=Math.min(1,Math.max(t,u))
      if(lo>hi)return true
    }
    const t=T.MathUtils.clamp(-(a.x*b.x+a.z*b.z)/(b.x*b.x+b.z*b.z||1),lo,hi)
    return (a.x+t*b.x)**2+(a.z+t*b.z)**2>(brim+margin)**2
  }
  hat.updateMatrix=function() {
    const line=blade()
    const pose=(line && poses.find(p=>clear(line,p)))||poses[0]
    this.quaternion.copy(pose.q)
    this.position.copy(pose.pos)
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
export function createWear(T, search = location.search) {
  if (!appearanceDemo('cosmetic', search)) return null
  const mounted = new WeakMap(), assets = new Map()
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
      if (obj.name==='cosmetic_strap') obj.material.dispose()
    }
    mounted.delete(root)
  }
  function apply(root, sex, mask, hair, cloak, style) {
    if (!root) return
    const code = peerCode(mask), old = mounted.get(root)
    if (old && old.code===code && old.hair===hair && old.cloak===cloak && old.sex===sex && old.style===style) return
    clear(root)
    if (!code || (sex!=='m' && sex!=='f')) return
    const nodes = []
    function attach(name, obj, x,y,z) {
      const bone = root.getObjectByName('mixamorig'+name)
      if (!bone?.isBone) return
      obj.position.set(x,y,z)
      bone.add(obj)
      nodes.push(obj)
    }
    if (code&1) {
      const {rise,crown,brim,z:offset}=profile(sex,style)
      const hat=mesh('head'+brim+':'+rise,()=>{
        const g=new T.CylinderGeometry(crown,brim,rise,segments)
        // 保留頂面與側壁，移除底蓋。
        g.setDrawRange(0,g.groups[2].start)
        return g
      },0xd9a45d)
      hat.name='cosmetic_head'
      hat.material.side=T.DoubleSide
      attach('Head',hat,0,hatHeight(hair,sex,style)-rise/2,offset)
      if(hat.parent) tipHat(T,root,hat,hair,sex,style)
    }
    if (code&2) {
      const bag=mesh('back',()=>new T.BoxGeometry(.14,.10,.048),0x965837)
      const long=sex==='f' && style===10
      attach('Hips',bag,-.13,long ? -.076 : -.002,long ? -.186 : -.171)
      bag.rotation.y=.32
      const band=strap(T,root,sex)
      if (band) nodes.push(band)
    }
    if (code&4) {
      const lamp = mesh('waist',()=>new T.CylinderGeometry(.028,.031,.074,6),0xf6bd54)
      lamp.material.emissive.setHex(0x9f4809)
      attach('Hips',lamp,.1,.025,.143)
      if (lamp.parent) swingLamp(T,lamp,root)
    }
    mounted.set(root,{code,hair,cloak,sex,style,nodes})
  }
  return {apply,clear}
}

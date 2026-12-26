import { limbReach } from '../animation/limb_reach.mjs'

// 盾牆退讓在原步態之後才確定。以最後一層蒙皮鎖定著地的掌，伸不及時改跨一步。
export function wardFeet(T) {
  const reach = limbReach(T), rigs = new WeakMap()
  const v = new T.Vector3(), dir = new T.Vector3(), inv = new T.Quaternion()
  const at = new T.Vector3(), delta = new T.Vector3()
  const init = (skin) => {
    const { bones, boneInverses } = skin.skeleton
    const { skinIndex, skinWeight, position } = skin.geometry.attributes
    const owners = new Map(), legs = []
    for (const name of ['frontHorselinkL','frontHorselinkR','rearHorselinkL','rearHorselinkR']) {
      const end = bones.find(b => b.name === name)
      if (!end) return []
      const upper = end.parent.parent
      const leg = { upper, end, anchor: at.clone(), rot: inv.clone(), points: [], held: false, swing: 0, joints: [] }
      legs.push(leg)
      end.traverse(o => { if (o.isBone) owners.set(bones.indexOf(o), leg) })
      upper.traverse(b => { if (b.isBone) leg.joints.push({ b, base: inv.clone(), lock: inv.clone() }) })
    }
    for (let i=0;i<position.count;i++) {
      let k = i*4
      for(let j=k+1;j<i*4+4;j++) if(skinWeight.array[j]>skinWeight.array[k]) k=j
      const f=owners.get(skinIndex.array[k])
      if(!f)continue
      const weights=[]
      v.fromBufferAttribute(position,i).applyMatrix4(skin.bindMatrix)
      let sum=0
      for(let j=i*4;j<i*4+4;j++){
        const w=skinWeight.array[j], n=skinIndex.array[j]
        if(!w)continue
        sum+=w
        weights.push({w,p:v.clone().applyMatrix4(boneInverses[n]),e:bones[n].matrixWorld.elements})
      }
      for(const o of weights)o.w/=sum
      f.points.push({weights})
    }
    return legs
  }
  function sample(f,floor,plant=false) {
    let low=Infinity,slip=0
    for(const p of f.points){
      let x=0,y=0,z=0
      for(const a of p.weights){
        const {e,p:q,w}=a
        x+=w*(q.x*e[0]+q.y*e[4]+q.z*e[8]+e[12])
        y+=w*(q.x*e[1]+q.y*e[5]+q.z*e[9]+e[13])
        z+=w*(q.x*e[2]+q.y*e[6]+q.z*e[10]+e[14])
      }
      const h=y-floor(x,z)
      low=Math.min(low,h)
      if(plant){p.x=x;p.z=z}
      else if(h<.025&&f.held)slip=Math.max(slip,(x-p.x)**2+(z-p.z)**2)
    }
    f.slip=slip
    return low
  }
  function reset(f){
    for(const o of f.joints)o.b.quaternion.copy(o.base)
    f.upper.updateMatrixWorld(true)
  }
  function move(f,x,y,z){
    dir.setFromMatrixPosition(f.end.parent.matrixWorld).sub(v.setFromMatrixPosition(f.upper.matrixWorld))
    reach(f,x,y,z,dir,0)
  }
  function solve(f,i,dt,floor,wolf){
    f.planted=f.held
    for(const o of f.joints)o.base.copy(o.b.quaternion)
    let low=f.low=sample(f,floor)
    at.setFromMatrixPosition(f.end.matrixWorld)
    if(f.held){
      delta.subVectors(f.anchor,at)
      if(low<.085&&Math.hypot(delta.x,delta.z)<((i===0||i===3) ? .16 : .24)){
        for(const o of f.joints)if(o.b!==f.upper&&o.b!==f.end.parent)o.b.quaternion.copy(o.lock)
        f.upper.updateMatrixWorld(true)
        move(f,delta.x,delta.y,delta.z)
        f.end.quaternion.copy(f.end.parent.getWorldQuaternion(inv).invert()).multiply(f.rot)
        f.end.updateMatrixWorld(true)
        const h=sample(f,floor)
        if(f.slip<.000004&&h<(wolf ? .019:.023)&&h>-.012&&v.setFromMatrixPosition(f.end.matrixWorld).distanceTo(f.anchor)<.002)return
        reset(f)
      }
      f.held=false
      f.swing=.083
    }
    if(f.swing>0){
      const t=1-f.swing/.083
      f.swing=Math.max(0,f.swing-dt)
      const h=.028+.026*Math.sin(t*Math.PI)
      // 灰狼收腿時原動畫可能已高於換步弧線，仍需從上一個支點平順接回。
      if(low<h||wolf){
        delta.subVectors(f.anchor,at).clampLength(0,wolf ? .32:.13).multiplyScalar(wolf?(1-t)**2*(1+2*t):(1-t)**2)
        move(f,delta.x,wolf?Math.max(h-low,delta.y*(1-t)) : h-low,delta.z)
        for(let j=0;j<6;j++){
          const gap=sample(f,floor)
          if(gap>.027)break
          // 踝已折到底時向外收膝，避免撲擊時爪尖仍埋在坡裡。
          dir.setFromMatrixPosition(f.end.matrixWorld).sub(v.setFromMatrixPosition(f.upper.matrixWorld))
          const k=j<2?0:.09/Math.max(.01,Math.hypot(dir.x,dir.z))
          move(f,dir.x*k,.043-gap,dir.z*k)
        }
      }
    }else if(low<.021){
      if(wolf&&low>.016){
        move(f,0,.007-low,0)
        low=sample(f,floor)
      }
      plant(f,low,floor)
    }
  }
  function plant(f,low,floor){
    f.swing=0
    for(let j=0;j<3&&low<.001;j++){
      move(f,0,.005-low,0)
      low=sample(f,floor)
    }
    at.setFromMatrixPosition(f.end.matrixWorld)
    f.anchor.copy(at)
    f.end.getWorldQuaternion(f.rot)
    for(const o of f.joints)o.lock.copy(o.b.quaternion)
    sample(f,floor,true)
    f.held=true
  }
  return (m,dt,floor,undo)=>{
    const skin=m.rig?.skin||m.g.getObjectByProperty?.('isSkinnedMesh',true)
    if(!skin||!floor)return
    let legs=rigs.get(skin)
    if(!legs)rigs.set(skin,legs=init(skin))
    m.g.updateMatrixWorld(true)
    const restore=keepNeck(T,skin,legs)
    undo.push(()=>{
      for(const l of legs){
        if(m.sp==='wolf')(l.last??=new T.Vector3()).setFromMatrixPosition(l.end.matrixWorld)
        reset(l)
      }
      restore()
    })
    for(let i=0;i<legs.length;i++)solve(legs[i],i,dt,floor,m.sp==='wolf')
    // 記住實際畫出的落點。灰狼由硬直轉追擊時，原片的後腿可能一格跨越數十公分。
    // 地面咬擊、衝撞也需要支撐。優先讓快跨完的腳落地，不可重設上一格仍貼地的錨點。
    if(legs.some(l=>l.held)||m.cb.lift>0||m.cb.st==='strike'&&m.cb.moves?.[m.cb.mv]?.shape==='leap')return
    const ready=legs.filter(l=>!l.planted&&l.low<.24)
    ready.sort((a,b)=>(a.swing+a.low)-(b.swing+b.low))
    for(const l of ready){
      reset(l)
      const low=l.low
      if(l.last){
        at.setFromMatrixPosition(l.end.matrixWorld)
        delta.subVectors(l.last,at)
        delta.y=0
        const span=delta.length()
        delta.multiplyScalar(span>0?Math.max(0,1-9*dt/span):0)
        move(l,delta.x,.006-low,delta.z)
      }else if(low>.01)move(l,0,.006-low,0)
      let gap=sample(l,floor)
      // 接近伸直時往肩下收掌，維持原本骨長。
      for(let j=0;j<3&&gap>.017;j++){
        dir.setFromMatrixPosition(l.upper.matrixWorld).sub(v.setFromMatrixPosition(l.end.matrixWorld))
        const k=Math.min(.5,.055/Math.max(.01,Math.hypot(dir.x,dir.z)))
        move(l,dir.x*k,.006-gap,dir.z*k)
        gap=sample(l,floor)
      }
      if(gap<.018){
        plant(l,gap,floor)
        break
      }
      reset(l)
      if(low<.028)move(l,0,.034-low,0)
    }
  }
}

// 頸側有些頂點混到肩甚至趾骨。頸部三角形只取換步前的骨矩陣，避免支撐腳帶動頸皮。
const guards=new WeakMap()
function keepNeck(T,skin,legs){
  const {geometry:g,skeleton:sk}=skin
  let guard=guards.get(skin)
  if(!guard||guard.source!==sk||guard.mesh!==g){
    const moving=new Set(legs.flatMap(l=>l.joints.map(j=>j.b)))
    const {skinIndex:id,skinWeight:w}=g.attributes
    const near=new Uint8Array(id.count),index=g.index?.array,ids=id.clone()
    const bones=sk.bones.slice(),inverses=sk.boneInverses.slice(),copies=new Map()
    const neck=bones.map(b=>{
      for(;b?.isBone;b=b.parent)if(/^(neck|head)/i.test(b.name))return true
      return false
    })
    for(let j=0;j<id.array.length;j++)if(w.array[j]&&neck[id.array[j]])near[j>>2]=1
    for(let t=0;t<(index?.length??id.count);t+=3){
      const tri=[index?.[t]??t,index?.[t+1]??t+1,index?.[t+2]??t+2]
      if(!tri.some(i=>near[i]))continue
      for(const i of tri)for(let j=i*4;j<i*4+4;j++){
        const n=id.array[j],b=bones[n]
        if(!w.array[j]||!moving.has(b))continue
        if(!copies.has(b)){
          copies.set(b,bones.length)
          bones.push(new T.Bone())
          inverses.push(inverses[n])
        }
        ids.array[j]=copies.get(b)
      }
    }
    const geometry=g.clone().setAttribute('skinIndex',ids)
    const skeleton=new T.Skeleton(bones,inverses)
    guard={geometry,skeleton,copies,mesh:g,source:sk}
    guards.set(skin,guard)
    const dispose=()=>{
      geometry.dispose()
      skeleton.dispose?.()
      g.removeEventListener('dispose',dispose)
    }
    g.addEventListener('dispose',dispose)
  }
  for(const [b,i] of guard.copies)guard.skeleton.bones[i].matrixWorld.copy(b.matrixWorld)
  skin.geometry=guard.geometry
  skin.skeleton=guard.skeleton
  return ()=>{skin.geometry=g;skin.skeleton=sk}
}

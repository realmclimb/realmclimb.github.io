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
  function solve(f,i,dt,floor){
    f.planted=f.held
    for(const o of f.joints)o.base.copy(o.b.quaternion)
    let low=sample(f,floor)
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
        if(f.slip<.000004&&h<.023&&h>-.012&&v.setFromMatrixPosition(f.end.matrixWorld).distanceTo(f.anchor)<.002)return
        reset(f)
      }
      f.held=false
      f.swing=.1
    }
    if(f.swing>0){
      const t=1-f.swing/.1
      f.swing=Math.max(0,f.swing-dt)
      const h=.033+.045*Math.sin(t*Math.PI)
      if(low<h){
        delta.subVectors(f.anchor,at).clampLength(0,.13).multiplyScalar((1-t)**2)
        move(f,delta.x,h-low,delta.z)
        for(let j=0;j<6;j++){
          const gap=sample(f,floor)
          if(gap>.027)break
          // 踝已折到底時向外收膝，避免撲擊時爪尖仍埋在坡裡。
          dir.setFromMatrixPosition(f.end.matrixWorld).sub(v.setFromMatrixPosition(f.upper.matrixWorld))
          const k=j<2?0:.09/Math.max(.01,Math.hypot(dir.x,dir.z))
          move(f,dir.x*k,.043-gap,dir.z*k)
        }
      }
    }else if(low<.021)plant(f,low,floor)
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
    undo.push(()=>{for(const f of legs)reset(f)})
    for(let i=0;i<legs.length;i++)solve(legs[i],i,dt,floor)
    // 未騰空而最後一隻腳剛要抬起，先讓跨得最遠的另一腳落地。
    if(!legs.some(l=>l.held)&&!m.cb.lift&&m.cb.st!=='strike'){
      let best=null
      for(const l of legs)if(!l.planted&&(!best||l.swing<best.swing))best=l
      if(best){
        reset(best)
        const low=sample(best,floor)
        if(low<.055){
          if(low>.01)move(best,0,.006-low,0)
          plant(best,sample(best,floor),floor)
        }
      }
    }
  }
}

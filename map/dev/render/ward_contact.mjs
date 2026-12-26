// 盾與獸都已擺好當格姿勢才量。每片盾按橫向 4 cm 分欄取外緣，避免把兩翼當成平牆。
export function wardContact(T,scene,panels,pivot,group){
  const front=new Float32Array(81),v=new T.Vector3(),mat=new T.Matrix4(),bones=[]
  const tracked=new Set(),offsets=new Map(),local=new T.Matrix4()
  let active=false,weight=0,near=false,settle=0
  const parts=new WeakMap(),dir=new T.Vector3(),inverse=new T.Matrix4()
  // 每個骨架只找一次受力關節。根節點、髖、著地腳不參與格擋退讓。
  function anchors(sk){
    if(parts.has(sk))return parts.get(sk)
    const map=sk.bones.map(b=>{
      for(let o=b;o?.isBone;o=o.parent){
        if(/^(neck1|tail[12]|frontLwr[LR]|frontLegR_03)$/.test(o.name))return o
      }
      return null
    })
    parts.set(sk,map);return map
  }
  function profile(){
    front.fill(-Infinity)
    pivot.updateMatrix()
    const slope=Math.tan(pivot.rotation.x)
    for(const p of panels){
      p.updateMatrix()
      mat.multiplyMatrices(pivot.matrix,p.matrix)
      const a=p.geometry.attributes.position
      for(let i=0;i<a.count;i++){
        v.fromBufferAttribute(a,i).applyMatrix4(mat)
        const col=40+Math.round(v.x*25)
        for(let j=col-1;j<=col+1;j++)front[j]=Math.max(front[j],v.z-slope*v.y)
      }
    }
    // 長三角形跨過沒有頂點的欄位時，以兩側較外的深度保守補齊。
    let left=-1
    for(let i=0;i<front.length;i++)if(Number.isFinite(front[i])){
      if(left>=0)for(let j=left+1;j<i;j++)front[j]=Math.max(front[left],front[i])
      left=i
    }
  }
  // r128 的 boneTransform 直接讀整數權重。依 GPU 的 normalized 規則還原，再投影到盾的座標。
  function contact(m,sin,cos){
    const g=m.g,slope=Math.tan(pivot.rotation.x)
    const o=group.position
    local.makeRotationY(-group.rotation.y)
    local.setPosition(-o.x*cos+o.z*sin,-o.y,-o.x*sin-o.z*cos)

    g.updateMatrixWorld(true)
    g.traverseVisible(mesh=>{
      if(!mesh.isSkinnedMesh)return
      const {position:a,skinIndex:id,skinWeight:w}=mesh.geometry.attributes
      const sk=mesh.skeleton,anchor=anchors(sk)
      const unit=w.normalized?1/(2**(8*w.array.BYTES_PER_ELEMENT)-1):1
      for(let i=0;i<sk.bones.length;i++){
        const b=bones[i]??=new T.Matrix4()
        b.multiplyMatrices(local,sk.bones[i].matrixWorld).multiply(sk.boneInverses[i]).multiply(mesh.bindMatrix)
      }
      for(let i=0;i<a.count;i++){
        const joint=anchor[id.array[4*i]]
        if(!joint)continue
        const x=a.getX(i),y=a.getY(i),z=a.getZ(i)
        let side=0,d=0,h=0
        for(let k=0;k<4;k++){
          const j=4*i+k,q=w.array[j]*unit
          if(!q)continue
          const e=bones[id.array[j]].elements
          side+=q*(x*e[0]+y*e[4]+z*e[8]+e[12])
          h+=q*(x*e[1]+y*e[5]+z*e[9]+e[13])
          d+=q*(x*e[2]+y*e[6]+z*e[10]+e[14])
        }
        if(h<0||h>2.35||Math.abs(side)>1.55)continue
        const need=front[40+Math.round(side*25)]+slope*h+.025-d
        if(!(need>0))continue
        const limb=joint.name.startsWith('front')
        if(limb&&(m.cb.mv!=='tiger_swipe'||!['strike','recover'].includes(m.cb.st)||h<.32))continue
        let r=offsets.get(joint)
        if(!r){r={value:0,target:0,g,limb};offsets.set(joint,r)}
        r.target=Math.max(r.target,need*weight)
      }
    })
  }
  function show(mobs,dt,saved,tier){
    if(tier&&tier!=='ultra'&&tier!=='extreme'){clear();return}
    const o=group.position,sin=Math.sin(group.rotation.y),cos=Math.cos(group.rotation.y)
    near=false
    if(active||settle>0)for(const m of mobs){
      const g=m.g
      if(!g?.visible||!m.cb||m.cb.st==='dead')continue
      const dx=g.position.x-o.x,dz=g.position.z-o.z
      const d=dx*sin+dz*cos,side=dx*cos-dz*sin
      if(d<.1||d>5.8||Math.abs(side)>Math.min(3,d*3.1)||Math.abs(g.position.y-o.y)>2.6)continue
      if(active)tracked.add(m)
      else if(!tracked.has(m))continue
      if(active&&!near)profile()
      near=true
      // 衝刺時模型還在上一格；取當格座標，不把突進本身截成慢動作。
      // 收招後逐步交回原本的骨架跟隨，避免受擊位移的第一格跳回舊座標。
      if(!saved.has(g)&&Number.isFinite(m.X)&&Number.isFinite(m.Y)){
        const lagX=g.position.x-(m.X-600),lagZ=g.position.z-(550-m.Y)
        const lag=Math.hypot(lagX,lagZ)
        if(lag>.02){
          const blend=Math.min(1,settle/.22)*(1-.02/lag)
          saved.set(g,g.position.clone())
          g.position.x-=lagX*blend;g.position.z-=lagZ*blend
          g.updateMatrixWorld(true)
        }
      }
      if(active)contact(m,sin,cos)
    }
    if(!active)settle=Math.max(0,settle-dt)
    for(const [joint,r] of offsets){
      if(!r.g.visible||!joint.parent){offsets.delete(joint);continue}
      // 揮出的爪子頂在盾上；放下時使用原本的落腳點。碎盾後頸部不瞬間彈回。
      const step=Math.min(.048,Math.max(0,dt)*2.88)
      r.value=r.limb&&r.target?r.target:Math.max(r.target,r.value-step)
      r.target=0
      if(r.value<.001){offsets.delete(joint);continue}
      if(saved.has(joint))continue
      saved.set(joint,joint.position.clone())
      inverse.copy(joint.parent.matrixWorld).invert()
      dir.set(sin,0,cos).multiplyScalar(r.value).applyMatrix4(inverse)
      v.set(0,0,0).applyMatrix4(inverse)
      joint.position.add(dir.sub(v))
      joint.updateMatrixWorld(true)
    }
    if(!active&&!settle&&!offsets.size)clear()
  }
  function clear(){
    active=near=false;settle=0;tracked.clear();offsets.clear();scene.userData.wardViews?.delete(show)
  }
  return {
    get near(){return near},
    set(on,fade){
      active=on;weight=fade
      if(on)settle=1.2
      if(on)(scene.userData.wardViews??=new Set()).add(show)
    },
    // 自然收招後保留短暫的座標跟隨，涵蓋擊退後再次追擊急停。取消、換檔立即清空。
    finish(){if(active||!tracked.size)clear()},
    clear
  }
}

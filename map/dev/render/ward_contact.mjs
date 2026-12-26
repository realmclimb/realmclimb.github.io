// 盾與獸都已擺好當格姿勢才量。每片盾按橫向 4 cm 分欄取外緣，避免把兩翼當成平牆。
export function wardContact(T,scene,panels,pivot,group,ground){
  const front=new Float32Array(81),v=new T.Vector3(),mat=new T.Matrix4(),bones=[]
  const offsets=new Map(),local=new T.Matrix4()
  let active=false,weight=0
  function profile(){
    front.fill(-Infinity)
    pivot.updateMatrix()
    for(const p of panels){
      p.updateMatrix()
      mat.multiplyMatrices(pivot.matrix,p.matrix)
      const a=p.geometry.attributes.position
      for(let i=0;i<a.count;i++){
        v.fromBufferAttribute(a,i).applyMatrix4(mat)
        const col=40+Math.round(v.x*25)
        for(let j=col-1;j<=col+1;j++)if(v.z>front[j])front[j]=v.z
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
  function contact(g,sin,cos){
    const o=group.position
    local.makeRotationY(-group.rotation.y)
    local.setPosition(-o.x*cos+o.z*sin,-o.y,-o.x*sin-o.z*cos)
    let depth=0
    g.updateMatrixWorld(true)
    g.traverseVisible(mesh=>{
      if(!mesh.isSkinnedMesh)return
      const {position:a,skinIndex:id,skinWeight:w}=mesh.geometry.attributes
      const sk=mesh.skeleton
      const unit=w.normalized?1/(2**(8*w.array.BYTES_PER_ELEMENT)-1):1
      for(let i=0;i<sk.bones.length;i++){
        const b=bones[i]??=new T.Matrix4()
        b.multiplyMatrices(local,sk.bones[i].matrixWorld).multiply(sk.boneInverses[i]).multiply(mesh.bindMatrix)
      }
      for(let i=0;i<a.count;i++){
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
        depth=Math.max(depth,front[40+Math.round(side*25)]+.025-d)
      }
    })
    return depth
  }
  function show(mobs,dt,saved){
    const o=group.position,sin=Math.sin(group.rotation.y),cos=Math.cos(group.rotation.y)
    let ready=false
    if(active)for(const m of mobs){
      const g=m.g
      if(!g?.visible||!m.cb||m.cb.st==='dead')continue
      const dx=g.position.x-o.x,dz=g.position.z-o.z
      const d=dx*sin+dz*cos,side=dx*cos-dz*sin
      if(d<.1||d>5.8||Math.abs(side)>Math.min(3,d*3.1)||Math.abs(g.position.y-o.y)>2.6)continue
      if(!ready){profile();ready=true}
      // 蓄力時先替前吻留位，迴轉中不追著每個縮回的爪尖前後滑動。
      const skin=contact(g,sin,cos)
      const reach=(m.cb.capF||0)+(m.cb.capW||0)
      // 夜鉤猞的短爪在兩格內伸出約 .75 m，前搖最後 .2 秒漸進預留至爪尖。
      // 野豬迴旋在前搖末段會更新整隻獸的膠囊長度，先讓出獠牙轉過的距離。
      const extent=m.cb.mv==='tiger_swipe'?3.12:m.sp==='boar'&&m.cb.mv==='boar_spin'?1.78:0
      const t=extent?Math.max(0,Math.min(1,1-(m.cb.wind-m.cb.t)/.2)):0
      const span=reach+Math.max(0,extent-reach)*t*t*(3-2*t)
      const reserve=Math.abs(side)<.75&&m.cb.st==='wind'?front[40]+span-d:0
      const push=Math.max(skin,reserve)*weight
      if(push>0){
        const rec=offsets.get(g)??{value:0}
        rec.target=push;offsets.set(g,rec)
      }
    }
    for(const [g,r] of offsets){
      const goal=r.target||0
      if(active){
        r.value=Math.max(goal,r.value-dt*.85)
        r.elapsed=0;r.start=r.value
      }else{
        // 反擊將真身推出時，讓位移緩慢接回，避免碎盾第一格瞬移。
        r.elapsed+=dt
        const t=Math.min(1,r.elapsed/.46)
        r.value=r.start*(1-t*t*(3-2*t))
      }
      r.target=0
      if(!g.visible||r.value<.002){offsets.delete(g);continue}
      if(saved.has(g))continue
      saved.set(g,g.position.clone())
      const y=ground?.(g.position.x,g.position.z)
      g.position.x+=sin*r.value
      g.position.z+=cos*r.value
      if(Number.isFinite(y)){
        const rise=ground(g.position.x,g.position.z)-y
        if(Math.abs(rise)<.6)g.position.y+=rise
      }
      g.updateMatrixWorld(true)
    }
    if(!active&&!offsets.size)scene.userData.wardViews.delete(show)
  }
  return {
    set(on,fade){
      active=on;weight=fade
      if(on)(scene.userData.wardViews??=new Set()).add(show)
    },
    clear(){offsets.clear();scene.userData.wardViews?.delete(show)}
  }
}

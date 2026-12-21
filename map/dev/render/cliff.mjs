// 惠斯崖。模型原點在包圍盒中心，寬、高、厚沿本地 X、Y、Z，正面朝 +Z。
// 模型交付前僅供開發檢查。每一款每一級共用 geometry 和 material。
export const kinds = ['face1','face2','face3','pillar1','pillar2','corner','cap1','cap2','fall']

// 用包住整個水平投影的圓檢查線段，跨越折點也不會切進通道。
export function reserved(x,y,r,paths) {
  for (const [a,b,c,d,pad] of paths) {
    const u=c-a,v=d-b
    const t=Math.max(0,Math.min(1,((x-a)*u+(y-b)*v)/(u*u+v*v||1)))
    if (Math.hypot(x-a-t*u,y-b-t*v)<=pad+r) return true
  }
  return false
}

export function layout({cliffY,gridH,solidAt,ropes,bridges,falls},buildFace) {
  const paths=ropes.map(({a,b})=>[...a,...b,5])
  for(const [a,b,c,d,width] of bridges)paths.push([a,b,c,d,width/2+6])
  paths.push(...falls)
  const slots=[],blocked=[]
  function place(kind,x,y,z,width,height,depth,angle,bank=0) {
    // 繞區域 Z 軸偏斜的岩塊用完整投影檢查，實例仍套原始寬高。
    const co=Math.abs(Math.cos(bank)),si=Math.abs(Math.sin(bank))
    const w=width*co+height*si,h=height*co+width*si
    const r=Math.hypot(w,depth)/2
    if(reserved(x,y,r,paths))return
    const c=Math.cos(angle),s=Math.sin(angle)
    // 檢查整個佔地上的既有實體。忽略已埋在地形下方的部分。
    for(let i=0;i<=Math.ceil(w);i++)for(let j=0;j<=Math.ceil(depth);j++){
      const u=w*(i/Math.ceil(w)-.5),v=depth*(j/Math.ceil(depth)-.5)
      const a=x+c*u-s*v,b=y+s*u+c*v
      for(let k=Math.max(gridH(a,b),z-h/2)+.1;k<z+h/2;k+=1){
        if(solidAt(a,b,k)){blocked.push({kind,x,y,a,b,k});return}
      }
    }
    slots.push({kind,x,y,z,w:width,h:height,depth,angle,bank,lod:-1})
    return true
  }
  // 西側緩坡和東側水道不封牆。依坡頂與坡腳的實際高差縮放。
  for(let i=0,x=282;x<=784;i++,x+=12){
    const y=cliffY(x),lo=gridH(x,y-4),hi=gridH(x,y+6),h=hi-lo
    if(h<12)continue
    const left=(y-cliffY(x-12))/12,right=(cliffY(x+12)-y)/12
    const angle=Math.atan((left+right)/2)
    const edge=falls.some(f=>reserved(x,y,19,[f]))
    const kind=edge?'fall':Math.abs(right-left)>.09?'corner':kinds[i%3]
    // 模型版先決定交疊、縱深與崖頂，再以最終佔地檢查通道與碰撞。
    if(buildFace){
      buildFace(place,{i,x,y,lo,hi,angle,kind})
      continue
    }
    place(kind,x,y,(lo+hi)/2,12.4/Math.cos(angle),h+1,5,angle)
    if(i%3===1)place(i%2?'pillar1':'pillar2',x,y-3,lo+h*.37,4,h*.8,6,angle)
    if(i%2===0)place(i%4?'cap1':'cap2',x,y+4,hi,7,3,4,angle)
  }
  return {slots,blocked,paths}
}

export function instances(T,scene,slots,models) {
  const batches=new Map(),transform=new T.Object3D()
  for(const p of slots){
    transform.position.set(p.x-600,p.z,550-p.y)
    transform.rotation.set(0,p.angle,p.bank||0)
    transform.scale.set(p.w,p.h,p.depth)
    transform.updateMatrix()
    p.matrix=transform.matrix.clone()
    p.groups=models[p.kind].map(model=>{
      if(!batches.has(model)){
        const mesh=new T.InstancedMesh(model.geometry,model.material,slots.length)
        mesh.frustumCulled=false
        mesh.visible=false
        scene.add(mesh)
        batches.set(model,mesh)
      }
      return batches.get(model)
    })
  }
  function update(camera){
    let dirty=false
    for(const p of slots){
      const d=camera.position.distanceTo(p.matrixPosition)
      const level=d<(p.lod===0?84:76)?0:d<(p.lod===1?254:246)?1:2
      if(p.lod!==level){p.lod=level;dirty=true}
    }
    if(!dirty)return
    for(const m of batches.values())m.count=0
    for(const p of slots){
      const mesh=p.groups[p.lod]
      if(mesh)mesh.setMatrixAt(mesh.count++,p.matrix)
    }
    for(const m of batches.values()){
      m.visible=m.count>0
      if(m.visible)m.instanceMatrix.needsUpdate=true
    }
  }
  for(const p of slots)p.matrixPosition=new T.Vector3().setFromMatrixPosition(p.matrix)
  return {update,dispose(){for(const m of batches.values()){scene.remove(m);m.dispose()}}}
}

export function preview(T,scene,camera,world,search=location.search){
  if(!new URLSearchParams(search).has('cliffdev'))return
  const plan=layout(world)
  const geometry=new T.BoxGeometry()
  const models={},materials=[]
  for(let i=0;i<kinds.length;i++){
    models[kinds[i]]=[0,1].map(lod=>{
      const material=new T.MeshBasicMaterial({color:new T.Color().setHSL(i/9,.65,lod?.34:.6),wireframe:!!lod})
      materials.push(material)
      return {geometry,material}
    })
  }
  const view=instances(T,scene,plan.slots,models)
  const tick=(r,s,c)=>{if(c===camera)view.update(camera)}
  scene.userData.pre.push(tick)
  return {...plan,dispose(){
    const hooks=scene.userData.pre,i=hooks.indexOf(tick)
    if(i>=0)hooks.splice(i,1)
    view.dispose()
    geometry.dispose()
    for(const m of materials)m.dispose()
  }}
}

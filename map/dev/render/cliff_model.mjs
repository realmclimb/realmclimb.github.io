// 僅供 ?cliffdev。三種寬崖與轉角、瀑布側壁沿用同款模型，不用幾何積木代替未到的岩柱、頂岩。
import {layout,instances} from './cliff.mjs'

export function unitGeometry(T,mesh){
  const geometry=mesh.geometry.clone(),p=geometry.attributes.position
  // r128 直接改量化的 Int16 position 會把單位盒捨入為零。
  const xyz=new Float32Array(3*p.count)
  for(let i=0;i<p.count;i++){
    xyz[i*3]=p.getX(i)
    xyz[i*3+1]=p.getY(i)
    xyz[i*3+2]=p.getZ(i)
  }
  geometry.setAttribute('position',new T.BufferAttribute(xyz,3))
  geometry.computeBoundingBox()
  const size=geometry.boundingBox.getSize(new T.Vector3())
  if(Math.min(size.x,size.y,size.z)<=0)throw new Error('崖壁模型缺少厚度')
  geometry.center()
  geometry.scale(1/size.x,1/size.y,1/size.z)
  // 量化法線在 r128 的 applyMatrix4 會被截斷，在單位盒上重新求面積加權法線。
  geometry.deleteAttribute('normal')
  geometry.computeVertexNormals()
  return geometry
}

export async function previewRock(T,scene,camera,world,mdl,search=location.search){
  if(!new URLSearchParams(search).has('cliffdev'))return
  const model=await mdl('CLIFF_W1')
  const mesh=model.getObjectByProperty('isMesh',true)
  if(!mesh)throw new Error('CLIFF_W1 缺少網格')
  const face={geometry:unitGeometry(T,mesh),material:mesh.material}
  const plan=layout(world),models={}
  plan.slots=plan.slots.filter(p=>['face1','face2','face3','corner','fall'].includes(p.kind))
  // 高差特別大才疊放，避免每段反覆出現同一條草帶，隨高差分層，沿用通過避障的水平投影。
  plan.slots=plan.slots.flatMap(p=>{
    models[p.kind]=[face,face]
    const count=Math.max(1,Math.ceil(p.h/48))
    const phase=Math.sin(p.x*.71+p.y*.37)
    const bottom=Math.min(p.z-p.h/2-4,world.gridH(p.x,p.y-5)-8)-5*(1+phase)
    const height=p.z+p.h/2-bottom-2-1.8*Math.sin(p.x*.63)
    const cut=i=>i===0||i===count?i:i+.21*Math.sin(i*2.31+p.x*.35)
    return Array.from({length:count},(_,i)=>{
      const lo=bottom+height*cut(i)/count,hi=bottom+height*cut(i+1)/count

      return {...p,z:(lo+hi)/2-(i===count-1?.65:0),h:hi-lo+1.3,
        depth:p.depth*(.87+.13*Math.sin(i*3+p.x*.37))}
    })
  })
  const view=instances(T,scene,plan.slots,models)
  const hooks=scene.userData.pre
  const tick=(r,s,c)=>{if(c===camera)view.update(camera)}
  hooks.push(tick)
  return {...plan,dispose(){
    const i=hooks.indexOf(tick)
    if(i>=0)hooks.splice(i,1)
    view.dispose()
    face.geometry.dispose()
  }}
}

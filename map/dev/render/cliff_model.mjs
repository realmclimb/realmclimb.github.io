// 僅供 ?cliffdev。主面、斜肩和頂塊都暫用 CLIFF_W1，不建立灰色幾何佔位。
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

// r128 的實例不支援負縮放。鏡像只做一次，翻轉三角形繞序，不改共用原件。
function mirrored(source){
  const g=source.clone()
  g.scale(-1,1,1)
  if(!g.index)g.setIndex(Array.from({length:g.attributes.position.count},(_,i)=>i))
  const idx=g.index.array
  for(let i=0;i<idx.length;i+=3){
    const a=idx[i]
    idx[i]=idx[i+1]
    idx[i+1]=a
  }
  return g
}

export function rockLayout(world){
  return layout(world,(place,{i,x,y,lo,hi,angle})=>{
    const odd=i%2
    const phase=Math.sin(i*2.31+.8)
    const rise=Math.sin(i*1.76+.2)
    const offset=1.5+(odd?-1:1)*(.75+.24*phase)
    const width=12/(.85*Math.cos(angle))
    const top=hi+rise*3.2
    const height=(hi-lo+15)*(1+.15*rise)
    // 鏡像和背面交替，從高差波動分出崖腳埋深，避免整段等高露出。
    const kind=i%4===1||i%4===2?'mirror':'rock'
    const yaw=angle+(odd?Math.PI:0)
    if(!place(kind,x,y-offset,top-height/2,width,height,6.25+.55*phase,yaw,.048*phase))return
    // 以同款的斜切面銜接兩段崖腳。下端埋入坡底，避免在立面中段露出水平底邊。
    const dx=4.5*Math.sin(i*4.33)
    const foot=world.gridH(x+dx,y-7)-6
    const shoulder=lo+(hi-lo)*(.55+.24*Math.sin(i*2.123))
    place(odd?'rock':'mirror',x+dx,world.cliffY(x+dx)-2.65,
      (foot+shoulder)/2,10+2.2*phase,shoulder-foot,6.7,angle+1.42*phase,.17*rise)
    // 用同款岩壁的側面作崖頂塊佔位，避免將三層岩紋壓成一排細線。
    const h=7+1.8*phase
    place(odd?'rock':'mirror',x+phase*2.5,y-offset+2.55,top-1.35,
      7.2+1.9*rise,h,6.25,angle+Math.PI*.5+.48*phase,.32*rise)
  })
}

export async function previewRock(T,scene,camera,world,mdl,search=location.search){
  if(!new URLSearchParams(search).has('cliffdev'))return
  const model=await mdl('CLIFF_W1')
  const mesh=model.getObjectByProperty('isMesh',true)
  if(!mesh)throw new Error('CLIFF_W1 缺少網格')
  const face={geometry:unitGeometry(T,mesh),material:mesh.material}
  const back={geometry:mirrored(face.geometry),material:mesh.material}
  const plan=rockLayout(world),models={rock:[face,face],mirror:[back,back]}
  const view=instances(T,scene,plan.slots,models)
  const hooks=scene.userData.pre
  const tick=(r,s,c)=>{if(c===camera)view.update(camera)}
  hooks.push(tick)
  return {...plan,dispose(){
    const i=hooks.indexOf(tick)
    if(i>=0)hooks.splice(i,1)
    view.dispose()
    face.geometry.dispose()
    back.geometry.dispose()
  }}
}

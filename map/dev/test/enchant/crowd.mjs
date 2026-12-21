// 本機攝影棚。用相同的十個真實角色、固定鏡頭與微幅擺動的手持劍比較關閉、一般、精簡。
// 呼叫者提供目前的主角及武器，場景只含受測物，測完還原 renderer 設定。
import { createContact } from '../../render/fx.mjs'
import { createEnchantFX } from '../../render/enchant.mjs'

export function crowd(T, renderer, hero, sword, samples=24) {
  const scene=new T.Scene()
  scene.background=new T.Color(0x182635)
  scene.add(new T.HemisphereLight(0xe0efff,0xd9ac74,1))
  const key=new T.DirectionalLight(0xffefdf,1.2)
  key.position.set(3,6,-4)
  scene.add(key)
  const floor=new T.Mesh(new T.PlaneGeometry(22,22),new T.MeshBasicMaterial({color:0x314051}))
  floor.rotation.x=-Math.PI/2
  scene.add(floor)
  const camera=new T.PerspectiveCamera(33,16/9,.05,50)
  camera.position.set(0,3.2,-10.8)
  camera.lookAt(0,1,0)
  const contact=createContact(T,scene,false),fx=createEnchantFX(T,scene,contact)
  const blades=[]
  const path=[]
  for(let obj=sword;obj!==hero;obj=obj.parent)path.unshift(obj.parent.children.indexOf(obj))
  for(let i=0;i<10;i++){
    const clone=T.SkeletonUtils.clone(hero)
    clone.position.set((i%5-2)*2.08,0,i<5?-1.45:1.45)
    clone.rotation.set(0,-.35,0)
    const hand=path.reduce((o,k)=>o.children[k],clone)
    blades.push({hand,rest:hand.rotation.x})
    scene.add(clone)
  }
  const gl=renderer.getContext(),pixel=new Uint8Array(4),size=renderer.getSize(new T.Vector2())
  const now=Performance.prototype.now.bind(performance)
  let frame=0
  const rows=[]
  function run(mode,measure){
    const enabled=mode!=='off'
    const start=now()
    for(let j=0;j<10;j++){
      const s=blades[j]
      s.hand.rotation.x=s.rest+.21*Math.sin(frame*.08+j)
      if(enabled)fx.sample(j,s.hand,0)
    }
    if(enabled)fx.step(1/60,camera,mode==='low')
    contact.step(1/60,camera)
    const updated=now()
    renderer.render(scene,camera)
    const submitted=now()
    // 除了 CPU 送繪，另量讀回一個像素的同步幀耗時。包含 GPU 完成和同步成本。
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
    const ended=now()
    const error=gl.getError()
    if(error)throw Error(mode+" frame "+frame+" WebGL "+error)
    if(measure)rows.push({mode,update:updated-start,cpu:submitted-start,total:ended-start,calls:renderer.info.render.calls})
    frame++
  }
  try {
    renderer.setSize(640,360,false)
    for(const mode of ['off','normal','low','low','normal','off']){
      for(let j=0;j<10;j++){
        fx.remove(j)
        if(mode!=='off')fx.set(j,j%2?'ice':'fire',j===0)
      }
      frame=0
      contact.step(2,camera)
      for(let n=0;n<28;n++){
        if(mode!=='off'){
          for(let j=0;j<10;j++)fx.sample(j,blades[j].hand,0)
          fx.step(1/60,camera,mode==='low')
        }
        contact.step(1/60,camera)
      }
      for(let n=0;n<4+samples/2;n++)run(mode,n>=4)
    }
    return {rows,renderer:gl.getExtension('WEBGL_debug_renderer_info')?
      gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER)}
  } finally {
    renderer.setSize(size.x,size.y,false)
    fx.dispose()
    floor.geometry.dispose()
    floor.material.dispose()
    contact.dispose()
  }
}

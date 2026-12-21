// 十人同步交戰。複製正式骨架、佩劍與野豬，各自使用獨立的 AnimationMixer。
// 只重播顯示狀態；四次命中由固定時間表提供，不呼叫傷害或網路程式。
import {createContact} from '../../render/fx.mjs'
import {playerChannel} from '../../render/enchant.mjs'

const clips=['MH_A1','MH_A2','MH_A3','MH_HV']
const start=[0,24,48,108],hit=[13,36,66,122],end=[24,48,86,148]
const bladeTime=[.188,.26,.336,.657]
export const frames=168

function pathTo(root,node){
  const path=[]
  for(;node!==root;node=node.parent){
    if(!node?.parent)throw Error('角色掛點不在模型上')
    path.unshift(node.parent.children.indexOf(node))
  }
  return clone=>path.reduce((o,k)=>o.children[k],clone)
}

export function battle(T,d){
  const scene=new T.Scene(),renderer=d.renderer,gl=renderer.getContext()
  const camera=new T.PerspectiveCamera(38,16/9,.05,60)
  camera.position.set(7.5,8,-11.5)
  camera.lookAt(0,.92,0)
  scene.background=new T.Color(0x182635)
  scene.add(new T.HemisphereLight(0xe0efff,0xd9ac74,1))
  const key=new T.DirectionalLight(0xffefdf,1.2)
  key.position.set(3,6,-4)
  scene.add(key)
  const floor=new T.Mesh(new T.PlaneGeometry(28,28),new T.MeshBasicMaterial({color:0x314051}))
  floor.rotation.x=-Math.PI/2
  scene.add(floor)
  const boar=d.MOBS.find(m=>m.sp==='boar')
  d.CB.blade.rig?.pose(1,false)
  const blade=pathTo(d.hero,d.CB.sword),body=pathTo(d.hero,d.heroActs.MH_A1.getRoot())
  const beast=pathTo(boar.g,boar.mix.getRoot())
  const actors=[]
  for(let i=0;i<10;i++){
    const g=T.SkeletonUtils.clone(d.hero),target=T.SkeletonUtils.clone(boar.g)
    const x=(i%5-2)*2.24,z=i<5?-2.12:2.12
    g.position.set(x,0,z+.92)
    target.position.set(x,0,z-1.02)
    g.rotation.set(0,Math.PI,0)
    target.rotation.set(0,0,0)
    g.visible=target.visible=true
    scene.add(g,target)
    const mixer=new T.AnimationMixer(body(g)),wild=new T.AnimationMixer(beast(target))
    wild.clipAction(boar.acts.boar_idle.getClip()).play()
    const actions=clips.map(n=>mixer.clipAction(d.heroActs[n].getClip()))
    const avatar={g,sword:blade(g),anim:{n:'Idle',rs:-1},cur:null,h:0}
    actors.push({avatar,mixer,wild,actions,m:{g:target,y:0},point:new T.Vector3(x,.83,z+.13)})
  }
  const pixel=new Uint8Array(4),size=renderer.getSize(new T.Vector2()),ratio=renderer.getPixelRatio()
  renderer.setPixelRatio(1)
  renderer.setSize(640,360,false)
  const now=performance.now.bind(performance)
  let contact,channel,mode,low,iceFirst
  function begin(name,reverse){
    channel?.dispose()
    contact?.dispose()
    mode=name
    low=mode==='low'
    iceFirst=reverse
    contact=createContact(T,scene,low)
    channel=mode==='off'?null:playerChannel(T,scene,contact)
    for(let i=0;i<10;i++){
      const a=actors[i]
      a.mixer.stopAllAction()
      a.avatar.cur=null
      a.wild.setTime(0)
      channel?.set(i?a.avatar:null,(i%2===0)===iceFirst?'ice':'fire')
    }
    // 先讓開啟轉場消退，計時只含攻擊。
    for(let j=0;j<45;j++){
      channel?.step(1/60,camera,actors[0].avatar,0,low,false)
      contact.step(1/60,camera)
    }
  }
  function step(frame,draw){
    const k=frame<24?0:frame<48?1:frame<108?2:3
    const impact=frame===hit[k],heavy=k===3
    const t0=now()
    for(let i=0;i<10;i++){
      const a=actors[i],r=a.avatar,action=a.actions[k]
      if(r.cur!==action){
        r.cur?.stop()
        action.reset().play()
        r.cur=action
        r.anim.n=clips[k]
        r.anim.rs=k
      }
      const before=heavy?.30:0
      action.time=frame<=hit[k]?before+(bladeTime[k]-before)*(frame-start[k])/(hit[k]-start[k]):
        bladeTime[k]+.8*(action.getClip().duration-bladeTime[k])*Math.min(1,(frame-hit[k])/(end[k]-hit[k]))
      a.mixer.update(0)
      a.wild.update(1/60)
      if(!i){
        r.atk=frame<end[k]?a.attack:null
        if(r.atk){r.atk.t=(frame-start[k])/60;r.atk.hit=(hit[k]-start[k])/60;r.atk.A.heavy=heavy}
      }
      if(impact)contact.emit(a.point,1,false,heavy,camera)
    }
    const t1=now()
    if(impact && channel)for(let i=0;i<10;i++){
      const a=actors[i]
      channel.hit(i?a.avatar:null,a.m,a.point,heavy)
    }
    const t2=now()
    channel?.step(1/60,camera,actors[0].avatar,0,low,false)
    const t3=now()
    contact.step(1/60,camera)
    const t4=now()
    let submitted=t4,finish=t4
    if(draw){
      renderer.render(scene,camera)
      submitted=now()
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
      finish=now()
      const error=gl.getError()
      if(error)throw Error('WebGL '+error)
    }
    return {mode,frame,impact,heavy,iceFirst,draw,hit:t2-t1,fx:t3-t2,update:t4-t0,
      submit:submitted-t0,total:finish-t0,calls:draw?renderer.info.render.calls:0}
  }
  actors[0].attack={A:{fx:'l'},hit:0,t:0}
  function dispose(){
    channel?.dispose()
    contact?.dispose()
    floor.material.dispose()
    floor.geometry.dispose()
    renderer.setPixelRatio(ratio)
    renderer.setSize(size.x,size.y,false)
    d.CB.blade.rig?.pose(d.CB.blade.p,false)
  }
  return {begin,step,dispose,scene,actors,renderer:gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL)}
}

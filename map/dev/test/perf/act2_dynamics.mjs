// 只在本機 capture_act2.py --dynamics 的隔離分頁呼叫。舊線段先跑，模組最後收斂端點。
import {createProps} from '../../game/act2_props.mjs'
import {marshModel,riseActor} from '../../game/marsh_motion.mjs'

function check(b,message){if(!b)throw Error(message)}
const dt=1/60
export async function verify(ctx,d){
  const {THREE:T,scene,rod,gridH}=ctx
  await ctx.a2RodMake()
  rod.want=true
  ctx.a2RodTick(0)
  check(rod.on,'RD1 未就緒')
  const rows=[]
  for(const tide of ['low','mid','high']){
    d.setTide(tide,true)
    const p=createProps(ctx),size=scene.children.length
    const sync=(step,count=0)=>p.sync({quest:'07',step,count})
    sync(2)
    await Promise.all(['HOOK1','PLANK1'].map(key=>ctx.mdl(key)))
    await new Promise(resolve=>setTimeout(resolve,0))
    const group=scene.children.slice(size).find(g=>g.children.length===2&&g.children[0].isGroup)
    check(group,'道具未就緒')
    const [hook,board]=group.children
    const iron=hook.getObjectByProperty('isMesh',true),wood=board.getObjectByProperty('isMesh',true)
    const prev=new T.Vector3(),eye=new T.Vector3(),claw=new T.Vector3(),end=new T.Vector3(),knot=new T.Vector3()
    const local=new T.Matrix4(),v=new T.Vector3()
    const vertex=(m,i,out)=>out.fromBufferAttribute(m.geometry.attributes.position,i).applyMatrix4(m.matrixWorld)
    const row={tide,line:0,contact:0,below:0,switch:0,peak:0,maxSpeed:0,maxDV:0}
    let n=0
    function frame(cast,taut,boundary=false){
      ctx.a2RodTick(dt)
      ctx.a2Line(true,taut)
      p.tick(dt,rod,ctx.line,cast)
      group.updateMatrixWorld(true)
      if(!hook.visible)return
      const attr=ctx.line.geometry.attributes.position
      end.fromBufferAttribute(attr,attr.count-1)
      vertex(iron,3356,eye)
      row.line=Math.max(row.line,end.distanceTo(eye))
      if(boundary)row.switch=Math.max(row.switch,prev.distanceTo(eye))
      prev.copy(eye)
      if(taut){
        n++
        row.contact=Math.max(row.contact,vertex(iron,118,claw).distanceTo(vertex(wood,2495,knot)))
        // 所有鉤頂點投到船板的局部座標，包含舊版插板的 3696 號。
        local.copy(board.matrixWorld).invert()
        knot.applyMatrix4(local)
        local.multiply(iron.matrixWorld)
        const pos=iron.geometry.attributes.position
        for(let i=0;i<pos.count;i++){
          v.fromBufferAttribute(pos,i).applyMatrix4(local)
          row.below=Math.max(row.below,(knot.y-v.y)*board.scale.y)
        }
      }
    }
    rod.cast=-1
    frame(false,false)
    rod.cast=0
    for(let i=0;i<72;i++)frame(true,false,i===0)
    sync(3)
    frame(false,true,true)
    for(let pull=1;pull<=3;pull++){
      sync(pull===3?4:3,pull)
      let last=board.position.y,speed=0
      for(let i=1;i<=46;i++){
        frame(false,true)
        const h=board.position.y,v=(h-last)/dt
        if(pull===3){
          row.peak=Math.max(row.peak,Math.abs(h-last))
          row.maxSpeed=Math.max(row.maxSpeed,Math.abs(v))
          row.maxDV=Math.max(row.maxDV,Math.abs(v-speed))
          if(i===25)row.cross=h-last
          if(i===46)row.landing=[h,v,h-gridH(605,724.4)]
        }
        last=h;speed=v
      }
    }
    check(!ctx.line.visible&&!hook.visible&&n===136,'收線狀態或取樣數錯誤 '+n)
    check(row.peak<.09&&row.maxDV<.7&&Math.abs(row.landing[1])<1e-7&&Math.abs(row.landing[2]+.012)<1e-6,'落地異常 '+JSON.stringify(row))
    check(row.line<.00002&&row.contact<.00001&&row.below<.00001&&row.switch<.02,'掛點異常 '+JSON.stringify(row))
    rows.push(row)
    p.dispose()
  }
  d.setTide('mid',true)
  const boss=await marshModel(ctx),actor=riseActor(ctx,boss)
  const g=scene.children.at(-1),mesh=g.getObjectByProperty('isSkinnedMesh',true)
  const points=mesh.geometry.attributes.position,weights=mesh.geometry.attributes.skinWeight
  const first=[],w=new T.Vector3()
  let delta=0
  for(const t of [0,.65,1.92,2,...Array.from({length:11},(_,i)=>2+(i+1)*dt),2.19]){
    actor.sample(t)
    if(t<2)continue
    g.updateMatrixWorld(true)
    mesh.skeleton.update()
    for(let i=0;i<points.count;i++){
      mesh.boneTransform(i,w)
      if(weights.normalized)w.multiplyScalar(1/255)
      w.applyMatrix4(mesh.matrixWorld)
      if(t===2)first.push(w.clone())
      else delta=Math.max(delta,w.distanceTo(first[i]))
    }
  }
  actor.sample(2.2)
  check(!g.parent&&delta<1e-6,'出水保留期變形 '+delta)
  const strikes=verifyStrikes(ctx,boss)
  return {rows,vertices:first.length,delta,strikes}
}

// 以正式 MOBCB.marsh 表和真的 67 根骨頭檢查。這裡重現 cbMob 的逐格換段，不打正式怪物。
function verifyStrikes(ctx,boss){
  const {combat,acts,mix,g}=boss,rows=[]
  const tail=g.getObjectByName('tail4'),normal=new Map()
  for(const hp of [1,.34])for(const mv of ['boar_spin','boar_kick']){
    const M=combat.moves[mv],wind=Math.max(.4,M.wind*(hp<.35?.72:1))
    const c={mv,st:'wind',wind,t:0,hitDone:false,moves:combat.moves,body:ctx.MOBCB.marsh.body}
    const m={cb:c,X:705,Y:678,head:0}
    const action=acts[M.clip]
    mix.stopAllAction()
    action.reset().setLoop(ctx.THREE.LoopOnce,1).play()
    action.clampWhenFinished=true
    action.time=M.off
    action.timeScale=hp<.35?1/.72:1
    combat.sync(m,0)
    let count=0
    const onHit=()=>count++
    while(c.st==='wind'){
      mix.update(dt)
      c.t+=dt
      if(c.t>=wind){c.st='strike';c.t=0;action.timeScale=1}
      combat.sync(m,dt)
    }
    const start=action.time-M.off
    while(c.t<M.at){
      mix.update(dt)
      c.t+=dt
      if(mv==='boar_spin')combat.resolveSweep(m,{X:705,Y:675},onHit)
      else c.hitDone=c.t>=M.at
      combat.sync(m,dt)
    }
    if(mv==='boar_spin')check(count===1,'甩尾傷害回呼次數')
    const contact=action.time-M.off
    const arc=ctx.scene.children.at(-1)
    check(arc.visible&&arc.isMesh&&arc.geometry.attributes.position.count===98,'命中缺少弧線')
    if(hp===1)normal.set(mv,tail.quaternion.clone())
    const error=1-Math.abs(normal.get(mv).dot(tail.quaternion)/normal.get(mv).length()/tail.quaternion.length())
    check(Math.abs(start-M.wind)<1e-6&&Math.abs(contact-M.wind-M.at)<1e-6&&Math.abs(error)<1e-6,'命中骨架錯位')
    rows.push({mv,hp,wind,start,contact,tailError:Math.abs(error)})
    c.st='recover';c.t=.4;combat.sync(m,.4)
    check(!arc.visible,'收招仍有提示')
  }
  combat.dispose()
  return rows
}

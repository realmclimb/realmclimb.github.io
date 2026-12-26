import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {wardContact} from './ward_contact.mjs'
import {wardKit} from './fx_gs_ward020.mjs'
const T=createRequire(import.meta.url)('three')
function setup(yaw,scale,bytes){
  const scene=new T.Scene(),pivot=new T.Group(),group=new T.Group()
  const plate=new T.Mesh(new T.BoxGeometry(.32,1,.1))
  group.rotation.y=yaw
  group.position.set(4,0,-7)
  pivot.scale.setScalar(scale);plate.position.set(0,1,1.4)
  const mesh=new T.BufferGeometry()
  mesh.setAttribute('position',new T.Float32BufferAttribute([0,.8,-.2],3))
  mesh.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,0,0,0],4))
  mesh.setAttribute('skinWeight',bytes?new T.Uint8BufferAttribute([255,0,0,0],4,true):new T.Float32BufferAttribute([1,0,0,0],4))
  const g=new T.SkinnedMesh(mesh),bone=new T.Bone()
  bone.name="neck1"
  const foot=new T.Bone();foot.name="frontToeL"
  g.add(foot)
  g.add(bone);g.bind(new T.Skeleton([bone]))
  const axis=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw))
  g.position.copy(group.position).addScaledVector(axis,1)
  g.rotation.y=yaw
  const X=g.position.x+600,Y=550-g.position.z
  const mob={g,X,Y,cb:{st:'strike',hp:50}}
  const contact=wardContact(T,scene,[plate],pivot,group)
  function frame(){
    const before=g.position.clone(),saved=new Map()
    for(const show of scene.userData.wardViews)show([mob],1/60,saved)
    assert.ok(bone.position.length()<=.035001)
    assert.ok(foot.getWorldPosition(new T.Vector3()).distanceTo(g.position)<1e-6)
    const depth=bone.getWorldPosition(new T.Vector3()).sub(group.position).dot(axis)-.2
    for(const [o,p] of saved){o.position.copy(p);o.updateMatrixWorld(true)}
    assert.ok(before.equals(g.position))
    assert.deepEqual([mob.X,mob.Y,mob.cb.hp],[X,Y,50])
    return depth
  }
  contact.set(true,1)
  return {frame,contact,scene,g,mob}
}
test('旋轉、平移、整數與浮點蒙皮，獸吻停在盾面外 2.5 cm，碎盾後復位',()=>{
  for(const yaw of [0,1.2,Math.PI,-.74])for(const bytes of [true,false]){
    const {frame,contact,scene}=setup(yaw,1,bytes)
    assert.ok(Math.abs(frame()-1.475)<1e-5)
    contact.set(false,0)
    let last=1.475
    for(let i=0;i<80;i++){const next=frame();assert.ok(Math.abs(next-last)<.05);last=next}
    assert.equal(scene.userData.wardViews.size,0)
    assert.ok(Math.abs(frame()-.8)<1e-5)
  }
})
test('牆邊跟隨縮小後的盾面，中斷立刻清掉，低中高不載入',()=>{
  const {frame,contact,scene}=setup(0,.6,true)
  assert.ok(Math.abs(frame()-.895)<1e-5)
  contact.clear()
  assert.equal(scene.userData.wardViews.size,0)
  for(const grade of [0,1,2])assert.equal(wardKit(T,grade),null)
})
test('突進只在繪製時跟進當格座標，碎盾後偏差平順交回原動畫',()=>{
  const {scene,mob,contact,g}=setup(0,1,false)
  const original=g.position.clone()
  g.position.z+=2;mob.Y-=2
  original.copy(g.position)
  mob.Y+=.30
  const real=550-mob.Y
  let last=0
  for(let i=0;i<80;i++){
    if(i===1)contact.set(false,0)
    const saved=new Map()
    for(const show of scene.userData.wardViews)show([mob],1/60,saved)
    const delta=g.position.z-real
    assert.ok(Math.abs(delta-last)<.05)
    if(!i)assert.ok(Math.abs(delta)<1e-6)
    last=delta
    for(const [o,p] of saved){o.position.copy(p);o.updateMatrixWorld(true)}
    assert.ok(g.position.equals(original))
    assert.equal(550-mob.Y,real)
  }
  assert.ok(Math.abs(last-.30)<1e-6)
  assert.equal(scene.userData.wardViews.size,0)
})
test('反擊特效結束時僅已受盾影響者跟進，換檔立即解除',()=>{
  const {scene,mob,contact,g}=setup(0,1,false)
  const tick=(tier,list=[mob])=>{
    const saved=new Map()
    for(const show of scene.userData.wardViews)show(list,1/60,saved,tier)
    for(const [o,p] of saved){o.position.copy(p);o.updateMatrixWorld(true)}
    return saved
  }
  tick('extreme')
  contact.set(false,0)
  for(let i=0;i<48;i++)tick('extreme')
  contact.finish()
  const other={...mob,g:new T.Group()}
  other.g.position.copy(g.position)
  mob.Y+=.06;other.Y+=.06
  const saved=tick('extreme',[other,mob])
  assert.ok(saved.has(g))
  assert.ok(!saved.has(other.g))
  assert.equal(tick('high').size,0)
  assert.equal(scene.userData.wardViews.size,0)
})
test('短邊混合權重也依原姿勢限伸，剩餘碰撞深度只改繪製根節點',()=>{
 const {scene,mob,contact,g}=setup(0,1,true)
 const neck=g.skeleton.bones[0],fixed=g.children[0]
 const geom=g.geometry
 geom.setAttribute('position',new T.Float32BufferAttribute([0,.8,-.2,.005,.8,-.2,0,.81,-.2],3))
 geom.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,0,0,0,1,0,0,0,0,1,0,0],4))
 geom.setAttribute('skinWeight',new T.Uint8BufferAttribute([255,0,0,0,255,0,0,0,127,128,0,0],4,true))
 geom.setIndex([0,1,2])
 g.bind(new T.Skeleton([neck,fixed]))
 const orig=g.position.clone(),saved=new Map()
 for(const show of scene.userData.wardViews)show([mob],1/60,saved)
 assert.ok(neck.position.length()>0&&neck.position.length()<=.005*.24+1e-8)
 assert.ok(Math.hypot(.005,neck.position.z)<.005*1.25)
 assert.ok(g.position.z-orig.z>=.675-1e-6)
 for(const [o,p] of saved){o.position.copy(p);o.updateMatrixWorld(true)}
 assert.ok(neck.position.length()===0&&g.position.equals(orig))
 contact.clear()
})
test('夜鉤猞退讓量提供給落腳解算，復位、中斷、換檔都清除',()=>{
  for(const reason of ['settle','cancel','quality']){
    const {frame,contact,mob,scene}=setup(.6,1,false)
    mob.sp='lynx'
    mob.rig={}
    frame()
    const {x,z,value}=mob.rig.wardStep
    assert.ok(value>0&&Math.abs(Math.hypot(x,z)-value)<1e-6)
    if(reason==='settle'){
      contact.set(false)
      for(let i=0;i<80;i++)frame()
    }else if(reason==='cancel')contact.clear()
    else for(const show of scene.userData.wardViews)show([mob],1/60,new Map(),'high')
    assert.equal(mob.rig.wardStep,undefined)
  }
})
test('舉盾時高於盾緣的獸頭不會被整片推走',()=>{
  const {contact,frame,mob}=setup(0,1,false)
  mob.sp='lynx'
  contact.set(true,1,0,[],.2)
  assert.ok(Math.abs(frame()-.8)<1e-5)
  contact.clear()
})
test('起手跟隨誤差和預備退步合計不超過五公分',()=>{
  const {scene,mob,g,contact}=setup(0,1,false)
  mob.sp='lynx'
  mob.rig={}
  Object.assign(mob.cb,{mv:'tiger_swipe',moves:{tiger_swipe:{at:0}},capF:1,capW:.4,h:1,t:0})
  g.position.z+=2
  mob.Y-=2.02
  const initial=g.position.z
  const saved=new Map()
  for(const show of scene.userData.wardViews)show([mob],1/60,saved)
  assert.ok(g.position.z-initial<=.05&&g.position.z-initial>.04)
  contact.clear()
})

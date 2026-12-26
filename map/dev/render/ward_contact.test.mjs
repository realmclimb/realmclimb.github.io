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
  g.add(bone);g.bind(new T.Skeleton([bone]))
  const axis=new T.Vector3(Math.sin(yaw),0,Math.cos(yaw))
  g.position.copy(group.position).addScaledVector(axis,1)
  g.rotation.y=yaw
  const mob={g,X:4,Y:7,cb:{st:'strike',hp:50}}
  const contact=wardContact(T,scene,[plate],pivot,group)
  function frame(){
    const before=g.position.clone(),saved=new Map()
    for(const show of scene.userData.wardViews)show([mob],1/60,saved)
    const depth=g.position.clone().sub(group.position).dot(axis)-.2
    for(const [o,p] of saved){o.position.copy(p);o.updateMatrixWorld(true)}
    assert.ok(before.equals(g.position))
    assert.deepEqual([mob.X,mob.Y,mob.cb.hp],[4,7,50])
    return depth
  }
  contact.set(true,1)
  return {frame,contact,scene}
}
test('旋轉、平移、整數與浮點蒙皮，獸吻停在盾面外 2.5 cm，碎盾後復位',()=>{
  for(const yaw of [0,1.2,Math.PI,-.74])for(const bytes of [true,false]){
    const {frame,contact,scene}=setup(yaw,1,bytes)
    assert.ok(Math.abs(frame()-1.475)<1e-5)
    contact.set(false,0)
    for(let i=0;i<30;i++)frame()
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

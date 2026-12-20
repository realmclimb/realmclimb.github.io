import {test} from 'node:test'
import assert from 'node:assert/strict'
import T from 'three'
import {layout,preview,reserved,kinds} from '../../render/cliff.mjs'

const cliffY=x=>900+Math.abs(x-480)*.2
const world={cliffY,gridH:(x,y)=>y<cliffY(x)?10:70,
  solidAt:(x,y,z)=>x>300&&x<310&&z>25,
  bridges:[[650,800,667,1000,5]],ropes:[{a:[454,884],b:[455,918]}],falls:[[555,905,565,885,14]]}
test('通道含端點與厚度，遇碰撞跳過並回報',()=>{
  const {slots,blocked,paths}=layout(world)
  assert.ok(blocked.length)
  assert.deepEqual(new Set(slots.map(p=>p.kind)),new Set(kinds))
  for(const p of slots)assert.equal(reserved(p.x,p.y,Math.hypot(p.w,p.depth)/2,paths),false)
  assert.equal(reserved(1,1,1,[[0,0,0,0,1]]),true)
})
test('正式頁不建立任何物件，開發頁按距離切換、回收、靜止不重傳',()=>{
  const scene=new T.Scene(),cam=new T.Camera()
  scene.userData.pre=[]
  for(const path of ['','?dev','?x=cliffdev'])assert.equal(preview(T,scene,cam,world,path),undefined)
  assert.equal(scene.children.length,0)
  const plan=preview(T,scene,cam,world,'?cliffdev')
  const tick=()=>scene.userData.pre[0](null,scene,cam)
  const first=plan.slots[0]
  cam.position.copy(first.matrixPosition)
  tick()
  assert.equal(first.lod,0)
  const version=first.groups[0].instanceMatrix.version
  tick()
  assert.equal(first.groups[0].instanceMatrix.version,version)
  cam.position.z+=100
  tick()
  assert.equal(first.lod,1)
  cam.position.z+=500
  tick()
  assert.ok(scene.children.every(m=>!m.visible))
  plan.dispose()
  assert.equal(scene.children.length+scene.userData.pre.length,0)
})

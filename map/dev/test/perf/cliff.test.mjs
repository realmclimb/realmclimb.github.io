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

import {build,wallPlan,contour} from '../../render/cliff.mjs'
test('CW1 分層、錯縫，整塊避開橋、繩與瀑布',()=>{
  const all=wallPlan(world),{paths}=all,slots=all.slots.filter(s=>!s.fill)
  assert.deepEqual(all.slots,wallPlan(world).slots)
  // 瀑布兩側的窄塊：貼著水邊補，不能蓋到水路中央
  const [ax,,cx,,pad]=world.falls[0],mid=ax*.8+cx*.2,fill=all.slots.filter(s=>s.fill)
  assert.ok(fill.length>=20&&fill.every(s=>Math.abs(s.x-mid)-s.w/2>pad-1.3))
  assert.deepEqual(new Set(slots.map(s=>s.row)),new Set([0,1,2,3,4]))
  for(const s of slots){
    assert.ok(s.h>=15&&s.h<=19)
    assert.ok(Math.abs((s.x-282)/10.8-s.row%2*.5-Math.round((s.x-282)/10.8-s.row%2*.5))<1e-6)
    assert.ok(1-10.8/s.w>=.28&&1-10.8/s.w<=.34)   // 左右疊三成，兩側參差的輪廓才不露底
    for(const [a,b,c,d,pad] of paths)for(let i=0;i<=1000;i++){
      const dx=Math.max(0,Math.abs(a+(c-a)*i/1000-s.x)-s.w/2-.85)
      const dy=Math.max(0,Math.abs(b+(d-b)*i/1000-s.y)-9)
      assert.ok(Math.hypot(dx,dy)>pad)
    }
  }
})
test('崖頂崖腳不向外突出，等高線保留坡度',async()=>{
  const {data,width}=await contour({...world,gridH:(x,y)=>40+6*(y-cliffY(x))})
  for(const z of [16,40,52,76]){
    const p=4*(2*z*width+420)
    assert.ok(Math.abs(850+(data[p]*256+data[p+1])/512-(900+(z-40)/6))<.01)
    assert.ok(data[p+3]/2<76)
    assert.equal(data[p+2],z===16||z===76?0:255)
  }
})
test('CW1 最多四批，反向與遠距剔除，不增加碰撞',async()=>{
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(65,1,.1,9000)
  scene.userData.pre=[]
  const view=await build(T,scene,cam,world,()=>({g:new T.BoxGeometry(),m:new T.MeshPhongMaterial()}))
  const tick=z=>{
    cam.position.set(-120,40,z-350)
    cam.updateMatrixWorld()
    scene.userData.pre[0](null,scene,cam)
    assert.ok(view.stats.calls<=4)
  }
  tick(15)
  for(const m of view.batches)assert.equal(m.instanceColor.count,view.slots.length)
  assert.equal(view.stats.calls,4)
  tick(130)
  assert.equal(view.stats.calls,2)
  tick(355)
  assert.equal(view.stats.calls,0)
  tick(-100)
  assert.equal(view.stats.calls,0)
})

test('谷口斜面在換級區間只畫一級，前後移動有五公尺緩衝',async()=>{
  const {buildValley}=await import('../../render/cliff.mjs')
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(60,1,.1,500)
  scene.userData.pre=[]
  const valley=await buildValley(T,scene,cam,{gridH:()=>9},()=>({g:new T.BoxGeometry(),m:new T.MeshPhongMaterial()}))
  const target=valley.slots.find(s=>s.single)
  assert.ok(target)
  for(const [distance,far] of [[27,false],[38,false],[41,true],[36,true],[34,false]]){
    cam.position.copy(target.bounds.center)
    cam.position.z+=distance
    cam.updateMatrixWorld()
    for(const tick of scene.userData.pre)tick(null,scene,cam)
    const levels=[]
    for(const m of valley.batches)for(let i=0;i<m.count;i++){
      const a=new T.Matrix4()
      m.getMatrixAt(i,a)
      if(Math.abs(a.elements[12]-target.matrix.elements[12])>.001)continue
      assert.equal(m.geometry.attributes.cwBed.getZ(i),1)
      levels.push(m.name)
    }
    assert.deepEqual(levels,[far?'CW1f':'CW1'])
  }
})

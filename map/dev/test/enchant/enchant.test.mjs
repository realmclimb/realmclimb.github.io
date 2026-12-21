import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createEnchantFX, detailTier, swordSocket, swingWindow} from '../../render/enchant.mjs'
import {createContact} from '../../render/fx.mjs'
import {previewAllowed} from '../../render/enchant_demo.mjs'

const T=createRequire(import.meta.url)('three')
const dt=1/60
function fixture(){
  const scene=new T.Scene(), sword=new T.Group(), camera=new T.PerspectiveCamera()
  scene.add(sword)
  Object.assign(sword.userData,{baseY:.15,tipY:.77})
  const events=[]
  const fx=createEnchantFX(T,scene,{element:(p,ice,phase,n)=>events.push([ice,phase,n])})
  function run(n,low=false){
    for(let i=0;i<n;i++){
      fx.sample('hand',sword,0)
      fx.step(dt,camera,low)
    }
  }
  return {fx,events,run,scene,sword,camera}
}

test('只有指定示範網址才載入，正式與相似網域一律不放行',()=>{
  for(const host of ['localhost','127.0.0.1','realmclimb.pages.dev','realmclimb.github.io','preview.realmclimb.pages.dev.example.org','x.realmclimb.pages.dev']){
    assert.equal(previewAllowed(host,'?dev&enchant=demo'),false)
  }
  assert.ok(previewAllowed('preview.realmclimb.pages.dev','?enchant=demo'))
  assert.equal(previewAllowed('preview.realmclimb.pages.dev','?dev'),false)
})

test('取樣使用當下父骨矩陣，換劍改長度、卸下不殘留',()=>{
  const {sword,scene}=fixture(), a=new T.Vector3(),b=a.clone()
  scene.position.set(8,1,-3)
  sword.rotation.z=-Math.PI/2
  assert.ok(swordSocket(sword,a,b))
  assert.ok(Math.abs(a.x-8.15)<1e-5)
  assert.ok(Math.abs(b.x-8.77)<1e-5)
  sword.userData.tipY=1.45
  assert.ok(swordSocket(sword,a,b))
  assert.ok(Math.abs(b.x-9.45)<1e-5)
  scene.remove(sword)
  assert.equal(swordSocket(sword,a,b),false)
})

test('三連擊不受原特效旗標影響，蓄力較大，踢擊、投射法術不附帶',()=>{
  for(const fx of ['l','r','h']){
    const a={t:.17,hit:.16,A:{fx},fx:true}
    assert.equal(swingWindow(a),1)
    assert.equal(swingWindow({...a,t:.36}),0)
    assert.equal(swingWindow({...a,A:{fx,heavy:1}}),2)
  }
  assert.equal(swingWindow({A:{fx:'p'},t:.21,hit:.21}),0)
  assert.equal(swingWindow(null,{id:'fireball'}),0)
  for(const t of [.2,.35,.5])assert.equal(swingWindow(null,{id:'flurry',S:{at:.2,gap:.15,n:3},t}),1)
})

test('重送狀態不反覆點燃，切冰只播一次熄滅，自動解除後不再發命中',()=>{
  const {fx,events,run}=fixture()
  fx.set('hand','fire',true)
  run(25)
  assert.equal(fx.set('hand','fire'),false)
  assert.equal(fx.set('hand','bad'),false)
  fx.set('hand','ice')
  run(25)
  fx.set('hand',null)
  fx.hit('hand',new T.Group(),new T.Vector3(),0)
  run(30)
  assert.deepEqual(events.filter(e=>e[1]!=='idle').map(e=>e.slice(0,2)),[
    [false,'start'],[false,'end'],[true,'start'],[true,'end'],
  ])
  assert.equal(fx.active,false)
  assert.equal(fx.group.children.length,0)
})

test('兩個掛點獨立，停止供樣立即隱藏，移除後不丟棄武器本身幾何',()=>{
  const {fx,sword,camera,scene}=fixture()
  const model=new T.Mesh(new T.BoxGeometry())
  let disposed=false
  model.geometry.addEventListener('dispose',()=>disposed=true)
  sword.add(model)
  for(const id of ['left','right']){
    fx.set(id,'ice',true)
    fx.sample(id,sword,0)
  }
  fx.step(dt,camera)
  fx.remove('left')
  assert.ok(fx.group.children.some(m=>m.visible))
  fx.step(dt,camera)
  assert.ok(fx.group.children.every(m=>!m.visible))
  fx.dispose()
  assert.equal(disposed,false)
  assert.equal(scene.children.length,1)
})

test('十人同屏正常畫質只有三個完整效果，低檔最多六個精簡效果，遠景不畫',()=>{
  const ranks=Array.from({length:10},(_,k)=>k)
  assert.deepEqual(ranks.map(k=>detailTier(8,k,false)),[2,2,2,1,1,1,1,1,1,1])
  assert.deepEqual(ranks.map(k=>detailTier(8,k,true)),[1,1,1,1,1,1,0,0,0,0])
  assert.equal(detailTier(45,0,false),0)
  const {fx,sword,camera}=fixture()
  for(let i=0;i<10;i++){fx.set(i,'fire',i===0);fx.sample(i,sword,0)}
  fx.step(dt,camera)
  assert.equal(fx.group.children.filter(o=>o.visible&&o.material.defines.SIMPLE).length,7)
  assert.ok(fx.group.children.every(o=>!o.castShadow && !o.isLight))
})

test('附魔只借用原接觸池的空位，保留普通命中容量，粒子用完回收',()=>{
  const scene=new T.Scene(),contact=createContact(T,scene,false),camera=new T.PerspectiveCamera()
  const p=new T.Vector3()
  for(let i=0;i<50;i++)contact.element(p,i%2,'hit',25)
  contact.step(dt,camera)
  assert.equal(scene.children.length,1)
  const m=scene.children[0]
  assert.equal(m.geometry.drawRange.count,64*3)
  contact.step(2,camera)
  contact.step(dt,camera)
  assert.equal(m.visible,false)
  contact.emit(p,1,false,false,camera)
  contact.step(dt,camera)
  assert.ok(m.visible)
})

test('切換武器或瞬移時不畫跨場景長線，動作之間不串刀',()=>{
  const {fx,sword,camera}=fixture()
  fx.set('hand','fire',true)
  const action={}
  function sample(x,key){
    sword.position.x=x
    fx.sample('hand',sword,0,1,key)
    fx.step(dt,camera)
    return fx.group.children.find(o=>o.renderOrder===8).visible
  }
  assert.equal(sample(0,action),false)
  assert.equal(sample(.2,action),true)
  assert.equal(sample(55,action),false)
  assert.equal(sample(55.12,action),true)
  assert.equal(sample(55.22,{}),false)
})
test('冰霜覆層借用骨架，不換掉怪物材質；消退時釋放引用',()=>{
  const {fx,run}=fixture()
  const root=new T.Group(),skin=new T.SkinnedMesh(new T.BoxGeometry())
  const bone=new T.Bone(),original=skin.material
  skin.add(bone)
  skin.bind(new T.Skeleton([bone]))
  root.add(skin)
  fx.set('hand','ice',true)
  run(20)
  fx.hit('hand',root,new T.Vector3(),0)
  run(2)
  const coat=fx.group.children.find(o=>o.isSkinnedMesh)
  assert.equal(coat.skeleton,skin.skeleton)
  assert.equal(coat.visible,true)
  assert.equal(coat.geometry,skin.geometry)
  assert.equal(skin.material,original)
  run(94)
  assert.equal(coat.visible,false)
  assert.equal(coat.skeleton,null)
  assert.notEqual(coat.geometry,skin.geometry)
})
test('載入途中已解除，不因晚到的 import 補播點燃',async()=>{
  const scene=new T.Scene(),contact=createContact(T,scene,false)
  contact.setEnchant('fire')
  contact.setEnchant(null)
  await new Promise(r=>setImmediate(r))
  assert.equal(scene.children.length,1)
  contact.dispose()
  assert.equal(scene.children.length,0)
})
test('採礦共用劍掛點，十字鎬不附魔，換回原劍後恢復',()=>{
  const {fx,run,sword}=fixture()
  fx.set('hand','fire',true)
  run(20)
  const blade=fx.group.children.find(o=>o.material.uniforms?.base)
  assert.equal(blade.visible,true)
  sword.userData.pick=1
  run(2)
  assert.equal(blade.visible,false)
  sword.userData.pick=0
  run(2)
  assert.equal(blade.visible,true)
})

// 模擬實際野獸的 Uint8 正規化權重。離世界原點夠遠才抓得出錯貼另一端的問題。
function fur(){
  const root=new T.Group(),geo=new T.SphereGeometry(1,32,16)
  const count=geo.attributes.position.count
  const ids=new Uint8Array(count*4),weights=new Uint8Array(count*4)
  for(let i=0;i<count;i++){
    ids[4*i+1]=1
    weights[4*i]=139
    weights[4*i+1]=116
  }
  geo.setAttribute('skinIndex',new T.Uint8BufferAttribute(ids,4))
  geo.setAttribute('skinWeight',new T.Uint8BufferAttribute(weights,4,true))
  const skin=new T.SkinnedMesh(geo),a=new T.Bone(),b=new T.Bone()
  skin.add(a,b)
  skin.bind(new T.Skeleton([a,b]))
  root.add(skin)
  root.position.set(-150,5,368)
  return {root,skin,front:new T.Vector3(-150,5,369),rear:new T.Vector3(-150,5,367)}
}

test('野豬同格式權重：鼻口長霜、冰刺跟隨、不同位置疊加、重擊取代、融化滴水',()=>{
  const {fx,run,events}=fixture()
  const {root,skin,front,rear}=fur()
  fx.set('hand','ice',true)
  run(24)
  const coats=()=>fx.group.children.filter(o=>o.isSkinnedMesh && o.visible)
  fx.hit('hand',root,front,0)
  run(6)
  const u=coats()[0].material.uniforms
  assert.ok(u.center.value.z>.98)
  assert.ok(u.growth.value>.3 && u.growth.value<.4)
  run(13)
  assert.equal(u.growth.value,1)
  const light=u.radius.value
  const spikes=fx.group.children.find(o=>o.isInstancedMesh && o.visible)
  const t=new T.Matrix4()
  spikes.getMatrixAt(0,t)
  const z=t.elements[14]
  assert.ok(Math.abs(z-front.z)<.1)
  skin.skeleton.bones[0].position.z+=.5
  run(1)
  spikes.getMatrixAt(0,t)
  assert.ok(t.elements[14]-z>.23)
  fx.hit('hand',root,rear,0)
  run(1)
  assert.equal(coats().length,2)
  fx.hit('hand',root,front,0,true)
  run(20)
  assert.equal(coats().length,1)
  assert.ok(coats()[0].material.uniforms.radius.value>light)
  run(72)
  assert.equal(coats().length,0)
  assert.equal(events.filter(e=>e[1]==='drip').length,3)
  assert.equal(skin.material.opacity,1)
  fx.dispose()
})

test('焦痕在皮膚、不落地，火舌先滅、焦黑再退，卸載目標立即清除',()=>{
  const {fx,run}=fixture()
  const {root,front}=fur()
  fx.set('hand','fire',true)
  run(20)
  fx.hit('hand',root,front,-44)
  run(8)
  const coat=fx.group.children.find(o=>o.isSkinnedMesh)
  const flames=fx.group.children.find(o=>o.isInstancedMesh && o.visible)
  assert.ok(flames && coat.visible)
  assert.ok(coat.material.uniforms.center.value.z>.98)
  assert.ok(!fx.group.children.some(o=>o.visible && o.position.y<-40))
  run(34)
  assert.ok(!flames.visible && coat.visible)
  run(16)
  assert.ok(!coat.visible)
  fx.hit('hand',root,front,0)
  run(5)
  root.visible=false
  run(1)
  assert.ok(!coat.visible && !flames.visible)
})

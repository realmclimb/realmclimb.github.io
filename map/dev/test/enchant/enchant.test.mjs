import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {createEnchantFX, detailTier, swordSocket, swingWindow, playerChannel, remoteSwing} from '../../render/enchant.mjs'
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

function actor(scene,x){
  const g=new T.Group(),sword=new T.Group()
  scene.add(g)
  g.position.x=x
  g.add(sword)
  sword.add(new T.Mesh(new T.BoxGeometry()))
  Object.assign(sword.userData,{baseY:.1,tipY:.85})
  return {g,sword,h:0,vis:true,anim:{n:'MH_A1',rs:1,t:0},cur:{time:.188}}
}
const blades=scene=>scene.getObjectByName('weaponEnchant').children
  .filter(o=>o.visible && o.renderOrder===9 && o.material.uniforms?.base)
  .map(o=>o.material.uniforms).sort((a,b)=>a.base.value.x-b.base.value.x)

test('載入途中取消、離場重連、切元素和解除都只影響指定角色',async()=>{
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(),fx=createContact(T,scene,false)
  const me=actor(scene,1),old=actor(scene,2),r=actor(scene,3),gone=actor(scene,4)
  old.peer=r.peer='same'
  fx.setEnchant('fire')
  fx.setEnchant(old,'ice')
  fx.setEnchant(r,'fire')
  fx.removeEnchant(old)
  fx.setEnchant(r,'ice')
  fx.setEnchant(gone,'fire')
  fx.setEnchant(gone,null)
  await new Promise(resolve=>setImmediate(resolve))
  function run(){
    for(let i=0;i<30;i++)fx.stepEnchant(dt,cam,me,0,false,false)
    return blades(scene).map(u=>[u.base.value.x,u.ice.value])
  }
  assert.deepEqual(run(),[[1,0],[3,1]])
  fx.setEnchant(null)
  assert.deepEqual(run(),[[3,1]])
  scene.remove(r.g)
  assert.deepEqual(run(),[])
  scene.add(r.g)
  assert.deepEqual(run(),[])
  fx.dispose()
})

test('遠端依實際播放時間決定三刀、重擊，重播序號和劍模替換會截斷舊弧',()=>{
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(),fx=playerChannel(T,scene)
  const r=actor(scene,0)
  for(const [n,time] of Object.entries({MH_A1:.188,MH_A2:.26,MH_A3:.336,MH_HV:.657})){
    r.anim.n=n
    r.cur.time=time
    assert.equal(remoteSwing(r),n==='MH_HV'?2:1)
    r.cur.time=time+.3
    assert.equal(remoteSwing(r),0)
  }
  r.cur.time=.657
  fx.set(r,'ice')
  const trail=()=>{
    r.g.position.x+=.1
    fx.step(dt,cam,null,0,false,false)
    return scene.getObjectByName('weaponEnchant').children.some(o=>o.visible&&o.renderOrder===8&&!o.isInstancedMesh)
  }
  assert.ok(!trail() && trail())
  r.anim.rs++
  assert.ok(!trail() && trail())
  r.sword.clear().add(new T.Mesh(new T.BoxGeometry()))
  r.sword.userData.tipY=1.3
  assert.equal(trail(),false)
  assert.equal(blades(scene)[0].tip.value.y,1.3)
  fx.dispose()
})

test('遠端晚到模型、採礦、死亡、不可見、卸下及換回武器不會留原地特效',()=>{
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(),fx=playerChannel(T,scene)
  const r=actor(scene,0),item=r.sword
  fx.set(r,'fire')
  const visible=()=>{
    fx.step(dt,cam,null,0,false,false)
    return scene.getObjectByName('weaponEnchant').children.some(o=>o.visible)
  }
  for(const [obj,k,value] of [[r,'sword',null],[r,'mining',true],[item.userData,'pick',1],[r,'dead',true],
      [r.anim,'n','Death_A'],[r,'vis',false],[r.g,'visible',false],[item,'visible',false]]){
    const prev=obj[k]
    obj[k]=value
    assert.equal(visible(),false,k)
    obj[k]=prev
    assert.equal(visible(),true,k)
  }
  r.g.remove(item)
  assert.equal(visible(),false)
  fx.set(r,null)
  for(let i=0;i<30;i++)visible()
  assert.equal(fx.active,false)
  fx.dispose()
})

test('十人同幀命中，先限骨架取樣，保留本機，低畫質只保留自己的受擊表面',()=>{
  for(const low of [false,true]){
    const scene=new T.Scene(),cam=new T.PerspectiveCamera(),fx=playerChannel(T,scene)
    const actors=Array.from({length:10},(_,i)=>actor(scene,10-i))
    const marks=actors.map(()=>fur())
    actors.forEach((r,i)=>fx.set(i?r:null,i%2?'fire':'ice'))
    const step=()=>fx.step(dt,cam,actors[0],0,low,false)
    step()
    assert.equal(blades(scene).length,low?6:10)
    actors.forEach((r,i)=>fx.hit(i?r:null,{g:marks[i].root,y:5},marks[i].front,true))
    step()
    const coats=scene.getObjectByName('weaponEnchant').children.filter(o=>o.isSkinnedMesh&&o.visible)
    assert.equal(coats.length,low?1:3)
    assert.ok(coats.some(o=>o.skeleton===marks[0].skin.skeleton))
    if(!low)for(const i of [8,9])assert.ok(coats.some(o=>o.skeleton===marks[i].skin.skeleton))
    fx.dispose()
  }
})

test('遠端低幀率一次跳過刀弧，接續上個姿勢一次，換招和瞬移不連線',()=>{
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(),fx=playerChannel(T,scene)
  const r=actor(scene,0)
  fx.set(r,'ice')
  function frame(n,t,x){
    r.anim.n=n
    r.cur.time=t
    r.g.position.x=x
    fx.step(.033,cam,null,0,false,false)
    return scene.getObjectByName('weaponEnchant').children.some(o=>o.visible&&o.renderOrder===8&&!o.isInstancedMesh)
  }
  assert.equal(frame('MH_HV',.308,0),false)
  assert.equal(frame('MH_HV',.872,1.52),true)
  for(let i=0;i<13;i++)frame('MH_HV',.872,1.52)
  assert.equal(frame('MH_HV',.872,1.52),false)
  assert.equal(frame('MH_A2',.09,0),false)
  assert.equal(frame('MH_A2',.49,.9),true)
  assert.equal(frame('MH_A3',.336,1),false)
  for(let i=0;i<12;i++)frame('Idle',0,0)
  assert.equal(frame('MH_HV',.308,0),false)
  assert.equal(frame('MH_HV',.872,10),false)
  fx.dispose()
})

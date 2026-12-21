import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {quayView} from '../../render/visibility206.mjs'
import {category,survey} from '../../render/trace206c.mjs'
const T=createRequire(import.meta.url)(process.env.THREE||'three')

function setup(name='DK1n_0.jpg'){
  const v=quayView(T),s=new T.Scene(),c=new T.PerspectiveCamera(60,1,.1,50)
  const o=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshStandardMaterial(),3)
  o.material.map=new T.Texture()
  o.material.map.name=name
  o.userData.loc=new T.Matrix4()
  s.add(o)
  for(const [i,x] of [25,1,-1].entries())o.setMatrixAt(i,new T.Matrix4().makeTranslation(x,0,-8))
  return {v,o,s,c}
}
function order(o){
  return Array.from({length:o.count},(_,i)=>o.instanceMatrix.array[16*i+12])
}

test('碼頭主鏡只畫可見前段，全部保留投影，移動後重新納入，切檔復原',()=>{
  const {v,o,s,c}=setup()
  v.track(o)
  v.update(c,s)
  assert.equal(v.limit(o),2)
  assert.deepEqual(order(o),[1,-1,25])
  assert.equal(o.renderOrder,0)
  const version=o.instanceMatrix.version
  v.update(c,s)
  assert.equal(o.instanceMatrix.version,version)
  c.position.x=25
  c.updateMatrixWorld()
  v.update(c,s)
  assert.equal(v.limit(o),1)
  assert.deepEqual(order(o),[25,1,-1])
  v.reset()
  assert.equal(v.limit(o),3)
  assert.deepEqual(order(o),[25,1,-1])
})

test('牆塔重建、移出場景與停用不會覆蓋上游的新矩陣',()=>{
  const {v,o,s,c}=setup('WL1n_0.jpg')
  v.track(o)
  v.update(c,s)
  assert.equal(o.renderOrder,-1)
  o.count=1
  o.setMatrixAt(0,new T.Matrix4().makeTranslation(40,0,-8))
  o.instanceMatrix.needsUpdate=true
  v.update(c,s)
  assert.equal(v.limit(o),0)
  s.remove(o)
  v.update(c,s)
  assert.equal(o.renderOrder,0)
  assert.equal(v.limit(o),1)
  assert.deepEqual(order(o),[40])
})

test('自帶實例顏色或透明材質不重排',()=>{
  for(const field of ['transparent','instanceColor']){
    const {v,o,s,c}=setup('TW1n_0.jpg')
    if(field==='transparent')o.material.transparent=true
    else o.setColorAt(0,new T.Color())
    v.track(o)
    v.update(c,s)
    assert.equal(o.renderOrder,0)
    assert.equal(v.limit(o),3)
  }
})

test('單類停畫識別地表、山、建築、植栽、水、蒙皮與骨骼附件',()=>{
  for(const [name,kind] of [['MTN_c.jpg','terrain'],['A21Cn_c.jpg','building'],['TAc_c.jpg','plants'],['DK1n_0.jpg','building']]){
    const {o}=setup(name)
    assert.equal(category(o,o.material),kind)
  }
  assert.equal(category({geometry:{attributes:{aw:{}}}},{}),'terrain')
  assert.equal(category({},{uniforms:{tW:{}}}),'water')
  assert.equal(category({isSkinnedMesh:true},{}),'actor')
  assert.equal(category({parent:{isBone:true}},{}),'actor')
})

test('分段讀回中斷時還原全部繪製掛鉤',t=>{
  const old=global.window
  t.after(()=>{
    if(old===undefined)delete global.window
    else global.window=old
  })
  const renderer={render(){},renderBufferDirect(){},shadowMap:{render(){}},
    getContext(){throw Error('模擬讀回失敗')}}
  const {render,renderBufferDirect,shadowMap:{render:shadow}}=renderer
  global.window={__dbg:{stream204(){},manual(){},frame(){},renderer,scene:{},quality:'ultra'}}
  assert.throws(()=>survey(1,0),/模擬讀回失敗/)
  assert.equal(renderer.render,render)
  assert.equal(renderer.renderBufferDirect,renderBufferDirect)
  assert.equal(renderer.shadowMap.render,shadow)
  assert.equal(window.__t206c.status,'error')
})

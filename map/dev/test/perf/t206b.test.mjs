import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {skinVisibility} from '../../render/skin_visibility.mjs'
import {ramparts} from '../../render/visibility206.mjs'
import {staticShrubs} from '../../render/shadow206.mjs'
const T=createRequire(import.meta.url)(process.env.THREE||'three')

function rig(){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute([0,0,0,1,0,0,0,1,0],3))
  g.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,1,0,0,0,1,0,0,0,1,0,0],4))
  g.setAttribute('skinWeight',new T.Uint8BufferAttribute([255,0,0,0,127,128,0,0,0,255,0,0],4,true))
  const o=new T.SkinnedMesh(g,new T.MeshStandardMaterial({skinning:true}))
  const bones=[new T.Bone(),new T.Bone()]
  o.add(...bones)
  o.bind(new T.Skeleton(bones))
  return o
}

test('相機背後的獸仍可投影，跨越裁面、伸出手臂及瞬移必須重算',()=>{
  const c=new T.PerspectiveCamera(60,1,.1,150),light=new T.OrthographicCamera(-50,50,50,-50,.1,160)
  light.position.z=80
  light.updateMatrixWorld()
  const v=skinVisibility(T,ramparts(T)),o=rig()
  function step(){
    o.updateMatrixWorld(true)
    o.skeleton.update()
    v.begin(c)
  }
  o.position.z=20
  step()
  assert.equal(v.hidden(o,light,true),false)
  assert.equal(v.hidden(o,c,false),true)
  o.skeleton.bones[1].position.z=-24
  step()
  assert.equal(v.hidden(o,c,false),false)
  o.position.set(60,0,-5)
  step()
  assert.equal(v.hidden(o,c,false),true)
  assert.equal(v.hidden(o,light,true),true)
  o.position.set(0,0,-3)
  step()
  assert.equal(v.hidden(o,c,false),false)
})
test('動畫雙骨混合只要有一個實際頂點在畫面內就不能剔除',()=>{
  const c=new T.PerspectiveCamera(60,1.78,.2,120),v=skinVisibility(T,ramparts(T)),o=rig()
  const fr=new T.Frustum().setFromProjectionMatrix(c.projectionMatrix)
  let culled=0
  for(let i=0;i<300;i++){
    o.position.set(12*Math.sin(i),2*Math.cos(i),10*Math.cos(i*.33))
    o.scale.set(2,.4,3)
    o.skeleton.bones[0].rotation.y=i
    o.skeleton.bones[1].position.x=Math.sin(i*.5)*3
    o.updateMatrixWorld(true);o.skeleton.update()
    v.begin(c)
    if(!v.hidden(o,c,false))continue
    culled++
    for(let j=0;j<3;j++){
      const vertex=new T.Vector3().fromBufferAttribute(o.geometry.attributes.position,j)
      const pos=new T.Vector3()
      for(let k=0;k<2;k++){
        const w=o.geometry.attributes.skinWeight.array[4*j+k]/255
        pos.addScaledVector(vertex.clone().applyMatrix4(o.skeleton.bones[k].matrixWorld),w)
      }
      assert.ok(!fr.containsPoint(pos))
    }
  }
  assert.ok(culled>50)
})
test('不合法權重、位移貼圖及變形目標保留原提交',()=>{
  const c=new T.PerspectiveCamera(60,1,.1,100),v=skinVisibility(T,ramparts(T))
  for(const kind of ['weight','map','morph']){
    const o=rig()
    if(kind==='weight')o.geometry.attributes.skinWeight.setX(0,0)
    if(kind==='map')o.material.displacementMap=new T.Texture()
    if(kind==='morph')o.geometry.morphAttributes.position=[o.geometry.attributes.position]
    o.position.z=30
    o.updateMatrixWorld(true);o.skeleton.update()
    v.begin(c)
    assert.ok(!v.hidden(o,c,false))
  }
})

test('灌木與石楠共用同一次複製，兩邊都會使快取失效，動態投影不跳過',()=>{
  const s=new T.Scene(),sun=new T.DirectionalLight(),c=new T.PerspectiveCamera()
  const make=()=>{
    const o=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),1)
    o.castShadow=true;o.frustumCulled=false
    o.geometry.index.count=10000000
    o.setMatrixAt(0,new T.Matrix4().makeScale(.2,.2,.2))
    return o
  }
  const a=make(),b=make(),hero=new T.Object3D(),m=new T.MeshDepthMaterial()
  s.add(b,a,hero)
  let rt=sun.shadow.map=new T.WebGLRenderTarget(128,128),blits=0,actors=0
  const gl={bindFramebuffer(){},blitFramebuffer(){blits++}}
  const calls=[]
  function original(){
    function draw(c,s,g,m,o){calls.push(o===a?'a':'b')}
    for(const o of s.children){
      if(!o.visible)continue
      if(o===hero){actors++;continue}
      if(!cache.handle(sun.shadow.camera,o.geometry,m,o,draw))draw(null,null,null,null,o)
    }
  }
  const r={capabilities:{isWebGL2:true},getContext:()=>gl,properties:{get:()=>({__webglFramebuffer:1})},
    getRenderTarget:()=>rt,setRenderTarget(t){rt=t},shadowMap:{type:T.PCFSoftShadowMap,render:original}}
  const cache=staticShrubs(T,r,s,sun,{cvM:{sb:{h:a},ht:{h:b}}})
  cache.enable(true)
  const frame=()=>{
    calls.length=0
    r.shadowMap.render([sun],s,c)
    assert.deepEqual(s.children,[b,a,hero])
    return calls.join('')
  }
  assert.equal(frame(),'ab')
  assert.equal(frame(),'ab')
  assert.equal(frame(),'')
  assert.equal(blits,2)
  b.instanceMatrix.needsUpdate=true
  assert.equal(frame(),'ab')
  assert.equal(frame(),'ab')
  assert.equal(frame(),'')
  b.visible=false
  assert.equal(frame(),'a')
  b.visible=true
  assert.equal(frame(),'ab')
  assert.equal(frame(),'ab')
  a.instanceMatrix.needsUpdate=true
  assert.equal(frame(),'ab')
  s.userData.before206b=true
  assert.equal(frame(),'ba')
  assert.equal(actors,11)
  cache.disable()
  assert.equal(r.shadowMap.render,original)
})

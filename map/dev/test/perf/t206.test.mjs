import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
const require=createRequire(import.meta.url)
const meshopt=require('../../../cc/meshopt_decoder.js')

for(const name of ['WL1n','WL1','WL1f','TW1n','TW1','TW1f']){
  test(name+' 三角面不進遮擋盒，焊接後封閉且盒心在內',async()=>{
    await meshopt.ready
    const file=ext=>readFileSync(new URL('../../../m/'+name+'.'+ext,import.meta.url))
    const json=JSON.parse(file('json')), bytes=file('bin')
    function read(i){
      const v=json.bufferViews[json.accessors[i].bufferView].extensions.EXT_meshopt_compression
      const out=new Uint8Array(v.count*v.byteStride)
      meshopt.decodeGltfBuffer(out,v.count,v.byteStride,bytes.subarray(v.byteOffset,v.byteOffset+v.byteLength),v.mode)
      return out.buffer
    }
    const p=new Int16Array(read(0)), ix=new Uint16Array(read(3))
    const tower=name.startsWith('TW'),top=tower?5300:16000,r=tower?12000:22100,z=tower?12000:8600
    const ids=new Map(), edges=new Map()
    function id(i){
      const key=p[i]+','+p[i+1]+','+p[i+2]
      if(!ids.has(key))ids.set(key,ids.size)
      return ids.get(key)
    }
    function edge(i,j){
      const a=id(i),b=id(j)
      if(a===b)return
      const k=Math.min(a,b)*65536+Math.max(a,b)
      edges.set(k,(edges.get(k)||0)+(a<b?1:-1))
    }
    let hits=0
    for(let k=0;k<ix.length;k+=3){
      const a=4*ix[k],b=4*ix[k+1],c=4*ix[k+2]
      edge(a,b);edge(b,c);edge(c,a)
      const outside=(j,l,h)=>Math.min(p[a+j],p[b+j],p[c+j])>h||Math.max(p[a+j],p[b+j],p[c+j])<l
      assert.ok(outside(0,-r,r)||outside(1,-28000,top)||outside(2,-z,z))
      // 從內部往 +Z 投射，避開整數邊界
      const x=.137-p[a],y=.351-p[a+1]
      const u=p[b]-p[a],v=p[b+1]-p[a+1],s=p[c]-p[a],t=p[c+1]-p[a+1],det=u*t-v*s
      if(!det)continue
      const f=(x*t-y*s)/det,g=(u*y-v*x)/det
      if(f>0&&g>0&&f+g<1&&p[a+2]*(1-f-g)+p[b+2]*f+p[c+2]*g>0)hits+=Math.sign(det)
    }
    assert.ok([...edges.values()].every(n=>n===0))
    assert.equal(hits,1)
  })
}

import {grassView,ramparts} from '../../render/visibility206.mjs'
import {staticShrubs} from '../../render/shadow206.mjs'
const T=require(process.env.THREE||'three')
test('牆後剔除保留門洞、牆頂、牆前與停用的遮擋物',()=>{
  const c=new T.PerspectiveCamera(55,16/9,.1,500),walls=ramparts(T)
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.BufferAttribute(new Int16Array(9),3))
  const im=new T.InstancedMesh(g,new T.MeshBasicMaterial(),2)
  new T.Scene().add(im)
  for(const i of [0,1])im.setMatrixAt(i,new T.Matrix4().makeScale(.0002,.0003,.0001).setPosition(i?6:-6,0,-10))
  const world={WALLM:{ims:[im]}}
  const hidden=(x,y,z)=>walls.hidden(new T.BoxGeometry(1,1,1),new T.Matrix4().makeTranslation(x,y,z))
  walls.update(c,world)
  assert.ok(hidden(12,0,-20)&&hidden(-12,0,-20))
  assert.ok(!hidden(0,0,-20)&&!hidden(10,10,-20)&&!hidden(-4,0,-8))
  im.visible=false
  walls.update(c,world)
  assert.ok(!hidden(12,0,-20))
})
test('草地轉身再轉回，靜止不重傳，換表與還原不遺失顏色',()=>{
  const grass=grassView(T),c=new T.PerspectiveCamera(55,16/9,.1,100)
  const im=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),32)
  new T.Scene().add(im)
  for(let i=0;i<32;i++){
    im.setMatrixAt(i,new T.Matrix4().makeTranslation(0,0,i<16?18:-18))
    im.setColorAt(i,new T.Color(i,0,0))
  }
  grass.track(im)
  grass.update(c,true)
  assert.equal(im.count,16)
  assert.equal(im.instanceColor.getX(0),16)
  const v=im.instanceMatrix.version
  grass.update(c,true)
  assert.equal(im.instanceMatrix.version,v)
  c.rotation.y=Math.PI;c.updateMatrixWorld();grass.update(c,true)
  assert.equal(im.instanceColor.getX(0),0)
  c.rotation.y=0;c.updateMatrixWorld();grass.update(c,true)
  assert.equal(im.instanceColor.getX(0),16)
  grass.reset()
  assert.equal(im.count,32)
  assert.equal(im.instanceColor.getX(0),0)
  grass.track(im);grass.update(c,true)
  im.instanceMatrix.array=im.instanceMatrix.array.slice()
  im.instanceColor.array=im.instanceColor.array.slice()
  im.count=8;im.instanceMatrix.needsUpdate=true
  grass.update(c,true);grass.reset()
  assert.equal(im.count,8)
  assert.equal(im.instanceColor.getX(0),16)
})

import {shrubView} from '../../render/visibility206.mjs'
test('灌木主視錐縮短，投影保留全部，換角與退出還原矩陣、顏色及淡入門檻',()=>{
  const v=shrubView(T),camera=new T.PerspectiveCamera(60,16/9,.1,500)
  const o=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),24)
  const cuts=new T.InstancedBufferAttribute(new Float32Array(24),1)
  o.geometry.setAttribute('detailCut',cuts)
  for(let i=0;i<24;i++){
    o.setMatrixAt(i,new T.Matrix4().makeTranslation(0,0,i%2?-15:15))
    o.setColorAt(i,new T.Color(i,0,0))
    cuts.setX(i,-i)
  }
  const orig=o.instanceMatrix.array.slice()
  v.update(o,camera)
  assert.equal(o.count,24)
  assert.equal(v.limit(o),12)
  assert.equal(cuts.getX(0),-1)
  const version=o.instanceMatrix.version
  v.update(o,camera)
  assert.equal(o.instanceMatrix.version,version)
  camera.rotation.y=Math.PI;camera.updateMatrixWorld()
  v.update(o,camera)
  assert.equal(cuts.getX(1),-2)
  v.reset()
  assert.deepEqual(o.instanceMatrix.array,orig)
  for(let i=0;i<24;i++){
    assert.equal(o.instanceColor.getX(i),i)
    assert.equal(cuts.getX(i),-i)
  }
})

test('快取只還原固定灌木，變換光源、實例、畫質或例外均安全失效',()=>{
  const scene=new T.Scene(),sun=new T.DirectionalLight()
  const o=new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),1)
  o.castShadow=true
  o.geometry.index.count=10000000
  o.setMatrixAt(0,new T.Matrix4().makeScale(.1,.1,.1))
  const m=new T.MeshDepthMaterial()
  const hero=new T.Object3D()
  scene.add(hero,o)
  let current=sun.shadow.map=new T.WebGLRenderTarget(128,128),dynamic=0,stat=0,blit=0,fail=false
  const gl={bindFramebuffer(){},blitFramebuffer(){blit++}}
  function original(){
    assert.equal(scene.children[0],o)
    if(fail)throw Error('中途離開')
    function draw(){stat++}
    if(!cache.handle(sun.shadow.camera,o.geometry,m,o,draw))draw()
    dynamic++
  }
  const r={getContext:()=>gl,capabilities:{isWebGL2:true},properties:{get:()=>({__webglFramebuffer:1})},
    getRenderTarget:()=>current,setRenderTarget(v){current=v},
    shadowMap:{type:T.PCFSoftShadowMap,render:original}}
  const cache=staticShrubs(T,r,scene,sun,{cvM:{sb:{h:o}}})
  cache.enable()
  const frame=()=>r.shadowMap.render([sun],scene)
  frame();frame();frame()
  assert.deepEqual([dynamic,stat,blit],[3,2,2])
  o.instanceMatrix.needsUpdate=true
  frame()
  sun.shadow.camera.projectionMatrix.elements[0]+=1
  frame()
  assert.deepEqual([dynamic,stat,blit],[5,4,2])
  fail=true
  assert.throws(frame,/中途離開/)
  assert.deepEqual(scene.children,[hero,o])
  cache.disable()
  assert.equal(r.shadowMap.render,original)
})

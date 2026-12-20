import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {createDetail} from '../../render/detail.mjs'

const T=createRequire(import.meta.url)(process.env.THREE||'three')
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')

test('靜止時不重傳矩陣與交疊值，移動、轉向、換批與淡出各自更新',()=>{
  const scene=new T.Scene(), c=new T.PerspectiveCamera(70,1,.1,100)
  const items=[], detail=createDetail(T,scene,items)
  const m=new T.MeshPhongMaterial(), g=new T.BoxGeometry()
  function add(x){
    const root=new T.Group(), lod=new T.LOD()
    root.add(lod)
    root.position.set(x,0,-10)
    lod.addLevel(new T.Mesh(g,m),0)
    lod.addLevel(new T.Mesh(g,m.clone()),20)
    items.push({lod})
    detail.addSource(root,lod)
    return root
  }
  const a=add(.1), b=add(.2)
  function step(){
    scene.updateMatrixWorld()
    c.updateMatrixWorld()
    detail.update(c,'extreme')
  }
  step()
  const im=scene.children.find(o=>o.isInstancedMesh&&!o.castShadow&&o.count===2)
  const version=()=>[im.instanceMatrix.version,im.instanceColor.version]
  assert.deepEqual(version(),[1,1])
  step()
  assert.deepEqual(version(),[1,1])
  a.position.x=.3
  step()
  assert.deepEqual(version(),[2,1])
  assert.equal(im.instanceMatrix.array[12],Math.fround(.3))
  c.position.z=10
  step()
  assert.deepEqual(version(),[2,2])
  step()
  assert.deepEqual(version(),[2,2])
  a.visible=false
  step()
  assert.equal(im.count,1)
  assert.equal(im.instanceMatrix.array[12],Math.fround(.2))
  b.position.y=.9
  c.rotation.y=Math.PI
  step()
  assert.equal(im.count,0)
  c.rotation.y=0
  a.visible=true
  step()
  assert.equal(im.count,2)
  assert.equal(im.instanceMatrix.array[29],Math.fround(.9))
})

test('礦粒合批後保留原三角形、鏽色與鐵色，採完及再生仍可整組操作',()=>{
  const rust=new T.MeshStandardMaterial(),iron=rust.clone()
  const batch=Function('THREE','ORE_RUST','ORE_IRON',html.slice(html.indexOf('function batchOre('),html.indexOf('function veinBuild('))+'return batchOre')(T,rust,iron)
  const ore=new T.Group(),expected=new Map([[rust,[]],[iron,[]]])
  for(let i=0;i<12;i++){
    const m=new T.Mesh(new T.OctahedronGeometry(1,0),i%3===2?iron:rust)
    m.position.set(i,.25,-.5)
    m.rotation.set(.2*i,.5,1)
    m.scale.set(.15,.3,.25)
    m.updateMatrix()
    expected.get(m.material).push(...m.geometry.clone().applyMatrix4(m.matrix).attributes.position.array)
    ore.add(m)
  }
  batch(ore)
  assert.equal(ore.children.length,2)
  for(const o of ore.children){
    assert.deepEqual([...o.geometry.attributes.position.array],expected.get(o.material))
    assert.ok(o.castShadow)
  }
  ore.visible=false
  let visible=0
  ore.traverseVisible(()=>visible++)
  assert.equal(visible,0)
  ore.visible=true
  ore.scale.setScalar(.5)
  ore.updateMatrixWorld()
  assert.equal(ore.children[0].matrixWorld.elements[0],.5)
})

test('NPC 轉身、非單位縮放與巡邏後，包圍球仍在身體中心',()=>{
  const bounds=Function('THREE',html.slice(html.indexOf('function npcBounds('),html.indexOf('async function loadNPCs('))+'return npcBounds')(T)
  const group=new T.Group(), root=new T.Group(), m=new T.SkinnedMesh(new T.BoxGeometry(),new T.MeshPhongMaterial())
  group.add(root);root.add(m)
  root.scale.setScalar(.01)
  m.position.y=-17
  group.position.set(10,30,75)
  bounds(group)
  group.rotation.y=1.8
  group.position.x=0
  group.updateMatrixWorld()
  const sphere=m.geometry.boundingSphere.clone().applyMatrix4(m.matrixWorld)
  assert.ok(sphere.center.distanceTo(new T.Vector3(0,31.1,75))<1e-6)
  assert.ok(sphere.radius>=2.99 && m.frustumCulled)
})

test('同步分段計時保留原方法，失敗時也復原，GPU 計時器逐一釋放',async()=>{
  const {record}=await import('../../render/trace188g.mjs')
  const oldWindow=globalThis.window,oldDocument=globalThis.document
  let manual=false,deleted=0,reads=0,fail=false,downloads=0
  const gl={
    FLOAT:1,isContextLost:()=>false,readPixels(){reads++},bufferSubData(){},texImage2D(){},
    getExtension(){return {TIME_ELAPSED_EXT:11,GPU_DISJOINT_EXT:12}},
    getParameter(){return false},createQuery(){return {}},deleteQuery(){deleted++},
    beginQuery(){},endQuery(){},QUERY_RESULT_AVAILABLE:13,QUERY_RESULT:14,
    getQueryParameter(q,key){return key===13?true:2500000}
  }
  const r={shadowMap:{render(){}},getContext:()=>gl,render(){
    r.shadowMap.render()
    gl.bufferSubData()
    gl.texImage2D(0,0,0,8,8,0,0,gl.FLOAT)
  }}
  const methods=[r.render,r.shadowMap.render,gl.bufferSubData,gl.texImage2D]
  globalThis.window={__dbg:{renderer:r,P:{X:635,Y:224},cam:{},manual:v=>{manual=v},frame(n){
    if(fail&&n===1)throw Error('測試中斷')
    r.render()
  }}}
  globalThis.document={createElement(){return {click(){downloads++}}}}
  try{
    const data=await record(3,true)
    assert.equal(data.rows.length,3)
    assert.equal(data.keys.at(-1),'gpuMs')
    assert.deepEqual(data.rows[0].slice(6,9),[1,1,1])
    assert.equal(data.rows[0].at(-1),2.5)
    assert.equal(deleted,3)
    assert.equal(reads,4)
    assert.equal(downloads,1)
    fail=true
    assert.throws(()=>record(2,true),/測試中斷/)
    assert.equal(deleted,5)
    assert.equal(manual,false)
    assert.deepEqual([r.render,r.shadowMap.render,gl.bufferSubData,gl.texImage2D],methods)
  }finally{globalThis.window=oldWindow;globalThis.document=oldDocument}
})

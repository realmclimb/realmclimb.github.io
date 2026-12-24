import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { alignPick, createPicks, pickModels } from './pickaxe.mjs'

const read = path => readFileSync(new URL('../../'+path,import.meta.url))
const page = read('index.html').toString()
const names = ['PK1n','PK1','PK1f']
const material = { map:{}, normalMap:{}, clone(){return {...this}} }
function asset(name) {
  const root = { isMesh:true, geometry:{index:1,name}, material, traverse(fn){fn(this)} }
  return root
}

test('PK1 三階實際頂點在原握點旋轉，兩次命中沿用舊圓錐的尖端',()=>{
  for (const name of names) {
    const doc = JSON.parse(read('m/'+name+'.json').toString())
    const buf = read('m/'+doc.buffers[0].uri)
    assert.equal(doc.buffers[0].byteLength,buf.length)
    const pos = doc.accessors[doc.meshes[0].primitives[0].attributes.POSITION]
    const off = (doc.bufferViews[pos.bufferView].byteOffset||0)+(pos.byteOffset||0)
    const v = new DataView(buf.buffer,buf.byteOffset+off,pos.count*12)
    let k=0
    for(let i=12;i<v.byteLength;i+=12)if(v.getFloat32(i+8,true)>v.getFloat32(k+8,true))k=i
    const obj = alignPick({position:{x:0,y:0,z:0},rotation:{},scale:{setScalar(s){this.s=s}},userData:{}})
    const a=obj.rotation.x, s=obj.scale.s, {x,y,z}=obj.position
    const Y=v.getFloat32(k+4,true), Z=v.getFloat32(k+8,true)
    assert.ok(Math.hypot(x,y,z)<=.01)
    assert.ok(Math.hypot(x+s*v.getFloat32(k,true),
      y+s*(Y*Math.cos(a)-Z*Math.sin(a))-(.6-.15*Math.sin(.2)),
      z+s*(Y*Math.sin(a)+Z*Math.cos(a))-(.17+.15*Math.cos(.2)))<.002)
  }
  assert.ok(page.includes('hits=Math.floor((MN.t+C*.55)/C)'))
})

test('PK1 來回切階有遲滯，手中與展示各自切換，不共用發光材質',async()=>{
  const T={Vector3:class{},Mesh:class{
    constructor(g,m){this.geometry=g;this.material=m;this.userData={};this.scale={setScalar(){}};this.rotation={}}
    getWorldPosition(){return this}
  }}
  const set=createPicks(T,await pickModels(asset)), held=set.hold(null), prop=set.display()
  held.parent={}
  for(const [d,i] of [[2,0],[8.5,0],[10,1],[26,1],[30,2],[24,2],[20,1],[6,0]]){
    set.tick({distanceTo:o=>o===held?d:35,distanceToSquared:()=>35*35})
    assert.equal(held.geometry.name,names[i])
    assert.equal(prop.geometry.name,'PK1f')
    assert.ok(held.material!==prop.material)
  }
})

test('PK1 任一階缺檔或缺少法線都保留舊鎬，收回後還原原劍',async()=>{
  for(const name of names) {
    const result=await pickModels(async n=>{if(n===name)throw Error('404');return asset(n)})
    assert.equal(result,null)
  }
  assert.equal(await pickModels(n=>({...asset(n),material:{map:{}}})),null)
  const source=page.slice(page.indexOf('function pickMesh()'),page.indexOf('function veinOf('))
  const sword={},g={userData:{tipY:.9},children:[sword],clear(){this.children=[]},add(...v){this.children.push(...v)}}
  // 注入最小的材質和幾何建構子，實際跑頁面裡的舊鎬。
  class Stub {
    constructor(){this.children=[];this.userData={};this.position={set(){}};this.rotation={}}
    add(t){this.children.push(t)}
    traverse(fn){fn(this)}
  }
  const hold=Function('CB','picks','THREE','let PICKM;'+source+';return mineHold')({sword:g},null,new Proxy({},{get:()=>Stub}))
  hold(true)
  assert.equal(g.children[0].children.length,3)
  hold(false)
  assert.equal(g.children[0],sword)
  assert.equal(g.userData.tipY,.9)
})

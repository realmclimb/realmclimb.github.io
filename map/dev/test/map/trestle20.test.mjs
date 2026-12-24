import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import T from 'three'
import {unpackTrestle,trestleStream} from '../../render/trestle.mjs'
import {assemble} from '../../render/bridge_base.mjs'
const raw=readFileSync(new URL('../../../m/Trestle635.bin',import.meta.url))
const bytes=raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.length)
test('只標記樣品近模，保留鄰架和遠級',()=>{
 const pier={at:[635.125,262],u:[1,0],n:[0,1],under:4.367827306985846,half:3.6}
 const other={...pier,at:[641.25,262]}
 const parts=(piers,fine=true)=>assemble({ends:[],ramps:[],seed:260.44,piers},null,
  {ground:(x,y)=>y<262?-2.348421494792536:-2.239781239860923,wet:()=>.8,fine}).timber
 const first=parts([pier]),both=parts([pier,other])
 assert.deepEqual(both.sample,[0,first.idx.length])
 assert.equal(parts([other]).sample,undefined)
 assert.equal(parts([pier],false).sample,undefined)
 assert.throws(()=>unpackTrestle(bytes.slice(0,-1)))
})
test('共用橋端每格餘額，整組就緒才換圖，重入不重傳，恢復時重新載入',async()=>{
 const fetch0=globalThis.fetch
 let sent=0,live=0,requests=0,restore
 const gl={getParameter(){},bindBuffer(){},createBuffer(){live++;return {}},
  bufferData(){},bufferSubData(t,o,a){sent+=a.byteLength},deleteBuffer(){live--}}
 const renderer={getContext:()=>gl,domElement:{addEventListener(k,f){restore=f}}}
 const parent=new T.Group(),old=new T.BufferGeometry(),origin=new T.Vector3(59,5,288)
 const stream=trestleStream(T,renderer,parent,old,123,new T.MeshPhongMaterial(),origin)
 const group=parent.children[0],eye=new T.Vector3(35.125,2.6,288)
 async function tick(d,budget=262144){
  sent=0
  stream.tick(eye.clone().add(new T.Vector3(d,0,0)),budget)
  assert.ok(sent<=budget)
  assert.equal(sent,stream.stats.last)
  assert.equal(old.drawRange.count,group.visible?123:Infinity)
  await new Promise(r=>setImmediate(r))
 }
 try{
  globalThis.fetch=async()=>{requests++;return {ok:true,arrayBuffer:async()=>bytes}}
  await tick(100)
  assert.equal(requests,0)
  await tick(36)
  await tick(10,0)
  await tick(10,997)
  assert.equal(group.visible,false)
  await tick(10)
  assert.equal(group.visible,false)
  await tick(10)
  assert.equal(group.visible,true)
  assert.equal(group.children.length,4)
  assert.equal(group.children[1].geometry,group.children[3].geometry)
  assert.equal(stream.stats.bytes,raw.length-16)
  assert.ok(stream.stats.bytes<6*1024*1024)
  assert.equal(live,10)
  await tick(34)
  assert.equal(group.visible,false)
  await tick(0)
  assert.equal(requests,1)
  assert.equal(sent,0)
  restore()
  assert.equal(live,0)
  assert.equal(old.drawRange.count,Infinity)
  await tick(0)
  assert.equal(requests,2)
 }finally{globalThis.fetch=fetch0}
})

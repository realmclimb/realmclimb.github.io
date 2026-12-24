import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {createHash} from 'node:crypto'
import T from 'three'
import {unpackTrestle,trestleStream} from '../../render/trestle.mjs'
import sites from '../../render/trestle_data.mjs'
import {assemble} from '../../render/bridge_base.mjs'

const raw=sites.map((s,i)=>readFileSync(new URL('../../../m/Trestle'+String(i).padStart(2,'0')+'.bin',import.meta.url)))
const buffer=a=>a.buffer.slice(a.byteOffset,a.byteOffset+a.byteLength)
test('各架獨立版本、頂點與面，保留未換模的鄰架及遠級',()=>{
 const pier={at:[635.125,262],u:[1,0],n:[0,1],under:4.367827306985846,half:3.6}
 const other={...pier,at:[641.25,262]}
 const parts=(piers,fine=true)=>assemble({ends:[],ramps:[],seed:260.44,piers},null,
  {ground:(x,y)=>y<262?-2.348421494792536:-2.239781239860923,wet:()=>.8,fine}).timber
 const first=parts([pier]),both=parts([pier,other])
 assert.equal(both.slots.length,1)
 assert.equal(both.slots[0].count,first.idx.length)
 assert.equal(parts([other]).slots,undefined)
 assert.equal(parts([pier],false).slots,undefined)
 const hashes=new Set()
 for(const [i,file] of raw.entries()){
  const hash=createHash('sha256').update(file).digest('hex').slice(0,10)
  hashes.add(hash)
  assert.equal(hash,sites[i][5])
  const data=buffer(gunzipSync(file))
  assert.equal(data.byteLength-16,sites[i][4])
  assert.throws(()=>unpackTrestle(data.slice(0,-1)))
  const [wood,rope]=unpackTrestle(data)
  assert.ok(wood.arrays[4].length>10000&&rope.arrays[4].length>70000)
 }
 assert.equal(hashes.size,sites.length)
})
test('橋端和排架合計每格 256 KiB，逐架換模無缺面，離開釋放，恢復可重傳',async()=>{
 const fetch0=globalThis.fetch
 let sent=0,live=0,requests=0,restore
 const gl={getParameter(){},bindBuffer(){},createBuffer(){live++;return {}},
  bufferData(){},bufferSubData(t,o,a){sent+=a.byteLength},deleteBuffer(){live--}}
 const renderer={getContext:()=>gl,domElement:{addEventListener(k,f){restore=f}}}
 const parent=new T.Group(),old=new T.BufferGeometry(),origin=new T.Vector3(59,5,288)
 const mesh=new T.Mesh(old)
 parent.add(mesh)
 old.setIndex(new T.BufferAttribute(new Uint16Array(3+sites.length*3),1))
 const slots=sites.map((_,id)=>({id,dir:[1,0],start:3+3*id,count:3,drop:15}))
 const stream=trestleStream(T,renderer,[{mesh,origin,slots}],new T.MeshPhongMaterial(),new T.MeshPhongMaterial())
 async function tick(eye,budget=262144){
  sent=0
  stream.tick(eye,budget)
  assert.ok(sent<=budget)
  assert.equal(sent,stream.stats.last)
  assert.ok(stream.stats.bytes<=6291456)
  for(const {start,root} of slots){
   const displayed=old.groups.some(g=>g.start<=start&&g.start+g.count>start)
   assert.equal(displayed,!root.visible)
   if(root.visible)assert.equal(root.children.length,2)
  }
  await new Promise(r=>setTimeout(r,1))
 }
 try{
  globalThis.fetch=async url=>{
   requests++
   const i=+url.pathname.match(/Trestle(\d+)/)[1]
   return {ok:true,arrayBuffer:async()=>buffer(raw[i])}
  }
  const far=new T.Vector3(0,5000,0)
  await tick(far)
  assert.equal(requests,0)
  for(const s of slots){
   await tick(s.center,0)
   await tick(s.center,997)
   for(let j=0;j<300&&stream.stats.pending;j++)await tick(s.center)
   assert.ok(s.root.visible)
   assert.equal(stream.stats.pending,0)
   await tick(s.center)
   assert.equal(sent,0)
  }
  assert.ok(live>0)
  restore()
  assert.equal(live,0)
  assert.equal(old.groups[0].count,old.index.count)
  await tick(slots[0].center)
  await tick(far)
  assert.equal(stream.stats.bytes,0)
  assert.equal(live,0)
  console.log('trestle peaks',stream.stats.peakBytes,stream.stats.peak)
 }finally{globalThis.fetch=fetch0}
})

test('27 組排架保留半徑相交的所有組合低於 6 MiB',()=>{
 assert.equal(sites.length,27)
 // Necessary condition even on high bridges: the projected 15.5 m discs
 // must intersect pairwise. Overestimate by ignoring vertical separation.
 let peak=0
 function bound(left,sum){
  peak=Math.max(peak,sum)
  while(left.length){
   const [x,y,,,bytes]=left.pop()
   bound(left.filter(([u,v])=>Math.hypot(u-x,v-y)<31),sum+bytes)
  }
 }
 bound(sites.slice(),0)
 assert.ok(peak<=6*1024*1024)
 console.log('trestle bound',peak)
})

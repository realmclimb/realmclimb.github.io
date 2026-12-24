import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {runInNewContext} from 'node:vm'
import T from 'three'
import {landingGeometry} from '../../render/bridge_base.mjs'
import versions from '../../render/abut_data.mjs'
const read=p=>readFileSync(new URL('../../../'+p,import.meta.url))
const ctx={Blob,Response,DecompressionStream,importScripts(){},self:{},TextDecoder,console}
runInNewContext(read('cc/meshopt_decoder.js').toString(),ctx)
const unpack=runInNewContext(read('dev/render/abut_worker.js').toString()+'\nunpack',ctx)
const buffer=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.length)
test('20 端 60 級解碼保留位置、索引、色差、法線與取樣',async()=>{
 let size=0
 for(let i=0;i<20;i++){
  const name=i?'AbutBank'+i:'Abut626',scale=i?2000:5000
  const levels=landingGeometry(T,buffer(read('m/'+name+'.bin')),[],scale)
  for(const [k,{g}] of levels.entries()){
   const bytes=read('m/'+name+'-'+k+'.bin')
   size+=bytes.length
   assert.equal(createHash('sha256').update(bytes).digest('hex').slice(0,10),versions[i][k])
   const {arrays}=await unpack(buffer(bytes),scale)
   const orig=[...['position','normal','uv','color'].map(n=>g.attributes[n]),g.index]
   for(const [j,attr] of orig.entries()){
    const a=attr.array,b=arrays[j],f=[scale,32767,65535,150,1][j]
    assert.equal(a.length,b.length)
    for(let q=0;q<a.length;q++)
     if(Math.abs(a[q]*f-b[q])>.501)assert.fail([name,k,j,q,a[q],b[q]].join(' '))
   }
  }
 }
 console.log('download bytes',size)
 assert.ok(size<16*1024*1024)
})

test('全圖常駐上限，按釋放半徑檢查所有可能相交的橋端',()=>{
 const positions=[],slots=[]
 for(const [i,entry] of JSON.parse(read('dev/tools/abut20/banks.json')).entries()){
  const [[x,y],[u,v],,,,,,h]=entry
  positions.push(new T.Vector3(x+u,h,y+v))
  const src=read('m/'+(i?'AbutBank'+i:'Abut626')+'.bin')
  let off=0
  for(const radius of [14,27,69]){
   const n=src.readUInt32LE(off),count=src.readUInt32LE(off+4)
   const indices=count*(n>65535?4:2)
   slots.push({i,radius,bytes:n*19+indices})
   off+=8+n*14+indices
  }
 }
 // A common camera requires every pair of retention spheres to overlap.
 // The converse is not assumed: this gives a conservative upper bound.
 let bytes=0,count=0
 function visit(rest,sum,k){
  bytes=Math.max(bytes,sum)
  count=Math.max(count,k)
  while(rest.length){
   const {i,radius,bytes:b}=rest.pop()
   visit(rest.filter(s=>positions[i].distanceTo(positions[s.i])<radius+s.radius),sum+b,k+1)
  }
 }
 visit(slots,0,0)
 console.log('resident bounds',bytes+378100,5*count+4)
 assert.ok(bytes+378100<=16*1024*1024 && 5*count+4<=60)
})

test('遠離時取消未完成的幾何，整個場景單幀限 256 KiB',async()=>{
 const {streamBanks}=await import('../../render/abut_stream.mjs')
 const saved=globalThis.Worker,fetch0=globalThis.fetch
 let uploads=0,live=0
 const gl={
  getParameter(){},bindBuffer(){},bufferData(){},createBuffer(){live++;return {}},
  bufferSubData(target,offset,data){uploads+=data.byteLength},deleteBuffer(){live--}
 }
 const rows=[0,1].map(id=>{
  const bank=new T.LOD()
  bank.addLevel(new T.Mesh(),48)
  return {bank,id,e:{dir:[1,0]}}
 })
 const renderer={getContext:()=>gl,domElement:{addEventListener(){}}}
 const stream=streamBanks(T,renderer,rows,new T.MeshBasicMaterial(),{bytes:0,buffers:0})
 const far=new T.Vector3(200,0,0),near=new T.Vector3()
 async function frame(p){
  uploads=0
  stream.tick(p)
  assert.ok(uploads<=262144 && stream.stats.last===uploads)
  await new Promise(r=>setImmediate(r))
 }
 try{
  globalThis.fetch=async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)})
  globalThis.Worker=class{
   postMessage(){
    const arrays=[new Int16Array(180000),new Int16Array(180000),new Uint16Array(120000),new Uint8Array(180000),new Uint16Array(300000)]
    this.onmessage({data:{arrays,sphere:[0,0,0,1]}})
   }
  }
  await frame(near);await frame(near)
  assert.equal(live,1)
  assert.equal(rows[0].bank.levels.length,1)
  await frame(far);assert.equal(live,0)
  for(let i=0;i<60;i++)await frame(near)
  for(const {bank} of rows)assert.deepEqual(bank.levels.map(l=>l.distance),[0,6,13,48])
  assert.equal(live,30)
  await frame(far)
  assert.equal(live,0)
  assert.equal(stream.stats.bytes,0)
 }finally{globalThis.Worker=saved;globalThis.fetch=fetch0}
})

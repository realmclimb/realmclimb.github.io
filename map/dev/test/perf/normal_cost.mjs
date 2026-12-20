// 從 map/ 執行 node dev/test/perf/normal_cost.mjs 4f8749b。沿用 r128，對照舊版逐位元結果。
import {unpack} from '../t183/unpack.mjs'
import {readFileSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {normalBatches} from '../../render/detail.mjs'
import T from 'three'
const source=execFileSync('git',['show',process.argv[2]+':map/dev/render/detail.mjs'],{encoding:'utf8'})
const old=await import('data:text/javascript;base64,'+Buffer.from(source.slice(source.indexOf('export function fillMissingNormals'))).toString('base64'))
for(const suffix of ['_u','_x']){
 const key='m/hqx/SBc'+suffix
 const doc=JSON.parse(readFileSync(key+'.json'))
 const raw=unpack(doc,readFileSync(key+'.bin'))
 const [p,n,,idx]=doc.accessors
 const view=(Ctor,i,len)=>new Ctor(raw.buffer,raw.byteOffset+doc.bufferViews[i].byteOffset,len)
 const g=new T.BufferGeometry()
 g.setIndex(new T.BufferAttribute(view(Uint32Array,3,idx.count),1))
 g.setAttribute('position',new T.InterleavedBufferAttribute(new T.InterleavedBuffer(view(Int16Array,0,p.count*4),4),3,0))
 const data=view(Int8Array,1,n.count*4),initial=data.slice()
 g.setAttribute('normal',new T.InterleavedBufferAttribute(new T.InterleavedBuffer(data,4),3,0,true))
 for(let pass=0;pass<4;pass++){
  data.set(initial)
  const t=performance.now()
  const missing=old.fillMissingNormals(T,g)
  const duration=performance.now()-t,expected=data.slice()
  data.set(initial)
  let start=performance.now(),max=0,pauses=0
  for(const _ of normalBatches(T,g)){
    const elapsed=performance.now()-start
    if(elapsed<1.5)continue
    max=Math.max(max,elapsed)
    pauses++
    await new Promise(resolve=>setImmediate(resolve))
    start=performance.now()
  }
  max=Math.max(max,performance.now()-start)
  assert.deepEqual(data,expected)
  console.log(key,pass,missing,duration.toFixed(2),max.toFixed(2),pauses)
 }
}

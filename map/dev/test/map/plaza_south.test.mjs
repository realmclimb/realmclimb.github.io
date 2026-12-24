import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {test} from 'node:test'
import assert from 'node:assert/strict'

const read=f=>readFileSync(new URL('../../../'+f,import.meta.url))
const html=read('index.html').toString()
const gl=JSON.parse(read('m/PlazaSouth.json')),bytes=read('m/PlazaSouth.bin')
const block=html.slice(html.indexOf('const plazaBands='),html.indexOf('function updatePlazaSouth(')+500)

test('南側錯縫扇磚含砂床、收邊、草與砂礫預留整圈六萬面',()=>{
 const versions=JSON.parse(read('dev/render/model_versions.json'))
 for(const f of ['m/PlazaSouth.bin','m/PlazaSouth.json','dev/render/model_versions.json']){
  const hash=createHash('sha256').update(read(f)).digest('hex')
  if(f.startsWith('m/'))assert.equal(versions[f],hash.slice(0,16))
  else assert.ok(html.includes(f+'?v='+hash.slice(0,10)))
 }
 assert.deepEqual(gl.meshes.map(m=>m.name),['Paving','Border','Grains','Weeds'])
 let tris=0
 for(const m of gl.meshes){
  const part=m.primitives[0],p=gl.accessors[part.attributes.POSITION]
  const v=gl.bufferViews[p.bufferView]
  assert.equal(gl.accessors[part.attributes._INK].count,p.count)
  tris+=gl.accessors[part.indices].count/3
  for(let i=0;i<p.count;i++){
   const offset=(v.byteOffset||0)+(p.byteOffset||0)+i*(v.byteStride||12)
   const [x,h,z]=[0,4,8].map(j=>bytes.readFloatLE(offset+j))
   assert.ok(z+.08>=Math.abs(x)&&Math.hypot(x,z)<13.001,JSON.stringify([m.name,x,h,z,Math.hypot(x,z)]))
   if(m.name!=='Weeds')assert.ok(h<=.009&&h>=-.012)
  }
 }
 const original=24*(24+2)*2,apron=24*(8*3-1)
 assert.ok(4*(tris+original+apron)<=60000)
})

test('南側外緣不漏走面，其他三區的索引與高度完全不動',async()=>{
 const THREE=await import('three')
 const apron=Function('THREE','gridH',block.slice(block.indexOf('function plazaApron'),block.indexOf('async function loadPlazaSouth'))+';return plazaApron')(THREE,()=>6)
 const g=new THREE.BufferGeometry(),pos=[],ix=[]
 for(let i=0;i<3;i++)for(let a=0;a<=96;a++){
  const r=12.1+i*.45,t=a*Math.PI/48,k=i*97+a
  pos.push(-35+Math.cos(t)*r,6.052,295-Math.sin(t)*r)
  if(i<2&&a<96)ix.push(k,k+97,k+1,k+1,k+97,k+98)
 }
 g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
 g.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(pos.length/3*2),2))
 g.setIndex(ix);apron(g,565,255)
 assert.equal(g.index.count/3,384+24*23)
 assert.deepEqual(Array.from(g.index.array.slice(0,936)),ix.slice(0,936))
 assert.deepEqual(Array.from(g.index.array.slice(-72)),ix.slice(-72))
 const p=g.attributes.position
 const original=new Float32Array(pos)
 for(let i=0;i<original.length;i++){
  if(i<254*3||i>=279*3||i%3===1)assert.equal(p.array[i],original[i])
 }
 let edges=0
 for(let i=0;i<g.index.count;i+=3){
  const [a,b,c]=g.index.array.subarray(i,i+3)
  if(a<158||a>181||b<254||c<254||p.getY(c)<6||p.getY(b)<6)continue
  const r=Math.hypot((p.getX(b)+p.getX(c))/2+35,(p.getZ(b)+p.getZ(c))/2-295)
  assert.ok(Math.abs(r-13)<.00015)
  edges++
 }
 assert.equal(edges,192)
})

test('五檔按片元視距混合，避免 Lambert 未傳入 cameraPosition，走面維持原高',()=>{
 const bands=Function(block.slice(0,block.indexOf('const plazaRange'))+';return plazaBands')()
 assert.deepEqual(Object.keys(bands),['low','mid','high','ultra','extreme'])
 let previous=0
 for(const [start,end,small] of Object.values(bands)){
  assert.ok(previous<end&&small<start&&start<end)
  previous=end
 }
 assert.match(block,/viewMatrix\*vec4\(pWorld,1\.\)/)
 assert.doesNotMatch(block,/cameraPosition|gl_FragCoord|discard/)
 assert.match(block,/mix\(diffuseColor.rgb,fresh,blendP\)/)
 assert.match(html,/q\.r\*q\.r\)g\+=\.06/)
})

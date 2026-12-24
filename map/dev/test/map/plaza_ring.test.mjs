import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {test} from 'node:test'
import assert from 'node:assert/strict'

const read=f=>readFileSync(new URL('../../../'+f,import.meta.url))
const html=read('index.html').toString()
const gl=JSON.parse(read('m/PlazaRing.json')),bytes=read('m/PlazaRing.bin')
const block=html.slice(html.indexOf('const plazaBands='),html.indexOf('function updatePlazaRing(')+500)

test('全圈錯縫扇磚含砂床、收邊、草與砂礫不超過六萬面',()=>{
 const versions=JSON.parse(read('dev/render/model_versions.json'))
 for(const f of ['m/PlazaRing.bin','m/PlazaRing.json','dev/render/model_versions.json']){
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
   assert.ok(Math.hypot(x,z)<13.001,JSON.stringify([m.name,x,h,z,Math.hypot(x,z)]))
   if(m.name!=='Weeds')assert.ok(h<=.009&&h>=-.012)
  }
 }
 const original=96*(24+2)*2,apron=96*(8*3-1)
 assert.ok(tris+original+apron<=60000)
})

test('全圈外緣不漏走面，原頂點高度不動',async()=>{
 const THREE=await import('three')
 const apron=Function('THREE','gridH',block.slice(block.indexOf('function plazaApron'),block.indexOf('async function loadPlazaRing'))+';return plazaApron')(THREE,()=>6)
 const g=new THREE.BufferGeometry(),pos=[],ix=[]
 for(let i=0;i<3;i++)for(let a=0;a<=96;a++){
  const r=12.1+i*.45,t=a*Math.PI/48,k=i*97+a
  pos.push(-35+Math.cos(t)*r,6.052,295-Math.sin(t)*r)
  if(i<2&&a<96)ix.push(k,k+97,k+1,k+1,k+97,k+98)
 }
 g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
 g.setAttribute('uv',new THREE.Float32BufferAttribute(new Float32Array(pos.length/3*2),2))
 g.setIndex(ix);apron(g,565,255)
 assert.equal(g.index.count/3,384+96*23)
 const p=g.attributes.position
 const original=new Float32Array(pos)
 for(let i=0;i<original.length;i++){
  if(i<194*3||i%3===1)assert.equal(p.array[i],original[i])
 }
 let edges=0
 for(let i=0;i<g.index.count;i+=3){
  const [a,b,c]=g.index.array.subarray(i,i+3)
  if(a<98||a>193||b<194||c<194||p.getY(c)<6||p.getY(b)<6)continue
  const r=Math.hypot((p.getX(b)+p.getX(c))/2+35,(p.getZ(b)+p.getZ(c))/2-295)
  assert.ok(Math.abs(r-13)<.00015)
  edges++
 }
 assert.equal(edges,768)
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

function positions(name){
 const a=gl.accessors[gl.meshes.find(m=>m.name===name).primitives[0].attributes.POSITION]
 const view=gl.bufferViews[a.bufferView]
 return Array.from({length:a.count},(_,i)=>[0,4,8].map(j=>bytes.readFloatLE((view.byteOffset||0)+(a.byteOffset||0)+i*(view.byteStride||12)+j)))
}

test('四條舊分區線都有完整的跨界磚，沒有分區遮罩或九十度複製',()=>{
 assert.doesNotMatch(block,/blendP\s*\*=|strength\s*\*=|abs\(plazaXY/)
 const p=positions('Paving')
 // 每圈取磚心半徑，橫跨對角線的上表面三角形才算，排除暗側。
 const shape=gl.meshes[0].primitives[0],a=gl.accessors[shape.indices],v=gl.bufferViews[a.bufferView]
 const start=(v.byteOffset||0)+(a.byteOffset||0)
 const idx=i=>a.componentType===5123?bytes.readUInt16LE(start+2*i):bytes.readUInt32LE(start+4*i)
 for(let d=0;d<4;d++){
  const t=Math.PI*(.25+d*.5),c=Math.cos(t),s=Math.sin(t),cross=new Set()
  for(let j=0;j<a.count;j+=3){
   const tri=[0,1,2].map(k=>p[idx(j+k)])
   if(tri.some(([x,h,z])=>h<-.005))continue
   const x=tri.map(([x,h,z])=>x*c-z*s),y=tri.map(([x,h,z])=>x*s+z*c)
   if(Math.min(...x)<3||Math.min(...y)>=0||Math.max(...y)<=0)continue
   cross.add(Math.floor(x.reduce((n,t)=>n+t,0)/3/1.25))
  }
  assert.ok(cross.size>=5,JSON.stringify([d,...cross]))
 }
 for(const name of ['Paving','Border','Weeds','Grains']){
  const zones=[[],[],[],[]]
  for(const [x,h,z] of positions(name)){
   const k=Math.floor((Math.atan2(z,x)+Math.PI*2.25)/(Math.PI/2))%4
   zones[k].push(h)
  }
  assert.ok(zones.every(z=>z.length>0))
  assert.equal(new Set(zones.map(z=>JSON.stringify(z.sort((a,b)=>a-b)))).size,4)
 }
})

test('鐘樓石階及東北街燈腳座附近不長草，不抬高石頂',()=>{
 for(const name of ['Paving','Weeds']){
  for(const [x,h,z] of positions(name)){
   if(Math.hypot(x,z)<4.53||Math.hypot(x-5.5,z+3)<.62)assert.ok(h<=0&&name!=='Weeds')
  }
 }
})

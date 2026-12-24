import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import test from 'node:test'
import * as THREE from 'three'

const read=name=>readFileSync(new URL('../../../'+name,import.meta.url))
const html=read('index.html').toString()
function section(from,to){
 const i=html.indexOf(from),j=html.indexOf(to,i+1)
 assert.ok(i>=0&&j>i,from)
 return html.slice(i,j)
}
function build(){
 const scene=new THREE.Scene(),WALK=[],DKSEG=[],posts=[],walls=[],stairProps=[]
 const ctx={THREE,scene,WALK,DKSEG,stairProps,window:{},A13R:{base:16.594-1.651*12.3/1.902},
  E:(x,y,h)=>new THREE.Vector3(x-600,h,550-y),gridH:()=>6.146,PM:()=>null,
  got:{P28:true},colBox:(...v)=>walls.push(v),colCircle:(...v)=>posts.push(v)}
 const code=section('function plankGeo(','function deckSides(')+section('  if(A13R&&got.P28){','  PLANTER=')
 Function(...Object.keys(ctx),code)(...Object.values(ctx))
 return {WALK,DKSEG,posts,walls,scene,stairProps}
}
test('外梯缺模時仍有 13 柱、7 托，碰撞與五段走面照常登記',()=>{
 const {posts,walls,stairProps,DKSEG,WALK}=build()
 assert.equal(posts.length,13)
 assert.ok(posts.every(v=>v[2]===.15))
 assert.equal(walls.length,24)
 // v0192 在第二段樓梯下另加一道防鑽入碰撞。
 const ramp=WALK[3],step=(ramp.tb-ramp.ta)/24
 assert.ok(walls.some(([x,y,a,l,w,h])=>x===ramp.x&&Math.abs(y-(ramp.y-ramp.hl/4))<1e-8&&
  a===Math.PI/2&&l===ramp.hl/4&&Math.abs(w-ramp.hw+.05)<1e-8&&Math.abs(h-ramp.ta-5.9*step)<1e-8))
 assert.equal(stairProps.length,20)
 assert.equal(stairProps.filter(m=>m.scale.x===.24&&m.scale.z===.24).length,13)
 assert.equal(stairProps.filter(m=>m.scale.y===.18&&m.scale.z===.18).length,7)
 assert.ok(stairProps.every(m=>m.userData.placeholder))
 assert.equal(DKSEG.length,3)
 assert.equal(WALK.length,5)
 DKSEG.forEach((seg,i)=>{
  assert.ok(seg[6].userData.placeholder)
  assert.equal(seg[7],[.16,.16,.12][i])
  assert.ok(Math.abs(seg[5]-[11.37,16.594,16.594][i])<.0001)
  assert.equal(WALK[i].ta,seg[5])
  assert.equal(WALK[i].tb,seg[5])
 })
})
const doc=JSON.parse(read('m/A13Frame.json'))
const bin=read('m/A13Frame.bin')
function attr(p,key){
 const a=doc.accessors[p.attributes[key]],view=doc.bufferViews[a.bufferView]
 assert.equal(a.componentType,5126)
 const n=key==='POSITION'?3:2
 return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,k)=>
  bin.readFloatLE((view.byteOffset||0)+(a.byteOffset||0)+i*(view.byteStride||4*n)+4*k)))
}
test('三級面數含平台，柱身每公尺維持同一 UV 密度',()=>{
 assert.equal(bin.length,doc.buffers[0].byteLength)
 const rows=read('dev/docs/proc_audit/locations.csv').toString().split('\n').slice(1,21)
 for(const [i,key] of ['DK1n','DK1',null].entries()){
  const p=doc.meshes[doc.nodes.find(n=>n.name==='Frame'+i).mesh].primitives[0]
  const dk=key&&JSON.parse(read('m/'+key+'.json'))
  const total=doc.accessors[p.indices].count/3+(dk?dk.accessors[dk.meshes[0].primitives[0].indices].count:0)
  assert.ok(total<=[30000,15000,3000][i],String(total))
  const pos=attr(p,'POSITION'),uv=attr(p,'TEXCOORD_0')
  for(const row of rows){
   const [name,X,Y,H,desc]=row.split(',')
   const [width,depth,height,rot]=desc.match(/-?\d+\.\d+/g).map(Number)
   const x=X-513,z=293-Y,top=+H+height/2-11
   const column=name==='立柱'
   const corners=pos.flatMap(([u,v,w],j)=>Math.abs(u-x)<=(rot?depth:width)/2+.0001&&
     Math.abs(w-z)<=(rot?width:depth)/2+.0001&&v<=top+.0001&&v>=top-height-.0001?[j]:[])
   assert.ok(corners.some(j=>Math.abs(pos[j][1]-top)<.0001),row)
   if(!column)continue
   assert.ok(corners.some(upper=>Math.abs(pos[upper][0]-x-.12)<.0001&&pos[upper][1]>top-.015&&corners.some(j=>{
    const dy=pos[upper][1]-pos[j][1]
    return dy>height-.55&&Math.abs(dy/3.2-Math.abs(uv[upper][1]-uv[j][1]))<.0001
   })),row)
  }
 }
})

test('外梯三級就緒才撤暫代，遠平台只交接給外梯模型',async()=>{
 for(const missing of [true,false]){
  const {scene,stairProps}=build()
  const BRM=[],root=new THREE.Group()
  for(const n of doc.nodes.slice(0,missing?2:3)){
   const g=new THREE.BoxGeometry()
   g.setAttribute('color',new THREE.BufferAttribute(new Float32Array(24*3),3))
   const mesh=new THREE.Mesh(g)
   mesh.name=n.name
   root.add(mesh)
  }
  const dock={segs:[{},...Array.from({length:3},()=>({landing:true}))]}
  const ctx={THREE,scene,BRM,stairProps,loadGLB:async()=>({scene:root}),mPhong:m=>m,wallLOD:()=>{}}
  const install=Function(...Object.keys(ctx),section('async function stairFrame(','async function dockModels(')+';return stairFrame')(...Object.values(ctx))
  await install(dock)
  assert.equal(stairProps.length,missing?20:0)
  assert.equal(BRM.length,missing?0:1)
  assert.equal(dock.segs.filter(s=>s.bakedFar).length,missing?0:3)
  assert.ok(!dock.segs[0].bakedFar)
  if(!missing){
   assert.equal(BRM[0].ims.length,3)
   const [center]=BRM[0].segs
   for(const s of dock.segs.slice(1))assert.deepEqual([s.X,s.Y],[center.X,center.Y])
  }
 }
})

test('外梯三級僅木料偏橙棕，石墩、苔土、鐵件維持中性頂點色',()=>{
 for(const mesh of doc.meshes){
  const p=mesh.primitives[0],a=doc.accessors[p.attributes.COLOR_0],view=doc.bufferViews[a.bufferView]
  assert.equal(a.componentType,5123)
  assert.equal(a.type,'VEC4')
  const uv=attr(p,'TEXCOORD_0')
  let wood=0
  for(let i=0;i<a.count;i++){
   const offset=(view.byteOffset||0)+(a.byteOffset||0)+i*(view.byteStride||8)
   const [r,g,b]=[0,2,4].map(k=>bin.readUInt16LE(offset+k))
   if(uv[i][0]<.75){
    wood++
    assert.ok(Math.abs(r-.955*b)<2&&Math.abs(g-Math.min(65535,1.065*b))<2)
   }else assert.ok(r===g&&g===b)
  }
  assert.ok(wood>0&&wood<a.count)
 }
})

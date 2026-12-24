import test from 'node:test'
import assert from 'node:assert/strict'
import T from 'three'
import {readFileSync} from 'node:fs'
import {landingGeometry} from '../../render/bridge_base.mjs'

const data=readFileSync(new URL('../../../m/Abut626.bin',import.meta.url))
const levels=landingGeometry(T,data.buffer.slice(data.byteOffset,data.byteOffset+data.length),[])
test('西端三級索引有效，預建後切換不改動幾何',()=>{
 const lod=new T.LOD(),cam=new T.PerspectiveCamera()
 let count=Infinity
 for(const {g,distance} of levels){
  assert.ok(g.index.count<count)
  count=g.index.count
  assert.ok(g.index.array.every(i=>i<g.attributes.position.count))
  for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite))
  lod.addLevel(new T.Mesh(g),distance)
 }
 for(const i of [0,1,2,1,0]){
  cam.position.x=levels[i].distance+1
  cam.updateMatrixWorld()
  lod.update(cam)
  const [mesh]=lod.children.filter(m=>m.visible)
  assert.equal(mesh.geometry,levels[i].g)
  assert.equal(mesh.geometry.index.version,0)
  assert.equal(mesh.geometry.attributes.position.version,0)
 }
})
test('624–626 引道連續，走面及原鋪面偏差均在 2 公分內',()=>{
 for(const {g,distance} of levels){
  const surface=new T.BufferGeometry()
  surface.setAttribute("position",g.attributes.position)
  const top=[]
  for(let i=0;i<g.index.count;i+=3){
   const a=g.index.array.subarray(i,i+3)
   if(a.every(j=>g.attributes.position.getY(j)>=-.02))top.push(...a)
  }
  surface.setIndex(top)
  const mesh=new T.Mesh(surface)
  let min=Infinity,max=-Infinity
  for(let x=-1.995;x<0;x+=.083)for(let z=-3.495;z<3.5;z+=.083){
   const hit=new T.Raycaster(new T.Vector3(x,.5,z),new T.Vector3(0,-1,0)).intersectObject(mesh)[0]
   assert.ok(hit)
   min=Math.min(min,hit.point.y)
   max=Math.max(max,hit.point.y)
  }
  console.log(distance,min,max)
  assert.ok(min>=-.008 && max<=.02)
 }
})

test('西端烘焙頂點與原橋台、引道三角面相距不到兩公分',async()=>{
 const {execFileSync}=await import('node:child_process')
 const grids=JSON.parse(execFileSync(process.execPath,['dev/tools/abut20/source.mjs'],{
  cwd:new URL('../../../',import.meta.url),stdio:['ignore','pipe','pipe']
 }))
 const bins=new Map(),key=(x,y,z)=>x*1000000+y*1000+z
 const cell=x=>Math.floor(x*5)
 function insert(a,b,c){
  const t=new T.Triangle(a,b,c),box=new T.Box3().setFromPoints([a,b,c]).expandByScalar(.02)
  const {min,max}=box
  for(let x=cell(min.x);x<=cell(max.x);x++)
   for(let y=cell(min.y);y<=cell(max.y);y++)
    for(let z=cell(min.z);z<=cell(max.z);z++){
     const k=key(x,y,z)
     if(!bins.has(k))bins.set(k,[])
     bins.get(k).push(t)
    }
 }
 const cap=[grids[3][0].slice().reverse(),...grids.slice(4,7).map(g=>g[0])]
 for(const rows of [grids[0],grids[1],grids[2],grids[3],...grids.slice(7),cap]){
  const q=rows.map(row=>row.map(([x,y,z])=>new T.Vector3(x,z,-y)))
  for(let j=1;j<q.length;j++)for(let i=1;i<q[j].length;i++){
   const a=q[j-1][i-1],b=q[j-1][i],c=q[j][i-1],d=q[j][i]
   if(rows===cap){insert(a,c,d);insert(a,d,b)}
   else{insert(a,b,c);insert(b,c,d)}
  }
 }
 const p=new T.Vector3(),target=new T.Vector3()
 for(const {g,distance} of levels){
  let peak=0
  const a=g.attributes.position
  for(let i=0;i<a.count;i++){
   p.fromBufferAttribute(a,i)
   let best=Infinity
   for(const tri of bins.get(key(cell(p.x),cell(p.y),cell(p.z)))||[])
    best=Math.min(best,tri.closestPointToPoint(p,target).distanceTo(p))
   peak=Math.max(peak,best)
  }
  console.log(distance,peak)
  assert.ok(peak<=.02)
 }
})

test('完整橋底只替換西端，失敗時保留兩端及橫樑',async()=>{
 const {createBridgeBases}=await import('../../render/bridge_base.mjs')
 const original=globalThis.fetch
 const engine={...T,TextureLoader:class{async loadAsync(){return new T.Texture()}}}
 const h=4.563540229797352, rise=(6.7644111442565915-h)/66
 const ends=[0,1].map(i=>({
  at:[626+66*i,262],dir:[1-2*i,0],len:3,half:3.85,
  top:s=>h-.48+rise*(i?66-Math.max(0,s):Math.max(0,s))
 }))
 const ramps=ends.map((e,i)=>({...e,dir:[2*i-1,0],half:3.5,len:2,top:()=>h+i*rise*66}))
 const plan={at:[659,262,h+rise*33],reach:33,seed:10,ends,ramps,piers:[]}
 async function build(available,west){
  globalThis.fetch=async url=>{
   if(url.includes('Abut626'))return new Response(available?data:null,{status:available?200:404})
   return new Response(readFileSync(new URL('../../render/bridge_stone.bin',import.meta.url)))
  }
  const scene=new T.Scene()
  const [bridge]=await createBridgeBases(engine,scene,[{...plan,ends:ends.slice(west?0:1),ramps:ramps.slice(west?0:1)}],{
   ground:()=>2,wet:()=>-1e9,material:args=>new T.MeshPhongMaterial(args)
  })
  return {sample:scene.getObjectByName('西橋台與引道'),levels:bridge.levels.map(l=>l.object.children.map(m=>m.geometry.attributes.position.array))}
 }
 try{
  const replaced=await build(true,true),fallback=await build(false,true),east=await build(true,false)
  assert.deepEqual(replaced.sample.levels.map(l=>l.distance),[0,6,13,48])
  assert.ok(!fallback.sample&&!east.sample)
  for(const i of [0,1]){
   assert.deepEqual(replaced.levels[i][0],east.levels[i][0])
   assert.deepEqual(replaced.levels[i][1],fallback.levels[i][1])
   assert.ok(fallback.levels[i][0].length>east.levels[i][0].length)
  }
 }finally{globalThis.fetch=original}
})

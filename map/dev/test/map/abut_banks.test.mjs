import test from 'node:test'
import assert from 'node:assert/strict'
import T from 'three'
import {readFileSync} from 'node:fs'
import {landingGeometry} from '../../render/bridge_base.mjs'
import {panels} from '../../tools/abut20/banks.mjs'
const banks=JSON.parse(readFileSync(new URL('../../tools/abut20/banks.json',import.meta.url)))

for(const [id,b] of banks.entries())test('橋端 '+id+' 各級外框與引道',()=>{
 const buf=readFileSync(new URL('../../../m/'+(id?'AbutBank'+id:'Abut626')+'.bin',import.meta.url))
 const levels=landingGeometry(T,buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.length),[],id?2000:5000)
 const grids=panels(b),half=b[3]-.35,run=b[6],slope=(b[8]-b[7])/run
 let worst=0,low=Infinity,high=-Infinity,rays=0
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
 const cap=grids[4]
 for(const rows of grids){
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
  worst=Math.max(worst,peak)
  assert.ok(peak<=.02)
  const top=[],surface=new T.BufferGeometry()
  surface.setAttribute('position',a)
  for(let i=0;i<g.index.count;i+=3){
   const ids=g.index.array.subarray(i,i+3)
   if(ids.every(j=>Math.abs(a.getY(j)+a.getX(j)*slope)<.021))top.push(...ids)
  }
  surface.setIndex(top)
  const mesh=new T.Mesh(surface)
  for(let x=-run+.005;x<0;x+=.15)for(let z=-half+.005;z<half;z+=.15){
   const y=-x*slope
   const hit=new T.Raycaster(new T.Vector3(x,y+.4,z),new T.Vector3(0,-1,0)).intersectObject(mesh)[0]
   assert.ok(hit)
   low=Math.min(low,hit.point.y-y)
   high=Math.max(high,hit.point.y-y)
   rays++
  }
 }
 assert.ok(low>=-.008 && high<=.02)
 console.log([id,...levels.map(l=>l.g.index.count/3),rays,low,high,worst].join(','))
})

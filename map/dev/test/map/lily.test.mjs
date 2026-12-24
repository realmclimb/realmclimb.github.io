import test from 'node:test'
import assert from 'node:assert/strict'
import T from 'three'
import {readFileSync} from 'node:fs'
import {pads,tier} from '../../render/lily.mjs'

const data=JSON.parse(readFileSync(new URL('../../../m/Lily.json',import.meta.url)))
test('每級四款外形，同一拓樸，葉背低於水面，捲邊高於水面',()=>{
 assert.equal(data.length,3)
 for(const d of data){
  assert.equal(new Set(d.forms.map(x=>x.join(','))).size,4)
  for(const v of d.forms){
   assert.ok(v.every(Number.isFinite))
   assert.equal(v.length,d.color.length*2)
   assert.ok(d.index.every(i=>i>=0&&i<v.length/6))
   const h=v.filter((_,i)=>i%6===1)
   assert.ok(Math.min(...h)<0 && Math.max(...h)>.04)
  }
 }
})
test('換級、轉潮維持 153 個原位，不重複，所有款式至多三批',()=>{
 const rows=Array.from({length:153},(_,i)=>[560+i/3,854,1.23+i*.002,.02*i])
 const scene=new T.Scene()
 let delta=0
 const tick=pads(T,scene,rows,data,x=>4+delta*(x>580?.4:.6),{value:0},'')
 for(let j=0;j<3;j++){
  delta=j
  tick(new T.Vector3(j*10-20,5,-304),'tide'+j)
  const seen=new Set()
  assert.equal(scene.children.length,3)
  for(const m of scene.children)for(let i=0;i<m.count;i++){
   const a=m.instanceMatrix.array.subarray(16*i,16*i+16)
   const k=Math.round((a[12]+40)*3)
   assert.ok(!seen.has(k))
   seen.add(k)
   const [x,y,size,angle]=rows[k]
   assert.ok(Math.abs(a[12]+600-x)<1e-5 && a[14]===550-y)
   assert.ok(Math.abs(a[13]-(4.03+j*(x>580?.4:.6)))<1e-5)
   assert.ok(Math.abs(a[0]-size*Math.cos(angle))<1e-6)
   assert.equal(m.geometry.attributes.form.getX(i),k%4)
  }
  assert.equal(seen.size,153)
 }
 assert.equal(tier(4,0),0)
 assert.equal(tier(4,1),1)
 assert.equal(tier(13,1),1)
 assert.equal(tier(13,2),2)
})

test('斜坡以可見水面而非河道中心定高，潮位更新沿用同一個三角面',async()=>{
 const {support}=await import('../../render/lily.mjs')
 const g=new T.BufferGeometry()
 const p=new T.Float32BufferAttribute([0,4,0,2,4.2,0,0,4.4,2],3)
 g.setAttribute('position',p);g.setAttribute('bank',p);g.setIndex([0,1,2])
 const m=new T.Mesh(g)
 const read=support(.5,.5,[{m}])
 const [h,sx,sz]=read()
 assert.ok(Math.abs(h-4.15)<1e-6)
 assert.ok(Math.abs(sx-.1)<1e-6 && Math.abs(sz-.2)<1e-6)
 m.position.y=.25
 p.setY(0,4.6)
 assert.ok(Math.abs(read()[0]-4.7)<1e-6)
 assert.equal(support(-1,0,[{m}]),undefined)
})
test('河道穿過湖面時只跟最高一層，兩層交換高度也能重新選擇',async()=>{
 const {support}=await import('../../render/lily.mjs')
 const g=new T.BufferGeometry()
 const p=new T.Float32BufferAttribute([0,0,0,1,0,0,0,0,1],3)
 g.setAttribute('position',p);g.setAttribute('bank',p);g.setIndex([0,1,2])
 const river=new T.Mesh(g),lake=new T.Mesh(g)
 river.position.y=3;lake.position.y=4
 const read=support(.25,.25,[{m:river},{m:lake}])
 assert.equal(read()[0],4)
 river.position.y=4.2
 assert.equal(read()[0],4.2)
})

test('近中景四款葉脈中段較寬、末端收尖，頂點色不溢位',()=>{
 for(const [lod,{forms,color}] of data.entries()){
  assert.ok(color.every(c=>Number.isInteger(c)&&c>=0&&c<=255))
  if(lod===2)continue
  // Each brush stroke has left, ridge and right vertices per station.
  const stations=lod===0?6:3, strokes=lod===0?8:6
  const stride=color.length/9
  for(const v of forms)for(let leaf=1;leaf<=3;leaf++){
   for(let j=1;j<=strokes;j++){
    const base=leaf*stride-j*stations*3
    const width=i=>{
     const a=(base+i*3)*6
     return Math.hypot(v[a]-v[a+12],v[a+2]-v[a+14])
    }
    const belly=width(lod===0?2:1)
    assert.ok(belly>width(0)&&belly>width(stations-1)*1.5)
   }
  }
 }
})

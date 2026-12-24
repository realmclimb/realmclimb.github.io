import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'

const read=name=>readFileSync(new URL('../../../'+name,import.meta.url))
const html=read('index.html').toString()
const ground=JSON.parse(read('dev/tools/dry_base/ground.json'))
const versions=JSON.parse(read('dev/render/model_versions.json'))
const {dryRuns,dryFoot}=Function(html.slice(html.indexOf('const dryRuns='),html.indexOf('async function dryModels('))+';return {dryRuns,dryFoot}')()

test('一格只對一段，濕側不參與替換',()=>{
 const found=new Set()
 for(const [x,y,l,vertical,left,right] of ground){
  assert.equal(dryFoot(x,y,l,true),undefined)
  const slot=dryFoot(x,y,l,false)
  if(!slot)continue
  assert.equal(vertical,['East','West'].includes(slot[0]))
  assert.equal(left.length,25)
  assert.equal(right.length,25)
  assert.ok(!found.has(slot.join()))
  found.add(slot.join())
 }
 const count=Object.values(dryRuns).flat().reduce((n,r)=>n+r[2],0)
 assert.equal(found.size,count)
 assert.equal(count,19)
 assert.equal(ground.length,19)
})

function asset(file){
 const data=read(file)
 assert.equal(createHash('sha256').update(data).digest('hex').slice(0,16),versions[file])
 return data
}
test('每列三級皆有材質、顏色、頂排搭接與足夠埋深',()=>{
 asset('m/DryStone.jpg')
 for(const [wall,runs] of Object.entries(dryRuns)){
  const doc=JSON.parse(asset('m/Dry'+wall+'.json'))
  const bytes=asset('m/Dry'+wall+'.bin')
  assert.equal(bytes.length,doc.buffers[0].byteLength)
  for(const [i,[x,y,n,len]] of runs.entries()){
   let last=Infinity
   const rows=ground.filter(([X,Y,l])=>dryFoot(X,Y,l,false)?.slice(0,2).join()===[wall,i].join())
   const bottom=Math.min(...rows.flatMap(r=>[...r[4],...r[5]]))
   for(let k=0;k<3;k++){
    const node=doc.nodes.find(o=>o.name==='Strip'+i+'L'+k)
    const p=doc.meshes[node.mesh].primitives[0]
    const a=doc.accessors[p.attributes.POSITION]
    for(const attr of ['NORMAL','TEXCOORD_0','COLOR_0'])assert.equal(doc.accessors[p.attributes[attr]].count,a.count)
    const axis=rows[0][3]?2:0
    assert.ok(a.max[axis]-a.min[axis]>=n*len)
    assert.ok(a.max[1]>=.13&&a.min[1]+6.11<bottom-.5)
    const tris=doc.accessors[p.indices].count/3
    assert.ok(tris>0&&tris<last)
    last=tris
   }
  }
 }
})

test('磚面分布跨過舊段界，各列至少四種石紋',()=>{
 for(const [wall,runs] of Object.entries(dryRuns)){
  const data=asset('m/Dry'+wall+'.bin')
  const doc=JSON.parse(asset('m/Dry'+wall+'.json'))
  function values(id,dims){
   const a=doc.accessors[id],v=doc.bufferViews[a.bufferView]
   const offset=(v.byteOffset||0)+(a.byteOffset||0)
   return Array.from({length:a.count},(_,j)=>Array.from({length:dims},(_,q)=>{
    const b=offset+j*(v.byteStride||dims*(a.componentType===5123?2:4))
    return a.componentType===5123?data.readUInt16LE(b):a.componentType===5125?data.readUInt32LE(b):data.readFloatLE(b+4*q)
   }))
  }
  runs.forEach(([, ,n,len],i)=>{
   const p=doc.meshes[doc.nodes.find(o=>o.name==='Strip'+i+'L0').mesh].primitives[0]
   const uv=values(p.attributes.TEXCOORD_0,2)
   const tiles=new Set(uv.map(([x,y])=>Math.floor(4*x)+4*Math.floor(4*y)))
   assert.ok(tiles.size>=4)
   const pos=values(p.attributes.POSITION,3)
   const ids=values(p.indices,1).flat()
   const axis=wall==='East'||wall==='West'?2:0
   for(let k=1;k<n;k++){
    const seam=(k-n/2)*len
    let cross=false
    for(let j=0;j<ids.length&&!cross;j+=3){
     const tri=ids.slice(j,j+3).map(t=>pos[t])
     // 頂排退入上牆，排除固定深度 1.217 m 的灰縫芯。
     if(tri.some(v=>Math.abs(Math.abs(v[2-axis])-1.217)>.0001)&&tri.every(v=>Math.abs(v[2-axis])>1.0)){
      const d=tri.map(v=>v[axis]-seam)
      cross=Math.min(...d)<-.001&&Math.max(...d)>.001
     }
    }
    assert.ok(cross,wall+' '+i+' / '+k)
   }
  })
 }
})

test('石基三級沿用 WL1 標準材質，保留獨立色圖、頂點色與原城牆',async()=>{
 const {surfaceKind}=await import('../../render/surfaces.mjs')
 const tex={},wall={isMeshStandardMaterial:true,userData:{},map:{name:'WL1f_0.jpg',encoding:3001},clone(){return {...this}}}
 const THREE={TextureLoader:class{async loadAsync(){return tex}}}
 const renderer={capabilities:{getMaxAnisotropy:()=>8}}
 const code=html.slice(html.indexOf('async function dryModels('),html.indexOf(' await Promise.all(Object.entries(dryRuns)'))
 const mat=await Function('THREE','renderer',code+'return mat};return dryModels')(THREE,renderer)(null,wall)
 assert.match(html,/dryModels\(dry,lv\[2\]\.mat\)/)
 assert.ok(mat.isMeshStandardMaterial&&mat.vertexColors)
 assert.equal(surfaceKind(mat),surfaceKind(wall))
 assert.equal(mat.map,tex)
 assert.equal(tex.encoding,wall.map.encoding)
 assert.equal(wall.map.name,'WL1f_0.jpg')
 assert.equal(wall.vertexColors,undefined)
})

const towerGround=JSON.parse(read('dev/tools/dry_base/tower_ground.json'))
const towerCode=html.slice(html.indexOf('const dryTowerSites='),html.indexOf('async function towerModels()'))
test('塔基位置對應地表樣本，九個網格皆在碰撞內，頂端嵌塔、底部埋地',()=>{
 const doc=JSON.parse(asset('m/DryTower.json'))
 const bytes=asset('m/DryTower.bin')
 assert.equal(bytes.length,doc.buffers[0].byteLength)
 const sites=Function(towerCode+';return dryTowerSites')()
 assert.deepEqual(sites,[[490,257],[490,233],[552,172]])
 assert.deepEqual(sites,towerGround.map(([x,y])=>[x,y]))
 for(const [i,[,,...sides]] of towerGround.entries()){
  let last=Infinity
  for(let k=0;k<3;k++){
   const n=doc.nodes.find(o=>o.name==='Tower'+i+'L'+k)
   const p=doc.meshes[n.mesh].primitives[0]
   const a=doc.accessors[p.attributes.POSITION]
   for(const attr of ['NORMAL','TEXCOORD_0','COLOR_0'])assert.equal(doc.accessors[p.attributes[attr]].count,a.count)
   for(const axis of [0,2]){
    assert.ok(a.max[axis]<=4.42&&a.min[axis]>=-4.42)
    assert.ok(a.max[axis]>4.2&&a.min[axis]<-4.2)
   }
   assert.ok(a.max[1]>.12&&a.min[1]+6.11<Math.min(...sides.flat())-.5)
   const tris=doc.accessors[p.indices].count/3
   assert.ok(tris>0&&tris<last)
   last=tris
  }
 }
})

test('塔基與旱牆共用材質，缺材質或缺一級都保留原盒',async()=>{
 for(const missing of ['material','Tower0L2','']){
  const mat={},base={},dry=new Map([[0,base]]),events=[]
  const THREE={
   LOD:class{
    position={copy:v=>this.xyz=v}
    levels=[]
    addLevel(m,d){this.levels.push([m.material,d])}
    update(){}
   },
   Mesh:class{constructor(g,m){this.material=m}}
  }
  const ctx={THREE,TOWERM:{dry},WALLM:{dryReady:Promise.resolve(missing==='material'?null:mat)},
   camera:{},E:(...v)=>v,scene:{add:m=>events.push(m),remove:m=>events.push(m)},console:{warn(){}},
   loadGLB:async()=>({scene:{getObjectByName:n=>n===missing?null:{geometry:{attributes:{uv:{},color:{}}}}}})}
  await Function(...Object.keys(ctx),towerCode+';return dryTowerModels')(...Object.values(ctx))()
  assert.equal(events.length,missing?0:2)
  if(!missing){
   assert.equal(events[1],base)
   assert.deepEqual(events[0].xyz,[490,257,6.11])
   assert.deepEqual(events[0].levels.map(([m,d])=>m===mat&&d),[0,40,115])
  }
 }
})

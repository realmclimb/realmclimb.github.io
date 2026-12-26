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
 const mat=await Function('THREE','renderer','entryWest','asset',code+'return mat};return dryModels')(THREE,renderer,()=>false,async()=>new Response('x'))(null,wall)
 assert.match(html,/dryModels\(dry,lv\[2\]\.mat\)/)
 assert.ok(mat.isMeshStandardMaterial&&mat.vertexColors)
 assert.equal(surfaceKind(mat),surfaceKind(wall))
 assert.equal(mat.map,tex)
 assert.equal(tex.encoding,wall.map.encoding)
 assert.equal(wall.map.name,'WL1f_0.jpg')
 assert.equal(wall.vertexColors,undefined)
})

const towerGround=JSON.parse(read('dev/tools/dry_base/tower_ground.json'))
const towerCode=html.slice(html.indexOf('const dryTowerSites='),html.indexOf('async function towerModels(n=0)'))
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
    addLevel(m,d){this.levels.push(Object.assign([m.material,d],{object:m}))}
    update(){}
   },
   Mesh:class{constructor(g,m){this.material=m}}
  }
  const ctx={THREE,dryUpdates:[],dryDetail:(_,file,args,i,k)=>[file,args,k],TOWERM:{dry},WALLM:{dryReady:Promise.resolve(missing==='material'?null:mat)},
   camera:{},E:(...v)=>v,scene:{add:m=>events.push(m),remove:m=>events.push(m)},console:{warn(){}},
   loadGLB:async()=>({scene:{getObjectByName:n=>n===missing?null:{geometry:{attributes:{uv:{},color:{},_stone:true}}}}})}
  await Function(...Object.keys(ctx),towerCode+';return dryTowerModels')(...Object.values(ctx))()
  assert.equal(events.length,missing?0:2)
  if(!missing){
   assert.deepEqual(ctx.dryUpdates,[['Tower',[490,257,1,0],0]])
   assert.equal(events[1],base)
   assert.deepEqual(events[0].xyz,[490,257,6.11])
   assert.deepEqual(events[0].levels.map(([m,d])=>m===mat&&d),[0,40,115])
  }
 }
})

test('分段換級不裁像素，沿路往返平滑，兩面共用貼圖，降檔或載入失敗保留近模',async()=>{
 const code=html.slice(html.indexOf('const dryHD='),html.indexOf('async function dryModels('))
 assert.doesNotMatch(code,/discard|gl_FragCoord/)
 const frame=html.slice(html.indexOf('function frame(dt,t){DAYN'),html.indexOf('let preview=false,running=false'))
 assert.match(frame,/motion[.]camera[\s\S]+for\(const tick of dryUpdates\)tick\(QN,camera.position\);[\s\S]+fogCull\(dt\)/)
 const raw={},g={attributes:{uv:{},color:{},_stone:true},index:{count:3000}}
 const at={x:-116.4,y:5,z:550-212.625},far={...at,x:-145}
 let now=0
 const THREE={Mesh:class{constructor(g,m){this.geometry=g;this.material=m;this.position={}}},TextureLoader:class{async loadAsync(url){return {url}}}}
 const renderer={capabilities:{getMaxAnisotropy:()=>8}}
 for(const missing of [false,true]){
  const children=[]
  const near={geometry:raw,material:{map:{},normalScale:{set(){}},clone(){return {...this}}},add(...ms){children.push(...ms)}}
  let count=0
  async function loadGLB(){
   count++
   return {scene:{getObjectByName:n=>missing&&n==='Detail9'?null:{geometry:g}}}
  }
  const tick=Function('THREE','renderer','loadGLB','console','performance',code+';return dryDetail')(THREE,renderer,loadGLB,{warn(){}},{now:()=>now})(near,'West',dryRuns.West[0],true,0)
  for(const q of ['low','mid','high'])tick(q,at)
  tick('extreme',far)
  assert.equal(count,0)
  tick('ultra',at);tick('extreme',at)
  assert.equal(near.geometry,raw)
  await new Promise(resolve=>setImmediate(resolve))
  assert.equal(children.length,missing?0:20)
  for(const q of ['ultra','extreme']){
   now+=150;tick(q,at)
   assert.equal(near.geometry,missing?raw:g)
   if(!missing){
    const [base,detail]=children
    assert.ok(!base.visible&&detail.visible)
    assert.match(detail.material.normalMap.url,/DryWestHD_n[.]jpg/)
    assert.equal(detail.material.normalMap.flipY,false)
    assert.ok(!detail.material.transparent)
    const sh={uniforms:{},vertexShader:'',fragmentShader:''}
    detail.material.onBeforeCompile(sh)
    const weight=sh.uniforms.stoneGain
    assert.equal(weight.value,.5)
    assert.equal(new Set(children.filter((_,i)=>i%2).map(m=>m.material.map)).size,1)
    now+=300;tick(q,at)
    assert.equal(weight.value,1)
    const ramp=[]
    for(const i of [...Array(121).keys(),...Array.from({length:121},(_,j)=>120-j)]){
     now+=16;tick(q,{...at,x:-121.14-i*.018})
     const t=weight.value
     assert.ok(Math.abs(t-(ramp.at(-1)??1))<.016)
     ramp.push(t)
    }
    assert.equal(ramp[120],0)
    assert.deepEqual(ramp,ramp.slice().reverse())
    now+=300;tick(q,{...at,x:-104})
    assert.ok(!detail.visible&&children[11].visible)
   }
   now+=300;tick(q,far)
   assert.equal(near.geometry,raw)
   now+=300;tick(q,at);tick('high',at)
   assert.equal(near.geometry,raw)
   assert.ok(children.every(m=>!m.visible))
  }
  assert.equal(count,1)
 }
})

test('西門細節檔版號正確，磚及苔石只覆蓋指定外側',()=>{
 const doc=JSON.parse(asset('m/DryWestHD.json'))
 const bytes=asset('m/DryWestHD.bin')
 assert.equal(bytes.length,doc.buffers[0].byteLength)
 for(const file of ['m/DryWestHD.jpg','m/DryWestHD_n.jpg']){
  const buf=asset(file)
  assert.ok(html.includes(file+'?v='+versions[file].slice(0,10)))
  const sof=buf.indexOf(Buffer.from([255,192]))
  assert.ok(sof>0)
  assert.equal(buf.readUInt16BE(sof+5),2048)
  assert.equal(buf.readUInt16BE(sof+7),4096)
 }
 for(let i=0;i<5;i++){
  const p=doc.meshes.find(m=>m.name==='Detail'+i).primitives[0]
  const pos=doc.accessors[p.attributes.POSITION]
  // 頂排背緣退入牆芯。沿牆向只允許交錯磚在各段兩端各伸出半磚。
  const y=223+11/24
  assert.ok(y-pos.max[2]>=209+11/12+i*65/12-.92&&y-pos.min[2]<=209+11/12+(i+1)*65/12+.92)
  assert.ok(pos.max[0]<0&&pos.min[0]>=-1.98)
  const color=doc.accessors[p.attributes.COLOR_0],view=doc.bufferViews[color.bufferView]
  assert.equal(color.count,pos.count)
  assert.equal(color.componentType,5123)
  // Blender 匯出超過 1 的頂點色會繞回黑色，亮邊和砂漿不可出現死黑點。
  for(let i=0;i<color.count;i++){
   const at=(view.byteOffset||0)+(color.byteOffset||0)+i*(view.byteStride||8)
   for(const k of [0,2,4])assert.ok(bytes.readUInt16LE(at+k)>655)
  }
 }
})

test('已鋪設的旱牆每段內外都具備完整磚面，近模拆分不加面',()=>{
 const files=Function(html.slice(html.indexOf('const dryHD='),html.indexOf('const dryUpdates='))+';return dryHD')()
 for(const [key,file] of Object.entries(files)){
  const wall=key.slice(0,-1),group=Number(key.at(-1)),n=dryRuns[wall][group][2]
  const original=JSON.parse(asset('m/Dry'+wall+'.json'))
  const doc=JSON.parse(asset('m/Dry'+file+'HD.json'))
  assert.equal(asset('m/Dry'+file+'HD.bin').length,doc.buffers[0].byteLength)
  function count(g,name){
   const p=g.meshes.find(m=>m.name===name).primitives[0]
   for(const attr of ['NORMAL','POSITION','TEXCOORD_0','COLOR_0'])assert.ok(attr in p.attributes)
   return g.accessors[p.indices].count/3
  }
  const core='Strip'+group+'L0'
  let faces=count(doc,core)
  for(let i=0;i<2*n;i++){
   if(file==='South1'&&i===2){assert.ok(!doc.meshes.some(m=>m.name==='Detail2'));continue}
   const low=count(doc,'Base'+i)
   faces+=low
   assert.ok(count(doc,'Detail'+i)>low)
  }
  assert.equal(faces,count(original,core))
 }
})

test('全圖旱側牆塔共一組貼圖，逐段穿越與瞬移往返都不超過十五萬面',async()=>{
 const code=html.slice(html.indexOf('const dryHD='),html.indexOf('async function dryModels('))
 let now=0,loads=0,towers=0,peak=0,total=0
 const THREE={
  Mesh:class{constructor(g,m){Object.assign(this,{geometry:g,material:m,position:{},scale:{}})}},
  TextureLoader:class{async loadAsync(url){loads++;return {url}}}
 }
 const renderer={capabilities:{getMaxAnisotropy:()=>8}}
 const geometry=new Map()
 async function loadGLB(path){
  if(path==='m/DryTowerHD.json')towers++
  return {scene:{getObjectByName:name=>geometry.get(path).get(name)}}
 }
 function models(key){
  const path='m/Dry'+key+'.json'
  const doc=JSON.parse(asset(path))
  assert.equal(asset('m/Dry'+key+'.bin').length,doc.buffers[0].byteLength)
  const nodes=new Map()
  for(const mesh of doc.meshes){
   const p=mesh.primitives[0],count=doc.accessors[p.indices].count
   if(key==='TowerHD'&&mesh.name.startsWith('Detail')){
    const box=doc.accessors[p.attributes.POSITION]
    for(const a of [0,2])assert.ok(box.min[a]>=-4.48&&box.max[a]<=4.48)
   }
   nodes.set(mesh.name,{geometry:{attributes:{color:true,uv:true,_stone:p.attributes._STONE!==undefined},index:{count}}})
  }
  geometry.set(path,nodes)
  return nodes
 }
 const {dryHD,dryDetail,faces}=Function('THREE','renderer','loadGLB','performance',code+';return {dryHD,dryDetail,faces:()=>detailFaces}')(THREE,renderer,loadGLB,{now:()=>now})
 const items=[],path=[]
 function register(file,wall,i,args,vertical){
  const tower=wall==='Tower',modelsHD=models(file+'HD'),[x,y,n,l]=args
  const count=(m,key)=>m.get(key).geometry.index.count/3
  const orig=models(wall).get((tower?'Tower':'Strip')+i+'L0').geometry
  if(tower)assert.equal(count(modelsHD,'Base'+i)+count(modelsHD,'Strip'+i+'L0'),orig.index.count/3)
  total+=orig.index.count/3
  const near={geometry:orig,children:[],material:{map:{},normalScale:{set(){}},clone(){return {...this}}},add(...ms){this.children.push(...ms)}}
  items.push({tick:dryDetail(near,file,args,vertical,i),near,orig})
  for(let j=0;j<n;j++){
   const a=l*(j-(n-1)/2)
   for(const b of (tower?[-6,6]:[-6,-2.45,2.45,6]))path.push({x:x-600+(vertical?b:a),z:550-y-(vertical?a:b),y:5})
  }
 }
 for(const [wall,runs] of Object.entries(dryRuns))runs.forEach((args,i)=>register(dryHD[wall+i],wall,i,args,['West','East'].includes(wall)))
 towerGround.forEach(([x,y],i)=>register('Tower','Tower',i,[x,y,1,0],false))
 assert.ok(total<=50000)
 function tick(c,q='extreme',dt=16){
  now+=dt
  let count=0
  for(const {tick,near} of items){
   tick(q,c)
   for(const m of [near,...near.children])if(m===near||m.visible)count+=m.geometry.index.count/3
  }
  assert.equal(count,total+faces())
  for(const {near} of items)for(const m of near.children){
   if(m.visible&&m.name.includes('Detail')&&!m.name.startsWith('Tower')){
    assert.ok(!m.material.transparent)
    assert.ok(!near.children.find(b=>b.name===m.name.replace('Detail','Base')).visible)
   }
  }
  assert.ok(count<=150000)
  peak=Math.max(peak,count)
 }
 for(const c of path)tick(c)
 await new Promise(resolve=>setImmediate(resolve))
 assert.equal(loads,2)
 assert.equal(towers,1)
 assert.equal(items.reduce((n,o)=>n+o.near.children.length,0),80)
 const seen=new Set()
 for(const c of [...path,...path.slice().reverse()]){
  for(let step=0;step<23;step++)tick(c)
  for(const {near} of items)for(const m of near.children)if(m.visible&&m.name.includes('Detail'))seen.add(m.name)
 }
 assert.equal(seen.size,40)
 for(const q of ['low','mid','high'])for(const point of path){tick(point,q);assert.equal(faces(),0)}
 assert.equal(faces(),0)
 for(const {near,orig} of items)assert.equal(near.geometry,orig)
 console.log('旱側全圖原近模',total,'往返峰值',peak)
})

test('四面旱牆細分網格可還原原磚，逐像素混合，兩側磚列皆無透明圖層',()=>{
 for(const file of ['West','West1','East','North','South','South1']){
 const doc=JSON.parse(asset('m/Dry'+file+'HD.json')),bin=asset('m/Dry'+file+'HD.bin')
 const get=name=>doc.meshes.find(m=>m.name===name).primitives[0]
 for(const mesh of doc.meshes.filter(m=>m.name.startsWith('Detail'))){
  const i=mesh.name.slice(6)
  const hi=get('Detail'+i),lo=get('Base'+i)
  const tag=doc.accessors[hi.attributes._STONE],v=doc.bufferViews[tag.bufferView]
  assert.equal(tag.count,doc.accessors[hi.attributes.POSITION].count)
  assert.equal(tag.componentType,5126)
  const data=doc.accessors[hi.indices],iv=doc.bufferViews[data.bufferView]
  let stone=0
  for(let j=0;j<data.count;j++){
   const k=bin.readUInt16LE((iv.byteOffset||0)+(data.byteOffset||0)+j*2)
   const off=(v.byteOffset||0)+(tag.byteOffset||0)+k*(v.byteStride||12)
   assert.ok(Math.abs(bin.readFloatLE(off))<.032)
   assert.ok(bin.readFloatLE(off+4)>.5)
   if(bin.readFloatLE(off+8)===0)stone++
  }
  assert.equal(stone,doc.accessors[lo.indices].count*4)
 }
 }
 const fn=Function(html.slice(html.indexOf('function wallStone('),html.indexOf('function dryDetail('))+';return wallStone')()
 const mat={normalScale:{set(){}}},sh={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <map_fragment>\n#include <normal_fragment_maps>'}
 fn(mat,{},{},{value:1})
 mat.onBeforeCompile(sh)
 assert.match(sh.fragmentShader,/length\(vViewPosition\)/)
 assert.doesNotMatch(sh.fragmentShader,/discard|gl_FragCoord/)
})

test('三座旱側塔身只在超高與極致近景取原圖，遠離或降檔恢復原材質',async()=>{
 const code=html.slice(html.indexOf('function towerStone('),html.indexOf('async function towerModels(n=0)'))
 const raw={map:{encoding:3001},clone(){return {...this}}},im={material:raw}
 const urls=[],THREE={TextureLoader:class{async loadAsync(url){urls.push(url);return {}}}}
 const tick=Function('THREE','stoneAtlas','dryTowerSites',code+';return towerStone')(THREE,async()=>[{anisotropy:8},{}],towerGround)(im)
 const here={x:-115.4,y:6.72,z:295},away={x:32,y:5,z:256}
 for(const q of ['low','mid','high'])tick(q,here)
 tick('extreme',away)
 assert.equal(urls.length,0)
 tick('ultra',here)
 await new Promise(resolve=>setImmediate(resolve))
 for(const [x,y] of towerGround)for(const q of ['ultra','extreme']){
  const here={x:x-605.4,z:550-y,y:6.72}
  tick(q,here)
  assert.notEqual(im.material,raw)
  tick(q,away)
  assert.equal(im.material,raw)
  tick(q,here);tick('high',here)
  assert.equal(im.material,raw)
 }
 assert.deepEqual(urls,[0,1].map(i=>{
  const name='m/TW1n_'+i+'.jpg'
  return name+'?v='+versions[name].slice(0,10)
 }))
})

test('WL1 跨縫只接指定端，三級模型共圖，低中高沿用原材質',()=>{
 const data=asset('m/WL1Joint.jpg')
 const sof=data.indexOf(Buffer.from([255,192]))
 assert.ok(sof>0)
 assert.equal(data.readUInt16BE(sof+5),2048)
 assert.equal(data.readUInt16BE(sof+7),320)
 const code=html.slice(html.indexOf('function wallJoint('),html.indexOf('async function wallModels()'))
 const urls=[]
 const THREE={
  TextureLoader:class{load(url,ready){urls.push(url);ready();return {}}},
  Vector2:class{constructor(x,y){this.x=x;this.y=y}}
 }
 const setup=Function('THREE',code+';return wallJoint')(THREE)
 for(const side of [1,2,3])for(const level of ['WL1n','WL1','WL1f']){
  const loc=JSON.parse(read('m/'+level+'.json')).nodes[0]
  const raw={map:{encoding:3001},clone(){return {...this}}}
  const im={material:raw},tick=setup(im,{loc},side)
  for(const q of ['low','mid','high']){tick(q);assert.equal(im.material,raw)}
  if(side===1&&level==='WL1n')assert.equal(urls.length,0)
  for(const q of ['ultra','extreme']){
   tick(q)
   const sh={uniforms:{},vertexShader:'#include <begin_vertex>',fragmentShader:'#include <map_fragment>'}
   im.material.onBeforeCompile(sh)
   assert.equal(sh.uniforms.wallLocal.value,loc)
   assert.deepEqual(Object.values(sh.uniforms.wallEnds.value),[side&1,side>>1])
   assert.match(sh.fragmentShader,/texture2D\(wallBrick,patchUV\)/)
   for(const low of ['high','mid','low']){tick(low);assert.equal(im.material,raw)}
  }
 }
 assert.deepEqual(urls,['m/WL1Joint.jpg?v='+versions['m/WL1Joint.jpg'].slice(0,10)])
})

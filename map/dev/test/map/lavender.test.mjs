import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import test from 'node:test'
import assert from 'node:assert/strict'

const read=n=>readFileSync(new URL('../../../'+n,import.meta.url))
const html=read('index.html').toString()

const versions=JSON.parse(read('dev/render/model_versions.json'))
const siteCode=html.slice(html.indexOf('const lavenderRanges='),html.indexOf('function lavenderMaterial('))
const {lavenderSite,lavenderRanges}=Function('E','gridH',siteCode+';return {lavenderSite,lavenderRanges}')(
 (x,y,h)=>({x,y,h}),(x,y)=>.21*x-.09*y)

for(const species of ['Lavender','Marigold']){
const doc=JSON.parse(read('m/'+species+'.json')),bin=read('m/'+species+'.bin')
function vectors(mesh,key){
 const a=doc.accessors[mesh.primitives[0].attributes[key]],v=doc.bufferViews[a.bufferView]
 assert.equal(a.componentType,5126)
 return Array.from({length:a.count},(_,i)=>[0,4,8].map(j=>bin.readFloatLE((v.byteOffset||0)+(a.byteOffset||0)+i*(v.byteStride||12)+j)))
}

test(species+' 三種株形每層都保留筆色與收束點，最遠層完全收進根部',()=>{
 for(const f of ['m/'+species+'.json','m/'+species+'.bin','dev/render/model_versions.json']){
  const h=createHash('sha256').update(read(f)).digest('hex')
  if(f.startsWith('m/'))assert.equal(h.slice(0,16),versions[f])
  else assert.ok(html.includes(f+'?v='+h.slice(0,10)))
 }
 assert.equal(doc.meshes.length,9)
 for(let i=0;i<3;i++)for(let j=0;j<3;j++){
  const mesh=doc.meshes.find(m=>m.name===species+i+'L'+j)
  const p=vectors(mesh,'POSITION'),anchor=vectors(mesh,'_BUD')
  assert.equal(p.length,anchor.length)
  assert.ok('COLOR_0' in mesh.primitives[0].attributes)
  for(const [x,y,z] of [...p,...anchor])assert.ok(Math.hypot(x,z)+.133<=.6&&Number.isFinite(y))
  if(!j){
   assert.ok(anchor.every(v=>v.every(c=>c===0)))
   assert.ok(p.filter(v=>v[1]<-.09).length>=24)
  }
 }
})

}

test('窄花圃轉向與坡地仍留出最大偏移量，三款輪替',()=>{
 for(const hw of [.4,.55])for(const rot of [0,.55,Math.PI/2,Math.PI]){
  const e={cx:522,cy:219,rot,hw,hl:hw===.4?.94:2.2}
  const c=Math.cos(rot),s=Math.sin(rot)
  for(let i=0;i<18;i++){
   const a=(i%2?1:-1)*(e.hl-.17),b=(i%3?1:-1)*.61*hw
   const plant=lavenderSite(e,e.cx+a*c+b*s,e.cy+a*s-b*c,.51,i,1,i)
   const {x,y,h}=plant.pos,dx=x-e.cx,dy=y-e.cy
   assert.equal(plant.variant,i%3)
   assert.ok(Math.abs(dx*c+dy*s)+plant.width*.6<=e.hl+1e-7)
   assert.ok(Math.abs(dx*s-dy*c)+plant.width*.6<=hw+1e-7)
   assert.ok(h<=.21*x-.09*y)
  }
 }
})

test('五檔距離每層錯開，收束後才剔除，風力和角色距離共同控制位移',()=>{
 assert.deepEqual(Object.keys(lavenderRanges),['low','mid','high','ultra','extreme'])
 for(const [outer,mid,near] of Object.values(lavenderRanges)){
  assert.ok(outer*.68>mid&&mid*.68>near)
 }
 const src=html.slice(html.indexOf('function lavenderMaterial('),html.indexOf('function buildPlants('))
 assert.match(src,/mix\(_bud,transformed,fade\)/)
 assert.match(src,/a.dist<ranges\[layer\]/)
 assert.match(src,/root.xz-lavPlayer.xy/)
 assert.match(src,/min\(\.133,length\(bend\)\)/)
 assert.doesNotMatch(src,/discard|gl_FragCoord/)
})

test('批次空載後走近，實例顏色容量完整，往返五檔不殘留',async()=>{
 const THREE=await import('three')
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera()
 const old={material:{map:{dispose(){}},dispose(){}}},plants={meshes:[old]}
 const src=html.slice(html.indexOf('const lavenderRanges='),html.indexOf('function buildPlants('))
 const api=Function('THREE','scene','camera','PLANTS','loadGLB','UVT','CVP','WX',
  "let QN='high';"+src+";return {plantFlowers,set:q=>QN=q}")(THREE,scene,camera,plants,async()=>({
   scene:{getObjectByName:()=>({geometry:{attributes:{_bud:{},color:{}}}})}
  }),{value:0},{value:new THREE.Vector3()},null)
 const sites=Array.from({length:18},(_,i)=>({
  pos:new THREE.Vector3(i*.1,0,0),variant:i%3,width:.45,h:.46,angle:i,br:.97
 }))
 camera.position.z=100
 await api.plantFlowers(plants,sites,old)
 const other={...old}
 plants.meshes.push(other)
 await api.plantFlowers(plants,sites.map(a=>({...a})),other,'Marigold')
 assert.equal(scene.children.length,18)
 assert.equal(plants.meshes.length,0)
 for(const q of Object.keys(lavenderRanges)){
  api.set(q)
  for(const z of [0,100,0]){
   camera.position.z=z;plants.lavender();plants.marigold()
   for(const mesh of scene.children){
    const active=z===0&&(q!=='low'||!mesh.name.endsWith('L2'))
    assert.equal(mesh.visible,active)
    assert.equal(mesh.count,active?6:0)
    assert.equal(mesh.instanceColor.count,6)
    if(active)assert.ok(mesh.instanceColor.array.every(x=>x>.5))
   }
  }
 }
})

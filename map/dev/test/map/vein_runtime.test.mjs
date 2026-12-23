import * as mining from '../../game/mining.mjs'
import {readFileSync} from 'node:fs'
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
function cut(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+1);check(i>=0&&j>i,a);return html.slice(i,j)}
const names=['VN1n','VN1','VN1f','VN1on','VN1o','VN1of']
const modelSource=cut('async function veinModels(', '// 礦鎬（')+cut('function veinShow(', 'function mineTick(')
function fixture(fault=-1){
 const materials=[],files=[],live=new Set(),events=[]
 class Node{
  children=[];visible=true;position={x:0,y:0,z:0};scale={x:1,setScalar(x){this.x=x},copy(s){this.x=s.x}}
  matrix={copy(){}};matrixWorld={clone(){return this}}
  add(o){this.children.push(o);o.parent=this}
  remove(o){this.children=this.children.filter(q=>q!==o)}
  addLevel(m){this.add(m)}
  updateMatrixWorld(){}
  traverse(f){f(this);this.children.forEach(m=>m.traverse(f))}
 }
 class Vec{constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z})}applyMatrix4(){return this}distanceTo(b){return Math.hypot(this.x-b.x,this.y-b.y,this.z-b.z)}}
 class Mesh extends Node{constructor(g,m){super();this.geometry=g;this.material=m;this.isMesh=true}}
 const THREE={Group:Node,Mesh,LOD:Node,Vector3:Vec,LinearEncoding:3000,MeshPhongMaterial:class{
  constructor(p){Object.assign(this,p);this.normalScale={set(x,y){Object.assign(this,{x,y})}};this.color={setRGB(){this.tinted=true}};materials.push(this)}
  dispose(){this.disposed=true}
 }}
 const scene={add(o){live.add(o);if(o.index===fault)throw Error('attach')},remove(o){live.delete(o)}}
 const VEINV=Array.from({length:7},(_,i)=>{
  const site=new Node(),ore=new Node(),root=new Node();root.add(ore);live.add(root);site.index=i
  const fallback=new Mesh({dispose(){events.push('geo'+i)}},{dispose(){events.push('shared')}})
  root.add(fallback);ore.add(new Mesh(fallback.geometry,fallback.material))
  return {v:{id:i},root,ore,site,grow:1,ready:true}
 })
 const asset=async file=>({ok:true,json:async()=>({images:[{uri:'VN1_0.jpg'},{uri:'VN1_n.jpg'}],textures:[{source:0},{source:1}],materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}},normalTexture:{index:1}}]})})
 const parseModel=async(doc,path)=>{
  const [map,normalMap]=doc.images;
  if(fault===-2&&map.uri==='VN1of_0.jpg')throw Error('bin missing');files.push([map.uri,normalMap.uri])
  const m=new Mesh({boundingBox:{getCenter(v){v.y=.375;return v}},computeBoundingBox(){},dispose(){}},{map,normalMap});return {scene:m}
 }
 const loadGLB=async file=>parseModel(await (await asset(file)).json(),'m/')
 const env={THREE,VEINV,scene,asset,parseModel,loadGLB,gate:f=>f(),weatherFX:null,console:{log(...a){events.push(a)}},camera:{position:new Vec()},SS:(a,b,x)=>x*x*(3-2*x)}
 const run=new Function(...Object.keys(env),modelSource+';return Object.assign(veinModels,{step:typeof veinView==="function"?veinView:null})')(...Object.values(env))
 return {run,VEINV,live,files,materials,events,Mesh,Node,env}
}
const f=fixture()
await f.run()
check(f.materials.length===6,'one material per asset')
for(const [i,k] of names.entries()){
 const m=f.materials.find(q=>q.map.uri===k+'_0.jpg')
 check(m&&m.normalMap.uri===k+'_n.jpg'&&!m.vertexColors&&!m.color.tinted,'maps '+k)
 check(m.normalScale.x===1&&m.normalScale.y===1,'normal '+k)
 let uses=0
 for(const o of f.VEINV)o.site.traverse(n=>{if(n.material===m)uses++})
 check(uses===7,'share '+k)
}
// 驗證每節八角在傾斜、旋轉和非整數縮放後仍被盒子包含。
const collision=cut('// VN1 每顆大石頭','async function veinModels(')
const grid=new Map()
const col=new Function('COLS','CELL','PR',cut('function addCol(c)','function colCircle(')+collision+
 ';return {veinBounds,veinOreCollision,VEIN_BOX,ORE_BOX}')(grid,8,.35)
check(col.VEIN_BOX.length===9&&col.ORE_BOX.length,'box table')
for(const angle of [-1.23,.68])for(const lean of [-.5,.4]){
 const c=Math.cos(angle),s=Math.sin(angle),a=Math.cos(lean),b=Math.sin(lean)
 const transform=(x,y,z)=>[8+.92*(c*x+s*(z*a+y*b)),16+.92*(s*x-c*(z*a+y*b)),4+.92*(a*y-b*z)]
 const site={matrixWorld:{elements:[.92*c,0,-.92*s,0,.92*s*b,.92*a,.92*c*b,0,.92*s*a,-.92*b,.92*c*a,0,8-600,4,550-16,1]}}
 const boxes=col.veinBounds(site,angle,[[-1,-1,-.7,1,1,.7]])
 check(boxes.length===2,'tall split')
 for(const [i,box] of boxes.entries())for(const x of [-1,1])for(const y of [i-1,i])for(const z of [-.7,.7]){
  const [X,Y,h]=transform(x,y,z),dx=X-box.x,dy=Y-box.y
  check(Math.abs(dx*c+dy*s)<=box.hl+1e-6&&Math.abs(dy*c-dx*s)<=box.hw+1e-6&&h>=box.bot-1e-6&&h<=box.top+1e-6,'corner escaped')
 }
 const o={oreBoxes:boxes}
 col.veinOreCollision(o,true);col.veinOreCollision(o,true)
 check(grid.size===4&&[...grid.values()].every(a=>a.length===2),'registered once')
 col.veinOreCollision(o,false);check([...grid.values()].every(a=>!a.length),'empty collision')
 col.veinOreCollision(o,true);check([...grid.values()].every(a=>a.length===2),'regrow collision')
 col.veinOreCollision(o,false)
}

const show=new Function('SS',cut('function veinShow(', 'function mineTick(')+';return veinShow')(f.env.SS)
const swap=fixture()
const node=swap.VEINV[0]
node.grow=0
show(node,0,true)
check(node.ore.visible&&Math.abs(node.ore.scale.x-.2)<1e-8,'20% at start')
show(node,.125,true)
const first=node.ore.scale.x
check(Math.abs(first-.325)<1e-6,'quarter growth')
node.ore.scale.x=.999
await swap.run()
check(node.root===node.site&&Math.abs(node.ore.scale.x-first)<1e-6,'replacement must use grow')
show(node,.125,true);check(Math.abs(node.ore.scale.x-.6)<1e-6,'half growth')
show(node,.25,true);check(node.grow===1&&node.ore.scale.x===1,'full growth')
show(node,0,false);check(node.grow===0&&!node.ore.visible,'harvest')

const view=f.run.step,firstSite=f.VEINV[0]
check(typeof view==='function'&&firstSite.view.center.y===.375,'rock center')
const {rock,iron}=firstSite.view
function frame(d,level,shadow){
 f.env.camera.position.x=d;f.env.camera.position.y=.375
 view(firstSite)
 for(const meshes of [rock,iron]){
  check(meshes.filter(m=>m.visible).length===1&&meshes[level].visible,'paired LOD '+d)
  check(meshes[level].castShadow===shadow,'shadow '+d)
 }
}
frame(18.5,0,true);frame(19.5,1,true);frame(17,1,true);frame(16.5,0,true)
frame(40,1,true);frame(48,1,false);frame(51,1,false);frame(52,2,false)
frame(45,2,false);frame(44,1,false);frame(38,1,true)
frame(80,1,false);frame(80,2,false)
frame(9,0,false);frame(9,0,true)

check(f.events.filter(e=>typeof e==='string').length===7&&!f.events.includes('shared'),'release unique geometry only')
for(const index of [-2,0,3,6]){
 const partial=fixture(index),original=[...partial.live]
 await partial.run()
 check(partial.live.size===7&&original.every(o=>partial.live.has(o)),'partial scene '+index)
 check(partial.VEINV.every((o,i)=>o.root===original[i]&&!o.view&&!o.site.children.length),'rollback '+index)
 check(!partial.events.some(e=>typeof e==='string'),'fallback geometry released')
}

// 使用正式採礦規則，模擬容量不足和唯讀分頁靜默略過寫入。
const init=cut('async function mineInit(', 'MINEM.VEINS.forEach').split('MINE=').at(-1)
const makeSession=new Function('MINEM','progressStore','cid','toast',
 (html.includes('function mineSession(')?cut('function mineSession(', 'async function mineInit('):'')+'return '+init)
const finish=new Function('MINE','o','INV','toast',`
 const v=o.v,MINEM={ORE:'ore_iron'},mineStop=()=>{},SHOP=null,dmgNum=()=>{},rca=()=>true,gridH=()=>0,E=()=>{},veinOreCollision=(o,b)=>o.active=b,veinShow=o=>o.ore.visible=false
 `+cut("mineStop('');const n=MINE.take", '// 敲礦動作：').trim().slice(0,-1))
for(const mode of ['throw','silent']){
 let fail=true,value=JSON.stringify({H1:Date.now()+80000}),awards=0
 const notices=[],toast=t=>notices.push(t)
 const store={getItem:()=>value,setItem(k,x){if(!fail)value=x;else if(mode==='throw')throw Error('quota')}}
 const M=makeSession(mining,store,'hero',toast)
 const o={v:{id:'L1'},ore:{visible:true},active:true},inv={gain(){awards++;return []}}
 finish(M,o,inv,toast)
 check(M.ready('L1')&&!M.ready('H1')&&o.active&&o.ore.visible&&!awards&&notices.length===1,'failed write '+mode)
 fail=false;finish(M,o,inv,toast)
 check(!M.ready('L1')&&!M.ready('H1')&&!o.active&&!o.ore.visible&&awards===1&&JSON.parse(value).L1,'retry')
 finish(M,o,inv,toast);check(awards===1,'duplicate ore')
}

import {readFileSync} from 'node:fs'
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
function cut(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+1);check(i>=0&&j>i,a);return html.slice(i,j)}
const names=['VN1n','VN1','VN1f','VN1on','VN1o','VN1of']
const modelSource=cut('async function veinModels(', '// 礦鎬（')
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
  return {v:{id:i},root,ore,site,grow:1,ready:true}
 })
 const asset=async file=>({ok:true,json:async()=>({images:[{uri:'VN1_0.jpg'},{uri:'VN1_n.jpg'}],textures:[{source:0},{source:1}],materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0}},normalTexture:{index:1}}]})})
 const parseModel=async(doc,path)=>{
  const [map,normalMap]=doc.images;files.push([map.uri,normalMap.uri])
  const m=new Mesh({dispose(){}},{map,normalMap});return {scene:m}
 }
 const loadGLB=async file=>parseModel(await (await asset(file)).json(),'m/')
 const env={THREE,VEINV,scene,asset,parseModel,loadGLB,gate:f=>f(),weatherFX:null,console:{log(...a){events.push(a)}},camera:{position:new Vec()},SS:(a,b,x)=>x*x*(3-2*x)}
 const run=new Function(...Object.keys(env),modelSource+';return veinModels')(...Object.values(env))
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

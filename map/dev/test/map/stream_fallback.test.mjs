import {readFileSync} from 'node:fs'
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
function cut(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+1);check(i>=0&&j>i,a);return html.slice(i,j)}
const body=[
 cut('function planSite(', '// 出生點 60 m'),
 cut('function siteDistance(', 'async function primeBuildings'),
 cut('async function streamBuildings(', 'async function modelText'),
 cut('function mdl(', '// 地圖其他東西'),
 cut('function placeM(', '// 同一模型大量'),
].join('\n')
const run=new Function('parseLevel',body+`
const console={log(){}},plans=new Map(),headers=new Map(),MREG={},P={X:0,Y:0},gate=f=>f(),modelText=()=> '{}',toPhong=x=>x,setTimeout=f=>f()
const modelPins=()=>{};let mBytes=0;const LAZY={},modelLevels=[],PROPXY=[],FOOT=[],detail=null,scene={add(){}},applyModelLevels=()=>{},E=()=>{},gridH=()=>-10
class Group{
 constructor(){this.children=[];this.position={set(){},copy(){}};this.scale={set(){}};this.rotation={};this.levels=[]}
 add(o){this.children.push(o)}
 addLevel(object){this.levels.push({object})}
 clear(){this.children=[]}
 clone(){return new Group()}
}
const THREE={Group,LOD:Group,Vector3:Group}
const make=n=>{const t={userData:{bb:{getSize:()=>({x:1,y:1,z:1}),min:{x:0,y:0,z:0},max:{x:1,y:1,z:1}}},stream:{n,far:n.endsWith('f'),sites:[],slots:[]}};plans.set(n,Promise.resolve(t));return t}
const mid=make('LOG1'),far=make('LOG1f'),fallback={visible:true}
const {root}=placeM(mid,{X:0,Y:0,y:1,s:1,fallback,lod:[[{lazy:'LOG1n',mid,d:38},0],[mid,38],[far,110]]})
return {fallback,slot:LAZY.LOG1n.slots[0],levels:root.children[0].levels,MREG,Group,start:async()=>{const next=await streamBuildings(()=>{});await next()}}
`)
for(const fails of [Infinity,1,0]){
 let calls=0
 const r=run(async file=>{if(file.includes('LOG1f')||++calls<=fails)throw Error('bin missing');return {scene:new r.Group()}})
 check(r.fallback.visible,'pending')
 await r.start()
 check(!r.MREG.LOG1f,'rejected promise cached')
 check(calls===Math.min(3,fails+1),'retry budget')
 check(r.fallback.visible===(fails===Infinity),'fallback visibility')
 if(fails===Infinity){
  const sl=r.slot
  sl.g.clear();sl.g.add(sl.mk(new r.Group()))
  check(!r.fallback.visible&&r.levels.slice(1).every(l=>l.object.children.length),'near only')
  sl.restore();check(r.fallback.visible,'eviction')
 }
}
for(const m of html.matchAll(/<script>([^]*?)<\/script>/g))new Function(m[1])
const fallbacks=new Function(`
class Item{
 children=[]; position={copy(){},set(){}}; scale={set(){}}; rotation={set(){}}
 add(m){this.children.push(m)}
}
const THREE={Group:Item,Mesh:Item,CylinderGeometry:Item,BoxGeometry:Item}
const mats={},PLACE=[],WALK=[],scene=new Item(),sh=x=>x,L=(a,b,t)=>a+(b-a)*t
const E=()=>{},colBox=()=>{},colCircle=()=>{},boardwalk=()=>{},gridH=()=>0
`+cut('const LOGS=[','function logGround(')+cut('for(const g of LOGS){const S=', '// 潮位柱、觀測台')+';return PLACE')()
check(fallbacks.filter(p=>p.k==='LOG1'&&p.g?.children.length>=7).length===2,'missing stumps')
check(fallbacks.find(p=>p.k==='D95').g.children.length===18,'wreck sections')

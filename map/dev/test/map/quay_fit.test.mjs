import {readFileSync} from 'node:fs'
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const start=html.indexOf('const QUAY_BASES=')
check(start>=0,'missing quay foundations')
const source=html.slice(start,html.indexOf('// 12-13 城牆角塔模型',start))
check(!/colBox\(|addCol\(|WALK\.push/.test(source),'visual replacement only')
check(html.includes('Promise.allSettled([wallModels(),towerModels()]).then(quayModels)'),'wait for both foundations')
check(html.includes('quayBase(box(X,Y,mg')&&html.includes('quayBase(box(x,y,mg'),'both boxes registered')
class Mat {compose(p,q,s){Object.assign(this,{p,q,s});return this}clone(){return this}setFromAxisAngle(_,a){this.a=a;return this}}
class Im {constructor(g,m,n){this.geometry=g;this.material=m;this.n=n;this.userData={}}dispose(){this.dead=true}}
const THREE={Matrix4:Mat,Quaternion:Mat,Vector3:class{constructor(x,y,z){Object.assign(this,{x,y,z})}},InstancedMesh:Im}
async function run(error){
 const scene=new Set(),BRM=[],files=new Set(),old=[],shared={map:{},normalMap:{},dispose(){throw Error('shared resource')}},meshes=[]
 const E=(x,y,h)=>[x,y,h]
 const loadGLB=async f=>{
  files.add(f)
  if(error==='file'&&f==='m/QW2m.json')throw Error('missing')
  const obj={isMesh:true,geometry:{},material:error==='texture'&&f==='m/QW1.json'?{}:shared,matrixWorld:new Mat()}
  return {scene:{traverse(cb){cb(obj)},updateMatrixWorld(){}}}
 }
 const api=Function('THREE','scene','BRM','E','loadGLB','wallLOD','WALLM','TOWERM','console',source+';return {quayBase,quayModels,quayPlan,QUAY_BASES}')(
 THREE,{add(o){meshes.push(o);scene.add(o);if(error==='add'&&meshes.length===6)throw Error('mount')},remove:o=>scene.delete(o)},BRM,E,loadGLB,()=>{if(error==='lod')throw Error('lod')},{},{},{warn(){}})
 const add=(x,y,l,t=false,w=true)=>{
  const b={geometry:shared,material:shared,userData:{}}
  scene.add(b);if(w)old.push(b)
  api.quayBase(b,w,x,y,t?6.12:6.11,-3.1,l,Math.PI/2,t)
  return b
 }
 for(let i=0;i<9;i++)add(632,172+(i+.5)*48/9,48/9)
 add(632,172,8.96,true)
 const dry=add(632,310,5,false,false)
 check(old.every(o=>o.userData.quay),'protect against mergeStatic')
 const plan=api.quayPlan(api.QUAY_BASES)
 const walls=plan.filter(p=>p.key.startsWith('QW1')).sort((a,b)=>a.Y-b.Y)
 let end=176.25
 for(const p of walls){
  check(Math.abs(p.Y-p.length/2-end)<1e-5,'joint gap or overlap')
  check(p.length>4&&p.length<7&&p.bottom<=-3.1+1e-6,'scale & bed')
  end+=p.length
 }
 check(Math.abs(end-220)<1e-5,'dock entrance')
 await api.quayModels()
 check(scene.has(dry),'dry changed')
 if(error){
  check(!BRM.length&&old.every(o=>scene.has(o))&&scene.size===old.length+1,'atomic fallback '+error)
  check(meshes.every(m=>m.dead),'release failed instances')
 }else{
  check(files.size===13&&BRM.length===5&&BRM.every(g=>g.ims.length===3),'three levels')
  check(!old.some(o=>scene.has(o))&&!api.QUAY_BASES.length&&scene.size===16,'release fallback')
 }
}
for(const err of ['file','texture','add','lod',null])await run(err)

// 用遊戲高度場與兩座鄰接橋的整坡重算城周。三種進場潮位必須選到同一批基座。
function section(a,b){
 const i=html.indexOf(a),j=html.indexOf(b,i+1)
 check(i>=0&&j>i,a)
 return html.slice(i,j)
}
const terrain=[
 section('const SS=(a,b,x)','function plen('),section('const noise=(x,y)','const E=(X,Y'),
 section('const CLIFF=[[','const REG=['),section('const RIV=[','const LAMPS=['),
 section('const STELE=[[','\n'),section('const CP=[[',';\n')+';',
 section('function edgeEm(','const gk=(X,Y)'),section('const bridgePlans=[]','// 法倫谷兩根巨倒木'),
 section('function gradeBanks(','function bridge(ax,ay'),source,
 `for(let j=40;j<145;j++)for(let i=175;i<286;i++)G[j*NX+i]=H(i*R,j*R)
 planBridge(626,262,692,262,7,1.2);planBridge(540,130,540,172,6,1.5)
 for(const b of bridgePlans)gradeBanks(...b)`,
 `const seg=(x,y,X,Y)=>{const n=Math.round(Math.hypot(X-x,Y-y)/5.5);for(let i=0;i<n;i++)sample(x+(X-x)*(i+.5)/n,y+(Y-y)*(i+.5)/n,Math.hypot(X-x,Y-y)/n,Math.atan2(Y-y,X-x))},tower=(x,y)=>sample(x,y,8.96,0,true);
const rows=[];
function sample(x,y,l,a,t=false){
 let min=Infinity,levels=[],sea=Infinity
 for(let j=-4;j<=4;j++)for(let k=-4;k<=4;k+=t?1:4){
 let u=j*l/8,v=k*(t?4.48:1.4)/4,X=x+Math.cos(a)*u-Math.sin(a)*v,Y=y+Math.sin(a)*u+Math.cos(a)*v,h=gridH(X,Y);
 min=Math.min(min,h);tide=entry;let z=waterAt(X,Y);if(quayWet(X,Y,h)){levels.push(z);sea=Math.min(sea,h-z)}
 }
 rows.push({x,y,l,a,t,b:min-.6,z:levels.length?[Math.min(...levels),Math.max(...levels)]:[],sea})
}
`,
 section('seg(490,172,532','for(const b of TOWN)if(b.w)'),
 'return rows'
].join('\n')
for(const entry of ['low','mid','high']){
 const rows=Function('entry',terrain)(entry)
 const wet=rows.filter(r=>r.z.length)
 check(rows.length===103&&wet.length===35&&wet.filter(r=>r.t).length===6,entry+' survey')
 const p=Function(source+';return quayPlan')()(wet.map(({x:X,y:Y,l:length,b:bottom,t:tower,a})=>({X,Y,length,bottom,tower,a,top:tower?6.12:6.11})))
 check(p.length===34&&p.filter(o=>o.key==='QW3').length===2&&p.filter(o=>o.key==='QW4').length===2,'fixtures')
 for(const o of p.filter(o=>o.key.startsWith('QW1'))){
  check(Math.abs(o.length-5.5)<.13,'stone distortion')
  if(o.X===632)check(o.Y+o.length/2<=220.00001||o.Y-o.length/2>=235.99999,'dock gap')
 }
}

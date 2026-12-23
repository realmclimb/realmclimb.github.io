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
 const scene=new Set(),BRM=[],files=new Set(),old=[],shared={map:{},normalMap:{},dispose(){throw Error('shared resource')}},meshes=[],freed=[]
 const E=(x,y,h)=>[x,y,h]
 const loadGLB=async f=>{
  files.add(f)
  if(error==='file'&&f==='m/QW2m.json')throw Error('missing')
  const obj={isMesh:true,geometry:{},material:error==='texture'&&f==='m/QW1m.json'?{}:shared,matrixWorld:new Mat()}
  return {scene:{traverse(cb){cb(obj)},updateMatrixWorld(){}}}
 }
 const api=Function('waterAt','gridH','TIDE','tide','nearFetch','THREE','scene','BRM','E','loadGLB','wallLOD','WALLM','TOWERM','console',source+';return {quayBase,quayModels,quayPlan,QUAY_BASES,quayStream,quayLevel,nearFetch}')(x=>x>632?0:-1e9,()=>-2,{high:.8,low:-1},'low',async k=>{files.add(k);return {g:{dispose(){}},loc:new Mat(),mat:{dispose(){},map:{dispose(){freed.push(k)}},normalMap:{dispose(){freed.push(k)}}}}},
 THREE,{add(o){meshes.push(o);scene.add(o);if(error==='add'&&meshes.length===6)throw Error('mount')},remove:o=>scene.delete(o)},BRM,E,loadGLB,()=>{if(error==='lod')throw Error('lod')},{},{},{warn(){}})
 const add=(x,y,l,t=false,w=true)=>{
  const b={scale:{z:t?8.96:2.9},geometry:shared,material:shared,userData:{}}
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
  check(p.sx>=.98&&p.sx<=1.03&&p.sy===1&&Math.abs(p.bottom+3.14)<1e-6,'scale & bed')
  end+=p.length
 }
 check(Math.abs(end-220)<1e-5,'dock entrance')
 await api.quayModels()
 check(scene.has(dry),'dry changed')
 if(error){
  check(!BRM.length&&old.every(o=>scene.has(o))&&scene.size===old.length+1,'atomic fallback '+error)
  check(meshes.every(m=>m.dead),'release failed instances')
  check(old[0].scale.z===2.9,'core rollback')
 }else{
  check(files.size===8&&BRM.length===5&&BRM.every(g=>g.ims.length===3),'three levels')
  check(old.slice(0,-1).every(o=>scene.has(o)&&o.scale.z===2)&&!scene.has(old.at(-1))&&!api.QUAY_BASES.length&&scene.size===20,'release fallback')
  const W=BRM.find(w=>w.quay==='QW2')
  const tick=(d,q)=>api.quayStream(W,632+d,172,6.12-9.25/2,q,api.nearFetch)
  for(const q of ['low','mid'])await tick(1,q)
  await tick(25.01,'extreme')
  check(files.size===8&&!W.ims[0],'eager load')
  for(const q of ['high','ultra','extreme']){
   await tick(25,q)
   check(W.ims[0]&&api.quayLevel(W,W.segs[0],25,q)===0,'near missing '+q)
   await tick(25.01,q)
   check(api.quayLevel(W,W.segs[0],25.01,q)===1,'near drawn after exit')
   await tick(60,q);check(W.ims[0],'early release')
   await tick(60.01,q);check(!W.ims[0],'late release')
  }
  check(freed.length===6,'dispose both textures once')
  const flight=tick(5,'high')
  await tick(80,'high');await flight
  check(!W.ims[0]&&freed.length===8,'late response')
  await tick(1,'extreme');await tick(1,'mid')
  check(!W.ims[0]&&freed.length===10,'downgrade')
  await api.quayStream(W,632,172,1,'high',async()=>{throw Error('near failed')})
  check(!W.ims[0]&&scene.has(W.ims[1])&&W.retry>Date.now(),'missing near retains mid')
  check(BRM.every(g=>g.segs.every(s=>s.M.s.y===1)),'vertical stretch')
  const raw=section('function wallLOD(force','let A13R=')
  const draw=Function('BRM','quayLevel',`
   const WLD={},sun={target:{position:{}},shadow:{}},WALLM=null,TOWERM=null,QN='high',WLC=[]
   const camera={position:{x:32,z:378,distanceTo:()=>1},getWorldDirection(){},projectionMatrix:{elements:[]},updateMatrixWorld(){}}
   const WLF={setFromProjectionMatrix(){}},WLM={multiplyMatrices(){}},WLT=WLM
   const WLY={copy(){return this},normalize(){},crossVectors(){return this}},WLX=WLY,WLV=WLY,SUNDIR={},WLUP={}
   `+raw+';return ()=>wallLOD(true,true)')([W],api.quayLevel)
  W.segs[0].r=10
  for(const im of W.ims.slice(1)){im.geometry.boundingSphere={};im.instanceMatrix={};im.setMatrixAt=()=>{}}
  draw()
  check(W.ims[1].count===1&&W.ims[2].count===0,'first frame with no near')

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
 'return {rows,quayPlan}'
].join('\n')
for(const entry of ['low','mid','high']){
 const {rows,quayPlan}=Function('entry',terrain)(entry)
 const wet=rows.filter(r=>r.z.length)
 check(rows.length===103&&wet.length===35&&wet.filter(r=>r.t).length===6,entry+' survey')
 const p=quayPlan(wet.map(({x:X,y:Y,l:length,b:bottom,t:tower,a})=>({X,Y,length,bottom,tower,a,top:tower?6.12:6.11})))
 check(p.length===34&&p.filter(o=>o.key==='QW3').length===2&&p.filter(o=>o.key==='QW4').length===2,'fixtures')
 for(const o of p.filter(o=>o.key.startsWith('QW1'))){
  check(o.sx>=.98&&o.sx<=1.03&&o.sy===1,'stone distortion')
  const n=[Math.round(Math.sin(o.a)),Math.round(-Math.cos(o.a))]
  const expect=o.X===632?[1,0]:o.X===490?[o.Y<193?1:-1,0]:[0,o.X<505?1:-1]
  check(n.join()===expect.join(),'water side '+entry+' '+o.X+','+o.Y)
  check(Math.abs(o.top-5.1-1.01)<1e-6,'salt line')
  if(o.X===632)check(o.Y+o.length/2<=220.00001||o.Y-o.length/2>=235.99999,'dock gap')
 }
}

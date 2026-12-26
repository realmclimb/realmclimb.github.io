import {readFileSync} from 'node:fs'
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const mirror=readFileSync(new URL('../../render/river_mirror.mjs',import.meta.url),'utf8')
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
const start=html.indexOf('const QUAY_BASES=')
check(start>=0,'missing quay foundations')
const source=html.slice(start,html.indexOf('// 12-13 城牆角塔模型',start))
check(!/colBox\(|addCol\(|WALK\.push/.test(source),'visual replacement only')
check(/allSettled\(\[wallModels\(\),towerModels\(\)\]\)\.then\(\(\)=>\{const dry=dryTowerModels\(\);return entryWest\(\)\?Promise\.all\(\[dry,WALLM\?\.dryReady,quayModels\(afterReveal\)\]\):quayModels/.test(html),'wait for both foundations')
check(html.includes('quayBase(base,wet,X,Y,wy-.09,mg')&&html.includes('quayBase(base,wet,x,y,wy-.08,mg'),'both boxes registered')
class Mat {compose(p,q,s){Object.assign(this,{p,q,s});return this}clone(){return this}setFromAxisAngle(_,a){this.a=a;return this}}
class Im {constructor(g,m,n){this.geometry=g;this.material=m;this.n=n;this.userData={}}dispose(){this.dead=true}}
class Attr {constructor(a,n){this.array=a;this.itemSize=n}setXYZW(i,...v){this.array.set(v,4*i)}}
class Grid {
 constructor(){
  const points=[]
  for(let i=0;i<6;i++)for(let j=0;j<6;j++)points.push([i/5-.5,j/5-.5,.5])
  this.attributes={position:{count:36,getX:i=>points[i][0],getY:i=>points[i][1],getZ:i=>points[i][2],setXYZ:(i,...v)=>points[i]=v}}
  this.points=points
 }
 computeVertexNormals(){}
 dispose(){}
}
class Depth {constructor(opts){Object.assign(this,opts)}dispose(){}}
const THREE={BoxGeometry:Grid,InstancedBufferAttribute:Attr,MeshDepthMaterial:Depth,Matrix4:Mat,Quaternion:Mat,Vector3:class{constructor(x,y,z){Object.assign(this,{x,y,z})}},InstancedMesh:Im}
async function run(error){
 const scene=new Set(),BRM=[],files=new Set(),old=[],shared={map:{},normalMap:{},dispose(){throw Error('shared resource')}},meshes=[],freed=[]
 const E=(x,y,h)=>[x,y,h]
 const loadGLB=async f=>{
  files.add(f)
  if(error==='file'&&f==='m/QW2m.json')throw Error('missing')
  const obj={isMesh:true,geometry:{setAttribute(k,v){this[k]=v}},material:error==='texture'&&f==='m/QW1m.json'?{}:{...shared},matrixWorld:new Mat()}
  return {scene:{traverse(cb){cb(obj)},updateMatrixWorld(){}}}
 }
 const api=Function('waterAt','gridH','TIDE','tide','nearFetch','THREE','scene','BRM','E','loadGLB','wallLOD','WALLM','TOWERM','console',source+';return {quayBase,quayModels,quayPlan,QUAY_BASES,quayStream,quayLevel,nearFetch}')(x=>x>632?0:-1e9,()=>-2,{high:.8,low:-1},'low',async k=>{files.add(k);return {g:{setAttribute(k,v){this[k]=v},dispose(){}},loc:new Mat(),mat:{dispose(){},map:{dispose(){freed.push(k)}},normalMap:{dispose(){freed.push(k)}}}}},
 THREE,{add(o){meshes.push(o);scene.add(o);if(error==='add'&&meshes.length===6)throw Error('mount')},remove:o=>scene.delete(o)},BRM,E,loadGLB,()=>{if(error==='lod')throw Error('lod')},{},{},{warn(){}})
 const add=(x,y,l,t=false,w=true)=>{
  const b={scale:{z:t?8.96:2.9},geometry:shared,material:shared,userData:{}}
  scene.add(b);if(w)old.push(b)
  api.quayBase(b,w,x,y,t?6.12:6.11,-3.1,l,Math.PI/2,t)
  return b
 }
 for(let i=0;i<9;i++)add(632,172+(i+.5)*48/9,48/9)
 for(let i=0;i<3;i++)add(632,236+(i+.5)*16/3,16/3)
 add(632,172,8.96,true)
 add(632,248,8.96,true)
 const dry=add(632,310,5,false,false)
 check(old.every(o=>o.userData.quay),'protect against mergeStatic')
 const plan=api.quayPlan(api.QUAY_BASES)
 const walls=plan.filter(p=>p.key.startsWith('QW1')&&p.Y<220).sort((a,b)=>a.Y-b.Y)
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
  check(files.size===10&&BRM.length===5&&BRM.every(g=>g.ims.length===3),'three levels')
  check(old.slice(0,-2).every(o=>scene.has(o)&&o.scale.z===2)&&!scene.has(old.at(-1))&&!api.QUAY_BASES.length&&scene.size===23,'release fallback')
  check(files.has('m/QW3m.json')&&files.has('m/QW4m.json'),'dedicated mid')
  const cores=old.filter(o=>o.geometry.points)
  check(cores.length===2&&cores.every(o=>o.geometry.points.filter(p=>Math.abs(p[2]*2-.3)<1e-6).length===4),'local 70 cm recess')
  const W=BRM.find(w=>w.quay==='QW2')
  const inside=im=>{
   const shader={vertexShader:'#include <project_vertex>'}
   im.material.onBeforeCompile(shader)
   check(shader.vertexShader.includes('insideQuay')&&shader.vertexShader.includes('instanceMatrix[3]'),'tower interior')
  }
  inside(W.ims[1]);inside(W.ims[2])
  const tick=(d,q)=>api.quayStream(W,632+d,172,6.12-9.25/2,q,api.nearFetch)
  for(const q of ['low','mid'])await tick(1,q)
  await tick(25.01,'extreme')
  check(files.size===10&&!W.ims[0],'eager load')
  for(const q of ['high','ultra','extreme']){
   await tick(25,q);inside(W.ims[0])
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
   const gateEndLOD=()=>{},WLD={},sun={target:{position:{}},shadow:{}},WALLM=null,TOWERM=null,QN='high',WLC=[]
   const camera={position:{x:32,z:378,distanceTo:()=>1},getWorldDirection(){},projectionMatrix:{elements:[]},updateMatrixWorld(){}}
   const WLF={setFromProjectionMatrix(){}},WLM={multiplyMatrices(){}},WLT=WLM
   const WLY={copy(){return this},normalize(){},crossVectors(){return this}},WLX=WLY,WLV=WLY,SUNDIR={},WLUP={}
   `+raw+';return ()=>wallLOD(true,true)')([W],api.quayLevel)
  for(const seg of W.segs)seg.r=10
  for(const im of W.ims.slice(1)){im.geometry.boundingSphere={};im.instanceMatrix={};im.setMatrixAt=()=>{}}
  draw()
  check(W.ims[1].count===2&&W.ims[2].count===0,'first frame with no near')
  const drain=BRM.find(w=>w.quay==='QW4')
  check(drain.ims.slice(1).every(im=>im.customDepthMaterial.map===im.material.map),'moss depth mask')
  const wall=BRM.find(w=>w.quay==='QW1')
  await api.quayStream(wall,632,190,3.65,'high',api.nearFetch)
  check(wall.ims[0]?.geometry.quayHole,'streamed near holes')
  const port=wall.segs.find(s=>s.hole),plain=wall.segs.find(s=>!s.hole)
  check(port&&plain,'hole and plain share batch')
  for(const im of wall.ims){
   for(const mat of [im.material,im.customDepthMaterial]){
    const sh={vertexShader:'void main() {\n#include <project_vertex>\n}',fragmentShader:'void main() {\n}'}
    mat.onBeforeCompile(sh)
    check(sh.vertexShader.includes('instanceMatrix')&&sh.fragmentShader.includes('discard'),'color and shadow')
   }
   im.geometry.boundingSphere={};im.instanceMatrix={};im.setMatrixAt=()=>{}
  }
  for(const s of wall.segs)s.close=false
  Object.assign(W,{ims:wall.ims,segs:[port,plain]})
  port.r=plain.r=10
  draw()
  const attr=wall.ims[1].geometry.quayHole
  check(Math.abs(attr.array[0]-(port.hole.X-600))<1e-5&&Math.abs(attr.array[1]-port.hole.top)<1e-5&&Math.abs(attr.array[2]-(550-port.hole.Y))<3e-5,'world centre')
  check(attr.needsUpdate&&Math.abs(attr.array[3]-.42)<1e-6&&attr.array[7]===0,'packed hole')
  W.segs=[plain,port];draw()
  check(attr.array[3]===0&&Math.abs(attr.array[7]-.42)<1e-6,'repacked after culling')
  const skip=Function(mirror.slice(mirror.indexOf('const skip = (o)'),mirror.indexOf('function draw(scene, view'))+';return skip')()
  for(const w of BRM)for(const im of w.ims.slice(1)){
   check(!skip({...im,isMesh:true,isInstancedMesh:true,material:{alphaTest:.49}}),'mirror '+w.quay)
  }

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
 const holes=p.filter(o=>o.hole)
 check(holes.length===2&&holes.every(o=>o.key==='QW1'),'exactly two QW1 openings')
 for(const d of p.filter(o=>o.key==='QW4')){
  const wall=holes.find(o=>o.Y===d.Y)
  const h=wall?.hole
  check(h&&h.X===d.X&&h.Y===d.Y&&h.top===d.top&&h.radius===.42,'aligned opening')
  const surface=Function('entry','d',terrain.replace('return {rows,quayPlan}','tide=entry;return waterAt(d.X,d.Y)'))(entry,d)
  check(surface===({low:-1,mid:0,high:.8})[entry]&&h.top-h.radius>surface,'submerged '+entry)
  check(h.X-.57>wall.X+.3&&h.top-h.radius>2.051,'core or deck blocks pipe')
 }
 for(const o of p.filter(o=>o.key.startsWith('QW1'))){
  check(o.sx>=.98&&o.sx<=1.03&&o.sy===1,'stone distortion')
  const n=[Math.round(Math.sin(o.a)),Math.round(-Math.cos(o.a))]
  const expect=o.X===632?[1,0]:o.X===490?[o.Y<193?1:-1,0]:[0,o.X<505?1:-1]
  check(n.join()===expect.join(),'water side '+entry+' '+o.X+','+o.Y)
  check(Math.abs(o.top-5.1-1.01)<1e-6,'salt line')
  if(o.X===632)check(o.Y+o.length/2<=220.00001||o.Y-o.length/2>=235.99999,'dock gap')
 }
}

for(const file of ['model_versions','arrival_sizes']){
 const bytes=readFileSync(new URL('../../render/'+file+'.json',import.meta.url))
 const {createHash}=await import('node:crypto')
 check(html.includes(file+'.json?v='+createHash('sha256').update(bytes).digest('hex').slice(0,10)),file+' stale manifest')
}

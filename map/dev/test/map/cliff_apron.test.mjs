import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import assert from 'node:assert/strict'
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
function terrain(html){
 const section=(a,b)=>{const i=html.indexOf(a),j=html.indexOf(b,i+1);if(i<0||j<=i)throw Error(a);return html.slice(i,j)}
 return Function([
 section('const SS=(a,b,x)','function plen('),section('const noise=(x,y)','const E=(X,Y'),
 section('const CLIFF=[[','const REG=['),section('const RIV=[','const LAMPS=['),
 section('const ROUTES={','// ===================== 地形高度'),
 section('const CP=[[','const gk=(X,Y)'),section('const bridgePlans=[]','function bridge(ax,ay'),
 section('function autoBridges(P)','function cyl('),section('function soleGround(','// 一幀只找一次腳下'),
 section('function footLow(','\n}')+'\n}',
 'for(let j=0;j<NY;j++)for(let i=0;i<NX;i++)G[j*NX+i]=H(i*R,j*R);',
 section('planBridge(626,262','// 出生點原在陡坡上'),
 'const a=RIV[0].P[2],b=RIV[0].P[3];return {G,gridH,cliffY,soleGround,footLow,bridges:bridgePlans,ropes:ROPES,falls:[[a[0],a[1],b[0],b[1],10.5]]}'
 ].join('\n'))()
}


function inspect(G,view,SL){
 const errors=[]
 let faces=0
 function check(a,b,c){
  if(Math.max(SL[a],SL[b],SL[c])<1.5||Math.hypot(G[b]-G[a],G[c]-G[a])<2.5*1.15)return
  faces++
  if(Math.min(view[4*a+1],view[4*b+1],view[4*c+1])<.9999)errors.push([a%481*2.5,Math.floor(a/481)*2.5])
 }
 for(let j=0;j<440;j++)for(let i=0;i<480;i++){
  const a=j*481+i
  check(a,a+1,a+481)
  check(a+482,a+481,a+1)
 }
 return {faces,errors}
}
function layers(G){
 const SL=new Float32Array(G.length),AW=new Float32Array(G.length*4)
 for(let a=0;a<G.length;a++){
  const x=a%481
  SL[a]=Math.hypot(G[x===480?a:a+1]-G[x?a-1:a],G[a+481<G.length?a+481:a]-G[a>=481?a-481:a])/5
  const t=Math.min(1,Math.max(0,(SL[a]-.62)/.38))
  AW[4*a+1]=t*t*(3-2*t)
 }
 return {SL,AW}
}

test('全圖陡面岩色不被低側頂點稀釋，快取與植被用權重不變',()=>{
 const {G}=terrain(html)
 const {SL,AW}=layers(G),before=AW.slice()
 // 用坡度基線重現，不靠地區石色加成掩蓋漏色。
 const old=inspect(G,AW,SL)
 assert.ok(old.errors.some(([x,y])=>x===847.5&&y===992.5))
 const start=html.indexOf('function cliffApron(')
 assert.ok(start>=0,'missing cliff apron')
 const apron=Function(html.slice(start,html.indexOf('function buildTerrain(',start))+';return cliffApron')()
 const view=apron(G,AW,SL,481,441,2.5)
 assert.deepEqual(inspect(G,view,SL).errors,[])
 assert.deepEqual(AW,before)
 for(let i=0;i<view.length;i++)if(view[i]!==AW[i]){
  assert.equal(i%4,1)
  assert.ok(view[i]>AW[i]&&view[i]<=1)
 }
 // (850,985) 同時屬於背後坡度 4.03 的三角面。檢查不接崖面的谷底中心及所有平地。
 assert.equal(view[(395*481+340)*4+1],0,'谷底中心保留原草色')
 for(let j=1;j<440;j++)for(let i=1;i<480;i++){
  const k=j*481+i
  if(Math.max(SL[k],SL[k+1],SL[k-1],SL[k-481],SL[k+481],SL[k+480],SL[k-480])<1.5)
   assert.equal(view[4*k+1],AW[4*k+1])
 }
 assert.ok(html.includes("g.setAttribute('aw',new THREE.BufferAttribute(cliffApron(G,AW,SL,NX,NY,R),4))"))
})

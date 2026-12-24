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


// 著色器裡的算法：頂點的補色乘上實際坡面
const ss=(a,b,x)=>{const t=Math.min(1,Math.max(0,(x-a)/(b-a)));return t*t*(3-2*t)}
const limit=html.match(/rkW=max\(rkW,vAp\*\(1\.-smoothstep\((\.\d+),(\.\d+),fn\.y\)\)\)/)
// 緊貼陡面的碎岩色：只看頂點值的內插，實際還要乘草的筆觸（0～1），這裡量最濃的情況
const band=html.match(/rkW=max\(rkW,smoothstep\((\.\d+),1\.,vAp\)\*smoothstep\(\.\d+,1\.\d+,gL\)\)/)
function inspect(G,apron,SL,lo,hi){
 const bare=[],spill=[],patchy=[],thin=[]
 let faces=0,flats=0
 function check(a,b,c){
  const slope=Math.hypot(G[b]-G[a],G[c]-G[a])/2.5,face=1-ss(lo,hi,1/Math.hypot(1,slope))
  const at=[a%481*2.5,Math.floor(a/481)*2.5]
  const mean=(apron[a]+apron[b]+apron[c])/3
  if(slope>.7&&slope<1.15&&Math.max(SL[a],SL[b],SL[c])>=1.5&&mean*face<ss(.7,1.15,slope)-.01)thin.push(at)
  if(slope<=.2){flats++;if(ss(+band[1],1,mean)>.25)patchy.push(at);if(Math.max(apron[a],apron[b],apron[c])*face>.01)spill.push(at);return}
  if(Math.max(SL[a],SL[b],SL[c])<1.5||slope<1.15)return
  faces++
  if(Math.min(apron[a],apron[b],apron[c])*face<.9999)bare.push(at)
 }
 for(let j=0;j<440;j++)for(let i=0;i<480;i++){
  const a=j*481+i
  check(a,a+1,a+481)
  check(a+482,a+481,a+1)
 }
 return {faces,flats,bare,spill,patchy,thin}
}

test('全圖陡面補滿岩色，共用頂點的平地不上岩色，植被用權重不變',()=>{
 assert.ok(limit,'補色要乘上實際坡面')
 assert.ok(band,'岩草交界要有不規則的窄邊')
 const {G}=terrain(html),SL=new Float32Array(G.length)
 for(let a=0;a<G.length;a++){
  const x=a%481
  SL[a]=Math.hypot(G[x===480?a:a+1]-G[x?a-1:a],G[a+481<G.length?a+481:a]-G[a>=481?a-481:a])/5
 }
 const start=html.indexOf('function cliffApron(')
 assert.ok(start>=0,'missing cliff apron')
 const apron=Function(html.slice(start,html.indexOf('function buildTerrain(',start))+';return cliffApron')()(G,SL,481,441,2.5)
 const now=inspect(G,apron,SL,+limit[1],+limit[2])
 assert.ok(now.faces>1000&&now.flats>1000)
 assert.deepEqual(now.bare,[])
 assert.deepEqual(now.spill,[])
 // 過渡坡（0.7～1.15）面心不得比原本的補色淡
 assert.deepEqual(now.thin,[])
 // 交界的碎岩色只能是窄邊：三個頂點都貼著陡面的窄溝才會整塊碎，全圖只有幾格
 assert.ok(now.patchy.length<=4,'平地碎岩太多 '+now.patchy.length)
 // 12-24 退件：只看頂點、不看坡面，會有好幾百個平地三角面變成岩石
 assert.ok(inspect(G,apron,SL,2,3).spill.length>400)
 for(const v of apron)assert.ok(v>=0&&v<=1)
 for(let j=1;j<440;j++)for(let i=1;i<480;i++){
  const k=j*481+i
  if(Math.max(SL[k],SL[k+1],SL[k-1],SL[k-481],SL[k+481],SL[k+480],SL[k-480])<1.5)assert.equal(apron[k],0)
 }
 assert.ok(html.includes("g.setAttribute('aw',new THREE.BufferAttribute(AW,4))"),'植被用的權重原樣交給地形')
 assert.ok(html.includes("g.setAttribute('apron',new THREE.BufferAttribute(cliffApron(G,SL,NX,NY,R),1))"))
})

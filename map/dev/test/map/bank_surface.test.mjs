import {readFileSync} from 'node:fs'
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const check=(ok,msg)=>{if(!ok)throw Error(msg)}
function cut(a,b){const i=html.indexOf(a),j=html.indexOf(b,i+1);check(i>=0&&j>i,a);return html.slice(i,j)}
const source=[
 cut('const SS=(a,b,x)', 'const noise=(x,y)'),
 html.match(/^const noise=.+$/m)[0],
 cut('const CLIFF=[[','const REG=['),cut('const RIV=[','const LAMPS='),
 cut('const ROUTES={','const ROPES='),cut('const STELE=','function waterAt('),
 cut('const R=2.5,NX=', 'function slopeV('),cut('function soleGround(', '\n}'),
 '}',cut('const bridgePlans=[]','function bridge(ax,ay,bx,by,width,ta,tb)'),
 cut('function autoBridges(P)','function cyl('),
 'for(let j=0;j<NY;j++)for(let i=0;i<NX;i++)G[j*NX+i]=H(i*R,j*R)',
 cut('planBridge(626,262,692','smoothBanks(500,672'),
 'return {G,NX,R,gridH,soleGround,smoothBanks}'
].join('\n')
const {G,NX,R,gridH,soleGround,smoothBanks}=new Function(source)()
const raw=G.slice()
smoothBanks(500,672,722,918)
const slope=(g,k)=>Math.hypot(g[k+1]-g[k-1],g[k+NX]-g[k-NX])/(2*R)
const err=(g,k)=>Math.abs(g[k]+g[k+NX+1]-g[k+1]-g[k+NX])/4
const stats=a=>{a.sort((a,b)=>a-b);return [a.length,a.reduce((u,v)=>u+v,0)/a.length,...[.5,.95,.99,1].map(t=>a[Math.floor((a.length-1)*t)])].map(x=>+x.toFixed(5))}
const before=[],after=[],delta=[],rough=[[],[]],points=[]
const corners=[];let worse=0,added=0;const contour=[[],[]];let subWorse=0,samples=0
for(let j=Math.floor(672/R);j<Math.ceil(918/R);j++)for(let i=500/R;i<Math.ceil(722/R);i++){
 const k=j*NX+i
 // 中心和四分點，依遊戲的最近格點取坡度。前後任一可走都必須守住。
 for(const u of [.25,.5,.75])for(const v of [.25,.5,.75]){
  const p=k+Math.round(u)+Math.round(v)*NX
  if(Math.min(slope(raw,p),slope(G,p))>=1.15)continue
  const X=(i+u)*R,Y=(j+v)*R
  const diff=Math.abs(gridH(X,Y)-soleGround(X-600,550-Y))
  if(diff>4*err(raw,k)*Math.min(u*v,(1-u)*(1-v))+1e-6)subWorse++
  samples++
 }
 delta.push(Math.abs(G[k]-raw[k]))
 const x=(i+.5)*R,y=(j+.5)*R,e=Math.abs(gridH(x,y)-soleGround(x-600,550-y))
 if(slope(G,k+NX+1)<1.15&&e>err(raw,k)+1e-5)added++
 if(slope(raw,k+NX+1)<1.15){
  before.push(err(raw,k));after.push(e)
  if(e>err(raw,k)+1e-6)worse++
 }
 if(slope(raw,k)>1.15) [raw,G].forEach((g,t)=>rough[t].push(Math.abs(g[k]-(g[k-1]+g[k+1]+g[k+NX]+g[k-NX])/4)))
}
for(const [x,y] of [[540,900],[671.25,916.25],[641.25,823.75],[608.75,846.25]]){
 const k=Math.floor(y/R)*NX+Math.floor(x/R)
 points.push([x,y,slope(raw,k),slope(raw,k+NX+1),G[k]-raw[k],err(raw,k),Math.abs(gridH(x,y)-soleGround(x-600,550-y))])
}
for(let j=270;j<367;j++)for(let i=200;i<289;i++){
 const k=j*NX+i
 if(slope(raw,k)<1.15)continue
 const mean=(k)=>{let h=0;for(let t=-2;t<=2;t++)for(let s=-2;s<=2;s++)h+=raw[k+t*NX+s];return h/25}
 const u=mean(k-NX)-mean(k+NX),v=mean(k+1)-mean(k-1),d=Math.hypot(u,v)||1
 const at=(g,a,b)=>{let x=a/d,y=b/d,k0=k+(x<0?-1:0)+(y<0?-NX:0)
 x-=Math.floor(x);y-=Math.floor(y)
 return (1-y)*((1-x)*g[k0]+x*g[k0+1])+y*((1-x)*g[k0+NX]+x*g[k0+NX+1])}
 ;[raw,G].forEach((g,t)=>contour[t].push(Math.abs(.5*(at(g,u,v)+at(g,-u,-v))-g[k])))
 if((i===216&&(j===360||j===361))||(i===208&&j===362))corners.push([i*R,j*R,contour[1].at(-1)])
}
console.log({corners,samples,subWorse,added,contour:contour.map(stats),before:stats(before),after:stats(after),delta:stats(delta),rough:rough.map(stats),points,worse})

check(before.length===8177,'walkable population')
check(!worse&&!added&&!subWorse,'walkable surface regression')
check(points[0][4]<=4.00001&&Math.max(...delta)<=8.00001,'bank displacement')
check(stats(contour[1])[1]<.31824&&stats(contour[1])[3]<1.1051,'contour folds')
check(stats(contour[1])[4]<=1.9,'bank P99')
check(corners.length===3&&corners.every(([,y,d])=>d<({900:6.912,902.5:5.088,905:4.089})[y]),'sharp bends')
for(let k=0;k<G.length;k++)check(G[k]-raw[k]<=4.00001,'fill limit')
const saved=G.slice()
G.set(raw)
smoothBanks(500,672,722,918)
check(G.every((h,i)=>h===saved[i]),'cache replay')

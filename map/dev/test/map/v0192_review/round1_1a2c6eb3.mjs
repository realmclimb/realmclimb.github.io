// node round1_1a2c6eb3.mjs [--svg] — reads only the pinned revision
import {execFileSync} from 'node:child_process'
const rev='1a2c6eb3effc7d2115393d9abd12171dc3b11546'
const read=(path,encoding='utf8')=>execFileSync('git',['show',rev+':map/'+path],{maxBuffer:8*1024*1024}).toString(encoding)
const asset=k=>read('m/'+(k.endsWith('.bin')?k:k+'.json'),k.endsWith('.bin')?'base64':'utf8')
const src=k=>read('dev/render/'+k+'.mjs')
function audit(idx,br,get,derived,mirror,wx){
const lines=idx.split('\n'),part=(a,b)=>lines.slice(a-1,b).join('\n')
const code=[[565,573],[576,577],[700,701],[726,735],[747,757],[760,832],[1562,1572],[1575,1599],[1699,1707]].map(p=>part(...p)).join('\n')
const terrain=Function(derived.slice(derived.indexOf("const view =")).replaceAll("export ","")+"\n"+code+`
for(let j=0;j<NY;j++)for(let i=0;i<NX;i++)G[j*NX+i]=H(i*R,j*R)
const raw=G.slice()
function run(){
 bridgePlans.length=0
 ${part(982,989)}
}
run()
const cold=G.slice()
const layers=[raw,RG,SL,AW,AW2,new Float32Array(NX*NY*3),new Float32Array(NX*NY*3)]
if(!restore(pack(layers),[G,...layers.slice(1)]))throw Error("cache")
run()
const diff=G.reduce((s,v,i)=>s+(v!==cold[i]),0)
return {diff,LOGS,logAt,gridH,waterAt,bridgePlans,SS}
`)()
let {LOGS,logAt,gridH,waterAt,SS}=terrain
let out={cache:terrain.diff,plans:terrain.bridgePlans.filter(([x,y])=>x>375&&x<500&&y>640&&y<810)}
function ramp(){
 const {Shape,rampway}=Function(br.split('\n').slice(0,257).join('\n').replaceAll('export ','')+';return {Shape,rampway}')()
 let top=0,down=0,side=0,inward=0
 for(let i=0;i<16;i++)for(let step of [.08,.16,.32])for(let len of [2,8.5,24]){
 let a=i*Math.PI/8,c=Math.cos(a),s=Math.sin(a),r=new Shape()
 rampway(r,()=>.02,{at:[600,550],dir:[c,s],len,half:3,top:t=>8-.32*t,ground:()=>4,step})
 for(let j=0;j<r.idx.length;j+=3){
 const [A,B,C]=r.idx.slice(j,j+3).map(k=>r.pos.slice(k*3,k*3+3))
 const [x,y,z]=B.map((v,k)=>v-A[k]),[u,v,w]=C.map((v,k)=>v-A[k])
 const X=y*w-z*v,Y=z*u-x*w,Z=x*v-y*u
 if(Math.abs(Y)>.9*Math.hypot(X,Y,Z)){top++;if(Y<0)down++}
 else{side++;if((X*s+Z*c)*(A[0]*s+A[2]*c)<0)inward++}
 }
 }
 return {top,down,side,inward}
}
out.ramp=ramp()

function bytes(key){
 let b=0,n=0,r=[]
 for(const ch of get(key+'.bin')){
 const i='ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'.indexOf(ch)
 if(i<0)continue
 b=b<<6|i;n+=6
 if(n>=8)r.push(b>>(n-=8)&255)
 }
 return new Uint8Array(r)
}
// meshoptimizer vertex stream v0, byte group decoding for WL1 positions and normals
function unpack(data,view){
 let {byteOffset:o,byteLength:l,byteStride:s,count:n}=view.extensions.EXT_meshopt_compression
 if(data[o++]!==160)throw Error('meshopt version')
 let prev=data.slice(o-1+l-s,o-1+l),r=new Uint8Array(s*n),block=Math.min(256,Math.floor(8192/s/16)*16)
 for(let a=0;a<n;a+=block){
 let m=Math.min(n-a,block)
 for(let c=0;c<s;c++){
 let h=o;o+=Math.ceil(m/64)
 for(let j=0;j<m;j+=16){
 let bits=[0,2,4,8][data[h+(j>>6)]>>((j>>4&3)*2)&3],q=o;o+=bits*2
 for(let k=0;k<16;k++){
 let v=bits?data[q+(k*bits>>3)]>>(8-bits-k*bits%8)&((1<<bits)-1):0
 if(bits>0&&bits<8&&v===(1<<bits)-1)v=data[o++]
 if(j+k<m)r[(a+j+k)*s+c]=prev[c]+=(v>>>1)^-(v&1)
 }
 }
 }
 }
 return r
}
out.wall={}
for(const name of ['WL1n','WL1','WL1f']){
 let doc=JSON.parse(get(name)),data=bytes(name),node=doc.nodes[0]
 let p=new Int16Array(unpack(data,doc.bufferViews[0]).buffer),norm=new Int8Array(unpack(data,doc.bufferViews[1]).buffer)
 let changed=0,end=0,turned=0,up=0,lo=1e6,hi=-1e6
 for(let i=0;i<p.length;i+=4){
 lo=Math.min(lo,p[i]);hi=Math.max(hi,p[i])
 let x=p[i]*node.scale[0]+node.translation[0],z=p[i+2]*node.scale[2]+node.translation[2]
 let a=norm[i],b=norm[i+1],c=norm[i+2],len=Math.hypot(a,b,c)
 if(Math.abs(x)<.655||Math.abs(z)<.1||Math.abs(a)<.1*len)continue
 changed++
 if(Math.abs(b)>.8*len)up++
 if(Math.abs(a)>.9*len)end++
 if(.5*b*b/len+.85*Math.sign(z)*c<0)turned++
 }
 if(lo!==doc.accessors[0].min[0]||hi!==doc.accessors[0].max[0])throw Error('decode')
 out.wall[name]={total:p.length/4,changed,end,turned,up}
}

const round=v=>+v.toFixed(4),S=.92
out.logs=[]
for(const g of LOGS){
const WALK=[],PLACE=[],cols=[]
const colBox=(X,Y,a,hl,hw,top,bot)=>cols.push({X,Y,a,hl,hw,top,bot})
Function('LOGS','LOG_S','logAt','gridH','colBox','WALK','PLACE','L',part(1913,1922))([g],S,logAt,gridH,colBox,WALK,PLACE,(a,b,t)=>a+(b-a)*t)
const ground=(u,v)=>gridH(...logAt(g,u,v)),top=u=>g.h+g.k*u
const boxes=cols.map(({X,Y,a,...o})=>({...o,u:(X-g.x)*Math.cos(a)+(Y-g.y)*Math.sin(a),v:-(X-g.x)*Math.sin(a)+(Y-g.y)*Math.cos(a)}))
const blocked=(u,v,y)=>boxes.some(b=>Math.abs(u-b.u)<b.hl+.35&&Math.abs(v-b.v)<b.hw+.35&&y<b.top-.3&&y+1.7>=b.bot)
let e=20.24+2*WALK[1].hl-.1
let r={xy:[g.x,g.y],end:round(e),connection:round(WALK[1].tb-WALK[1].ta),below:[],lod:{}}
out.logs.push(r)
for(let v=-3;v<=3;v+=.5)r.below.push(+blocked(0,v,ground(0,v)))
let side=[],under=0
for(let j=-200;j<=200;j++){
 const u=j/10
 if(!blocked(u,0,ground(u,0))&&ground(u,0)<top(u)-1)under++
 for(let v of [-1.56,1.56])if(!blocked(u,v,ground(u,v))&&ground(u,v)>top(u)-.6)side.push([u,v])
}
r.side=[-1,1].map(k=>{let q=side.filter(([u,v])=>k*v>0);return [q.length,q[0],q.at(-1)]});r.under=under
const W=1001,H=201,N=W*H
let ref,profile=[]
for(const key of ['LOG1n','LOG1','LOG1f']){
 const doc=JSON.parse(get(key)),buf=bytes(key).buffer
 const pt=new Int16Array(buf,doc.bufferViews[0].byteOffset,doc.accessors[0].count*4)
 const indices=new Uint16Array(buf,doc.bufferViews[3].byteOffset,doc.accessors[3].count)
 const m=doc.nodes[0].scale[0]*S,cs=Math.cos(Math.atan(g.k)),sn=g.k*cs
 const hi=new Float32Array(N).fill(-100),lo=new Float32Array(N).fill(100)
 const vertex=i=>{let x=pt[i*4]*m,y=pt[i*4+1]*m,z=pt[i*4+2]*m;return [(cs*x-sn*y+26)*20,(5-z)*20,g.h+sn*x+cs*y]}
 for(let i=0;i<indices.length;i+=3){
 const [a,b,c]=[0,1,2].map(k=>vertex(indices[i+k]))
 let x=b[0]-a[0],y=b[1]-a[1],u=c[0]-a[0],v=c[1]-a[1],d=x*v-y*u
 if(Math.abs(d)<1e-8)continue
 for(let j=Math.max(0,Math.ceil(Math.min(a[1],b[1],c[1])));j<=Math.min(H-1,Math.max(a[1],b[1],c[1]));j++)
 for(let k=Math.max(0,Math.ceil(Math.min(a[0],b[0],c[0])));k<=Math.min(W-1,Math.max(a[0],b[0],c[0]));k++){
 const A=((k-a[0])*v-(j-a[1])*u)/d,B=((j-a[1])*x-(k-a[0])*y)/d
 if(A<0||B<0||A+B>1)continue
 const t=j*W+k,z=a[2]+A*(b[2]-a[2])+B*(c[2]-a[2])
 hi[t]=Math.max(hi[t],z);lo[t]=Math.min(lo[t],z)
 }
 }
 let gap=[0],stub=[0],ctr=[0],jump=[0],root=[0],lip=[0],empty=0
 const save=(a,v,u,w)=>{if(v>a[0])a.splice(0,9,v,u,w,...logAt(g,u,w).map(round))}
 for(let j=0;j<H;j++)for(let k=0;k<W;k++){
 let u=(k-520)/20,v=(j-100)/20,h=hi[j*W+k],z=ground(u,v),y=top(u)
 if(key==='LOG1n'&&j===100&&k%2===0)profile.push([u,z,h,lo[j*W+k],y,blocked(u,0,y)])
 if(Math.abs(u)<=20.2&&Math.abs(v)<=1.55&&z<y&&!blocked(u,v,y)){
 if(h<0)empty++
 save(gap,y-Math.max(z,h),u,v)
 save(stub,h-y,u,v)
 if(Math.abs(v)<=1.15)save(ctr,Math.abs(y-h),u,v)
 if(ref&&h>0&&ref[j*W+k]>0)save(jump,Math.abs(h-ref[j*W+k]),u,v)
 }
 if(u<-16&&Math.abs(v)<4.6&&h>z&&lo[j*W+k]<z+1.7&&!blocked(u,v,z)&&Math.abs(v)>1.56)save(root,h-z,u,v)
 if(u>20.25&&u<e&&Math.abs(v)<1.4)save(lip,y+((u-20.24)/(e-20.24))*(r.connection-g.k*(e-20.24))-Math.max(z,h),u,v)
 }

 if(key==='LOG1n'){
 let stations=[]
 for(const [u,v] of [[-5.55,-1.5],[-5.55,-1.3],[8.9,-1.55],[9.2,1.55],[0,1.5],[0,1.85],[-18.6,1.6],[-18.6,2.1],[-19,0],[-20,0],[20.55,1.3],[20.45,-1.3],[20.95,0],[21.4,0],[0,0],[-16,0],[16,0]]){
 const y=top(u),b=ground(u,v),i=Math.round(100+20*v)*W+Math.round(520+20*u)
 const box=boxes.filter(t=>Math.abs(u-t.u)<t.hl+.35&&Math.abs(v-t.v)<t.hw+.35&&y>=t.top).reduce((h,t)=>Math.max(h,t.top),b)
 stations.push([u,v,...logAt(g,u,v),b,lo[i],hi[i],y,box,+blocked(u,v,b),+blocked(u,v,y)].map(round))
 }
 r.stations=stations

 // Flood fill walkable ground under the log; ignore unrelated vegetation, mobs and sliding.
 let cells=new Set(),underCount=0,isolated=[]
 for(let a=-260;a<=240;a++)for(let b=-60;b<=60;b++){
   let u=a/10,v=b/10,y=ground(u,v)
   if(y<top(u)-1&&!blocked(u,v,y))cells.add(a*1000+b)
 }
 while(cells.size){
   let q=[cells.values().next().value],touch=false
   cells.delete(q[0])
   for(let id of q){
     let a=Math.round(id/1000),b=id-a*1000
     if(Math.abs(b)===60||a===-260||a===240)touch=true
     for(let d of [-1000,1000,-1,1])if(cells.delete(id+d))q.push(id+d)
   }
   if(!touch)isolated.push(q.length)
   underCount+=q.length
 }
 r.flood={underCount,isolated}
 const rampAt=u=>WALK[1].ta+(WALK[1].tb-WALK[1].ta)*(u-20.24+.05)/(2*WALK[1].hl)
 r.endProfile=[]
 for(let i=0;i<=140;i++){
   let u=18+i*.05,k=i+880
   r.endProfile.push([round(u),round(ground(u,0)),round(hi[100*W+k]),round(u<=20.24?top(u):u<=e+.05?rampAt(u):ground(u,0))])
 }
 r.underClearance=round(lo[100*W+520]-Math.max(ground(0,0),waterAt(g.x,g.y)))
 r.trunkTop=r.stations[5][8]
 r.tip=r.stations[13].concat(round(rampAt(21.4)))
 r.fall=[]
 for(let v=1.5;v<=2.21;v+=.05){
   const y=ground(0,v)
   const base=v<=1.550001?top(0):y
   const landing=boxes.filter(t=>Math.abs(t.u)<t.hl+.35&&Math.abs(v-t.v)<t.hw+.35&&top(0)>=t.top).reduce((h,t)=>Math.max(h,t.top),base)
   r.fall.push([round(v),round(hi[Math.round(v*20+100)*W+520]),round(landing),+blocked(0,v,landing)])
 }

 let exits=[]
 for(let i=-200;i>=-250;i--){
 let u=i/10
 if(blocked(u,0,top(u))) {exits.push([u,...logAt(g,u,0).map(round)]);break}
 }
 r.rootStop=exits
 let prof=[]
 for(let j=-50;j<=50;j++){
 let u=-18.6,v=j/10,h=ground(u,v)
 prof.push([v,h,hi[(j*2+100)*W+148],top(u),+blocked(u,v,h),+blocked(u,v,top(u))].map(round))
 }
 r.access=prof
 }
 r.lod[key]={gap,stub,ctr,jump,root,lip,empty}
 ref??=hi
}
r.profile=profile.map(row=>row.map(v=>typeof v==="number"?round(v):v))
}

const inject=Function(mirror.split('\n').slice(2,199).join('\n').replace('export function','function')+';return mirrorShader')()
const base=part(1191,1303).split('`')[1],wave=wx.split('const wave = `')[1].split('`')[0]
out.shader={}
for(const quality of ['low','mid','high','ultra','extreme']){
 const plus=quality==='ultra'||quality==='extreme'
 const src=(plus?inject(base):base).replace('float F=.02',wave+'float F=.02')
 const markers=['vec2 dryNormal','N=normalize(N+','float F=.02','mix(broad,N,.42-.26*near)','float hl=smoothstep(.62','float rainRing=']
 out.shader[quality]=markers.map(s=>src.indexOf(s))
}
out.curve=[]
for(let d=0;d<=40;d++){
 let near=SS(8,30,d)
 out.curve.push([d,.12+.38*near,1.55-.55*near,.05+.95*near,.42-.26*near,.45-.39*SS(8,24,d)].map(round))
}
return out
}
function plot(data){
 let s='<svg xmlns="http://www.w3.org/2000/svg" width="1160" height="1040" viewBox="0 0 1160 1040"><rect width="100%" height="100%" fill="#111d28"/><g font-family="sans-serif" fill="#e6f0f6">'
 const label=(x,y,t,n=16,c='#e6f0f6')=>s+='<text x="'+x+'" y="'+y+'" font-size="'+n+'" fill="'+c+'">'+t+'</text>'
 const line=(x,y,u,v,c='#344657')=>s+='<path stroke="'+c+'" d="M'+x+' '+y+'L'+u+' '+v+'"/>'
 function pane(x,y,title,rows,lo,hi,min,max,sets){
 const X=a=>x+440*(a-lo)/(hi-lo),Y=a=>y+190*(max-a)/(max-min)
 label(x,y-20,title,18)
 for(let j=0;j<=4;j++){
 let a=min+(max-min)*j/4,b=lo+(hi-lo)*j/4
 line(x,Y(a),x+440,Y(a));label(x-44,Y(a)+5,a.toFixed(2),12)
 label(X(b)-8,y+209,+b.toFixed(2),12)
 }
 for(let [index,color] of sets){
 let d='',up=false
 for(let row of rows){
 const a=row[0],b=row[index]
 if(a<lo||a>hi||b<min||b>max){up=false;continue}
 d+=(up?'L':'M')+X(a).toFixed(1)+' '+Y(b).toFixed(1);up=true
 }
 s+='<path stroke="'+color+'" stroke-width="2.5" fill="none" d="'+d+'"/>'
 }
 }
 const gold='#ffd166',mint='#55dfba',red='#ff7474',blue='#76baff'
 label(64,46,'1a2c6eb3    /    伯恩溪巨倒木與水面係數',26)
 label(64,78,'實線為 5 cm 取樣截面，木面線中斷處沒有三角面。高度與局部座標單位均為公尺。',16)
 label(64,109,'走面與落地支撐',16,gold);label(235,109,'木面最高點',16,mint);label(390,109,'地形',16,blue)
 for(let i=0;i<2;i++){
 let r=data.logs[i],x=75+558*i
 pane(x,168,r.xy.join(', ')+'    /    斷口中心線  u',r.endProfile,19,23,17,21,[[1,blue],[2,mint],[3,gold]])
 pane(x,455,r.xy.join(', ')+'    /    樹幹正中橫切  v',r.fall,1.5,2.1,18.9,19.7,[[1,mint],[2,gold]])
 }
 pane(75,753,'水面    /    鏡頭距離',data.curve,0,40,0,1.6,[[1,red],[2,blue],[3,mint],[4,gold]])
 label(631,780,'波浪倍率  1.55 → 1.00',18,blue)
 label(631,820,'手繪高光  0.05 → 1.00',18,mint)
 label(631,860,'手繪法線  0.12 → 0.50',18,red)
 label(631,900,'倒影細波權重  0.42 → 0.16',18,gold)
 label(631,956,'離線幾何與公式量測，非驗收站截圖',15)
 return s+'</g></svg>\n'
}
const measurements=audit(read('index.html'),src('bridge_base'),asset,src('derived'),src('river_mirror'),src('weather_fx'))
process.stdout.write(process.argv.includes('--svg')?plot(measurements):JSON.stringify(measurements)+'\n')

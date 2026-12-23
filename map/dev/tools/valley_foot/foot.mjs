// 界門谷岩壁腳的實際輪廓：把每塊岩石在腳踝到肩膀高度的面投到地面格
import {writeFileSync} from 'node:fs'
process.on('unhandledRejection',()=>{})
const W=process.argv[2],{loadWorld}=await import(W+'/map/dev/test/audit/world.mjs'),{valleyPlan}=await import(W+'/map/dev/render/cliff.mjs')
const w=await loadWorld({map:W+'/map',models:'/home/claude/fixwork/m_rel'}),T=w.THREE,H=w.gridH
const sc=await w.mdl('CW1');sc.updateMatrixWorld(true);let me=null;sc.traverse(o=>{if(o.isMesh&&!me)me=o})
const A=me.geometry.attributes.position,k=A.normalized?(A.array instanceof Int16Array?1/32767:A.array instanceof Uint16Array?1/65535:1):1,P=[],v=new T.Vector3()
for(let i=0;i<A.count;i++){v.set(A.array[i*A.itemSize]*0+A.getX(i),A.getY(i),A.getZ(i));if(A.normalized&&Math.abs(v.x)>1.5)v.multiplyScalar(k);v.applyMatrix4(me.matrixWorld);P.push(v.clone())}
const b=new T.Box3().setFromPoints(P),s=b.getSize(new T.Vector3()),c=b.getCenter(new T.Vector3());for(const p of P)p.sub(c).divide(s)
console.log('尺寸',s.toArray().map(x=>+x.toFixed(2)),'點',P.length)
const I=me.geometry.index.array,slots=valleyPlan({gridH:H}),X0=780,Y0=932,C=.25,NX=1160,NY=700,mask=new Uint8Array(NX*NY),q=new T.Quaternion(),e=new T.Euler(0,0,0,'YXZ')
let used=0
for(const sl of slots){if(sl.z-sl.h/2>16)continue;used++
 e.set(-sl.lean,(sl.yaw??-sl.side*Math.PI/2)+sl.turn,0)
 const M=new T.Matrix4().compose(new T.Vector3(sl.x-600,sl.z,550-sl.y),q.setFromEuler(e),new T.Vector3(sl.w*(sl.mirror?-1:1),sl.h,sl.depth)),Q=P.map(p=>p.clone().applyMatrix4(M))
 for(let t=0;t<I.length;t+=3){const a=Q[I[t]],b=Q[I[t+1]],d=Q[I[t+2]];if(Math.min(a.y,b.y,d.y)>17)continue
  const n=Math.max(1,Math.ceil(Math.max(a.distanceTo(b),a.distanceTo(d),b.distanceTo(d))/.15))
  for(let i=0;i<=n;i++)for(let j=0;j<=n-i;j++){const u=i/n,w0=j/n,x=a.x+(b.x-a.x)*u+(d.x-a.x)*w0+600,y=550-(a.z+(b.z-a.z)*u+(d.z-a.z)*w0),z=a.y+(b.y-a.y)*u+(d.y-a.y)*w0,g=H(x,y)
   if(z>g+.15&&z<g+1.75){const m=((x-X0)/C)|0,o=((y-Y0)/C)|0;if(m>=0&&o>=0&&m<NX&&o<NY)mask[o*NX+m]=1}}}}
const hg=new Float32Array(NX*NY);for(let o=0;o<NY;o++)for(let m=0;m<NX;m++)hg[o*NX+m]=H(X0+(m+.5)*C,Y0+(o+.5)*C)
writeFileSync('/dev/shm/cw2/mask.bin',mask);writeFileSync('/dev/shm/cw2/h.bin',new Uint8Array(hg.buffer));console.log('岩塊',used,'格',mask.reduce((a,b)=>a+b,0));process.exit(0)

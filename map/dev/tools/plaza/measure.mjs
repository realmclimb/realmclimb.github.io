// 完整客戶端完成載入後，在 map/ 頁面執行
// (await import('./dev/tools/plaza/measure.mjs')).measureRing()
// 用每公分格心的最高朝上三角面，對照 walkTop。排除草葉和另一個走面覆蓋的區域。
export function measureRing(){
 const d=__dbg,step=.01,n=2600;
 const height=new Float32Array(n*n);
 const x0=552,y0=242;
 if(!d.scene.getObjectByName('PlazaPaving'))throw Error('全圈拼磚尚未載入');
 d.scene.traverse(o=>{
 if(!o.isMesh||!o.material?.customProgramCacheKey?.().startsWith('plaza20')||o.name==='PlazaWeeds')return;
 const g=o.geometry,p=g.attributes.position,idx=g.index.array;
 const v=i=>[p.getX(i)+600,550-p.getZ(i),p.getY(i)];
 for(let j=0;j<idx.length;j+=3){
  const [x,y,h]=v(idx[j]),[X,Y,H]=v(idx[j+1]),[u,w,z]=v(idx[j+2]);
  const det=(X-x)*(w-y)-(Y-y)*(u-x);
  if(det<=1e-12)continue;
  const left=Math.max(0,Math.floor((Math.min(x,X,u)-x0)/step)),right=Math.min(n,Math.ceil((Math.max(x,X,u)-x0)/step));
  const bottom=Math.max(0,Math.floor((Math.min(y,Y,w)-y0)/step)),top=Math.min(n,Math.ceil((Math.max(y,Y,w)-y0)/step));
  for(let a=left;a<right;a++)for(let b=bottom;b<top;b++){
    const i=x0+(a+.5)*step-x,k=y0+(b+.5)*step-y;
    const s=(i*(w-y)-k*(u-x))/det,t=(k*(X-x)-i*(Y-y))/det;
    if(s>=0&&t>=0&&s+t<=1)height[a+b*n]=Math.max(height[a+b*n],h+s*(H-h)+t*(z-h))
  }
 }
 });
 let lo=100,hi=-100,count=0,over=0,missing=0,maxloc,minloc,excluded=0;
 for(let i=0;i<height.length;i++){
  const x=x0+(i%n+.5)*step,y=y0+(Math.floor(i/n)+.5)*step;
  if(Math.hypot(x-565,y-255)>13)continue;
  const walk=__v6.gridH(x,y)+.06;
  if(Math.abs(__v6.walkTop(x,y,walk)-walk)>.00001){excluded++;continue}
  if(!height[i]){missing++;continue}
  const e=height[i]-walk;
  if(e<lo){lo=e;minloc=[x,y]}if(e>hi){hi=e;maxloc=[x,y]}
  if(Math.abs(e)>.01)over++;
  count++
 }
 return {count,over,missing,excluded,step,lo,hi,minloc,maxloc}
}

// Run from this directory. Install jpeg-js 0.4.4 in the build environment.
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import jpeg from 'jpeg-js'
const base='map/dev/docs/weapon_refs/quay_wall/',dir=new URL('../../docs/weapon_refs/quay_wall/',import.meta.url)
fs.mkdirSync(dir,{recursive:true})
const cache={},log=console.log
const read=(path,bin=false)=>{
 let b=cache[path]??execFileSync('git',['show','1ae79da95d870a6504e29c19b2ff9371f316de21:'+base+path],{maxBuffer:8000000})
 return bin?b:b.toString()
}
function write(path,x){cache[path]=typeof x==='string'?x:Buffer.from(x);fs.writeFileSync(new URL(path,dir),x)}
// Y up, triangles use counterclockwise winding. Node 20+, jpeg-js 0.4.4.
const {cos,sin,PI,hypot,min,max,round,floor,abs,pow,sqrt}=Math,TAU=2*PI
let seed=2351
const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
const clamp=(x,l=0,h=1)=>max(l,min(h,x)),mix=(a,b,t)=>a+(b-a)*t,add=(a,b)=>a.map((v,i)=>v+b[i]),sub=(a,b)=>a.map((v,i)=>v-b[i]),mul=(a,v)=>a.map(x=>x*v),dot=(a,b)=>a.reduce((s,v,i)=>s+v*b[i],0),lerp=(a,b,t)=>add(a,mul(sub(b,a),t)),unit=v=>mul(v,1/(hypot(...v)||1)),cross=([x,y,z],[a,b,c])=>[y*c-z*b,z*a-x*c,x*b-y*a]
const norm=p=>cross(sub(p[1],p[0]),sub(p[2],p[0]))
const decode=b=>jpeg.decode(b,{useTArray:true}),encode=(im,q=88)=>jpeg.encode(im,q).data
const canvas=(width,height)=>({width,height,data:new Uint8Array(width*height*4).fill(255)})
function paste(dst,img,[x,y,w,h],X,Y,W,H){
 for(let j=0;j<H;j++)for(let i=0;i<W;i++){
 let a=(floor(y+(j+.5)*h/H)*img.width+floor(x+(i+.5)*w/W))*4,b=((j+Y)*dst.width+i+X)*4
 for(let k=0;k<3;k++)dst.data[b+k]=img.data[a+k]
 }}
function joined(ref,rect,im){
 const w=round(im.height*rect[2]/rect[3]),out=canvas(w+im.width+6,im.height)
 paste(out,ref,rect,0,0,w,im.height);paste(out,im,[0,0,im.width,im.height],w+6,0,im.width,im.height);return out
}
function unpack(name){
 const g=JSON.parse(read(name+'.json')),b=read(name+'.bin',true),a=g.bufferViews.map((v,i)=>new [Int16Array,Int8Array,Uint16Array,Uint16Array,Uint8Array][i](b.buffer,b.byteOffset+v.byteOffset,v.byteLength/[2,1,2,2,1][i]))
 const parts=g.meshes[0].extras.parts,t=[]
 for(const [k,[start,n]] of Object.entries(parts))for(let j=start;j<start+n;j++){
 let r=[0,1,2].map(i=>a[3][3*j+i]),f=(i,s,d,c=3)=>r.map(v=>Array.from(a[i].slice(s*v,s*v+c),x=>x*d))
 t.push({k,p:f(0,4,g.nodes[0].scale[0]),n:f(1,4,1/127),uv:f(2,2,1/65535,2),col:f(4,4,1/255)})
 }
 return t
}
function exportMesh(name,faces,maps,limit,scale=.0001){
 if(faces.length>limit)throw Error(name+' '+faces.length)
 const sizes=[8,4,4,2,4],b=new Uint8Array(66*faces.length+4),views=[],acc=[],parts={}
 let off=0
 const arrays=sizes.map((size,i)=>{
 const view={buffer:0,byteOffset:off,byteLength:faces.length*3*size}
 if(i!==3)view.byteStride=size
 views.push(view);off=(off+view.byteLength+3)&~3
 acc.push({bufferView:i,componentType:[5122,5120,5123,5123,5121][i],count:faces.length*3,type:['VEC3','VEC3','VEC2','SCALAR','VEC4'][i],...([1,2,4].includes(i)?{normalized:true}:{})})
 return new [Int16Array,Int8Array,Uint16Array,Uint16Array,Uint8Array][i](b.buffer,view.byteOffset,view.byteLength/[2,1,2,2,1][i])})
 let lo=[1e5,1e5,1e5],hi=mul(lo,-1)
 faces.sort((a,b)=>a.k<b.k?-1:a.k>b.k?1:0)
 faces.forEach(({p,n,uv,col,k},i)=>{
 ;(parts[k]??=[i,0])[1]++
 const normal=unit(norm(p))
 if(hypot(...normal)<.99)throw Error('degenerate '+k)
 const q=p.map(v=>v.map(x=>round(x/scale)))
 if(!hypot(...norm(q)))throw Error('rounding '+k)
 for(let j=0;j<3;j++){
 let t=3*i+j
 for(let h=0;h<3;h++){
 let v=q[j][h];if(!Number.isFinite(v)||abs(v)>32767)throw Error('scale')
 lo[h]=min(lo[h],v);hi[h]=max(hi[h],v)
 arrays[0][4*t+h]=v;arrays[1][4*t+h]=round(127*(n?n[j]:normal)[h]);arrays[4][4*t+h]=round(255*clamp(col[j][h]))
 }
 arrays[2].set(uv[j].map(v=>round(65535*clamp(v))),t*2);arrays[3][t]=t;arrays[4][t*4+3]=255
 }
 })
 // Share a corner within each dressed stone. Preserve UV and material breaks.
 const table=new Map(),ids=[],sums=[],flat=[]
 for(let i=0;i<3*faces.length;i++){
 let key=[...arrays[0].slice(i*4,i*4+3),...arrays[2].slice(i*2,i*2+2)].join()
 let N=Array.from(arrays[1].slice(i*4,i*4+3))
 if(!faces[Math.floor(i/3)].k.startsWith('row'))key+=':'+N.join()
 let index=table.get(key)
 if(index===undefined){index=ids.length;ids.push(i);table.set(key,index);sums.push([0,0,0]);flat.push([0,0,0,0])}
 sums[index]=add(sums[index],unit(N))
 flat[index]=add(flat[index],Array.from(arrays[4].slice(i*4,i*4+4)))
 arrays[3][i]=index
 }
 let raw=new Uint8Array(off);off=0
 for(let i=0;i<5;i++){
 let a=arrays[i],view=views[i],count=i===3?a.length:ids.length,stride=view.byteStride||2
 acc[i].count=count;view.byteOffset=off;view.byteLength=count*stride
 if(i===3)raw.set(new Uint8Array(a.buffer,a.byteOffset,a.byteLength),off)
 else for(let j=0;j<count;j++){
 let t=ids[j]
 if(i===1){let n=unit(sums[j]);
 if(name.startsWith('QW1')&&Math.abs(arrays[0][4*t])===13750&&faces[floor(t/3)].k.startsWith('row')){
 let P=faces[floor(t/3)].n[t%3]; n=P
 }if(hypot(...n)<.9)n=unit(Array.from(a.slice(t*4,t*4+3)));raw.set(n.map(v=>round(127*v)),off+4*j)}
 else if(i===4)raw.set(flat[j].map(c=>round(255*c/flat[j][3])),off+4*j)
 else raw.set(new Uint8Array(a.buffer,a.byteOffset+t*stride,stride),off+j*stride)
 }
 off=(off+view.byteLength+3)&~3
 }
 b.set(raw.slice(0,off))
 Object.assign(acc[0],{min:lo,max:hi})
 const model={asset:{version:'2.0',generator:'Astra'},extensionsUsed:['KHR_mesh_quantization'],extensionsRequired:['KHR_mesh_quantization'],scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name,scale:[scale,scale,scale]}],meshes:[{extras:{parts},primitives:[{attributes:{POSITION:0,NORMAL:1,TEXCOORD_0:2,COLOR_0:4},indices:3,material:0}]}],buffers:[{byteLength:off,uri:name+'.bin'}],bufferViews:views,accessors:acc,materials:[{pbrMetallicRoughness:{baseColorTexture:{index:0},...maps[2]?{metallicRoughnessTexture:{index:2}}:{metallicFactor:0,roughnessFactor:.85}},normalTexture:{index:1,scale:.69}}],images:maps.map(uri=>({uri})),textures:maps.map((_,source)=>({source}))}
 write(name+'.json',JSON.stringify(model));write(name+'.bin',b.slice(0,off))
 return {faces:faces.length,min:mul(lo,scale),max:mul(hi,scale)}
}
function render(ts,tex,eye,target,span,w=864,h=600,night=false,ground=-99){
 const view=unit(eye),u=unit(cross(abs(view[1])>.999?[0,0,-1]:[0,1,0],view)),v=cross(view,u),zoom=w/span
 const frame=canvas(w,h),pixels=frame.data,D=new Float32Array(w*h).fill(-999),sun=unit([-.53,.76,.62]),fill=unit([.86,.36,-.36])
 for(let i=0;i<w*h;i++)pixels.set(night?[20,30,46]:[210-floor(i/w/h*24),213-floor(i/w/h*25),211-floor(i/w/h*21)],4*i)
 for(let {p,uv,n,col} of ts){
 let N=unit(norm(p));if(dot(N,view)<=0)continue
 const [a,b,c]=p.map(z=>{let t=sub(z,target);return [w/2+dot(t,u)*zoom,h/2-dot(t,v)*zoom,dot(t,view)]})
 let x0=max(0,Math.ceil(min(a[0],b[0],c[0]))),x1=min(w-1,max(a[0],b[0],c[0])),y0=max(0,Math.ceil(min(a[1],b[1],c[1]))),y1=min(h-1,max(a[1],b[1],c[1]))
 let x=b[0]-a[0],y=b[1]-a[1],r=c[0]-a[0],s=c[1]-a[1],det=x*s-y*r
 if(abs(det)<.00001)continue
 const light=(n||[N,N,N]).map(z=>.43+.15*z[1]+.64*max(0,dot(z,sun))+.25*max(0,dot(z,fill)))
 for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
 let B=((i-a[0])*s-(j-a[1])*r)/det,C=((j-a[1])*x-(i-a[0])*y)/det,A=1-B-C
 if(A<0||B<0||C<0)continue
 let at=j*w+i,d=A*a[2]+B*b[2]+C*c[2]
 if(d<=D[at]||A*p[0][1]+B*p[1][1]+C*p[2][1]<ground)continue
 D[at]=d
 let m=4*(clamp(floor(tex.width*(A*uv[0][0]+B*uv[1][0]+C*uv[2][0])),0,tex.width-1)+tex.width*clamp(floor(tex.height*(A*uv[0][1]+B*uv[1][1]+C*uv[2][1])),0,tex.height-1))
 let l=A*light[0]+B*light[1]+C*light[2]
 for(let k=0;k<3;k++)pixels[4*at+k]=min(255,round(tex.data[m+k]*pow((A*col[0][k]+B*col[1][k]+C*col[2][k])*l,1/2.2)*(night?[.34,.46,.64][k]:1)))
 }
 }
 for(let i=0;i<w*h;i++)if(D[i]>-900){
 let occ=0
 for(const j of [-w,w,-1,1])for(const t of [3,8,16]){
 let d=(D[i+j*t]-D[i])*zoom
 if(d>t*.9&&d<120)occ+=.045*(1-t/33)
 }
 for(let k=0;k<3;k++)pixels[4*i+k]*=1-occ
 }
 return frame
}
let faces=[],atlasSize=2048
const white=[1,1,1],solid=v=>typeof v==='number'?[v,v,v]:v
const gray=v=>white.map(()=>v)
const tr=(k,p,uv,color=1)=>faces.push({k,p,uv:uv.map(a=>mul(a,1/atlasSize)),col:Array.isArray(color[0])?color:p.map(()=>solid(color))})
function quad(k,a,b,c,d,uv,col=1){
 const emit=ids=>tr(k,ids.map(i=>[a,b,c,d][i]),ids.map(i=>uv[i]),Array.isArray(col[0])?ids.map(i=>col[i]):col)
 emit([0,1,2]);emit([0,2,3])
}
function tile(x,y,w,h){return [[x,y+h],[x+w,y+h],[x+w,y],[x,y]]}
function box(k,center,dims,uv,col=1,turn=p=>p){
 const p=Array.from({length:8},(_,i)=>turn(add(center,dims.map((d,j)=>((i>>j)&1?1:-1)*d/2))))
 for(let indices of [[4,5,7,6],[1,0,2,3],[0,4,6,2],[5,1,3,7],[2,6,7,3],[0,1,5,4]])quad(k,...indices.map(i=>p[i]),uv,col)
}
function wheel(k,c,axis,rows,n,uv,color,phase=0){
 const v=unit(axis),a=unit(cross(abs(v[2])>.91?[0,1,0]:[0,0,1],v)),b=cross(v,a)
 const pt=(j,i)=>{const [h,r]=rows[j],angle=phase+TAU*i/n;return add(c,add(mul(v,h),add(mul(a,r*cos(angle)),mul(b,r*sin(angle)))))}
 for(let j=1;j<rows.length;j++)for(let i=0;i<n;i++){
 const f=typeof color==='function'?color(j,i):color,p=[pt(j-1,i),pt(j-1,i+1),pt(j,i+1),pt(j,i)]
 if(!rows[j-1][1])tr(k,[p[0],p[2],p[3]],uv.slice(0,3),f)
 else if(!rows[j][1])tr(k,p.slice(0,3),uv.slice(0,3),f)
 else quad(k,...p,uv,f)
 }
}
function torus(k,c,R,r,n,m,uv,col,rot=p=>p){
 function point(i,j){
 let a=i*TAU/n,b=j*TAU/m
 return add(c,rot([(R+r*cos(b))*cos(a),(R+r*cos(b))*sin(a),r*sin(b)]))
 }
 for(let i=0;i<n;i++)for(let j=0;j<m;j++)quad(k,point(i,j),point(i+1,j),point(i+1,j+1),point(i,j+1),uv,typeof col==='function'?col(i,j):col)
}
function atlas(im,h,stem,budget,grades){
 const n=im.width,normal=canvas(n,n)
 for(let i=0;i<n*n;i++){
 let q=unit([(h[i-1]||0)-(h[i+1]||0),(h[i+n]||0)-(h[i-n]||0),13])
 for(let k=0;k<3;k++)normal.data[4*i+k]=round(127.5+127*q[k])
 }
 let bytes={}
 for(let l=0;l<grades;l++){
 let m=n>>l,p=canvas(m,m),b=canvas(m,m)
 for(let [src,dst] of [[im,p],[normal,b]]){
 if(l===0)dst.data.set(src.data)
 else for(let y=0;y<m;y++)for(let x=0;x<m;x++)for(let k=0;k<3;k++){
 let s=0
 for(let i=0;i<(1<<l);i++)for(let j=0;j<(1<<l);j++)s+=src.data[4*(((y<<l)+i)*n+(x<<l)+j)+k]
 dst.data[4*(y*m+x)+k]=round(s/(1<<(2*l)))
 }
 }
 let size,a,c,q=grades>1?(l===0?52:72):90
 do{a=encode(p,q);c=encode(b,q-15);size=a.length+c.length;q-=6}while(size>budget/(1<<l)&&q>=30)
 if(size>budget/(1<<l))throw Error('texture budget')
 let prefix=stem+['','m','f'][l]
 write(prefix+'_0.jpg',a);write(prefix+'_n.jpg',c);bytes[prefix]=size
 }
 return bytes
}
const ref=decode(read('ref.jpg',true)),brick=decode(read('brick.jpg',true))
function wallMap(){
 let a=canvas(2048,2048),b=new Float32Array(2048**2)
 const samp=(x,y)=>ref.data[4*(floor(y)*ref.width+floor(x))+1]
 for(let j=0;j<16;j++){
 const crops=[[292,20,416,86],[426,21,598,85],[610,22,787,86],[352,99,500,166],[517,98,736,165],[424,184,647,254],[305,351,517,429],[536,350,788,428],[296,456,425,524],[440,457,671,524],[691,456,790,524],[189,468,281,531],[91,552,284,648],[306,550,543,647],[576,550,779,648],[551,1018,764,1126]]
 let [x0,y0,x1,y1]=crops[j]
 let ox=j%4*512,oy=floor(j/4)*440
 for(let y=0;y<440;y++)for(let x=0;x<512;x++){
 let u=(x-10)/492,v=(y-10)/420,px=541+((j&1)?1-u:u)*358,py=753+v*208
 let q=samp(px,py),grain=q-(samp(px-5,py-7)+samp(px+5,py+7)+samp(px-5,py+7)+samp(px+5,py-7))*.25
 let a2=u*.72+j*.18+.07*sin(6*v+j),b2=v*.86+j*.31+.028*sin(9*u+j)
 let base=clamp(samp(555+339*(.5+.5*cos(PI*a2)),762+192*(.5+.5*sin(PI*b2)))-110,-36,36)
 const fine=sin(55*u+32*v+j)+sin(92*u-122*v)+sin(160*v+37*u+j)
 let noise=grain*.001+fine*.003
 let d=min(v+noise,u*1.52+.018+.078*v+noise)
 let rim=clamp(1-abs(d-.087)/(.027+.011*sin(u*37+j)))*clamp(.75+fine*.23+.35*sin(u*24+j))
 let salt=j>=8&&j<12?clamp(1-abs(v-.143-.014*sin(u*21)-.008*sin(u*38+j)+noise)/.033):0
 let wet=j>=12?1:j>=8?clamp(.5+(v-.16)*17):0
 let stain=clamp((samp(543+u*328,1024+v*93)-71)/40)
 let moss=clamp((.14-min(u,1-u,v,1-v)+noise)*10)*clamp((stain-.35)*2+.6*sin(17*u+5*v+j)-.15)
 let algae=max(moss*.9,wet*clamp((j>=12?.43*v:.19*v)+.13*sin(u*15+j)+.2*sin(u*6+v*4+j)+.78*stain-.22))
 let rock=samp(mix(x0,x1,u),mix(y0,y1,v))
 let shade=base*.24+(q-109)*.21+grain*.37+fine+(rock-(j<8?108:j<12?69:68))*.9+v*13-5
 let i=(oy+y)*2048+ox+x
 for(let k=0;k<3;k++){
 let dry=[187,132,93][k]+shade
 let rgb=mix(mix(dry,(j<12?[118,88,55]:[130,98,59])[k]+shade*.79,wet),[95,91,31][k]+grain*.7+stain*25,algae)
 rgb=mix(rgb,[226,184,117][k]+grain*.7,rim*.94)
 a.data[i*4+k]=clamp(round(mix(rgb,[218,198,164][k]+grain*.6,salt*.85)),12,226)
 }
 b[i]=grain*.105+base*.065+salt*3+algae*stain*5+rim*2
 }
 }
 for(let y=1760;y<2048;y++)for(let x=0;x<2048;x++){
 let i=y*2048+x,grit=rand()*13-6.5+sin(x*.11+y*.13)*3+sin(y*.021-x*.1)*3
 let c=x<512?[53,42,31]:x<1024?[76,82,36]:x<1536?[125,107,92]:[152,134,102]
 for(let k=0;k<3;k++)a.data[i*4+k]=clamp(c[k]+grit*(x<1024?1.72:1),0,195)
 b[i]=grit*.14
 }
 return atlas(a,b,'QW',720000,3)
}
const joint=tile(24,1780,350,240),green=tile(552,1790,350,222),iron=tile(1070,1790,375,228),shell=tile(1572,1795,373,224)
const courses=[0,.73,1.52,2.34,3.075,3.86,4.87,6]
const spin=(p,a)=>[p[0]*cos(a)+p[2]*sin(a),p[1],-p[0]*sin(a)+p[2]*cos(a)]
function wall(name,l){
 faces=[]
 const tower=name==='QW2', W=tower?8.96:5.5, master=name==='QW1'?474:name==='QW1b'?844:346
 const vec=(p,s)=>spin(p,s*PI/2).map(q=>round(q*1e7)/1e7)
 for(let j=0;j<7;j++){
 const H=courses[j+1]-courses[j],top=-courses[j],bottom=-courses[j+1],r=j===6?.076:.061
 const D=(tower?4.48:1.45)+[0,.021,.093,.154,.232,.348,.5][j]
 const core=D-.057
 box('core',[0,top-H/2,0],[tower?2*core:W,H,2*core],joint,.88)
 for(let f of faces.slice(-12)){
 if(!tower&&abs(unit(norm(f.p))[0])>.99)f.p=f.p.map(([x,y,z])=>[x*.9996,y,z])
 if(j===0&&unit(norm(f.p))[1]>.99){f.uv=f.p.map(([x,y,z])=>[(256+431*x/W)/2048,(220+285*z/(2*D))/2048]); f.col=f.col.map(()=>gray(.54))}
 }
 for(let s=0;s<4;s+=tower?1:2){
 const place=(x,y,z)=>vec([x,y,z],s)
 const L=j%2?1.04:1.91,R=j%2?1.91:1.04
 const len=[1.57,1.52,1.47,1.67,1.51,1.56,2.39][j]
 function stone(a,b,id,butt=false,corner=false){
 const left=!tower&&a===-2.75,right=!tower&&b===2.75,cut=left||right
 seed=cut?3100+j:master+s*45836+j*4313+id*251
 const tex=floor(rand()*4)+4*(j<5?floor(rand()*2):j-3)
 const warm=rand()-.5,t=butt?.995:.735+rand()*.255,shade=[t+.055*warm,t-.029*warm,t-.175*warm].map(k=>min(1,k))
 const x0=a+(left?0:.012),x1=b-(right?0:.012),y0=bottom+.011,y1=top-.011
 const width=x1-x0,h=y1-y0
 const extra=butt?.101:corner?.05:0,bulge=.061+.018*rand()
 const k='row'+j
 const ridge=(t,n)=>[0,r*.54,r*1.18,...(n?[t*.335,t*.618]:[t*.5]),t-r*1.18,t-r*.54,t]
 let xs=ridge(width,true),ys=ridge(h,false)
 if(l===1){xs=[0,r,width*.49,width-r,width];ys=[0,r,h*.5,h-r,h]}
 if(l===1&&tower){xs=[0,r,width-r,width];ys=[0,r,h-r,h]}
 if(l===2){xs=[0,width];ys=[0,h]}
 if(l===1&&name==="QW1"&&!cut&&butt)xs=[0,width*.5,width]
 if(cut&&l!==2)xs=left?[0,width*.51,...xs.slice(-1-(l?1:2))]:[...xs.slice(0,l?2:3),width*.49,width]
 if(l===1&&tower&&!corner){xs=[0,width*.5,width];ys=[0,r,h*.48,h-r,h]}
 if(l===1&&corner)ys=[0,r,h*.5,h-r,h]
 if(corner)xs=[...xs.filter(x=>abs(x+x0-D)>.33),...(l===2?[D-x0]:l?[D-x0]:[-.27,-.085,0,.085,.27].map(z=>D-x0+z))].sort((a,b)=>a-b)
 let grid=ys.map((y,iy)=>xs.map((x,ix)=>{
 let u=x/width,v=y/h,edge=(left&&!ix)||(right&&ix===xs.length-1)
 let dx=min(left?9:x,right?9:width-x),dy=min(y,h-y),d=min(dx,dy)
 let cornerInset=max(0,1-dx/(r*1.31))*max(0,1-dy/(r*1.31))*r*.91
 let xx=x0+x+(edge?0:(u<.5?1:-1)*cornerInset+(rand()-.5)*.021)
 let yy=y0+y+(butt?.006*sin(j*1.63):0)+(v<.5?1:-1)*cornerInset+(edge?0:(rand()-.5)*.017)
 const texU=left?.5+u*.5:right?u*.5:u
 const uv=[tex%4*512+10+492*texU,floor(tex/4)*440+10+420*(1-v)]
 const z=clamp(d/(r*1.16)),profile=sin(PI*z*.5)
 let dz=-.078+.091*profile+bulge*sin(PI*v)*sin(PI*texU)+(edge?0:(rand()-.5)*.032)
 if(l===2)dz=.04
 let depth=D+extra+dz
 let p=place(xx,yy,depth)
 if(corner){
 let t=xx-D,m=abs(t)+(extra+dz)*clamp((abs(t)-.1)/.2)
 const inset=m<.09?.03*(1-m/.09):0
 p=t<=0?place(depth-m-inset,yy,depth-inset):place(depth-inset,yy,depth-m-inset)
 }
 let val=l===2?.87:.22+.78*profile*(.79+.21*sin(PI*v))*(edge?1:.945+.055*sin(ix*7.92+iy*4.73+id*6.91))
 let N=place(0,dy<r?(v<.5?-.82:.82)*(1-z):0,sqrt(1-(dy<r?.82*(1-z):0)**2))
 return {p,uv,c:mul(shade,val),N}
 }))
 function tri(a,b,c){
 const vs=[a,b,c],p=vs.map(q=>q.p),n=unit(norm(p))
 tr(k,p,vs.map(q=>q.uv),vs.map(q=>q.c))
 faces.at(-1).n=vs.map(q=>abs(q.p[0])===2.75&&!tower?q.N:n)
 }
 for(let iy=1;iy<ys.length;iy++)for(let ix=1;ix<xs.length;ix++){
 let a=grid[iy-1][ix-1],b=grid[iy-1][ix],c=grid[iy][ix],d=grid[iy][ix-1]
 if((ix+iy)%2){tri(a,b,c);tri(a,c,d)}else{tri(a,b,d);tri(b,c,d)}
 }
 if(extra||l===2){
 let loop=grid[0].concat(grid.slice(1).map(g=>g.at(-1)),grid.at(-1).slice(0,-1).reverse(),grid.slice(1,-1).reverse().map(g=>g[0]))
 if(l===1&&!corner)loop=[grid[0][0],grid[0].at(-1),grid.at(-1).at(-1),grid.at(-1)[0]]
 if(corner&&l===1)loop=[grid[0][0],grid[0][2],grid[0].at(-1),grid.at(-1).at(-1),grid.at(-1)[2],grid.at(-1)[0]]
 for(let i=0;i<loop.length;i++){
 let a=loop[i].p,b=loop[(i+1)%loop.length].p
 if(!tower&&abs(a[0])===2.75&&abs(b[0])===2.75)continue
 let back=p=>{let [x,y,z]=vec(p,-s);return corner?place(min(core-.025,x-.14),y,min(core-.025,z-.14)):place(x,y,core-.014)}
 if(l===2&&!extra)continue
 if(l===2&&corner&&i%3===0){
 let c=loop[(i+2)%loop.length].p
 tr('return',[c,b,a],joint.slice(0,3),.72);i++;continue
 }
  
 quad('return',back(a),back(b),b,a,joint,.9)
 }
 }
 if(cut){
 let col=grid.map(row=>row[left?0:row.length-1].p)
 for(let i=1;i<col.length;i++){
 let a=col[i-1],b=col[i],back=p=>[p[0],p[1],(s?-1:1)*(core-.004)]
 if(left)[a,b]=[b,a]
 quad('end',back(a),back(b),b,a,tile(tex%4*512+245,floor(tex/4)*440+10+420*(1-ys[i]/h),36,420*(ys[i]-ys[i-1])/h),shade)
 }
 }
 }
 let start=tower?-D+L:-2.75+(name==='QW1b'?.82+.38*cos(j*2.74):len/2),stop=tower?D-R:2.75-(j===6?1.02:.85+.38*sin(j*2.46+master))
 if(tower)stone(stop,D+L,99,false,true)
 else{
 stone(-2.75,start,0);stone(stop,2.75,1)
 let m=s?1:-1
 let n=j===6?2:j%2?3:2
 for(let i=0;i<n;i++){
 let x=-core+2*i*core/n,X=x+2*core/n
 let P=(x,y)=>[m*2.75,y,-m*x]
 quad('end',P(x+.009,bottom+.01),P(X-.009,bottom+.01),P(X-.009,top-.01),P(x+.009,top-.01),tile(((j+i)%4)*512+10,(j<5?j%2:j-3)*440+10,492,420),.92)
 }
 }
 const butt=name==='QW1'&&j<6
 if(butt){let right=-1.13+.028*sin(j*7);let post=start
 stone(post,right,21,true);start=right}
 let n=tower?(j>=5?3:4):j===6?2:butt?j%2?3:2:3
 let prev=start
 for(let i=1;i<=n;i++){
 let next=i===n?stop:mix(start,stop,(i+.31*sin(i*18.47+j*4.46+s+master))/n)
 stone(prev,next,i+3);prev=next
 }
 if(l===0&&j>0){
 for(let m=0;m<3;m++){
 let center=(rand()-.5)*(W-(tower?4:1))
 if(!tower&&name==='QW1'&&center< -1.12)continue
 for(let e=0;e<6;e++){
 let x=center+rand()*.19,dy=.013+.038*rand(),w=.019+.046*rand()
 
 let a=place(x-w,top-.015,D-.008),b=place(x+w,top-.016,D-.009)
 let c=place(x+.017,top+dy*.25,D+.021),d=place(x-.015,top-dy,D+.018)
 tr('lichen',[a,b,c],green.slice(0,3),.85)
 tr('lichen',[b,a,d],green.slice(0,3),.69)
 }
 }
 }
 if(l===0&&j===6){
 for(let g=0;g<(tower?1:3);g++){
 let x=(rand()-.5)*(W-1.31),y=-5.67-rand()*.18
 for(let i=0;i<3;i++){
 let radius=.028+rand()*.039
 wheel('shell',place(x+.088*i,y+.08*rand(),D+.057),place(0,0,1),[[-.086,radius],[.045,radius*.59],[.053,radius*.31],[.037,0]],5,shell,(j)=>j===3?.18:.93)
 }
 }
 }
 }
 }
 return faces
}
function hardware(name,l){
 faces=[]
 const drain=name==='QW4'
 if(!drain){
 box('plate',[0,.155,.032],[.52,.422,.064],iron,.82)
 for(let s of [-1,1])wheel('pin',[s*.176,.27,.064],[0,0,1],[[0,.052],[.032,.05],[.05,.033],[.054,0]],l?6:10,iron,j=>j===2?1:.65)
 box('shank',[0,.158,.115],[.112,.19,.108],iron,.82)
 torus('keeper',[0,.096,.15],.08,.034,l?9:16,l?5:7,iron,.93,([x,y,z])=>[z,y,-x])
 torus('ring',[0,-.118,.145],.242,.054,l?16:32,l?6:11,iron,(i,j)=>j===1||j===2?.99:.39+.27*Math.sin(i*.57)**2)
 }else{
 let n=l?10:22
 wheel('back',[0,0,0],[0,0,1],[[0,.505],[.024,.505],[.024,0]],n,iron,.073)
 torus('lining',[0,0,.067],.329,.038,n,l?4:7,iron,.75)
 for(let i=-2;i<=2;i++){
 let x=i*.121
 box('bars',[x,0,.067],[.032,2*sqrt(.315**2-x*x),.043],iron,.76)
 }
 for(let i=0;i<10;i++){
 let rings=[],opening=tile((i%4)*512+25,65,370,220)
 for(let [r,z] of (l?[[.346,.035],[.38,.122],[.493,.122],[.53,0]]:[[.342,0],[.342,.105],[.373,.147],[.497,.147],[.536,.101],[.536,0]])){
 let a=TAU*i/10+.004,b=TAU*(i+1)/10-.004
 rings.push([[r*cos(a),r*sin(a),z],[r*cos(b),r*sin(b),z]])
 }
 for(let j=1;j<rings.length;j++){
 const [a,b]=rings[j-1],[c,d]=rings[j]
 quad('arch',a,c,d,b,opening,(j===1?.6:.94)*(i>=5?.72:1))
 }
 for(let j=1;j<rings.length-1;j++)for(let t=0;t<=1;t++)tr('arch',[rings[0][t],rings[j+t][t],rings[j+1-t][t]],opening.slice(0,3),.5)
 }
 }
 return faces
}
const report={bytes:wallMap()}
for(const k of ['QW1','QW1b','QW2','QW3','QW4']){
 let tiny=k==='QW3'||k==='QW4'
 for(let l=0;l<(tiny?2:3);l++){
 const name=k+(tiny?['','f']:['','m','f'])[l],suf=tiny?['','m'][l]:['','m','f'][l]
 let f=tiny?hardware(k,l):wall(k,l)
 report[name]=exportMesh(name,f,['QW'+suf+'_0.jpg','QW'+suf+'_n.jpg'],(tiny?[1200,400]:k==='QW2'?[16000,3500,700]:[9000,2600,500])[l],.0002)
 }
}
function edge(name,x){
 let t=unpack(name),points=new Set
 for(let f of t)for(let v of f.p)if(v[0]===x)points.add([v[1],v[2]].join(','))
 return [...points].sort().join('|')
}
for(let lod of ['','m','f']){
 let cuts=['QW1','QW1b'].flatMap(k=>[-2.75,2.75].map(x=>edge(k+lod,x)))
 report['end'+lod]=[cuts[0].split('|').length,new Set(cuts).size]
 if(new Set(cuts).size!==1)throw Error('cut mismatch '+lod)
}
// Compare rendered row attributes after quantization, independent of cut caps.
function border(name,x){
 const points=new Set
 for(let f of unpack(name))if(f.k.startsWith('row'))f.p.forEach((v,i)=>{
 if(v[0]===x)points.add(JSON.stringify([v[1],v[2],f.uv[i],f.n[i],f.col[i]]))
 })
 return [...points].sort().join('|')
}
for(let lod of ['','m','f']){
 const b=['QW1','QW1b'].flatMap(k=>[-2.75,2.75].map(x=>border(k+lod,x)))
 report['surface'+lod]=[b[0].split('|').length,new Set(b).size]
 if(new Set(b).size!==1)throw Error('shading mismatch '+lod)
}
write('counts.json',JSON.stringify(report,null,2))
const tex=decode(read('QW_0.jpg',true))
const A=unpack("QW1"),B=unpack("QW1b"),T=unpack("QW2")
const shift=(ts,delta)=>ts.map(f=>({...f,p:f.p.map(z=>add(z,delta))}))
const triple=shift(A,[-5.5,0,0]).concat(B,shift(A,[5.5,0,0]))
const rect=[60,7,755,656]
function shot(file,t,eye,target,span,w,h,study,night=false){
 const im=render(t,tex,eye,target,span,w,h,night)
 let out=study?joined(ref,study,im):im
 if(['front','side','tower'].includes(file)){
 const old=decode(read(file+'.jpg',true))
 out=canvas(old.width+w+6,h)
 paste(out,old,[0,0,old.width,h],0,0,old.width,h)
 paste(out,im,[0,0,w,h],old.width+6,0,w,h)
 }
 write(file+'.jpg',encode(out,93))
}
function regions(im,box){
 return [[0,3.86],[3.86,4.87],[4.87,6]].map(([a,b])=>{
 let c=[0,0,0],n=0
 for(let y=round(box[1]+a*box[3]/6);y<round(box[1]+b*box[3]/6);y++)for(let x=box[0];x<box[0]+box[2];x++){
 for(let k=0;k<3;k++)c[k]+=im.data[4*(im.width*y+x)+k]
 n++
 }
 return c.map(v=>round(v/n*10)/10)
 })
}
const rgb={ref:regions(ref,[85,22,708,631]),v2:regions(render(A,tex,[0,.006,1],[0,-3,0],6.45,820,840),[63,41,694,758])}
log({rgb});write('rgb.json',JSON.stringify(rgb,null,2))
shot('front',A,[0,.006,1],[0,-3,0],6.45,820,840,rect)
shot('side',A,[1,.02,.14],[0,-3,0],5.86,705,840,[865,7,325,658])
shot('triple',triple,[0,.084,1],[0,-2.95,0],17.4,1380,552,rect)
shot('tower',T,[1,.24,1],[0,-3,0],15.7,1280,790,[20,684,484,560])
shot('five',shift(B,[-5.5,0,0]).concat(shift(A,[-11,0,0]),A,shift(B,[5.5,0,0]),shift(A,[11,0,0])),[.11,.06,1],[0,-3,0],28.75,2020,522)
shot('night',triple.concat(shift(unpack('QW3'),[-1,-1.5,1.66]),shift(unpack('QW4'),[1.43,-2.72,1.76])),[-.24,.063,1],[.12,-3,1],13,1320,690,null,true)
shot('ring',unpack('QW3'),[.22,.14,1],[0,0,0],.99,680,625,[1005,707,195,239])
shot('drain',unpack('QW4'),[.21,.1,1],[0,0,0],1.29,680,625,[980,948,260,255])

const center=[-.99,-3.76,1.76],distance=1.5
const perspective=A.map(f=>({...f,p:f.p.map(p=>{
 const [x,y,z]=sub(p,center),s=distance/(distance-z)
 return [x*s,y*s,z]
})}))
shot('close',perspective,[0,0,1],[0,0,0],2.12,1080,810)

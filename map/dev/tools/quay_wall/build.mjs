// Run from this directory. Install jpeg-js 0.4.4 in the build environment.
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import jpeg from 'jpeg-js'
const base='map/dev/docs/weapon_refs/quay_wall/',dir=new URL('../../docs/weapon_refs/quay_wall/',import.meta.url)
fs.mkdirSync(dir,{recursive:true})
const cache={},log=console.log
const read=(path,bin=false)=>{
 let b=cache[path]??execFileSync('git',['show','4a7fe64d7f70f13c1db4c9e7165179493ff8b564:'+base+path],{maxBuffer:8000000})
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
 if(i===1){let n=unit(sums[j]);if(hypot(...n)<.9)n=unit(Array.from(a.slice(t*4,t*4+3)));raw.set(n.map(v=>round(127*v)),off+4*j)}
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
 let size,a,c,q=grades>1?(l===0?63:76):90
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
 const median=[0,0,0];let seen=0
 for(let y=204;y<389;y++)for(let x=1255;x<1650;x++){
 let j=(y*brick.width+x)*4,[r,g,t]=brick.data.subarray(j,j+3)
 if(r>74&&r<186&&r>t+12&&g>t){median[0]+=r;median[1]+=g;median[2]+=t;seen++}
 }
 const avg=mul(median,1/seen);log({brick:avg})
 const swatch=(x,y)=>ref.data[4*((floor(y)*ref.width)+floor(x))+1]
 for(let j=0;j<16;j++){
 let ox=j%4*512,oy=floor(j/4)*440
 for(let y=0;y<440;y++)for(let x=0;x<512;x++){
 const u=x/512,v=y/440,px=542+u*372,py=752+v*206
 let grain=swatch(px,py)-(swatch(px-6,py-8)+swatch(px+6,py+8)+swatch(px-6,py+8)+swatch(px+6,py-8))*.25
 const a2=(u*.78+(j%4)*.11+.05*sin(v*6+j)),b2=(v*.69+(j%3)*.12+.04*sin(u*5+j))
 let base=swatch(551+335*(.5+.5*cos(PI*a2)),757+185*(.5+.5*sin(PI*b2)))-117
 base=clamp(base,-26,26)*.76+sin(u*9+v*7+j)*4
 let fleck=(rand()-.5)*6
 let fiss=clamp((swatch(547+u*339,1029+v*80)-65)/38)
 let salt=j>=8&&j<12?clamp(1-abs(v-.131-.012*sin(u*21)-.008*sin(u*38+j)+grain*.00085)/.030):0
 let wet=j>=12?1:j>=8?clamp(.5+(v-.16)*16):0
 let algae=wet*clamp((j>=12?.36+.55*v:.31*v)+.18*sin(u*13+j)+.24*sin(u*6+v*4+j)+.1*fiss)
 let shade=(base*.83+grain*.52+fleck*.72)*.84
 let i=(oy+y)*2048+ox+x
 for(let k=0;k<3;k++){
 let dry=avg[k]+[8,9,8][k]+shade
 let rgb=mix(mix(dry,dry*[.69,.75,.80][k],wet),[79,77,34][k]+shade+fiss*17,algae)
 a.data[i*4+k]=clamp(round(mix(rgb,[177,157,128][k]+grain*.35,salt*(.64+fiss*.32))),12,192)
 }
 b[i]=grain*.18+base*.09+salt*4+algae*fiss*4
 }
 }
 for(let y=1760;y<2048;y++)for(let x=0;x<2048;x++){
 let i=y*2048+x,grit=rand()*13-6.5+sin(x*.11+y*.13)*3+sin(y*.021-x*.1)*3
 let c=x<512?[53,42,31]:x<1024?[76,82,36]:x<1536?[125,107,92]:[152,134,102]
 for(let k=0;k<3;k++)a.data[i*4+k]=clamp(c[k]+grit*(x<1024?1.72:1),0,195)
 b[i]=grit*.33
 }
 return atlas(a,b,'QW',940000,3)
}
const joint=tile(24,1780,350,240),green=tile(552,1790,350,222),iron=tile(1070,1790,375,228),shell=tile(1572,1795,373,224)
const courses=[0,.73,1.52,2.34,3.075,3.86,4.87,6]
const spin=(p,a)=>[p[0]*cos(a)+p[2]*sin(a),p[1],-p[0]*sin(a)+p[2]*cos(a)]
function wall(name,l){
 faces=[];const master=name==='QW1'?474:name==='QW1b'?844:346
 const tower=name==='QW2',W=tower?8.96:5.5,D=tower?8.96:2.9
 let taper=(p)=>[p[0]*(tower?1-p[1]/(6*W):1),p[1],p[2]*(1-p[1]/(6*D))]
 box('core',[0,-3,0],[W-(tower?.16:0),6,D-.16],joint,1,taper)
 
 if(!tower)for(const f of faces)if(Math.abs(unit(norm(f.p))[0])>.99)f.p=f.p.map(([x,y,z])=>[x*.9996,y,z])
 // Matching cut planes at straight joints and mitered corners on tower.
 for(let side=0;side<(tower?4:2);side++){
 let angle=tower?side*PI/2:side*PI
 const place=(x,y,z)=>{
 const end=Math.abs(x)>W/2-.00001
 const d=D/2-y/12
 return spin([tower?(end?Math.sign(x)*(d+z):x*(1-y/(6*W))):x,y,d+z],angle).map(q=>round(q*1e7)/1e7)
 }
 function ashlar(a,b,j,raised=false){
 const h=courses[j+1]-courses[j],bottom=-courses[j+1]+.013,top=-courses[j]-.013
 let endL=a===-W/2,endR=b===W/2
 let left=a+(endL?0:.015),right=b-(endR?0:.015)
 let protrusion=(raised?.264:0)+.051+.038*rand()
 const span=right-left
 const col=floor(rand()*4),row=j<5?floor(rand()*2):j===5?2:3
 const flip=rand()>.5
 function uv(x,y){
 let u=(x-left)/span
 return [col*512+12+488*(flip?1-u:u),row*440+10+(top-y)/(top-bottom)*420]
 }
 const k='row'+j
 function ring(offset,z,beveled){
 let x=left+(endL?0:offset),X=right-(endR?0:offset),y=bottom+offset,Y=top-offset
 const c=endL||endR?.063:.055+rand()*.057
 let points=beveled?[[x+(endL?0:c),y],[X-(endR?0:c),y],[X,y+c],[X,Y-c],[X-(endR?0:c),Y],[x+(endL?0:c),Y],[x,Y-c],[x,y+c]]:[[x,y],[X,y],[X,Y],[x,Y]]
 return points.map(([u,v],i)=>{
 let end=endL&&u===left||endR&&u===right
 const key=z<-.04?-.105:offset>=.05?.072:offset===0?.002:.052
 if(end&&z<-.04&&tower)return {p:place(u,v,-.11),uv:uv(u,v)}
 let depth=end?key:z+(rand()-.5)*.013
 return {p:place(u,v,depth),uv:uv(u,v)}
 })
 }
 const value=raised?.995:.77+rand()*.21
 let cap=ring(l===2?.012:.086,protrusion,l===0)
 let center=place((left+right)/2,(top+bottom)/2,protrusion+.004),ct=uv((left+right)/2,(top+bottom)/2)
 if(l===1||l===2)quad(k,...cap.map(q=>q.p),cap.map(q=>q.uv),value)
 else for(let i=0;i<cap.length;i++){
 let t=cap[i],q=cap[(i+1)%cap.length]
 tr(k,[center,t.p,q.p],[ct,t.uv,q.uv],[gray(value),gray(value*(l===2?.76:.96)),gray(value*(l===2?.76:.96))])
 }
 if(l===2){
 if(!tower)for(let i of [1,3]){let a=cap[i].p,b=cap[(i+1)%4].p
 const back=p=>{let q=spin(p,-angle);q[2]=D/2-q[1]/12-.097;return spin(q,angle)}
 quad(k,back(a),back(b),b,a,joint,.75)}
 return
 }
 const join=(outer,inner,low,high)=>{
 for(let i=0;i<outer.length;i++){
 const j=(i+1)%outer.length,pts=[outer[i],outer[j],inner[j],inner[i]]
 if(hypot(...norm(pts.slice(0,3).map(q=>q.p)))<.00000001)continue
 quad(k,...pts.map(q=>q.p),pts.map(q=>q.uv),[gray(low),gray(low),gray(high),gray(high)])
 }}
 let edge=ring(0,.008+(raised?.2:0),!l),rear=ring(0,-.109,!l)
 if(!l){
 let bevel=ring(.041,protrusion-.025,true)
 join(bevel,cap,1,value);join(edge,bevel,.31,.98)
 }else join(edge,cap,.4,1)
 join(rear,edge,.21,.49)
 // Flat inward closure using the recessed core as backing.
 if(!l)for(let i=0;i<rear.length;i++){
 let q=rear[i],t=rear[(i+1)%rear.length]
 tr(k,[place((left+right)/2,(top+bottom)/2,-.109),t.p,q.p],joint.slice(0,3),.45)
 }
 }
 for(let j=0;j<7;j++){
 seed=master+j*3548+side*1524
 let n=tower?(j===6?5:6):(j===6?3:j===3?5:4)
 let points=[-W/2]
 for(let i=1;i<n;i++){
 let x=-W/2+(i+(j%2?.33:-.16)+.32*(rand()-.5))*W/n
 points.push(x)
 }
 points.push(W/2)
 const butt=name==='QW1'&&j<6
 if(butt)points=[-2.75,-1.92,-1.15,...points.slice(1,-1).filter(x=>x>-.65),2.75]
 if(!tower){
 const y=-courses[j]-.012,Y=-courses[j+1]+.012,endSign=side===0?1:-1
 const finish=(x,y)=>[endSign*W/2,y,-endSign*x*(1-y/(6*D))]
 for(let c=-1;c<=0;c++){
 let lo=c*1.36+.01,hi=(c+1)*1.36-.01
 quad('cut',finish(lo,Y),finish(hi,Y),finish(hi,y),finish(lo,y),tile(18+512*(j%4),10+440*(j<5?j%2:j-3),478,420),.93)
 }
 }
 for(let i=1;i<points.length;i++)ashlar(points[i-1],points[i],j,butt&&i===2)
 }
 if(l===0){
 for(let j=1;j<7;j++)for(let i=0;i<(tower?5:4);i++){
 let x=(rand()-.5)*(W-.91),y=-courses[j],m=3+floor(rand()*3)
 for(let t=0;t<m;t++){
 let w=.055+rand()*.12,z=.014+rand()*.044,b=x+(t-m/2)*.078
 let pts=[[b-w/2,y-.01],[b,y-.032-rand()*.037],[b+w/2,y+.006],[b,y+.037]].map(([a,c])=>place(a,c,z))
 quad('moss',...pts,green,.81+rand()*.18)
 }
 }
 for(let g=0;g<(tower?1:3);g++){
 let x=(rand()-.5)*(W-.7),y=-5.32-rand()*.54
 for(let i=0;i<3;i++){
 let r=.026+rand()*.044
 wheel('shell',place(x+.092*i,y+.08*rand(),.04),spin([0,0,1],angle),[[-.055,r],[.074,r*.59],[.085,r*.31],[.06,0]],5,shell,(j)=>j===3?.18:.87)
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
 report[name]=exportMesh(name,f,['QW'+suf+'_0.jpg','QW'+suf+'_n.jpg'],(tiny?[1200,400]:k==='QW2'?[12000,3500,700]:[9000,2600,500])[l],.0002)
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
log(report);write('counts.json',JSON.stringify(report,null,2))
const tex=decode(read('QW_0.jpg',true))
const A=unpack("QW1"),B=unpack("QW1b"),T=unpack("QW2")
const shift=(ts,delta)=>ts.map(f=>({...f,p:f.p.map(z=>add(z,delta))}))
const triple=shift(A,[-5.5,0,0]).concat(B,shift(A,[5.5,0,0]))
const rect=[60,7,755,656]
function shot(file,t,eye,target,span,w,h,study,night=false){
 const im=render(t,tex,eye,target,span,w,h,night)
 write(file+'.jpg',encode(study?joined(ref,study,im):im,90))
}
shot('front',A,[0,.006,1],[0,-3,0],6.45,820,840,rect)
shot('side',A,[1,.02,.14],[0,-3,0],5.86,705,840,[865,7,325,658])
shot('triple',triple,[0,.084,1],[0,-2.95,0],17.4,1380,552,rect)
shot('tower',T,[1,.24,1],[0,-3,0],15.7,1280,790,[20,684,484,560])
shot('five',shift(B,[-5.5,0,0]).concat(shift(A,[-11,0,0]),A,shift(B,[5.5,0,0]),shift(A,[11,0,0])),[.11,.06,1],[0,-3,0],28.75,2020,522)
shot('night',triple.concat(shift(unpack('QW3'),[-1,-1.5,1.66]),shift(unpack('QW4'),[1.43,-2.72,1.76])),[-.24,.063,1],[.12,-3,1],13,1320,690,null,true)
shot('ring',unpack('QW3'),[.22,.14,1],[0,0,0],.99,680,625,[1005,707,195,239])
shot('drain',unpack('QW4'),[.21,.1,1],[0,0,0],1.29,680,625,[980,948,260,255])

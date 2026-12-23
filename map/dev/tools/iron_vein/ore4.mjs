// Run from this directory. Install jpeg-js 0.4.4 in the build environment.
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import jpeg from 'jpeg-js'
const base='map/dev/docs/weapon_refs/iron_vein/',dir=new URL('../../docs/weapon_refs/iron_vein/',import.meta.url)
fs.mkdirSync(dir,{recursive:true})
const cache={},log=console.log
const read=(path,bin=false)=>{
 let b=cache[path]??execFileSync('git',['show','45c15e9e7adbf2b7de5b0599b890fce43be21bbb:'+base+path],{maxBuffer:8000000})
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
const tex=decode(read('VN1_0.jpg',true)),report={}
const source=unpack("VN1o")
function build(name,lod){
 const old=unpack(name),t=[],ore=[],count=lod===0?10:lod===1?8:5
 function face(k,p,light=.28){
 let axis=unit(norm(p)),u=unit(cross(Math.abs(axis[1])>.88?[1,0,0]:[0,1,0],axis)),v=cross(axis,u)
 let a=p.map(x=>[dot(x,u)*300,dot(x,v)*300]),metal=/^[NP]/.test(k)
 let offset=[0,1].map(i=>{let c=a.map(x=>x[i]);return (i?(metal?10:405):645)-min(...c)+rand()*(364-max(...c)+min(...c))})
 let obj={k,p,uv:a.map(x=>mul(add(x,offset),1/1024)),col:p.map(()=>[light,light,light])}
 t.push(obj);if(metal)ore.push(obj)
 }
 function panel(k,p){
 let light=.115+.186*rand()
 if(!lod&&rand()<.28&&unit(norm(p))[2]>.26){
 let [a,b,c]=p,r=lerp(lerp(a,b,.048),c,.082),s=lerp(lerp(b,a,.048),c,.082)
 face(k,[a,b,s],.48);face(k,[a,s,r],.48);face(k,[r,s,c],light);face(k,[a,r,c],light);face(k,[s,b,c],light)
 }else face(k,p,light)
 }
 for(let i=1;i<=5;i++){
 let k='N'+i,original=source.filter(o=>o.k===k).map(o=>o.p)
 let z=max(...original.flat().map(x=>x[2])),bot=min(...original.flat().map(x=>x[2])),H=z-bot
 let center=original.flat().reduce((a,b)=>a[2]>=b[2]?a:b)
 let rim=original.filter(p=>p[2][2]===z).map(p=>p[0])
 let ring=Array.from({length:count},(_,j)=>rim[floor(j*10/count)])
 const point=(a,f,d)=>[mix(center[0],a[0],f),mix(center[1],a[1],f),z-H*d]
 const base=ring.map(a=>point(a,.9,.91)),edge=ring.map(a=>point(a,1,.412+rand()*.082))
 let levels=lod===0?(i===2||i===4?4:3):lod===1?(i===2||i===4?2:1):1
 let rings=[edge]
 for(let j=1;j<levels;j++){
 let f=1-j/levels
 rings.push(ring.map((a,b)=>point(a,f*(.91+.17*rand()),.414*f**1.62+.052*(rand()-.5)-(i===4&&a[1]>center[1]?.026:0))))
 }
 for(let j=0;j<count;j++){
 let q=(j+1)%count
 for(let d=1;d<levels;d++){
 let a=rings[d-1],b=rings[d]
 panel(k,[a[j],a[q],b[q]]);panel(k,[a[j],b[q],b[j]])
 }
 panel(k,[rings.at(-1)[j],rings.at(-1)[q],center])
 face(k,[edge[q],edge[j],base[j]],.174)
 face(k,[edge[q],base[j],base[q]],.149)
 face(k,[base[q],base[j],point(center,0,1)],.15)
 }
 // Closed irregular oxide bed follows the full broken perimeter.
 if(lod<2){
 let outer=ring.map(a=>point(a,1.15+rand()*.12,.47+rand()*.087))
 let inner=ring.map(a=>point(a,.81,.346+rand()*.045)),tail=ring.map(a=>point(a,1.06,1.26))
 let earth=(a,b,c)=>face('R'+i,[a,b,c],.43+rand()*.25)
 for(let j=0;j<count;j++){
 let q=(j+1)%count
 if(lod===0){
 earth(outer[j],outer[q],inner[j]);earth(inner[j],outer[q],inner[q]);earth(inner[j],inner[q],point(center,0,.41))
 earth(outer[q],outer[j],tail[j]);earth(outer[q],tail[j],tail[q]);earth(tail[q],tail[j],point(center,0,1.37))
 }else{
 earth(outer[j],outer[q],point(center,0,.263));earth(outer[q],outer[j],point(center,0,1.52))
 }
 }
 }
 }
 for(let f of old){
 if(f.k[0]==='S'&&lod===1)continue
 if(f.k[0]==='P')face(f.k,f.p,.19+rand()*.16)
 else if(f.k[0]==='S'||lod===2&&f.k[0]==='R')t.push(f)
 }
 let area=0,oxide=0
 for(let f of ore){
 f.area=hypot(...norm(f.p))*.5;area+=f.area
 let y=f.p.reduce((s,v)=>s+v[1],0)/3
 f.score=rand()-.088*y-.20*max(0,unit(norm(f.p))[2])
 }
 for(let f of ore.sort((a,b)=>b.score-a.score)){
 if(oxide+f.area>.128*area)continue
 oxide+=f.area;f.col=[[.27,.116,.062],[.255,.085,.038],[.225,.162,.123]]
 }
 report[name]={...exportMesh(name,t,['VN1_0.jpg','VN1_n.jpg','VN1_mr.jpg'],[2500,800,200][lod]),oxide:oxide/area}
}
;['VN1o','VN1om','VN1of'].forEach(build)
let all=unpack('VN1').concat(unpack('VN1o'))
for(const [key,eye,target,w] of [['front',[0,.093,1],[0,.73,0],3.74],['left',[-1,.23,1],[0,.74,0],3.95],['close',[.09,.24,1],[0,.666,.37],2.38]]){
 let im=render(all,tex,eye,target,w,1080,696,false,0)
 write('v4-'+key+'.jpg',encode(im,93))
}
write('v4.json',JSON.stringify(report,null,2));log(report)
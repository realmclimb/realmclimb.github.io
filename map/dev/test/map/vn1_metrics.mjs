// node map/dev/test/map/vn1_metrics.mjs [另一份工作樹的 map/dev/docs/weapon_refs/review/vn1]
// 不傳目錄則檢查本工作樹的 map/m。所有檢查完成後才回報失敗。
import {readFileSync} from 'node:fs'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
const dir=process.argv[2]||fileURLToPath(new URL('../../../m/',import.meta.url))
const read=name=>readFileSync(join(dir,name))
const json=name=>JSON.parse(read(name+'.json'))
const failures=[]
function check(ok,msg){if(!ok)failures.push(msg)}
function size(b){
 if(b[0]!==255||b[1]!==216)throw Error('missing JPEG header')
 for(let i=2;i<b.length-9;){
  if(b[i++]!==255)break
  while(b[i]===255)i++
  const tag=b[i++],n=b[i]*256+b[i+1]
  if([192,193,194].includes(tag))return [b[i+5]*256+b[i+6],b[i+3]*256+b[i+4]]
  if(n<2||tag===218)break
  i+=n
 }
 throw Error('bad JPEG')
}
function loadMesh(name){
 const d=json(name),node=d.nodes[0],p=d.meshes[node.mesh].primitives[0],data=read(d.buffers[0].uri)
 const buf=new DataView(data.buffer,data.byteOffset,data.byteLength)
 function accessor(id,n){
  const a=d.accessors[id],v=d.bufferViews[a.bufferView]
  const [get,len]=({5122:['getInt16',2],5123:['getUint16',2],5125:['getUint32',4],5126:['getFloat32',4]})[a.componentType]
  const offset=(a.byteOffset||0)+(v.byteOffset||0)
  return Array.from({length:a.count},(_,i)=>Array.from({length:n},(_,j)=>{
   const x=buf[get](offset+i*(v.byteStride||n*len)+j*len,true)
   return a.normalized?x/65535:x
  }))
 }
 if(node.rotation||node.matrix)throw Error('unsupported VN1 transform')
 const P=accessor(p.attributes.POSITION,3).map(a=>a.map((x,i)=>x*(node.scale?.[i]??1)+(node.translation?.[i]??0)))
 const uv=accessor(p.attributes.TEXCOORD_0,2),f=accessor(p.indices,1).flat()
 const mat=d.materials[p.material],dims=[mat.pbrMetallicRoughness.baseColorTexture,mat.normalTexture].map((t,i)=>{
  const file=d.images[d.textures[t.index].source].uri
  check(file===name+(i?'_n.jpg':'_0.jpg'),name+' shared texture '+file)
  return size(read(file))
 })
 const ids=new Map(),weld=P.map(v=>{const k=v.join();if(!ids.has(k))ids.set(k,ids.size);return ids.get(k)})
 const edges=new Map()
 let area=0,atlas=0
 for(let i=0;i<f.length;i+=3){
  const [a,b,c]=f.slice(i,i+3)
  const [x,y,z]=P[b].map((v,j)=>v-P[a][j]),[r,s,t]=P[c].map((v,j)=>v-P[a][j])
  area+=Math.hypot(y*t-z*s,z*r-x*t,x*s-y*r)/2
  atlas+=Math.abs((uv[b][0]-uv[a][0])*(uv[c][1]-uv[a][1])-(uv[b][1]-uv[a][1])*(uv[c][0]-uv[a][0]))/2
  for(const [l,h] of [[a,b],[b,c],[c,a]]){
   const m=weld[l],n=weld[h]
   if(m===n)continue
   const k=Math.min(m,n)*P.length+Math.max(m,n)
   if(!edges.has(k))edges.set(k,{l,h,count:0})
   edges.get(k).count++
  }
 }
 const open=[...edges.values()].filter(e=>e.count===1)
 const bottom=open.filter(({l,h})=>Math.max(P[l][1],P[h][1])<0)
 const length=bottom.reduce((v,{l,h})=>v+Math.hypot(...P[l].map((x,i)=>x-P[h][i])),0)
 const ymin=Math.min(...P.map(a=>a[1]))
 const density=dims.map(([w,h])=>Math.sqrt(w*h*atlas/area))
 console.log(name,{triangles:f.length/3,dims,pxPerMetre:density.map(Math.round),ymin,open:open.length,bottom:bottom.length,metres:length})
 check(!bottom.length,name+' bottom open '+bottom.length)
 if(!name.startsWith('VN1o'))check(ymin<=-.795,name+' shallow base '+ymin)
 check(density.every(x=>x>0&&Number.isFinite(x)),name+' UV density')
 return {P,f}
}
// 200 px/m 正交掃描。只計地上輪廓，滿礦用兩網格聯集。
function mask(meshes,angle){
 const out=new Uint8Array(1000*500)
 for(const {P,f} of meshes){
  const v=P.map(([x,y,z])=>[500+200*(Math.cos(angle)*x+Math.sin(angle)*z),200*y])
  if(v.some(([x,y])=>x<0||x>=1000||y>=500))throw Error('projection outside raster')
  for(let i=0;i<f.length;i+=3){
   const [a,b,c]=[v[f[i]],v[f[i+1]],v[f[i+2]]].sort((a,b)=>a[1]-b[1])
   for(let y=Math.max(0,Math.ceil(a[1]));y<c[1];y++){
    const [u,w]=y<b[1]?[a,b]:[b,c]
    const x=u[0]+(w[0]-u[0])*(y-u[1])/(w[1]-u[1])
    const r=a[0]+(c[0]-a[0])*(y-a[1])/(c[1]-a[1])
    out.fill(1,y*1000+Math.ceil(Math.min(x,r)),y*1000+Math.ceil(Math.max(x,r)))
   }
  }
 }
 return out
}
const rock=['VN1n','VN1','VN1f'].map(loadMesh),ore=['VN1on','VN1o','VN1of'].map(loadMesh)
for(const [label,parts,limit] of [['rock',[rock],.8],['ore',[ore],2.5],['full',[rock,ore],Infinity]]){
 const peak=[0,0]
 for(let j=0;j<16;j++){
  const maps=[0,1,2].map(l=>mask(parts.map(m=>m[l]),j*Math.PI/8))
  const delta=[0,1].map(l=>{
   const a=maps[l],b=maps[l+1]
   let diff=0,total=0
   for(let i=0;i<a.length;i++){diff+=a[i]^b[i];total+=a[i]|b[i]}
   const pct=100*diff/total
   peak[l]=Math.max(peak[l],pct)
   check(pct<=limit,label+' '+j*22.5+'° L'+l+' '+pct+'%')
   return pct.toFixed(3)
  })
  console.log(label,j*22.5,...delta)
 }
 console.log(label,'max %',peak)
}
if(failures.length)throw Error(failures.join('\n'))

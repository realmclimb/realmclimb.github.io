// node dev/tools/near20/density.cjs from map/. Only read the relevant near meshes.
const {execFileSync}=require('node:child_process')
const decoder=require('../../../cc/meshopt_decoder.js')
const read=f=>execFileSync('git',['show','HEAD:map/m/'+f],{maxBuffer:32<<20})
const scale={A21A:4.26,A21B:4.9,A21C:3.7}
const heights={A07:10.7,A08:19,A09:8.44,A10:9.9,A13:12.3,A14:6.75,A15:8.9,A16:7.25,A17:5.46,A18:7.2,...scale,A23:6.72,A24a:2.8,A24b:2.84,A24c:2.75}
function measure(name){
 const f=/^A(08|09|21)/.test(name)?'hqx/'+name+'n_x':name==='A18'?name:name+'n'
 const doc=JSON.parse(read(f+'.json')),buf=read(f+'.bin')
 function unpack(i){
  const a=doc.accessors[i],view=doc.bufferViews[a.bufferView],ext=view.extensions?.EXT_meshopt_compression
  const b=new Uint8Array(view.byteLength)
  if(!ext)b.set(buf.subarray(view.byteOffset,view.byteOffset+view.byteLength))
  else decoder.decodeGltfBuffer(b,ext.count,ext.byteStride,buf.subarray(ext.byteOffset,ext.byteOffset+ext.byteLength),ext.mode,ext.filter)
  return new ({5122:Int16Array,5123:Uint16Array,5125:Uint32Array}[a.componentType])(b.buffer)
 }
 const base=JSON.parse(read(name+'.json'))
 const extents=base.nodes.flatMap(n=>base.meshes[n.mesh].primitives.flatMap(p=>{
  const a=base.accessors[p.attributes.POSITION]
  return [a.min[1],a.max[1]].map(y=>n.translation[1]+y*n.scale[1])
 }))
 const h=Math.max(...extents)-Math.min(...extents)
 for(const node of doc.nodes)for(const p of doc.meshes[node.mesh].primitives){
  const k=(scale[name]||heights[name]/h)*node.scale[1]
  if(!doc.materials[p.material].normalTexture)continue
  const xyz=unpack(p.attributes.POSITION),uv=unpack(p.attributes.TEXCOORD_0),ix=unpack(p.indices)
  let sum=0
  const samples=[]
  for(let i=0;i<ix.length;i+=3){
   const a=ix[i],b=ix[i+1],c=ix[i+2]
   const edge=(j,q)=>xyz[j*4+q]-xyz[a*4+q]
   const cross=(u,v)=>edge(b,u)*edge(c,v)-edge(b,v)*edge(c,u)
   const x=cross(1,2),y=cross(2,0),z=cross(0,1),area=Math.hypot(x,y,z)
   if(!area||Math.abs(y)>.5*area)continue
   const u=j=>uv[j*2]-uv[a*2],v=j=>uv[j*2+1]-uv[a*2+1]
   const tex=Math.abs(u(b)*v(c)-u(c)*v(b))
   if(!tex)continue
   samples.push([Math.sqrt(tex/area)*2048/65535/k,area])
   sum+=area
  }
  samples.sort((a,b)=>a[0]-b[0])
  let w=0
  for(const [density,area] of samples){
   w+=area
   if(w>=sum/2){
    console.log(f,p.material,density.toFixed(1),(340/Math.tan(27*Math.PI/180)/density).toFixed(1))
    break
   }
  }
 }
}
decoder.ready.then(()=>Object.keys(heights).forEach(measure))

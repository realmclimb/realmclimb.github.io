// CPU only. Decode the original indexed triangles and reproduce the same
// area-weighted normals off the main thread. Do not rebuild them on LOD changes.
importScripts('../../cc/meshopt_decoder.js?v=fabafaaa29')
function normals(position,index,scale) {
  const p = Float32Array.from(position,x=>x/scale)
  const n = new Float32Array(p.length)
  for (let i=0;i<index.length;i+=3) {
    const a=3*index[i], b=3*index[i+1], c=3*index[i+2]
    const x=p[c]-p[b], y=p[c+1]-p[b+1], z=p[c+2]-p[b+2]
    const u=p[a]-p[b], v=p[a+1]-p[b+1], w=p[a+2]-p[b+2]
    const nx=y*w-z*v, ny=z*u-x*w, nz=x*v-y*u
    for (let k=i;k<i+3;k++) {
      const j=3*index[k]
      n[j]+=nx; n[j+1]+=ny; n[j+2]+=nz
    }
  }
  const out=new Int16Array(n.length)
  for(let j=0;j<n.length;j+=3){
    const f=32767/(Math.hypot(n[j],n[j+1],n[j+2])||1)
    for(let k=j;k<j+3;k++) out[k]=Math.round(n[k]*f)
  }
  return out
}
async function unpack(bytes,scale) {
  if (new Uint8Array(bytes)[0]===31 && new Uint8Array(bytes)[1]===139) {
    bytes=await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  }
  await MeshoptDecoder.ready
  const head=new Uint32Array(bytes,0,11), n=head[0], count=head[1]
  if(!n || n>100000 || !count || count>500000 || count%3) throw Error('invalid bank header')
  let start=44
  function decode(i,Type,size,stride,mode='ATTRIBUTES') {
    const data=new Uint8Array(Math.ceil(size*Type.BYTES_PER_ELEMENT/stride)*stride)
    const length=head[6+i]
    MeshoptDecoder.decodeGltfBuffer(data,data.length/stride,stride,new Uint8Array(bytes,start,length),mode)
    start+=length
    return new Type(data.buffer,0,size)
  }
  const p=decode(0,Int16Array,n*3,12)
  const uv=decode(2,Uint16Array,n*2,4)
  const color=decode(3,Uint8Array,n*3,12)
  const Index=n>65535?Uint32Array:Uint16Array
  const index=decode(4,Index,count,Index.BYTES_PER_ELEMENT,'INDICES')
  if(start!==bytes.byteLength || index.some(x=>x>=n)) throw Error('invalid bank indices')
  return {sphere:Array.from(new Float32Array(bytes,8,4)),arrays:[p,normals(p,index,scale),uv,color,index]}
}
self.onmessage=async ({data:{bytes,scale}})=>{
  try {
    const packet=await unpack(bytes,scale)
    self.postMessage(packet,packet.arrays.map(a=>a.buffer))
  } catch(e) { self.postMessage({error:e.message}) }
}

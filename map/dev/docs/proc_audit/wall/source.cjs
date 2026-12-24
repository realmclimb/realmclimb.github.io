// node source.cjs > /tmp/West218-source.json
const fs=require('node:fs'),path=require('node:path')
const map=path.resolve(__dirname,'../../../..')
const decoder=require(path.join(map,'cc/meshopt_decoder.js'))
const model=path.join(map,'m/WL1n')
const doc=JSON.parse(fs.readFileSync(model+'.json')),bin=fs.readFileSync(model+'.bin')
const {scale,translation}=doc.nodes[0]
function decode(index,read){
 const v=doc.bufferViews[doc.accessors[index].bufferView].extensions.EXT_meshopt_compression
 const {count,byteStride:s,byteOffset:b,byteLength:l}=v,data=Buffer.alloc(count*s)
 decoder.decodeGltfBuffer(data,count,s,bin.subarray(b,b+l),v.mode,v.filter)
 return Array.from({length:count},(_,i)=>read(data,i*s))
}
decoder.ready.then(()=>{
 const p=decode(0,(d,i)=>{
  const [x,y,z]=scale.map((k,j)=>4*(d.readInt16LE(i+j*2)*k+translation[j]))
  return [x*65/66,-z,y]
 })
 const u=decode(2,(d,i)=>[d.readUInt16LE(i)/65535,1-d.readUInt16LE(i+2)/65535])
 const t=decode(3,(d,i)=>d.readUInt16LE(i))
 process.stdout.write(JSON.stringify([p,u,t]))
})

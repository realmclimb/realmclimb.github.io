// 只調整 CWC 近模最後那片承托薄板的高度：node plate.mjs CWC.json 差值公尺
import {readFileSync,writeFileSync} from 'node:fs'
import {MeshoptDecoder as D,MeshoptEncoder as En} from 'meshoptimizer'
await D.ready;await En.ready
const f=process.argv[2],dy=+process.argv[3],j=JSON.parse(readFileSync(f)),dir=f.replace(/[^/]*$/,''),bin=readFileSync(dir+j.buffers[0].uri),A=j.accessors[0],bv=j.bufferViews[0],x=bv.extensions.EXT_meshopt_compression,n=A.count
const raw=new Uint8Array(n*8);D.decodeGltfBuffer(raw,n,8,bin.subarray(x.byteOffset,x.byteOffset+x.byteLength),'ATTRIBUTES')
const P=new Int16Array(raw.buffer),ix=j.bufferViews[3].extensions.EXT_meshopt_compression,I=new Uint8Array(ix.count*2);D.decodeGltfBuffer(I,ix.count,2,bin.subarray(ix.byteOffset,ix.byteOffset+ix.byteLength),'TRIANGLES')
const T=new Uint16Array(I.buffer);let best=[]
for(let t=0;t<T.length;t+=3){const a=T[t]*4,b=T[t+1]*4,c=T[t+2]*4,ar=Math.abs((P[b]-P[a])*(P[c+2]-P[a+2])-(P[c]-P[a])*(P[b+2]-P[a+2]));best.push([ar,t])}
best.sort((a,b)=>b[0]-a[0]);const vs=new Set();for(const[ar,t]of best.slice(0,2)){console.log('面積',ar*j.nodes[0].scale[0]**2/2);for(let k=0;k<3;k++)vs.add(T[t+k])}
const s=j.nodes[0].scale[1],ty=j.nodes[0].translation[1];for(const v of vs){const o=P[v*4+1];P[v*4+1]=Math.round(o+dy/s);console.log(v,(o*s+ty).toFixed(5),'->',(P[v*4+1]*s+ty).toFixed(5))}
const enc=En.encodeGltfBuffer(raw,n,8,'ATTRIBUTES',0),pad=Buffer.alloc((4-enc.length%4)%4),head=bin.subarray(0,x.byteOffset),tail=bin.subarray(x.byteOffset+x.byteLength+((4-x.byteLength%4)%4)),d=enc.length+pad.length-(x.byteLength+((4-x.byteLength%4)%4))
for(const b of j.bufferViews){const e=b.extensions?.EXT_meshopt_compression;if(e&&e.byteOffset>x.byteOffset)e.byteOffset+=d}
x.byteLength=enc.length;const out=Buffer.concat([head,enc,pad,tail]);j.buffers[0].byteLength=out.length;writeFileSync(dir+j.buffers[0].uri,out);writeFileSync(f,JSON.stringify(j));console.log('ok',bin.length,'->',out.length)

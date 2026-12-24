// Capture once in the full client with __dbg after loading, then pass JSON
// as argv[2]. Object positions are in Three.js scene coordinates.
// __dbg.scene.children.filter(o=>o.name.includes('橋台與引道')).map(o=>{
//   o.updateMatrixWorld(true)
//   return [o.name,o.position.toArray(),o.levels.map(({distance,object:m})=>{
//     const s=m.geometry.boundingSphere.clone().applyMatrix4(m.matrixWorld)
//     return [distance,m.geometry.index.count/3,s.center.toArray(),s.radius]
//   })]
// })
import T from 'three'
import {readFileSync} from 'node:fs'
const vector=p=>new T.Vector3(...p)
const banks=JSON.parse(readFileSync(process.argv[2])).map(([name,p,levels])=>({
 name,center:vector(p),levels:levels.map(([d,n,c,r])=>({d,n,s:new T.Sphere(vector(c),r)}))
}))
if(banks.length!==20)throw Error('missing banks')
const sum=(rows,fn)=>rows.reduce((a,b)=>a+fn(b),0)
const level=(b,d)=>b.levels.findLast(l=>d>=l.d)
const limits=[0,6,13,48,Infinity]
let upper=0,peak=0,all=0,views=0,pose
const camera=new T.PerspectiveCamera(55,16/9,.2,9000),frustum=new T.Frustum(),pv=new T.Matrix4()
for(const bank of banks){
 const c=bank.center
 // Classify by the nearest bank and its tier. Triangle inequality gives a
 // lower bound for each other distance, hence an upper triangle bound.
 for(let i=0;i<4;i++){
  const n=sum(banks,b=>level(b,Math.max(limits[i],c.distanceTo(b.center)-limits[i+1])).n)
  upper=Math.max(upper,n)
 }
 for(const r of [0,3,5.9,6.1,12.9,13.1,24,47.9])for(let k=0;k<16;k++){
  camera.position.copy(c)
  camera.position.x+=r*Math.cos(k*Math.PI/8)
  camera.position.z+=r*Math.sin(k*Math.PI/8)
  camera.position.y+=1.6
  const rows=banks.map(b=>level(b,b.center.distanceTo(camera.position)))
  all=Math.max(all,sum(rows,l=>l.n))
  for(let a=0;a<360;a+=5)for(const pitch of [-30,0,15]){
   camera.rotation.set(pitch*Math.PI/180,a*Math.PI/180,0,'YXZ')
   camera.updateMatrixWorld()
   frustum.setFromProjectionMatrix(pv.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
   views++
   const visible=rows.filter(l=>frustum.intersectsSphere(l.s))
   const n=sum(visible,l=>l.n)
   if(n>peak){
    peak=n
    pose=[camera.position.toArray(),a,pitch,visible.length,visible.map(l=>l.n)]
   }
  }
 }
}
console.log({views,peak,pose,all,upper})

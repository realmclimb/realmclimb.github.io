import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import T from 'three'

const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const start=html.includes('function groundBackdrop(')?'function groundBackdrop(':'const groundView='
const source=html.slice(html.indexOf(start),html.indexOf('let terrain,colNat'))
const build=new Function('THREE','NX','NY','g','camera','Q','QN',`
  const terrain={},FOG={},scene={fog:FOG,userData:{}},overSave=false
  ${source}
  prepareGround(g)
  return {v:groundView,updateGround,mirror:scene.userData.mirrorView}
`)
const nx=481,ny=441
const g=new T.BufferGeometry(),pos=new Float32Array(nx*ny*3),idx=new Uint32Array((nx-1)*(ny-1)*6)
// 指定崖塊的實測高低點。其餘格點使用平地，另可用實機 position.y 逐點回放。
const heights=process.env.RC_CLIFF_HEIGHTS?new Float32Array(readFileSync(process.env.RC_CLIFF_HEIGHTS).buffer):null
let p=0
for(let j=0;j<ny;j++)for(let i=0;i<nx;i++){
 const k=j*nx+i,x=i*2.5,y=j*2.5
 pos[k*3]=x-600; pos[k*3+2]=550-y
 pos[k*3+1]=heights?heights[k]:y>=920?74.18257:8.7147
 if(i+1<nx&&j+1<ny){
  idx.set([k,k+1,k+nx,k+1,k+nx+1,k+nx],p)
  p+=6
 }
}
g.setIndex(new T.BufferAttribute(idx,1))
g.setAttribute('position',new T.BufferAttribute(pos,3))

test('五檔來回轉鏡跨過霧裁面，崖塊仍連續、同一塊不改精度',()=>{
 const camera=new T.PerspectiveCamera(55,1040/800,.2,9000)
 camera.zoom=1.09319;camera.updateProjectionMatrix()
 for(const [q,depth] of Object.entries({low:500,mid:580,high:740,ultra:860,extreme:1000})){
  const {v,updateGround}=build(T,nx,ny,g,camera,{depth},q),tile=v.tiles[22*30+17]
  const fr=new T.Frustum(),vp=new T.Matrix4()
  // 沿鏡頭方向移動相機，讓同一地標跨過各檔原本的深度門檻。
  const dir=new T.Vector3()
  camera.rotation.set(-.172,-.333,0,'YXZ');camera.getWorldDirection(dir)
  for(const offset of new Set([0,580-depth])){
   camera.position.set(40.65,7.02,291.75).addScaledVector(dir,offset)
   const seen=new Map()
   let misses=0,changes=0,peak=0
   const angles=Array.from({length:81},(_,i)=>(293+i)/1000)
   for(const yaw of [.332,.334,.332,.334,...angles,...angles.reverse()]){
    camera.rotation.set(-.172,-yaw,0,'YXZ');camera.updateMatrixWorld()
    updateGround()
    fr.setFromProjectionMatrix(vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    if(!tile.on)misses++
    peak=Math.max(peak,v.low.drawRange.count/3)
    for(const t of v.tiles){
     if(!fr.intersectsBox(t.box))continue
     assert.ok(t.on,q+' '+yaw+' 漏掉視錐中的地形')
     if(seen.has(t)&&seen.get(t)!==t.draw)changes++
     seen.set(t,t.draw)
    }
   }
   console.log(q,offset,{misses,changes,peak})
   assert.equal(misses+changes,0)
  }
 }
})

test('遠景網格四邊與近景逐點共用，無反面或退化三角形',()=>{
 const {v}=build(T,nx,ny,g,null,{},'low')
 for(const tile of v.tiles){
  const {far,idx}=tile
  if(far===idx)continue
  const vertices=new Set(far)
  for(const k of idx){
   const x=pos[k*3],z=pos[k*3+2],{min,max}=tile.box
   if(x===min.x||x===max.x||z===min.z||z===max.z)assert.ok(vertices.has(k))
  }
  let area=0
  for(let i=0;i<far.length;i+=3){
   const a=3*far[i],b=3*far[i+1],c=3*far[i+2]
   const twice=(pos[b+2]-pos[a+2])*(pos[c]-pos[a])-(pos[b]-pos[a])*(pos[c+2]-pos[a+2])
   assert.ok(twice>0)
   area+=twice/2
  }
  assert.equal(area,idx.length/6*2.5**2)
 }
})

test('相機繞角色移動，遠景門檻附近不反覆換級',()=>{
 const camera=new T.PerspectiveCamera(55,1.3,.2,9000)
 const {v,updateGround}=build(T,nx,ny,g,camera,{},'mid')
 const tile=v.tiles.find(t=>t.far!==t.idx)
 const p=tile.box.getCenter(new T.Vector3())
 function approach(distance){
  camera.position.set(p.x,p.y,tile.box.max.z+distance)
  camera.updateMatrixWorld()
  updateGround()
  return tile.draw
 }
 assert.equal(approach(565),tile.idx)
 for(const d of [579,581,579,581,590])assert.equal(approach(d),tile.idx)
 assert.equal(approach(595),tile.far)
 for(const d of [579,581,570,581])assert.equal(approach(d),tile.far)
 assert.equal(approach(565),tile.idx)
})

test('主鏡頭看不到、倒影照得到的地塊仍要畫', () => {
  const camera = new T.PerspectiveCamera(50, 16/9, .2, 2000)
  const { v, updateGround, mirror } = build(T, nx, ny, g, camera, {}, 'mid'), fr = mirror.fr
  const look = (y) => { camera.position.set(0, 12, 0); camera.lookAt(0, y, -100); camera.updateMatrixWorld(); camera.matrixWorldInverse.copy(camera.matrixWorld).invert() }
  look(10); fr.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
  look(-160); updateGround()
  const alone = v.tiles.filter((t) => t.on).length
  mirror.on = true; updateGround()
  const wanted = v.tiles.filter((t) => fr.intersectsBox(t.box))
  assert.ok(wanted.length && wanted.every((t) => t.on))
  assert.ok(v.tiles.filter((t) => t.on).length > alone)
})

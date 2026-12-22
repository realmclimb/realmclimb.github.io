// 跑正式 walkTop、heroFloor 和 tryMove，保留橋下通道與正常跨階。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const part=(start,end)=>html.slice(html.indexOf(start),html.indexOf(end,html.indexOf(start)))
const east={x:691,y:592,c:-1,s:0,hl:9,hw:2.2,ta:10.627,tb:12.0714,th:.5}
function world(w,ground,x,y,h=ground){
 const P={X:x,Y:y,y:h,onG:true,vy:0,swim:false}
 const code=part('function walkNear(','// ===================== 物件')+
   part('function heroFloor(','// 格網、樹幹、膠囊共用接觸取樣')+
   ';({P,tryMove,heroFloor,ceiling:typeof deckCeiling==="function"?deckCeiling:null})'
 return runInNewContext(code,{
   P,WALK:[w],PLAZA:[],CELL:8,COLS:new Map(),gridH:()=>ground,L:(a,b,t)=>a+(b-a)*t,
   PR:.35,STEP:.6,BODY:1.55,MAXRISE:1,SW_D:1.078,waterAt:()=>-1,
   window:{},blocked:()=>false,treeBlocked:()=>false,mobBlockHero:()=>false
 })
}
test('燈房東坡側面不能走進板身，兩端仍可沿坡連走',()=>{
 const side=world(east,9.63,692,589.76)
 assert.equal(side.tryMove(692,589.86),false)
 const {P,tryMove,heroFloor}=world(east,10.577,700.1,592)
 for(const dir of [-1,1])for(let i=0;i<181;i++){
   assert.ok(tryMove(P.X+dir*.1,592))
   P.y=heroFloor(P.X,P.Y,P.y+.05)
   if(i===180)assert.ok(Math.abs(P.y-(dir===-1?east.tb:10.577))<.002)
 }
})
test('斜向棧道含板厚，橋下淨高足夠才可穿過，跳起不能穿板',()=>{
 const c=Math.SQRT1_2
 const deck={...east,x:40,y:40,c,s:c,ta:12,tb:12}
 for(const [feet,ok] of [[10,false],[9.8,true],[11.5,true]]){
   const w=world(deck,feet,40-2.23*c,40+2.23*c)
   assert.equal(w.tryMove(40-2.15*c,40+2.15*c),ok)
   if(feet===9.8)assert.equal(w.ceiling(40,40,feet),11.5)
 }
})
test('游泳貼岸可上原本可登的碼頭，頭頂有低板時不可鑽入',()=>{
 for(const [h,allowed] of [[1,true],[1.7,false]]){
  const w=world({...east,ta:h,tb:h},-2,692,589.76,0)
  w.P.swim=true
  assert.equal(w.tryMove(692,589.86),allowed)
 }
})

test('水門兩端從石墩斜走上板，腳下有實際木板，整段每半公尺對照網格',async()=>{
 const {default:T}=await import('three')
 const top=12.07139591217041,scene=new T.Scene(),WALK=[]
 const code=part('function plankGeo(','const bridgeParts=')+
  part('function gateDeck(','function rampUp(')+
  part('function walkNear(','// ===================== 物件')+
  part('function heroSoleAt(','function heroContactMake(')+
  'mats.wood=new THREE.MeshBasicMaterial();mats.stone=new THREE.MeshBasicMaterial();gateDeck(top);({walkTop,heroSoleAt})'
 const {walkTop,heroSoleAt}=runInNewContext(code,{
  CL:(x,a,b)=>Math.max(a,Math.min(b,x)),
  THREE:T,scene,WALK,top,PLAZA:[],CELL:8,COLS:new Map(),
  gridH:x=>x===700?10.576898193359376:x===604?11.716382751464844:8,
  L:(a,b,t)=>a+(b-a)*t,E:(x,y,z)=>new T.Vector3(x-600,z,550-y)
 })
 scene.updateMatrixWorld(true)
 const ray=new T.Raycaster()
 for(const side of [-1,1])for(const edge of [-1,0,1]){
  const start=652+side*30
  let h=top
  for(let i=-10;i<=180;i++){
   const s=i/10,x=start+side*s,y=592+edge*Math.max(.57,2.6-(s+1)*2.03/12.63)
   const next=walkTop(x,y,h+.05)
   assert.ok(Math.abs(next-h)<.02,'水門接縫失去支撐 '+[x,y,h,next])
   h=next
   if(s===9){
    const p={X:x,Y:y,y:h,onG:true}
    const foot=heroSoleAt(p)
    for(const dx of [-.23,.23])assert.ok(Math.abs(foot(x+dx-600,550-y)-walkTop(x+dx,y,h))<1e-6)
    assert.equal(heroSoleAt({...p,y:8}),undefined,'板下不能被吸上木坡')
    assert.equal(heroSoleAt({...p,onG:false}),undefined,'跳躍不鎖腳')
   }
   if(i%5||i<0)continue
   // 端點從內側 1 微米打射線，避免正好落在三角形外緣。
   ray.set(new T.Vector3(x-600-(s===18?side*1e-6:0),20,550-y),new T.Vector3(0,-1,0))
   const hit=ray.intersectObjects(scene.children).find(p=>p.face.normal.y>0)
   assert.ok(hit&&Math.abs(hit.point.y-h)<.00001,'板面與踩點不同高 '+[x,y,h,hit?.point.y])
  }
 }
})

test('鎖腳把承重點移回上坡時，補回那一段的高度差',async()=>{
 const {default:T}=await import('three')
 const {support}=await import('../../animation/support_v2.mjs')
 const group=new T.Group(),model=new T.Group(),foot=new T.Bone(),g=new T.BufferGeometry()
 foot.name='LeftFoot'
 g.setAttribute('position',new T.Float32BufferAttribute([0,0,0],3))
 g.setAttribute('skinIndex',new T.Uint16BufferAttribute([0,0,0,0],4))
 g.setAttribute('skinWeight',new T.Float32BufferAttribute([1,0,0,0],4))
 const skin=new T.SkinnedMesh(g,new T.MeshBasicMaterial())
 group.add(model);model.add(skin);skin.add(foot);skin.bind(new T.Skeleton([foot]))
 const solver=support(T,skin,true),ramp=x=>-.08*x
 for(const x of [0,.04]){
  model.position.set(0,0,0)
  foot.position.set(x,ramp(x),0)
  solver.solve(group,model,1/30,ramp,0,true,Infinity,ramp)
  const p=foot.getWorldPosition(new T.Vector3())
  assert.ok(Math.abs(p.x)<1e-6)
  assert.ok(Math.abs(p.y-ramp(p.x)-.002)<1e-6)
 }
})

test('水門東西兩端四個斜收口都朝外，接住側邊但不增加可走面',async()=>{
 const {default:T}=await import('three')
 const scene=new T.Scene(),WALK=[],top=12
 runInNewContext(part('function plankGeo(','const bridgeParts=')+
  part('function gateDeck(','function rampUp(')+
  'mats.wood=new THREE.MeshBasicMaterial();mats.stone=new THREE.MeshBasicMaterial();gateDeck(top)',{
   THREE:T,scene,WALK,top,gridH:x=>x<650?11.6:10.5,
   L:(a,b,t)=>a+(b-a)*t,E:(x,y,z)=>new T.Vector3(x-600,z,550-y)
  })
 scene.updateMatrixWorld(true)
 assert.equal(WALK.length,7)
 const trim=scene.children.filter(m=>m.geometry.attributes.position.count===12)
 assert.equal(trim.length,4)
 const ray=new T.Raycaster()
 for(const side of [-1,1]){
  const join=652+side*33.6
  const [wide,narrow]=WALK.filter(w=>w.sf==='plank'&&Math.sign(w.x-652)===side)
  assert.equal(wide.tb,narrow.ta)
  assert.equal(wide.hw,5.2/2+.2)
  assert.equal(narrow.hw,2.2)
  for(const sign of [-1,1])for(const u of [.01,.3,.75,.89]){
   const x=join+side*u,outer=.6*(1-u/.9)
   const h=narrow.ta+u*(narrow.tb-narrow.ta)/(narrow.hl*2)
   const cast=w=>{
    ray.set(new T.Vector3(x-600,20,-42+sign*(2+w)),new T.Vector3(0,-1,0))
    return ray.intersectObjects(trim)[0]
   }
   assert.ok(Math.abs(cast(.00001).point.y-h)<.00001)
   assert.ok(Math.abs(cast(outer/2).point.y-(h-.09*outer/1.2))<.00001)
   assert.equal(cast(outer+.001),undefined)
   ray.set(new T.Vector3(x-600,h-.3,-42+sign*3),new T.Vector3(0,0,-sign))
   assert.ok(Math.abs(ray.intersectObjects(trim)[0].distance-(1-outer))<.00001)
  }
 }
})

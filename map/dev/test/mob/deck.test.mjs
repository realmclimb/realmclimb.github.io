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
   PR:.35,STEP:.6,BODY:1.55,HEAD:1.75,CLEAR:1.7,MAXRISE:1,SW_D:1.078,waterAt:()=>-1,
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

test('水門兩端從橋台走上引道，腳下有實際石板，整段每半公尺對照網格',async()=>{
 const {default:T}=await import('three')
 const top=12.07139591217041,scene=new T.Scene(),WALK=[]
 const code=part('function plankGeo(','const bridgeParts=')+
  part('function gateRamp(','function rampUp(')+
  part('function walkNear(','// ===================== 物件')+
  part('function heroSoleAt(','function heroContactMake(')+
  'mats.wood=new THREE.MeshBasicMaterial();mats.stone=new THREE.MeshBasicMaterial();gateDeck(top);({walkTop,heroSoleAt})'
 const {walkTop,heroSoleAt}=runInNewContext(code,{
  CL:(x,a,b)=>Math.max(a,Math.min(b,x)),
  THREE:T,scene,WALK,top,PLAZA:[],CELL:8,COLS:new Map(),
  gridH:x=>x===700?10.576898193359376:x===604?11.716382751464844:8,
  L:(a,b,t)=>a+(b-a)*t,E:(x,y,z)=>new T.Vector3(x-600,z,550-y),
  PILES:[],colCircle:()=>{},soleGround:x=>x>82?9.2:11.7
 })
 scene.updateMatrixWorld(true)
 const ray=new T.Raycaster()
 for(const side of [-1,1])for(const edge of [-1,0,1]){
  const start=652+side*30
  let h=top
  for(let i=-10;i<=180;i++){
   const s=i/10,x=start+side*s,y=592+edge*Math.max(.57,2.25-(s+1)*1.68/12.63)
   const next=walkTop(x,y,h+.05)
   assert.ok(Math.abs(next-h)<.02,'水門接縫失去支撐 '+[x,y,h,next])
   h=next
   if(s===9){
    const p={X:x,Y:y,y:h,onG:true}
    const foot=heroSoleAt(p)
    for(const dx of [-.23,.23])assert.ok(Math.abs(foot(x+dx-600,550-y)-walkTop(x+dx,y,h))<1e-6)
    assert.equal(heroSoleAt({...p,y:8}),undefined,'板下不能被吸上坡')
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

test('倒柱只踩劇情外形，軟碰撞不接落腳，模型仍檢查身體外圈',()=>{
 const list=[],box={x:80,y:80,c:1,s:0,hl:1,hw:1,top:.5}
 const code=part('function solidHit(','function walkNear(')+
   part('function stuckPen(','function deckCeiling(')+
   ';({blocked,stuckPen,heroFloor,landingFloor})'
 const {blocked,stuckPen,heroFloor,landingFloor}=runInNewContext(code,{
   edgeEm:()=>0,pinHit:()=>0,inRock:()=>false,MCOFF:[],onStair:()=>false,
   WALKERS:[],P:{vy:0},CELL:8,COLS:new Map([[10010,list]]),PR:.35,STEP:.6,
   gridH:()=>0,walkTop:()=>0,__act2:{floor:()=>.2},
   mcolBlocks:()=>false,bodyRing:()=>[[.3,0]],ringHit:(_c,_x,_y,_z,dx)=>dx===.3
 })
 list.push({...box,own:1})
 assert.equal(blocked(80,80,0,true),false)
 assert.equal(stuckPen(80,80,0),0)
 assert.equal(heroFloor(80,80,0),.2)
 assert.equal(landingFloor(80,80,1,0),0)
 list[0]={...box,soft:1}
 assert.equal(landingFloor(80,80,1,0),0)
 list[0]=box
 assert.equal(landingFloor(80,80,1,0),.5)
 assert.equal(heroFloor(80,80,0),.5)
 list[0]={mesh:true}
 assert.equal(blocked(80,80,0,true),true)
 assert.equal(stuckPen(80,80,0),1)
})

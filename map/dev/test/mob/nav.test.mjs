// T116。以可控時鐘驗證分幀、主控權與無法直達時的落點。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'

const source=readFileSync(new URL('../../combat/combat.js',import.meta.url),'utf8')
const code=source.slice(source.indexOf('function chaseClear('),source.indexOf('function tryAimTurn('))
function fixture(){
 let t=0,calls=0
 const world={
  CL:(x,a,b)=>Math.max(a,Math.min(b,x)),L:(a,b,u)=>a+(b-a)*u,STEP:.6,walkNear(){},mobSupport:()=>0,gridH:()=>0,
  ang:a=>Math.atan2(Math.sin(a),Math.cos(a)),blocked:(x,y)=>Math.abs(x-4)<.3,slopeAt:()=>0,waterAt:()=>-2,
  mobFree(x,y){calls++;return !world.blocked(x,y)},
  performance:{now(){return t+=.02}}
 }
 const api=runInNewContext(code+';({navFollow,navTick,navQueue,detour})',world)
 const m={X:0,Y:0,cb:{st:'chase'}}
 function drain(){
  let n=0
  while(api.navQueue.length){api.navTick();assert.ok(++n<200)}
  return Array.from(m.cb.route.points)
 }
 return {world,m,api,drain,calls:()=>calls}
}
test('封閉長牆走到最近可達格，分幀後沿用路線；玩家移動才換目標',()=>{
 const {m,api,drain}=fixture()
 api.navFollow(m,8,0,.03)
 api.navTick()
 assert.ok(m.cb.route.job)
 assert.deepEqual(drain(),[3.5,0])
 const cached=m.cb.route
 api.navFollow(m,8.2,0,.03)
 assert.equal(cached,m.cb.route)
 api.navFollow(m,8,2,.03)
 assert.notEqual(cached,m.cb.route)
 assert.deepEqual(drain().slice(-2),[3.5,2])
})
test('主控權轉移時取消排隊，不再查碰撞；下一隻能沿用工作區',()=>{
 const {m,api,drain,calls}=fixture()
 api.navFollow(m,8,0,.03)
 api.navTick()
 const n=calls()
 m.net={follow:true}
 api.navTick()
 assert.equal(calls(),n)
 assert.equal(api.navQueue.length,0)
 m.net.follow=false;m.cb.route=null
 api.navFollow(m,2,0,.03)
 assert.deepEqual(drain(),[2,0])
})
test('陡坡與深水均不可抄近路，通道變更後重算',()=>{
 for(const key of ['slopeAt','waterAt']){
  const {m,world,api,drain}=fixture()
  world.blocked=()=>false
  api.navFollow(m,8,0,.03)
  assert.deepEqual(drain(),[8,0])
  world[key]=(x,y)=>Math.abs(x-4)<.3&&Math.abs(y)<2?1:0
  api.navFollow(m,8,0,.4)
  const path=drain()
  assert.ok(path.some((p,i)=>i%2&&Math.abs(p)>=2))
  assert.deepEqual(path.slice(-2),[8,0])
 }
})
test('中線剛露出牆角但身體轉不過去時繼續走原路點',()=>{
 const {m,world,api,drain}=fixture()
 api.navFollow(m,7,0,.03)
 drain()
 const target={X:7,Y:0}
 world.blocked=()=>false
 world.mobFree=()=>false
 assert.equal(api.detour(m,target,7,.03),true)
 assert.equal(m.cb.vx1,3.5)
 world.mobFree=()=>true
 assert.equal(api.detour(m,target,7,.03),false)
 assert.equal(m.cb.route,null)
})

test('脫戰回巢只需到巡邏圈，取消回巢時不再續算',()=>{
 const {m,api,drain,calls}=fixture()
 m.rad=2
 Object.assign(m.cb,{st:'roam',returning:true})
 api.navFollow(m,8,0,.03,true)
 // 圈內第一格 x=2.5，無須嘗試穿過 x=4 的長牆前往中心。
 assert.deepEqual(drain(),[2.5,0])
 m.cb.route=null
 api.navFollow(m,9,0,.03,true)
 m.cb.returning=false
 const before=calls()
 assert.deepEqual(drain(),[])
 assert.equal(calls(),before)
})

test('目標空隙小於一格時，最後一段側移不壓進玩家，也不放寬短咬距離',()=>{
 const {m,world,api,drain}=fixture()
 Object.assign(world,{
  ang:a=>Math.atan2(Math.sin(a),Math.cos(a)),
  capDistance:(_,x,y)=>Math.hypot(x,y)-2.58
 })
 m.head=0
 Object.assign(m.cb,{capW:.6,moves:{wolf_snap:{max:2.6,arc:.8}}})
 api.navFollow(m,0,2.75,.03,false,true)
 const path=drain()
 assert.equal(path.length,2)
 assert.equal(path[0],0)
 assert.ok(2.75-path[1]>=2.58&&2.75-path[1]<=2.6)
})

test('信號柱 #325 橫移半格擦到灌木時，第一段不能反覆走同一條路',()=>{
 const {m,world,api,drain}=fixture()
 Object.assign(world,{
  ang:a=>Math.atan2(Math.sin(a),Math.cos(a)),
  capDistance:(_,x,y)=>Math.hypot(x,y)-2.55,
  mobFree:(x,y)=>Math.hypot(x,y-.125)>.04
 })
 m.head=0
 Object.assign(m.cb,{capW:.6,moves:{wolf_snap:{max:2.6,arc:.8}}})
 api.navFollow(m,0,2.85,.03,false,true)
 const path=drain()
 assert.ok(path.length>=2)
 assert.notEqual(path[0],0)
 assert.ok(Math.hypot(path.at(-2),path.at(-1)-2.85)<=2.6)
})

test('水邊坡度格交界不因野獸起點的小數偏移而斷路',()=>{
 for(const [x,y] of [[-1.13,-1.01],[-1.03,-1.15]]){
  const {m,world,api,drain}=fixture()
  Object.assign(world,{
   blocked:()=>false,ang:a=>Math.atan2(Math.sin(a),Math.cos(a)),
   capDistance:(_,x,y)=>Math.hypot(x,y)-1.5,
   slopeAt:(x,y)=>(x<0)!==(y<0) ? .81 : 0
  })
  Object.assign(m,{X:x,Y:y,head:Math.PI/4})
  Object.assign(m.cb,{capW:.6,moves:{wolf_snap:{max:2.6,arc:.8},wolf_bite:{max:3.1}}})
  api.navFollow(m,2.4,2.4,.03)
  const path=drain()
  assert.ok(m.cb.route.bank)
  assert.ok(path.some((x,i)=>i%2===0&&x===0&&path[i+1]===0))
  assert.ok(path.at(-2)>0&&path.at(-1)>0)
 }
})

test('長距離回巢超出 48 m 搜尋窗口，分段接回而不越界',()=>{
 for(const [x,y] of [[50,-121],[-124,80],[0,90],[110,0]]){
  const {m,world,api,drain}=fixture()
  m.rad=3
  Object.assign(m.cb,{st:'roam',returning:true})
  world.blocked=()=>false
  let d=Math.hypot(x,y)
  for(let i=0;d>=6.4&&i<6;i++){
   api.navFollow(m,x,y,.03,true)
   const path=drain()
   assert.ok(path.length>=2)
   m.X=path.at(-2);m.Y=path.at(-1)
   m.cb.route=null
   const next=Math.hypot(x-m.X,y-m.Y)
   assert.ok(next<d)
   d=next
  }
  assert.ok(d<6.4)
 }
})

test('換手前遠離出生點超過 48 m，回巢搜尋保留起點並分段前進',()=>{
 for(const [tx,ty] of [[50,-121],[-50,121]]){
  const {m,world,api,drain}=fixture()
  world.blocked=()=>false
  m.rad=10
  Object.assign(m.cb,{st:'roam',returning:true})
  // 先驗起點在窗口內，避免舊版沿越界的父索引無限回溯。
  world.walkNear=(x,y)=>assert.ok(Math.abs(x-m.X)<=24&&Math.abs(y-m.Y)<=24)
  api.navFollow(m,tx,ty,.03,true)
  const path=drain()
  assert.ok(path.length>=2&&path.every(Number.isFinite))
  assert.ok(Math.hypot(path.at(-2)-tx,path.at(-1)-ty)<Math.hypot(tx,ty))
 }
})

test('夜鉤猞 #289 回巢時沿斜縫倒退，不轉身、不穿過後方阻擋',()=>{
 const {m,world,api,drain}=fixture()
 const h=Math.PI+.35,u=Math.sin(h),v=Math.cos(h)
 Object.assign(world,{
  ang:a=>Math.atan2(Math.sin(a),Math.cos(a)),capDistance:()=>10,
  mobFree:(x,y,m,a)=>a===h&&Math.abs(x*v-y*u)<.04&&Math.hypot(x,y)<1.25
 })
 Object.assign(m,{head:h,rad:6})
 Object.assign(m.cb,{st:'roam',returning:true,capW:.6,moves:{tiger_swipe:{max:2.6}}})
 api.navFollow(m,-11*u,-11*v,.03,true,true)
 const [x,y]=drain()
 assert.ok(m.cb.route.flank)
 assert.ok(x*u+y*v < -1.1 && world.mobFree(x,y,m,h))
})

test('野豬 #280 在衝撞射程外半格遇到陡岸，第一條路就先找側面',()=>{
 const {world,m,api}=fixture()
 Object.assign(m.cb,{capW:.6,moves:{boar_charge:{max:10.5}}})
 world.slopeAt=x=>x>6&&x<7?1:0
 api.navFollow(m,10.54,0,1/30)
 assert.equal(m.cb.route.bank,true)
 assert.equal(m.cb.route.flank,true)
})

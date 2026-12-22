// node --test dev/test/mob/close_cover.test.mjs
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {test} from 'node:test'
import {runInNewContext} from 'node:vm'
import {brushBlocked} from '../../animation/mob_surface.mjs'

const src=readFileSync(new URL('../../combat/combat.js',import.meta.url),'utf8')
const config=src.slice(src.indexOf('const MOBCB='),src.indexOf('const ang=a=>',src.indexOf('const MOBCB=')))
const code=src.slice(src.indexOf('function chaseClear('),src.indexOf('function placeTel('))
const shrub={x:0,y:0,t:'sb',s:1}
const grid=new Map([[0,[shrub]]]),rocks=new Map()
const {MOBCB,detour,aimMove,chooseMove,chaseClear,contactClear}=runInNewContext(config+code+';({MOBCB,detour,aimMove,chooseMove,chaseClear,contactClear})',{
  PR:.35, L:(a,b,t)=>a+(b-a)*t, CL:(x,a,b)=>Math.min(b,Math.max(a,x)),ang:a=>Math.atan2(Math.sin(a),Math.cos(a)),
  gridH:()=>0,blocked:()=>false,slopeAt:()=>0,waterAt:()=>0,
  WOLFMOD:{R:{brushBlocked}},rockGrid:rocks,CVG:grid,CVS:16,
  wildCover:(...args)=>brushBlocked(grid,16,...args)||brushBlocked(rocks,16,...args),
  mobFree:()=>false,mobSweep:()=>0,locoAnim:()=>{},mobHalf:()=>1,mobFront:()=>1,bodyHit:()=>false,hopCheck(){},bodyShut:()=>false,mobWidth:()=>.42,mobSupport:()=>0,townPad:()=>3,townGap:()=>99,STEP:.6,HERO_R:.36,capOn:()=>false,mobAccel(){},mobAccel(){},
})
for (const [sp,dist,move,behind] of [
  ['wolf',2.2,'wolf_snap'],['wolf',2.5,'wolf_snap'],['boar',2.6,'boar_spin'],
  ['boar',3.1,'boar_kick',true],['lynx',3.5,'tiger_swipe']
]) test(sp+' '+dist+' m 側邊灌木 24 方位與轉身受阻',()=>{
  let ready=0
  for(let i=0;i<24;i++){
    const a=i*Math.PI/12,u=Math.sin(a),v=Math.cos(a)
    const c={moves:MOBCB[sp].moves,cd:0,mcd:{},via:0}
    const m={sp,rig:{},cb:c,X:8,Y:8,head:a+(behind?Math.PI:0)}
    const target={X:8+u*dist,Y:8+v*dist}
    const x=8+u*dist/2,y=8+v*dist/2
    shrub.x=x;shrub.y=y
    assert.equal(detour(m,target,dist,1/30),dist/2>=.82+.35,'玩家未碰到灌木時正面仍擋')
    shrub.x=x+v*1.25;shrub.y=y-u*1.25
    c.cd=.2
    assert.equal(detour(m,target,dist,1/30),true,'冷卻時不跳過繞行')
    c.cd=0
    if(detour(m,target,dist,1/30))continue
    const key=chooseMove(m,dist,target)
    assert.equal(key,move)
    if(aimMove(m,c.moves[key],a,1/30))ready++
    if(c.moves[key].shape==='cone')assert.equal(aimMove(m,c.moves[key],a+1.5,1/30),false)
  }
  assert.equal(ready,24)
})
test('所有戰鬥物種的遠距突進仍要求全寬',()=>{
  assert.deepEqual(Object.keys(MOBCB).sort(),['boar','deer','ibex','lynx','wolf'])   // 12-21 加岩羊
  for(const sp of Object.keys(MOBCB)){
    shrub.x=9.25;shrub.y=10.5
    const m={sp,rig:{},cb:{moves:MOBCB[sp].moves,cd:0},X:8,Y:8,head:0}
    assert.equal(detour(m,{X:8,Y:13},5,1/30),true)
  }
})
for(const [sp,d,key] of [['wolf',2.5,'wolf_snap'],['lynx',4.3,'tiger_swipe'],['boar',2.5,'boar_spin']]){
 test(sp+' 玩家在灌木前緣、中心、背面或重疊草叢，24 方位只用近招',()=>{
  for(let i=0;i<24;i++)for(const offset of [-.95,-.3,0,.5,1]){
   const a=i*Math.PI/12,u=Math.sin(a),v=Math.cos(a)
   const target={X:8,Y:8}
   const c={moves:MOBCB[sp].moves,cd:0,mcd:{}}
   const m={sp,rig:{},cb:c,X:8-u*d,Y:8-v*d,head:a}
   shrub.x=8+u*offset;shrub.y=8+v*offset
   if(!offset)grid.get(0).push({x:8-u*1.2,y:8-v*1.2,s:1.2,t:'grass'})
   assert.equal(chaseClear(m,m.X,m.Y,8,8),false)
   assert.equal(detour(m,target,d,1/30),false)
   assert.equal(c.guard,false)
   assert.equal(chooseMove(m,d,target),key)
   if(!offset)grid.get(0).pop()
  }
 })
}
test('野豬 #249 走進灌木後可以向外旋身，但不能從裡面衝撞',()=>{
 const m={sp:'boar',rig:{},cb:{moves:MOBCB.boar.moves,cd:0,mcd:{}},X:8,Y:8,head:0}
 shrub.x=8;shrub.y=8.5
 assert.equal(chaseClear(m,8,8,8,10.8),false)
 assert.equal(detour(m,{X:8,Y:10.8},2.8,1/30),false)
 assert.equal(chooseMove(m,2.8,{X:8,Y:10.8}),'boar_spin')
 assert.equal(detour(m,{X:8,Y:13},5,1/30),true)
})
test('灌木和岩石重疊時，石頭仍擋住短招',()=>{
 const m={sp:'lynx',rig:{},cb:{moves:MOBCB.lynx.moves}}
 shrub.x=8;shrub.y=8
 rocks.set(0,[{x:8,y:6,radius:.5}])
 try{assert.equal(contactClear(m,8,4,8,8,4),false)}finally{rocks.clear()}
})

test('水邊岩石只擦到玩家外圈，限露出側短咬，不能從石後或石內命中',()=>{
  const c={moves:MOBCB.wolf.moves,cd:0,mcd:{}}
  const m={sp:'wolf',rig:{},cb:c,X:8,Y:8,head:0}
  const target={X:8,Y:10.5}
  const rock={x:8,y:13.05,radius:2.47}
  shrub.x=0;shrub.y=0
  rocks.set(0,[rock])
  try{
    assert.equal(chaseClear(m,8,8,8,10.5),false)
    assert.equal(detour(m,target,2.5,1/30),false)
    assert.equal(chooseMove(m,2.5,target),'wolf_snap')
    m.Y=7.5
    assert.equal(detour(m,target,3,1/30),true)
    m.Y=8;rock.y=12.9;c.route=null
    assert.equal(detour(m,target,2.5,1/30),true)
    rock.y=9.72;rock.radius=.7;c.route=null
    assert.equal(detour(m,target,2.5,1/30),true)
  }finally{rocks.clear()}
})

test('守候只保留到玩家移出掩蔽，移動後清掉失敗計數與路線',()=>{
  const c={moves:MOBCB.boar.moves,cd:0,mcd:{},route:{},failures:3,searchT:2,goalX:8,goalY:8.5,bestD:2.5}
  const m={sp:'boar',rig:{},cb:c,X:8,Y:6,head:0}
  shrub.x=8;shrub.y=8.5
  rocks.set(0,[{x:8,y:8.5,radius:.5}])
  try{assert.equal(detour(m,{X:8,Y:8.5},2.5,1/30),true)}finally{rocks.clear()}
  assert.ok(c.guard)
  assert.equal(c.route,null)
  assert.equal(detour(m,{X:8,Y:7.9},1.9,1/30),false)
  assert.equal(c.guard,false)
  assert.equal(c.failures,0)
})

test('野鹿後蹬判定使用自己的短招，灌木蓋住接觸面時也能命中',()=>{
  const m={sp:'deer',rig:{},cb:{moves:MOBCB.deer.moves}}
  shrub.x=8;shrub.y=8.8
  assert.equal(contactClear(m,8,6,8,8.3,2.3),true)
  shrub.y=8
  assert.equal(contactClear(m,8,6,8,8.3,2.3),true)
})

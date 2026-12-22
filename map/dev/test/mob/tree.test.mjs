import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
import {brushBlocked} from '../../animation/mob_surface.mjs'

// 直接使用玩家碰撞、野獸全身取樣與尋路拉直，不另外模擬樹的形狀。
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const combat=readFileSync(new URL('../../combat/combat.js',import.meta.url),'utf8')
function section(src,from,to){
 const i=src.indexOf(from),j=src.indexOf(to,i)
 assert.ok(i>=0&&j>i)
 return src.slice(i,j)
}
const code=[
 section(html,'const WALK=[];const PLAZA','function walkNear('),
 section(html,'const S1T=',',s1M=')+';',
 section(html,'const TCN=','function placeTrees('),
 section(combat,'const MOBPTS=','function mobReach('),
 section(combat,'const badGround=','function shortMove('),section(combat,'function navLine(','function navTick('),
 '({registerTrunk,TREECOL,treeCol,treeBlocked,blocked,mobFree,navLine,COLS})'
].join('\n')
function world(){
 return runInNewContext(code,{atob,WALKERS:[],mobBlockHero:()=>false,mobBodyBlock:()=>false,
  walkTop:()=>0,gridH:()=>0,slopeAt:()=>0,waterAt:()=>-1,edgeEm:()=>0,banksAt:()=>[],L:(a,b,t)=>a+(b-a)*t,
  WOLFMOD:{R:{brushBlocked}},CVS:16,CVG:new Map(),rockGrid:new Map()})
}
const wolf={sp:'wolf',rig:{},spec:{len:2},head:0,y:0}
for(const [t,s,x] of [['oak',4,1.35],['birch',5,1.5],['pine',10,1.5],['fir',10,1.5],['dead',5,1.55]]){
 test(t+' 樹幹和根部擋路，低枝下玩家、灰狼與尋路可通行',()=>{
  for(const r of [0,.75,2.3]){
   const w=world()
   w.treeCol({t,s,x:8,y:8,h:0,r})
   assert.equal(w.blocked(8,8,0),true)
   assert.equal(w.mobFree(8,8,wolf),false)
   assert.equal(w.navLine(wolf,8,5,8,11,0),false)
   assert.equal(w.blocked(8+x,8,0),false)
   assert.equal(w.treeBlocked(8+x,8,.75),false)
   assert.equal(w.mobFree(8+x,8,wolf),true)
   assert.equal(w.navLine(wolf,8+x,5,8+x,11,0),true)
   assert.equal(w.treeBlocked(8,8,s+1),false)
  }
 })
}
test('杉樹根部比主幹寬，角色在隔壁格仍碰得到',()=>{
 const w=world()
 w.treeCol({t:'fir',x:7.44,y:8,h:0,s:6,r:0})
 assert.equal(w.blocked(8.01,8,0),true)
 assert.equal(w.blocked(8.01,8,1.1),false)
})

test('郵筒旁的風歪枯樹對齊偏心主幹，枝下不擋',()=>{
 const w=world()
 w.registerTrunk(406.56,243.2,-Math.PI/2,-.12,4.3,4.3,4.3,0,w.TREECOL.S1W)
 assert.equal(w.blocked(406.56,243.2,0),true)
 assert.equal(w.blocked(406.56,245.3,0),false)
 assert.equal(w.navLine(wolf,404,245.3,409,245.3,0),true)
})

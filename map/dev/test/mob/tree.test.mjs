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
 '({ROOTS,rootPose,registerTrunk,TREECOL,treeCol,treeBlocked,blocked,mobFree,navLine,COLS})'
].join('\n')
function world(slope=0){
 return runInNewContext(code,{atob,soleGround:x=>(x+600)*slope,CL:(x,a,b)=>Math.max(a,Math.min(b,x)),WALKERS:[],mobBlockHero:()=>false,mobBodyBlock:()=>false,
  walkTop:()=>0,gridH:()=>0,slopeAt:()=>0,waterAt:()=>-1,edgeEm:()=>0,banksAt:()=>[],L:(a,b,t)=>a+(b-a)*t,
  WOLFMOD:{R:{brushBlocked}},CVS:16,CVG:new Map(),rockGrid:new Map()})
}
const wolf={sp:'wolf',rig:{},spec:{len:2},head:0,y:0}
for(const [t,s,x] of [['oak',4,1.35],['birch',5,1.5],['pine',10,1.5],['fir',10,1.5],['dead',5,2.1]]){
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

// 12-22 斜坡上的樹：根盤整圈入土，樹幹微傾，碰撞跟著樹幹偏。
// 這裡的頂點公式和 three 的「傾斜 × 朝向」四元數分開推導，兩邊對得上才算數。
const turn=([x,y,z,w],v)=>{
 const t=[2*(y*v[2]-z*v[1]),2*(z*v[0]-x*v[2]),2*(x*v[1]-y*v[0])]
 return [v[0]+w*t[0]+y*t[2]-z*t[1],v[1]+w*t[1]+z*t[0]-x*t[2],v[2]+w*t[2]+x*t[1]-y*t[0]]
}
test('坡地上的樹整圈根部入土，樹幹朝下坡微傾，平地的樹不動',()=>{
 for(const slope of [0,.2,.45,.7,1.1])for(const [t,s] of [['oak',5],['birch',13],['fir',20],['dead',7]])for(const r of [0,1.1,3.9]){
  const w=world(slope),e={t,s,x:20,y:20,h:20*slope,r}
  w.treeCol(e)
  const S=(()=>{const v=r*3.17%1,q=r*5.53%1;return [s*(.92+.16*v),s*(.94+.12*q),s*(1.08-.16*v)]})()
  const base=e.h-(.04*s),ring=w.ROOTS[t==='dead'?'S1W':t==='fir'?'FR':'TA']
  let top=-9
  for(let i=0;i<ring.length;i+=3){
   const [x,y]=turn(e.q,[ring[i]*S[0],ring[i+1]*S[1],ring[i+2]*S[2]])
   top=Math.max(top,base+y-(20+x)*slope)
  }
  assert.ok(top<=-.02,'根部離地 '+[t,s,slope,top])
  const lean=turn(e.q,[0,1,0])
  if(slope){
   assert.ok(lean[0]<-.01&&Math.abs(lean[2])<1e-9,'朝下坡傾')
   assert.ok(Math.acos(lean[1])<=.1401,'最多傾八度')
   assert.ok(Math.abs(lean[0]/lean[1]-e.lx)<1e-9)
  }else assert.equal(e.h,0)
 }
})
test('傾斜樹幹的碰撞中心隨高度移動',()=>{
 const w=world(.7),e={t:'fir',s:20,x:20,y:20,h:14,r:.4}
 w.treeCol(e)
 for(const up of [0,1.5,3]){
  const x=20+e.lx*(up+.9+(14-e.h)+.8)
  assert.equal(w.treeBlocked(x,20,14+up),true)
  const side=[-1,1].map(k=>{let d=0;while(w.treeBlocked(x+k*d,20,14+up))d+=.02;return d})
  assert.ok(Math.abs(side[0]-side[1])<.75,'中心偏掉 '+[up,...side])
 }
})

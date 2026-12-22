// 重播一側抵牆的貼身分離，沿用正式膠囊、掃掠和同伴碰撞。
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {runInNewContext} from 'node:vm'
const src=readFileSync(new URL('../../combat/combat.js',import.meta.url),'utf8')
const section=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)))
const logic=[
 section('const SEGP=', 'function heroGapAt('),
 section('const badGround=', 'function shortMove('), section('function mobSweep(', 'function mobUnstick('),
 section('const SEPA=', 'function cbUpdate('),
 '({mobSep,mobTurn,bodyGap,mobBodyBlock})'
].join('\n')
function scene(free){
 const mob=X=>({X,Y:0,head:0,sp:'wolf',g:{visible:true,position:{}},
   cb:{agg:true,st:'chase',lift:0,capW:.5,capB:.5,capF:.5}})
 const a=mob(0),b=mob(.8)
 const api=runInNewContext(logic,{
   MOBS:[a,b],CL:(x,l,h)=>Math.max(l,Math.min(h,x)),capOn:()=>false,
   slopeAt:()=>0,waterAt:()=>0,gridH:()=>0,
   mobFree:(x,y,m)=>free(x,y,m)&&!api.mobBodyBlock(m,x,y,m.head)
 })
 return {a,b,turn:api.mobTurn,step:api.mobSep,gap:()=>api.bodyGap(a,a.X,a.Y,a.head,b)}
}
test('一側抵牆時由另一側補足，不越牆也不超過原本分離上限',()=>{
 for(const flip of [false,true]){
  const {a,b,step,gap}=scene(x=>flip?x<=.8:x>=0)
  step()
  assert.equal(flip ? b.X : a.X,flip ? .8 : 0)
  assert.ok(gap()>=0,JSON.stringify([a.X,b.X,gap()]))
  assert.ok(Math.max(-a.X,b.X-.8)<=.3000001)
 }
})
test('正後方不通可沿斜面讓開，兩側無路時原地不穿牆',()=>{
 for(const angled of [true,false]){
  const {a,b,step,gap}=scene((x,y)=>angled&&Math.abs(y)>.01)
  step()
  if(angled)assert.ok(gap()>-.1)
  else assert.deepEqual([a.X,a.Y,b.X,b.Y],[0,0,.8,0])
 }
})
test('兩側暢通保持原對半推，遠端跟隨者不在本機推動',()=>{
 const {a,b,step}=scene(()=>true)
 step()
 assert.ok(Math.abs(a.X+.11)<1e-8&&Math.abs(b.X-.91)<1e-8)
 b.net={follow:true}
 a.X=0;b.X=.8
 step()
 assert.deepEqual([a.X,b.X],[0,.8])
})

test('單機追擊不可原地轉入同伴，旁邊清空後可轉',()=>{
 const {a,b,turn}=scene(()=>true)
 b.X=1.15
 turn(a,Math.PI/4)
 assert.equal(a.head,0)
 b.X=2
 turn(a,Math.PI/4)
 assert.equal(a.head,Math.PI/4)
})

test('骨架變長後斜退遇阻，利用剩餘路程沿障礙退出玩家膠囊',()=>{
 const code=[
  section('function capGap(', 'function separateLocalHero('),
  section('function heroGapAt(', 'function mobBlockHero('),
  section('const badGround=', 'function shortMove('), section('function mobSweep(', 'function mobUnstick('),
  section('const PUSHA=', 'function leapTouch('),
  '({heroPushOut,heroGapAt})'
 ].join('\n')
 for(const sealed of [false,true]){
  const m={X:.5,Y:0,head:0,cb:{capW:.6,capB:.6,capF:1.1}}
  const api=runInNewContext(code,{
   P:{X:0,Y:0},HERO_R:.36,CL:(x,l,h)=>Math.min(h,Math.max(l,x)),
   capOn:()=>true,gridH:()=>0,slopeAt:()=>0,waterAt:()=>0,
   mobFree:(x,y)=>y>.01&&y<.25&&(!sealed||x<.84)
  })
  api.heroPushOut(m,1,0,api.heroGapAt(m,0,0))
  assert.ok(m.Y>.01&&m.Y<.25&&Math.hypot(m.X-.5,m.Y)<=.6)
  if(sealed)assert.ok(m.X>.5&&m.X<.84)
  else assert.ok(api.heroGapAt(m,0,0)>=0)
 }
})

test('分離時斜向擦過圓端，最後一步不得把生物推入主角',()=>{
 const code=section('function capGap(', 'function separateLocalHero(')+
  section('const badGround=', 'function shortMove(')+section('function mobSweep(', 'function mobUnstick(')+';({mobSweep,capGap})'
 const {mobSweep,capGap}=runInNewContext(code,{
  P:{X:0,Y:0},HERO_R:.36,CL:(x,l,h)=>Math.min(h,Math.max(l,x)),
  capOn:()=>true,gridH:()=>0,slopeAt:()=>0,waterAt:()=>0,mobFree:()=>true
 })
 const m={X:1,Y:0,head:0,cb:{capW:.6,capF:0,capB:0}}
 assert.ok(mobSweep(m,.9,.2,undefined,true)>0)
 const gap=capGap(m,m.X,m.Y)
 assert.ok(gap>=0&&gap<.0001)
})

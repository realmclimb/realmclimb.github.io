// T197：以 19510 的地圖座標、量到的膠囊和原版路點重建，不依賴瀏覽器尋路耗時。
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const source = readFileSync(new URL('../../combat/combat.js', import.meta.url), 'utf8')
const section = (a, b) => source.slice(source.indexOf(a), source.indexOf(b, source.indexOf(a)))
const logic = [
  section('const MOBCB=', 'const ang=a=>'),
  section('function capGap(', 'function separateLocalHero('),
  section('function mobSweep(', 'function mobUnstick('),
  section('function chaseClear(', 'function placeTel('),
].join('\n')

function scene() {
  const P = { X: 572.3058996807517, Y: 363.69131522720204 }
  const world = {
    P, HERO_R: .36, PR: .35, CL: (x, a, b) => Math.min(b, Math.max(a, x)),
    ang: a => Math.atan2(Math.sin(a), Math.cos(a)), L: (a,b,t) => a+(b-a)*t,
    wildCover: () => true, WOLFMOD: {R:{brushBlocked:()=>false}}, rockGrid:{}, CVS:16,
    blocked: () => false, mobFree: () => true, mobSupport: () => 0, capOn: () => true,
    gridH: () => 0, slopeAt: () => 0, waterAt: () => 0, locoAnim() {},
  }
  const api = runInNewContext(logic+';({MOBCB,detour,aimMove,chooseMove,capGap,mobSweep,navFlank})',world)
  const m = { X:573.0175717699947,Y:365.76038644715607,head:3.1237759179027966,sp:'lynx',rig:{} }
  const r = {flank:true,escape:true,points:[m.X-.25,m.Y+.25],i:0,tx:P.X,ty:P.Y,x:m.X,y:m.Y,age:0,still:0,orbit:false}
  const c = m.cb = {...api.MOBCB.lynx, st:'chase', cd:0, mcd:{}, capW:.6,capF:1.454843746710409,capB:1.0781005163457784,
    route:r, lockT:.55,lockX:m.X,lockY:m.Y,capBlk:true}
  const d = Math.hypot(P.X-m.X,P.Y-m.Y)
  return { api,world,P,m,c,d,face:Math.atan2(P.X-m.X,P.Y-m.Y) }
}

test('19510：側移中點合法但第一步擦入膠囊，停止重算受阻路線並回原爪擊流程',()=>{
  const {api,P,m,c,d,face}=scene()
  assert.ok(api.capGap(m,m.X-.125,m.Y+.125)>0)
  const s=3.5/30/Math.SQRT2
  assert.ok(api.capGap(m,m.X-s,m.Y+s)<-.003)
  assert.equal(api.mobSweep(m,m.X-s,m.Y+s),0)
  assert.ok(c.capBlk)
  assert.equal(api.detour(m,P,d,1/30),false)
  assert.equal(c.route,null)
  assert.equal(api.chooseMove(m,d,P),'tiger_swipe')
  assert.equal(api.aimMove(m,c.moves.tiger_swipe,face,1/30),true)
  assert.equal(c.st,'chase')
})

test('冷卻、強制招、尚未受阻、實牆、深水與陡坡皆不可抄近路',()=>{
  for(const setup of [
    ({c})=>c.cd=.1, ({c})=>c.mcd.tiger_swipe=1, ({c})=>c.force=['tiger_lunge'],
    ({c})=>c.lockT=0, ({c})=>c.capBlk=false, ({world})=>world.blocked=()=>true,
    ({world})=>world.waterAt=()=>1, ({world})=>world.slopeAt=()=>1,
  ]){
    const a=scene()
    setup(a)
    assert.equal(a.api.detour(a.m,a.P,a.d,1/30),true,String(setup))
    assert.notEqual(a.c.aimKey,'tiger_swipe')
  }
})

test('卡牆後仍須在原扇形內才可按現有朝向預警，不能背向起手',()=>{
  const {api,m,c,world}=scene()
  world.mobFree=()=>false
  const move=c.moves.tiger_swipe, h=m.head
  assert.equal(api.aimMove(m,move,h+.9,1/30),false)
  c.lockT=1
  assert.equal(api.aimMove(m,move,h+.9,1/30),true)
  assert.equal(api.aimMove(m,move,h+move.arc+.13,1/30),false)
  assert.equal(api.aimMove(m,move,h+Math.PI,1/30),false)
  assert.equal(m.head,h)
})

test('斜縫中只有切線能通，保持原速滑行而不深入玩家膠囊',()=>{
  const {api,m,c,world,P}=scene()
  m.head=0
  P.X=m.X+.96-Number.EPSILON*m.X
  P.Y=m.Y-.1
  world.mobFree=(x,y,_,h)=>Math.abs(x-m.X)<1e-9 && (h===undefined||h===0)
  const before=api.capGap(m,m.X,m.Y), old=m.Y
  assert.equal(api.aimMove(m,c.moves.tiger_swipe,Math.atan2(.96,-.1),1/30),false)
  assert.ok(Math.abs(m.Y-old-2/30)<1e-9)
  assert.ok(api.capGap(m,m.X,m.Y)>=before)
})

test('斜縫沒有可走的鄰格時，沿身體軸線試退，不能越過中途的牆、水或高階差',()=>{
  for(const obstacle of ['無','牆','水','階差']){
    const {api,m,c,world,P}=scene()
    const h=m.head=.31, u=Math.sin(h), v=Math.cos(h)
    c.failures=0
    P.X=m.X+1.2*v
    P.Y=m.Y-1.2*u
    world.STEP=.35
    const past=(x,y)=>Math.hypot(x-m.X,y-m.Y)>.5
    world.mobFree=(x,y)=>Math.abs((x-m.X)*v-(y-m.Y)*u)<1e-8&&!(obstacle==='牆'&&past(x,y))
    world.waterAt=(x,y)=>+(obstacle==='水'&&past(x,y))
    world.mobSupport=(x,y)=>+(obstacle==='階差'&&past(x,y))
    const r={tx:P.X,ty:P.Y,wx:P.X,wy:P.Y,escape:true,points:[]}
    const job=api.navFlank(m,r)
    let step
    do{step=job.next()}while(!step.done)
    assert.equal(step.value,obstacle==='無',obstacle)
    assert.equal(r.points.length,obstacle==='無'?2:0)
    if(step.value){
      const [x,y]=r.points
      assert.ok(Math.abs((x-m.X)*v-(y-m.Y)*u)<1e-8)
      assert.ok(y<m.Y&&Math.hypot(P.X-x,P.Y-y)<=c.moves.tiger_swipe.max)
    }
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {letterFlock,senbaStart,senbaStep} from './senba.mjs'
import {V2} from './stats_v2_table.mjs'
import {paper} from '../render/letter_mesh.mjs'
const T=createRequire(import.meta.url)('three')
test('千羽迴信｜十二隻各飛一次、發射不跳位、結束無殘留',()=>{
 for(const fps of [15,60,144]){
  const scene=new T.Scene(),p=new T.Vector3(),fx=letterFlock(T,scene,V2.senba)
  const mesh=scene.children[0],s=senbaStart(),target={X:3,Y:3,cb:{h:.8},g:{position:new T.Vector3(3,0,-3)}}
  let count=0
  const world={enemies:()=>[target],dist:()=>4,alive:()=>true,launch(k){
    fx.launch(k,p)
    assert.equal(k.i,count++)
    assert.ok(Math.abs(Math.hypot(k.sx,k.sz)-1.31)<1e-6)
  },hit(){},damage:()=>1,poise(){},burst(){},distTo:()=>0}
  fx.frame(p,0,null,-.1);assert.ok(mesh.visible)
  fx.frame(p,0,null,null);assert.ok(!mesh.visible)
  for(let i=0;i<9*fps;i++){
    senbaStep(s,1/fps,world);fx.frame(p,0,s)
    if(s.t>.52&&s.t<.88)assert.equal(mesh.geometry.drawRange.count,36*(paper.bird.length+2*paper.wing.length))
    assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite))
  }
  assert.equal(count,12);assert.ok(!mesh.visible)
  fx.dispose();assert.equal(scene.children.length,0)
 }
})
test('遠端只接同一輪，離線清場',async()=>{
 const {peerLetters}=await import('../render/fx_senba.mjs')
 const actor={g:new T.Group(),f:0},peers=new Map([[5,actor]])
 const scene=new T.Scene(),remote=peerLetters(T,scene,V2.senba,()=>peers)
 remote.read(5,1,0,0);remote.read(5,1,0,0);remote.step(.61)
 assert.equal(scene.children.length,1)
 const mesh=scene.children[0],n=mesh.geometry.drawRange.count
 remote.read(5,2,1,[100,0,0]);remote.read(5,1,2,[99999,0,0]);remote.step(.4)
 assert.equal(mesh.geometry.drawRange.count,n)
 remote.read(5,1,1,[100,0,0]);remote.step(.4)
 assert.equal(mesh.geometry.drawRange.count,n*11/12)
 peers.clear();remote.step(.01);assert.equal(scene.children.length,0)
})
test('金箔隨命中展開，同一目標第四擊放大，失效後整批隱藏',()=>{
 const scene=new T.Scene(),p=new T.Vector3(),fx=letterFlock(T,scene,V2.senba)
 const s=senbaStart(),m={cb:{h:1},g:new T.Group()},batch=scene.children[0].children[0]
 const w={enemies:()=>[m],dist:()=>3,alive:()=>true,launch:k=>fx.launch(k,p),
   hit(){},damage:()=>1,poise(){},burst(){},distTo:()=>0}
 let peak=0
 for(let i=0;i<510;i++){
   senbaStep(s,1/60,w);fx.frame(p,0,s)
   const g=batch.geometry
   assert.ok(g.drawRange.count<=g.attributes.position.count)
   peak=Math.max(peak,g.drawRange.count)
 }
 assert.equal(s.cranes.filter(k=>k.landed).length,12)
 assert.deepEqual(s.cranes.filter(k=>k.burst).map(k=>k.i),[3,7,11])
 assert.ok(peak>0);assert.equal(scene.children[0].visible,false)
 fx.dispose()
})
test('雙端同一時鐘，晚到六格、移動、死亡、換代、重播、離線',async()=>{
 const {peerLetters,flightPacket}=await import('../render/fx_senba.mjs')
 const p=new T.Vector3(),actor={g:new T.Group(),f:0},peers=new Map([[2,actor]])
 const a=new T.Scene(),b=new T.Scene(),local=letterFlock(T,a,V2.senba)
 const s=senbaStart(),r=peerLetters(T,b,V2.senba,()=>peers,()=>10100)
 const m={g:new T.Group(),cb:{st:'roam',h:1,hp:10},net:{id:0,gen:1}}
 const queue=[];let hits=0
 const w={enemies:()=>[m],dist:()=>4,alive:()=>m.cb.st!=='dead',launch(k){
  local.launch(k,p);queue.push([k.i+1,flightPacket(k)])
 },hit(){hits++},damage:()=>1,poise(){},burst(){},distTo:()=>0}
 for(let i=1;i<174;i++){
  if(i===6)r.read(2,s.seq,0,10000)
  m.g.position.set(i/80,0,4)
  if(i===82)m.cb.st='dead'
  if(i===94){m.net.gen++;m.cb.st='roam'}
  if(i===120)m.net.gen++
  senbaStep(s,1/60,w);local.frame(p,0,s)
  for(const [k,v] of queue)r.read(2,s.seq,k,v,[m])
  if(i>6)r.step(1/60)
  if(i<7)continue
  const A=a.children[0].geometry,B=b.children[0].geometry
  assert.equal(A.drawRange.count,B.drawRange.count,'frame '+i)
  const l=A.attributes.position.array,h=B.attributes.position.array
  for(let j=0;j<A.drawRange.count*3;j++)assert.ok(Math.abs(l[j]-h[j])<.012,'frame '+i)
 }
 assert.equal(hits,2)
 peers.clear();r.step(.01);assert.equal(b.children.length,0)
 peers.set(2,actor);r.read(2,s.seq,0,10000);assert.equal(b.children.length,0)
 local.dispose()
})
test('私有怪轉向和死亡只更新軌跡，取消後不再補送',async()=>{
 const {guideLetters}=await import('./senba.mjs')
 const k={i:1,t:.6,m:{cb:{h:.6},g:new T.Group()}},s={seq:2,cranes:[k],t:.68},events=[]
 let alive=true
 const step=()=>guideLetters(s,{alive:()=>alive},(...v)=>events.push(v))
 step();s.t=.76;k.m.g.position.x=1;step()
 alive=false;step();step()
 assert.equal(events.length,3)
 assert.deepEqual(events[1],['thousand_cranes',2,14,[100,0,0]])
 assert.equal(events[2][3],0)
})
test('迴信｜雙層反向、信封停 120 ms 才放光柱、沒有場景光源',()=>{
  const scene=new T.Scene(),p=new T.Vector3(),fx=letterFlock(T,scene,V2.senba)
  const spin=i=>{
    const a={i,t:1},b={i,t:1.1}
    fx.launch(a,p);fx.launch(b,p)
    return a.sx*b.sz-a.sz*b.sx
  }
  assert.ok(spin(0)*spin(1)<0)
  const m={g:new T.Group(),cb:{h:.8}}
  const s={active:true,cranes:Array.from({length:4},(_,i)=>({i,t:.6*(i+1),m,done:true,landed:new T.Vector3(0,.8,-4),burst:i===3}))}
  function pillar(t){
    s.t=2.7+t
    fx.frame(p,0,s)
    const g=scene.children[0].children[0].geometry
    for(let i=0;i<g.drawRange.count;i++)if(Math.abs(g.attributes.brush.getW(i))>2)return true
    return false
  }
  assert.equal(pillar(.119),false)
  assert.equal(pillar(.23),true)
  assert.equal(pillar(1.26),false)
  scene.traverse(o=>assert.ok(!o.isLight))
  fx.dispose()
})
test('迴信｜雙環書寫、世界空間封口翻轉、四公尺外緣與護身輪廓釋放',()=>{
  const scene=new T.Scene(),actor=new T.Group(),p=actor.position,m={g:new T.Group(),cb:{h:.8}}
  const body=new T.SkinnedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial()),bone=new T.Bone()
  body.name='Mesh_0';actor.add(body);body.add(bone);body.bind(new T.Skeleton([bone]))
  const fx=letterFlock(T,scene,V2.senba),mesh=scene.children[0],batch=mesh.children[0].geometry
  const cast={active:true,t:0,cranes:[]}
  fx.frame(p,0,cast,null,actor)
  const early=batch.drawRange.count
  cast.t=.45;fx.frame(p,0,cast,null,actor)
  assert.ok(batch.drawRange.count>early)
  assert.equal(mesh.children[1].skeleton,body.skeleton)
  const pos=mesh.geometry.attributes.position
  m.g.position.z=-6
  cast.cranes=[{i:0,t:2.4,burst:true,done:true,landed:new T.Vector3(0,.8,-6),m}]
  cast.t=2.701;fx.frame(p,0,cast,null,actor)
  const v=new T.Vector3().fromBufferAttribute(pos,0)
  assert.ok(v.z < -5)
  cast.t=2.81;fx.frame(p,0,cast,null,actor)
  assert.ok(v.distanceTo(new T.Vector3().fromBufferAttribute(pos,0))>.14)
  cast.t=3.3;fx.frame(p,0,cast,null,actor)
  let max=0
  const a=batch.attributes.position
  for(let j=0;j<batch.drawRange.count;j++){
    if(Math.abs(a.getY(j)-.068)<1e-5)max=Math.max(max,Math.hypot(a.getX(j),a.getZ(j)+6))
  }
  assert.ok(Math.abs(max-V2.senba.burstR)<1e-5)
  let disposed=0
  mesh.children[1].material.addEventListener('dispose',()=>disposed++)
  fx.frame(p,0,null,null,actor)
  assert.equal(disposed,1);assert.equal(mesh.children.length,1)
  fx.dispose()
})

test('千羽迴信｜巨鶴正面展翼，外飛信封避開目標中線，結束時保留餘光，之後只退畫面',()=>{
  const scene=new T.Scene(),fx=letterFlock(T,scene,V2.senba)
  const m={g:new T.Group(),cb:{h:.8}},p=new T.Vector3()
  const g=scene.children[0].children[0].geometry
  const s={active:true,cranes:[{i:11,m,t:7.2,done:true,burst:true,landed:new T.Vector3(0,.8,0)}]}
  function sample(t){
    s.t=t
    fx.frame(p,0,s)
    assert.ok(g.drawRange.count<=g.attributes.brush.count)
    const {brush:b,dye:k,position:v}=g.attributes
    let envelopes=0,alpha=0
    for(let i=0;i<g.drawRange.count;i++){
      if(b.getX(i)<-3||b.getX(i)>-2)continue
      if(b.getY(i)<-2.625){
        if(v.getY(i)>2.2)continue // 展翼後從高處脫離的信紙，另測壽命
        assert.ok(Math.abs(b.getZ(i))>.75)
        envelopes++
      }else if(v.getY(i)>2.2&&Math.abs(b.getZ(i))>1.5){
        assert.equal(v.getX(i),0)
        alpha=Math.max(alpha,k.getW(i))
      }
    }
    assert.equal(envelopes,48)
    return alpha
  }
  assert.ok(sample(7.87)>.65)
  assert.ok(sample(7.99)>.95)
  s.active=false;s.t=8
  fx.frame(p,0,s,null,null,1/60)
  const top=()=>{
    let high=0
    for(let i=0;i<g.drawRange.count;i++)if(g.attributes.brush.getX(i)<-2&&g.attributes.dye.getW(i)>.1)high=Math.max(high,g.attributes.position.getY(i))
    return high
  }
  const y=top()
  assert.ok(y>2.5)
  fx.frame(p,0,null,null,null,.21)
  assert.ok(top()>y+.1)
  assert.equal(scene.children[0].geometry.drawRange.count,0)
  fx.frame(p,0,null,null,null,.38)
  assert.ok(scene.children[0].visible)
  for(let i=0;i<g.drawRange.count;i++)assert.ok(g.attributes.dye.getW(i)<.035)
  fx.frame(p,0,null,null,null,.02)
  assert.ok(!scene.children[0].visible)
  fx.dispose()
})

test('千羽迴信｜兩層從對側輪流離隊，日夜都保留尖筆、背光遮擋與完整容量',()=>{
  const scene=new T.Scene(),fx=letterFlock(T,scene,V2.senba),p=new T.Vector3()
  const old=globalThis.__gameTime
  try{
    for(let i=0;i<12;i+=4){
      for(let j=i;j<i+2;j++){
        const a={i:j,t:1},b={i:j+2,t:1}
        fx.launch(a,p);fx.launch(b,p)
        assert.ok(Math.hypot(a.sx+b.sx,a.sz+b.sz)<1e-5)
      }
    }
    const m={g:new T.Group(),cb:{h:.8}}
    const s={active:true,t:3.07,cranes:Array.from({length:4},(_,i)=>({i,t:.6*(i+1),m,done:true,landed:new T.Vector3(0,.8,-4),burst:i===3}))}
    const batch=scene.children[0].children[0].geometry
    const {position,brush,dye}=batch.attributes
    function sample(hour){
      globalThis.__gameTime={hour}
      fx.frame(p,0,s)
      assert.ok(batch.drawRange.count<=position.count)
      assert.ok(Array.from({length:batch.drawRange.count},(_,i)=>brush.getX(i)).some(x=>x>=4))
      let start=-1
      for(let j=0;j<batch.drawRange.count;j++)if(Math.abs(position.getY(j)-.047)<1e-6&&Math.abs(Math.hypot(position.getX(j),position.getZ(j))-3.84)<.5){start=j;break}
      assert.ok(start>=0)
      assert.ok(new T.Vector3().fromBufferAttribute(position,start).distanceTo(new T.Vector3().fromBufferAttribute(position,start+1))<1e-6)
      return dye.getW(0)
    }
    assert.ok(sample(12)>sample(22))
  }finally{fx.dispose();if(old===undefined)delete globalThis.__gameTime;else globalThis.__gameTime=old}
})

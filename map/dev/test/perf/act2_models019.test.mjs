import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import T from 'three'
import {createProps,propState,chest,fishing} from '../../game/act2_props.mjs'
import {movesFor,riseActor,riseSite} from '../../game/marsh_motion.mjs'
import {previewRock} from '../../render/cliff_model.mjs'

const raw=JSON.parse(readFileSync(new URL('../../../g/marsh_moves.json',import.meta.url)))
const env=()=>{
  const mesh=new T.Mesh(new T.BoxGeometry(1,.6,.8))
  mesh.geometry.deleteAttribute('normal')
  return {THREE:T,scene:new T.Scene(),gridH:x=>x<606?4:1,waterAt:()=>2,
    E:(x,y,z)=>new T.Vector3(x-600,z,550-y),mdl:async()=>mesh}
}
const delay=()=>new Promise(r=>setImmediate(r))
test('燈房箱體縮深，箱蓋單向打開，缺失法線補回',async()=>{
  const c=await chest(env())
  assert.ok(c.root.children[0].children[0].geometry.attributes.normal)
  assert.equal(c.root.children[0].scale.z,.9*.78)
  c.pose(0);assert.equal(Math.abs(c.hinge.rotation.x),0)
  c.pose(.43);assert.ok(c.hinge.rotation.x<-.7)
  c.pose(2);assert.equal(c.hinge.rotation.x,-1.67)
})
test('晚到的箱子不能回到下一幕，讀檔直接接續收線，落地、卸竿不留殘線',async()=>{
  const ctx=env(),p=createProps(ctx)
  p.sync({quest:'06',step:5});p.open()
  p.sync({quest:'07',step:3,count:2})
  await delay()
  const [box,line]=ctx.scene.children, [hook,board]=line.children
  assert.equal(box.visible,false)
  const rod={on:true,tip:new T.Vector3(5,5,-175)}
  const wire=new T.Line(new T.BufferGeometry().setFromPoints(Array.from({length:13},()=>new T.Vector3())))
  p.tick(.01,rod,wire,false)
  assert.ok(Math.abs(608.6-600-board.position.x)<1e-6)
  const pos=wire.geometry.attributes.position
  assert.ok(hook.position.distanceTo(new T.Vector3().fromBufferAttribute(pos,12))<.00001)
  assert.ok(wire.visible&&hook.visible)
  rod.on=false;p.tick(.1,rod,wire,false);assert.ok(!wire.visible&&!hook.visible)
  rod.on=true;p.sync({quest:'07',step:4});p.tick(.3,rod,wire,false)
  assert.ok(hook.visible)
  p.tick(.5,rod,wire,false)
  assert.ok(!hook.visible&&!wire.visible&&line.visible)
  assert.ok(board.position.y>3.9)
  p.sync({quest:'08',step:0});assert.equal(line.visible,false)
  p.dispose();assert.equal(ctx.scene.children.length,0)
})
test('關閉場景後延遲載入無效，三次拉板路徑不倒退',async()=>{
  const ctx=env(),p=createProps(ctx)
  p.sync({quest:'07',step:2});p.dispose();await delay()
  assert.equal(ctx.scene.children.length,0)
  const b=await fishing(ctx)
  let last=Infinity
  for(let i=0;i<=300;i++){
    const x=b.pose(i/100).x
    assert.ok(x<=last);last=x
  }
  assert.equal(propState({quest:'07',step:3,count:1}).pull,1)
})
const moves={
 boar_charge:{clip:'boar_charge',off:.2,wind:.78,strike:.6,recover:1.05},
 boar_spin:{clip:'boar_spin',off:.2,wind:.5,strike:.3,recover:.6,at:.14},
 boar_kick:{clip:'boar_kick',off:.2,wind:.4,strike:.2,recover:.5,at:.08}
}
test('八段動作符合既有 AI 時軸，根骨不會額外突進',()=>{
  assert.equal(Object.keys(raw).length,8)
  const clips=movesFor(T,raw,moves)
  for(const [key,m] of Object.entries(moves)){
    const c=clips[key]
    assert.ok(Math.abs(c.duration-m.off-m.wind-m.strike-m.recover)<.001)
    assert.ok(c.validate())
  }
  const root=c=>c.tracks.find(t=>t.name==='root.position').values
  assert.ok(root(clips.boar_charge).every((x,i)=>i%3!==2||Math.abs(x-root(clips.boar_idle)[2])<.01))
  assert.equal(clips.emerge.duration,2)
})
test('出水分身從水線追到岸邊，原首領不移動，2.2 秒後回收，乾地不播放',()=>{
  const ctx=env()
  ctx.THREE={...T,SkeletonUtils:{clone:g=>g.clone()}}
  ctx.gridH=x=>x>=672?4:1
  const g=new T.Group();g.add(new T.Group())
  const boss={g,acts:{emerge:{getClip:()=>new T.AnimationClip('emerge',2,[])}}}
  const r=riseActor(ctx,boss)
  const copy=ctx.scene.children[0],x=copy.position.x
  r.sample(1.92);assert.ok(copy.position.x>x&&g.position.x===0)
  r.sample(2.2);r.dispose();assert.equal(ctx.scene.children.length,0)
  assert.equal(riseSite(()=>4,()=>0),null)
})
test('崖壁僅在 cliffdev 載入，量化位置不丟失，退出回收',async()=>{
  const ctx=env(),cam=new T.PerspectiveCamera()
  ctx.scene.userData.pre=[]
  let count=0
  const load=async()=>{count++;const m=await ctx.mdl()
    const p=m.geometry.attributes.position
    m.geometry.setAttribute('position',new T.BufferAttribute(Int16Array.from(p.array,x=>x*10000),3,true))
    return m}
  const world={gridH:(x,y)=>y>900?65:15,cliffY:()=>900,ropes:[],bridges:[],falls:[],solidAt:()=>false}
  await previewRock(T,ctx.scene,cam,world,load,'')
  assert.equal(count,0)
  const v=await previewRock(T,ctx.scene,cam,world,load,'?cliffdev')
  assert.equal(count,1)
  assert.ok(v.slots.length&&ctx.scene.children.length===1)
  const box=ctx.scene.children[0].geometry.boundingBox
  assert.equal(box.max.x,.5)
  v.dispose();assert.equal(ctx.scene.children.length+ctx.scene.userData.pre.length,0)
})

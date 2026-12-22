import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import T from 'three'
import {createProps,propState,chest,fishing} from '../../game/act2_props.mjs'
import {movesFor,riseActor,riseSite} from '../../game/marsh_motion.mjs'
import {reserved} from '../../render/cliff.mjs'
import {previewRock,rockLayout} from '../../render/cliff_model.mjs'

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
  c.pose(2);assert.equal(c.hinge.rotation.x,-1.90)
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
  assert.ok(v.slots.length&&ctx.scene.children.length===2)
  for(const item of v.slots)assert.ok(item.matrix.determinant()>0)
  const [normal,mirror]=ctx.scene.children.map(m=>m.geometry)
  const tri=new T.Triangle()
  for(const geom of [normal,mirror]){
    const pt=geom.attributes.position
    const vertices=[0,1,2].map(i=>new T.Vector3().fromBufferAttribute(pt,geom.index.getX(i)))
    tri.set(...vertices)
    const n=new T.Vector3().fromBufferAttribute(geom.attributes.normal,geom.index.getX(0))
    assert.ok(tri.getNormal(new T.Vector3()).dot(n)>.99)
  }
  const box=ctx.scene.children[0].geometry.boundingBox
  assert.equal(box.max.x,.5)
  v.dispose();assert.equal(ctx.scene.children.length+ctx.scene.userData.pre.length,0)
})

test('06 實際木箱與蓋子閉合外框對齊，掀起全程由分隔平面驗證不穿箱',async()=>{
  const ctx=env()
  ctx.mdl=async name=>{
    const gltf=JSON.parse(readFileSync(new URL('../../../m/'+name+'.json',import.meta.url)))
    const n=gltf.nodes[0],a=gltf.accessors[0],b=gltf.bufferViews[a.bufferView]
    const bytes=Buffer.from(gltf.buffers[0].uri.split(',')[1],'base64')
    const pos=new Float32Array(a.count*3)
    for(let i=0;i<a.count;i++)for(let k=0;k<3;k++){
      pos[3*i+k]=bytes.readInt16LE(b.byteOffset+i*b.byteStride+2*k)*n.scale[k]
    }
    const geometry=new T.BufferGeometry()
    geometry.setAttribute('position',new T.BufferAttribute(pos,3))
    geometry.setAttribute('normal',new T.BufferAttribute(new Float32Array(pos.length),3))
    return new T.Mesh(geometry)
  }
  const {hinge,root,pose}=await chest(ctx)
  root.position.setScalar(0)
  root.rotation.y=0
  root.updateMatrixWorld(true)
  const body=new T.Box3().setFromObject(root.children[0])
  const lid=new T.Box3().setFromObject(hinge)
  assert.ok(Math.abs(lid.min.y-body.max.y-.0005)<1e-6)
  assert.ok(Math.abs(lid.min.x-body.min.x)<1e-6)
  assert.ok(Math.abs(lid.max.z-body.max.z-.002)<1e-6)
  // 在箱蓋與箱體夾角的平分面法線投影所有頂點，分隔整個凸包也就分隔所有三角形。
  const v=new T.Vector3(),axis=new T.Vector3()
  function support(o,sign){
    const m=o.getObjectByProperty('isMesh',true),p=m.geometry.attributes.position
    let max=-Infinity
    for(let j=0;j<p.count;j++){
      v.fromBufferAttribute(p,j).applyMatrix4(m.matrixWorld)
      max=Math.max(max,sign*v.dot(axis))
    }
    return max
  }
  for(let i=0;i<=120;i++){
    pose(.86*i/120)
    root.updateMatrixWorld(true)
    const a=hinge.rotation.x/2
    axis.set(0,Math.cos(a),Math.sin(a))
    const gap=-support(hinge,-1)-support(root.children[0],1)
    assert.ok(gap>0&&gap<.01,'第 '+i+' 格分隔距離 '+gap)
  }
})
test('惠斯崖按最終佔地讓路，鏡像交錯、變高與頂塊可重現',()=>{
  const world={gridH:(x,y)=>y>900?65:15,cliffY:()=>900,ropes:[],bridges:[],falls:[],solidAt:()=>false}
  const {slots}=rockLayout(world)
  const walls=slots.filter(p=>p.w>13)
  assert.ok(walls.length>30&&slots.length>walls.length)
  assert.deepEqual(rockLayout(world).slots,slots)
  for(const [i,p] of walls.entries()){
    assert.ok(Math.abs(p.h/65-1)<=.15001)
    if(!i)continue
    const prev=walls[i-1],d=Math.abs(prev.y-p.y)
    assert.ok(d>=1&&d<=2)
    assert.ok(Math.abs((p.x-prev.x)/p.w-.85)<1e-6)
    assert.ok(Math.abs(Math.abs(prev.angle-p.angle)-Math.PI)<1e-6)
  }
  const plan=rockLayout({...world,ropes:[{a:[390,898],b:[392,905]}],solidAt:x=>x>430&&x<435})
  assert.ok(plan.blocked.length)
  for(const p of plan.slots){
    const width=p.w*Math.cos(p.bank)+p.h*Math.abs(Math.sin(p.bank))
    assert.ok(!reserved(p.x,p.y,Math.hypot(width,p.depth)/2,plan.paths))
  }
})

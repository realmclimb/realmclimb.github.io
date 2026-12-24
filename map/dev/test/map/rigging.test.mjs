import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import T from 'three'
import {route,cablePath,rigging,tier} from '../../render/rigging.mjs'

const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')
const data=JSON.parse(readFileSync(new URL('../../../m/Rigging.json',import.meta.url)))
const V=T.Vector3
const lerp=(a,b,t)=>a+(b-a)*t
function error(r,start,end) {
  const p=new V(),a=new V(),b=new V()
  r.frame(0,p,a,b)
  const e=p.distanceTo(start)
  r.frame(r.length,p,a,b)
  return Math.max(e,p.distanceTo(end))
}

test('拉柱 97 格沿用原本兩端，不因索圈轉向偏移',()=>{
  const p0=new V(), p1=new V(104.81559,9.30821,-111.84361)
  const g=new T.Group()
  g.position.set(97,4,-105)
  const path=new T.LineCurve3(g.position,p1)
  const rope=new T.Mesh(new T.TubeGeometry(path,12,.05,6))
  const cord={p0,p1,axis:new V(),side:new V(),normal:new V()}
  const src=html.slice(html.indexOf('function a2RopeTo(u)'),html.indexOf('// ---- 07 釣線'))
  const haul=Function('A2P','A2M','A2UP','L',src+';return a2RopeTo')({g,rope,cord},
    {L7:{rope:.8},shaftLen:()=>8,shaftR:()=>.4},new V(0,1,0),lerp)
  let worst=0
  for(let i=0;i<=96;i++) {
    g.rotation.z=lerp(1.53,.22,i/96)
    haul(i/96)
    worst=Math.max(worst,error(cablePath(T,rope),p0,p1))
  }
  console.log('haul mm',worst*1000)
  assert.ok(worst<.01)
})

test('拋竿、拉緊、零長，繩心不脫離竿尖與鉤子',()=>{
  const src=html.slice(html.indexOf('let A2LINE=null'),html.indexOf('function a2Cast()'))
  const tip=new V(7.03,3.96,-176.2), rod={on:true,tip,cast:0}
  const scene=new T.Scene(), E=(x,y,h)=>new V(x-600,h,550-y)
  const line=Function('THREE','A2ROD','scene','A2M','E','waterAt','gridH',src+';return a2Line')(
    T,rod,scene,{hookFly:t=>t},E,()=>1,()=>0)
  let worst=0
  for(let i=0;i<=73;i++) {
    const taut=i===73, u=rod.cast=Math.min(1,i/72)
    tip.x+=.001
    line(true,taut)
    const a=scene.children[0].geometry.attributes.position
    const r=route(T,Array.from({length:13},(_,j)=>new V().fromBufferAttribute(a,j)),.0017)
    if(!i){assert.equal(r,null);continue}
    const end=tip.clone().lerp(E(615,725,1.02),u)
    if(!taut) end.y-=.4*u
    else assert.ok(r.p[6].y<(tip.y+end.y)/2)
    worst=Math.max(worst,error(r,tip,end))
  }
  console.log('cast mm',worst*1000)
  assert.ok(worst<.01)
})

test('三級預建，跨級與隱藏重現不更新任何幾何緩衝區',async()=>{
  const scene=new T.Scene()
  globalThis.createImageBitmap=async()=>({})
  const rig=await rigging(T,scene,{getDrawingBufferSize:v=>v.set(1280,720)},
    async()=>({json:()=>data,blob:()=>null}),()=>new T.MeshPhongMaterial())
  rig.climb(t=>[600,550,6*t],6)
  const points=Array.from({length:13},(_,i)=>new V(i/2,0,0))
  const line=new T.Line(new T.BufferGeometry().setFromPoints(points))
  const tube=()=>new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),12,.05,6))
  const p={slack:tube(),tie:new T.Group()}
  p.tie.add(tube(),tube())
  assert.deepEqual([1,8,24].map(d=>tier(d)),[0,1,2])
  const snapshot=()=>scene.children.map(({geometry:g})=>
    [g.id,g.index.version,...Object.values(g.attributes).map(a=>a.version)])
  function counts(){
    return scene.children.filter(m=>m.visible).map(({geometry:g})=>
      g.groups.length?g.groups.reduce((n,x)=>n+x.count,0):g.drawRange.count)
  }
  rig.update(new V(0,0,1),p,line)
  const original=snapshot()
  for(const {geometry:g} of scene.children){
    assert.ok(g.attributes.position.array.every(Number.isFinite))
    assert.ok(g.index.array.every(j=>j<g.attributes.position.count))
  }
  for(const d of [8,24,1]){
    const before=counts()
    for(let j=0;j<8;j++){
      const prev=counts()
      rig.update(new V(0,0,d),p,line)
      assert.deepEqual(snapshot(),original)
      assert.ok(counts().filter((n,i)=>prev[i]!==n).length<=1)
    }
    assert.ok(counts().every((n,i)=>n>0&&(d===1?n>before[i]:n<before[i])))
  }
  line.visible=p.slack.visible=p.tie.visible=false
  rig.update(new V(),p,line)
  assert.deepEqual(scene.children.filter(m=>m.visible).map(m=>m.name),['攀繩'])
  line.visible=p.tie.visible=true
  rig.update(new V(),p,line)
  assert.equal(counts().length,3)
  assert.deepEqual(snapshot(),original)
})

import {climb,Shape} from '../../render/bridge_base.mjs'
test('攀繩各級成品截面中心與兩端原木樁繫點相差小於 1 公分',async()=>{
  const scene=new T.Scene()
  globalThis.createImageBitmap=async()=>({})
  const rig=await rigging(T,scene,{},async()=>({json:()=>data,blob:()=>null}),()=>new T.MeshPhongMaterial())
  const low=[454,884],high=[455,918],ground=(_,y)=>y>900?75.02:15.41
  const line=t=>[454+t,884+34*t,15.41+60.61*t]
  let start,end,length
  climb(new Shape(),new Shape(),{low,high,line,ground,fine:true,seed:1,rig:(path,len,loop)=>{
    if(loop) return
    const world=([x,y,h])=>new V(x-600,h,550-y)
    start=world(path(0));end=world(path(1));length=len
    rig.climb(path,len)
  }})
  let worst=0
  for(const [level,d] of [1,8,24].entries()) {
    // Only the first and last span are measured. Place the eye at each end.
    for(const [side,anchor] of [start,end].entries()){
      for(let i=0;i<32;i++)rig.update(anchor.clone().add(new V(d,0,0)),{},null)
      const g=scene.getObjectByName("攀繩").geometry,ring=data.seams[level]
      const group=g.groups.at(side?-1:0)
      const indices=g.index.array.subarray(group.start,group.start+group.count)
      let last=0
      for(const i of indices) last=Math.max(last,i)
      const tail=length-(3.1+4.5*Math.floor((length-3-3.1)/4.5))
      const knots=1+Math.floor((tail-1)/1.5)
      const base=side ? last+1-data['hitch'+level][0].length/6*knots-data['lay'+level][0].length/6 : indices[0]
      const center=new V()
      for(const pair of ring) center.add(new V().fromBufferAttribute(g.attributes.position,base+pair[side]))
      worst=Math.max(worst,center.divideScalar(ring.length).distanceTo(anchor))
    }
  }
  console.log('cliff mm',worst*1000)
  assert.ok(worst<.01)
})

test('進場等橋底、攀繩及動態繩上傳，視野外也送出，繪製失敗仍還原',async()=>{
  assert.match(html,/const bridgeReady=buildBridgeBases\(\)[\s\S]+await Promise\.all\(\[towerReady,bridgeReady\]\);[\s\S]+if\(CCMODE\)msg\('準備創角/)
  assert.match(html,/rig\?\.prepare\(A2P\)[^\n]+\s+if\(rig\)try\{rig.warm\(\)/)
  const scene=new T.Scene(),prev={}
  let target=prev,fail=false
  const renderer={
    getRenderTarget:()=>target,setRenderTarget:t=>target=t,
    render(s){
      assert.equal(target.width,1)
      assert.equal(s.children.length,3)
      for(const m of s.children){
        assert.ok(!m.frustumCulled&&m.visible)
        assert.ok(scene.children.some(o=>!o.visible&&o.geometry===m.geometry))
        assert.equal(m.geometry.drawRange.count,3)
      }
      if(fail)throw Error('test')
    }
  }
  globalThis.createImageBitmap=async()=>({})
  const rig=await rigging(T,scene,renderer,async()=>({json:()=>data,blob:()=>null}),()=>new T.MeshPhongMaterial())
  rig.climb(t=>[454,884+t*34,15+61*t],70)
  rig.prepare({})
  const state=()=>scene.children.map(m=>[m.visible,m.geometry.drawRange.start,m.geometry.drawRange.count])
  const before=state()
  rig.warm()
  assert.equal(target,prev)
  assert.deepEqual(state(),before)
  fail=true
  assert.throws(()=>rig.warm(),/test/)
  assert.equal(target,prev)
  assert.deepEqual(state(),before)
})

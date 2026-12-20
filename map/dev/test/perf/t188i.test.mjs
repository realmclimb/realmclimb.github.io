import test from 'node:test'
import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {readFileSync} from 'node:fs'
import {createDetail} from '../../render/detail.mjs'
const T=createRequire(import.meta.url)(process.env.THREE||'three')
const html=readFileSync(new URL('../../../index.html',import.meta.url),'utf8')

test('小地圖靜止 240 幀只畫 40 次，移動、轉向、任務、錢袋與大地圖立即更新',()=>{
  const snippet=html.slice(html.indexOf('const mmPaint='),html.indexOf('function drawMinimap()'))
  const state=Function(`
    let oldMap188=false,mmBig=false,MMR=64,qMX=NaN,qMY=NaN,qMk=null,bag=null
    const P={X:0,Y:0},cam={yaw:0},mmBagGet=()=>bag
    ${snippet}
    return {tick:()=>mmDue(1/60),P,cam,bag:()=>bag={},target:()=>qMX=8,open:()=>mmBig=true}
  `)()
  assert.equal(Array.from({length:240},state.tick).filter(Boolean).length,40)
  for(const change of [()=>state.P.X++,()=>state.cam.yaw+=.1,state.target,state.bag]){
    change()
    assert.ok(state.tick())
    assert.ok(!state.tick())
  }
  state.open()
  assert.ok(state.tick()&&state.tick())
})

test('極致民居回復原本 106 m 交接、陰影與切檔',()=>{
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(65,1,.1,300)
  const root=new T.Group(),lod=new T.LOD(),items=[{lod}]
  const api=createDetail(T,scene,items)
  const middle=new T.BoxGeometry(),near=new T.BoxGeometry(),far=new T.BoxGeometry()
  const house=new T.Mesh(middle,new T.MeshPhongMaterial())
  house.geometry=near
  lod.addLevel(house,0)
  lod.addLevel(new T.Mesh(far,new T.MeshPhongMaterial()),106)
  root.add(lod)
  api.addSource(root,lod)
  const view=(z,q='extreme')=>{
    root.position.z=-z
    scene.updateMatrixWorld()
    camera.updateMatrixWorld()
    api.changed(lod)
    api.update(camera,q)
    const active=scene.children.filter(o=>o.isInstancedMesh&&o.visible&&o.count)
    const map=new Map(active.filter(m=>!m.castShadow).map(m=>[m.geometry,m.instanceColor.getX(0)]))
    for(const m of active)if(m.castShadow)assert.equal(m.geometry,far)
    return map
  }
  assert.equal(view(26).get(near),1)
  assert.equal(view(36).get(near),1)
  assert.equal(view(36).size,1)
  assert.equal(view(80).get(near),1)
  assert.equal(view(106).get(near),-.5)
  assert.equal(view(106).get(far),.5)
  assert.equal(view(120).get(far),1)
  for(const q of ['high','ultra'])assert.equal(view(55,q).get(near),1)
  assert.equal(view(60,'extreme').get(near),1)
  house.geometry=middle
  assert.equal(view(36).get(middle),1)
})

test('闊葉樹近身保留高模，遠處接回既有分級，密林與超高不變',()=>{
  const code=html.slice(html.indexOf('function putPlant('),html.indexOf('function plantUpload('))
  const run=Function('QN','d','a','oldTrees188','eye',`
    let oakBlend=false
    const gates=[],Q={hq:true},detailAPI={},o3={scale:{y:6}},out={}
    const layers=[],hqBaked=['h','q','m','f']
    function writePlant(s,c,key,cut,low=0){out[key]=cut;if(low)out.min=low}
    ${code}
    putPlant({h:{geometry:{index:1}},p:{geometry:{index:2}},c:true,q:true},{},d,a,185,265,eye)
    return out
  `)
  assert.deepEqual(run('extreme',19.8,80,false,21),run('extreme',21,80))
  assert.deepEqual(run('extreme',15,80),{h:1})
  assert.deepEqual(run('extreme',21,80),{h:-.5,p:.5})
  assert.deepEqual(run('extreme',48,80),{p:1})
  assert.deepEqual(run('extreme',80,80),{p:1,min:.5,q:.5})
  assert.deepEqual(run('extreme',21,26),{h:-.5,p:.5})
  assert.deepEqual(run('extreme',14,18),{h:1})
  assert.deepEqual(run('ultra',40,55),{h:1})
  assert.deepEqual(run('extreme',45,80,true),{h:1})
  // 原本在 a = 21/.76 的兩側會從全近瞬間變成全中。
  for(const a of [27.63,27.64])assert.deepEqual(run('extreme',24,a),{p:1})
  // 三段重疊時，所有片段恰好歸一層，並連續跨過密林預算邊界。
  for(const d of [19,20,21,22,23,24,25,26,27,28,29]){
    let prev=null
    for(let i=1600;i<3300;i++){
      const {h=0,p=0,q=0,min=0}=run('extreme',d,i/100)
      const share=[h<0?1+h:h,p-min,q]
      assert.ok(share.every(x=>x>=0))
      assert.ok(Math.abs(share.reduce((a,b)=>a+b,0)-1)<1e-6)
      if(prev)assert.ok(share.every((v,j)=>Math.abs(prev[j]-v)<.004))
      prev=share
      for(const x of [0,.125,.25,.5,.75,.9999]){
        const onH=h<0?x>=-h:x<h
        assert.equal(+onH+Number(x>=min&&x<p)+Number(x<q),1)
      }
    }
  }
})

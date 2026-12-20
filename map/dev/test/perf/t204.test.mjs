import test from 'node:test'
import assert from 'node:assert/strict'
import {run,sites,summary} from '../../render/tour204.mjs'

function setup(t){
  const old={window:global.window,document:global.document}
  t.after(()=>Object.assign(global,old))
  global.document={hidden:true}
  let manual=false, busy=4, reads=0, frames=0
  const gl={drawingBufferWidth:1920,drawingBufferHeight:1080,isContextLost:()=>false,
    getError:()=>0,readPixels(){reads++}}
  const d={
    scene:{getObjectByName:()=>({visible:true,userData:{steps:56}})},
    P:{X:1,Y:2,head:0},cam:{yaw:0,pitch:0,dist:3},CB:{},
    renderer:{getContext:()=>gl,info:{render:{triangles:123,calls:45}},render(){assert.ok(!busy);frames++}},
    quality:'extreme',sceneryReady:true,creaturesReady:true,
    stream204(pump){if(pump&&busy)busy--;return {entered:true,busy,post:true,nearErrors:[]}},
    manual(v){manual=v},teleport(x,y){this.P.X=x;this.P.Y=y;busy=4},
    frame(){assert.ok(manual);this.renderer.render()},
  }
  global.window={location:{search:"?mp=0"},__dbg:d,RC_HQ:{ready:true,total:42},__gate:()=>({LN:0,LQ:0}),RC_SAFE:false,
    requestAnimationFrame(){throw Error('背景分頁不可依賴 RAF')}}
  return {d,gl,counts:()=>[reads,frames]}
}

test('T204 隱藏分頁每站等完佇列，預熱不進樣本，整幀單次讀回',async t=>{
  const {d,counts}=setup(t)
  const rows=await run()
  assert.equal(rows.length,10)
  assert.equal(new Set(sites.map(s=>s[0])).size,10)
  assert.deepEqual(counts(),[2410,2520])
  assert.ok(rows.every(r=>r.frames===240&&r.calls===45&&r.triangles===123))
  assert.equal(d.P.X,1)
  assert.equal(window.RC_SAFE,false)
  assert.equal(window.__t204.status,'done')
})

test('T204 第三慢是 240 幀的 P99，面數與 calls 取算術平均',()=>{
  const rows=Array.from({length:240},(_,i)=>({ms:i+1,calls:i%2?5:7,triangles:i%2?500:600}))
  assert.deepEqual(summary(rows),{frames:240,avgMs:120.5,fps:8.299,p99Ms:238,maxMs:240,calls:6,triangles:550})
})

test('T204 批次保留已完成站，WebGL 失敗不收半站，可接續',async t=>{
  const {gl,d}=setup(t)
  await run({count:2})
  const first=window.__t204.results[0]
  gl.getError=()=>1282
  await assert.rejects(run({from:2}),/WebGL/)
  assert.equal(window.RC_SAFE,false)
  assert.equal(window.__t204.next,2)
  assert.equal(d.cam.dist,3)
  gl.getError=()=>0
  await run({from:2})
  assert.equal(window.__t204.results[0],first)
  assert.equal(window.__t204.next,10)
  await assert.rejects(run({frames:0}),RangeError)
})

test('T204 第一幀才要求貼圖，需重新預熱，量測中新增要求則拒收',async t=>{
  const {d,counts}=setup(t)
  const draw=d.renderer.render
  let pending=0, painted=0, serial=0
  d.renderer.render=()=>{draw();if(++painted===1)pending=1}
  window.__gate=()=>({LN:pending,LQ:0})
  const probe=d.stream204
  d.stream204=pump=>{
    if(pump)pending=0
    return {...probe(pump),gateSerial:serial}
  }
  await run({count:1,warm:1})
  assert.deepEqual(counts(),[242,242])
  d.renderer.render=()=>{draw();serial++}
  await assert.rejects(run({from:1,count:1,warm:1}),/場景改變/)
  assert.equal(window.__t204.next,1)
  assert.equal(window.__t204.results.length,1)
})

test('T204 不進線上房，巡檢中不允許重入',async t=>{
  setup(t)
  window.location.search=''
  await assert.rejects(run(),/mp=0/)
  window.location.search='?mp=0'
  const first=run({count:1})
  await assert.rejects(run(),/結束量測/)
  await first
})

test('離線巡檢的臨時位置不寫入本機，平常與線上存檔不受影響',async()=>{
  const {readFileSync}=await import('node:fs')
  const js=readFileSync(new URL('../../../mp/mp.js',import.meta.url),'utf8')
  const src=js.slice(js.indexOf('function keepPosLocal()'),js.indexOf('const rpcErr ='))
  const writes=[]
  const save=new Function('window','OFF','Q','ls',`
    const activeOwner=()=>true, H={}, saver={S:{},moveT:()=>1}, POS_KEY='mp_pos'
    const curPos=()=>({X:635,Y:224})
    ${src}
    keepPosLocal()
  `)
  for(const [offline,query,status,expected] of [
    [true,'bench=1080','running',0],[true,'bench=1080','done',2],
    [false,'bench=1080','running',2],[true,'','running',2]
  ]){
    writes.length=0
    save({__t204:{status}},offline,new URLSearchParams(query),{get:()=>null,set:k=>writes.push(k)})
    assert.equal(writes.length,expected)
  }
})

test('T206 跨 30 幀分批仍保留全站幀號、上傳及讀回，結束還原掛鉤',async t=>{
  const {d,gl}=setup(t)
  const r=d.renderer
  const upload=gl.bufferSubData=()=>{}
  gl.getParameter=()=>null
  gl.bindFramebuffer=()=>{}
  r.shadowMap={render(){}}
  r.renderBufferDirect=()=>{}
  d.scene.children=[]
  const frame=d.frame
  d.frame=function(n,dt){
    if(!d.stage188h)return frame.call(this,n,dt)
    d.stage188h('ui')
    d.ui188i('map',true)
    gl.bufferSubData()
    r.render(d.scene)
  }
  await run({from:8,count:1,frames:31,diagnose:true})
  const {rows}=window.__t204.results[8]
  assert.equal(rows.length,31)
  assert.ok(rows.every((r,i)=>r.frame===i&&r.buffers===1&&r.reads===1&&r.calls===45&&r.painted===1))
  assert.equal(gl.bufferSubData,upload)
  assert.equal(d.stage188h,undefined)
})

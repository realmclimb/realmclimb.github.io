import test from 'node:test'
import assert from 'node:assert/strict'
import {run} from '../../render/trace188h.mjs'

function setup(t,fail=false,offscreen=false){
  const oldWindow=global.window,oldDocument=global.document
  t.after(()=>{
    if(oldWindow===undefined)delete global.window
    else global.window=oldWindow
    if(oldDocument===undefined)delete global.document
    else global.document=oldDocument
  })
  global.document={hidden:true}
  const bank={},u={uWc:{},tW:{},mirrorTier:{value:0}}
  const water={material:{uniforms:u},onBeforeRender(){u.mirrorTier.value=2}}
  const scene={children:[water],getObjectByName:()=>null}
  let read=bank,reads=0,manual=false
  const gl={
    READ_FRAMEBUFFER:1,READ_FRAMEBUFFER_BINDING:2,
    getParameter(key){assert.equal(key,2);return read},
    bindFramebuffer(k,target){assert.equal(k,1);read=target},
    readPixels(){assert.equal(read,null);reads++},
    finish(){},isContextLost:()=>false,getError:()=>0,
  }
  let current=null,draw=bank,rb=bank
  const cloud={__webglFramebuffer:'雲'},depth={__webglFramebuffer:'影'}
  const main={__webglFramebuffer:'單樣本',__webglMultisampledFramebuffer:'多樣本'}
  const seen=new Set(),deleted=[]
  if(offscreen)Object.assign(gl,{
    DRAW_FRAMEBUFFER:3,DRAW_FRAMEBUFFER_BINDING:4,RENDERBUFFER_BINDING:5,
    getParameter(k){return k===5?rb:k===4?draw:read},
    bindFramebuffer(k,v){if(k===3)draw=v;else read=v},
    createFramebuffer:()=>'解析',createRenderbuffer:()=>'色彩',
    bindRenderbuffer(k,v){rb=v},renderbufferStorage(){},framebufferRenderbuffer(){},
    blitFramebuffer(){assert.equal(read,'多樣本');assert.equal(draw,'解析')},
    readPixels(){seen.add(read);reads++},
    deleteFramebuffer(v){deleted.push(v)},deleteRenderbuffer(v){deleted.push(v)},
  })
  const r={
    properties:{get:x=>x},getRenderTarget:()=>offscreen?current:null,
    getContext:()=>gl,
    shadowMap:{render(){}},
    renderBufferDirect(){assert.equal(read,bank)},
    render(s){
      this.shadowMap.render(s===scene?[{shadow:{map:offscreen?depth:null}}]:[],s)
      if(s!==scene)return
      water.onBeforeRender()
      if(fail)throw Error('測試中斷')
      this.renderBufferDirect({},s,{},{},water)
      this.renderBufferDirect({},s,{},{},{})
    }
  }
  const d={P:{},cam:{},scene,renderer:r,manual(v){manual=v},frame(n){
    assert.ok(manual)
    while(n--){
      this.stage188h?.('cloud')
      current=cloud
      r.render({})
      current=null
      this.stage188h?.('update')
      this.stage188h?.('ui')
      this.stage188h?.('post')
      current=main
      r.render(scene)
      current=null
      r.render({})
    }
  }}
  global.window={__dbg:d}
  const {render,renderBufferDirect}=r,shadow=r.shadowMap.render,resolve=water.onBeforeRender
  return function check(){
    assert.equal(read,bank)
    assert.equal(r.render,render)
    assert.equal(r.renderBufferDirect,renderBufferDirect)
    assert.equal(r.shadowMap.render,shadow)
    assert.equal(water.onBeforeRender,resolve)
    assert.equal(d.stage188h,undefined)
    assert.ok(manual)
    if(offscreen){
      assert.equal(draw,bank)
      assert.equal(rb,bank)
      assert.deepEqual(seen,new Set([null,'雲','影','單樣本','解析']))
      assert.deepEqual(deleted,['解析','色彩'])
    }
    return reads
  }
}

test('隱藏分頁逐幀分段，陰影與倒影不重計，按耗時排序並保留原始順序',t=>{
  const check=setup(t)
  const {average,slowest}=run(13,{warm:2})
  assert.equal(check(),1+average.reads*13)
  assert.equal(slowest.length,10)
  assert.equal(window.__t188h.status,'done')
  assert.equal(average.mainPasses,1)
  assert.equal(average.shadowPasses,1)
  assert.equal(average.waterDraws,1)
  assert.ok(average.reads>=8)
  for(let i=1;i<10;i++)assert.ok(slowest[i-1].ms>=slowest[i].ms)
  for(const [i,row] of window.__t188h.rows.entries()){
    assert.equal(i,row.frame)
    assert.ok(row.ssr)
    assert.ok(Math.abs(row.ms-row.update-row.ui-row.scene-row.shadow-row.cloud-row.reflection-row.post)<1e-5)
  }
})
test('整幀模式每幀只讀回一次，短樣本不補幀',t=>{
  const check=setup(t)
  const {average,slowest}=run(3,{warm:0,split:false})
  assert.equal(average.reads,1)
  assert.equal(check(),4)
  assert.equal(slowest.length,3)
})
test('繪製中斷時恢復方法並記錄錯誤',t=>{
  const check=setup(t,true)
  assert.throws(()=>run(1,{warm:0}),/測試中斷/)
  check()
  assert.equal(window.__t188h.status,'error')
})
test('直接讀雲和影圖，多重採樣獨立解析並還原讀寫綁定',t=>{
  const check=setup(t,false,true)
  run(2,{warm:0})
  check()
})

test('診斷將骨架與其他貼圖分開，記錄編譯與小地圖並還原原方法',t=>{
  const check=setup(t)
  const d=window.__dbg,gl=d.renderer.getContext()
  const upload=()=>{},build=()=>{}
  Object.assign(gl,{FLOAT:5126,texImage2D:upload,compileShader:build})
  const frame=d.frame
  d.frame=function(n){
    if(this.ui188i){
      gl.texImage2D(0,0,0,0,0,0,0,gl.FLOAT,null)
      gl.texImage2D(0,0,0,0,0,0,0,5121,null)
      gl.compileShader()
    }
    frame.call(this,n)
    if(this.ui188i)this.ui188i('map',true)
  }
  const {average}=run(2,{diagnose:true,warm:0,split:false})
  assert.equal(average.painted,1)
  assert.equal(average.floatUploads,1)
  assert.equal(average.otherUploads,1)
  assert.equal(average.builds,1)
  assert.equal(gl.texImage2D,upload)
  assert.equal(gl.compileShader,build)
  assert.equal(d.ui188i,undefined)
  check()
})

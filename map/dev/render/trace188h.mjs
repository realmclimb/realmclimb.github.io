// 手動診斷用。保留 manual(true)，不依賴 RAF、計時器或下載。
const stages=['update','cloud','ui','shadow','scene','reflection','post']
const round=n=>Math.round(n*1000)/1000

export function run(n=240,{warm=10,split=true,dt=1/60,diagnose=false}={}){
  const d=window.__dbg
  if(!d?.frame||!d.manual)throw Error('請先進入遊戲')
  if(!Number.isSafeInteger(n)||n<1||!Number.isSafeInteger(warm)||warm<0||!(dt>0&&Number.isFinite(dt)))throw RangeError('請檢查幀數與步長')
  if(d.stage188h)throw Error('分段量測中')
  const r=d.renderer,gl=r.getContext(),pixel=new Uint8Array(4)
  const webgl2=!!gl.READ_FRAMEBUFFER
  const target=webgl2?gl.READ_FRAMEBUFFER:gl.FRAMEBUFFER
  const binding=webgl2?gl.READ_FRAMEBUFFER_BINDING:gl.FRAMEBUFFER_BINDING
  // 預設畫布的讀回可能略過離屏工作。讀實際的雲、影圖與主畫面。
  // MSAA 無法直接讀取，用獨立 1×1 緩衝區解析，不碰水面正在取樣的岸景。
  let scratch,color,cloudTarget
  function sync(rt=null,ms=false){
    const old=gl.getParameter(binding)
    const props=rt&&r.properties.get(rt)
    const multi=ms&&webgl2&&props?.__webglMultisampledFramebuffer
    const draw=multi&&gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)
    try{
      gl.bindFramebuffer(target,multi||props?.__webglFramebuffer||null)
      if(multi){
        if(!scratch){
          scratch=gl.createFramebuffer()
          color=gl.createRenderbuffer()
          const rb=gl.getParameter(gl.RENDERBUFFER_BINDING)
          try{
            gl.bindRenderbuffer(gl.RENDERBUFFER,color)
            gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA8,1,1)
          }finally{gl.bindRenderbuffer(gl.RENDERBUFFER,rb)}
          gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,scratch)
          gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,color)
        }else gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,scratch)
        gl.blitFramebuffer(0,0,1,1,0,0,1,1,gl.COLOR_BUFFER_BIT,gl.NEAREST)
        gl.bindFramebuffer(target,scratch)
      }
      if(split)gl.finish()
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
    }finally{
      if(multi)gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,draw)
      gl.bindFramebuffer(target,old)
    }
  }
  function check(){
    const code=gl.getError()
    if(code||gl.isContextLost())throw Error('WebGL 讀回或繪製失敗 '+code)
  }
  const result=window.__t188h={status:'running',split,n,warm,dt,diagnose,rows:[]}
  const render=r.render,shadow=r.shadowMap.render,direct=r.renderBufferDirect
  const now=()=>performance.now()
  let row,stage,last,wait,waters,uiSeen=false
  // 額外分項只在明確要求時啟用。所有子欄都已含在原本七個大項之內。
  const saved=new Map()
  let uiStart
  function ui(part,paint){
    const t=now()
    row[part]=t-uiStart
    if(part==='map')row.painted=+paint
    uiStart=t
  }
  function traceGL(){
    for(const name of ['texImage2D','texSubImage2D','compressedTexImage2D','compressedTexSubImage2D','texImage3D','texSubImage3D','generateMipmap','compileShader','linkProgram','bufferData','bufferSubData']){
      const fn=gl[name]
      if(!fn)continue
      saved.set(name,Object.getOwnPropertyDescriptor(gl,name))
      const build=name==='compileShader'||name==='linkProgram'
      gl[name]=function(...args){
        const start=now()
        const value=fn.apply(this,args)
        if(build){row.builds++;row.buildMs+=now()-start}
        else if(name==='bufferData'||name==='bufferSubData'){
          row.buffers++
          row.bufferMs+=now()-start
        }else{
          row.uploadMs+=now()-start
          if((name==='texImage2D'||name==='texSubImage2D')&&args.length>=9&&args[7]===gl.FLOAT)row.floatUploads++
          else row.otherUploads++
        }
        return value
      }
    }
  }
  function change(next,rt=null){
    if(next==='ui')uiSeen=true
    if(next===stage)return
    if(split||!next){
      const t=now()
      if(stage==='cloud')sync(cloudTarget)
      else if(stage==='scene'||stage==='reflection')sync(r.getRenderTarget?.(),next==='reflection'||stage==='reflection')
      else sync(rt)
      wait+=now()-t
      row.reads++
    }
    const end=now()
    row[stage]+=end-last
    last=end
    stage=next
    if(next==='ui')uiStart=end
  }
  // 只包主場景。雲與多次後製也會經過 r.render 和 shadowMap.render。
  function main(scene,...args){
    if(stage==='cloud')cloudTarget=r.getRenderTarget?.()
    if(scene!==d.scene)return render.call(this,scene,...args)
    change('scene')
    row.mainPasses++
    // mirror.begin 已安裝 onBeforeRender。第一片水面先解析岸景，再由水面 shader 做 SSR。
    for(const [mesh,entry] of waters){
      entry.original=mesh.onBeforeRender
      mesh.onBeforeRender=entry.before
    }
    try{return render.call(this,scene,...args)}
    finally{
      for(const [mesh,entry] of waters)mesh.onBeforeRender=entry.original
      change('post')
    }
  }
  function shadows(lights,scene,...args){
    if(scene!==d.scene||!lights.length)return shadow.call(this,lights,scene,...args)
    change('shadow')
    row.shadowPasses++
    try{return shadow.call(this,lights,scene,...args)}
    finally{change('scene',lights[0]?.shadow?.map)}
  }
  function draw(camera,scene,geometry,material,object,...args){
    if(stage==='reflection'&&!waters.has(object))change('scene')
    if(diagnose&&!scene){
      const start=r.info?.render.triangles
      const result=direct.call(this,camera,scene,geometry,material,object,...args)
      if(start!=null)row.shadowTriangles+=r.info.render.triangles-start
      return result
    }
    return direct.call(this,camera,scene,geometry,material,object,...args)
  }
  try{
    d.manual(true)
    if(warm)d.frame(warm,dt)
    const {X:x,Y:y}=d.P
    result.view={x,y,yaw:d.cam.yaw,pitch:d.cam.pitch,dist:d.cam.dist,quality:d.quality,
      width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,weather:window.RC_WEATHER?.kind,
      steps:d.scene.getObjectByName('雲帶')?.userData.steps,hidden:document.hidden}
    sync()
    check()
    waters=new Map()
    for(const mesh of d.scene.children){
      const u=mesh.material?.uniforms
      if(!u?.uWc||!u?.tW)continue
      const entry={before(...args){
        change('reflection')
        row.waterDraws++
        const v=entry.original.apply(this,args)
        if(u.mirrorTier?.value>0)row.ssr=true
        return v
      }}
      waters.set(mesh,entry)
    }
    r.render=main
    r.renderBufferDirect=draw
    r.shadowMap.render=shadows
    if(diagnose){traceGL();d.ui188i=ui}
    d.stage188h=change
    for(let frame=0;frame<n;frame++){
      row={frame,ms:0,update:0,cloud:0,ui:0,shadow:0,scene:0,reflection:0,post:0,
        syncMs:0,reads:0,waterDraws:0,ssr:false,mainPasses:0,shadowPasses:0,heap:performance.memory?.usedJSHeapSize??null}
      if(diagnose)Object.assign(row,{quest:0,labels:0,map:0,painted:0,shadowTriangles:0,buffers:0,bufferMs:0,floatUploads:0,otherUploads:0,uploadMs:0,builds:0,buildMs:0})
      stage='update'
      wait=0
      const start=last=now()
      d.frame(1,dt)
      change(null)
      row.ms=last-start
      if(diagnose){
        row.startMs=start
        row.triangles=r.info?.render.triangles
        row.calls=r.info?.render.calls
        row.heapAfter=performance.memory?.usedJSHeapSize??null
      }
      row.syncMs=wait
      check()
      if(!row.mainPasses||!row.reads||!uiSeen)throw Error('未取得完整分段，請確認使用 T188h 版本且已進入遊戲')
      uiSeen=false
      result.rows.push(row)
    }
    const {rows}=result
    const sorted=rows.slice().sort((a,b)=>b.ms-a.ms)
    const average={}
    for(const k of ['ms',...stages,'syncMs','reads','waterDraws','mainPasses','shadowPasses'])
      average[k]=round(rows.reduce((sum,r)=>sum+r[k],0)/n)
    if(diagnose)for(const k of ['quest','labels','map','painted','floatUploads','otherUploads','uploadMs','builds','buildMs'])
      average[k]=round(rows.reduce((sum,r)=>sum+r[k],0)/n)
    const slowest=sorted.slice(0,10).map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,typeof v==='number'?round(v):v])))
    const stats={average,slowest,p99:round(sorted[Math.floor(n/100)].ms),max:round(sorted[0].ms)}
    Object.assign(result,stats,{status:'done'})
    return stats
  }catch(e){
    result.status='error'
    result.error=String(e)
    throw e
  }finally{
    if(scratch)gl.deleteFramebuffer(scratch)
    if(color)gl.deleteRenderbuffer(color)
    for(const [name,descriptor] of saved){
      if(descriptor)Object.defineProperty(gl,name,descriptor)
      else delete gl[name]
    }
    if(diagnose)delete d.ui188i
    delete d.stage188h
    r.shadowMap.render=shadow
    r.render=render
    r.renderBufferDirect=direct
  }
}

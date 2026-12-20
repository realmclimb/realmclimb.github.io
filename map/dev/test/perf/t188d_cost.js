() => {
  // 僅在測試頁的暖機後使用。跨類別讀回一個像素，強制前一批繪製完成。
  // 上一批可能在離屏目標（包括 MSAA）。只讀預設畫布會把工作延到最後解析。
  const r=d.renderer, gl=r.getContext(), buf=new Uint8Array(4)
  const draw=r.renderBufferDirect, blit=gl.blitFramebuffer
  const pixel=gl.createFramebuffer(), color=gl.createRenderbuffer()
  const saved=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING), rb=gl.getParameter(gl.RENDERBUFFER_BINDING)
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,pixel)
  gl.bindRenderbuffer(gl.RENDERBUFFER,color)
  gl.renderbufferStorage(gl.RENDERBUFFER,gl.RGBA8,1,1)
  gl.framebufferRenderbuffer(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.RENDERBUFFER,color)
  gl.bindRenderbuffer(gl.RENDERBUFFER,rb)
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,saved)
  let source=null
  function barrier(){
    const f=gl.getParameter(gl.READ_FRAMEBUFFER_BINDING), next=gl.getParameter(gl.DRAW_FRAMEBUFFER_BINDING)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,source)
    if(source){
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,pixel)
      blit.call(gl,0,0,1,1,0,0,1,1,gl.COLOR_BUFFER_BIT,gl.NEAREST)
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,next)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER,pixel)
    }
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,buf)
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER,f)
    source=next
  }
  function category(s,m,o){
    if(!s)return 'shadow'
    const u=m.uniforms || r.properties.get(m).uniforms || {}
    if(u.steps&&u.billow)return 'volume'
    if(u.glowFar)return 'finish'
    if(u.sunZ)return 'field'
    if(u.extract)return 'glow'
    if(u.tW)return 'water'
    if(u.tGr)return 'ground'
    if(u.atlas||u.uPP||u.cvBand||u.grassBand||u.band)return 'plants'
    if(u.sd||u.bufferMap||u.fogK)return 'horizon'
    if(/雨|閃電/.test(o.name))return 'rain'
    return 'other'
  }
  let last,prev,ms,calls,sync
  function switchTo(k){
    if(k===prev)return
    barrier()
    const now=performance.now()
    ms[prev]=(ms[prev]||0)+(now-last)
    sync++
    last=now
    prev=k
  }
  const rows=[]
  d.frame(1,0)
  barrier()
  const start=performance.now()
  for(let i=0;i<32;i++)barrier()
  const overhead=(performance.now()-start)/32
  try{
    r.renderBufferDirect=function(c,s,g,m,o,group){
      const k=category(s,m,o)
      switchTo(k)
      calls[k]=(calls[k]||0)+1
      return draw.call(this,c,s,g,m,o,group)
    }
    gl.blitFramebuffer=function(...args){
      switchTo('resolve')
      calls.resolve=(calls.resolve||0)+1
      return blit.apply(this,args)
    }
    for(let j=0;j<2;j++){
      calls={};ms={};sync=0
      prev='start'
      last=performance.now()
      d.frame(1,0)
      switchTo('done')
      rows.push({ms,calls,sync})
    }
  }finally{
    r.renderBufferDirect=draw
    gl.blitFramebuffer=blit
    gl.deleteFramebuffer(pixel)
    gl.deleteRenderbuffer(color)
  }
  return {width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,overhead,rows,error:gl.getError(),failed:RC_HQ.failed}
}

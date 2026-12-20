// 在 bench 頁面從主控台呼叫。固定步長，逐幀同步，保留每一幀和最慢 1%。
// 只在手動量測的迴圈中包住 WebGL，離開後還原。影圖使用獨立的 render 呼叫。
export function sample(n=600,dt=1/60,timer=null) {
  const d=window.__dbg,r=d.renderer,gl=r.getContext(),pixel=new Uint8Array(4)
  const now=()=>performance.now()
  const saved=new Map(),rows=[],shadow=r.shadowMap.render,render=r.render
  let buffers,tex,bones,shadowMs,uploads,first
  for(const k of ['bufferData','bufferSubData','texImage2D','texSubImage2D']){
    const old=gl[k]
    saved.set(k,old)
    gl[k]=function(...args){
      if(k.startsWith('tex')){
        tex++
        if(args[7]===gl.FLOAT)bones++
      }else buffers++
      const start=now()
      const result=old.apply(this,args)
      uploads+=now()-start
      return result
    }
  }
  r.shadowMap.render=function(...args){
    const t=now()
    shadow.apply(this,args)
    shadowMs+=now()-t
  }
  r.render=function(...args){
    if(!first)first=now()
    render.apply(this,args)
  }
  const sync=()=>gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
  try{
    sync()
    for(let i=0;i<n;i++){
      first=buffers=tex=bones=shadowMs=uploads=0
      const heap=performance.memory?.usedJSHeapSize||0
      const t=now()
      if(timer)gl.beginQuery(timer.ext.TIME_ELAPSED_EXT,timer.queries[i])
      try {d.frame(1,dt)} finally {if(timer)gl.endQuery(timer.ext.TIME_ELAPSED_EXT)}
      const submit=now()
      sync()
      const end=now()
      rows.push([end-t,first-t,submit-first,end-submit,shadowMs,uploads,buffers,tex,bones,heap])
    }
  }finally{
    for(const [k,old] of saved)gl[k]=old
    r.shadowMap.render=shadow
    r.render=render
  }
  return {keys:['ms','update','submit','readback','shadowSubmit','uploads','buffers','textures','floatTextures','heap'],rows}
}

// GPU 時間需另開一輪。WebGL 要讓出事件迴圈後才能取得計時器，不在幀內輪詢。
export function record(n=600,gpu=false) {
  if(!Number.isInteger(n)||n<1)throw RangeError('幀數必須是正整數')
  const d=window.__dbg,gl=d.renderer.getContext()
  const ext=gpu&&gl.getExtension('EXT_disjoint_timer_query_webgl2')
  if(gpu&&!ext)throw Error('這個瀏覽器不支援 WebGL 2 GPU 計時，請用 record()')
  const timer=ext?{ext,queries:[]}:null
  const file='trace-'+d.quality+'-'+Math.round(d.P.X)+'-'+Math.round(d.P.Y)+'.json'
  function cleanup(){
    if(timer)for(const q of timer.queries)gl.deleteQuery(q)
  }
  function download(data){
    const url=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:'application/json'}))
    const a=document.createElement('a')
    a.href=url
    a.download=file
    a.click()
    setTimeout(()=>URL.revokeObjectURL(url),3000)
    return data
  }
  let data
  d.manual(true)
  try {
    d.frame(10,1/60)
    if(timer){
      for(let i=0;i<n;i++){
        const query=gl.createQuery()
        if(!query)throw Error('GPU 計時器建立失敗')
        timer.queries.push(query)
      }
      gl.getParameter(ext.GPU_DISJOINT_EXT)
    }
    data=sample(n,1/60,timer)
    data.view={quality:d.quality,x:d.P.X,y:d.P.Y,yaw:d.cam.yaw,pitch:d.cam.pitch,
      width:gl.drawingBufferWidth,height:gl.drawingBufferHeight}
  }catch(error){cleanup();throw error}
  finally {d.manual(false)}
  if(!timer)return download(data)
  return (async()=>{
    try{
      for(let i=0;i<100;i++){
        await new Promise(ok=>setTimeout(ok,20))
        if(gl.isContextLost()||gl.getParameter(ext.GPU_DISJOINT_EXT))break
        if(!gl.getQueryParameter(timer.queries[n-1],gl.QUERY_RESULT_AVAILABLE))continue
        data.keys.push('gpuMs')
        for(let j=0;j<n;j++)data.rows[j].push(gl.getQueryParameter(timer.queries[j],gl.QUERY_RESULT)/1e6)
        return download(data)
      }
      console.warn('GPU 計時中斷，僅匯出 CPU 和讀回時間')
      return download(data)
    }finally{cleanup()}
  })()
}

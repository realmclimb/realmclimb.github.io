// 僅 ?bench=1080 載入。用正式 RAF 的間距量整個遊戲，避免 gl.finish() 阻斷管線。
export function summarize(ms) {
  const sorted = [...ms].sort((a,b) => a-b)
  const pct = f => sorted[Math.ceil(sorted.length*f)-1]
  const duration = sorted.reduce((a,b) => a+b,0)
  const frames = sorted.length
  // 最慢 1% 的幀時間平均後取倒數，保留長幀，不以 P99 代替。
  const tail = sorted.slice(-Math.ceil(frames/100))
  const low1 = 1000*tail.length/tail.reduce((a,b)=>a+b,0)
  return { low1, frames, duration, fps: 1000*frames/duration, p50:pct(.5), p95:pct(.95),
    p99:pct(.99), worst:pct(1), over33:sorted.filter(x=>x>33).length }
}

export function benchmark(renderer, trim = '') {
  const panel = document.createElement('div')
  panel.id = 'bench188'
  panel.style.cssText = 'position:fixed;top:6px;left:50%;transform:translateX(-50%);z-index:120;background:#07131eee;color:#edf6ff;border:1px solid #638da6;border-radius:5px;padding:6px 12px;font:14px/1.6 monospace;pointer-events:none;white-space:pre'
  document.body.appendChild(panel)
  const gl = renderer.getContext()
  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const gpu = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)
  const reports = window.RC_BENCH_RESULTS = []
  let request=false, active=false, last=0, start=0, next=0, info, frames=[]
  const show = s => {panel.textContent = (trim ? '[對照 '+trim+'] ' : '')+s}
  function reset(reason) {
    active=request=false
    show(reason+'　F8 開始量測')
  }
  reset('原生解析度，停用動態縮放')
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && (active || request)) reset('背景分頁，本段取消')
  })
  window.addEventListener('keydown', e => {
    if (e.code!=='F8' || e.repeat || e.isComposing) return
    e.preventDefault()
    if (active || request) return reset('已取消')
    request=true
  })
  return (t,q,player,wx,loaded,steps) => {
    if (!request && !active) return
    const width=gl.drawingBufferWidth, height=gl.drawingBufferHeight
    const target=q==='high'?144:q==='ultra'?100:q==='extreme'?75:0
    if (document.hidden || gl.isContextLost()) return reset('畫面中斷')
    if (!loaded || ((q==='ultra'||q==='extreme') && !steps)) {
      if (active) return reset('資產重新載入')
      return show('等待進場、高模與體積雲就緒　F8 取消')
    }
    if (request) {
      request=false
      active=true
      info={q,trim,target,width,height,gpu,steps,x:player.X,y:player.Y,weather:wx?.kind}
      frames=[]
      start=t+5000
      last=next=0
    }
    if (width!==info.width || height!==info.height || q!==info.q || steps!==info.steps)
      return reset('畫質或尺寸改變')
    if (t>=start) {
      if (!last) start=t // 暖機跨過長幀也要收滿 20 秒
      else if (t>last) frames.push(t-last)
      last=t
    }
    if (t>=next) {
      show(q+' '+width+'×'+height+'　'+(t<start?'暖機 '+Math.ceil((start-t)/1000):'量測 '+Math.max(0,Math.ceil((20000+start-t)/1000)))+' 秒　F8 取消')
      next=t+250
    }
    if (t-start<20000 || !frames.length) return
    active=false
    const result={...info,...summarize(frames),endX:player.X,endY:player.Y,endWeather:wx?.kind}
    const native=width===1920 && height===1080
    const verdict=trim?'降級對照':!native?'非 1080p，僅參考':!target?'對照':result.fps>=target && result.low1>=60?'達標':'未達標'
    result.verdict=verdict
    reports.push(result)
    console.table(reports)
    show(q+' '+width+'×'+height+'　'+result.fps.toFixed(2)+' FPS　1% low '+result.low1.toFixed(2)+'　'+verdict+'　F8 再測\nP50 / P95 / P99  '+
      [result.p50,result.p95,result.p99].map(x=>x.toFixed(1)).join(' / ')+' ms　>33ms '+result.over33+' 幀')
  }
}

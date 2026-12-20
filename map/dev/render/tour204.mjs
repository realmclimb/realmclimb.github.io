// 只由開發者手動 import。地圖 X、Y、朝向（北為 0°）、俯角（弧度）。
export const sites = [
  ['spawn','西門出生點',470,243,98.92,.28],
  ['town','艾柏城主街',560,236,210,.12],
  ['market','市集',576,211,90,.15],
  ['inland','碼頭望城',635,224,270,.08],
  ['signal','萊特岬信號柱',583,341,10,-.12],
  ['grove','迷斯林密林',230,690,232,-.18],
  ['salo','薩洛坡頂望塔',440,540,29.18,-.14],
  ['farm','梅朵原牧場',232,430,270,.12],
  ['creek','伯恩溪岸',357,410,115,.18],
  ['road','迷斯林環道',260,705,322,.09],
]

const now = () => performance.now()
const round = x => Math.round(x*1000)/1000
export function summary(rows) {
  const ms = rows.map(r=>r.ms).sort((a,b)=>b-a)
  const mean = k => rows.reduce((s,r)=>s+r[k],0)/rows.length
  return {frames:rows.length,avgMs:round(mean('ms')),fps:round(1000/mean('ms')),
    p99Ms:round(ms[Math.floor(ms.length/100)]),maxMs:round(ms[0]),
    triangles:Math.round(mean('triangles')),calls:Math.round(mean('calls'))}
}

// 讓載入、解碼與訊息有機會完成。隱藏分頁不等 RAF 或巢狀計時器。
function turn() {
  return new Promise(resolve=>{
    const {port1,port2}=new MessageChannel()
    port1.onmessage=()=>{port1.close();port2.close();resolve()}
    port2.postMessage(0)
  })
}

function stream(d,pump) {
  const near=d.stream204(pump), gate=window.__gate(), h=window.RC_HQ
  const cloud=d.scene.getObjectByName('雲帶')
  const steps=cloud?.userData.steps||0
  const ready=near.entered&&d.sceneryReady&&d.creaturesReady&&h.ready&&!gate.LN&&!gate.LQ&&
    !near.busy&&!near.queued&&near.post&&cloud?.visible&&(d.quality==='high'||steps>0)
  return {ready:!!ready,steps,done:h.done,total:h.total,active:gate.LN,queue:gate.LQ,...near}
}

async function settle(d,check) {
  const r=d.renderer
  let stable=0, last=-1
  while(stable<3){
    check()
    // 首次傳送先推進相機及 LOD。等檔案階段不送畫，預熱和取樣全程正常送畫。
    const draw=r.render
    r.render=()=>{}
    try{d.frame(last<0?12:1,1/30)}finally{r.render=draw}
    const state=stream(d,true)
    window.__t204.stream=state
    stable=state.ready&&state.total===last?stable+1:0
    last=state.total
    await turn()
  }
}

export async function run({from=0,count=sites.length-from,frames=240,warm=12,diagnose=false,budget=170000}={}) {
  const d=window.__dbg, q=d?.quality
  if(new URLSearchParams(window.location.search).get('mp')!=='0')throw Error('請加 mp=0，避免在多人房傳送')
  if(!d?.stream204||!d.frame||!['high','ultra','extreme'].includes(q))
    throw Error('請用 ?go&mp=0&bench=1080&wx=clear&q=extreme 等待進場')
  if(window.__t204?.status==='running'||d.stage188h||window.RC_MODAL||d.CCM||d.CB.dead)
    throw Error('請先結束量測、對話或創角，並確認角色存活')
  if(![from,count,frames,warm,budget].every(Number.isSafeInteger)||from<0||count<1||
     from+count>sites.length||warm<1||frames<1||budget<1)throw RangeError('請檢查站數、幀數和時間上限')
  const r=d.renderer, gl=r.getContext(), pixel=new Uint8Array(4)
  const start=now(), oldSafe=window.RC_SAFE
  const origin={x:d.P.X,y:d.P.Y,head:d.P.head,yaw:d.cam.yaw,pitch:d.cam.pitch,dist:d.cam.dist}
  const out=window.__t204??={}
  const key=[q,gl.drawingBufferWidth,gl.drawingBufferHeight,frames,warm,diagnose].join('/')
  if(!from||out.key!==key)out.results=[]
  Object.assign(out,{key,quality:q,status:'running',next:from,error:null,hidden:document.hidden,elapsedMs:0})
  function check(){
    if(now()-start>=budget)throw Error('到達本批時間上限，請由 next 繼續')
    if(d.quality!==q||d.CB.dead||gl.isContextLost()||window.RC_MODAL)throw Error('畫質、角色或 WebGL 狀態改變')
  }
  function read(){
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel)
  }
  d.manual(true)
  window.RC_SAFE=true
  try{
    const trace=diagnose?await import('./trace188h.mjs?v=206b'):null
    for(let i=from;i<from+count;i++){
      const [id,label,x,y,yaw,pitch]=sites[i], begin=now()
      out.site=id
      out.stream=null
      out.frame=0
      d.teleport(x,y)
      d.cam.yaw=d.P.head=yaw*Math.PI/180
      Object.assign(d.cam,{dist:6,pitch})
      let state
      do{
        await settle(d,check)
        // 首次真正送畫可能再排貼圖，讓出事件迴圈後重新驗證。
        for(let j=0;j<warm;j++){check();d.frame(1,1/60)}
        read()
        await turn()
        state=stream(d,false)
        out.stream=state
      }while(!state.ready)
      if(state.failed||state.nearErrors.length||gl.getError())
        throw Error('串流未完成、模型回退或 WebGL 錯誤 '+JSON.stringify(state))
      const rows=[], view={x:d.P.X,y:d.P.Y,yaw,pitch,dist:d.cam.dist,steps:state.steps,tide:state.tide,
        width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,weather:window.RC_WEATHER?.kind}
      const prepMs=round(now()-begin)
      for(let j=0;j<frames;j++){
        check()
        // 診斷維持每幀只讀回一次。每 30 幀讓出主執行緒，額外整理成本不計入樣本。
        if(trace){
          const n=Math.min(30,frames-j)
          trace.run(n,{warm:0,split:false,diagnose:true})
          for(const row of window.__t188h.rows){
            row.frame+=j
            // 批次外補上時間軸標記，供 DevTools 對照主執行緒與 GC。不要在樣本內打點。
            if(row.ms>=20&&performance.measure){
              const name='T206 '+id+' #'+row.frame
              performance.measure(name,{start:row.startMs,duration:row.ms})
              performance.clearMeasures(name)
            }
            rows.push(row)
          }
          j+=n-1
          out.frame=j+1
          await turn()
          continue
        }
        const t=now()
        d.frame(1,1/60)
        read()
        const ms=now()-t
        const {triangles,calls}=r.info.render
        if(gl.getError()||!calls)throw Error('整幀讀回失敗')
        rows.push({ms,triangles,calls})
        out.frame=j+1
        if((j+1)%30===0)await turn()
      }
      const end=stream(d,false)
      if(!end.ready||end.gateSerial!==state.gateSerial||end.total!==state.total||end.failed||end.nearErrors.length||
        d.quality!==q||gl.drawingBufferWidth!==view.width||gl.drawingBufferHeight!==view.height||
        Math.hypot(d.P.X-view.x,d.P.Y-view.y)>.1)throw Error('量測中場景改變，請重測 '+id)
      out.results[i]={id,label,view,diagnose,prepMs,models:state.total,...summary(rows),rows}
      out.next=i+1
      out.elapsedMs=round(now()-start)
      console.info('T204',id,out.results[i].avgMs,view.x,view.y)
      await turn()
    }
    out.status='done'
    return out.results.filter(Boolean).map(({rows,view,...s})=>s)
  }catch(e){
    out.status='error'
    out.error=String(e)
    throw e
  }finally{
    window.RC_SAFE=oldSafe
    d.teleport(origin.x,origin.y)
    d.P.head=origin.head
    Object.assign(d.cam,{yaw:origin.yaw,pitch:origin.pitch,dist:origin.dist})
    out.elapsedMs=round(now()-start)
  }
}

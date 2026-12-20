import {run} from './trace188h.mjs?v=3'

const round=x=>Math.round(x*1000)/1000
const median=a=>{a.sort((a,b)=>a-b);return (a[a.length>>1]+a[(a.length-1)>>1])/2}
function kind(g,m,o){
  if(m.uniforms?.tW)return 'water'
  if(o.isSkinnedMesh)return 'actors'
  if(g.attributes.aw)return 'ground'
  if(m.transparent)return 'transparent'
  if(o.name?.startsWith('分級實例'))return /^A(21[ABC]|08|09)n_c/.test(m.map?.name)?'houses':'town'
  if(g.attributes.detailCut)return 'leaves'
  if(o.renderOrder<0||m.uniforms?.sd)return 'horizon'
  return 'other'
}
// 只略過主鏡頭的繪製。保留所有物件的更新、陰影及倒影擷取。各項包含遮擋關係的變化。
export function sweep(n=20,warm=3,groups=['houses','town','leaves','actors','ground','horizon','transparent','other','normal','double']){
  const d=window.__dbg,r=d.renderer,draw=r.renderBufferDirect
  const report=window.__t188k={status:'running',tests:[],materials:{}}
  let mode,count=false
  function filter(c,s,g,m,o){
    if(s===d.scene){
      const k=kind(g,m,o)
      if(k!=='water'&&(mode===k||mode==='normal'&&m.normalMap||mode==='double'&&m.side===2))return
      if(count){
        const key=[k,m.type,m.side,m.normalMap?'normal':'plain',m.transparent?'blend':'opaque'].join('/')
        const row=report.materials[key]??={calls:0,faces:0}
        const before=r.info.render.triangles,calls=r.info.render.calls
        const v=draw.apply(this,arguments)
        row.faces+=r.info.render.triangles-before
        row.calls+=r.info.render.calls-calls
        return v
      }
    }
    return draw.apply(this,arguments)
  }
  try{
    d.manual(true)
    r.renderBufferDirect=filter
    d.frame(1,0)
    count=true
    d.frame(1,0)
    count=false
    for(mode of ['base',...groups,'repeat']){
      const {average}=run(n,{warm,split:true,dt:1e-8})
      report.view=window.__t188h.view
      const scene=window.__t188h.rows.map(x=>x.scene)
      report.tests.push({mode,median:round(median([...scene])),mean:average.scene,scene})
    }
    const base=(report.tests[0].median+report.tests.at(-1).median)/2
    for(const t of report.tests)t.savedMs=round(base-t.median)
    report.status='done'
    return report
  }catch(e){
    report.status='error'
    throw e
  }finally{r.renderBufferDirect=draw}
}

// 舊版、逐項開啟及舊版複測。固定遊戲時鐘步長，以實際經過時間量測。
export function compare(n=60,warm=8){
  const d=window.__dbg,flags=d.scene.userData
  const result=window.__compare188k={tests:[],status:'running'}
  const old=flags.test188k
  try{
    for(const mode of ['before','box','solid','trees','after','repeat']){
      flags.test188k=mode==='repeat'?'before':mode
      const {average,p99,max}=run(n,{warm,split:false,dt:1e-8})
      const {rows,view}=window.__t188h
      result.view=view
      result.tests.push({mode,median:round(median(rows.map(r=>r.ms))),mean:average.ms,p99,max})
    }
    const base=(result.tests[0].median+result.tests.at(-1).median)/2
    for(const [i,t] of result.tests.entries()){
      t.savedMs=round(base-t.median)
      if(i>0 && t.mode!=='repeat')t.stepMs=round(result.tests[i-1].median-t.median)
    }
    result.status='done'
    return result
  }catch(e){
    result.status='error'
    throw e
  }finally{
    if(old===undefined)delete flags.test188k
    else flags.test188k=old
  }
}

import {run} from './trace188h.mjs?v=3'

// 整幀只讀一次。只在 bench 分頁暫時還原單項舊行為，保留正常遮擋和陰影。
// 用前後兩個新版本夾住對照值，並列中位數和平均值，避免一個長幀主導判讀。
export function compare(n=60,warm=12){
  const d=window.__dbg
  if(!d?.compare188i)throw Error('請使用 ?bench=1080')
  const tests=[]
  window.__compare188i={tests,status:'running'}
  try{
    for(const mode of ['new','trees','map','old','repeat']){
      d.compare188i(mode)
      const {average,p99,max}=run(n,{warm,split:false})
      const {rows,view}=window.__t188h
      const times=rows.map(r=>r.ms).sort((a,b)=>a-b)
      const median=(times[Math.floor((n-1)/2)]+times[Math.floor(n/2)])/2
      tests.push({mode,median:+median.toFixed(3),ms:average.ms,wait:average.syncMs,p99,max})
      window.__compare188i.view=view
    }
    const base=(tests[0].median+tests.at(-1).median)/2
    for(const t of tests)t.savedMs=+(t.median-base).toFixed(3)
    window.__compare188i.status='done'
    return tests
  }catch(e){
    window.__compare188i.status='error'
    throw e
  }finally{d.compare188i()}
}

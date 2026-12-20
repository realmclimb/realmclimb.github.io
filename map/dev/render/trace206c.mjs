// 開發用。同一鏡頭逐類略過主通道，保留投影；陰影與後製各自量測。
import {run} from './trace188h.mjs?v=206b'

export function category(o,m){
  const u=m.uniforms
  if(u?.tW)return 'water'
  if(o.geometry?.attributes.aw||u?.tGr||o.name==='MTN'||m.map?.name?.startsWith('MTN'))return 'terrain'
  if(o.isSkinnedMesh||m.skinning)return 'actor'
  for(let p=o.parent;p;p=p.parent)if(p.isBone)return 'actor'
  if(o.geometry?.attributes.detailCut||m.userData?.sh?.uniforms?.grassBand||
     /^(TA|TB|TC|TD|TE|TF|TG|TH|FE|SB|HT)[nfcqr]?_/.test(m.map?.name)||/^遠景[草灌]/.test(o.name))return 'plants'
  if(o.name?.startsWith('分級實例')||/^(A\d|P\d|BR|DK|WL|TW|PL|MB|SG|OT|OB)/.test(m.map?.name)||
     o.name==='bridgeBase'||o.name==='merged')return 'building'
  return 'other'
}

const median=arr=>{
  const a=arr.slice().sort((a,b)=>a-b)
  return +((a[(a.length-1)>>1]+a[a.length>>1])/2).toFixed(3)
}
export function survey(n=30,warm=6,split=true){
  const d=window.__dbg
  if(!d?.stream204||d.stage188h||d.quality!=='ultra'||window.RC_MODAL)throw Error('請先在超高 bench 進場')
  const r=d.renderer,s=d.scene,draw=r.renderBufferDirect,shadow=r.shadowMap.render,render=r.render
  const classes=new WeakMap(),tests=[],out=window.__t206c={status:'running',tests,split,n}
  let omit='',done=false
  try{
    d.manual(true)
    if(warm)d.frame(warm,1/60)
    r.renderBufferDirect=function(c,stage,g,m,o){
      if(stage===s){
        let k=classes.get(o)
        if(!k){k=category(o,m);classes.set(o,k)}
        if(k===omit)return
      }
      return draw.apply(this,arguments)
    }
    r.shadowMap.render=function(lights,stage){
      if(omit==='shadow'&&stage===s)return
      return shadow.apply(this,arguments)
    }
    r.render=function(stage){
      if(stage===s)done=true
      else if(done&&omit==='post'&&!r.info.autoReset)return
      return render.apply(this,arguments)
    }
    for(const mode of ['full','terrain','building','plants','water','actor','shadow','post','repeat']){
      omit=mode
      done=false
      run(n,{warm:0,split})
      const {view,rows}=window.__t188h
      out.view=view
      const t={mode}
      for(const k of ['ms','update','ui','cloud','shadow','scene','reflection','post','syncMs'])t[k]=median(rows.map(x=>x[k]))
      t.calls=r.info.render.calls;t.triangles=r.info.render.triangles
      tests.push(t)
    }
    const base=(tests[0].ms+tests.at(-1).ms)/2
    for(const t of tests)t.savedMs=+(base-t.ms).toFixed(3)
    out.status='done'
    return tests
  }finally{
    if(out.status==='running')out.status='error'
    r.renderBufferDirect=draw
    r.shadowMap.render=shadow
    r.render=render
  }
}

// 同一分頁先跑整幀 A/B/A，再用分段計時診斷原版。保留 manual(true)。
export async function dock(frames=240,n=30,warm=12){
  const {sites,run:tour}=await import('./tour204.mjs?v=206b')
  const d=window.__dbg
  if(!d?.stream204||d.quality!=='ultra'||new URLSearchParams(location.search).get('mp')!=='0'||
     window.__dock206c?.status==='running'||window.__t204?.status==='running'||d.stage188h||window.RC_MODAL||d.CCM||d.CB.dead)
    throw Error('請在超高 mp=0 單人場景結束其他量測再執行')
  const from=sites.findIndex(s=>s[0]==='inland')
  const [,,x,y,yaw,pitch]=sites[from]
  const flags=d.scene.userData,old=flags.before206c,safe=window.RC_SAFE
  const origin={x:d.P.X,y:d.P.Y,head:d.P.head,yaw:d.cam.yaw,pitch:d.cam.pitch,dist:d.cam.dist}
  const result=window.__dock206c={status:'running',whole:[]}
  try{
    d.manual(true)
    window.RC_SAFE=true
    // tour 每站會還原起點，先將它固定在碼頭，避免三輪之間串流其他區域。
    d.teleport(x,y)
    d.P.head=d.cam.yaw=yaw*Math.PI/180
    Object.assign(d.cam,{pitch,dist:6})
    for(const mode of ['before','after','repeat']){
      flags.before206c=mode!=='after'
      const row=(await tour({from,count:1,frames,warm})).find(r=>r.id==='inland')
      result.whole.push({mode,...row})
    }
    result.stops=survey(n,warm)
    result.view=window.__t206c.view
    result.status='done'
    return result
  }finally{
    if(result.status==='running')result.status='error'
    if(old===undefined)delete flags.before206c
    else flags.before206c=old
    window.RC_SAFE=safe
    d.teleport(origin.x,origin.y)
    d.P.head=origin.head
    Object.assign(d.cam,{yaw:origin.yaw,pitch:origin.pitch,dist:origin.dist})
  }
}

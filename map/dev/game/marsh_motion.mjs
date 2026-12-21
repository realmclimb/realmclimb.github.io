// 沼背獸沿用既有首領 AI 與動作鍵。只重排片段，不動預警、命中、位移或收招的計時。
function remap(T,source,keys,name){
  const time=t=>{
    let i=1
    while(i<keys.length-1&&t>keys[i][0])i++
    const [a,b]=keys[i-1],[c,d]=keys[i]
    return b+(d-b)*(t-a)/(c-a)
  }
  const tracks=source.tracks.map(track=>{
    const next=track.clone()
    for(let i=0;i<next.times.length;i++)next.times[i]=time(next.times[i])
    return next
  })
  return new T.AnimationClip(name,-1,tracks)
}
export function movesFor(T,raw,moves){
  const clips={}
  for(const [id,c] of Object.entries(raw)){
    const clip=T.AnimationClip.parse(c)
    clip.name='marsh_'+id
    clips[id]=clip
  }
  const {idle,walk,hit,death,emerge,warn,tailswipe,lunge}=clips
  const out={boar_idle:idle,boar_walk:walk,boar_trot:walk,boar_hit1:hit,boar_hitHeavy:hit,
    boar_deathL:death,boar_deathR:death,emerge,warn}
  for(const [id,m] of Object.entries(moves)){
    const off=m.off||0,start=off+m.wind,end=start+m.strike,stop=end+m.recover
    if(id==='boar_charge'){
      // 先壓低，最後 0.14 秒接到起跑姿勢，0.90～1.25 的衝咬走完 AI 的突進區間。
      const charge=remap(T,lunge,[[0,off],[.90,start],[1.25,end],[2.30,stop]],id)
      const pre=new Map(warn.tracks.map(t=>[t.name,t.createInterpolant()]))
      for(const track of charge.tracks){
        const it=pre.get(track.name),size=track.getValueSize()
        for(let i=0;i<track.times.length;i++){
          const t=track.times[i]
          if(t>=start)break
          const v=it.evaluate(t-off),k=Math.min(1,(start-t)/.14),j=i*size
          if(size===4)T.Quaternion.slerpFlat(track.values,j,track.values,j,v,0,k)
          else for(let n=0;n<size;n++)track.values[j+n]+=(v[n]-track.values[j+n])*k
        }
      }
      out[m.clip]=charge
    }else{
      // 素材沒有獨立後蹬。背後扇形使用較短的尾擊，保留原本背向判定。
      out[m.clip]=remap(T,tailswipe,[[0,off],[.4,start],[.53,start+m.at],[.75,end],[1.6,stop]],id)
    }
  }
  return out
}
export async function marshModel({THREE:T,loadGLB,loadJSON,prepModel,SPEC,MOBCB}){
  const [base,raw]=await Promise.all([loadGLB('g/marsh.json'),loadJSON('g/marsh_moves.json')])
  const spec={...SPEC.boar,len:SPEC.boar.len*1.45}
  const {g,k}=prepModel({scene:T.SkeletonUtils.clone(base.scene)},spec)
  const mix=new T.AnimationMixer(g.children[0]),acts={}
  for(const [key,clip] of Object.entries(movesFor(T,raw,MOBCB.marsh.moves)))acts[key]=mix.clipAction(clip)
  acts.boar_idle.play()
  return {spec,g,k,mix,acts}
}

// 出水只使用演出模型，不把戰鬥實體放入深水。落點在水門東岸的真實水線。
// 原鏡頭 (694,680) 已屬高地；同一河岸隨潮位向東西移動。
export function riseSite(gridH,waterAt){
  const y=668
  let x=667
  while(x<675 && waterAt(x,y)-gridH(x,y)>.1)x+=.05
  if(x>=675||x<=667)return null
  return {x:x-.05,y,w:waterAt(x-.05,y)}
}

export function emergePose(g,site,seconds,gridH){
  const t=Math.max(0,Math.min(2,seconds))
  const t1=Math.min(t/.85,1),t2=Math.max(0,Math.min(1,(t-.55)/1.45))
  const rise=t1*t1*(3-2*t1),step=t2*t2*(3-2*t2)
  const x=site.x-2.35+1.94*step
  const z=Math.max(gridH(x,site.y)-.04,site.w-1.25+rise*.82-step*.14+step**6*.34)
  g.position.set(x-600,z,550-site.y)
  g.rotation.set(-.18-.36*step,Math.PI/2,0,'YXZ')
}

// 獨立的演出分身只共用網格與材質。即使正式首領在 1.4 秒時生成，也不會搶走出水骨架。
export function riseActor({THREE:T,scene,gridH,waterAt},boss){
  const site=riseSite(gridH,waterAt)
  if(!site)return null
  const g=T.SkeletonUtils.clone(boss.g)
  const mix=new T.AnimationMixer(g.children[0])
  const act=mix.clipAction(boss.acts.emerge.getClip())
  act.setLoop(T.LoopOnce,1)
  act.clampWhenFinished=true
  act.play()
  let done=false
  function dispose(){
    if(done)return
    done=true
    scene.remove(g)
    mix.stopAllAction()
    mix.uncacheRoot(g.children[0])
  }
  function sample(t){
    if(done)return
    if(t>=2.2){dispose();return}
    mix.setTime(Math.min(2,t))
    emergePose(g,site,t,gridH)
  }
  g.visible=true
  scene.add(g)
  sample(0)
  return {site,sample,dispose}
}

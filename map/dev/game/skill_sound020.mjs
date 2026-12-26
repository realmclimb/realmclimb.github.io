// 鍵名取自 audio-index.events 與 cues。無對應的層不播放，沒有計時器。
export const events = {
  gsSweep:{swing:'swing/sword2h/strong'},
  gsCrag:{cast:'swing',swing:'heroSlam'},
  gsLunge:{cast:'dashWhoosh',swing:'swing/sword2h/thrust'},
  gsGuard:{cast:'heroBlock',block:'block/metal',swing:'counter'},
  gsSever:{swing:'swing/sword2h/strong',contact:'hit/strong'},
  gsWave:{cast:'charge/staff',full:'charged',shot:'swing/strong',contact:'hit/strong'},
  gsSky:{cast:'cast',land:'cast/quake'},
  twCross:{swing:['swing/knife','swing/knife/strong']},
  twFlow:{cast:'dodge/roll',swing:'swing/knife'},
  twWhirl:{swing:['swing/knife','swing/knife','swing/knife','swing/knife/strong']},
  twSunder:{swing:'swing/knife/strong',contact:'break'},
  twFlurry:{swing:[...Array(5).fill('swing/knife'),'swing/knife/strong']},
  twBack:{blink:'dashWhoosh',swing:'swing/knife/thrust'},
  bowQuick:{shot:'bow/shot'},bowCharge:{cast:'bow/draw',full:'charged',shot:'bow/shot'},
  bowPierce:{shot:'cast/pierce',contact:'arrow/hit/flesh'},
  bowHop:{cast:'heroJump',shot:'cast/backshot'},
  bowRain:{mark:'bow/shot',land:'arrow/hit/dirt'},
  bowTriple:{shot:'bow/shot'},bowBind:{shot:'bow/shot',contact:'hit/magic'},
  bowEagle:{cast:'charge/bow',shot:'arrow/fly',contact:'hit/strong'},
  iceSpear:{shot:'swing/staff/thrust',contact:'hit/magic'},
  thunder:{land:'thunder/near'},nova:{swing:'boom/magic'},
  frostBloom:{land:'boom/light'},chainBolt:{chain:'hit/magic',miss:'swing/staff/thrust'},
  meteor:{mark:'cast/fire',land:'boom/strong/magic'},
  thousand_cranes:{open:'talent',launch:'arrow/fly',contact:'hit/magic',burst:'heroSlam'}
}
// 檔名、技能、實際事件、追加音量、限定段號（從零起）。舊聲照播，缺檔不派發附加層。
// mark 是指定落點，land 是落地。箭雨只加強第一波，旋刃只加強起轉，格擋逐次觸發。
export const accents = {
  gs_sever:         ['gsSever','swing',.66],
  gs_sky:           ['gsSky','land',.66],
  gs_wave:          ['gsWave','shot',.66],
  gs_wave_b:        ['gsWave','shot',.66],   // 和 gs_wave 輪流，跟著施放號換
  gs_guard_block:   ['gsGuard','block',.52],
  gs_guard_counter: ['gsGuard','swing',.66],
  tw_flurry_end:    ['twFlurry','swing',.66,5],
  tw_sunder:        ['twSunder','swing',.58],
  tw_back:          ['twBack','swing',.58],
  bow_rain:         ['bowRain','land',.58,0],
  bow_bind:         ['bowBind','contact',.58],
  bow_eagle:        ['bowEagle','shot',.66],
  st_meteor_fall:   ['meteor','mark',.58],
  st_frost:         ['frostBloom','land',.58],
  st_chain:         ['chainBolt','chain',.58],
  thousand_cranes:  ['thousand_cranes','open',.66],
  gs_sweep:         ['gsSweep','swing',.58],
  gs_crag:          ['gsCrag','swing',.58],
  gs_lunge:         ['gsLunge','swing',.58],
  tw_whirl:         ['twWhirl','swing',.52,0],
  bow_pierce:       ['bowPierce','shot',.58],
  st_ice:           ['iceSpear','shot',.58],
  st_thunder:       ['thunder','land',.52],
  st_nova:          ['nova','swing',.58]
}
const turns = {gs_wave:'gs_wave_b'}
const extra = new Map(Object.entries(accents).filter(([key])=>!Object.values(turns).includes(key)).map(([key,[id,event,vol,part]]) =>
  [id+'/'+event,{key,vol,part}]))
export function skillAudio(play,send){
  let firstChain
  const emit=(key,vol,rate,cast,beat)=>{
    send?.(cast,key,vol,rate,beat)
    play(key,vol,rate)
    return true
  }
  // 飛行物可晚於下一招命中。逐施放號、逐刀去重，保留不同波次。
  const last=Array(32)
  return (name,c,d)=>{
    const id=c.id,i=name==='contact'?c.i:name==='swing'?d:0
    if(name==='cancel'){send?.(c.cast,null);return true}
    if(name==='chain')firstChain=c.cast
    if(name==='contact'&&id==='chainBolt'&&firstChain===c.cast){firstChain=null;return true}
    // 段號跟著實際離弦、刀光、盾牌閃光與雷擊。取消仍按施放號清理。
    let beat
    if(id==='bowTriple')beat=name==='shot'?'arrow'+d.hit.i:'hit'+i
    if(id==='twFlurry')beat='slash'+(name==='swing'?d:c.i)
    if(id==='gsGuard')beat=name==='block'?'block'+c.blocks:name==='cast'?'raise':'counter'
    if(id==='chainBolt')beat=name==='chain'?'bolt':name==='miss'?'miss':'jump'+c.jump
    if(name==='impact'){
      const [res,crit,strong]=d
      if(res==='armor')return emit('block/weapon',.55,1,c.cast,beat)
      const soft=id==='bowRain'||id==='twFlurry'||id==='bowTriple'
      return emit('beastHit',soft?.55:res==='kill'?1.05:strong||crit?1:.9,res==='kill'?.9:crit?1.08:1.04,c.cast,beat)
    }
    const value=events[id]?.[name]
    const key=Array.isArray(value)?value[i]:value
    if(!key)return false
    if(name==='contact'){
      const slot=c.cast%last.length
      if(last[slot]?.cast!==c.cast)last[slot]={cast:c.cast,mask:0}
      if(last[slot].mask&(1<<i))return true
      last[slot].mask|=1<<i
    }
    const soft=id==='twFlurry'&&i<5 || id==='bowTriple' || id==='bowRain'&&name==='land'
    const serial=c.cast??c.hit?.cast
    emit(key,name==='contact'?.66:name==='block'?.52:soft?.58:.82,1,serial,beat)
    const layer=extra.get(id+'/'+name)
    if(layer && (layer.part==null || layer.part===d)){
      const files=globalThis.rcSkillFiles,other=turns[layer.key]
      const file=serial%2 && files?.[other]?other:layer.key
      if(files?.[file])emit(file,layer.vol,1,serial,beat)
    }
    return true
  }
}

// 旁聽只認本表的短音效，不接受遠端指定任意錄音、音量或播放速率。
const allowed=new Set([...Object.keys(accents),'beastHit','block/weapon',...Object.entries(events)
  .filter(([id])=>id!=='thousand_cranes').flatMap(([,v])=>Object.values(v).flat())])
const levels=new Set([.52,.55,.58,.66,.82,.9,1,1.05])
const rates=new Set([.9,1,1.04,1.08])
const range=80
export function skillMix(recording,frame=()=>globalThis.document?.timeline?.currentTime){
  const played=new Map(),pending=[]
  function play(key,vol,rate){
    const f=frame()
    if(f!=null && played.get(key)===f)return
    played.set(key,f)
    recording(key,vol,rate)
  }
  // 只用平時心跳估兩台機器的時差，不能讓晚到的音效自行校時。
  // 取最短傳遞樣本。一般延遲留給緩衝，明顯不同步才補償。
  function clock(peer,sent,now){
    if(peer.soundClock>=sent)return
    peer.soundClock=sent
    peer.skew=Math.min(peer.skew??Infinity,now-sent)
    peer.offset=peer.skew < -50 || peer.skew > 180 ? peer.skew-50 : 0
  }
  // 只收實際派發的聲音，不從可補播的動畫推算。獨立序號與快照首包水位。
  function read(peer,rows,first,dist,now,beats){
    if(!Array.isArray(rows))return
    for(const row of rows.slice(-16)){
      if(!Array.isArray(row)||row.length!==6)continue
      const [seq,cast,at,key,vol,rate]=row
      if(!Number.isSafeInteger(seq)||seq<1||seq<=(peer.soundSeq||0)||
         !Number.isSafeInteger(cast)||cast<1||!Number.isSafeInteger(at))continue
      peer.soundSeq=seq
      if(key===null){
        for(let i=pending.length-1;i>=0;i--)
          if(pending[i].peer===peer&&pending[i].cast===cast)pending.splice(i,1)
        continue
      }
      if(first||!(dist<range)||!allowed.has(key)||!levels.has(vol)||!rates.has(rate))continue
      if(Object.hasOwn(accents,key) && (vol!==accents[key][2] || rate!==1 || !globalThis.rcSkillFiles?.[key]))continue
      // 房間會合併同一批更新，保留段間距。過期或時鐘異常時寧可略過。
      const age=now-at-(peer.offset||0)
      if(age>350||age< -100||pending.length>=96)continue
      const beat=beats?.[seq]
      pending.push({peer,cast,key,vol,rate,due:now-age+220,beat:typeof beat==='string'?beat:null})
    }
  }
  function sync(r,cast,beat,P){
    for(let i=0;i<pending.length;){
      const q=pending[i]
      if(q.peer.id!==r.peer||q.cast!==cast||q.beat!==beat){i++;continue}
      pending.splice(i,1)
      const d=Math.hypot(r.x-P.X,r.y-P.Y)
      if(d<range&&Date.now()-q.due<600)play(q.key,q.vol*Math.pow(1-d/range,1.6),q.rate)
    }
  }
  function pump(players,P,now){
    for(let i=0;i<pending.length;){
      const q=pending[i],d=Math.hypot(q.peer.X-P.X,q.peer.Y-P.Y)
      if(!players.includes(q.peer)||!(d<range)||now-q.due>(q.beat?600:130)){pending.splice(i,1);continue}
      if(q.beat||now<q.due){i++;continue}
      pending.splice(i,1)
      play(q.key,q.vol*Math.pow(1-d/range,1.6),q.rate)
    }
    // 同一張畫面可能跨過數次遊戲更新，不能用停住的動畫時鐘合併下一格的箭。
    played.clear()
  }
  return {play,read,pump,clock,sync,clear(){pending.length=0}}
}

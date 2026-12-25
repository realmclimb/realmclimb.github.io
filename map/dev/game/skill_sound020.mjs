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
  frostBloom:{land:'boom/light'},chainBolt:{chain:'hit/magic'},
  meteor:{mark:'cast/fire',land:'boom/strong/magic'},
  thousand_cranes:{open:'talent',launch:'arrow/fly',contact:'hit/magic',burst:'heroSlam'}
}
export function skillAudio(play){
  // 飛行物可晚於下一招命中。逐施放號、逐刀去重，保留不同波次。
  const last=Array(32)
  return (name,c,d)=>{
    const id=c.id,i=name==='contact'?c.i:name==='swing'?d:0
    const value=events[id]?.[name]
    const key=Array.isArray(value)?value[i]:value
    if(!key)return false
    if(name==='contact'){
      const slot=c.cast%last.length
      if(last[slot]?.cast!==c.cast)last[slot]={cast:c.cast,mask:0}
      if(last[slot].mask&(1<<i))return true
      last[slot].mask|=1<<i
    }
    play(key,name==='contact' ? .66 : id==='twFlurry'&&i<5 ? .62 : .82,1)
    return true
  }
}

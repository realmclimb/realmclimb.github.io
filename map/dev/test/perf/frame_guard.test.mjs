import test from 'node:test'
import assert from 'node:assert/strict'
import { levels, scaleFor, meter, refreshHz, goal, startRefresh } from '../../render/frame_guard.mjs'
import { summarize } from '../../render/benchmark.mjs'

const tiers = { extreme:{sm:6144,pr:2.5}, ultra:{sm:4096,pr:2}, high:{sm:3072,pr:1.75} }
function replay(target) {
  const calls = []
  const clock = meter(target,direction=>{calls.push(direction); return true})
  function run(fps,sec) {
    for(let i=0;i<fps*sec;i++)clock.sample(1000/fps)
  }
  return {calls,clock,run}
}
test('4060 Ti 晴天及非同步上限不降，暴雨 74 fps 且 1% low 58 在五秒降一級',()=>{
  for(const [target,fps] of [[100,101],[100,228],[75,76],[75,138],[75,134],[100,100],[75,75]]){
    const {calls,run}=replay(target)
    run(fps,15)
    assert.deepEqual(calls,[])
  }
  const {calls,clock}=replay(75)
  const frames=[]
  for(let s=0;s<5;s++) {
    for(let i=0;i<74;i++) {
      const dt=i===0?1000/58:(1000-1000/58)/73
      assert.equal(calls.length,0)
      frames.push(dt)
      clock.sample(dt)
    }
  }
  const stats=summarize(frames)
  assert.ok(Math.abs(stats.low1-58)<1e-6 && Math.abs(stats.fps-74)<1e-6)
  assert.deepEqual(calls,[1])
})
test('只有 1% low 未達標也要降，等於 50 不降',()=>{
  for(const low of [49,50,51]){
    const {calls,clock}=replay(100)
    const frames=[]
    for(let i=0;i<600;i++) {
      const ms=i%100===0?1000/low:(5000-6*1000/low)/594
      frames.push(ms)
      clock.sample(ms)
    }
    assert.ok(Math.abs(summarize(frames).low1-low)<1e-6)
    assert.deepEqual(calls,low<50?[1]:[])
  }
})
test('瞬間跌落、隱藏中斷、跨統計區間的連續五秒',()=>{
  const {calls,clock,run}=replay(100)
  run(95,4)
  clock.pause()
  run(95,4)
  run(101,2)
  run(99,4)
  assert.deepEqual(calls,[])
  run(99,1)
  assert.deepEqual(calls,[1])
})
test('連續二十秒餘裕才回升，回升後立即失敗要再等四十秒',()=>{
  const {calls,run}=replay(75)
  run(74,5)
  run(76,25)
  run(90,19)
  assert.deepEqual(calls,[1])
  run(90,1)
  run(74,5)
  run(90,39)
  assert.deepEqual(calls,[1,-1,1])
  run(90,1)
  assert.deepEqual(calls,[1,-1,1,-1])
})
test('先效果再解析度，硬體受限時跳過相同階段，不低於高畫質',()=>{
  for(const q of ['extreme','ultra'])for(const dpr of [1,1.75,1.8,2,2.5,3]){
    const list=levels(q,tiers,dpr)
    const floor=Math.min(1.75,dpr)
    assert.deepEqual(list.at(-1),{shadow:3072,ratio:floor,cloud:'high',mirror:false,glass:false,glow:false,ao:'high',leaf:false})
    for(const [i,v] of list.entries()){
      if(i)assert.notDeepEqual(list[i-1],v)
      if(v.ratio<list[0].ratio)assert.deepEqual({...v,ratio:floor},list.at(-1))
    }
  }
  const limited=levels('extreme',{...tiers,extreme:{sm:4096,pr:2.5}},1)
  // 12-22 多了遮蔽取樣與葉片投影兩級，陰影仍是最後才降。
  const sizes=limited.map(v=>v.shadow)
  assert.equal(sizes.at(-1),3072)
  assert.ok(sizes.slice(0,-1).every(n=>n===4096))
  const order=k=>limited.findIndex((v,i)=>i&&v[k]!==limited[i-1][k])
  assert.ok(order('ao')<order('cloud')&&order('leaf')<order('mirror')&&order('glass')<order('mirror'))
})
test('總像素有上限：4K 與高倍率螢幕自動縮小超取樣，一般螢幕不受影響',()=>{
  const t={pr:2.5,ss:1.5,budget:9e6}
  assert.equal(scaleFor(t,1,1920,1080),1.5)
  assert.ok(scaleFor(t,1,3840,2160)<1.05&&scaleFor(t,1,3840,2160)>=1)
  assert.ok(scaleFor(t,2,1920,1080)**2*1920*1080<=9e6+1)
})
test('固定種子重播一千個五秒區間，尾端判斷與 F8 完整排序一致',()=>{
  let seed=192
  const next=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
  for(let i=0;i<1000;i++){
    const {clock,calls}=replay(75)
    const frames=[]
    let time=0
    while(time<5000){
      const dt=next()<.01?12+next()*18:6+next()*4
      time+=dt
      frames.push(dt)
      clock.sample(dt)
    }
    const result=summarize(frames)
    assert.ok(result.fps>75)
    assert.deepEqual(calls,result.low1<50?[1]:[])
  }
})


test('量測啟動期 rAF，忽略隱藏時間與偶發短幀、漏刷新，不把持續半速當上限',()=>{
  let raf
  const doc=globalThis.document, prior=globalThis.requestAnimationFrame
  try {
    globalThis.document={hidden:false}
    globalThis.requestAnimationFrame=f=>{raf=f}
    const probe=startRefresh()
    let t=5
    for(let i=0;i<12;i++) raf(t+=1000/60)
    document.hidden=true
    raf(t+=60000)
    document.hidden=false
    for(let i=0;i<145;i++) raf(t+=i>=97?1000/72:1000/144)
    assert.equal(probe.hz,144)
    let down=0
    const m=meter(75,dir=>{down+=dir},probe)
    for(let i=0;i<360;i++)m.sample(1000/72)
    assert.equal(down,1)
  } finally {
    globalThis.document=doc
    globalThis.requestAnimationFrame=prior
  }
})

test('60／75／120／144／165 Hz 貼齊、低於門檻、低尾端與 60 Hz 回升',()=>{
  for(const hz of [60,75,120,144,165]){
    const ms=1000/hz
    const intervals=Array.from({length:48},(_,i)=>i===1?2:i%9===0?ms*2:ms+(i%2?.05:-.05))
    const measured=refreshHz(intervals)
    assert.ok(Math.abs(measured-hz)<.2)
    for(const tier of [75,100]){
      const calls=[]
      const m=meter(tier,d=>{calls.push(d);return true},{hz:measured})
      const cap=goal(tier,hz)
      assert.equal(cap,Math.min(tier,hz*.95))
      for(let i=0;i<10*hz;i++) m.sample(ms+(i%2?.05:-.05))
      assert.deepEqual(calls,[])
      m.pause()
      const under=Math.ceil(cap)-1
      for(let i=0;i<5*under;i++)m.sample(1000/under)
      assert.deepEqual(calls,[1])
      if(hz===60){
        for(let i=0;i<1200;i++)m.sample(ms)
        assert.deepEqual(calls,[1,-1])
      }
      m.reset()
      calls.length=0
      for(let i=0;i<5*hz;i++)m.sample(i%80===0?32:ms)
      assert.deepEqual(calls,[1])
    }
  }
})

test('v0.9 迷斯林與出生點兩組吞吐，僅高更新率的極致暴雨保守值退一級',()=>{
  for(const hz of [60,75,120,144,165]){
    for(const [tier,fps] of [[100,113],[100,190],[75,81],[75,117],[75,76],[75,138],[75,74],[75,134]]){
      const calls=[]
      const m=meter(tier,d=>calls.push(d),{hz})
      const shown=Math.min(hz,fps)
      const worst=fps===74?1000/58:1000/shown
      for(let i=0;i<5*shown;i++){
        m.sample(i%shown===0?worst:(1000-worst)/(shown-1))
      }
      assert.deepEqual(calls,hz>=120 && fps===74?[1]:[],[hz,tier,fps].join('/'))
    }
  }
})
test('啟動期無有效樣本時僅保護貼齊的低上限，不把 74 誤認為 75',()=>{
  for(const fps of [60,74,75]){
    const probe={hz:0}, calls=[]
    const m=meter(75,d=>calls.push(d),probe)
    for(let i=0;i<fps*8;i++)m.sample(1000/fps)
    assert.equal(probe.hz,fps===74?0:fps)
    assert.deepEqual(calls,fps===74?[1]:[])
  }
})
test('固定刷新時以整個刷新週期呈現，75 Hz 每秒漏一次的實際 1% low 只有 37.5',()=>{
  for(const hz of [60,75,120,144,165]){
    for(const [tier,rate] of [[75,74],[75,76],[75,81],[75,117],[75,138],[75,134],[100,113],[100,190]]){
      const fps=Math.min(hz,rate)
      const stamp=i=>Math.round(10000*Math.floor(i*hz/fps)/hz)/10
      const frames=Array.from({length:fps*5},(_,i)=>stamp(i+1)-stamp(i))
      const log=[]
      const m=meter(tier,d=>log.push(d),{hz})
      for(const dt of frames)m.sample(dt)
      if(hz===75 && rate===74)assert.ok(Math.abs(summarize(frames).low1-37.5)<.1)
      assert.deepEqual(log,hz>=75 && rate===74?[1]:[],[hz,tier,rate].join('/'))
    }
  }
})

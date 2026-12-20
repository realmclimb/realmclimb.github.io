import test from 'node:test'
import assert from 'node:assert/strict'
import { displayWatch, meter } from '../../render/frame_guard.mjs'

// 重播實際視窗座標與 rAF 間距。相同解析度、倍率，且沒有 resize 或螢幕權限。
function replay(tier=75, initial=144) {
  const win={screenX:40,screenY:50,screen:{width:1920,height:1080}}
  const probe={hz:initial}, decisions=[]
  const monitor=displayWatch(probe,win)
  const clock=meter(tier,d=>{if(d===1)decisions.push(probe.hz);return false},probe)
  let paused=false
  function frame(ms) {
    if(monitor.tick(ms)){
      if(!paused)clock.pause()
      paused=true
    }else if(paused)paused=false
    else clock.sample(ms)
  }
  function play(fps,seconds,jitter=0) {
    for(let i=0;i<fps*seconds;i++)frame(1000/fps+(i%2?jitter:-jitter))
  }
  return {win,probe,decisions,monitor,frame,play}
}

for(const tier of [75,100]){
  test(tier+' fps 檔在同尺寸螢幕 144 → 60 → 144 反覆十趟，不誤降；回程真的半速要降',()=>{
    const {win,probe,decisions,play}=replay(tier)
    for(let i=0;i<10;i++){
      win.screenX=-1800
      play(60,10,.05)
      assert.equal(probe.hz,60)
      win.screenX=40
      play(144,10,.05)
      assert.equal(probe.hz,144)
    }
    assert.deepEqual(decisions,[])
    play(72,6)  // 從任意時點切入，包含第一個未滿一秒的混合區間。
    assert.deepEqual(decisions,[144])
  })
}

test('同螢幕移窗遇 72 fps 仍依 144 Hz 判定，垂直移窗亦能返回',()=>{
  const {win,probe,decisions,play}=replay()
  win.screenY=60
  play(72,7)
  assert.equal(probe.hz,144)
  assert.deepEqual(decisions,[144])
  win.screenY=-1030
  play(60,8)
  assert.equal(probe.hz,60)
  win.screenY=50
  play(72,7)
  assert.equal(probe.hz,144)
  assert.deepEqual(decisions,[144,144])
})

test('靜止慢幀不重測，移到 60 Hz 後真掉至 55 fps 仍要降',()=>{
  const {win,probe,decisions,play}=replay()
  play(60,5)
  assert.equal(probe.hz,144)
  win.screenX=2200
  play(60,8)
  play(55,6)
  assert.deepEqual(decisions,[144,60])
})

test('背景移窗、拖曳折返、短暫混合節拍及低尾端',()=>{
  const {win,probe,decisions,play,frame,monitor}=replay()
  win.screenX=1850
  play(60,.6)
  monitor.pause()
  win.screenX=30
  frame(60000)
  play(144,8)
  assert.equal(probe.hz,144)
  monitor.pause()
  win.screenX=2000
  play(144,.4)
  play(60,7)
  assert.equal(probe.hz,60)
  assert.deepEqual(decisions,[])
  for(let i=0;i<300;i++)frame(i%60===0?30:1000/60)
  assert.deepEqual(decisions,[60])
})

test('可見原點切換能區分 120 → 60 與 120 上的半速，倍率與視窗座標不必改',()=>{
  const {win,probe,decisions,play}=replay(100,120)
  win.screen.availLeft=0
  play(120,2)
  win.screen.availLeft=1920
  play(60,8)
  assert.equal(probe.hz,60)
  win.screen.availLeft=0
  play(120,8)
  assert.equal(probe.hz,120)
  assert.deepEqual(decisions,[])
})

test('移窗後持續嚴重慢幀時，重測有上限，不可一直停用保護',()=>{
  const {win,probe,decisions,play}=replay()
  win.screenX=300
  play(10,8)
  assert.equal(probe.hz,144)
  assert.deepEqual(decisions,[144])
})

test('同步來源晚一秒才改變，正反向仍能重測',()=>{
  const {win,probe,decisions,play}=replay()
  win.screenX=2000
  play(144,1)
  play(60,8)
  assert.equal(probe.hz,60)
  win.screenX=40
  play(60,1.5)
  play(144,8)
  assert.equal(probe.hz,144)
  assert.deepEqual(decisions,[])
})

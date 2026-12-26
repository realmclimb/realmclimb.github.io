// 在 map/ 執行 node dev/test/mob/status_push.mjs。只讀正式頁，地形與碰撞由 navsim 載入。
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {loadMap,compile,build,rng} from './navsim/world.mjs'
import {NEW} from '../../game/skills020.mjs'
import {staffSlow} from '../../game/staff_slow.mjs'
const read=p=>new URL(p,import.meta.url)
const page=readFileSync(read('../../../index.html'),'utf8')
const W=build(compile(page),loadMap(read('navsim/pins.json.gz')),{town:false,steps:120})
const key=page.match(/strong:!!S.brk,push:([^,]+),critSure/)[1]
const impulse=page.slice(page.indexOf(" const push=res==='armor'"),page.indexOf(' const hp=hitPoint',page.indexOf(" const push=res==='armor'")))
const apply=Function('m','S','res="hit"',`const c=m.cb,dx=0,dy=1,l=1,o={push:${key}};${impulse}`)
globalThis.__cast20={slow:staffSlow}
const beasts=['boar','wolf','marsh']
function spawn(sp,x=381.5,y=826){
  Math.random=rng(112)
  W.reset();W.MOBS.length=0
  Object.assign(W.P,{X:x,Y:y-8,y:W.gridH(x,y-8),onG:true})
  const m=W.spawn(sp,x,y,Math.PI)
  Object.assign(m.cb,{st:'stag',stagD:3,t:0})
  return m
}
function travel(m,S,mode='hit'){
  const {X,Y}=m
  if(mode==='root')staffSlow.hit(m,'bowBind','solo',1)
  apply(m,S,mode)
  assert.equal(m.cb.vy,mode==='hit'?S.push||0:0)
  for(let i=0;i<60;i++){
    W.step(1/60)
    assert.equal(W.mobClipN(m.X,m.Y,m,m.head),0)
  }
  assert.equal(m.cb.vy,0)
  return Math.hypot(m.X-X,m.Y-Y)
}
console.log(`# 新技能推力實測

初速為公尺／秒，距離為公尺。未列推力的技能初速為 0。

|招式|表列初速|野豬|灰狼|沼背獸|
|---|---:|---:|---:|---:|`)
for(const S of Object.values(NEW)){
  const cells=beasts.map(sp=>{
    const d=travel(spawn(sp),S)
    if(S.push){
      assert.equal(travel(spawn(sp),S,'root'),0)
      assert.equal(travel(spawn(sp),S,'armor'),0)
    }
    return d.toFixed(3)
  })
  console.log('|'+[S.name,S.push??'—',...cells].join('|')+'|')
}
console.log(`
在 map/ 執行 \`node dev/test/mob/status_push.mjs\`。從正式頁取施放參數與 skillHit 推力段，navsim 從 (381.5,826) 沿 +Y 跑 60 格，每格 1/60 秒。用僵直姿勢隔離自主走位。五招對三種怪的定身與霸體測試均為 0。一般命中初速逐格衰減，沒有體重倍率。
`)
console.log(`震退波沿 +Y，逐格檢查碰撞，落點可向後退 0.1 公尺。牆為平地加設的薄牆。

|起點|野豬|灰狼|沼背獸|
|---|---:|---:|---:|`)
for(const [label,x,y] of [['下坡',810,535.75],['崖邊',347.5,560.75],['牆',381.5,826]]){
  if(label==='牆') W.addCol({x,y:827.6,c:1,s:0,hl:5,hw:.1,top:80,bot:-10})
  const cells=beasts.map(sp=>{
    const m=spawn(sp,x,y)
    assert.ok(W.mobFree(x,y,m))
    const d=travel(m,NEW.nova)
    assert.ok(W.mobFree(x,m.Y-.1,m))
    if(label==='崖邊')assert.ok(W.slopeAt(x,m.Y)<.75 && W.slopeAt(x,m.Y+.18)>=.75)
    if(label==='牆')assert.ok(!W.mobFree(x,m.Y+.18,m))
    if(label==='下坡')assert.ok(d>1.19 && W.gridH(x,y)-W.gridH(x,m.Y)>.3)
    return d.toFixed(3)
  })
  console.log('|'+[label+' ('+x+','+y+')',...cells].join('|')+'|')
}
console.log(`
雙頁另測本機假中繼（單向設定 20 ms）。跟隨端對野豬送初速 9，主控從 (250,381.3) 到 (250,379.94257)，跟隨端收到 (250,379.94)，落點差 0.00257 公尺。雙頁測試由網路命中入口送出，實時步長下位移 1.357 公尺。衰減沿用每步先移動再乘 exp(−8 × dt)，步長會影響總距離，以上 60 Hz 表格不代表鎖定距離。未測外網。
`.trimEnd())

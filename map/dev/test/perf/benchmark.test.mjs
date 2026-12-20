import test from 'node:test'
import assert from 'node:assert/strict'
import { benchmark, summarize } from '../../render/benchmark.mjs'

test('幀率以總時間計算，包含長幀，百分位用 nearest rank', () => {
  const m = summarize([...Array(98).fill(10), 40, 980])
  assert.deepEqual(m, { low1:1000/980, frames:100, duration:2000, fps:50, p50:10, p95:10, p99:40, worst:980, over33:2 })
})

test('F8 等高模與雲，背景及改尺寸丟棄整段，非 1080p 不判達標', () => {
  const el = {style:{}}
  const events = {}
  const listen = (k,f) => {events[k]=f}
  globalThis.document = {createElement:()=>el, body:{appendChild(){}}, addEventListener:listen}
  globalThis.window = {addEventListener:listen}
  const gl={getExtension:()=>null, getParameter:()=>'test', isContextLost:()=>false,
    drawingBufferWidth:1920, drawingBufferHeight:1080}
  const tick = benchmark({getContext:()=>gl})
  const step=(t,ok=true)=>tick(t,'ultra',{X:0,Y:0},{kind:'clear'},ok,32)
  const begin=()=>events.keydown({code:'F8', preventDefault(){}})
  begin()
  step(10,false)
  assert.match(el.textContent,/等待/)
  step(20)
  document.hidden=true
  events.visibilitychange()
  document.hidden=false
  step(40000)
  assert.equal(window.RC_BENCH_RESULTS.length,0)
  begin()
  step(40100)
  gl.drawingBufferWidth=1280
  step(40120)
  assert.match(el.textContent,/尺寸改變/)
  begin()
  for(let t=41000;t<=66000;t+=10)step(t)
  assert.equal(window.RC_BENCH_RESULTS[0].frames,2000)
  assert.match(el.textContent,/僅參考/)
  gl.drawingBufferWidth=1920
  begin()
  step(70000)
  step(75250)
  step(95000)
  assert.equal(window.RC_BENCH_RESULTS.length,1)
  step(95250)
  assert.equal(window.RC_BENCH_RESULTS[1].duration,20000)
  assert.match(el.textContent,/未達標/)
  for(const [q,target] of [['low',0],['mid',0],['high',144],['ultra',100],['extreme',75]]){
    begin()
    for(let t=100000;t<=125000;t+=5)tick(t,q,{X:1,Y:1},{kind:'clear'},true,target===100?32:target===75?56:0)
    const result=window.RC_BENCH_RESULTS.at(-1)
    assert.equal(result.target,target)
    assert.equal(result.verdict,target?'達標':'對照')
  }
  begin()
  for(let t=130000;t<=154995;t+=5)step(t)
  step(156000)
  const slow=window.RC_BENCH_RESULTS.at(-1)
  assert.ok(slow.fps>100 && slow.low1<60)
  assert.equal(slow.verdict,'未達標')
  const trimmed=benchmark({getContext:()=>gl},'cloud')
  begin()
  for(let t=200000;t<=225000;t+=5)trimmed(t,'extreme',{X:1,Y:2},{kind:'storm'},true,56)
  assert.equal(window.RC_BENCH_RESULTS[0].trim,'cloud')
  assert.equal(window.RC_BENCH_RESULTS[0].verdict,'降級對照')
  assert.match(el.textContent,/對照 cloud/)
  delete globalThis.window
  delete globalThis.document
})

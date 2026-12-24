import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readFileSync } from 'node:fs'
const page = readFileSync(new URL('../../../index.html', import.meta.url), 'utf8')
const cut = (a,b) => page.slice(page.indexOf(a),page.indexOf(b,page.indexOf(a)))
const run = Function('cbMob', 'bodyFix', 'mobVel', 'packTurn', 'ang',
  cut('function cbMobBody(', '// 12-14 Codex #4') + cut('function bossView(', 'function stepMobs(') +
  'return (m,dt)=>{cbMobBody(m,dt);return bossView(m)}')
for (const [name, v, w] of [['慢走',.7,0],['追擊',7.7,0],['轉身',0,4]]) test('夜鉤猞 144 Hz '+name, () => {
  const wrap = a => Math.atan2(Math.sin(a),Math.cos(a))
  const tick = run((m,dt)=>{m.X+=v*dt;m.head=wrap(m.head+w*dt);return true},()=>{},()=>{},0,wrap)
  const m = {X:0,Y:0,y:1,head:3,sp:'lynx',cb:{st:'chase'}}
  let x=0,h=3
  for(let i=1;i<=288;i++){
    const view=tick(m,1/144)
    if(i>4){
      assert.ok(Math.abs(view.X-x-v/144)<1e-9)
      assert.ok(Math.abs(wrap(view.head-h)-w/144)<1e-9)
    }
    x=view.X;h=view.head
    assert.ok(Math.abs(m.X-v*Math.floor(i*60/144)/60)<1e-9)
    assert.ok(Math.abs(wrap(m.head-3-w*Math.floor(i*60/144)/60))<1e-9)
  }
})

import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createMobSync} from '../../../mp/mobsync.mjs'

test('遠端刀擊沿用事件高水位，重送、晚加入、切換、非刀擊與舊端不誤播',t=>{
  const shots=[],r={enchantEl:'fire'}
  globalThis.window={}
  globalThis.RCMP={remotes:new Map([['A',r]])}
  globalThis.__mpHost={hitEnchantFX:(actor,m,p,heavy)=>shots.push([actor===r,m.net.id,p.y,heavy])}
  t.after(()=>{delete globalThis.window;delete globalThis.RCMP;delete globalThis.__mpHost})
  function client(peerId,peers){
    let last
    const m={sp:'boar',X:1,Y:1,cb:{hp:500,max:500,flash:0}}
    const sync=createMobSync({peerId,connected:()=>true,peers,presence:p=>{last=structuredClone(p)}},
      {MOBS:[m],P:{X:0,Y:0},CB:{},freePack(){},hitPoint:()=>({y:2}),burst(){},dmgNum(){}})
    return {tick(){sync.tick(.12);return last},m,sync}
  }
  const a=client('A',()=>[])
  function hit(code){a.m.net.hit(1,3,0,0,1,0,true,code)}
  a.tick()
  hit(2)
  let pr
  const b=client('B',()=>[{peer:'A',presence:pr}])
  const send=()=>{pr={g:'m1',s:[0,0],...a.tick()};b.tick()}
  send()
  assert.equal(shots.length,0)
  hit(1)
  a.m.net.freeze(1)
  hit(0)
  hit(2)
  send()
  send()
  assert.deepEqual(shots,[[true,0,2,false],[true,0,2,true]])
  assert.equal(b.sync.hits,3)
  r.enchantEl='ice'
  hit(1)
  hit(4)
  for(let i=0;i<14;i++)hit(0)
  hit(3)
  send()
  assert.deepEqual(shots.slice(2),[[true,0,2,true],[true,0,2,false]])
  hit(1)
  send()
  hit(4)
  pr={...pr,...a.tick(),blade72:undefined}
  b.tick()
  hit(4)
  const late=client('C',()=>[{peer:'A',presence:pr}])
  pr={...pr,...a.tick()}
  late.tick()
  r.enchantEl=null
  b.tick()
  assert.equal(shots.length,4)
  assert.equal(late.sync.hits,0)
})

test('新招演出只在開關開啟且附近有人時送，初見、重送與關閉期間不補播',t=>{
  globalThis.window={}
  const seen=[]
  globalThis.__cast20={receive:(r,e)=>seen.push(e[4])}
  t.after(()=>{delete globalThis.window;delete globalThis.__cast20;delete globalThis.RC_SK020})
  let x=81,packet
  const make=(peerId,peers)=>createMobSync({peerId,connected:()=>true,peers,presence(p){if(peerId==='A')packet=structuredClone(p)}},
    {MOBS:[{sp:'boar',X:1,Y:1,cb:{hp:500,max:500,moves:{},mcd:{}}}],P:{X:0,Y:0},CB:{},freePack(){}})
  const a=make('A',()=>[{peer:'B',presence:{g:'m1',mv:packet?.mv,b72:[1,0,0,0],s:[x,0]}}])
  const b=make('B',()=>[{peer:'A',presence:{g:'m1',s:[0,0],...structuredClone(packet)}}])
  const send=(n,phase=0)=>a.visual('gsSweep',n,phase,phase===0?1000:phase===1?[[0,1,1,400]]:0)
  globalThis.RC_SK020=true
  a.tick(.12);a.tick(.12);assert.equal(send(1),false)
  x=1;a.tick(.12);globalThis.RC_SK020=false;assert.equal(send(2),false)
  globalThis.RC_SK020=true;assert.equal(send(3),true)
  a.tick(.12);b.tick(.12);assert.equal(packet.e72.length,1)
  send(4);send(4,1);send(4,2);a.tick(.12);b.tick(.12);b.tick(.12)
  globalThis.RC_SK020=false;packet.e72.push([5,'v20','gsSweep',5,0,1000]);b.tick(.12)
  globalThis.RC_SK020=true;b.tick(.12)
  assert.deepEqual(seen,[0,1,2])
})

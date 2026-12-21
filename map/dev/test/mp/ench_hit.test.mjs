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

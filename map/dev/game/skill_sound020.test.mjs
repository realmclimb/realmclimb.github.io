import test from 'node:test'
import assert from 'node:assert/strict'
import {events,skillAudio} from './skill_sound020.mjs'
import * as R from './skill_rules.mjs'
test('每招按實際事件觸發，取消前未出手的刀不播',()=>{
 assert.equal(Object.keys(events).length,28)
 for(const id of Object.keys(R.NEW)){
   const log=[],cue=skillAudio(k=>log.push(k)),me={X:0,Y:0,head:0}
   const m={X:0,Y:2,cb:{body:.3,hp:100}}
   const w={me,cue,place(){},move(){},shots:[],zones:[],enemies:()=>[m],hit(){}}
   const c=R.startCast(id,{by:'me',cast:1,tier:1,d:{},me,target:m})
   cue('cast',c)
   for(let i=0;i<270;i++){
     if(i===73&&c.S.hold)R.release(c)
     if(!c.over)R.stepCast(c,1/60,w)
     w.zones=w.zones.filter(z=>R.stepZone(z,1/60,w))
   }
   assert.ok(log.length,id)
   if(id==='twFlurry')assert.equal(log.length,6)
   if(id==='bowRain')assert.equal(log.filter(k=>k==='arrow/hit/dirt').length,6)
   if(id==='bowCharge')assert.deepEqual(log,['bow/draw','charged','bow/shot'])
 }
})
test('同箭只播一次，連擊分開，離手前取消無離弦聲',()=>{
 const log=[],cue=skillAudio(k=>log.push(k)),h={id:'bowPierce',cast:3,i:0}
 for(let j=0;j<8;j++)cue('contact',h)
 cue('contact',{...h,i:1})
 const me={X:0,Y:0,head:0},c=R.startCast('bowCharge',{me,cast:5,tier:1,d:{}})
 cue('cast',c);R.interrupt(c)
 R.stepCast(c,.5,{me,cue})
 assert.deepEqual(log,['arrow/hit/flesh','arrow/hit/flesh','bow/draw'])
})

import {skillMix} from './skill_sound020.mjs'
test('旁聽：首包、重送、倒序、過期、超距、取消、離場不補聲',()=>{
  const log=[],peer={X:40,Y:0},me={X:0,Y:0}
  const mix=skillMix((...args)=>log.push(args),()=>log.length)
  const pump=t=>mix.pump([peer],me,t)
  const packet=(seq,at,key='bow/shot')=>[seq,1,at,key,.82,1]
  const add=(rows,now=1000,d=40,first=false)=>mix.read(peer,rows,first,d,now)
  add([packet(1,1000)],1000,40,true)
  add([packet(1,1000),packet(2,1000),packet(2,1000),packet(1,1000)])
  pump(1219);assert.equal(log.length,0)
  pump(1220);assert.deepEqual(log,[['bow/shot',.82*.5**1.6,1]])
  add([packet(3,600),packet(4,1500),packet(5,1000,'talent')])
  add([packet(6,1000)],1000,80)
  add([packet(6,1000)])
  pump(1220);pump(1720)
  assert.equal(log.length,1)
  add([packet(7,2000),packet(8,2000,null)],2000)
  add([packet(7,2000)],2000)
  pump(2220)
  add([packet(9,2300)],2300)
  mix.pump([],me,2400);pump(2520)
  add([packet(10,2600)],2600)
  peer.X=81;pump(2650);peer.X=0;pump(2820)
  add([packet(11,3000)],3000);pump(3400)
  assert.equal(log.length,1)
})
test('同格同鍵合一、不同鍵保留，合批三箭照時間分開',()=>{
  let f=1
  const log=[],m=skillMix(k=>log.push(k),()=>f),p={X:0,Y:0}
  m.read(p,[1,2,3].map(n=>[n,2,900+100*n,'bow/shot',.58,1]),false,0,1200)
  m.play('bow/shot',1,1);m.play('beastHit',.55,1)
  for(const t of [1220,1320,1420]){m.pump([p],p,t);f++}
  assert.deepEqual(log,['bow/shot','beastHit','bow/shot','bow/shot'])
})

test('兩端時鐘不同，仍照心跳間距播放，舊事件不能重設時間',()=>{
  const log=[],m=skillMix(k=>log.push(k)),p={X:0,Y:0}
  m.clock(p,10000,15050)
  m.clock(p,10200,15300)
  m.read(p,[[1,1,9000,'cast',.82,1],[2,1,10200,'bow/shot',.58,1]],false,0,15300)
  m.pump([p],p,15420)
  assert.deepEqual(log,['bow/shot'])
})

test('畫面時間未更新時，遊戲已推進的三箭仍分三聲',()=>{
  const keys=[],m=skillMix(k=>keys.push(k),()=>10),p={X:0,Y:0}
  for(const [i,t] of [0,100,182].entries()){
    m.read(p,[[i+1,2,t,'bow/shot',.58,1]],false,0,t)
    m.pump([p],p,t+220)
  }
  assert.deepEqual(keys,['bow/shot','bow/shot','bow/shot'])
})

test('演出接點只取同人同次同段，取消、晚到或重送不補播',t=>{
  let now=1000
  t.mock.method(Date,'now',()=>now)
  const p={id:'a',X:0,Y:0},r={peer:'a',x:0,y:0},log=[]
  const m=skillMix(k=>log.push(k))
  const rows=[[1,4,now,'bow/shot',.58,1],[2,4,now,'beastHit',.55,1]]
  const beats={1:'arrow1',2:'hit1'}
  m.read(p,rows,false,0,now,beats)
  now+=400
  m.pump([p],p,now)
  m.sync(r,4,'arrow0',p);m.sync({...r,peer:'b'},4,'arrow1',p);m.sync(r,3,'arrow1',p)
  assert.deepEqual(log,[])
  m.sync(r,4,'arrow1',p)
  m.read(p,rows,false,0,now,beats)
  m.sync(r,4,'arrow1',p)
  m.read(p,[[3,4,now,null,0,1]],false,0,now)
  m.sync(r,4,'hit1',p)
  assert.deepEqual(log,['bow/shot'])
})

import {accents} from './skill_sound020.mjs'
import {createAudio} from './audio.mjs'
test('24 個附加層逐事件派發，原聲保留，旁聽同段只播一次',async t=>{
  const keys=Object.keys(accents)
  assert.equal(keys.length,24)
  globalThis.rcSkillFiles=Object.fromEntries(keys.map(k=>[k,'1234567890']))
  t.after(()=>{delete globalThis.rcSkillFiles})
  const now=1000
  t.mock.method(Date,'now',()=>now)
  t.mock.method(globalThis,'setInterval',()=>0)
  const audio=createAudio({ctx:()=>null})
  for(const [key,[id,event,vol,part]] of Object.entries(accents)){
    const sent=[],heard=[],local=[]
    const send=(...a)=>sent.push(a)
    const cue=skillAudio((...a)=>local.push(a),send)
    const cast0=key==='gs_wave'?8:7,c={id,cast:cast0,blocks:1,i:0,hit:{cast:cast0}}
    if(id==='thousand_cranes')audio.letter(7,send)
    else {
      if(part!=null)cue(event,c,part+1===6?4:part+1)
      cue(event,c,part??0)
      if(event==='contact')cue(event,c,0)
      assert.equal(local.filter(a=>a[0]===key).length,1,key)
      assert.ok(local.some(a=>!keys.includes(a[0])),key)
    }
    const rows=sent.filter(a=>a[1]===key)
    assert.equal(rows.length,1,key)
    const [cast,name,gain,rate,beat]=rows[0]
    const p={id:'p',X:40,Y:0},me={X:0,Y:0},mix=skillMix((...a)=>heard.push(a))
    for(let i=0;i<2;i++)mix.read(p,[[1,cast,now,name,gain,rate]],false,40,now,{1:beat})
    if(beat)mix.sync({peer:p.id,x:40,y:0},cast,beat,me)
    mix.pump([p],me,now+220)
    assert.deepEqual(heard,[[key,vol*.5**1.6,1]],key)
  }
})
test('破空巨刃兩段錄音照施放號輪流，缺第二段就只播第一段',()=>{
  const run=cast=>{const log=[];skillAudio(k=>log.push(k))('shot',{id:'gsWave',cast},{});return log.pop()}
  globalThis.rcSkillFiles={gs_wave:'0000000000',gs_wave_b:'0000000001'}
  assert.deepEqual([2,3,4,5].map(run),['gs_wave','gs_wave_b','gs_wave','gs_wave_b'])
  globalThis.rcSkillFiles={gs_wave:'0000000000'}
  assert.equal(run(3),'gs_wave')
  delete globalThis.rcSkillFiles
})

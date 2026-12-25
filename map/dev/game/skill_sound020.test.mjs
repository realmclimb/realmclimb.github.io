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

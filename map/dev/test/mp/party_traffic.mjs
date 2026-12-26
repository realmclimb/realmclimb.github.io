// node dev/test/mp/party_traffic.mjs。固定時鐘，使用正式 room 排程和 WebSocket JSON 外框。
import {createRoom} from '../../../mp/room.js'
import {publisher} from '../../../mp/party_sync.mjs'
import assert from 'node:assert/strict'
const members=Array.from({length:100},(_,i)=>({peer:String(i).padStart(14,'0'),uid:String(i).padStart(36,'0')}))
const seconds=45
async function measure(enabled,moving,drain,sticky,look){
  let total=0,received=0
  for(const {peer,uid} of members){
    let time=100000
    const timers=new Map()
    const room=createRoom({peerId:peer,sticky:sticky?['k']:undefined,getUid:async()=>uid,now:()=>time,random:()=>0,
      rateHz:N=>Math.max(3,Math.min(10,100/N)),
      setTimeout:(f,ms)=>{timers.set(f,time+ms);return f},clearTimeout:f=>timers.delete(f),
      transport:async()=>({name:'ws',start(cb){cb.status(true);cb.members(members)
          // 其他人都是新版：各送一份帶 c 的快照
          if(sticky)for(const m of members)if(m.peer!==peer)cb.message('f',{p:m.peer,u:m.uid,s:1,d:{},c:1})},
        send(e,d){total+=Buffer.byteLength(JSON.stringify({t:'m',e,d}));received+=Buffer.byteLength(JSON.stringify({t:'m',from:peer,e,d}));return true},bye(){},destroy(){}})})
    await Promise.resolve();await Promise.resolve()
    assert.ok(room.connected())
    const H={CB:{hp:199,mp:80},partyStats:{maxHp:199,maxMp:80,weapon:'sw'}}
    const send=publisher()
    for(let t=0;t<seconds*1000;t+=10){
      time=100000+t
      if(!t||moving&&t%100===0)room.presence({g:'m1',...(look?{k:look}:{}),s:[415+t/10000,426,0,0,'Idle',0,1,0,0]})
      if(drain&&t%500===0)H.CB.hp--
      if(enabled)send(H,room,t)
      for(const [f,at] of timers)if(at<=time){timers.delete(f);f()}
    }
    room.destroy()
  }
  return {total,received}
}
for(const moving of [false,true]){
  const base=await measure(false,moving,false)
  for(const drain of [false,true]){
    const run=await measure(true,moving,drain)
    const bytes=run.total-base.total,down=(run.received-base.received)/seconds/100*99
    const up=bytes/seconds/100
    console.log({moving,drain,bytes,up,down,relayOut:100*down})
  }
}

// 外觀碼（實際約 624 字元）：入場那份之外，例行快照重送要花多少。sticky 開了只剩入場與改變時
const look='A'.repeat(624)
for(const sticky of [false,true]){
  const none=await measure(false,true,false,sticky),run=await measure(false,true,false,sticky,look)
  const once=members.length*look.length
  console.log({look:look.length,sticky,perPersonUp:(run.total-none.total)/seconds/100,afterJoinUp:(run.total-none.total-once)/seconds/100,downOf100:(run.received-none.received)/seconds/100*99})
}

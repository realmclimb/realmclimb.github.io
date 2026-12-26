import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createRoom} from './room.js'

async function replay(enabled) {
  let now=100000,wire
  const queue=new Map(),history=[]
  const room=createRoom({now:()=>now,peerId:'a',getUid:async()=>'a',random:()=>.5,
    setTimeout:(fn,ms)=>{queue.set(fn,now+ms);return fn},clearTimeout:f=>queue.delete(f),
    rateHz:()=>10,soundClock:()=>enabled,
    transport:async()=>({name:'ws',start:cb=>{wire=cb},bye(){},destroy(){},
      send(event,p){
        const {soundClock20,...d}=p.d||{}
        if(enabled&&['f','p'].includes(event))assert.equal(soundClock20,now)
        else assert.equal(soundClock20,undefined)
        history.push([now,event,p.s,d])
        return true
      }
    })
  })
  await new Promise(setImmediate)
  function advance(ms){
    const end=now+ms
    while(queue.size){
      const [fn,t]=[...queue].sort((a,b)=>a[1]-b[1])[0]
      if(t>end)break
      queue.delete(fn);now=t;fn()
    }
    now=end
  }
  const enter=()=>{wire.status(true);wire.members([{peer:'b',uid:'b'}])}
  room.presence({b72:[1],s:[0,1]})
  enter()
  advance(18000)
  assert.ok(history.some(([,e,,d])=>e==='p'&&!Object.keys(d).length))
  assert.ok(history.filter(([,e])=>e==='f').length>=2)
  for(let n=0;n<80;n++){
    room.presence({s:[n,2],mobFrame:n,w72:[[n]]})
    if(n===3)room.presence({sound20:[[1]]})
    advance(50)
  }
  wire.status(false)
  const count=history.length
  advance(1000)
  assert.equal(history.length,count)
  enter()
  advance(300)
  assert.equal(history.at(-1)[1],'f')
  assert.equal(history.at(-1)[3].mobFrame,79)
  assert.ok(!('soundClock20' in room.peers().find(p=>p.sameTab).presence))
  room.destroy()
  return history
}
test('校時只附送，站定、動作、野獸快照及重連的包數、順序、時間和資料不變',async()=>{
  assert.deepEqual(await replay(true),await replay(false))
})

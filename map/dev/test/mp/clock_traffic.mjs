// 固定輸入重播正式排程。舊版每次野獸更新都寫入時間，現版只在送出時附帶。
import assert from 'node:assert/strict'
import {createRoom} from '../../../mp/room.js'

async function run(size,activeSeconds,combat,party,legacy,host){
  const stream=[],timers=new Map()
  let t=100000,h=0,sent=0,env
  const room=createRoom({
    now:()=>Math.floor(t),soundClock:()=>!legacy,
    peerId:'self',getUid:async()=>'me',random:()=>.5,
    rateHz:n=>Math.max(3,Math.min(10,100/n)),
    setTimeout:(fn,ms)=>{timers.set(++h,{at:t+ms,fn});return h},
    clearTimeout:id=>timers.delete(id),
    transport:async()=>({
      name:'ws',start:e=>env=e,bye(){},destroy(){},
      send(e,p){
        if(t>=160000&&t<760000){
          sent++
          if(!legacy)assert.equal(p.d?.soundClock20,Math.floor(t))
          if(host)stream.push([Math.floor(t),p.d?.mobFrame])
        }
        return true
      }
    })
  })
  await new Promise(setImmediate)
  const others=Array.from({length:size-1},(_,i)=>({peer:'d'+i,uid:'u'+i}))
  env.members(others)
  env.status(true)
  const fps=60
  let motion=0,mob=0,beat=0,seq=0,state=0
  for(let f=0;f<=fps*660;f++){
    const time=100000+f*1000/fps
    while(true){
      let event
      for(const x of timers)if(!event||event[1].at>x[1].at)event=x
      if(!event||event[1].at>time)break
      timers.delete(event[0])
      t=event[1].at
      event[1].fn()
    }
    t=time
    if(f%(fps*10)===0)for(const x of others)env.message('f',{p:x.peer,u:x.uid,s:f+1,d:{}})
    const active=f%(60*fps)<fps*activeSeconds
    if(active&&party&&f%(fps/2)===0)room.presence({pv20:[f%89,100,20,30,2,0]})
    if((motion+=1000/fps)>=100){
      motion=0
      if(active)room.presence({s:[f]})
    }
    if((mob+=1/fps)>=.1){
      mob=0
      if(t-beat>900){beat=t;seq++}
      if(active&&combat)state=f
      room.presence({b72:[seq],...(host?{mobFrame:f}:{}),...(legacy?{soundClock20:t}:{}),d72:state})
    }
  }
  room.destroy()
  return {sent,stream}
}

for(const n of [2,6,10,24]){
  for(const [label,...args] of [['站定',0,false,false],['閒逛',30,false,false],['打怪',45,true,false],['組隊',45,true,true]]){
    const totals=[],hosts=[]
    for(const old of [true,false]){
      const a=await run(n,...args,old,true),b=await run(n,...args,old,false)
      hosts.push(a.stream)
      totals.push(a.sent+(n-1)*b.sent)
    }
    assert.deepEqual(hosts[0],hosts[1])
    const [before,after]=totals
    assert.ok(after<before)
    console.log(n,label,before,after,((1-after/before)*100).toFixed(1)+'%')
  }
}

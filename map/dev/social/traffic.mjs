// Accelerated day on a disposable PG + real loopback WS. No live endpoints.
import assert from 'node:assert/strict'
import {setTimeout as sleep} from 'node:timers/promises'
export function meter(){
 const totals={}
 function count(name,payload){
  const entry=totals[name]??={requests:0,bytes:0}
  entry.requests++
  entry.bytes+=Buffer.byteLength(typeof payload==='string'?payload:JSON.stringify(payload))
 }
 return {totals,count}
}
export async function traffic({q,relay,stats,open,wait}){
 const users=Array.from({length:50},()=>crypto.randomUUID())
 await q("insert into auth.users select unnest($1::uuid[])",[users])
 await q("insert into auth.identities select unnest($1::uuid[]),'google'",[users])
 await q("insert into public.social_profiles(uid) select unnest($1::uuid[])",[users])
 // Circular graph, each user has 10 friends to either side.
 await q(`insert into public.friendships(sender,recipient,status)
  select ($1::uuid[])[i], ($1::uuid[])[1+(i+j-1)%50], 'accepted'
  from generate_series(1,50)i,generate_series(1,10)j`,[users])
 // Keep existing threads full for the history and 51st-message path.
 await q(`insert into public.direct_messages(thread,sender,recipient,body,seen)
  select id,sender,recipient,repeat('界',30),true from public.friendships cross join generate_series(1,50)`)
 const snapshots=[]
 for(let hour=0;hour<4;hour++){
  const tabs=[]
  for(let i=0;i<50;i+=5){
   tabs.push(...await Promise.all(users.slice(i,i+5).map((u,j)=>open(u,'player'+(i+j)))))
  }
  await wait(()=>tabs.every(p=>p.api.state().contacts.filter(c=>c.online).length===20))
  const count=()=>Object.values(stats.totals).reduce((n,x)=>n+x.requests,0)
  const quiet=count()
  await sleep(250)
  assert.equal(count(),quiet)
  snapshots.push(structuredClone(stats.totals))
  for(let i=0;i<50;i++){
   const from=tabs[i],to=tabs[(i+1)%50]
   const who=from.api.state().contacts.find(c=>c.peer==='player'+((i+1)%50))
   assert.ok((await from.api.send(who,'界'.repeat(30))).ok)
   await wait(()=>to.api.state().contacts.some(c=>c.unread===1))
   const incoming=to.api.state().contacts.find(c=>c.unread)
   const log=await to.api.history(incoming)
   assert.equal(log.messages.length,50)
   assert.ok((await to.api.read(incoming)).ok)
  }
  if(hour<3){
   // Also charge for an hourly fallback immediately before each reconnect.
   for(const b of relay.friendBooks.values())b.until=0
   for(const tab of tabs)await tab.start()
  }
  const before=stats.totals['db.route'].requests
  for(const tab of tabs)tab.close()
  await wait(()=>!relay.members().length&&!relay.friendBooks.size)
  assert.equal(stats.totals['db.route'].requests,before)
 }
 console.log('first login',JSON.stringify(snapshots[0]))
 console.log('50 x 20 x 4h',JSON.stringify(stats.totals))
}

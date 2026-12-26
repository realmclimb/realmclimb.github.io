// Disposable old-client rehearsal. The two independent HTTP origins keep saves apart.
import assert from 'node:assert/strict'
import {setTimeout as sleep} from 'node:timers/promises'
async function party(x,y){
 await x.page.waitForFunction(()=>RC_PARTY.nearby().length===1)
 const from=await x.page.evaluate(()=>RC_PARTY.state().me)
 assert.ok((await x.page.evaluate(()=>RC_PARTY.invite(RC_PARTY.nearby()[0].peer))).ok)
 await y.page.waitForFunction(()=>RC_PARTY.state().incoming.length)
 assert.ok(await y.page.evaluate(from=>RC_PARTY.accept(from),from))
 for(const p of [x,y])await p.page.waitForFunction(()=>RC_PARTY.state().members.length===2)
}
async function saveCheck(p,phase){
 const value=p.name+phase
 await p.page.evaluate(v=>{localStorage.rc_cutover=v;__save.now('force')},value)
 for(let i=0;i<100;i++){
  if(p.save.map1?.ls?.rc_cutover===value)return p.save.map1.sv
  await sleep(100)
 }
 console.log('save error',Object.keys(p.save.map1?.ls||{}),await p.page.evaluate(()=>__save.state))
 assert.fail('no save')
}
export async function cutover({open,a,b,g,change,codes,members}){
 for(const mode of ['warm','cold']){
  change('off')
  const ids=(mode==='warm')!==!!process.env.RC_SWAP?[g,a]:[b,g]
  const pair=await Promise.all(ids.map((id,i)=>open(id,i?'6ca97338':'4db8c329',(i?'V192':'V191')+(id===g?'Guest':'Google'))))
  const each=fn=>Promise.all(pair.map(fn))
  await party(...pair)
  const before=await each(p=>saveCheck(p,'before'))
  const chars=pair.map(p=>p.save.map1.cid)
  console.log(mode,'party ready',before)
  await each(async p=>{
   await p.page.waitForFunction(()=>window.__mobSync?.host&&__dbg.MOBS.some(m=>m.net?.id===0&&m.cb))
   console.log(p.name,await p.page.evaluate(()=>{
    window.events=[]
    __mpRoom.onConnection(on=>events.push([Date.now(),on,RC_PARTY.state().members.length]))
    const d=__dbg,m=window.boar=d.MOBS.find(m=>m.net?.id===0)
    window.attack=()=>{
     d.teleport(m.X,m.Y-1.65)
     d.P.head=0;d.CB.target=m;d.CB.lock=m
     d.tryAttack()
    }
    window.stats=()=>[boar.cb.hp,boar.cb.max,boar.cb.st,d.CB.engagedT,!!d.CB.atk,RC_PARTY.state().members.length,__mobSync.host===__mobSync.me]
    attack()
    return stats()
   }))
  })
  for(let i=0;i<12;i++){
   const info=await each(p=>p.page.evaluate(()=>{attack();return stats()}))
   console.log('combat',JSON.stringify(info))
   if(info.every(([hp,max,,t,,n])=>hp>0&&hp<max&&t>0&&n===2))break
   await sleep(350)
   if(i===11)assert.fail('combat')
  }
  codes.length=0
  const at=Date.now()
  change(mode)
  await each(p=>p.page.waitForFunction(()=>events.some(e=>e[1])))
  await each(p=>p.page.waitForFunction(()=>RC_PARTY.nearby().length===1))
  const result=await each(async(p,i)=>{
   const {events,hp,n,local}=await p.page.evaluate(()=>({events,hp:boar.cb.hp,n:RC_PARTY.state().members.length,local:localStorage.rc_cutover}))
   assert.equal(local,p.name+'before')
   assert.equal(p.save.map1.ls.rc_cutover,local)
   assert.ok(members().some(x=>x.a.uid===ids[i]&&x.a.verifiedUntil>Date.now()))
   const readBack=()=>p.page.evaluate(async()=>{
    const {getClient}=await import('/js/sb/client.js')
    const {data,error}=await (await getClient()).rpc('player_get',{})
    if(error)throw Error(error.message)
    const m=data.map1
    return [m.cid===localStorage.rc_cid,m.cid,m.ls.rc_cutover,m.ls.rc_name]
   })
   assert.ok(chars[i])
   assert.deepEqual(await readBack(),[true,chars[i],local,p.name])
   const after=await saveCheck(p,'after')
   assert.deepEqual(await readBack(),[true,chars[i],p.name+'after',p.name])
   assert.deepEqual(events.map(e=>e[1]),[false,true])
   assert.equal(n,0)
   assert.ok(after>before[i])
   return {name:p.name,down:events[0][0]-at,up:events[1][0]-at,gap:events[1][0]-events[0][0],n,hp,sv:[before[i],after]}
  })
  assert.deepEqual(codes,Array(2).fill(mode==='warm'?4000:1012))
  console.log('CUT',mode,JSON.stringify({codes,result}))
  await party(...pair)
  console.log(mode,'party reformed')
  await each(p=>p.page.close())
  for(let i=0;i<100&&members().length;i++)await sleep(50)
  assert.equal(members().length,0)
 }
}

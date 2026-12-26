// Real loopback WebSockets, the game's own transport, and the relay Room class.
// Only Cloudflare's host objects, Supabase HTTP and JWT issuer are local fixtures.
import {registerHooks,createRequire} from 'node:module'
import {once} from 'node:events'
import {setTimeout as sleep} from 'node:timers/promises'
import {createRoom} from '../../mp/room.js'
import {wsTransport} from '../../../js/sb/transport-ws.js'
import {friends} from '../../mp/friends.mjs'
import assert from 'node:assert/strict'
const {WebSocketServer}=createRequire(new URL('../../../relay/package.json',import.meta.url))('ws')
const local='https://local.invalid'
const key=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
const jwk=await crypto.subtle.exportKey('jwk',key.publicKey)
async function token(sub,profile={}){
 const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url')
 const header=enc({alg:'ES256',kid:'test'})
 const claims=enc({sub,...profile,aud:'authenticated',exp:Math.floor(Date.now()/1000)+900,iss:local+'/auth/v1'})
 const data=header+'.'+claims
 const sig=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key.privateKey,Buffer.from(data))
 return data+'.'+Buffer.from(sig).toString('base64url')
}
const hook=registerHooks({resolve(id,ctx,next){
 if(id==='cloudflare:workers')return {shortCircuit:true,url:'data:text/javascript,export class DurableObject{constructor(ctx,env){this.ctx=ctx;this.env=env}}'}
 return next(id,ctx)
}})
const {Room}=await import('../../../relay/src/index.js')
let OldRoom
if(process.env.RC_CUTOVER){
 const {execFileSync}=await import('node:child_process')
 const src=execFileSync('git',['show','d1b47209:relay/src/index.js'],{encoding:'utf8'})
  .replace("'./auth.js'",JSON.stringify(new URL('../../../relay/src/auth.js',import.meta.url).href))
 OldRoom=(await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))).Room
}
hook.deregister()
const wait=async fn=>{
 for(let i=0;i<100;i++){if(fn())return;await sleep(40)}
 assert.fail('timeout '+fn)
}
export async function loopback({q,run,client,a,b,d,g}){
 const load=process.env.RC_TRAFFIC?await import('./traffic.mjs'):null
 const stats=load?.meter()
 function response(kind,row){
  stats?.count('db.'+kind,row)
  return Response.json(row)
 }
 // The host is normally called concurrently. Serialize use of this single PG fixture connection.
 let dbQueue=Promise.resolve()
 const query=(...args)=>dbQueue=dbQueue.catch(()=>{}).then(()=>q(...args))
 const original=global.fetch
 global.WebSocketRequestResponsePair=class{}
 global.fetch=async(url,options)=>{
  if(url===local+'/auth/v1/.well-known/jwks.json')return Response.json({keys:[{...jwk,kid:'test'}]})
  if(url===local+'/rest/v1/rpc/social_notice'){
   const {actor,event_id}=JSON.parse(options.body)
   return response('notice',(await query('select public.social_notice($1,$2) r',[actor,event_id]))[0].r)
  }
  assert.equal(url,local+'/rest/v1/rpc/social_route')
  const {actor,targets,nearby}=JSON.parse(options.body)
  return response('route',(await query('select public.social_route($1,$2,$3) r',[actor,targets,nearby]))[0].r)
 }
 const server=new WebSocketServer({host:'127.0.0.1',port:0})
 await once(server,'listening')
 const env={SUPABASE_URL:local,SOCIAL_SERVICE_KEY:crypto.randomUUID(),SOCIAL_ENABLED:'1',AUTH_MODE:'required'}
 const ctx={getWebSockets:()=>[...server.clients],setWebSocketAutoResponse(){}}
 if(load)env.MAX_PEERS='50'
 let relay=new Room(ctx,env)
 const codes=[]
 const change=mode=>{
  const old=relay
  relay=mode==='off'?new OldRoom(ctx,{AUTH_MODE:'off'}):new Room(ctx,env)
  if(mode==='cold')for(const ws of server.clients){
   ws.previous=old
   ws.close(1012,'restart')
  }
 }
 server.on('connection',ws=>{
  if(stats){
   ws.on('message',raw=>{
    if(String(raw).includes('"e":"rc.friend.1"'))stats.count('ws.in',String(raw))
   })
   const send=ws.send.bind(ws)
   ws.send=(data,...args)=>{
    if(String(data).includes('"from":"@social"'))stats.count('ws.out',String(data))
    return send(data,...args)
   }
  }
  ws.serializeAttachment=data=>{ws.attachment=structuredClone(data)}
  ws.deserializeAttachment=()=>structuredClone(ws.attachment)
  ws.on('message',raw=>(ws.previous||relay).webSocketMessage(ws,String(raw)))
  ws.on('close',code=>{codes.push(code);(ws.previous||relay).gone(ws,code)})
 })
 const pages=[]
 async function open(uid,peerId){
  const card={name:'玩家'+uid.slice(0,4),lv:9,look:(Buffer.from(uid).toString('hex')).repeat(99).slice(0,624)}
  const ctrl=friends({invite:peer=>({ok:true,peer}),cancel(){},card:()=>card})
  const signed=await token(uid)
  let last
  const room=createRoom({peerId,getUid:async()=>d, // deliberately lie about every owner
   transport:opt=>wsTransport({...opt,url:'ws://127.0.0.1:'+server.address().port,getToken:async()=>signed}),
   onSocial:data=>{last=data;ctrl.receive(data)}
  })
  ctrl.attach(room)
  const api=ctrl.api
  const start=()=>ctrl.start({auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})},rpc:async(_,args)=>{
   const conn=await client()
   try{
    const data=await run(uid,args.p,conn)
    stats?.count('db.'+args.p.op,data)
    return {data}
   }finally{await conn.end()}
  }},uid)
  const page={api,room,start,card,note:ctrl.note,get last(){return last},close(){ctrl.reset();room.destroy()}}
  pages.push(page)
  await wait(()=>room.connected())
  await start()
  room.presence({g:'m1',s:[4,5],say:'hello',n:'identical'})
  return page
 }
 try{
  if(load)return await load.traffic({q,relay,stats,open,wait})
  if(OldRoom){
   const {cutover}=await import('./cutover.mjs')
   await (await import('./games.mjs')).games({a,b,d,g,run,client,token,url:'ws://127.0.0.1:'+server.address().port,
    drill:open=>cutover({open,a,b,g,change,codes,members:()=>relay.members()})})
   await wait(()=>!relay.members().length)
   await q('truncate public.social_profiles cascade')
  }
  if(process.env.RC_GAMES){
   await (await import('./games.mjs')).games({a,b,d,run,client,token,url:'ws://127.0.0.1:'+server.address().port})
   await wait(()=>!relay.members().length)
   await q('truncate public.social_profiles cascade')
  }
  if(process.env.RC_PAGES){
   await (await import("./pages.mjs")).pages({a,b,client,run,token,url:"ws://127.0.0.1:"+server.address().port})
   await wait(()=>!relay.members().length)
   await q("truncate public.social_profiles cascade")
  }
  const x=await open(a,'a1'),y=await open(b,'b1'),z=await open(d,'d1'),dup=await open(b,'b2')
  assert.equal(relay.members().find(x=>x.a.peer==='a1').a.uid,a)
  const peer=(page,id)=>page.room.peers().find(p=>p.peer===id)?.presence
  await wait(()=>peer(x,'b1')?.say==='hello')
  await wait(()=>relay.members().every(x=>relay.positions?.has(x.ws)))
  assert.equal(relay.pub(relay.members().find(x=>x.a.peer==='a1').a,{uid:b}).uid,'a1')
  assert.equal((await x.api.add({peer:'b1'})).ok,true)
  await wait(()=>y.api.state().contacts[0]?.status==='incoming')
  assert.equal((await y.api.accept(y.api.state().contacts[0])).ok,true)
  await wait(()=>x.api.state().contacts[0]?.status==='friend')
  assert.equal(x.api.state().contacts[0].online,true)
  assert.deepEqual([x,y].map(p=>[p.api.state().contacts[0].name,p.api.state().contacts[0].lv]),[[y.card.name,9],[x.card.name,9]])
  const hb=x.api.state().contacts[0].handle
  assert.equal((await x.api.looks([hb])).looks[hb],y.card.look)
  assert.deepEqual((await z.api.looks([hb])).looks,{})
  assert.equal(JSON.stringify(x.api.state()).includes(y.card.look),false)
  // Every page update below arrives by notice. Measure the button-to-screen delay.
  {
   const n=y.api.state().contacts[0].unread,t0=performance.now()
   assert.equal((await x.api.send(x.api.state().contacts[0],'timing')).ok,true)
   while(y.api.state().contacts[0].unread===n){assert.ok(performance.now()-t0<2000);await sleep(2)}
   console.log('private message to recipient page',Math.round(performance.now()-t0),'ms')
   assert.equal((await y.api.read(y.api.state().contacts[0])).ok,true)

  }
  const who=x.api.state().contacts[0]
  assert.equal((await x.api.invite(who)).ok,true)
  assert.equal((await x.api.send(who,'hello')).ok,true)
  await wait(()=>y.api.state().contacts[0]?.unread===1&&dup.api.state().contacts[0]?.unread===1)
  assert.equal((await z.api.history(who)).ok,false)
  assert.equal(z.last,undefined)
  z.room.social({seq:42,uid:b})
  await wait(()=>z.last?.seq===42)
  assert.deepEqual(z.last.online,[])
  dup.close()
  await wait(()=>!relay.members().some(x=>x.a.peer==='b2'))
  await x.start();assert.equal(x.api.state().contacts[0].online,true)
  x.room.presence({pinv:[{to:'b1',id:'party',n:1,t:Date.now()}]})
  await wait(()=>peer(y,'a1')?.pinv?.length===1)
  await y.start()
  assert.equal((await y.api.block(y.api.state().contacts[0])).ok,true)
  y.room.presence({pans:{to:'a1',ok:true},s:[10,11]})
  x.room.presence({pinv:[{to:'b1',id:'again',n:2,t:Date.now()}],s:[12,13]})
  await wait(()=>peer(y,'a1')?.s?.[0]===12&&peer(x,'b1')?.s?.[0]===10)
  assert.deepEqual(peer(y,'a1').pinv,[])
  assert.deepEqual(peer(x,'b1').pans,[])
  assert.equal((await x.api.invite(who)).ok,false)
  assert.equal((await x.api.send(who,'no')).ok,false)
  console.log('local WS: verified JWT, false uid, 2 tabs, online privacy, movement, chat, old party packets, block OK')
 }finally{
  pages.forEach(x=>x.close())
  for(const ws of server.clients)ws.terminate()
  server.close()
  global.fetch=original
 }
}

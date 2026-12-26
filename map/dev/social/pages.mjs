// Three actual Chromium pages. Only serve the four source modules below, no application config.
import {createRequire} from 'node:module'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {once} from 'node:events'
export async function pages({a,b,client,run,token,url}){
 const {chromium}=createRequire(import.meta.url)('playwright-core')
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium'})
 const http=createServer((req,res)=>{
  if(req.url==='/')return res.end('<!doctype html><link rel="icon" href="data:,">')
  if(['/map/mp/friends.mjs','/map/mp/room.js','/map/mp/chat.mjs','/js/sb/transport-ws.js'].includes(req.url)){
   res.setHeader('Content-Type','text/javascript')
   return res.end(readFileSync(new URL('../../..'+req.url,import.meta.url)))
  }
  res.writeHead(404).end()
 })
 http.listen(0,'127.0.0.1')
 await once(http,'listening')
 try{
  const context=await browser.newContext()
  const origin='http://127.0.0.1:'+http.address().port
  async function open(uid,peerId){
   const page=await context.newPage()
   await page.exposeFunction('localRpc',async args=>{
    const c=await client()
    try{return {data:await run(uid,args.p,c)}}finally{await c.end()}
   })
   await page.goto(origin)
   await page.evaluate(async ({uid,peerId,signed,url})=>{
    const {friends}=await import('/map/mp/friends.mjs')
    const {createRoom}=await import('/map/mp/room.js')
    const {wsTransport}=await import('/js/sb/transport-ws.js')
    const ctrl=friends({cancel(){},invite:peer=>({ok:true,peer})})
    const room=createRoom({peerId,getUid:async()=>uid,transport:opt=>wsTransport({...opt,url,getToken:async()=>signed}),onSocial:ctrl.receive})
    ctrl.attach(room)
    room.presence({g:'m1',s:[2,3]})
    window.RC_FRIEND=ctrl.api
    window.load=()=>ctrl.start({rpc:(_,args)=>localRpc(args),auth:{onAuthStateChange:()=>({data:{subscription:{unsubscribe(){}}}})}},uid)
    await load()
    RC_FRIEND.subscribe(s=>window.view=s)
    window.live=room.connected
   },{uid,peerId,url,signed:await token(uid)})
   await page.waitForFunction(()=>live()&&view.enabled,null,{timeout:3000})
   return page
  }
  const x=await open(a,'owner'),y=await open(b,'tab1'),z=await open(b,'tab2')
  const code=await y.evaluate(()=>view.code)
  assert.ok((await x.evaluate(code=>RC_FRIEND.add(code),code)).ok)
  await y.waitForFunction(()=>view.contacts[0]?.status==='incoming')
  assert.ok((await y.evaluate(()=>RC_FRIEND.accept(view.contacts[0]))).ok)
  await x.waitForFunction(()=>view.contacts[0]?.online===true)
  assert.deepEqual(await x.evaluate(()=>view.contacts.map(c=>c.online)),[true])
  await y.close()
  await x.waitForFunction(()=>view.contacts[0]?.peer==='tab2')
  assert.deepEqual(await x.evaluate(()=>view.contacts.map(c=>c.online)),[true])
  await z.close()
  await x.waitForFunction(()=>view.contacts[0]?.online===false,null,{timeout:5000})
  const back=await open(b,'tab3')
  await x.waitForFunction(()=>view.contacts[0]?.online===true,null,{timeout:5000})
  assert.ok((await x.evaluate(()=>RC_FRIEND.send(view.contacts[0],'兩頁'))).ok)
  await back.waitForFunction(()=>view.contacts[0]?.unread===1)
  const history=await back.evaluate(()=>RC_FRIEND.history(view.contacts[0]))
  assert.equal(history.messages[0].body,'兩頁')
  assert.ok((await back.evaluate(()=>RC_FRIEND.remove(view.contacts[0]))).ok)
  await x.waitForFunction(()=>!view.contacts.length)
  console.log('Chromium: concurrent tabs, last tab offline, reconnect, subscription, message OK')
 }finally{http.close();await browser.close()}
}

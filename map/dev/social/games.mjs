// Local only. Serve the actual map and party code, mocking only login, saves and RPC transport.
import {createRequire} from 'node:module'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {existsSync,createReadStream} from 'node:fs'
import {resolve,extname,basename} from 'node:path'
import assert from 'node:assert/strict'
const {chromium}=createRequire(import.meta.url)('playwright-core')
const mime={'.js':'application/javascript','.mjs':'application/javascript','.html':'text/html','.css':'text/css','.json':'application/json','.wasm':'application/wasm'}
export async function games({a,b,d,g,run,client,token,url,drill}){
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',
 args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-timer-throttling','--disable-renderer-backgrounding']})
 const servers=[],root=resolve('map')
 const logs=[]
 async function open(uid,ref,name){
  const base=ref?resolve(root,'dev/out/localpg',ref,'map'):root
  assert.ok(existsSync(base+'/index.html'))
  const identity=drill?{is_anonymous:uid===g,app_metadata:{provider:uid===g?'anonymous':'google'}}:{}
  const signed=await token(uid,identity)
  const save={}
  const server=createServer(async(req,res)=>{
   const path=decodeURIComponent(req.url.split('?')[0])
   if(path.startsWith('/rest/')){
    let data=null
    if(drill&&path.startsWith('/rest/v1/rpc/player_')&&req.headers.authorization==='Bearer '+signed){
     let body=''
     for await(const part of req)body+=part
     const args=JSON.parse(body)
     if(path.endsWith('player_get'))data=Object.keys(save).length?save:null
     if(path.endsWith('player_save_v')){
      Object.assign(save,args.p_patch)
      data={ok:true,pos:true}
     }
     if(path.endsWith('player_set')||path.endsWith('player_update'))Object.assign(save,args.p_data||args.p_patch)
    }
    if(path==='/rest/v1/rpc/social'&&req.headers.authorization==='Bearer '+signed){
     let args=''
     for await(const part of req)args+=part
     const conn=await client()
     try{data=await run(uid,JSON.parse(args).p,conn)}finally{await conn.end()}
    }
    return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify(data))
   }
   let f
   if(path==='/test/fake-supabase/client.js')f=root+'/dev/test/mp/fake_client.js'
   // 角色與兩個社交視窗共用 core、物品和地形表，缺少時整段介面都不會掛載。
   else if(path.startsWith('/js/')||path.startsWith('/assets/audio/'))f=resolve('.'+path)
   else if(path.startsWith('/map/'))f=resolve(base,path.slice(5))
   if(!f||(!f.startsWith(root+'/')&&!f.startsWith(resolve('js')+'/')&&!f.startsWith(resolve('assets/audio')+'/'))||!existsSync(f))return res.writeHead(404).end()
   res.setHeader('Content-Type',mime[extname(f)]||'application/octet-stream')
   createReadStream(f).on('error',()=>res.end()).pipe(res)
  })
  servers.push(server);server.listen(0,'127.0.0.1');await once(server,'listening')
  const origin='http://127.0.0.1:'+server.address().port
  const page=await browser.newPage({viewport:{width:540,height:320}})
  page.setDefaultTimeout(20000)
  page.on('pageerror',e=>console.log(name,'error',e.message.slice(0,120)))
  page.on('websocket',ws=>ws.on('framereceived',({payload})=>{
   if(typeof payload==='string'&&payload.includes('"@social"'))logs.push([name,JSON.parse(payload).d])
  }))
  await page.route('**/*',r=>{
   const u=new URL(r.request().url())
   if(u.origin===origin)return r.continue()
   const f=basename(u.pathname)
   if(['three.min.js','GLTFLoader.js','SkeletonUtils.js'].includes(f))
    return r.fulfill({path:root+'/vendor/three-0.128.0/'+f,contentType:'application/javascript'})
   return r.fulfill({body:''})
  })
  await page.addInitScript(({id,signed,name,identity,current})=>{
   window.RC_QA=true;window.RC_SK020='all'
   localStorage[current?'v020/rc_name':'rc_name']=name
   localStorage.setItem('fake-sb-session',JSON.stringify({user:{id,...identity},access_token:signed}))
  },{id:uid,signed,name,identity,current:existsSync(base+'/generation20.js')})
  await page.goto(origin+'/map/index.html?go&q=low&mp=1&relay='+url+'&sbfake='+origin+'&nopos',{waitUntil:'domcontentloaded',timeout:120000})
  await page.waitForFunction(()=>window.__dbg?.renderer,null,{timeout:120000})
  await page.evaluate(()=>{__dbg.renderer.render=()=>{}})
  await page.waitForFunction(()=>window.RC_PARTY?.online&&window.__dbg?.heroActs?.Idle,null,{timeout:150000})
  console.log(name,ref||'new','ready',await page.evaluate(()=>window.RC_FRIEND?.state().enabled))
  return drill?{page,save,name}:page
 }
 try{
  if(drill)return await drill(open)
  const [x,y,z]=await Promise.all([open(a,null,'A'),open(b,null,'B'),open(d,null,'C')])
  await y.waitForFunction(()=>RC_PARTY.nearby().length>=2&&RC_FRIEND.state().enabled)
  const code=await y.evaluate(()=>RC_FRIEND.state().code)
  assert.ok((await x.evaluate(code=>RC_FRIEND.add(code),code)).ok)
  await y.waitForFunction(()=>RC_FRIEND.state().contacts.length>0,null,{timeout:35000})
  assert.ok((await y.evaluate(()=>RC_FRIEND.accept(RC_FRIEND.state().contacts[0]))).ok)
  await x.waitForFunction(()=>RC_FRIEND.state().contacts[0]?.online,null,{timeout:35000})
  const challenge=async(sender,receiver)=>{
   const from=await sender.evaluate(()=>RC_PARTY.state().me),to=await receiver.evaluate(()=>RC_PARTY.state().me)
   await sender.waitForFunction(to=>RC_PARTY.nearby().some(x=>x.peer===to),to)
   assert.ok((await sender.evaluate(to=>RC_PARTY.invite(to),to)).ok)
   await receiver.waitForFunction(from=>RC_PARTY.state().incoming.some(x=>x.peer===from),from)
   const handle=await y.evaluate(()=>RC_FRIEND.state().contacts[0].handle)
   assert.ok((await y.evaluate(h=>RC_FRIEND.block(h),handle)).ok)
   await receiver.waitForFunction(()=>!RC_PARTY.state().incoming.length)
   assert.equal(await receiver.evaluate(from=>RC_PARTY.accept(from),from),false)
   assert.ok((await y.evaluate(h=>RC_FRIEND.unblock(h),handle)).ok)
   await sender.evaluate(()=>{const me=__mpRoom.peers().find(p=>p.sameTab);__mpRoom.presence({pinv:me.presence.pinv.map(v=>({...v,again:1}))})})
   await receiver.waitForTimeout(1300)
   assert.equal(await receiver.evaluate(from=>RC_PARTY.accept(from),from),false)
   assert.equal(await receiver.evaluate(()=>RC_PARTY.state().members.length),0)
   assert.equal(await receiver.evaluate(from=>__mpRoom.peers().find(p=>p.peer===from).presence.pinv.length,from),0)
   await sender.evaluate(()=>RC_PARTY.leave())
   await sender.waitForTimeout(500)
   assert.ok((await sender.evaluate(to=>RC_PARTY.invite(to),to)).ok)
   await receiver.waitForFunction(from=>RC_PARTY.state().incoming.some(x=>x.peer===from),from)
   assert.ok(await receiver.evaluate(from=>RC_PARTY.accept(from),from))
   for(const p of [sender,receiver])await p.waitForFunction(()=>RC_PARTY.state().members.length===2)
   await sender.evaluate(()=>RC_PARTY.leave())
   await receiver.waitForFunction(()=>RC_PARTY.state().members.length===0)
   console.log('revoked, no revival, fresh invite accepted',from,to)
  }
  await challenge(x,y)
  await x.waitForFunction(()=>!RC_FRIEND.state().contacts.length)
  assert.ok((await x.evaluate(code=>RC_FRIEND.add(code),code)).ok)
  await y.waitForFunction(()=>RC_FRIEND.state().contacts.length>0,null,{timeout:35000})
  assert.ok((await y.evaluate(()=>RC_FRIEND.accept(RC_FRIEND.state().contacts[0]))).ok)
  await x.close()
  const legacyA=await open(a,'4db8c329','A19.1')
  const legacyB=await open(b,'6ca97338','B19.2')
  await challenge(legacyA,legacyB)
  assert.equal(logs.filter(([who])=>who==='C').length,0)
  assert.ok(logs.some(([who,data])=>who==='A'&&(data.online?.length||data.patch?.contact?.status==='friend'&&data.patch.peer)))
  console.log('C: 0 friend frames, A received B online. Legacy and current game checks OK')
 }finally{await browser.close();for(const s of servers)s.close()}
}

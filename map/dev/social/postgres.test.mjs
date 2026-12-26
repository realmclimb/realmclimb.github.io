// Run only in a new, disposable local cluster. No application credentials.
import {createRequire} from 'node:module'
import {mkdtempSync} from 'node:fs'
import {readFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
const PG=createRequire(import.meta.url)('embedded-postgres').default
const db=new PG({databaseDir:mkdtempSync('/tmp/rc-social-'),user:'postgres',password:crypto.randomUUID(),port:process.env.RC_TRAFFIC?56675:process.env.RC_SIZE?56674:56673,persistent:false,postgresFlags:['-h','127.0.0.1'],onLog:()=>{}})
const sql=f=>readFile(new URL(f+'.sql',import.meta.url),'utf8')
await db.initialise()
await db.start()
const client=async()=>{const c=db.getPgClient('postgres','127.0.0.1');await c.connect();return c}
const c=await client()
const q=async(s,args)=>(await c.query(s,args)).rows
const [a,b,d,g]=Array.from({length:4},()=>crypto.randomUUID())
const payload=(op,data={})=>({op,nonce:crypto.randomUUID(),ts:Date.now(),...data})
async function test(){
 await q(`create role anon;create role authenticated;create role service_role;
 create schema auth;create table auth.users(id uuid primary key);
 create table auth.identities(user_id uuid,provider text);
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;`)
 if(process.env.RC_SIZE){
  await q(await sql('install'))
  const sample=await c.query(`
-- Disposable local test database only. 1,000 profiles, 25,000 distinct pairs, 50 friends per account.
insert into auth.users select i::text::uuid from (select lpad(n::text,32,'0') i from generate_series(1,1000) n) a;
insert into public.social_profiles(uid) select id from auth.users;
insert into public.friendships(sender,recipient,status)
select lpad(i::text,32,'0')::uuid,lpad((1+(i+j-1)%1000)::text,32,'0')::uuid,'accepted'
from generate_series(1,1000)i,generate_series(1,25)j;
insert into public.social_limits(actor,nonce,kind,notice_peer,notify_peer,delivered)
select uid, gen_random_uuid(),case when n<=20 then 'add' else 'send' end,uid,true,true from public.social_profiles cross join generate_series(1,120)n;
select pg_total_relation_size('public.social_profiles') profiles,pg_total_relation_size('public.friendships') edges,pg_total_relation_size('public.social_limits') quota;`)
  console.log('1000/25000',sample.at(-1).rows)
  for(const message of ['界'.repeat(30),'界'.repeat(120),'🌍'.repeat(120)]){
   await q('truncate public.direct_messages')
   await q(`insert into public.direct_messages(thread,sender,recipient,body)
    select id,sender,recipient,$1 from (select * from public.friendships limit 3800) f cross join generate_series(1,50)`,[message])
   console.log('190000',Buffer.byteLength(message),await q("select pg_total_relation_size('public.direct_messages') bytes"))
  }
  return
 }
 await q('insert into auth.users select unnest($1::uuid[])',[[a,b,d,g]])
 await q("insert into auth.identities select id,'google' from auth.users where id<>$1",[g])
 await q(await sql('install'))
 console.log('install',await q('show server_version'))
 const run=async(user,p,conn=c)=>{
  await conn.query('set role authenticated')
  try{
   await conn.query("select set_config('request.jwt.claim.sub',$1,false)",[user])
   return (await conn.query('select public.social($1) as r',[p])).rows[0].r
  }finally{await conn.query('reset role')}
 }
 await (await import('./loopback.mjs')).loopback({q,run,client,a,b,d,g})
 if(process.env.RC_TRAFFIC)return
 await q('truncate public.social_profiles cascade')
 const act=(id,op,data)=>run(id,payload(op,data))
 const state=id=>act(id,'state')
 assert.equal((await q('select public.social_route($1,$2,$3) r',[a,[b],b]))[0].r[b].code.length,12)
 assert.equal((await q('select public.social_route($1,$2) r',[a,[b]]))[0].r[b].code,null)
 assert.equal((await q("select count(*) from pg_class where relrowsecurity and relname in ('social_profiles','friendships','social_blocks','direct_messages','social_limits')"))[0].count,'5')
 const handles={}
 for(const id of [a,b,d,g])await state(id)
 for(const r of await q('select * from public.social_profiles'))handles[r.uid]=r.handle
 const ca=(await state(a)).code,cb=(await state(b)).code
 const A=handles[a],B=handles[b],D=handles[d],G=handles[g]
 for(const role of ['authenticated','anon']){
  await q('set role '+role)
  for(const t of ['social_profiles','friendships','social_blocks','direct_messages','social_limits']){
   await assert.rejects(q('select * from public.'+t),/permission denied/)
   await assert.rejects(q('delete from public.'+t),/permission denied/)
  }
  await assert.rejects(q("select public.social_route(null,'{}')"),/permission denied/)
  await assert.rejects(q('select public.social_notice(null,null)'),/permission denied/)
  if(role==='anon')await assert.rejects(q("select public.social('{}')"),/permission denied/)
  await q('reset role')
 }
 const ok=async p=>assert.equal((await p).ok,true),no=async p=>assert.equal((await p).ok,false)
 await no(run(a,payload('add',{code:cb,ts:Date.now()-360000})))
 await no(act(g,'add',{code:cb}))
 await no(act(g,'send',{handle:B,body:'x'}))
 await no(act(a,'add',{code:(await q('select code from public.social_profiles where uid=$1',[g]))[0].code}))
 const add=payload('add',{code:(await state(b)).code,uid:d})
 await ok(run(a,add));await no(run(a,add))
 const notice=async(uid,n)=>(await q('select public.social_notice($1,$2) r',[uid,n]))[0].r
 assert.equal(await notice(d,add.nonce),null)
 const event=await notice(a,add.nonce)
 assert.equal(event.target,b)
 assert.equal(event.pair[1].contact.status,'incoming')
 assert.equal(await notice(a,add.nonce),null)
 const pair=(await state(b)).contacts[0]
 assert.equal(pair.handle,A)
 await no(act(d,'accept',{...pair,uid:b}))
 await ok(act(b,'decline',pair))
 await no(act(a,'add',{code:cb}))
 await q("update public.friendships set changed=now()-interval '25 hours';delete from public.social_limits")
 await ok(act(a,'add',{code:cb}))
 await no(act(b,'accept',pair))
 await ok(act(b,'accept',(await state(b)).contacts[0]))
 const p=payload('send',{handle:B,body:'獸'.repeat(120),sender:d})
 const second=await client()
 try{assert.equal((await Promise.all([run(a,p),run(a,p,second)])).filter(x=>x.ok).length,1)}finally{await second.end()}
 await no(act(a,'send',{handle:B,body:'獸'.repeat(121)}))
 await no(act(d,'history',{handle:A,uid:b}))
 await no(act(d,'read',{handle:A,through:99}))
 assert.equal((await state(b)).contacts[0].unread,1)
 const hist=await act(b,'history',{handle:A})
 assert.equal(hist.messages.length,1)
 await ok(act(b,'read',{handle:A,through:hist.messages[0].seq}))
 assert.equal((await state(b)).contacts[0].unread,0)
 await ok(act(a,'invite',{handle:B}))
 for(let i=0;i<10;i++)await ok(act(a,'send',{handle:B,body:'x'}))
 await no(act(a,'send',{handle:B,body:'x'}))
 await q("update public.social_limits set at_time=now()-interval '2 minutes';update public.direct_messages set sent=now()-interval '8 days'")
 const history=async()=> (await act(a,'history',{handle:B})).messages
 assert.equal((await history()).length,11)
 await q("alter function public.social(jsonb) set rc.dm_stop='11'")
 assert.equal((await act(b,'send',{handle:A,body:'hi'})).reason,'capacity')
 await ok(act(b,'read',{handle:A,through:999}))
 // Two disjoint pairs race for the last slot. Keep the other thread throughout rollover.
 await q("insert into auth.identities values($1,'google')",[g])
 await ok(act(d,'add',{code:(await state(g)).code}))
 await ok(act(g,'accept',(await state(g)).contacts[0]))
 await q("alter function public.social(jsonb) set rc.dm_stop='12'")
 const rival=await client()
 try{
  const both=await Promise.all([act(b,'send',{handle:A,body:'slot'}),run(d,payload('send',{handle:G,body:'other'}),rival)])
  assert.equal(both.filter(r=>r.ok).length,1)
  assert.equal(both.filter(r=>r.reason==='capacity').length,1)
  assert.equal((await q('select count(*) from public.direct_messages'))[0].count,'12')
  await q("alter function public.social(jsonb) set rc.dm_stop='190000'")
  if(!both[1].ok)await ok(act(d,'send',{handle:G,body:'other'}))
 }finally{await rival.end()}
 for(let i=(await history()).length+1;i<=50;i++){
  if(i%10===0)await q("update public.social_limits set at_time=now()-interval '2 minutes'")
  await ok(act(a,'send',{handle:B,body:String(i)}))
 }
 const first=await history()
 assert.equal(first.length,50)
 await ok(act(b,'send',{handle:A,body:'51'}))
 assert.deepEqual((await history()).slice(0,49),first.slice(1))
 await q("delete from public.social_limits")
 const clients=await Promise.all(Array.from({length:12},()=>client()))
 try{
  const results=await Promise.all(clients.map((conn,i)=>run(i%2?a:b,payload('send',{handle:i%2?B:A,body:'race'+i}),conn)))
  assert.ok(results.every(r=>r.ok))
 }finally{await Promise.all(clients.map(conn=>conn.end()))}
 const final=await history()
 assert.equal(final.length,50)
 assert.equal(final[0].seq,first[13].seq)
 assert.equal(new Set(final.slice(-12).map(m=>m.body)).size,12)
 assert.equal((await q('select count(*) from public.direct_messages'))[0].count,'51')
 assert.equal((await act(g,'history',{handle:D})).messages[0].body,'other')
 await ok(act(g,'remove',(await state(g)).contacts[0]))
 assert.deepEqual(await history(),final)
 assert.equal((await q('select count(*) from public.direct_messages'))[0].count,'50')
 await q("delete from auth.identities where user_id=$1",[g])
 console.log('8-day retention, 51st eviction, 12 concurrent senders OK')
 await ok(act(b,'block',{handle:A}))
 assert.equal((await q('select count(*) from public.direct_messages'))[0].count,'0')
 for(const [id,handle] of [[a,B],[b,A]]){
  for(const op of ['history','send','invite','add'])await no(act(id,op,{handle,body:'x'}))
 }
 assert.equal((await state(a)).contacts.length,0)
 await ok(act(g,'block',{handle:B}))
 const routes=async()=> (await q('select public.social_route($1,$2) r',[a,[b,g]]))[0].r
 assert.equal((await routes())[b].allowed,false)
 await ok(act(b,'unblock',{handle:A}))
 assert.equal((await routes())[b].friend,false)
 await ok(act(d,'add',{code:ca}))
 await q("update public.friendships set changed=now()-interval '8 days'")
 const expired=(await q('select id from public.friendships where sender=$1',[d]))[0].id
 assert.equal((await state(a)).contacts.length,0)
 await no(act(a,'accept',{handle:D,id:expired}))

 assert.equal((await state(d)).contacts.length,0)
 await ok(act(d,'add',{code:ca}))
 await ok(act(a,'block',{handle:D}))
 assert.equal((await state(d)).contacts.length,0)
 console.log('roles, cross-account, replay, cooldown, expiry, block, limits, capacity OK')
 await q('truncate public.direct_messages,public.social_limits')
 await ok(act(b,'add',{code:ca}))
 await ok(act(a,'accept',(await state(a)).contacts[0]))
 for(const [op,limit,daily] of [['add',3,20],['send',12,100]]){
  await q("delete from public.social_limits")
  for(let i=0;i<daily;i++){
   if(i&&i%limit===0){
    assert.equal((await act(a,op,{code:cb,handle:B,body:'x'})).reason,'limit')
    await q("update public.social_limits set at_time=now()-interval '2 minutes'")
   }
   const res=await act(a,op,{code:cb,handle:B,body:'x'})
   assert.notEqual(res.reason,'limit')
   if(op==='send')assert.ok(res.ok)
  }
  await q("update public.social_limits set at_time=now()-interval '2 minutes'")
  assert.equal((await act(a,op,{code:cb,handle:B,body:'x'})).reason,'limit')
 }
 await q('truncate public.social_limits')
 await ok(act(a,'unblock',{handle:D}))
 await ok(act(d,'add',{code:ca}))
 const request=(await state(a)).contacts.find(x=>x.handle===D)
 await q("with new as (insert into auth.users select gen_random_uuid() from generate_series(1,49) returning id), added as (insert into public.social_profiles(uid) select id from new returning uid) insert into public.friendships(sender,recipient,status) select $1,uid,'accepted' from added",[a])
 assert.equal((await act(a,'accept',request)).reason,'limit')
 await ok(act(a,'remove',(await state(a)).contacts.find(x=>x.handle===B)))
 assert.equal((await q('select count(*) from public.direct_messages'))[0].count,'0')
 await ok(act(a,'accept',request))
 assert.equal((await state(a)).contacts.length,50)
 console.log('minute/day and 50-friend cap OK')
 await q(await sql('rollback'));await q(await sql('install'));await q(await sql('rollback'))
 console.log('rollback / reinstall OK')
}
try{await test()}finally{await c.end();await db.stop()}

// 只建立一次性本機叢集，不讀環境中的連線資訊。
import {createRequire} from 'node:module'
import {mkdtempSync,readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const PG=createRequire(import.meta.url)('embedded-postgres').default
const db=new PG({databaseDir:mkdtempSync('/tmp/rc-start-'),user:'postgres',password:crypto.randomUUID(),port:56678,persistent:false,postgresFlags:['-h','127.0.0.1'],onLog:()=>{}})
const sql=f=>readFileSync(new URL(f+'.sql',import.meta.url),'utf8')
const [check,backup,clear,restore]=['01-count','02-backup','03-clear','04-restore'].map(sql)
await db.initialise()
await db.start()
const c=db.getPgClient('postgres','127.0.0.1')
await c.connect()
const q=s=>c.query(s)
const count=async()=> (await q(check)).rows.map(x=>x.rows)
const fail=async(s,re)=>{await assert.rejects(q(s),re);await q('rollback')}
const character=async google=>{
 const uid=crypto.randomUUID()
 await c.query('insert into auth.users(id) values ($1)',[uid])
 if(google)await c.query("insert into auth.identities values ($1,'google')",[uid])
 await c.query("select set_config('test.uid',$1,false)",[uid])
 await q('set role authenticated')
 await q("select next_serial();select name_claim('"+(google?'n62':'n61')+"','"+(google?'b':'a')+"')")
}
try{
 await q(sql('../test/hidden_sql/stub').split('insert into auth.users')[0]+
  'create role service_role;alter table auth.users add column flag boolean generated always as (id is not null) stored;alter table auth.identities add foreign key(user_id) references auth.users on delete cascade;')
 await q(sql('../../../sql/schema'))
 await q(sql('../docs/save_version'))
 for(const g of [true,false]){
  await character(g)
  await q("select player_set('{}');reset role")
 }
 const before=await count()
 await q(backup);await q(clear);await q(restore)
 assert.deepEqual(await count(),before)
 await q('drop schema rc_before20 cascade')
 console.log('未安裝選用表，清除還原通過')
 await q(sql('../docs/hidden/hidden_quota_v10'))
 await q(sql('../social/install'))
 await q('alter table auth.users add column if not exists is_anonymous boolean default false')
 await q(sql('../creator/install'))
 await q("insert into character_names(uid,name,key) select id,'n'||left(id::text,8),'n'||left(id::text,8) from auth.users")
 await q(`insert into social_profiles(uid) select id from auth.users;
 insert into friendships(sender,recipient,status) select a.uid,b.uid,'accepted' from social_profiles a,social_profiles b where a.uid<b.uid;
 insert into direct_messages(thread,sender,recipient,body) select id,sender,recipient,'測試' from friendships;
 update hidden_slots set uid=(select id from auth.users limit 1),status='held' where quest='letter';`)
 const full=await count()
 await q(backup)
 await fail(backup,/already exists/)
 await q('set role authenticated')
 await fail('select count(*) from rc_before20.users',/permission denied/)
 await q('reset role')
 await fail("begin;delete from rc_before20.players;"+clear,/備份筆數不符/)
 await fail("begin;update players set data='{\"x\":1}';"+clear,/內容有變動/)
 await fail(clear.replace('update rc_before20.inventory set cleared=true;', 'perform 1/0;'),/division by zero/)
 assert.deepEqual(await count(),full)
 console.log('拒絕重複備份、非授權讀取、筆數或內容不符，中斷全回滾')
 await q(clear)
 const zero=await count()
 assert.equal(zero.filter(v=>v==='0').length,16)
 assert.equal(zero.find(v=>v!=='0'),'11')
 await fail(clear,/已經執行過/)
 await q(restore)
 assert.deepEqual(await count(),full)
 await fail(restore,/不是待還原/)
 await q('begin;set local role authenticated')
 await q(`select player_set('{"map1":{"sv":1}}');select player_update('{"lv":3}')`)
 assert.deepEqual((await q('select player_get() as d')).rows[0].d,{map1:{sv:1},lv:3})
 await q('rollback')
 console.log('含好友與隱藏任務還原、拒絕重複執行通過')
 await q(clear)
 for(const g of [false,true]){
  await character(g)
  const field={uid:37,created:'2026-12-01',v:2,name:g?'山雀':'溪流',lv:1,stats:{},ex3:[],x8:{}}
  const read=async()=> (await q('select player_get() as d')).rows[0].d
  const set=()=>c.query('select player_set($1::jsonb)',[JSON.stringify(field)])
  const update=()=>c.query('select player_update($1::jsonb)',[JSON.stringify({v:2,name:field.name,lv:2,exp:15})])
  if(!g){await set();await update();assert.deepEqual(await read(),{...field,lv:2,exp:15})}
  for(const path of ["player_set('{}')","player_update('{}')","player_save_v('{}','map1',1,0,'')","player_save_v('{\"generation\":20,\"map1\":{}}','map1',1,0,'')"])
   await fail('select '+path,/請重新整理/)
  for(const rpc of ['player_set','player_update']){
   for(const key of ['map1','map1pos','generation']){
    await fail(`select ${rpc}('{"name":"舊","${key}":null}')`,/請重新整理/)
   }
  }
  await fail("insert into players(user_id) values(auth.uid())",/row-level security/)
  await q(`select player_save_v('{"generation":20,"map1":{"generation":20,"cid":"x","sv":1,"ls":{}}}','map1',1,0,'d');
   select player_save_v('{"generation":20,"map1pos":{"generation":20,"cid":"x","sv":1,"t":2,"dev":"d"}}','map1',null,1,'d')`)
  assert.equal((await q("select count(*) n from players where data ? 'map1pos' and data ? 'map1'")).rows[0].n,'1')
  const both=await read()
  if(!g)assert.equal(both.lv,2)
  const map={generation:20,map1:both.map1,map1pos:both.map1pos}
  await set()
  assert.deepEqual(await read(),{...field,...map})
  await update()
  assert.deepEqual(await read(),{...field,...map,lv:2,exp:15})
  await fail(`select player_set('{"map1":{"sv":99}}')`,/請重新整理/)
  await fail(`select player_update('{"map1":{"sv":99}}')`,/請重新整理/)
  assert.deepEqual(await read(),{...field,...map,lv:2,exp:15})
  await q('reset role')
 }
 await fail(restore,/已有新資料/)
 assert.equal((await q('select count(*) n from names')).rows[0].n,'2')
 console.log('登界舊寫入被拒，萬獸原野建角、存讀及共存，訪客與 Google 替身取回舊名、新建角色、存位置、拒絕覆蓋新資料通過')
}finally{await c.end();await db.stop()}

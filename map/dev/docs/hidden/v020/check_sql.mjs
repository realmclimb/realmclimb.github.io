// 僅用記憶體 PostgreSQL。NODE_PATH 指向安裝 @electric-sql/pglite 的 node_modules。
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { gameTimeAt } from '../../../game/gametime.mjs'
import { segmentAt } from '../../../game/weather.mjs'
const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite')
const { pgcrypto } = createRequire(import.meta.url)('@electric-sql/pglite/contrib/pgcrypto')
const db = new PGlite({ extensions: { pgcrypto } })
const sql = suffix => readFileSync(new URL('../hidden_quota'+suffix+'.sql',import.meta.url),'utf8')
const one = async expr => (await db.query('select '+expr+' as v')).rows[0].v
try {
  await db.exec(`create role anon; create role authenticated;
    create schema auth; create table auth.users(id uuid primary key);
    create table auth.identities(user_id uuid,provider text);
    create function auth.uid() returns uuid language sql as $$select '00000000-0000-0000-0000-000000000001'::uuid$$;
    insert into auth.users values (auth.uid()); insert into auth.identities values (auth.uid(),'google');`)
  await db.exec(sql(''))
  const v10 = sql('_v10')
  await db.exec(v10)
  await db.exec(v10)
  assert.equal(await one("has_function_privilege('anon','hidden_try(text,text,text,text)','execute')"),false)
  assert.equal(await one("has_function_privilege('authenticated','hidden_game_night(timestamptz)','execute')"),false)
  const {rows} = await db.query(`select t,hidden_game_night(t) as n,hidden_weather_kind(t) as w
    from generate_series('2025-12-31 15:00Z'::timestamptz,'2026-01-07 15:00Z','1 minute') t`)
  for (const { t,n,w } of rows) {
    assert.equal(n,gameTimeAt(+t).night,String(t))
    assert.equal(w,segmentAt(+t).seg.kind,String(t))
  }
  // 只在測試副本替換取時函式，正式 SQL 無法由用戶指定時間。
  await db.exec(v10.replaceAll('clock_timestamp()', "current_setting('test.instant')::timestamptz"))
  const set = ms => db.exec("set test.instant = '"+new Date(ms).toISOString()+"'")
  const rain = Date.parse('2026-01-01T12:05+08:00')
  await set(rain)
  await db.exec('set role authenticated')
  assert.equal((await one("hidden_bind_char('A')")).result,'ok')
  assert.equal((await one("hidden_bind_char('B')")).result,'ok')
  assert.equal((await one('hidden_clock()')).night,true)
  assert.equal((await one("hidden_letter_post('A')")).result,'posted')
  const roll = async (q,c='A',path='explore') => (await one(`hidden_try('${q}','${c}','test','${path}')`)).result
  assert.ok(['win','lose'].includes(await roll('eighth')))
  for (const [delta,ok] of [[-1,false],[0,true],[7200000,true],[7200001,false]]) {
    await db.exec('begin')
    await set(rain+23*3600000+delta)
    assert.equal(await roll('letter','B'),'not_ready')
    const result=await roll('letter')
    assert.ok(ok ? ['win','lose'].includes(result) : result==='not_ready',result)
    await db.exec('rollback')
  }
  await set(Date.parse('2026-01-07T19:05+08:00'))
  assert.equal((await one('hidden_clock()')).night,false)
  assert.equal((await one("hidden_letter_post('A')")).result,'not_night')
  assert.equal(await roll('eighth'),'not_night')
  assert.ok(['win','lose'].includes(await roll('eighth','A','bounty')))
  await set(+rows.find(r=>r.n && r.w!=='rain').t)
  assert.equal((await one("hidden_letter_post('A')")).result,'not_rain')
  // 模擬已保留且走完最後一步。A 與 B 同帳號但不能互領。
  const res = '00000000-0000-0000-0000-000000000007'
  await db.exec(`reset role;
    update hidden_slots set uid=auth.uid(),cid='A',status='held',res_id='${res}',
      held_until='2030-01-01Z',progress='{"step":4}' where quest='ferry' and slot=1;
    set role authenticated`)
  const finish = cid => one(`hidden_finish('ferry','${res}','${cid}')`)
  const ack = cid => one(`hidden_reward_ack('ferry','${res}','cosmetic','${cid}')`)
  assert.equal((await finish('B')).result,'expired')
  assert.equal((await finish('A')).result,'done')
  assert.equal((await ack('B')).result,'none')
  assert.equal((await ack('A')).result,'ok')
  assert.equal((await finish('A')).parts.cosmetic,true)
  assert.deepEqual((await one('hidden_status()')).rewards,[{quest:'ferry',slot:1,cid:'A',parts:{cosmetic:true}}])
  console.log('v9 → v10 × 2，日夜及天氣',rows.length,'點、打燈、投信、跨角色、回訪邊界及權限通過')
  // 單機 PostgreSQL 沒有並行連線。固定抽樣值，只驗最後一席依序寫入與到期釋回。
  await db.exec('reset role;begin')
  await db.exec(v10.replaceAll('clock_timestamp()', "current_setting('test.instant')::timestamptz").replaceAll('random()', '0.0'))
  await db.exec(`create or replace function auth.uid() returns uuid language sql as $$select current_setting('test.actor')::uuid$$;
    set request.headers='{"x-real-ip":"192.0.2.2"}'`)
  async function actor(n,linked){
    await db.exec("reset role;set test.actor='00000000-0000-4000-8000-"+String(n).padStart(12,'0')+"'")
    await db.exec('insert into auth.users values(auth.uid()) on conflict do nothing')
    if(linked)await db.exec("insert into auth.identities values(auth.uid(),'google')")
    await db.exec('set role authenticated')
    assert.equal((await one("hidden_bind_char('T"+n+"')")).result,'ok')
  }
  await set(rain)
  await actor(20,false)
  assert.equal(await roll('ferry','T20'),'win')
  await actor(21,false)
  assert.equal(await roll('eighth','T21','bounty'),'lose')
  for(let n=22;n<=23;n++){
    await actor(n,true)
    assert.equal(await roll('ferry','T'+n),'win')
  }
  await actor(24,false)
  await db.exec(`set request.headers='{"x-real-ip":"192.0.2.3"}'`)
  assert.equal(await roll('ferry','T24'),'lose')
  await actor(25,true)
  assert.equal(await roll('ferry','T25'),'win')
  await actor(26,true)
  assert.equal(await roll('ferry','T26'),'busy')
  await set(rain+48*3600000-1)
  assert.equal(await roll('ferry','T26'),'busy')
  await set(rain+48*3600000)
  assert.equal(await roll('ferry','T26'),'win')
  await db.exec('rollback')
  console.log('同網路互斥、最後一席、48 小時釋回通過')
} finally { await db.close() }

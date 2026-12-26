// 只在全新、用完即丟的本機資料庫跑，不碰任何正式環境。
import { createRequire } from 'node:module'
import { mkdtempSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'
import { judgeName, OFFICIAL, PEOPLE } from '../game/name_rules.mjs'
const PG = createRequire(import.meta.url)('embedded-postgres').default
const db = new PG({ databaseDir: mkdtempSync((process.env.TMPDIR || '/tmp') + '/rc-names-'), user: 'postgres', password: crypto.randomUUID(), port: 56681, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], postgresFlags: ['-h', '127.0.0.1'], onLog: () => {} })
const sql = (f) => readFile(new URL(f + '.sql', import.meta.url), 'utf8')
await db.initialise(); await db.start()
const connect = async () => { const c = db.getPgClient('postgres', '127.0.0.1'); await c.connect(); return c }
const c = await connect(), q = async (s, a) => (await c.query(s, a)).rows
const [a, b, d] = Array.from({ length: 3 }, () => crypto.randomUUID())
const run = async (user, fn, name, more = [], x = c) => {
  await x.query('set role authenticated')
  try { await x.query("select set_config('request.jwt.claim.sub',$1,false)", [user]); return (await x.query(`select public.${fn}($1,$2) r`, [name, more])).rows[0].r } finally { await x.query('reset role') }
}
async function test() {
  await q(`create role anon;create role authenticated;create role service_role;create schema auth;
   create table auth.users(id uuid primary key,is_anonymous boolean);
   create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;`)
  await q('insert into auth.users values($1,false),($2,true),($3,false)', [a, b, d])
  await q(await sql('install'))
  // 本機與伺服器對同一批名字的判斷要一致
  const some = ['洛安', '米', '一二三四五六七八九十甲乙', '一二三四五六七八九十甲乙丙', 'A b', '12', '１２', '1・2', '・・', 'ab<', '米朵・風', '𠀀𠀁', '々木', '😀人', 'sigma', 'gm', 'GM', 'ＧＭ', '我是管理員', '伊蓮', '伊・蓮', '小伊蓮', 'Admin1', 'é1', 'カナ', '한글', '', null, '（人）', ...OFFICIAL, ...PEOPLE]
  for (const n of some) {
    const [ok, why] = judgeName(n), r = (await run(a, 'name_check', n)).state
    assert.equal(r, ok ? 'free' : /留給/.test(why) ? 'reserved' : 'bad', `${n}：本機 ${ok} ${why}／伺服器 ${r}`)
  }
  // 占用、讓出、換名
  assert.equal((await run(a, 'name_claim', '洛安')).state, 'free')
  assert.equal((await run(a, 'name_check', '洛安')).state, 'free', '自己的名字自己看是可以用')
  assert.deepEqual(await run(b, 'name_check', '洛・安', ['小洛安', '伊蓮', '洛安', '洛安88']), { state: 'taken', free: ['小洛安', '洛安88'] })
  assert.equal((await run(b, 'name_claim', '洛安')).state, 'taken')
  assert.equal((await run(a, 'name_claim', '阿澈')).state, 'free')
  assert.equal((await run(b, 'name_claim', '洛安')).state, 'free', '換名後原本的讓出來')
  assert.equal((await q('select count(*)::int n from public.character_names'))[0].n, 2)
  assert.equal((await run(b, 'name_claim', 'Moon')).state, 'free'); assert.equal((await run(d, 'name_check', 'ｍｏｏｎ')).state, 'taken')
  // 今天登記過就不再寫
  const seen = async (u) => (await q('select seen,xmin::text x from public.character_names where uid=$1', [u]))[0]
  const s0 = await seen(b); await run(b, 'name_claim', 'Moon'); assert.equal((await seen(b)).x, s0.x)
  // 訪客 60 天沒回來才讓出；綁定帳號的永遠不讓
  await q("update public.character_names set seen=now()-interval '59 days'"); assert.equal((await run(d, 'name_check', 'moon')).state, 'taken')
  await q("update public.character_names set seen=now()-interval '61 days'"); assert.equal((await run(d, 'name_check', '阿澈')).state, 'taken')
  assert.equal((await run(d, 'name_claim', 'moon')).state, 'free'); assert.equal((await q('select count(*)::int n from public.character_names where uid=$1', [b]))[0].n, 0)
  // 同一刻搶同一個名字，只有一個成功
  const two = [await connect(), await connect()]
  for (let i = 0; i < 25; i++) { const r = await Promise.all([run(a, 'name_claim', '搶名' + i, [], two[0]), run(b, 'name_claim', '搶名' + i, [], two[1])]); assert.deepEqual(r.map((x) => x.state).sort(), ['free', 'taken']) }
  for (const x of two) await x.end()
  // 權限：沒登入不行、碰不到資料表與內部函式
  await assert.rejects(run('', 'name_check', '洛安'), /unauthenticated/)
  for (const s of ['select * from public.character_names', 'select * from public.reserved_names', `select public.name_owned('洛安',null)`, `insert into public.character_names values('${a}','x','x')`]) {
    await c.query('set role authenticated'); await assert.rejects(c.query(s), /permission denied/); await c.query('reset role')
  }
  await c.query('set role anon'); await assert.rejects(c.query("select public.name_check('洛安')"), /permission denied/); await c.query('reset role')
  await q('delete from auth.users where id=$1', [a]); assert.equal((await q('select count(*)::int n from public.character_names where uid=$1', [a]))[0].n, 0)
  await q(await sql('rollback')); await q(await sql('install'))
  console.log('名字檢查：規則一致', some.length, '個；占用、讓出、訪客逾期、搶名 25 次、權限、還原再裝，全過')
}
try { await test() } finally { await c.end(); await db.stop() }

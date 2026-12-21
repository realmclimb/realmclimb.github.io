-- v9（12-21 0.17）：限定外觀公開查詢 hidden_cosmetics 的檢查（run.sh 在 v8 → 目前版本 升級後呼叫；預期結果 expected.txt）
--   資料接 v5_data.sql：u1 的 oldB 已完成渡船（有發獎紀錄）、u1 的 dup 第八盞燈保留中
\set ON_ERROR_STOP 1
-- oldB 再完成第八盞燈與郵筒 → 三件都有；任務 → 外觀照 hidden_quests.json
--   （一個帳號一個任務只能有一個位置：u1 第八盞燈第 1 位原本是 dup 保留中，改成 oldB 以新的保留編號完成）
update public.hidden_slots set status = 'done', uid = '11111111-1111-1111-1111-111111111111', res_id = 'f0000000-0000-0000-0000-000000000001', cid = 'oldB', char_name = '老乙', held_until = null, done_at = now() where quest = 'eighth' and slot = 1;
insert into public.hidden_rewards (quest, slot, uid, res_id, cid) values ('eighth', 1, '11111111-1111-1111-1111-111111111111', 'f0000000-0000-0000-0000-000000000001', 'oldB');
update public.hidden_slots set status = 'done', uid = '11111111-1111-1111-1111-111111111111', res_id = 'f0000000-0000-0000-0000-000000000002', cid = 'oldB', char_name = '老乙', done_at = now() where quest = 'letter' and slot = 1;
insert into public.hidden_rewards (quest, slot, uid, res_id, cid) values ('letter', 1, '11111111-1111-1111-1111-111111111111', 'f0000000-0000-0000-0000-000000000002', 'oldB');
-- 發獎紀錄的保留編號跟位置現在的保留編號不同 → 不算：渡船第 3 位由 u2 的 cidN 以 f..4 完成，發獎紀錄卻是 f..3（同帳號、同角色）
insert into public.hidden_chars (cid, uid) values ('cidN', '22222222-2222-2222-2222-222222222222') on conflict do nothing;
update public.hidden_slots set status = 'done', uid = '22222222-2222-2222-2222-222222222222', res_id = 'f0000000-0000-0000-0000-000000000004', cid = 'cidN', char_name = '新', done_at = now() where quest = 'ferry' and slot = 3;
insert into public.hidden_rewards (quest, slot, uid, res_id, cid) values ('ferry', 3, '22222222-2222-2222-2222-222222222222', 'f0000000-0000-0000-0000-000000000003', 'cidN');
set role anon;
select 'F1 anon 查限定外觀（oldB 三件；dup 沒有完成的名額；cidN 的發獎紀錄保留編號不符不算）', public.hidden_cosmetics(array['oldB', 'dup', 'cidN', 'oldL'])::text;
select 'F2 稱號查詢同一批', public.hidden_titles(array['oldB', 'dup', 'cidN'])::text;
select 'F3 一次最多 50 個（第 51 個不查）', public.hidden_cosmetics(array_append(array_fill('x'::text, array[50]), 'oldB'))::text, public.hidden_cosmetics(array_append(array_fill('x'::text, array[49]), 'oldB')) -> 'cosmetics' ? 'oldB';
select 'F4 只回公開欄位', (select string_agg(k, ',' order by k) from jsonb_object_keys(public.hidden_cosmetics(array['oldB'])) k), (select string_agg(k, ',' order by k) from jsonb_object_keys(public.hidden_cosmetics(array['oldB']) -> 'cosmetics' -> 'oldB') k);
\set ON_ERROR_STOP 0
select 'F5 anon 直接讀發獎紀錄', count(*) from public.hidden_rewards;
\set ON_ERROR_STOP 1
reset role;
set role authenticated;
set test.uid = '22222222-2222-2222-2222-222222222222';
select 'F6 登入帳號也能查（u2 查 u1 的 oldB）', public.hidden_cosmetics(array['oldB']) -> 'cosmetics' -> 'oldB' ->> 'cosmetics';
reset role;
select 'F7 執行權（anon、authenticated、PUBLIC）', has_function_privilege('anon', 'public.hidden_cosmetics(text[])', 'execute'), has_function_privilege('authenticated', 'public.hidden_cosmetics(text[])', 'execute'),
  (select coalesce(bool_or(a::text like '=%'), false) from pg_proc p cross join unnest(p.proacl) a where p.oid = 'public.hidden_cosmetics(text[])'::regprocedure);
select 'F8 security definer、固定 search_path、stable', p.prosecdef, array_to_string(p.proconfig, ';'), p.provolatile from pg_proc p where p.oid = 'public.hidden_cosmetics(text[])'::regprocedure;
select 'F9 資料表前端讀不到（RLS 開著）', has_table_privilege('anon', 'public.hidden_rewards', 'select'), has_table_privilege('authenticated', 'public.hidden_rewards', 'select'),
  (select bool_and(relrowsecurity) from pg_class where relnamespace = 'public'::regnamespace and relname in ('hidden_rewards', 'hidden_slots', 'hidden_chars'));

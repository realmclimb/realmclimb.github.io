-- v6 全新安裝後的行為檢查（run.sh 呼叫；預期結果見 map/dev/docs/hidden/spec.md 第 8 節）
\set ON_ERROR_STOP 1
set role authenticated;
set test.uid = '11111111-1111-1111-1111-111111111111';
select '1 u1 綁 cidB', public.hidden_bind_char('cidB')::text;
select '2 u1 再綁 cidB', public.hidden_bind_char('cidB')::text;
set test.uid = '22222222-2222-2222-2222-222222222222';
select '3 u2 綁 cidB', public.hidden_bind_char('cidB')::text;
select '4 u2 用沒綁的 cidB 擲骰', public.hidden_try('ferry', 'cidB', '甲')::text;
select '5 u2 用沒綁的 cidZ 投信', public.hidden_letter_post('cidZ')::text;
select '6 壞格式', public.hidden_bind_char('a b')::text;
set test.uid = '33333333-3333-3333-3333-333333333333';
set test.jwt = '{"is_anonymous": true}';
select '7 訪客綁 guest1', public.hidden_bind_char('guest1')::text;
select '8 訪客擲骰', public.hidden_try('ferry', 'guest1', '客')::text;
set test.jwt = '';
reset role;
-- u1 的 cidB 直接放一筆保留（避開 20% 擲骰）
update public.hidden_slots set status = 'held', uid = '11111111-1111-1111-1111-111111111111', res_id = 'aaaaaaaa-0000-0000-0000-000000000001', cid = 'cidB', char_name = '乙', held_until = clock_timestamp() + interval '48 hours', progress = '{}' where quest = 'ferry' and slot = 1;
set role authenticated;
set test.uid = '11111111-1111-1111-1111-111111111111';
select '9 u1 用沒綁的 cidQ 送進度', public.hidden_progress('ferry', 'aaaaaaaa-0000-0000-0000-000000000001', 0, 'cidQ')::text;
select '10 u1 cidB 進度 0~4', public.hidden_progress('ferry', 'aaaaaaaa-0000-0000-0000-000000000001', 0, 'cidB') ->> 'result', public.hidden_progress('ferry', 'aaaaaaaa-0000-0000-0000-000000000001', 1, 'cidB') ->> 'result', public.hidden_progress('ferry', 'aaaaaaaa-0000-0000-0000-000000000001', 2, 'cidB') ->> 'result', public.hidden_progress('ferry', 'aaaaaaaa-0000-0000-0000-000000000001', 3, 'cidB') ->> 'result', public.hidden_progress('ferry', 'aaaaaaaa-0000-0000-0000-000000000001', 4, 'cidB') ->> 'result';
select '10b u1 用沒綁的 cidQ 交件', public.hidden_finish('ferry', 'aaaaaaaa-0000-0000-0000-000000000001', 'cidQ') ->> 'result';
select '10c u1 用沒綁的 cidQ 送領獎記號', public.hidden_reward_ack('ferry', 'aaaaaaaa-0000-0000-0000-000000000001', 'title', 'cidQ') ->> 'result';
select '11 u1 cidB 交件', public.hidden_finish('ferry', 'aaaaaaaa-0000-0000-0000-000000000001', 'cidB') ->> 'result';
select '12 u1 cidB 領獎記號', public.hidden_reward_ack('ferry', 'aaaaaaaa-0000-0000-0000-000000000001', 'title', 'cidB') ->> 'result';
reset role;
-- 偽造：發獎紀錄的角色沒有綁在領獎帳號上（cidFake 綁 u1、紀錄寫 u2）→ 公開查詢不算
insert into public.hidden_chars (cid, uid) values ('cidFake', '11111111-1111-1111-1111-111111111111');
update public.hidden_slots set status = 'done', uid = '22222222-2222-2222-2222-222222222222', res_id = 'bbbbbbbb-0000-0000-0000-000000000002', cid = 'cidFake', char_name = '冒' where quest = 'ferry' and slot = 2;
insert into public.hidden_rewards (quest, slot, uid, res_id, cid) values ('ferry', 2, '22222222-2222-2222-2222-222222222222', 'bbbbbbbb-0000-0000-0000-000000000002', 'cidFake');
-- 名額不是已完成（保留中）的發獎紀錄 → 公開查詢不算（cidB 只有渡船）
update public.hidden_slots set status = 'held', uid = '11111111-1111-1111-1111-111111111111', res_id = 'eeeeeeee-0000-0000-0000-000000000005', cid = 'cidB', char_name = '乙', held_until = clock_timestamp() + interval '48 hours' where quest = 'eighth' and slot = 1;
insert into public.hidden_rewards (quest, slot, uid, res_id, cid) values ('eighth', 1, '11111111-1111-1111-1111-111111111111', 'eeeeeeee-0000-0000-0000-000000000005', 'cidB');
set role anon;
select '13 訪客（anon）查限定稱號', public.hidden_titles(array['cidB', 'cidFake', 'nope'])::text;
select '14 anon 查空清單', public.hidden_titles(null)::text;
\set ON_ERROR_STOP 0
select '15 anon 不能綁角色', public.hidden_bind_char('x1');
\set ON_ERROR_STOP 1
reset role;
set role authenticated;
set test.uid = '22222222-2222-2222-2222-222222222222';
select '16 一帳號 20 個上限', (select string_agg(public.hidden_bind_char('lim' || i) ->> 'result', ',') from generate_series(1, 21) i);
reset role;
select '17 角色綁定表前端讀不到', has_table_privilege('authenticated', 'public.hidden_chars', 'select'), has_table_privilege('anon', 'public.hidden_chars', 'select');
-- 訪客之後綁定 Google（Supabase linkIdentity：同一個帳號 uid 不變）→ 原本登記的角色照常可以參加
insert into auth.identities values ('33333333-3333-3333-3333-333333333333', 'google');
set role authenticated;
set test.uid = '33333333-3333-3333-3333-333333333333';
select '18 訪客綁 Google 後用 guest1 擲骰（不是 not_bound／need_google）', public.hidden_try('ferry', 'guest1', '客') ->> 'result' not in ('not_bound', 'need_google');
reset role;

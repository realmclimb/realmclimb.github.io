-- v6／v7 全新安裝後的行為檢查（run.sh 呼叫；預期結果 expected.txt，說明見 map/dev/docs/hidden/spec.md 第 8、11 節）
\set ON_ERROR_STOP 1
-- v9：擲骰結果用 setseed 固定（t.win＝三個任務都中、t.lose＝三個任務都沒中）。v9 起訪客「有沒有擲中」會影響同一網路後面的訪客
--   （同一網路同時最多 1 個訪客保留），原本不固定結果的訪客擲骰（27、29、30、35）一律先固定成沒中，次數的檢查才不會跟著機率變。
do $$
declare c double precision; r double precision; w boolean := false; l boolean := false;
begin
  for i in 1..5000 loop
    c := i / 5001.0; perform setseed(c); r := random();
    if not w and r < 0.05 then perform set_config('t.win', c::text, false); w := true; end if;
    if not l and r >= 0.2 then perform set_config('t.lose', c::text, false); l := true; end if;
    exit when w and l;
  end loop;
end $$;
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
select '8 訪客擲骰（v7：訪客也能擲，結果是 win 或 lose）', public.hidden_try('ferry', 'guest1', '客') ->> 'result' in ('win', 'lose');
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
-- v9：限定外觀的公開查詢跟稱號同一個條件（cidFake 的發獎紀錄帳號跟綁定帳號不同、cidB 第八盞燈只是保留中 → 都不算）
select '14b 訪客（anon）查限定外觀', public.hidden_cosmetics(array['cidB', 'cidFake', 'nope'])::text;
select '14c anon 查空清單（外觀）', public.hidden_cosmetics(null)::text, public.hidden_cosmetics('{}')::text;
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

-- ===== v7：訪客也能搶（完成時要已綁 Google 才發獎）=====
insert into auth.users values ('44444444-4444-4444-4444-444444444444'), ('55555555-5555-5555-5555-555555555555'), ('66666666-6666-6666-6666-666666666666'), ('77777777-7777-7777-7777-777777777777'), ('88888888-8888-8888-8888-888888888888'), ('99999999-9999-9999-9999-999999999999');
insert into auth.users values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa');
insert into auth.identities values ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', 'google');
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set test.uid = '44444444-4444-4444-4444-444444444444';
select '19 訪客 g4 登記角色 gch4', public.hidden_bind_char('gch4') ->> 'result';
select '19b 訪客也能投信（v7：結果不是 need_google）', public.hidden_letter_post('gch4') ->> 'result' in ('posted', 'not_night', 'not_rain');
reset role;
-- g4 擲中郵筒（直接放一筆保留，避開 5% 機率）
update public.hidden_slots set status = 'held', uid = '44444444-4444-4444-4444-444444444444', res_id = 'ffffffff-0000-0000-0000-000000000006', cid = 'gch4', char_name = '客四', held_until = clock_timestamp() + interval '48 hours', progress = '{}' where quest = 'letter' and slot = 1;
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set test.uid = '44444444-4444-4444-4444-444444444444';
select '20 訪客 g4 送進度 0~4', public.hidden_progress('letter', 'ffffffff-0000-0000-0000-000000000006', 0, 'gch4') ->> 'result', public.hidden_progress('letter', 'ffffffff-0000-0000-0000-000000000006', 1, 'gch4') ->> 'result', public.hidden_progress('letter', 'ffffffff-0000-0000-0000-000000000006', 2, 'gch4') ->> 'result', public.hidden_progress('letter', 'ffffffff-0000-0000-0000-000000000006', 3, 'gch4') ->> 'result', public.hidden_progress('letter', 'ffffffff-0000-0000-0000-000000000006', 4, 'gch4') ->> 'result';
select '21 訪客 g4 交件（還沒綁 Google）', public.hidden_finish('letter', 'ffffffff-0000-0000-0000-000000000006', 'gch4') ->> 'result', (public.hidden_finish('letter', 'ffffffff-0000-0000-0000-000000000006', 'gch4') ->> 'held_until')::bigint > 0;
reset role;
select '22 名額仍保留、沒有發獎紀錄', (select status from public.hidden_slots where quest = 'letter' and slot = 1), (select count(*) from public.hidden_rewards where quest = 'letter');
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set test.uid = '44444444-4444-4444-4444-444444444444';
select '23 訪客 g4 重連狀態', public.hidden_status() ->> 'result', public.hidden_status() ->> 'google', jsonb_array_length(public.hidden_status() -> 'slots');
select '24 訪客不能送領獎記號', public.hidden_reward_ack('letter', 'ffffffff-0000-0000-0000-000000000006', 'title', 'gch4') ->> 'result';
reset role;
insert into auth.identities values ('44444444-4444-4444-4444-444444444444', 'google');
set role authenticated;
set test.jwt = '';
set test.uid = '44444444-4444-4444-4444-444444444444';
select '25 g4 綁 Google 後交件', public.hidden_finish('letter', 'ffffffff-0000-0000-0000-000000000006', 'gch4') ->> 'result', public.hidden_status() ->> 'google';
reset role;
-- 訪客保留 48 小時內沒綁定：期限過了交件回 expired，下一次有人擲骰時名額放回
update public.hidden_slots set status = 'held', uid = '55555555-5555-5555-5555-555555555555', res_id = 'ffffffff-0000-0000-0000-000000000007', cid = 'gch5', char_name = '客五', held_until = clock_timestamp() - interval '1 minute', progress = '{"step": 4}' where quest = 'ferry' and slot = 3;
insert into public.hidden_chars (cid, uid) values ('gch5', '55555555-5555-5555-5555-555555555555');
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set test.uid = '55555555-5555-5555-5555-555555555555';
select '26 訪客 g5 保留過期才交件', public.hidden_finish('ferry', 'ffffffff-0000-0000-0000-000000000007', 'gch5') ->> 'result';
-- 訪客同一個網路每天每個任務最多 3 次（Google 帳號不受限；拿不到位址不限制）
set request.headers = '{"x-forwarded-for": "203.0.113.7, 10.0.0.1"}';
set test.uid = '66666666-6666-6666-6666-666666666666';
do $$ begin perform setseed(current_setting('t.lose')::float8); end $$;
select '27a g6', public.hidden_bind_char('gch6') ->> 'result', public.hidden_try('eighth', 'gch6', '客六') ->> 'result' in ('win', 'lose');
select '27b g6 同一天再叫（不算次數）', public.hidden_try('eighth', 'gch6', '客六') ->> 'again' is not null or public.hidden_try('eighth', 'gch6', '客六') ->> 'result' = 'held';
set test.uid = '77777777-7777-7777-7777-777777777777';
do $$ begin perform setseed(current_setting('t.lose')::float8); end $$;
select '27c g7', public.hidden_bind_char('gch7') ->> 'result', public.hidden_try('eighth', 'gch7', '客七') ->> 'result' in ('win', 'lose');
set test.uid = '88888888-8888-8888-8888-888888888888';
do $$ begin perform setseed(current_setting('t.lose')::float8); end $$;
select '27d g8', public.hidden_bind_char('gch8') ->> 'result', public.hidden_try('eighth', 'gch8', '客八') ->> 'result' in ('win', 'lose');
set test.uid = '99999999-9999-9999-9999-999999999999';
select '28 同一網路第 4 個訪客', public.hidden_bind_char('gch9') ->> 'result', public.hidden_try('eighth', 'gch9', '客九') ->> 'result';
do $$ begin perform setseed(current_setting('t.lose')::float8); end $$;
select '29 同一網路、別的任務照常', public.hidden_try('ferry', 'gch9', '客九') ->> 'result' in ('win', 'lose');
set request.headers = '{"cf-connecting-ip": "198.51.100.9"}';
do $$ begin perform setseed(current_setting('t.lose')::float8); end $$;
select '30 換一個網路', public.hidden_try('eighth', 'gch9', '客九') ->> 'result' in ('win', 'lose');
set test.jwt = '';
set request.headers = '{"x-forwarded-for": "203.0.113.7"}';
set test.uid = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
select '31 Google 帳號同一網路不受限', public.hidden_bind_char('cidGa') ->> 'result', public.hidden_try('eighth', 'cidGa', '甲A') ->> 'result' in ('win', 'lose');
reset role;
select '32 只存雜湊、次數', (select count(*) from public.hidden_guest_rolls where ip_hash like '%203.0.113%' or ip_hash like '%198.51%'), (select sum(n) from public.hidden_guest_rolls), (select string_agg(quest || ':' || n, ',' order by quest, n) from public.hidden_guest_rolls);
select '33 訪客次數表前端讀不到', has_table_privilege('authenticated', 'public.hidden_guest_rolls', 'select'), has_table_privilege('anon', 'public.hidden_guest_rolls', 'select');
select '34 過期沒綁的訪客保留，下一次有人擲骰時已放回', (select uid is distinct from '55555555-5555-5555-5555-555555555555' from public.hidden_slots where quest = 'ferry' and slot = 3);
-- IPv6 以 /64 網段計算：同一個網段換尾碼還是同一個網路
reset role;
insert into auth.users values ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb'), ('cccccccc-cccc-cccc-cccc-cccccccccccc'), ('dddddddd-dddd-dddd-dddd-dddddddddddd'), ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee');
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set request.headers = '{"cf-connecting-ip": "2001:db8:1:2::a"}';
set test.uid = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
do $$ begin perform setseed(current_setting('t.lose')::float8); end $$;
select '35a 6b', public.hidden_bind_char('gcb') ->> 'result', public.hidden_try('ferry', 'gcb', '六B') ->> 'result' in ('win', 'lose');
set request.headers = '{"cf-connecting-ip": "2001:db8:1:2::b"}';
set test.uid = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
do $$ begin perform setseed(current_setting('t.lose')::float8); end $$;
select '35b 6c', public.hidden_bind_char('gcc') ->> 'result', public.hidden_try('ferry', 'gcc', '六C') ->> 'result' in ('win', 'lose');
set request.headers = '{"cf-connecting-ip": "2001:db8:1:2:aaaa::1"}';
set test.uid = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
do $$ begin perform setseed(current_setting('t.lose')::float8); end $$;
select '35c 6d', public.hidden_bind_char('gcd') ->> 'result', public.hidden_try('ferry', 'gcd', '六D') ->> 'result' in ('win', 'lose');
set request.headers = '{"cf-connecting-ip": "2001:db8:1:2:ffff::9", "x-forwarded-for": "10.9.9.9"}';
set test.uid = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
select '36 同一個 /64 網段第 4 個訪客（x-forwarded-for 改不掉 cf-connecting-ip）', public.hidden_bind_char('gce') ->> 'result', public.hidden_try('ferry', 'gce', '六E') ->> 'result';
reset role;

-- ===== v8（12-21 審查 P2）：名額都有人保留中（還沒做完）→ busy，不是 full =====
--   busy 不寫擲骰紀錄（今天還能再試）、不算訪客次數；全部位置「已完成」才回 full＋完成者名字
insert into auth.users values ('f0000000-0000-0000-0000-000000000001'), ('f0000000-0000-0000-0000-000000000002'), ('f0000000-0000-0000-0000-000000000003'),
  ('f0000000-0000-0000-0000-000000000004'), ('f0000000-0000-0000-0000-000000000005'), ('f0000000-0000-0000-0000-000000000009'), ('f0000000-0000-0000-0000-00000000000a');
insert into auth.identities values ('f0000000-0000-0000-0000-000000000009', 'google');
insert into public.hidden_chars (cid, uid) values ('cidBusy', 'f0000000-0000-0000-0000-000000000009'), ('cidBusyG', 'f0000000-0000-0000-0000-00000000000a');
update public.hidden_slots set status = 'held', uid = ('f0000000-0000-0000-0000-00000000000' || slot)::uuid, res_id = gen_random_uuid(), cid = 'hold' || slot,
  char_name = '保' || slot, held_until = clock_timestamp() + interval '1 hour', progress = '{}', done_at = null where quest = 'eighth';
create temp table v8_before as select count(*) as rows, coalesce(sum(n), 0) as n from public.hidden_guest_rolls;
set role authenticated;
set test.jwt = '';
set test.uid = 'f0000000-0000-0000-0000-000000000009';
select '37 名額都保留中（還沒做完）→ busy', public.hidden_try('eighth', 'cidBusy', '忙') ->> 'result';
set test.jwt = '{"is_anonymous": true}';
set request.headers = '{"cf-connecting-ip": "192.0.2.77"}';
set test.uid = 'f0000000-0000-0000-0000-00000000000a';
select '38 訪客遇到 busy', public.hidden_try('eighth', 'cidBusyG', '客忙') ->> 'result';
reset role;
select '39 busy 不寫擲骰紀錄、不算訪客次數', (select count(*) from public.hidden_rolls where uid in ('f0000000-0000-0000-0000-000000000009', 'f0000000-0000-0000-0000-00000000000a')),
  (select count(*) from public.hidden_guest_rolls) = (select rows from v8_before) and (select coalesce(sum(n), 0) from public.hidden_guest_rolls) = (select n from v8_before);
update public.hidden_slots set status = 'done', held_until = null, done_at = clock_timestamp() where quest = 'eighth';
set role authenticated;
set test.jwt = '';
set test.uid = 'f0000000-0000-0000-0000-000000000009';
select '40 全部已完成 → full＋名字', public.hidden_try('eighth', 'cidBusy', '忙') ->> 'result', public.hidden_try('eighth', 'cidBusy', '忙') -> 'names';
reset role;

-- ===== v8（12-21 審查 P2）：雲端存檔裡的角色先登記給存檔的帳號；別人存檔裡的角色不能搶先登記 =====
select '41 安裝時從存檔補登記（只在一個帳號存檔裡的才登記；svD 兩個帳號都有、格式不對的不登記）',
  (select string_agg(cid || '→' || right(uid::text, 1), ' ' order by cid) from public.hidden_chars where cid in ('sv1', 'sv2', 'svD', 'bad cid!'));
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set test.uid = 'a0000000-0000-0000-0000-000000000009';
select '42 訪客 p9 搶 sv1（已補登記給 p1）', public.hidden_bind_char('sv1') ->> 'result';
select '43 p9 搶 svD（在 p3、p4 的存檔、不在自己的）', public.hidden_bind_char('svD')::text;
set test.jwt = '';
set test.uid = 'a0000000-0000-0000-0000-000000000001';
select '44 p1 登記自己的 sv1', public.hidden_bind_char('sv1')::text;
set test.uid = 'a0000000-0000-0000-0000-000000000003';
select '45 p3 登記 svD（自己存檔裡也有：先登記先得）', public.hidden_bind_char('svD')::text;
set test.uid = 'a0000000-0000-0000-0000-000000000004';
select '46 p4 登記 svD（p3 已登記）', public.hidden_bind_char('svD') ->> 'result';
reset role;
-- 安裝之後才建的角色（還沒登記、已在 p2 的存檔裡）
update public.players set data = jsonb_set(data, '{map1,cid}', '"svN"') where user_id = 'a0000000-0000-0000-0000-000000000002';
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set test.uid = 'a0000000-0000-0000-0000-000000000009';
select '47 p9 搶 p2 新建的 svN', public.hidden_bind_char('svN')::text;
select '48 p9 登記誰的存檔都沒有的新角色（照常）', public.hidden_bind_char('svFresh')::text;
set test.jwt = '';
set test.uid = 'a0000000-0000-0000-0000-000000000002';
select '49 p2 登記自己的 svN', public.hidden_bind_char('svN')::text;
reset role;

-- ===== v8（12-21 審查）：訪客剛綁 Google、權杖還是舊的（is_anonymous: true）→ 照身分表算已綁定 =====
insert into auth.users values ('b0000000-0000-0000-0000-000000000001');
insert into public.hidden_chars (cid, uid) values ('cidLink', 'b0000000-0000-0000-0000-000000000001');
update public.hidden_slots set status = 'held', uid = 'b0000000-0000-0000-0000-000000000001', res_id = 'b0000000-0000-0000-0000-0000000000a1', cid = 'cidLink',
  char_name = '剛綁', held_until = clock_timestamp() + interval '10 minutes', progress = '{"step": 4}', done_at = null where quest = 'ferry' and slot = 5;
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set test.uid = 'b0000000-0000-0000-0000-000000000001';
select '50 訪客還沒綁就交件', public.hidden_finish('ferry', 'b0000000-0000-0000-0000-0000000000a1', 'cidLink') ->> 'result';
reset role;
insert into auth.identities values ('b0000000-0000-0000-0000-000000000001', 'google');
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set test.uid = 'b0000000-0000-0000-0000-000000000001';
select '51 剛綁 Google、權杖還沒換（is_anonymous: true）', public.hidden_status() ->> 'google', public.hidden_finish('ferry', 'b0000000-0000-0000-0000-0000000000a1', 'cidLink') ->> 'result';
set test.jwt = '';
reset role;
-- 伺服器時鐘、天氣排程（node 測試 hidden_v8 用同一批時間點算 weather.mjs 的雜湊，跟這一行比對）
select '52 hidden_clock 欄位', (select string_agg(k, ',' order by k) from jsonb_object_keys(public.hidden_clock()) k);
select '53 天氣排程 2000 點雜湊', md5(string_agg(public.hidden_weather_kind(to_timestamp(1796083200 + i * 433)), ',' order by i)) from generate_series(0, 1999) i;

-- ===== v8（12-21 審查 P3）：訪客次數取位址的細節 =====
--   cf-connecting-ip 是空字串 → 改用下一個標頭（原本整個不限制）；IPv4 對應的 IPv6（::ffff:a.b.c.d）照單一位址算（原本全部變成 ::/64）
reset role;
insert into auth.users select ('c0000000-0000-0000-0000-00000000000' || i)::uuid from generate_series(1, 3) i;
insert into public.hidden_chars select 'cv' || i, ('c0000000-0000-0000-0000-00000000000' || i)::uuid from generate_series(1, 3) i;
-- 渡船空出三個位置（三次擲骰不管中不中都會算次數，不會遇到 busy）
update public.hidden_slots set status = 'free', uid = null, res_id = null, cid = null, char_name = null, held_until = null, progress = '{}', done_at = null where quest = 'ferry' and slot >= 3;
create temp view v8_day as select ((clock_timestamp() at time zone 'Asia/Taipei') - interval '5 hours')::date::text as d;
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set request.headers = '{"cf-connecting-ip": "", "x-real-ip": "198.51.100.200"}';
set test.uid = 'c0000000-0000-0000-0000-000000000001';
select '54 cf-connecting-ip 空字串', public.hidden_try('ferry', 'cv1', '空') ->> 'result' in ('win', 'lose');
set request.headers = '{"cf-connecting-ip": "::ffff:192.0.2.1"}';
set test.uid = 'c0000000-0000-0000-0000-000000000002';
select '55a IPv4 對應位址 1', public.hidden_try('ferry', 'cv2', '映一') ->> 'result' in ('win', 'lose');
set request.headers = '{"cf-connecting-ip": "::ffff:192.0.2.2"}';
set test.uid = 'c0000000-0000-0000-0000-000000000003';
select '55b IPv4 對應位址 2', public.hidden_try('ferry', 'cv3', '映二') ->> 'result' in ('win', 'lose');
reset role;
select '56 次數記在哪個位址',
  (select n from public.hidden_guest_rolls where quest = 'ferry' and ip_hash = md5((select d from v8_day) || '|198.51.100.200')),
  (select n from public.hidden_guest_rolls where quest = 'ferry' and ip_hash = md5((select d from v8_day) || '|::ffff:192.0.2.1')),
  (select n from public.hidden_guest_rolls where quest = 'ferry' and ip_hash = md5((select d from v8_day) || '|::ffff:192.0.2.2')),
  (select count(*) from public.hidden_guest_rolls where quest = 'ferry' and ip_hash = md5((select d from v8_day) || '|::/64'));

-- ===== v9（12-21 製作人定案）：訪客佔位對策 =====
--   一、每個任務的最後一個空位只給已綁 Google 的帳號：訪客擲中最後一個空位＝沒中（回應跟一般沒中相同、照樣寫擲骰紀錄、算次數）
--   二、同一個網路同一時間最多 1 個訪客保留名額：已有一個（任何任務、沒過期、保留的人還沒綁 Google）→ 其他訪客 lose（不寫擲骰紀錄、不算次數）
--   擲骰一律用 setseed 固定成「中」（t.win），看到 lose 就是被規則擋下。「已綁 Google」只看 auth.identities。
reset role;
insert into auth.users select ('d9000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid from generate_series(1, 12) i;
insert into auth.identities select ('d9000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid, 'google' from generate_series(1, 5) i;
insert into public.hidden_chars select 'v9c' || i, ('d9000000-0000-0000-0000-0000000000' || lpad(i::text, 2, '0'))::uuid from generate_series(1, 12) i;
update public.hidden_slots set status = 'free', uid = null, res_id = null, cid = null, char_name = null, held_until = null, progress = '{}', done_at = null, guest_net = null
  where quest in ('ferry', 'eighth', 'letter');
-- 渡船：第 1～4 個位置被 Google 帳號 01～04 保留中，只剩第 5 個空位
update public.hidden_slots set status = 'held', uid = ('d9000000-0000-0000-0000-0000000000' || lpad(slot::text, 2, '0'))::uuid, res_id = gen_random_uuid(), cid = 'v9c' || slot,
  char_name = '谷' || slot, held_until = clock_timestamp() + interval '1 hour' where quest = 'ferry' and slot <= 4;
create temp view v9_day as select ((clock_timestamp() at time zone 'Asia/Taipei') - interval '5 hours')::date::text as d;
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set request.headers = '{"cf-connecting-ip": "192.0.2.60"}';
set test.uid = 'd9000000-0000-0000-0000-000000000006';
do $$ begin perform setseed(current_setting('t.win')::float8); end $$;
select '57 訪客擲中渡船最後一個空位 → 當作沒中（回應跟一般沒中相同）', public.hidden_try('ferry', 'v9c6', '訪六')::text;
do $$ begin perform setseed(current_setting('t.win')::float8); end $$;
select '58 同一天再擲 → 今天已經擲過（沒中）', public.hidden_try('ferry', 'v9c6', '訪六') ->> 'result', public.hidden_try('ferry', 'v9c6', '訪六') ->> 'again';
reset role;
select '59 照一般沒中記紀錄、算次數，位置仍是空的', (select string_agg(result, ',') from public.hidden_rolls where uid = 'd9000000-0000-0000-0000-000000000006'),
  (select n from public.hidden_guest_rolls where quest = 'ferry' and ip_hash = md5((select d from v9_day) || '|192.0.2.60')),
  (select status from public.hidden_slots where quest = 'ferry' and slot = 5);
set role authenticated;
set test.jwt = '';
set request.headers = '{"cf-connecting-ip": "192.0.2.60"}';
set test.uid = 'd9000000-0000-0000-0000-000000000005';
do $$ begin perform setseed(current_setting('t.win')::float8); end $$;
select '60 Google 帳號擲中最後一個空位 → win', public.hidden_try('ferry', 'v9c5', '谷五') ->> 'result';
reset role;
-- 郵筒只有 1 個位置：訪客擲中也是沒中（投信條件直接放一筆 24 小時前的）
insert into public.hidden_letters (uid, cid, posted_at) values ('d9000000-0000-0000-0000-000000000007', 'v9c7', clock_timestamp() - interval '24 hours');
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set request.headers = '{"cf-connecting-ip": "192.0.2.70"}';
set test.uid = 'd9000000-0000-0000-0000-000000000007';
do $$ begin perform setseed(current_setting('t.win')::float8); end $$;
select '61 郵筒（全服唯一）訪客擲中 → 沒中', public.hidden_try('letter', 'v9c7', '訪七') ->> 'result';
-- 第八盞燈五個空位都在：訪客照常可以擲中
set request.headers = '{"cf-connecting-ip": "203.0.113.80"}';
set test.uid = 'd9000000-0000-0000-0000-000000000008';
do $$ begin perform setseed(current_setting('t.win')::float8); end $$;
select '62 還有兩個以上空位 → 訪客照常擲中', public.hidden_try('eighth', 'v9c8', '訪八') ->> 'result';
reset role;
select '61b 郵筒位置仍是空的', (select status from public.hidden_slots where quest = 'letter');
select '63 訪客保留記網路雜湊（不是原始位址，前端讀不到）', (select guest_net = md5('net|203.0.113.80') from public.hidden_slots where uid = 'd9000000-0000-0000-0000-000000000008'),
  has_column_privilege('authenticated', 'public.hidden_slots', 'guest_net', 'select'), has_column_privilege('anon', 'public.hidden_slots', 'guest_net', 'select');
-- 渡船再空出兩個位置（01、02 的保留放回），後面的「沒中」只會是網路規則擋下的
update public.hidden_slots set status = 'free', uid = null, res_id = null, cid = null, char_name = null, held_until = null, progress = '{}' where quest = 'ferry' and slot in (1, 2);
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set request.headers = '{"cf-connecting-ip": "203.0.113.80"}';
set test.uid = 'd9000000-0000-0000-0000-000000000009';
do $$ begin perform setseed(current_setting('t.win')::float8); end $$;
select '64 同一網路已有訪客保留中 → 別的任務也沒中（回應跟一般沒中相同）', public.hidden_try('ferry', 'v9c9', '訪九')::text;
set test.uid = 'd9000000-0000-0000-0000-000000000010';
do $$ begin perform setseed(current_setting('t.win')::float8); end $$;
select '65 同一網路、同一任務 → 沒中', public.hidden_try('eighth', 'v9c10', '訪十') ->> 'result';
reset role;
select '66 網路規則擋下的不寫擲骰紀錄、不算次數', (select count(*) from public.hidden_rolls where uid in ('d9000000-0000-0000-0000-000000000009', 'd9000000-0000-0000-0000-000000000010')),
  (select string_agg(quest || ':' || n, ',' order by quest) from public.hidden_guest_rolls where ip_hash = md5((select d from v9_day) || '|203.0.113.80'));
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set request.headers = '{"cf-connecting-ip": "198.51.100.81"}';
set test.uid = 'd9000000-0000-0000-0000-000000000010';
do $$ begin perform setseed(current_setting('t.win')::float8); end $$;
select '67 換一個網路（剛才被擋的訪客當天還能擲）→ 擲中', public.hidden_try('eighth', 'v9c10', '訪十') ->> 'result';
set request.headers = '{"cf-connecting-ip": "2001:db8:9:9::1"}';
set test.uid = 'd9000000-0000-0000-0000-000000000011';
do $$ begin perform setseed(current_setting('t.win')::float8); end $$;
select '68a IPv6 訪客擲中', public.hidden_try('ferry', 'v9c11', '訪十一') ->> 'result';
set request.headers = '{"cf-connecting-ip": "2001:db8:9:9:abcd::2"}';
set test.uid = 'd9000000-0000-0000-0000-000000000012';
do $$ begin perform setseed(current_setting('t.win')::float8); end $$;
select '68b 同一個 /64 的另一個訪客 → 沒中', public.hidden_try('eighth', 'v9c12', '訪十二') ->> 'result';
set test.jwt = '';
set request.headers = '{"cf-connecting-ip": "203.0.113.80"}';
set test.uid = 'd9000000-0000-0000-0000-000000000004';
do $$ begin perform setseed(current_setting('t.win')::float8); end $$;
select '69 Google 帳號不受網路規則（同一網路有訪客保留中）', public.hidden_try('eighth', 'v9c4', '谷四') ->> 'result';
reset role;
-- 保留的訪客綁了 Google（身分表有 Google）→ 不再算「訪客保留」；保留過期也不算（71 先跑：渡船過期的保留還沒被放回，確認是「過期不算」而不是「已放回」）
insert into auth.identities values ('d9000000-0000-0000-0000-000000000008', 'google');
update public.hidden_slots set held_until = clock_timestamp() - interval '1 minute' where uid = 'd9000000-0000-0000-0000-000000000011';
set role authenticated;
set test.jwt = '{"is_anonymous": true}';
set request.headers = '{"cf-connecting-ip": "2001:db8:9:9::7"}';
set test.uid = 'd9000000-0000-0000-0000-000000000012';
do $$ begin perform setseed(current_setting('t.win')::float8); end $$;
select '71 同一網路的訪客保留已過期 → 照常擲中', public.hidden_try('eighth', 'v9c12', '訪十二') ->> 'result';
set request.headers = '{"cf-connecting-ip": "203.0.113.80"}';
set test.uid = 'd9000000-0000-0000-0000-000000000009';
do $$ begin perform setseed(current_setting('t.win')::float8); end $$;
select '70 同一網路保留的訪客已綁 Google → 照常擲中', public.hidden_try('ferry', 'v9c9', '訪九') ->> 'result';
reset role;
select '72 目前的訪客保留（每個網路最多一個）', (select string_agg(guest_net, ',' order by guest_net) is not null and count(*) = count(distinct guest_net) from public.hidden_slots where status = 'held' and guest_net is not null
  and held_until > clock_timestamp() and not exists (select 1 from auth.identities i where i.user_id = uid and i.provider = 'google'));

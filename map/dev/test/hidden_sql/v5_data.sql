-- v5 時代的資料（裝好 v5 後、升級 v6 前放進去；run.sh 呼叫）
\set ON_ERROR_STOP 1
-- v5 時代的資料：u1 的 oldB 完成渡船（有發獎紀錄）；u2 的 oldL 投信；u2 的 oldR 擲過骰；dup 先出現在 u1 的保留（較早）、後出現在 u2 的投信
update public.hidden_slots set status = 'done', uid = '11111111-1111-1111-1111-111111111111', res_id = 'cccccccc-0000-0000-0000-000000000003', cid = 'oldB', char_name = '老乙', done_at = now() - interval '3 days' where quest = 'ferry' and slot = 1;
insert into public.hidden_rewards (quest, slot, uid, res_id, cid, created_at) values ('ferry', 1, '11111111-1111-1111-1111-111111111111', 'cccccccc-0000-0000-0000-000000000003', 'oldB', now() - interval '3 days');
insert into public.hidden_letters (uid, cid, posted_at) values ('22222222-2222-2222-2222-222222222222', 'oldL', now() - interval '1 day');
insert into public.hidden_rolls (uid, quest, day, result, cid) values ('22222222-2222-2222-2222-222222222222', 'eighth', current_date, 'lose', 'oldR');
update public.hidden_slots set status = 'held', uid = '11111111-1111-1111-1111-111111111111', res_id = 'dddddddd-0000-0000-0000-000000000004', cid = 'dup', char_name = '甲', held_until = now() + interval '40 hours' where quest = 'eighth' and slot = 1;
insert into public.hidden_rolls (uid, quest, day, result, cid) values ('22222222-2222-2222-2222-222222222222', 'letter', current_date, 'lose', 'dup');

-- v5 → v6 升級後的檢查（run.sh 呼叫）
\set ON_ERROR_STOP 1
set role authenticated;
set test.uid = '11111111-1111-1111-1111-111111111111';
select 'A 升級後 u1 的 oldB 補送領獎記號', public.hidden_reward_ack('ferry', 'cccccccc-0000-0000-0000-000000000003', 'cosmetic', 'oldB') ->> 'result';
select 'B 升級後 u1 的 dup 保留中送進度', public.hidden_progress('eighth', 'dddddddd-0000-0000-0000-000000000004', 0, 'dup') ->> 'result';
set test.uid = '22222222-2222-2222-2222-222222222222';
select 'C u2 想綁 dup（已被 u1 先綁）', public.hidden_bind_char('dup') ->> 'result';
select 'D u2 的 oldL 綁定照舊', public.hidden_bind_char('oldL') ->> 'result';
reset role;
set role anon;
select 'E 公開查詢', public.hidden_titles(array['oldB', 'dup', 'oldL'])::text;

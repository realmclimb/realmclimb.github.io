-- 只在專用專案停服、停止註冊後整份執行。相同筆數但內容變動也拒絕。
begin;
set local lock_timeout='5s';
set local search_path=pg_catalog;
lock table rc_before20.inventory in access exclusive mode;
do $$
declare x record; b text; n bigint; different boolean;
begin
 if (select count(*) from rc_before20.inventory)<>17 or exists(select from rc_before20.inventory where cleared)
 then raise exception '備份不完整或已經執行過'; end if;
 for x in select * from rc_before20.inventory order by ord loop
  if (to_regclass(x.rel) is null)<>(x.n is null) then raise exception '安裝狀態改變 %',x.rel; end if;
  if x.n is null then continue; end if;
  b:=split_part(x.rel,'.',2);
  execute format('lock table %s,rc_before20.%I in access exclusive mode',x.rel,b);
  execute format('select count(*) from rc_before20.%I',b) into n;
  if n<>x.n then raise exception '備份筆數不符 %',x.rel; end if;
  execute format('select count(*) from %s',x.rel) into n;
  if n<>x.n then raise exception '來源筆數不符 %',x.rel; end if;
  execute format('select exists(select to_jsonb(t) from %s t except all select to_jsonb(t) from rc_before20.%I t)',x.rel,b) into different;
  if different then raise exception '內容有變動 %',x.rel; end if;
 end loop;
 if not (select relrowsecurity from pg_class where oid='public.players'::regclass) then
  raise exception '存檔表尚未開啟資料列保護';
 end if;
 if to_regclass('public.hidden_slots') is not null then
  if (select count(*) from public.hidden_slots)<>11 or exists(
    select from public.hidden_slots where quest not in ('letter','ferry','eighth')
    or slot not between 1 and (case when quest='letter' then 1 else 5 end))
  then raise exception '隱藏名額與預設值不符'; end if;
 end if;
 -- 禁止未列入清單的遊戲或其他專案資料被連帶清除。登入工作階段不還原。
 if exists(select from pg_constraint c join pg_class t on t.oid=c.conrelid
    where c.contype='f' and c.confrelid in (select to_regclass(rel) from rc_before20.inventory)
    and c.confdeltype in ('c','n','d')
    and c.conrelid not in (select to_regclass(rel) from rc_before20.inventory i where i.n is not null)
    and not (t.relnamespace='auth'::regnamespace and t.relname in
      ('sessions','refresh_tokens','one_time_tokens','mfa_factors','oauth_consents','oauth_authorizations','flow_state')))
 or exists(select from pg_class t where t.relnamespace='public'::regnamespace and t.relkind in ('r','p')
    and t.relname ~ '^(hidden_|social_)' and not exists(select from rc_before20.inventory where rel='public.'||t.relname))
 then raise exception '有未核對的相依表，停止'; end if;
 for x in select * from rc_before20.inventory i where i.n is not null order by ord loop
  execute format('delete from %s',x.rel);
  execute format('select count(*) from %s',x.rel) into n;
  if n<>0 then raise exception '清除不完整 %',x.rel; end if;
 end loop;
 if to_regclass('public.hidden_slots') is not null then
  insert into public.hidden_slots(quest,slot) select quest,slot from rc_before20.hidden_slots;
 end if;
 update rc_before20.inventory set cleared=true;
end $$;

-- 保留原函式與權限供還原。原子版本比較繼續由原函式執行。
create schema rc_save20;
revoke all on schema rc_save20 from public,anon,authenticated,service_role;
alter function public.player_save_v(jsonb,text,bigint,bigint,text) set schema rc_save20;
alter function public.player_set(jsonb) set schema rc_save20;
alter function public.player_update(jsonb) set schema rc_save20;
create function public.player_save_v(p_patch jsonb,p_key text,p_sv bigint,p_base bigint,p_dev text)
returns jsonb language plpgsql security definer set search_path=pg_catalog as $$
begin
 if auth.uid() is null or not exists(select from auth.users where id=auth.uid())
 or p_patch->'generation' is distinct from '20'::jsonb or p_key is distinct from 'map1'
 or (p_patch ? 'map1' and p_patch#>'{map1,generation}' is distinct from '20'::jsonb)
 or (p_patch ? 'map1pos' and p_patch#>'{map1pos,generation}' is distinct from '20'::jsonb)
 or (p_patch - array['generation','map1','map1pos'])<>'{}'::jsonb
 then raise exception '存檔世代不同，請重新整理。'; end if;
 return rc_save20.player_save_v(p_patch,p_key,p_sv,p_base,p_dev);
end $$;
-- 萬獸原野與登界共用 players。只允許前者 register / snapshot 的頂層欄位。
-- 回傳可替換的欄位，讓 set 在同一個 upsert 內保留登界世代、角色、位置。
create function rc_save20.field_keys(payload jsonb) returns text[]
language plpgsql set search_path=pg_catalog as $$
declare keys constant text[] := array[
 'uid','created','v','xv','name','look','lv','exp','stats','pts','gold','inv',
 'kills','deaths','ex','ex2','ex3','bag','qs','ld','sk','sl','gift','gq','kc',
 'tr7','h6','b7','m7','pk','x8','updated'];
begin
 if auth.uid() is null or not exists(select from auth.users where id=auth.uid())
 or jsonb_typeof(payload) is distinct from 'object' or payload='{}'::jsonb
 then raise exception '存檔世代不同，請重新整理。'; end if;
 if (payload - keys)<>'{}'::jsonb then raise exception '存檔世代不同，請重新整理。'; end if;
 return keys;
end $$;
revoke all on function rc_save20.field_keys(jsonb) from public,anon,authenticated,service_role;
create function public.player_set(p_data jsonb) returns void
language plpgsql security definer set search_path=pg_catalog as $$
declare keys text[] := rc_save20.field_keys(p_data);
begin
 insert into public.players as p(user_id,data) values(auth.uid(),p_data)
 on conflict(user_id) do update set data=(p.data - keys) || excluded.data;
end $$;
create function public.player_update(p_patch jsonb) returns void
language plpgsql security definer set search_path=pg_catalog as $$
begin
 perform rc_save20.field_keys(p_patch);
 perform rc_save20.player_update(p_patch);
end $$;
revoke all on function public.player_save_v(jsonb,text,bigint,bigint,text),public.player_set(jsonb),public.player_update(jsonb) from public,anon;
grant execute on function public.player_save_v(jsonb,text,bigint,bigint,text),public.player_set(jsonb),public.player_update(jsonb) to authenticated;
create policy generation20_insert on public.players as restrictive for insert to authenticated with check(false);
create policy generation20_update on public.players as restrictive for update to authenticated using(false);
notify pgrst,'reload schema';
commit;
-- 只讀，未安裝的選用表回傳空值。
with targets(rel) as (
 values ('public.players'),('public.names'),('public.serials'),
 ('public.hidden_rewards'),('public.hidden_rolls'),('public.hidden_letters'),
 ('public.hidden_chars'),('public.hidden_guest_rolls'),('public.hidden_slots'),
 ('public.direct_messages'),('public.friendships'),('public.social_blocks'),
 ('public.social_limits'),('public.social_profiles'),('public.character_names'),('auth.identities'),('auth.users')
)
select rel,case when to_regclass(rel) is not null then
 (xpath('/row/n/text()',query_to_xml(format('select count(*) n from %s',rel),false,true,'')))[1]::text::bigint end as rows
from targets order by rel;

-- 僅供尚未重新開放的空站回退。保留備份，不恢復已失效的登入工作階段。
begin;
set local lock_timeout='5s';
set local search_path=pg_catalog;
lock table rc_before20.inventory in access exclusive mode;
do $$
declare x record; b text; cols text; n bigint; different boolean;
begin
 if (select count(*) from rc_before20.inventory where cleared)<>17 then raise exception '不是待還原狀態'; end if;
 for x in select * from rc_before20.inventory order by ord loop
  if (to_regclass(x.rel) is null)<>(x.n is null) then raise exception '安裝狀態改變'; end if;
  if x.n is null then continue; end if;
  execute format('lock table %s,rc_before20.%I in access exclusive mode',x.rel,split_part(x.rel,'.',2));
  if x.rel='public.hidden_slots' then
   if exists(select from public.hidden_slots where status<>'free' or uid is not null or cid is not null
      or res_id is not null or char_name is not null or held_until is not null or done_at is not null or progress<>'{}')
   then raise exception '已有新進度'; end if;
   delete from public.hidden_slots;
  else
   execute format('select count(*) from %s',x.rel) into n;
   if n<>0 then raise exception '已有新資料，停止還原 %',x.rel; end if;
  end if;
 end loop;
 alter table public.players disable trigger players_touch;
 for x in select * from rc_before20.inventory i where i.n is not null order by ord desc loop
  b:=split_part(x.rel,'.',2);
  select string_agg(quote_ident(attname),',' order by attnum) into cols from pg_attribute
   where attrelid=to_regclass(x.rel) and attnum>0 and not attisdropped and attgenerated='';
  execute format('insert into %s(%s) overriding system value select %s from rc_before20.%I',x.rel,cols,cols,b);
  get diagnostics n=row_count;
  if n<>x.n then raise exception '還原筆數不符 %',x.rel; end if;
  execute format('select exists(select to_jsonb(t) from rc_before20.%I t except all select to_jsonb(t) from %s t)',b,x.rel) into different;
  if different then raise exception '還原內容不符 %',x.rel; end if;
 end loop;
 alter table public.players enable trigger players_touch;
 update rc_before20.inventory set cleared=false;
end $$;
drop policy generation20_insert on public.players;
drop policy generation20_update on public.players;
drop function public.player_save_v(jsonb,text,bigint,bigint,text),public.player_set(jsonb),public.player_update(jsonb);
alter function rc_save20.player_save_v(jsonb,text,bigint,bigint,text) set schema public;
alter function rc_save20.player_set(jsonb) set schema public;
alter function rc_save20.player_update(jsonb) set schema public;
drop function rc_save20.field_keys(jsonb);
drop schema rc_save20;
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

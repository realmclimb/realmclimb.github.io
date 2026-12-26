-- 維護中執行。已存在就中止，絕不覆蓋。
begin;
set local lock_timeout='5s';
set local search_path=pg_catalog;
create schema rc_before20;
revoke all on schema rc_before20 from public,anon,authenticated,service_role;
create table rc_before20.inventory (
 ord int primary key, rel text unique not null, n bigint, cleared boolean not null default false
);
do $$
declare
 names text[]:=array['public.players','public.names','public.serials',
 'public.hidden_rewards','public.hidden_rolls','public.hidden_letters',
 'public.hidden_chars','public.hidden_guest_rolls','public.hidden_slots',
 'public.direct_messages','public.friendships','public.social_blocks',
 'public.social_limits','public.social_profiles','public.character_names','auth.identities','auth.users'];
 r text; b text; total bigint; i int:=0;
begin
 foreach r in array names loop
  i:=i+1;
  if to_regclass(r) is not null then
   execute format('lock table %s in share mode',r);
  elsif r in ('public.players','public.names','public.serials','auth.users','auth.identities') then
   raise exception '缺少必要表 %',r;
  end if;
 end loop;
 i:=0;
 foreach r in array names loop
  i:=i+1;
  total:=null;
  if to_regclass(r) is not null then
   b:=split_part(r,'.',2);
   execute format('create table rc_before20.%I as select * from %s',b,r);
   get diagnostics total=row_count;
  end if;
  insert into rc_before20.inventory(ord,rel,n) values(i,r,total);
 end loop;
end $$;
revoke all on all tables in schema rc_before20 from public,anon,authenticated,service_role;
commit;
select rel,n as backed_up from rc_before20.inventory order by rel;

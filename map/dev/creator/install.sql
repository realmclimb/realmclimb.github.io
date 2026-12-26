-- 角色名字：重名檢查與登記。規則和 map/dev/game/name_rules.mjs 一致，要一起改。
begin;
create table public.character_names (
 uid uuid primary key references auth.users on delete cascade,
 name text not null,
 key text not null unique,
 -- 訪客很久沒回來就讓出名字；每次開頁登記時更新，一天最多寫一次。
 seen timestamptz not null default now()
);
create table public.reserved_names (
 key text primary key,
 -- true＝名字裡有這些字就不行；false＝整個名字一樣才不行。
 anywhere boolean not null
);
insert into public.reserved_names(key,anywhere)
 select unnest(array['登界','管理員','客服','官方','系統','admin','realmclimb']),true
 union all select unnest(array['伊蓮','露米','蓋文','凱爾','莫德','莫德婆婆','博特','布洛克','蜜拉','錫德','老錫德','歐黛','埃德蒙','卡斯帕','瑟琳','gm']),false;
alter table public.character_names enable row level security;
alter table public.reserved_names enable row level security;
revoke all on public.character_names, public.reserved_names from public,anon,authenticated,service_role;

-- 比對用的寫法：全形半形、大小寫、間隔號視為同一個名字。
create function public.name_key(n text) returns text
language sql immutable set search_path=pg_catalog as $$ select replace(lower(normalize(n,NFKC)),'・','') $$;

-- null＝字面上可以用。
create function public.name_reason(n text) returns text
language sql stable set search_path=pg_catalog as $$
 select case
  when n is null or char_length(n) not between 2 and 12 then 'bad'
  when n !~ '^[\u3005\u3007\u3400-\u4DBF\u4E00-\u9FFF\U00020000-\U0003FFFFA-Za-z0-9・]+$' then 'bad'
  when public.name_key(n) !~ '[^0-9]' then 'bad'
  when exists(select from public.reserved_names r where case when r.anywhere then strpos(public.name_key(n),r.key)>0 else public.name_key(n)=r.key end) then 'reserved'
 end
$$;

-- 這個名字現在是不是別人的。訪客 60 天沒開過遊戲就不算。
create function public.name_owned(n text, me uuid) returns boolean
language sql stable set search_path=pg_catalog as $$
 select exists(select from public.character_names c join auth.users u on u.id=c.uid
  where c.key=public.name_key(n) and c.uid<>me and not (coalesce(u.is_anonymous,false) and c.seen<now()-interval '60 days'))
$$;

create function public.name_free(p_more text[], me uuid) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select coalesce(jsonb_agg(x order by i),'[]') from unnest(p_more[1:4]) with ordinality t(x,i)
  where public.name_reason(x) is null and not public.name_owned(x,me)
$$;

create function public.name_check(p_name text, p_more text[] default '{}') returns jsonb
language plpgsql stable security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); n text:=btrim(normalize(left(p_name,64),NFKC)); why text;
begin
 if me is null then raise exception 'unauthenticated' using errcode='28000'; end if;
 why:=public.name_reason(n);
 if why is not null then return jsonb_build_object('state',why); end if;
 if public.name_owned(n,me) then return jsonb_build_object('state','taken','free',public.name_free(p_more,me)); end if;
 return jsonb_build_object('state','free');
end $$;

-- 一個帳號一個名字：再登記別的，原本的就讓出來。
create function public.name_claim(p_name text, p_more text[] default '{}') returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare me uuid:=auth.uid(); n text:=btrim(normalize(left(p_name,64),NFKC)); why text;
begin
 if me is null then raise exception 'unauthenticated' using errcode='28000'; end if;
 why:=public.name_reason(n);
 if why is not null then return jsonb_build_object('state',why); end if;
 -- 最常見的情況：開頁時名字沒變，今天也登記過，不寫任何東西。
 if exists(select from public.character_names where uid=me and name=n and seen>now()-interval '1 day') then return jsonb_build_object('state','free'); end if;
 if public.name_owned(n,me) then return jsonb_build_object('state','taken','free',public.name_free(p_more,me)); end if;
 delete from public.character_names where key=public.name_key(n) and uid<>me;
 insert into public.character_names(uid,name,key) values(me,n,public.name_key(n))
  on conflict(uid) do update set name=excluded.name,key=excluded.key,seen=now();
 return jsonb_build_object('state','free');
exception when unique_violation then
 -- 兩個人同一刻按下建立，後到的那一個。
 return jsonb_build_object('state','taken','free',public.name_free(p_more,me));
end $$;

revoke all on function public.name_key(text),public.name_reason(text),public.name_owned(text,uuid),public.name_free(text[],uuid),public.name_check(text,text[]),public.name_claim(text,text[]) from public,anon,authenticated,service_role;
grant execute on function public.name_check(text,text[]),public.name_claim(text,text[]) to authenticated;
commit;

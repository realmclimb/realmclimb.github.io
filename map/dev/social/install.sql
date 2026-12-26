begin;
create table public.social_profiles (
 uid uuid primary key references auth.users on delete cascade,
 handle uuid unique not null default gen_random_uuid(),
 code text unique not null default upper(left(replace(gen_random_uuid()::text,'-',''),12)),
 -- Self-declared, like presence. Shown to friends and to whoever receives a request.
 name text check(char_length(name) between 1 and 16),
 lv integer check(lv between 1 and 999),
 look text check(char_length(look)<=2000)
);
create table public.friendships (
 id uuid unique not null default gen_random_uuid(),
 sender uuid not null references public.social_profiles on delete cascade,
 recipient uuid not null references public.social_profiles on delete cascade,
 status text not null check(status in ('pending','accepted','declined')),
 changed timestamptz not null default now(), check(sender<>recipient)
);
create unique index friendship_pair on public.friendships(least(sender,recipient),greatest(sender,recipient));
create index on public.friendships(sender,status);
create index on public.friendships(recipient,status);
create table public.social_blocks (
 owner_id uuid references public.social_profiles on delete cascade,
 target uuid references public.social_profiles on delete cascade,
 primary key(owner_id,target), check(owner_id<>target)
);
create table public.direct_messages (
 thread uuid not null references public.friendships(id) on delete cascade,
 id bigint generated always as identity primary key,
 sender uuid not null references public.social_profiles on delete cascade,
 recipient uuid not null references public.social_profiles on delete cascade,
 body text not null check(char_length(body) between 1 and 120),
 sent timestamptz not null default now(), seen boolean not null default false
);
create index on public.direct_messages(thread,id);
create table public.social_limits (
 actor uuid references public.social_profiles on delete cascade, nonce uuid,
 kind text not null, revoked_peer uuid, notice_peer uuid, notify_peer boolean not null default false,
 delivered boolean not null default false, at_time timestamptz not null default now(), primary key(actor,nonce)
);
create index on public.social_limits(actor,kind,at_time);
create index on public.social_limits(at_time);
do $$
declare t text;
begin
 foreach t in array array['social_profiles','friendships','social_blocks','direct_messages','social_limits'] loop
  execute format('alter table public.%I enable row level security',t);
  execute format('revoke all on public.%I from public, anon, authenticated, service_role',t);
 end loop;
end $$;
revoke all on sequence public.direct_messages_id_seq from public,anon,authenticated,service_role;

create index on public.friendships(changed) where status<>'accepted';
create index on public.social_limits(actor,revoked_peer,at_time desc) where revoked_peer is not null;

-- One contact as seen by one side. Not callable by any client role. The sender of an
-- unanswered request learns nothing about the recipient. face only tells when look changed.
create function public.social_contact(f public.friendships, viewer uuid) returns jsonb
language sql stable set search_path=pg_catalog as $$
 select jsonb_build_object('id',f.id,'handle',o.handle,
   'status',case when f.status='accepted' then 'friend' when f.sender=viewer then 'outgoing' else 'incoming' end,
   'changed',f.changed,'unread',(select count(*) from public.direct_messages where thread=f.id and recipient=viewer and not seen))
  || case when f.status='accepted' or f.recipient=viewer
   then jsonb_build_object('name',o.name,'lv',o.lv,'face',left(md5(o.look),8)) else '{}' end
 from public.social_profiles o where o.uid=case when f.sender=viewer then f.recipient else f.sender end
$$;
revoke all on function public.social_contact(public.friendships,uuid) from public,anon,authenticated,service_role;

-- Only the relay may translate verified JWT subjects into private routing data.
create function public.social_route(actor uuid, targets uuid[], nearby uuid default null) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
begin
 -- Private room cache, bounded by the friend cap. Never return this to a client.
 if targets is null then
  return (select coalesce(jsonb_object_agg(p.uid,p.handle),'{}') || jsonb_build_object(actor,(select handle from public.social_profiles where uid=actor))
    from public.friendships f join public.social_profiles p
      on p.uid=case when f.sender=actor then f.recipient else f.sender end
    where actor in(f.sender,f.recipient) and f.status='accepted'
      and not exists(select from public.social_blocks where
        (owner_id=actor and target=p.uid) or (owner_id=p.uid and target=actor)));
 end if;
 -- A verified target on an older client may never have opened social state.
 if nearby is not null and nearby<>actor and nearby=any(targets) then
  insert into public.social_profiles(uid) select id from auth.users where id=nearby on conflict(uid) do nothing;
 end if;
 return (
 select coalesce(jsonb_object_agg(u, jsonb_build_object(
   'handle',p.handle,'code',case when u=nearby then p.code end,
   'revoked',coalesce((select floor(extract(epoch from max(at_time))*1000)::bigint
      from public.social_limits l where (l.actor=social_route.actor and l.revoked_peer=u) or (l.actor=u and l.revoked_peer=social_route.actor)),0),
   'allowed',not exists(select from public.social_blocks where
      (owner_id=actor and target=u) or (owner_id=u and target=actor)),
   'friend',exists(select from public.friendships where status='accepted' and
      ((sender=actor and recipient=u) or (sender=u and recipient=actor))))),'{}')
 from unnest(targets) u left join public.social_profiles p on p.uid=u
 where u<>actor);
end $$;
revoke all on function public.social_route(uuid,uuid[],uuid) from public,anon,authenticated;
grant execute on function public.social_route(uuid,uuid[],uuid) to service_role;

-- Only a successful, committed mutation can wake the other account. Consume its
-- existing replay record once; neither the recipient nor a status comes from WS.
create function public.social_notice(actor uuid,event_id uuid) returns jsonb
language plpgsql security definer set search_path=pg_catalog as $$
declare
 dest uuid; action text; tell boolean; f public.friendships;
 h1 uuid; h2 uuid; present boolean; pair jsonb;
begin
 update public.social_limits l set delivered=true
 where l.actor=social_notice.actor and l.nonce=event_id and not l.delivered
   and l.notice_peer is not null and l.at_time>now()-interval '5 minutes'
 returning l.notice_peer,l.kind,l.notify_peer into dest,action,tell;
 if not found then return null; end if;
 select handle into h1 from public.social_profiles where uid=actor;
 select handle into h2 from public.social_profiles where uid=dest;
 if h1 is null or h2 is null then return null; end if;
 select * into f from public.friendships where
   ((sender=actor and recipient=dest) or (sender=dest and recipient=actor))
   and (status='accepted' or status='pending' and changed>now()-interval '7 days')
   and not exists(select from public.social_blocks where
     (owner_id=actor and target=dest) or (owner_id=dest and target=actor));
 present:=found;
 select jsonb_agg(jsonb_build_object('handle',h,'contact',
    case when present then public.social_contact(f,u) end)
      order by i) into pair from (values(1,actor,h2),(2,dest,h1)) v(i,u,h);
 return jsonb_build_object('target',dest,'pair',pair,'notify',tell,
   'withdraw',action='block','blocked',exists(select from public.social_blocks where owner_id=actor and target=dest));
end $$;
revoke all on function public.social_notice(uuid,uuid) from public,anon,authenticated;
grant execute on function public.social_notice(uuid,uuid) to service_role;

create function public.social(p jsonb) returns jsonb language plpgsql security definer
 set search_path=pg_catalog set rc.dm_stop='190000' as $$
declare
 me uuid:=auth.uid(); op text:=p->>'op'; other_id uuid; edge public.friendships;
 linked boolean; card jsonb; msg text; result jsonb; n uuid; stamp timestamptz;
 denied constant jsonb:='{"ok":false,"reason":"unavailable"}';
 limited constant jsonb:='{"ok":false,"reason":"limit"}';
 success constant jsonb:='{"ok":true}';
begin
 if me is null or op is null or op not in ('state','add','accept','decline','remove','block','unblock','send','history','read','invite','card','looks') then return denied; end if;
 select exists(select from auth.identities where user_id=me and provider='google') into linked;
 -- No background scheduler. A small indexed sweep also covers abandoned accounts.
 delete from public.social_limits where ctid in
   (select ctid from public.social_limits where at_time<=now()-interval '24 hours' order by at_time limit 128 for update skip locked);
 delete from public.friendships where id in
   (select id from public.friendships where status<>'accepted' and
    ((status='pending' and changed<=now()-interval '7 days') or (status='declined' and changed<=now()-interval '24 hours'))
    order by changed limit 128 for update skip locked);
 if op in ('state','card') then
  insert into public.social_profiles(uid) values(me) on conflict(uid) do nothing;
  if linked and jsonb_typeof(p->'card')='object' then
   card:=p->'card';
   update public.social_profiles s set name=v.name,lv=v.lv,look=v.look from (select
     nullif(left(btrim(regexp_replace(card->>'name',E'[\u0001-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u2069\ufeff]','','g')),16),'') as name,
     case when card->>'lv' ~ '^[1-9][0-9]{0,2}$' then (card->>'lv')::int end as lv,
     case when card->>'look' ~ '^[A-Za-z0-9+/=]+$' and char_length(card->>'look')<=2000 then card->>'look' end as look) v
   where s.uid=me and (s.name,s.lv,s.look) is distinct from (v.name,v.lv,v.look);
  end if;
  if op='card' then return success; end if;
  select jsonb_build_object('ok',true,'linked',linked,'code',case when linked then code end,
   'blocked',coalesce((select jsonb_agg(b.handle) from public.social_blocks x join public.social_profiles b on b.uid=x.target where x.owner_id=me),'[]'),
   'contacts',coalesce((select jsonb_agg(public.social_contact(f,me)) from public.friendships f
    where me in(f.sender,f.recipient) and (f.status='accepted' or f.status='pending' and f.changed>now()-interval '7 days')),'[]'))
  into result from public.social_profiles where uid=me;
  return result;
 end if;
 -- Same audience as the name in social_contact. Clients ask only for a face they have not cached.
 if op='looks' then
  if jsonb_typeof(p->'handles') is distinct from 'array' or jsonb_array_length(p->'handles')>50 then return denied; end if;
  return jsonb_build_object('ok',true,'looks',(select coalesce(jsonb_object_agg(o.handle,o.look),'{}')
   from public.friendships f join public.social_profiles o on o.uid=case when f.sender=me then f.recipient else f.sender end
   where me in(f.sender,f.recipient) and o.look is not null and p->'handles' ? o.handle::text
    and (f.status='accepted' or f.recipient=me and f.status='pending' and f.changed>now()-interval '7 days')));
 end if;
 if not linked and op in ('add','accept','send','history','read') then return denied; end if;
 -- Lock both profiles in UUID order before checking either person's quota or relationship.
 if op='add' then
  select uid into other_id from public.social_profiles where code=upper(trim(p->>'code'));
 else
  select uid into other_id from public.social_profiles where handle=(p->>'handle')::uuid;
 end if;
 if other_id=me then return denied; end if;
 perform 1 from public.social_profiles where uid in(me,other_id) order by uid for update;
 if not exists(select from public.social_profiles where uid=me) then return denied; end if;
 if op not in ('history','read','invite') then
  n:=(p->>'nonce')::uuid; stamp:=to_timestamp((p->>'ts')::bigint/1000.0);
  if n is null or stamp is null or abs(extract(epoch from (now()-stamp)))>300 then return denied; end if;
  if exists(select from public.social_limits where actor=me and nonce=n) then return denied; end if;
  if op in ('add','send') and exists(
   select from public.social_limits where actor=me and kind=op and at_time>now()-interval '24 hours'
   having count(*)>=case op when 'add' then 20 else 100 end or
          count(*) filter(where at_time>now()-interval '1 minute')>=case op when 'add' then 3 else 12 end
  ) then return limited; end if;
  if op in ('add','send') then
   insert into public.social_limits(actor,nonce,kind) values(me,n,op);
  end if;
 end if;
 if other_id is null then return denied; end if;
 select * into edge from public.friendships where (sender=me and recipient=other_id) or (recipient=me and sender=other_id);
 if op='block' or op='unblock' then
  if op='block' then
   if exists(select from public.social_blocks where owner_id=me and target=other_id) then return success; end if;
   insert into public.social_blocks values(me,other_id) on conflict do nothing;
   delete from public.friendships where id=edge.id and status<>'declined';
  else
   delete from public.social_blocks where owner_id=me and target=other_id;
   if not found then return denied; end if;
  end if;
 elsif exists(select from public.social_blocks where (owner_id=me and target=other_id) or (target=me and owner_id=other_id)) then return denied;
 elsif op='add' then
  if not exists(select from auth.identities where user_id=other_id and provider='google') then return denied; end if;
  if edge.status='declined' and edge.changed<=now()-interval '24 hours' or edge.status='pending' and edge.changed<=now()-interval '7 days' then
   delete from public.friendships where id=edge.id;
  elsif edge.id is not null then return denied; end if;
  if exists(select from unnest(array[me,other_id]) a where
    (select count(*) from public.friendships where a in(sender,recipient) and status='accepted')>=50) then return limited; end if;
  insert into public.friendships(sender,recipient,status) values(me,other_id,'pending');
 elsif op in ('accept','decline','remove') then
  if edge.id is null or edge.id is distinct from (p->>'id')::uuid then return denied; end if;
  if op='remove' and edge.status='accepted' then delete from public.friendships where id=edge.id;
  elsif edge.recipient=me and edge.status='pending' and edge.changed>now()-interval '7 days' then
   if op='accept' then
    if not exists(select from auth.identities where user_id=other_id and provider='google') then return denied; end if;
    if exists(select from unnest(array[me,other_id]) a where
     (select count(*) from public.friendships where a in(sender,recipient) and status='accepted')>=50) then return limited; end if;
   end if;
   update public.friendships set status=case op when 'accept' then 'accepted' else 'declined' end,changed=now() where id=edge.id;
  else return denied; end if;
 elsif edge.status is distinct from 'accepted' then return denied;
 elsif op='invite' then return success;
 elsif op='send' then
  msg:=p->>'body';
  if jsonb_typeof(p->'body') is distinct from 'string' or char_length(msg)>120 or msg!~'[^[:space:]]'
   or not exists(select from auth.identities where user_id=other_id and provider='google') then return denied; end if;
  -- Both profile locks are already held. Only growing a thread needs a global slot.
  if (select count(*) from public.direct_messages where thread=edge.id)<50 then
   perform pg_advisory_xact_lock(20770,1);
   if (select count(*) from public.direct_messages)>=current_setting('rc.dm_stop')::int then
    return '{"ok":false,"reason":"capacity"}';
   end if;
  end if;
  insert into public.direct_messages(thread,sender,recipient,body) values(edge.id,me,other_id,msg);
  delete from public.direct_messages where id in
   (select id from public.direct_messages where thread=edge.id order by id desc offset 50);
 elsif op='history' then
  select jsonb_build_object('ok',true,'messages',coalesce(jsonb_agg(row_to_json(d) order by d.seq),'[]')) into result
  from (select id as seq,sender=me as mine,body,sent,seen from public.direct_messages
   where thread=edge.id and id<coalesce((p->>'before')::bigint,9223372036854775807)
   order by id desc limit 50)d;
  return result;
 elsif op='read' then
  update public.direct_messages set seen=true where thread=edge.id and recipient=me and not seen and id<=(p->>'through')::bigint;
  return jsonb_build_object('ok',true,'unread',(select count(*) from public.direct_messages where thread=edge.id and recipient=me and not seen));
 else return denied; end if;
 if op not in ('add','send') then insert into public.social_limits(actor,nonce,kind,revoked_peer,at_time) values(me,n,op,case when op in ('block','unblock') then other_id end,clock_timestamp()); end if;
 update public.social_limits l set notice_peer=other_id,
   notify_peer=op in ('add','accept','remove','decline','send') or
     (op='block' and coalesce(edge.status in ('accepted','pending'),false))
 where l.actor=me and l.nonce=n;
 return success;
exception when data_exception then return denied;
end $$;
revoke all on function public.social(jsonb) from public,anon,service_role;
grant execute on function public.social(jsonb) to authenticated;
commit;

begin;
drop function if exists public.social(jsonb),public.social_notice(uuid,uuid),public.social_route(uuid,uuid[],uuid),public.social_contact(public.friendships,uuid);
drop table if exists public.direct_messages,public.social_limits,public.friendships,public.social_blocks,public.social_profiles;
commit;

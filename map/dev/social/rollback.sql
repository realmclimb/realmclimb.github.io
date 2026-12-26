begin;
do $$ begin
 if exists(select from pg_extension where extname='pg_cron') then
  perform cron.unschedule(jobid) from cron.job where jobname='rc_social_gc' and username=current_user;
 end if;
end $$;
drop function if exists public.social(jsonb),public.social_route(uuid,uuid[],uuid),public.social_cleanup();
drop table if exists public.direct_messages,public.social_limits,public.friendships,public.social_blocks,public.social_profiles;
commit;

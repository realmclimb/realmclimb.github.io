-- Supabase 的 auth 替身（只給本機 PostgreSQL 測 hidden_quota.sql 用，不要在 Supabase 執行）
-- auth.uid() 讀 test.uid、auth.jwt() 讀 test.jwt；u1、u2 綁了 Google，u3 是訪客（匿名）
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema auth;
create table auth.users(id uuid primary key);
create table auth.identities(user_id uuid, provider text);
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('test.uid', true), '')::uuid $$;
create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('test.jwt', true), ''), '{}')::jsonb $$;
grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid(), auth.jwt() to authenticated, anon;
insert into auth.users values ('11111111-1111-1111-1111-111111111111'), ('22222222-2222-2222-2222-222222222222'), ('33333333-3333-3333-3333-333333333333');
insert into auth.identities values ('11111111-1111-1111-1111-111111111111', 'google'), ('22222222-2222-2222-2222-222222222222', 'google');

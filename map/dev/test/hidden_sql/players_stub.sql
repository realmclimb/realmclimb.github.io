-- 雲端存檔表 public.players 的替身（只給本機測 hidden_quota.sql v8 的「存檔角色先登記、別人存檔裡的角色不能搶先登記」；不要在 Supabase 執行）
-- 欄位照 sql/schema.sql；data 的格式照 dev/docs/save_version.sql（map1.cid、map1.ls.rc_cid、map1pos.cid）。run.sh 只在全新安裝的資料庫、執行 hidden_quota.sql 之前載入。
create table public.players (
  user_id    uuid primary key references auth.users (id) on delete cascade,
  data       jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into auth.users values ('a0000000-0000-0000-0000-000000000001'), ('a0000000-0000-0000-0000-000000000002'), ('a0000000-0000-0000-0000-000000000003'),
  ('a0000000-0000-0000-0000-000000000004'), ('a0000000-0000-0000-0000-000000000009');
insert into auth.identities values ('a0000000-0000-0000-0000-000000000001', 'google'), ('a0000000-0000-0000-0000-000000000002', 'google');
-- p1：角色 sv1（三個位置都有）；p2：角色 sv2（只在 ls.rc_cid）；p3、p4：同一個 svD 都在存檔裡（換帳號沿用舊角色的情況）；p2 另有格式不對的編號
insert into public.players (user_id, data) values
  ('a0000000-0000-0000-0000-000000000001', '{"map1": {"cid": "sv1", "ls": {"rc_cid": "sv1"}}, "map1pos": {"cid": "sv1"}}'),
  ('a0000000-0000-0000-0000-000000000002', '{"map1": {"ls": {"rc_cid": "sv2"}}, "map1pos": {"cid": "bad cid!"}}'),
  ('a0000000-0000-0000-0000-000000000003', '{"map1": {"cid": "svD"}}'),
  ('a0000000-0000-0000-0000-000000000004', '{"map1pos": {"cid": "svD"}}');

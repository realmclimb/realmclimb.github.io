-- ============================================================================
-- 登界 REALMCLIMB：隱藏任務名額表與每日擲骰（12-21，claude-hidden 分支；尚未套用到伺服器）
--
-- 【給製作人：怎麼執行】（晚上在電腦前，一次就好）
--   1. Supabase 後台 → SQL Editor → New query → 把這整份檔案貼上 → 按右下「Run」。
--      看到「Success. No rows returned」就完成。可以重複執行（有就更新、沒有就建立），不會刪掉任何資料。
--   2. 確認（新開一個 query，貼上執行）：
--        select proname from pg_proc where pronamespace = 'public'::regnamespace and proname = 'hidden_try';
--          → 一列 hidden_try。
--        select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename in ('hidden_slots', 'hidden_rolls');
--          → 兩列，rowsecurity 都是 true。
--        select policyname, tablename, cmd from pg_policies where schemaname = 'public' and tablename like 'hidden_%';
--          → 只有 hidden_slots_read（SELECT）一條；hidden_rolls 沒有任何政策（前端完全讀不到、寫不到）。
--   3. 要清掉測試資料（上線前）：delete from public.hidden_slots; delete from public.hidden_rolls;
--   要整個移除：見檔案最後的「移除」段。
--
-- 【這份做了什麼】
--   - hidden_slots：名額表。一個任務一個名額序號只能一筆（主鍵 quest+slot）；同一帳號同一任務只能拿一次（唯一 quest+uid）。
--   - hidden_rolls：每日擲骰紀錄。一個帳號、一個任務、一天只能一筆（主鍵 uid+quest+day）。
--     「一天」以台北時間早上 05:00 換日：((now() at time zone 'Asia/Taipei') - interval '5 hours')::date
--   - hidden_try(任務, 角色名)：伺服器上一次做完「認帳號 → 已拿過？→ 名額滿？→ 今天擲過？→ 擲機率 → 寫名額」。
--     帳號一律用 auth.uid()，不吃前端傳的帳號；匿名登入（訪客）不能參加（不然開新訪客就能無限重擲）。
--   - 前端不能直接寫兩張表；只開放讀 hidden_slots 的「任務、名額序號、角色名」三欄，給「名額滿了之後的痕跡」顯示完成者。
--
-- 【怎麼保證不重複發】
--   1. 同一帳號重複呼叫：
--      - 同一天第二次：hidden_rolls 主鍵 (uid, quest, day) 擋下 → insert ... on conflict do nothing 沒寫入 → 回 rolled，不擲。
--      - 已經拿過名額：先查 hidden_slots (quest, uid) → 回 owned；就算繞過，唯一索引 (quest, uid) 也會讓寫入失敗、整筆交易回滾。
--      - 兩個分頁同時送：第二個請求等第一個的交易鎖（下一點）放開後才進來，看到今天已擲過 → rolled。
--   2. 兩人同時搶最後一個名額：
--      - 每個任務一把交易鎖 pg_advisory_xact_lock(hashtext('hidden:' || 任務))：同一任務的請求排隊一個一個做，
--        後到的人看到名額已滿 → 回 full（不扣他今天的擲骰）。
--      - 第二道保險：主鍵 (quest, slot) 讓同一個序號只能寫一筆；萬一鎖失效，第二筆寫入失敗 → 整筆交易回滾（連他的擲骰紀錄一起），前端顯示連線錯誤、可重試。
--   3. 本機驗證：map/dev/game/hidden_quota.test.mjs 用 node 模擬同樣的流程（排隊鎖、主鍵、唯一索引），
--      測「同帳號同一天重複」「兩人同時搶最後一個名額（有鎖／拿掉鎖只靠主鍵）」「05:00 換日」。
--
-- 【還沒做的（試玩版可接受，正式版再搬）】
--   行為條件（放了幾次魚簍、交了幾次委託）存在玩家自己的進度裡，伺服器不驗；改前端可以直接呼叫 hidden_try，
--   但一樣受「每天一次、名額上限、一帳號一次」限制，拿不到額外名額。
-- ============================================================================

create table if not exists public.hidden_slots (
  quest      text        not null check (quest in ('ferry', 'eighth', 'letter')),
  slot       int         not null check (slot >= 1 and slot <= 5),
  uid        uuid        not null references auth.users (id) on delete cascade,
  char_name  text        not null check (char_length(char_name) between 1 and 24),
  created_at timestamptz not null default now(),
  primary key (quest, slot),
  unique (quest, uid)
);

create table if not exists public.hidden_rolls (
  uid        uuid        not null references auth.users (id) on delete cascade,
  quest      text        not null check (quest in ('ferry', 'eighth', 'letter')),
  day        date        not null,
  won        boolean     not null default false,
  created_at timestamptz not null default now(),
  primary key (uid, quest, day)
);

alter table public.hidden_slots enable row level security;
alter table public.hidden_rolls enable row level security;

-- 前端：兩張表都不能寫；hidden_rolls 完全不能讀；hidden_slots 只能讀三欄
revoke all on public.hidden_slots from anon, authenticated;
revoke all on public.hidden_rolls from anon, authenticated;
grant select (quest, slot, char_name) on public.hidden_slots to authenticated;
drop policy if exists hidden_slots_read on public.hidden_slots;
create policy hidden_slots_read on public.hidden_slots for select to authenticated using (true);

create or replace function public.hidden_try(p_quest text, p_name text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := auth.uid();
  v_day   date := ((now() at time zone 'Asia/Taipei') - interval '5 hours')::date;
  v_cap   int;
  v_rate  double precision;
  v_taken int;
  v_slot  int;
  v_name  text := left(btrim(coalesce(p_name, '')), 24);
begin
  -- 只開放已登入、非訪客的帳號
  if v_uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    return jsonb_build_object('result', 'auth');
  end if;
  -- 機率與名額寫死在伺服器（前端改不了）
  case p_quest
    when 'ferry'  then v_cap := 5; v_rate := 0.20;
    when 'eighth' then v_cap := 5; v_rate := 0.10;
    when 'letter' then v_cap := 1; v_rate := 0.05;
    else return jsonb_build_object('result', 'bad');
  end case;
  if v_name = '' then v_name := '無名旅人'; end if;

  -- 同一任務的請求排隊（兩人同時搶最後一個名額時，一個一個判）
  perform pg_advisory_xact_lock(hashtext('hidden:' || p_quest));

  if exists (select 1 from hidden_slots where quest = p_quest and uid = v_uid) then
    return jsonb_build_object('result', 'owned');
  end if;

  select count(*) into v_taken from hidden_slots where quest = p_quest;
  if v_taken >= v_cap then
    return jsonb_build_object('result', 'full',
      'names', (select coalesce(jsonb_agg(char_name order by slot), '[]'::jsonb) from hidden_slots where quest = p_quest));
  end if;

  -- 每天一次（不論探索路或委託路）
  insert into hidden_rolls (uid, quest, day) values (v_uid, p_quest, v_day) on conflict do nothing;
  if not found then
    return jsonb_build_object('result', 'rolled');
  end if;

  if random() >= v_rate then
    return jsonb_build_object('result', 'lose');
  end if;

  v_slot := v_taken + 1;
  insert into hidden_slots (quest, slot, uid, char_name) values (p_quest, v_slot, v_uid, v_name);
  update hidden_rolls set won = true where uid = v_uid and quest = p_quest and day = v_day;
  return jsonb_build_object('result', 'win', 'slot', v_slot);
end;
$$;

revoke all on function public.hidden_try(text, text) from public, anon;
grant execute on function public.hidden_try(text, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 移除（需要時才執行；會刪掉名額與擲骰紀錄）
--   drop function if exists public.hidden_try(text, text);
--   drop table if exists public.hidden_rolls;
--   drop table if exists public.hidden_slots;
-- ---------------------------------------------------------------------------

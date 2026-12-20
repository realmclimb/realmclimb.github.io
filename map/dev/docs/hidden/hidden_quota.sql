-- ============================================================================
-- 登界 REALMCLIMB：隱藏任務名額、每日擲骰、發獎紀錄、郵筒投信（12-21 v2，依 Astra 審查與 design.md 第零、一、六節改版；
-- claude-hidden 分支；尚未套用到伺服器）
--
-- 【給製作人：怎麼執行】（晚上在電腦前，一次就好）
--   1. Supabase 後台 → SQL Editor → New query → 把這整份檔案貼上 → 按右下「Run」。
--      看到「Success. No rows returned」就完成。可以重複執行（有就更新、沒有就建立），不會刪掉已拿到的名額。
--   2. 確認（新開一個 query，貼上執行）：
--        select quest, count(*) from public.hidden_slots group by quest order by quest;
--          → eighth 5、ferry 5、letter 1（事先建好的名額位置）。
--        select proname from pg_proc where pronamespace = 'public'::regnamespace and proname like 'hidden_%' order by 1;
--          → hidden_clock、hidden_finish、hidden_letter_post、hidden_reward_ack、hidden_status、hidden_try、hidden_weather_kind 七列。
--        select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename like 'hidden_%';
--          → 四張表，rowsecurity 都是 true。
--        select policyname, tablename, cmd from pg_policies where schemaname = 'public' and tablename like 'hidden_%';
--          → 只有 hidden_slots_trace（SELECT）一條；其他三張表前端完全讀不到、寫不到。
--   3. 上線前清掉測試資料：見檔案最後的「清測試資料」段。要整個移除：見「移除」段。
--
-- 【四張表】
--   hidden_rolls   每日擲骰：帳號＋任務＋遊戲日（台灣時間 05:00 換日）唯一，存實際結果（win／lose）。
--                  同一天再呼叫直接回傳原結果：換角色、重新整理、換觸發路線都拿到同一個結果。
--   hidden_slots   名額：事先建好 5／5／1 個位置。擲中與佔位在同一筆交易完成；記帳號、角色編號、角色名（只給痕跡顯示）、
--                  狀態（free 空位／held 保留中／done 已完成）、保留期限（擲中後 48 小時）、任務進度。
--                  48 小時內沒完成，下一次有人擲中時把這個位置釋出重用；完成後永久佔有。
--   hidden_rewards 發獎：每個名額只能有一筆；稱號、外觀、天賦球各一個「已發」記號。斷線重連時前端補發沒發完的部分，不會重複發。
--   hidden_letters 郵筒投信（行為條件由伺服器保存）：帳號＋投信時間。〈舊郵筒裡的第二封信〉先做伺服器核對（全服唯一最重要）。
--
-- 【時間與天氣】一律用伺服器時間：
--   遊戲日：((now() at time zone 'Asia/Taipei') - interval '5 hours')::date
--   夜晚：台灣時間 19:00～隔天 05:00
--   雨夜：夜晚且天氣排程這一刻是小雨。hidden_weather_kind() 是 map/dev/game/weather.mjs 排程的逐行移植
--         （UTC 每小時一個區塊、固定亂數切四段、晴 70%／陰 10%／河霧 10%／小雨 10%），每台電腦與伺服器算出來一樣。
--   投信後回訪：投信後 23～25 小時內（用時間差判定，不會因為跨午夜算錯）。
--
-- 【怎麼保證不重複發】
--   1. 同一帳號重複呼叫 hidden_try：
--      - 先查 hidden_rolls（帳號、任務、今天）：有就直接回傳原結果，不重擲；
--      - 已經拿過或保留中的名額：回 held／owned（附進度，讓前端接著做）；
--      - 兩個分頁同時送：同一任務的交易鎖讓第二個請求排在後面，進來時看到今天已有結果 → 回同一個結果。
--   2. 兩人同時搶最後一個名額：
--      - 每個任務一把交易鎖 pg_advisory_xact_lock(hashtext('hidden:' || 任務))，同一任務的請求一個一個判；
--      - 後到的人看到沒有空位 → 回 full（不寫擲骰紀錄，不算他今天的機會）；
--      - 第二道保險：部分唯一索引（任務, 帳號）讓同一帳號在同一任務只能佔一個位置；佔位用 update ... where status='free'
--        搭配 for update skip locked 選位，萬一鎖失效也不會兩人寫進同一個位置。
--   3. 同一帳號跨天、換角色都不能佔第二個位置：先查（任務, 帳號）已有位置 → 保留中回 held、完成回 owned；
--      部分唯一索引 (quest, uid) where uid is not null 是第二道保險。
--   4. 保留逾期被釋出後，舊的領獎請求一律拒絕：hidden_finish 用（任務, 帳號）找位置，位置已釋出（uid 清空）或保留過期都回 expired；
--      hidden_reward_ack 只更新「位置仍屬於自己且已完成」的發獎紀錄，否則回 none。
--   5. 發獎：hidden_finish 建 hidden_rewards（主鍵：任務＋名額序號，on conflict do nothing），重複呼叫回傳同一筆；
--      前端每發完一項呼叫 hidden_reward_ack 記號，重連時 hidden_status 回傳還沒記號的部分讓前端補發（前端發放本身也是冪等：
--      已有的稱號、外觀、天賦球不會重複加）。
--   6. 本機驗證：map/dev/game/hidden_quota.test.mjs 用 node 模擬同一套流程（排隊鎖、唯一索引、同天同結果、48 小時釋出、
--      發獎只一筆、05:00 換日、投信 23～25 小時），可以直接跑 node --test。
--
-- 【權限】
--   - 函式一律 security definer、固定 search_path、帳號只用 auth.uid()；只開放給 authenticated，
--     而且訪客（匿名登入）不能搶名額（回 need_google），訪客仍然可以探索、看線索、做行為條件。
--   - 前端不能直接寫任何一張表；只開放讀 hidden_slots 已完成位置的「任務、名額序號、角色名、狀態」四欄，給完成者痕跡用。
--
-- 【還沒做的（試玩版可接受）】
--   兩條稀有任務（渡船、第八盞燈）的行為條件（魚簍放食物、潮燈三下、委託交件次數）目前存在玩家自己的進度裡，
--   伺服器只核對「每天一次、名額上限、一帳號一位、48 小時保留」；下一步把這兩條的行為條件也搬到伺服器。
-- ============================================================================

create table if not exists public.hidden_slots (
  quest       text        not null check (quest in ('ferry', 'eighth', 'letter')),
  slot        int         not null check (slot between 1 and 5),
  status      text        not null default 'free' check (status in ('free', 'held', 'done')),
  uid         uuid        references auth.users (id) on delete set null,
  cid         text        check (cid is null or char_length(cid) between 1 and 32),
  char_name   text        check (char_name is null or char_length(char_name) between 1 and 24),
  held_until  timestamptz,
  progress    jsonb       not null default '{}'::jsonb,
  done_at     timestamptz,
  primary key (quest, slot)
);
create unique index if not exists hidden_slots_one_per_account on public.hidden_slots (quest, uid) where uid is not null;

-- 事先建好的名額位置（ferry 5、eighth 5、letter 1）
insert into public.hidden_slots (quest, slot)
select q.quest, s.slot
from (values ('ferry', 5), ('eighth', 5), ('letter', 1)) as q(quest, cap)
cross join lateral generate_series(1, q.cap) as s(slot)
on conflict do nothing;

create table if not exists public.hidden_rolls (
  uid        uuid        not null references auth.users (id) on delete cascade,
  quest      text        not null check (quest in ('ferry', 'eighth', 'letter')),
  day        date        not null,
  result     text        not null check (result in ('win', 'lose')),
  slot       int,
  cid        text,
  path       text        check (path is null or path in ('explore', 'bounty')),
  created_at timestamptz not null default now(),
  primary key (uid, quest, day)
);

create table if not exists public.hidden_rewards (
  quest      text        not null,
  slot       int         not null,
  uid        uuid        not null references auth.users (id) on delete cascade,
  cid        text,
  parts      jsonb       not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (quest, slot),
  foreign key (quest, slot) references public.hidden_slots (quest, slot)
);

create table if not exists public.hidden_letters (
  uid        uuid        primary key references auth.users (id) on delete cascade,
  cid        text,
  posted_at  timestamptz not null
);

alter table public.hidden_slots   enable row level security;
alter table public.hidden_rolls   enable row level security;
alter table public.hidden_rewards enable row level security;
alter table public.hidden_letters enable row level security;
revoke all on public.hidden_slots, public.hidden_rolls, public.hidden_rewards, public.hidden_letters from anon, authenticated;
-- 完成者痕跡：只讀已完成位置的四欄
grant select (quest, slot, char_name, status) on public.hidden_slots to authenticated;
drop policy if exists hidden_slots_read on public.hidden_slots;
drop policy if exists hidden_slots_trace on public.hidden_slots;
create policy hidden_slots_trace on public.hidden_slots for select to authenticated using (status = 'done');

-- ---------------------------------------------------------------------------
-- 天氣排程（map/dev/game/weather.mjs 的 rng、block、segmentAt 逐行移植；32 位元無號整數運算用 bigint 取餘數）
-- ---------------------------------------------------------------------------
create or replace function public.hidden_u32_mul(a bigint, b bigint) returns bigint
language sql immutable as $$ select ((a::numeric * b::numeric) % 4294967296)::bigint $$;

create or replace function public.hidden_weather_kind(p_at timestamptz)
returns text
language plpgsql
immutable
set search_path = public, pg_temp
as $$
declare
  ms     double precision := extract(epoch from p_at) * 1000;
  idx    bigint := floor(ms / 3600000)::bigint;
  s      bigint;
  r      double precision[] := '{}';
  w      double precision[];
  len    double precision[];
  sm     double precision;
  extra  double precision;
  j      int;
  t      double precision;
  seg_end double precision;
  kind   text;
  u      double precision;
  k      int;
  i      int;
  p      int;
begin
  -- rng(index * 2654435761 + 0x7e11)：先取 32 位元無號，0 改成 1
  s := ((idx * 2654435761 + 32273) % 4294967296 + 4294967296) % 4294967296;
  if s = 0 then s := 1; end if;
  -- 一個區塊會用到 12 個亂數（4 段長度＋每段 kind、seed 各一個）
  for k in 1..12 loop
    s := (hidden_u32_mul(s # (s >> 15), 739982445) + 695872825) % 4294967296;   -- 0x2c1b3c6d、0x297a2d39
    s := s # (s >> 13);
    s := hidden_u32_mul(s, 1540483477);                                          -- 0x5bd1e995
    r := r || ((s # (s >> 16)) % 4294967296)::double precision / 4294967296;
  end loop;
  w := array[r[1], r[2], r[3], r[4]];
  sm := w[1] + w[2] + w[3] + w[4];
  len := array[10 + 20 * w[1] / sm, 10 + 20 * w[2] / sm, 10 + 20 * w[3] / sm, 10 + 20 * w[4] / sm];
  for p in 1..4 loop
    for i in 1..4 loop
      if len[i] > 20 then
        extra := len[i] - 20;
        len[i] := 20;
        j := 1;
        for k in 2..4 loop if len[k] < len[j] then j := k; end if; end loop;
        len[j] := len[j] + extra;
      end if;
    end loop;
  end loop;
  t := idx * 3600000.0;
  for i in 1..4 loop
    -- pick(r)：晴 0.7、陰 0.1、河霧 0.1、小雨 0.1（亂數順序：段 i 的 kind 用 r[4+2i-1]，seed 用 r[4+2i]）
    -- 跟 JS 的 pick 一樣逐項相減（浮點運算順序相同）
    u := r[4 + 2 * i - 1] - 0.7;
    if u < 0 then kind := 'clear';
    else u := u - 0.1;
      if u < 0 then kind := 'cloudy';
      else u := u - 0.1;
        if u < 0 then kind := 'mist';
        else u := u - 0.1;
          if u < 0 then kind := 'rain'; else kind := 'clear'; end if;
        end if;
      end if;
    end if;
    seg_end := case when i = 4 then (idx + 1) * 3600000.0 else t + len[i] * 60000 end;
    if ms < seg_end then return kind; end if;
    t := t + len[i] * 60000;
  end loop;
  return kind;
end;
$$;

-- ---------------------------------------------------------------------------
-- 伺服器時間（前端用來判斷夜晚、換日；改電腦時間沒有用）
-- ---------------------------------------------------------------------------
create or replace function public.hidden_clock()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'now', floor(extract(epoch from now()) * 1000),
    'hour', extract(hour from now() at time zone 'Asia/Taipei')::int,
    'day', ((now() at time zone 'Asia/Taipei') - interval '5 hours')::date,
    'night', extract(hour from now() at time zone 'Asia/Taipei')::int >= 19 or extract(hour from now() at time zone 'Asia/Taipei')::int < 5,
    'weather', hidden_weather_kind(now()));
$$;

-- ---------------------------------------------------------------------------
-- 共用：認帳號（訪客不能搶名額）
-- ---------------------------------------------------------------------------
create or replace function public.hidden_account()
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null then return null; end if;
  if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then return null; end if;
  return auth.uid();
end;
$$;

-- ---------------------------------------------------------------------------
-- 郵筒投信：伺服器核對「雨夜」並保存投信時間（同一帳號只留最新一封）
-- ---------------------------------------------------------------------------
create or replace function public.hidden_letter_post(p_cid text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid := auth.uid();
  v_hour int := extract(hour from now() at time zone 'Asia/Taipei')::int;
begin
  if v_uid is null then return jsonb_build_object('result', 'auth'); end if;
  if not (v_hour >= 19 or v_hour < 5) then return jsonb_build_object('result', 'not_night'); end if;
  if hidden_weather_kind(now()) <> 'rain' then return jsonb_build_object('result', 'not_rain'); end if;
  insert into hidden_letters (uid, cid, posted_at) values (v_uid, left(p_cid, 32), now())
  on conflict (uid) do update set cid = excluded.cid, posted_at = excluded.posted_at;
  return jsonb_build_object('result', 'posted', 'posted_at', floor(extract(epoch from now()) * 1000));
end;
$$;

-- ---------------------------------------------------------------------------
-- 擲骰＋佔位（同一筆交易）
--   回傳 result：
--     win（附 slot、held_until）／lose：今天的結果（同一天再叫回同一個）
--     held（附 slot、progress、held_until）：已擲中、保留中，接著做／owned：已完成
--     full（附 names）：沒有空位（不寫擲骰紀錄）
--     need_google：訪客／not_ready：郵筒還不到回訪時間（23～25 小時）／bad：參數錯
-- ---------------------------------------------------------------------------
create or replace function public.hidden_try(p_quest text, p_cid text, p_name text, p_path text default 'explore')
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := hidden_account();
  v_day   date := ((now() at time zone 'Asia/Taipei') - interval '5 hours')::date;
  v_rate  double precision;
  v_name  text := left(btrim(coalesce(p_name, '')), 24);
  v_cid   text := left(coalesce(p_cid, ''), 32);
  v_path  text := case when p_path = 'bounty' then 'bounty' else 'explore' end;
  v_roll  hidden_rolls%rowtype;
  v_slot  hidden_slots%rowtype;
  v_post  timestamptz;
begin
  if v_uid is null then return jsonb_build_object('result', 'need_google'); end if;
  case p_quest
    when 'ferry'  then v_rate := 0.20;
    when 'eighth' then v_rate := 0.10;
    when 'letter' then v_rate := 0.05;
    else return jsonb_build_object('result', 'bad');
  end case;
  if v_name = '' then v_name := '無名旅人'; end if;
  if v_cid = '' then v_cid := '?'; end if;

  -- 同一任務排隊
  perform pg_advisory_xact_lock(hashtext('hidden:' || p_quest));

  -- 已經有位置：保留中就接著做，完成就是已拿過
  select * into v_slot from hidden_slots where quest = p_quest and uid = v_uid;
  if found then
    if v_slot.status = 'done' then return jsonb_build_object('result', 'owned', 'slot', v_slot.slot); end if;
    if v_slot.held_until > now() then
      return jsonb_build_object('result', 'held', 'slot', v_slot.slot, 'progress', v_slot.progress,
        'held_until', floor(extract(epoch from v_slot.held_until) * 1000));
    end if;
    -- 自己的保留已過期：釋出
    update hidden_slots set status = 'free', uid = null, cid = null, char_name = null, held_until = null, progress = '{}'::jsonb
      where quest = p_quest and slot = v_slot.slot;
  end if;

  -- 同一天只有一個結果
  select * into v_roll from hidden_rolls where uid = v_uid and quest = p_quest and day = v_day;
  if found then
    return jsonb_build_object('result', v_roll.result, 'again', true, 'slot', v_roll.slot);
  end if;

  -- 郵筒：行為條件由伺服器核對（投信後 23～25 小時）
  if p_quest = 'letter' then
    select posted_at into v_post from hidden_letters where uid = v_uid;
    if v_post is null or now() < v_post + interval '23 hours' or now() > v_post + interval '25 hours' then
      return jsonb_build_object('result', 'not_ready');
    end if;
  end if;

  -- 過期的保留先釋出，再找空位（沒有空位：不寫擲骰紀錄）
  update hidden_slots set status = 'free', uid = null, cid = null, char_name = null, held_until = null, progress = '{}'::jsonb
    where quest = p_quest and status = 'held' and held_until <= now();
  select * into v_slot from hidden_slots where quest = p_quest and status = 'free' order by slot limit 1 for update skip locked;
  if not found then
    return jsonb_build_object('result', 'full',
      'names', (select coalesce(jsonb_agg(char_name order by slot), '[]'::jsonb) from hidden_slots where quest = p_quest and status = 'done'));
  end if;

  -- 擲骰（郵筒不論中不中，這封信都用掉了）
  if p_quest = 'letter' then delete from hidden_letters where uid = v_uid; end if;
  if random() >= v_rate then
    insert into hidden_rolls (uid, quest, day, result, cid, path) values (v_uid, p_quest, v_day, 'lose', v_cid, v_path);
    return jsonb_build_object('result', 'lose');
  end if;
  update hidden_slots set status = 'held', uid = v_uid, cid = v_cid, char_name = v_name, held_until = now() + interval '48 hours', progress = '{}'::jsonb
    where quest = p_quest and slot = v_slot.slot and status = 'free';
  insert into hidden_rolls (uid, quest, day, result, slot, cid, path) values (v_uid, p_quest, v_day, 'win', v_slot.slot, v_cid, v_path);
  return jsonb_build_object('result', 'win', 'slot', v_slot.slot, 'held_until', floor(extract(epoch from now() + interval '48 hours') * 1000));
end;
$$;

-- 保留中的進度（斷線、關遊戲回來接著做）
create or replace function public.hidden_progress(p_quest text, p_step int)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_uid uuid := hidden_account();
begin
  if v_uid is null then return jsonb_build_object('result', 'need_google'); end if;
  update hidden_slots set progress = jsonb_build_object('step', greatest(0, least(p_step, 20)))
    where quest = p_quest and uid = v_uid and status = 'held' and held_until > now();
  return jsonb_build_object('result', case when found then 'ok' else 'expired' end);
end;
$$;

-- 完成：保留中、未過期才算；建發獎紀錄（每個名額只一筆）
create or replace function public.hidden_finish(p_quest text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid := hidden_account();
  v_slot hidden_slots%rowtype;
  v_rew  hidden_rewards%rowtype;
begin
  if v_uid is null then return jsonb_build_object('result', 'need_google'); end if;
  perform pg_advisory_xact_lock(hashtext('hidden:' || p_quest));
  select * into v_slot from hidden_slots where quest = p_quest and uid = v_uid;
  if not found or (v_slot.status = 'held' and v_slot.held_until <= now()) then
    return jsonb_build_object('result', 'expired');
  end if;
  if v_slot.status = 'held' then
    update hidden_slots set status = 'done', done_at = now(), held_until = null where quest = p_quest and slot = v_slot.slot;
  end if;
  insert into hidden_rewards (quest, slot, uid, cid) values (p_quest, v_slot.slot, v_uid, v_slot.cid) on conflict do nothing;
  select * into v_rew from hidden_rewards where quest = p_quest and slot = v_slot.slot;
  return jsonb_build_object('result', 'done', 'slot', v_slot.slot, 'parts', v_rew.parts);
end;
$$;

-- 發獎記號：前端每發完一項（title／cosmetic／item）記一次
create or replace function public.hidden_reward_ack(p_quest text, p_part text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare v_uid uuid := hidden_account();
begin
  if v_uid is null or p_part not in ('title', 'cosmetic', 'item') then return jsonb_build_object('result', 'bad'); end if;
  -- 只認「名額現在仍屬於自己、而且已完成」的發獎紀錄：保留逾期被釋出的人，舊請求一律拒絕
  update hidden_rewards r set parts = r.parts || jsonb_build_object(p_part, true)
   where r.quest = p_quest and r.uid = v_uid
     and exists (select 1 from hidden_slots s where s.quest = r.quest and s.slot = r.slot and s.uid = v_uid and s.status = 'done');
  return jsonb_build_object('result', case when found then 'ok' else 'none' end);
end;
$$;

-- 重連：自己的保留中名額（附進度）、已完成但還沒發完的獎勵、今天各任務的結果、郵筒投信時間
create or replace function public.hidden_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := hidden_account();
  v_day date := ((now() at time zone 'Asia/Taipei') - interval '5 hours')::date;
begin
  if v_uid is null then return jsonb_build_object('result', 'need_google'); end if;
  return jsonb_build_object('result', 'ok',
    'slots', (select coalesce(jsonb_agg(jsonb_build_object('quest', s.quest, 'slot', s.slot, 'status', s.status, 'progress', s.progress,
                'held_until', floor(extract(epoch from s.held_until) * 1000), 'parts', r.parts)), '[]'::jsonb)
              from hidden_slots s left join hidden_rewards r on r.quest = s.quest and r.slot = s.slot where s.uid = v_uid),
    'today', (select coalesce(jsonb_object_agg(quest, result), '{}'::jsonb) from hidden_rolls where uid = v_uid and day = v_day),
    'letter', (select floor(extract(epoch from posted_at) * 1000) from hidden_letters where uid = v_uid));
end;
$$;

revoke all on function public.hidden_u32_mul(bigint, bigint), public.hidden_weather_kind(timestamptz), public.hidden_clock(),
  public.hidden_account(), public.hidden_letter_post(text), public.hidden_try(text, text, text, text), public.hidden_progress(text, int),
  public.hidden_finish(text), public.hidden_reward_ack(text, text), public.hidden_status() from public, anon;
grant execute on function public.hidden_clock(), public.hidden_letter_post(text), public.hidden_try(text, text, text, text),
  public.hidden_progress(text, int), public.hidden_finish(text), public.hidden_reward_ack(text, text), public.hidden_status() to authenticated;

-- ---------------------------------------------------------------------------
-- 清測試資料（上線前執行；名額位置保留）
--   update public.hidden_slots set status = 'free', uid = null, cid = null, char_name = null, held_until = null, progress = '{}'::jsonb, done_at = null;
--   delete from public.hidden_rewards; delete from public.hidden_rolls; delete from public.hidden_letters;
-- 移除（需要時才執行；會刪掉所有名額與紀錄）
--   drop function if exists public.hidden_status(), public.hidden_reward_ack(text, text), public.hidden_finish(text),
--     public.hidden_progress(text, int), public.hidden_try(text, text, text, text), public.hidden_letter_post(text),
--     public.hidden_account(), public.hidden_clock(), public.hidden_weather_kind(timestamptz), public.hidden_u32_mul(bigint, bigint);
--   drop table if exists public.hidden_rewards, public.hidden_rolls, public.hidden_letters, public.hidden_slots;
-- ---------------------------------------------------------------------------

-- v10（v0.20）完整安裝檔，可直接覆蓋 v9。執行及清測試資料步驟見下方。
-- 更新共用遊戲時鐘、夜間投信、探索打燈與獎勵歸屬核對。委託、每日換日、回訪與保留仍用現實時間。
-- ============================================================================
-- 登界 REALMCLIMB：隱藏任務名額、每日擲骰、發獎紀錄、郵筒投信（12-21 v7：v3 依 Astra 用 PostgreSQL 19 實測的複審修正，v4 補進度只能一步一步前進，v5 進度／領獎記號綁領獎角色、同帳號別的角色不能接手、重連回傳權威持有清單，v6 伺服器自己維護帳號↔角色綁定、公開查詢限定稱號，v7 訪客也能擲骰、保留、做任務（完成時要已綁 Google 才發獎；訪客同一網路每天嘗試次數有上限），v8 審查修正（名額都保留中回 busy 不是 full、存檔裡的角色先登記給本人、佔位沒成功就回滾、是否綁 Google 只看身分表），
-- v9 公開查詢限定外觀 hidden_cosmetics（別人畫面上的斗笠、提燈、郵差包以伺服器紀錄為準）、訪客佔位對策（每個任務最後一個空位只給已綁 Google 的帳號、
-- 同一個網路同一時間最多 1 個訪客保留名額）；
-- claude-verify 分支；可以從 v5、v6、v7、v8 直接升級（貼上整份重跑）；尚未套用到伺服器）
--
-- 【給製作人：怎麼執行】（晚上在電腦前，一次就好）
--   1. Supabase 後台 → SQL Editor → New query → 把這整份檔案貼上 → 按右下「Run」。
--      看到「Success. No rows returned」就完成。可以重複執行（有就更新、沒有就建立），不會刪掉已拿到的名額。
--   2. 確認（新開一個 query，貼上執行）：
--        select quest, count(*) from public.hidden_slots group by quest order by quest;
--          → eighth 5、ferry 5、letter 1（事先建好的名額位置）。
--        select proname, prosecdef from pg_proc where pronamespace = 'public'::regnamespace and proname like 'hidden_%' order by 1;
--          → 十六列：hidden_account、hidden_bind_char、hidden_char_ok、hidden_clock、hidden_cosmetics、hidden_finish、hidden_letter_post、hidden_player、hidden_progress、
--            hidden_reward_ack、hidden_status、hidden_titles、hidden_try 十三個 prosecdef = true（security definer）；hidden_u32_mul、hidden_weather_kind、hidden_game_night 三個 false。
--        select tablename, rowsecurity from pg_tables where schemaname = 'public' and tablename like 'hidden_%';
--          → 六張表，rowsecurity 都是 true。
--        （v7 確認訪客次數限制拿得到連線位址：用訪客身分在遊戲裡擲一次骰之後，執行）
--          select day, quest, n from public.hidden_guest_rolls order by day desc limit 5;
--          → 有列＝拿得到位址、限制有效；擲過骰卻沒有列＝伺服器拿不到位址（限制不生效，但不會擋人），回報給 Claude。
--        （v9）select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'hidden_slots' and column_name = 'guest_net';
--          → 1（訪客保留的網路雜湊欄位）；select public.hidden_cosmetics(array['x']); → {"result": "ok", "cosmetics": {}}
--        select policyname, tablename, cmd from pg_policies where schemaname = 'public' and tablename like 'hidden_%';
--          → 只有 hidden_slots_trace（SELECT）一條；其他五張表前端完全讀不到、寫不到。
--        （v5 升級到 v6 時另跑：）同一個角色在舊資料裡出現在兩個帳號的清單（正常應該 0 列；有的話照最早出現的帳號綁定）：
--        select cid, count(distinct uid) from (select cid, uid from public.hidden_slots where cid is not null and uid is not null
--          union all select cid, uid from public.hidden_rewards union all select cid, uid from public.hidden_letters) x group by cid having count(distinct uid) > 1;
--        （v8 稽核，開放後定期看）擲中後很快就完成的名單：渡船、第八盞燈的行為條件還在前端，直接呼叫函式可以不做任務就完成；
--          正常玩家擲中後要過河、爬鐘樓、看完對話，幾分鐘內做不完。可疑的名單人工確認後再處理。
--          select s.quest, s.slot, s.char_name, r.path, s.done_at - r.created_at as took
--            from public.hidden_slots s join public.hidden_rolls r on r.uid = s.uid and r.quest = s.quest and r.result = 'win' and r.slot = s.slot
--           where s.status = 'done' and s.done_at - r.created_at < interval '3 minutes' order by took;
--   3. 上線前清掉測試資料：見檔案最後的「清測試資料」段。要整個移除：見「移除」段。
--   4. （v8）打開前端總開關（HIDDEN_LIVE）之前，再執行一次整份檔案：把這段期間新建角色的編號也從雲端存檔登記給本人。
--
-- 【六張表】
--   hidden_slots   名額：事先建好 5／5／1 個位置。擲中與佔位在同一筆交易完成；每次保留產生獨立的保留編號 res_id，
--                  記帳號、角色編號、角色名（只給痕跡顯示）、狀態（free 空位／held 保留中／done 已完成）、保留期限（48 小時）、進度。
--                  （v9）guest_net：訪客擲中時記下連線網路的雜湊（不含日期、不存原始位址；同一網路同時最多 1 個訪客保留用），完成或放回時清掉。
--   hidden_rolls   每日擲骰：帳號＋任務＋遊戲日（台灣時間 05:00 換日）唯一，存實際結果；同一天再叫回原結果（換角色、換路線都一樣）。
--   hidden_rewards 發獎：每個名額只能一筆，綁當次保留編號；稱號、外觀、天賦球各一個「已發」記號，重連補發不重複。
--   hidden_letters 郵筒投信：帳號＋投信角色＋投信時間（行為條件由伺服器保存；回訪擲骰的角色必須是投信的同一個角色）。
--   hidden_chars   （v6）帳號↔角色綁定：角色編號第一次登記時綁定到當時的帳號，之後不能再綁到別的帳號；伺服器自己維護，前端讀不到也寫不到。
--   hidden_guest_rolls （v7）訪客擲骰次數：遊戲日＋連線位址的雜湊（不存原始位址）＋任務 → 次數；同一網路每個任務每天最多 3 次（Google 帳號不受限），只留最近兩天。
--
-- 【十六個函式】（十三個 security definer、固定 search_path、資料表一律寫 public.；先對 public、anon、authenticated 撤銷執行權，
--   再逐一授權給 authenticated 八個：hidden_clock、hidden_letter_post、hidden_try、hidden_progress、hidden_finish、hidden_reward_ack、hidden_status、hidden_bind_char；
--   hidden_titles、hidden_cosmetics 另外給 anon 與 authenticated（公開查詢，只回最少資料））
--   hidden_bind_char   （v6）登記角色：第一次登記時綁定到目前帳號（auth.uid()，訪客也可以）；回 ok／taken／limit（每帳號 20 個）／need_login／bad
--                      v8：還沒登記的角色編號出現在別的帳號的雲端存檔（public.players）、卻不在自己的存檔 → taken（why: save）；安裝時先把存檔裡的角色登記給存檔的帳號
--   hidden_char_ok     （v6）內部用：(帳號, 角色) 是否已綁定；擲骰、投信、進度、完成、領獎記號都要求已綁定，沒綁回 not_bound
--   hidden_titles      （v6）公開查詢：給一組角色編號（最多 50），回這些角色持有的限定稱號 id 與完成時登記的角色名
--   hidden_cosmetics   （v9）公開查詢：同上，回這些角色伺服器發過的限定外觀 id（渡船 ferry_hat、第八盞燈 tide_lamp、郵筒 mail_bag）與角色名
--   hidden_account     內部用：已登入而且綁了 Google（auth.identities 有 provider = 'google'）才回帳號（v7 起只用在「完成、發獎記號」、訪客次數；v8 不看權杖的 is_anonymous）
--   hidden_player      （v7）內部用：任何已登入的帳號（含訪客、匿名登入）；擲骰、投信、進度、重連都用這個
--   hidden_clock       伺服器時間、台灣時間的小時、遊戲日、是否夜晚、這一刻的天氣
--   hidden_weather_kind／hidden_u32_mul  天氣排程（map/dev/game/weather.mjs 逐行移植；JS 鏡像測試與遊戲排程 6000 個時間點一致）
--   hidden_letter_post 雨夜投信（伺服器核對遊戲夜晚＋這一刻小雨），記投信角色與時間
--   hidden_try         擲骰＋佔位；回 win（附 res_id）／lose／held（附 res_id、進度）／owned／full（全部位置都已完成，附完成者名字）／
--                      busy（v8：沒有空位但還有人保留中、還沒做完；不寫擲骰紀錄、不算訪客次數）／
--                      need_google（v7 起只有完全沒登入）／guest_limit（v7：訪客同一網路今天這個任務試過 3 次）／
--                      not_ready（郵筒時間未到或角色不同）／other_char（v5：同帳號的名額屬於另一個角色）／bad
--                      v9 訪客佔位對策（「訪客」＝auth.identities 沒有 Google 身分，跟 hidden_account 同一個判斷）：
--                        一、擲中時這個任務只剩最後一個空位 → 當作沒中（照一般沒中寫擲骰紀錄、回應完全相同，不說原因）；
--                        二、同一個網路（跟訪客次數同一套位址規則）已經有一個訪客保留中（任何任務、還沒過期、保留的帳號還沒綁 Google）
--                            → 其他訪客擲骰一律回 lose（不寫擲骰紀錄、不算訪客次數）；跨任務用網路鎖排隊（任務鎖之後才拿，不會互卡）
--   hidden_progress    保留中的進度（核對保留編號、v5 起也核對角色 p_cid）；步驟只收「原步重送」或「前進一步」、範圍 0～最終步驟，
--                      其他回 bad_step（附伺服器記的步驟，前端從那一步依序重送）或 bad
--   hidden_finish      完成：核對當次保留編號、角色、最終步驟、保留未過期，才把位置改成完成並建發獎紀錄；
--                      v7：訪客做完但還沒綁 Google → 回 need_google（附保留期限 held_until），名額不變、不發獎；期限內綁定後再叫一次才完成
--   hidden_reward_ack  發獎記號：只認「位置仍屬於自己、已完成、保留編號相同、領獎角色相同（v5 加 p_cid）」
--   hidden_status      重連：自己的位置（含保留編號、角色、進度、發獎記號）、權威持有清單 rewards（各角色實際拿到的限定獎勵）、
--                      今天各任務的結果、投信時間；前端只照自己角色（cid）的紀錄恢復
--
-- 【時間】一律用伺服器時間；排隊等鎖之後的期限判斷用 clock_timestamp()（now() 是交易開始的時間，等鎖期間跨過期限會誤判）。
--   遊戲日：((clock_timestamp() at time zone 'Asia/Taipei') - interval '5 hours')::date；夜晚：遊戲內夜間（兩小時一輪）；
--   雨夜：夜晚且天氣排程這一刻是小雨；回訪：投信後 23～25 小時內。
--
-- 【怎麼保證不重複發】
--   1. 同一帳號：先查（任務, 帳號）已有位置 → 保留中回 held、完成回 owned；跨天、換角色都一樣。部分唯一索引 (quest, uid) 是第二道保險。
--      同一天再叫 hidden_try 回原結果，不重擲。
--   2. 兩人同時搶最後一個位置：每個任務一把交易鎖 pg_advisory_xact_lock(hashtext('hidden:' || 任務))，請求一個一個判；
--      後到的人看到沒有空位 → 回 busy（還有人保留中）或 full（全部已完成）（都不寫擲骰紀錄）。選位用 for update skip locked，更新帶 status = 'free' 條件。
--   3. 保留逾期：下一次有人擲中時釋出；釋出後舊的 hidden_progress、hidden_finish、hidden_reward_ack 都因為保留編號不同（或位置已不屬於自己）被拒絕；
--      同一帳號逾期後重新擲中，拿到的是新的保留編號，舊請求一樣被拒絕。
--   4. 完成：hidden_finish 在鎖內用 clock_timestamp() 再判一次期限；核對保留編號、角色編號、進度恰好等於最終步驟（渡船 4、第八盞燈 2、郵筒 4）；
--      進度只能從 0 一步一步送上來（送 20、跳步、倒退都拒絕），所以不能直接送最終步驟就交件。
--   5. 發獎：hidden_rewards 主鍵（任務, 名額序號），on conflict do nothing；重複呼叫 hidden_finish 回同一筆。
--   6. 本機驗證：map/dev/game/hidden_quota.test.mjs 用 node 模擬同一套流程（排隊鎖、唯一索引、保留編號、同天同結果、48 小時釋出、
--      等鎖跨過期限、投信角色、發獎一筆、05:00 換日、天氣移植一致）。
--
-- 【還沒做的（試玩版可接受）】
--   渡船、第八盞燈的行為條件（魚簍放食物、潮燈三下、委託交件次數）存在玩家自己的進度裡；伺服器只核對每天一次、名額、一帳號一位、
--   48 小時保留、當次保留與最終步驟。下一步把這兩條的行為條件也搬到伺服器。
-- ============================================================================

create extension if not exists pgcrypto;

create table if not exists public.hidden_slots (
  quest       text        not null check (quest in ('ferry', 'eighth', 'letter')),
  slot        int         not null check (slot between 1 and 5),
  status      text        not null default 'free' check (status in ('free', 'held', 'done')),
  uid         uuid        references auth.users (id) on delete set null,
  res_id      uuid,
  cid         text        check (cid is null or char_length(cid) between 1 and 32),
  char_name   text        check (char_name is null or char_length(char_name) between 1 and 24),
  held_until  timestamptz,
  progress    jsonb       not null default '{}'::jsonb,
  done_at     timestamptz,
  primary key (quest, slot)
);
alter table public.hidden_slots add column if not exists res_id uuid;
-- v9：訪客保留的網路雜湊（同一網路同時最多 1 個訪客保留）；前端讀不到（下面只開放 quest、slot、char_name、status 四欄）
alter table public.hidden_slots add column if not exists guest_net text;
create unique index if not exists hidden_slots_one_per_account on public.hidden_slots (quest, uid) where uid is not null;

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
  res_id     uuid        not null,
  cid        text,
  parts      jsonb       not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  primary key (quest, slot),
  foreign key (quest, slot) references public.hidden_slots (quest, slot)
);

create table if not exists public.hidden_letters (
  uid        uuid        primary key references auth.users (id) on delete cascade,
  cid        text        not null,
  posted_at  timestamptz not null
);

-- v6：伺服器自己維護的「帳號↔角色」對應（角色編號 cid 第一次登記時綁定到當時的帳號，之後不能再綁到別的帳號）
create table if not exists public.hidden_chars (
  cid        text        primary key check (cid ~ '^[A-Za-z0-9_-]{1,32}$'),
  uid        uuid        not null references auth.users (id) on delete cascade,
  bound_at   timestamptz not null default now()
);
create index if not exists hidden_chars_uid on public.hidden_chars (uid);
-- v7：訪客擲骰次數（同一網路、同一遊戲日、同一任務）；只存位址的雜湊，只留最近兩天
create table if not exists public.hidden_guest_rolls (
  day      date not null,
  ip_hash  text not null,
  quest    text not null,
  n        int  not null default 0,
  primary key (day, ip_hash, quest)
);
-- v5 → v6 補登記：舊資料（名額、發獎、擲骰、投信）裡出現過的 (角色, 帳號) 依最早出現的時間綁定；同一角色出現在兩個帳號時，最早的那個帳號拿到
insert into public.hidden_chars (cid, uid, bound_at)
select distinct on (x.cid) x.cid, x.uid, x.at
from (
  select cid, uid, coalesce(done_at, held_until - interval '48 hours', now()) as at from public.hidden_slots where cid is not null and uid is not null
  union all select cid, uid, created_at from public.hidden_rewards where cid is not null
  union all select cid, uid, created_at from public.hidden_rolls where cid is not null
  union all select cid, uid, posted_at from public.hidden_letters
) x
where x.cid ~ '^[A-Za-z0-9_-]{1,32}$'
order by x.cid, x.at
on conflict (cid) do nothing;
-- v8（12-21 審查 P2）：雲端存檔（public.players）裡的角色先登記給存檔所屬的帳號，避免「知道別人角色編號的人」在本人開遊戲前搶先登記
--   （12-15 以前 players 讓所有登入者讀全表，當時已有角色的編號可能外流；總開關打開前前端不會登記）。
--   只登記「只出現在一個帳號存檔裡」的角色編號；同一個編號出現在兩個帳號的存檔就不動（照原本先登記先得）。
--   沒有 players 表（本機測試）就跳過。打開總開關前再執行一次整份檔案，期間新建的角色也會登記到。
do $v8$
begin
  if to_regclass('public.players') is not null then
    insert into public.hidden_chars (cid, uid)
    select x.cid, (array_agg(x.uid))[1]
    from (
      select distinct p.user_id as uid, c.cid
      from public.players p
      cross join lateral (values (p.data #>> '{map1,cid}'), (p.data #>> '{map1,ls,rc_cid}'), (p.data #>> '{map1pos,cid}')) as c(cid)
      where c.cid ~ '^[A-Za-z0-9_-]{1,32}$'
    ) x
    group by x.cid
    having count(*) = 1
    on conflict (cid) do nothing;
  end if;
end
$v8$;

alter table public.hidden_rewards add column if not exists res_id uuid;
alter table public.hidden_slots   enable row level security;
alter table public.hidden_rolls   enable row level security;
alter table public.hidden_rewards enable row level security;
alter table public.hidden_letters enable row level security;
alter table public.hidden_chars   enable row level security;
alter table public.hidden_guest_rolls enable row level security;
revoke all on public.hidden_slots, public.hidden_rolls, public.hidden_rewards, public.hidden_letters, public.hidden_chars, public.hidden_guest_rolls from public, anon, authenticated;
grant select (quest, slot, char_name, status) on public.hidden_slots to authenticated;
drop policy if exists hidden_slots_read on public.hidden_slots;
drop policy if exists hidden_slots_trace on public.hidden_slots;
create policy hidden_slots_trace on public.hidden_slots for select to authenticated using (status = 'done');

-- ---------------------------------------------------------------------------
-- 天氣排程（map/dev/game/weather.mjs 的 rng、block、segmentAt 逐行移植；32 位元無號整數運算用 bigint 取餘數）
-- ---------------------------------------------------------------------------
create or replace function public.hidden_u32_mul(a bigint, b bigint) returns bigint
language sql immutable set search_path = public, pg_temp as $$ select ((a::numeric * b::numeric) % 4294967296)::bigint $$;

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
    s := (public.hidden_u32_mul(s # (s >> 15), 739982445) + 695872825) % 4294967296;   -- 0x2c1b3c6d、0x297a2d39
    s := s # (s >> 13);
    s := public.hidden_u32_mul(s, 1540483477);                                          -- 0x5bd1e995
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
-- 伺服器時間
-- ---------------------------------------------------------------------------
-- gametime.mjs 的錨點（台灣 2026-01-01 00:00），週期第 105 分鐘起至次輪第 15 分鐘前。
create or replace function public.hidden_game_night(p_at timestamptz)
returns boolean language sql immutable strict set search_path = pg_catalog
as $$
  select m < 900 or m >= 6300
  from (select mod(mod(extract(epoch from (p_at - timestamptz '2025-12-31 16:00:00+00')), 7200) + 7200, 7200) as m) t
$$;
revoke all on function public.hidden_game_night(timestamptz) from public, anon, authenticated;

create or replace function public.hidden_clock()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'now', floor(extract(epoch from t) * 1000),
    'hour', extract(hour from t at time zone 'Asia/Taipei')::int,
    'day', ((t at time zone 'Asia/Taipei') - interval '5 hours')::date,
    'night', public.hidden_game_night(t),
    'weather', public.hidden_weather_kind(t))
  from (select clock_timestamp() as t) clock;
$$;

-- 內部用：已登入而且綁了 Google 才回帳號（電子郵件帳號、匿名帳號都不行）
--   v8（12-21 審查）：只看伺服器的 auth.identities，不看權杖裡的 is_anonymous。Supabase 文件：訪客綁定之後，手上的權杖
--   在重新整理工作階段之前仍是 is_anonymous: true；看權杖的話，剛綁定的訪客交件會一直回 need_google（保留快到期時可能因此過期）。
--   匿名帳號沒有任何身分；一綁上 Google 身分就不再是匿名帳號，所以只看身分表就夠了。
create or replace function public.hidden_account()
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare v_uid uuid := auth.uid();
begin
  if v_uid is null then return null; end if;
  if not exists (select 1 from auth.identities i where i.user_id = v_uid and i.provider = 'google') then return null; end if;
  return v_uid;
end;
$$;

-- v7 內部用：任何已登入的帳號（含訪客、匿名登入）。訪客可以擲骰、保留名額、做任務；完成發獎仍要 hidden_account（綁 Google）
create or replace function public.hidden_player()
returns uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$ select auth.uid() $$;


-- v6：(帳號, 角色) 是否已綁定（內部用，不開放給前端）
create or replace function public.hidden_char_ok(p_uid uuid, p_cid text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.hidden_chars c where c.cid = p_cid and c.uid = p_uid);
$$;

-- v6：登記角色（第一次登記時綁定到目前帳號；同一角色不能再綁到別的帳號）
--   用 auth.uid()（訪客也可以登記：角色一建立就先綁，避免角色編號外流後被別人搶先綁走；訪客轉 Google 時 uid 不變，綁定照舊有效）
--   回 ok（已是自己的）／taken（已綁在別的帳號）／limit（一個帳號最多 20 個角色）／need_login／bad
create or replace function public.hidden_bind_char(p_cid text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := auth.uid();
  v_cid   text := coalesce(p_cid, '');
  v_owner uuid;
  v_n     int;
  v_mine  boolean := false;
  v_other boolean := false;
begin
  if v_uid is null then return jsonb_build_object('result', 'need_login'); end if;
  if v_cid !~ '^[A-Za-z0-9_-]{1,32}$' then return jsonb_build_object('result', 'bad'); end if;
  perform pg_advisory_xact_lock(hashtext('hidden_bind:' || v_uid::text));
  select uid into v_owner from public.hidden_chars where cid = v_cid;
  if found then
    return jsonb_build_object('result', case when v_owner = v_uid then 'ok' else 'taken' end);
  end if;
  -- v8（12-21 審查 P2）：還沒登記的角色編號，出現在別的帳號的雲端存檔、卻不在自己的存檔 → taken（不讓知道別人角色編號的人搶先登記）。
  --   自己的存檔也有（例如同一台電腦換帳號沿用舊角色）或誰的存檔都沒有（剛建的角色）→ 照原本先登記先得。沒有 players 表就跳過。
  if to_regclass('public.players') is not null then
    select coalesce(bool_or(p.user_id = v_uid), false), coalesce(bool_or(p.user_id <> v_uid), false) into v_mine, v_other
      from public.players p
     where v_cid in (p.data #>> '{map1,cid}', p.data #>> '{map1,ls,rc_cid}', p.data #>> '{map1pos,cid}');
    if v_other and not v_mine then return jsonb_build_object('result', 'taken', 'why', 'save'); end if;
  end if;
  select count(*) into v_n from public.hidden_chars where uid = v_uid;
  if v_n >= 20 then return jsonb_build_object('result', 'limit'); end if;
  insert into public.hidden_chars (cid, uid) values (v_cid, v_uid) on conflict (cid) do nothing;
  select uid into v_owner from public.hidden_chars where cid = v_cid;
  return jsonb_build_object('result', case when v_owner = v_uid then 'ok' else 'taken' end, 'new', v_owner = v_uid);
end;
$$;

-- v6：公開查詢「這些角色持有哪些限定稱號」（給別的玩家畫面核對用；訪客也能查）
--   只回最少資料：角色編號 → { name：完成時登記的角色名, titles：限定稱號 id（ferry／eighth／letter）}
--   只算「名額已完成＋發獎紀錄＋角色確實綁在領獎帳號」的；一次最多 50 個角色
create or replace function public.hidden_titles(p_cids text[])
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('result', 'ok', 'titles',
    coalesce((select jsonb_object_agg(t.cid, jsonb_build_object('name', t.name, 'titles', t.titles))
      from (
        select r.cid, max(s.char_name) as name, jsonb_agg(distinct r.quest order by r.quest) as titles
        from public.hidden_rewards r
        join public.hidden_slots s on s.quest = r.quest and s.slot = r.slot and s.status = 'done' and s.res_id = r.res_id and s.uid = r.uid
        join public.hidden_chars c on c.cid = r.cid and c.uid = r.uid
        where r.cid = any ((coalesce(p_cids, '{}'::text[]))[1:50])
        group by r.cid
      ) t), '{}'::jsonb));
$$;
-- v9（12-21 0.17）：公開查詢「這些角色伺服器發過哪些限定外觀」（別的玩家畫面上的斗笠、提燈、郵差包核對用；訪客也能查）
--   跟 hidden_titles 同一個條件：名額已完成＋發獎紀錄（保留編號、帳號都相同）＋角色確實綁在領獎帳號；一次最多 50 個角色。
--   只回最少資料：角色編號 → { name：完成時登記的角色名, cosmetics：限定外觀 id }（不回帳號、時間、名額序號、發獎記號）。
--   任務 → 外觀照 hidden_quests.json 的 reward.cosmetic（map/dev/game/cosmetics.mjs 的 id）。
create or replace function public.hidden_cosmetics(p_cids text[])
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object('result', 'ok', 'cosmetics',
    coalesce((select jsonb_object_agg(t.cid, jsonb_build_object('name', t.name, 'cosmetics', t.cosmetics))
      from (
        select r.cid, max(s.char_name) as name, jsonb_agg(distinct m.cosmetic order by m.cosmetic) as cosmetics
        from public.hidden_rewards r
        join (values ('ferry', 'ferry_hat'), ('eighth', 'tide_lamp'), ('letter', 'mail_bag')) as m(quest, cosmetic) on m.quest = r.quest
        join public.hidden_slots s on s.quest = r.quest and s.slot = r.slot and s.status = 'done' and s.res_id = r.res_id and s.uid = r.uid
        join public.hidden_chars c on c.cid = r.cid and c.uid = r.uid
        where r.cid = any ((coalesce(p_cids, '{}'::text[]))[1:50])
        group by r.cid
      ) t), '{}'::jsonb));
$$;

-- 雨夜投信：記投信角色與時間（同一帳號只留最新一封）
create or replace function public.hidden_letter_post(p_cid text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid  uuid := public.hidden_player();
  v_now  timestamptz := clock_timestamp();
  v_cid  text := left(coalesce(p_cid, ''), 32);
begin
  if v_uid is null then return jsonb_build_object('result', 'need_google'); end if;
  if v_cid = '' then return jsonb_build_object('result', 'bad'); end if;
  if not public.hidden_char_ok(v_uid, v_cid) then return jsonb_build_object('result', 'not_bound'); end if;
  if not public.hidden_game_night(v_now) then return jsonb_build_object('result', 'not_night'); end if;
  if public.hidden_weather_kind(v_now) <> 'rain' then return jsonb_build_object('result', 'not_rain'); end if;
  insert into public.hidden_letters (uid, cid, posted_at) values (v_uid, v_cid, v_now)
  on conflict (uid) do update set cid = excluded.cid, posted_at = excluded.posted_at;
  return jsonb_build_object('result', 'posted', 'posted_at', floor(extract(epoch from v_now) * 1000));
end;
$$;

-- 擲骰＋佔位（同一筆交易）
create or replace function public.hidden_try(p_quest text, p_cid text, p_name text, p_path text default 'explore')
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := public.hidden_player();
  v_now   timestamptz;
  v_day   date;
  v_rate  double precision;
  v_name  text := left(btrim(coalesce(p_name, '')), 24);
  v_cid   text := left(coalesce(p_cid, ''), 32);
  v_path  text := case when p_path = 'bounty' then 'bounty' else 'explore' end;
  v_roll  public.hidden_rolls%rowtype;
  v_slot  public.hidden_slots%rowtype;
  v_post  public.hidden_letters%rowtype;
  v_res   uuid;
  v_hdr   jsonb;
  v_ip    text;
  v_n     int;
  v_guest boolean;
  v_net   text;
begin
  if v_uid is null then return jsonb_build_object('result', 'need_google'); end if;
  case p_quest
    when 'ferry'  then v_rate := 0.20;
    when 'eighth' then v_rate := 0.10;
    when 'letter' then v_rate := 0.05;
    else return jsonb_build_object('result', 'bad');
  end case;
  if v_cid = '' then return jsonb_build_object('result', 'bad'); end if;
  if not public.hidden_char_ok(v_uid, v_cid) then return jsonb_build_object('result', 'not_bound'); end if;
  if v_name = '' then v_name := '無名旅人'; end if;

  perform pg_advisory_xact_lock(hashtext('hidden:' || p_quest));
  -- 等鎖之後才取時間（now() 是交易開始時間）
  v_now := clock_timestamp();
  v_day := ((v_now at time zone 'Asia/Taipei') - interval '5 hours')::date;

  select * into v_slot from public.hidden_slots where quest = p_quest and uid = v_uid;
  if found then
    -- v5：同帳號的名額屬於另一個角色（完成或保留中）：這個角色不能接手、不能領獎
    if v_slot.cid is distinct from v_cid and (v_slot.status = 'done' or v_slot.held_until > v_now) then
      return jsonb_build_object('result', 'other_char', 'status', v_slot.status);
    end if;
    if v_slot.status = 'done' then return jsonb_build_object('result', 'owned', 'slot', v_slot.slot); end if;
    if v_slot.held_until > v_now then
      return jsonb_build_object('result', 'held', 'slot', v_slot.slot, 'res_id', v_slot.res_id, 'progress', v_slot.progress,
        'held_until', floor(extract(epoch from v_slot.held_until) * 1000));
    end if;
    update public.hidden_slots set status = 'free', uid = null, res_id = null, cid = null, char_name = null, held_until = null, progress = '{}'::jsonb, guest_net = null
      where quest = p_quest and slot = v_slot.slot;
  end if;

  select * into v_roll from public.hidden_rolls where uid = v_uid and quest = p_quest and day = v_day;
  if found then
    return jsonb_build_object('result', v_roll.result, 'again', true, 'slot', v_roll.slot);
  end if;

  -- 只有新探索擲骰檢查夜晚，重試與已保留的結果可跨時段取回。
  if p_quest = 'eighth' and v_path = 'explore' and not public.hidden_game_night(v_now) then
    return jsonb_build_object('result', 'not_night');
  end if;

  if p_quest = 'letter' then
    select * into v_post from public.hidden_letters where uid = v_uid;
    if not found or v_post.cid <> v_cid or v_now < v_post.posted_at + interval '23 hours' or v_now > v_post.posted_at + interval '25 hours' then
      return jsonb_build_object('result', 'not_ready');
    end if;
  end if;

  update public.hidden_slots set status = 'free', uid = null, res_id = null, cid = null, char_name = null, held_until = null, progress = '{}'::jsonb, guest_net = null
    where quest = p_quest and status = 'held' and held_until <= v_now;
  select * into v_slot from public.hidden_slots where quest = p_quest and status = 'free' order by slot limit 1 for update skip locked;
  if not found then
    -- v8（12-21 審查 P2）：沒有空位、但還有人「保留中」（還沒做完）＝名額還沒滿：回 busy（不寫擲骰紀錄、不算訪客次數）。
    --   前端不能記成「名額已滿」：保留的人 48 小時內沒做完，名額放回後還能再試。全部位置都「已完成」才回 full。
    if exists (select 1 from public.hidden_slots where quest = p_quest and status = 'held') then
      return jsonb_build_object('result', 'busy');
    end if;
    return jsonb_build_object('result', 'full',
      'names', (select coalesce(jsonb_agg(char_name order by slot), '[]'::jsonb) from public.hidden_slots where quest = p_quest and status = 'done'));
  end if;

  -- v7：訪客（沒綁 Google）同一個網路、同一遊戲日、同一任務最多試 3 次（防止開很多訪客刷擲骰）。
  --   位址取自 Supabase 轉進來的請求標頭（cf-connecting-ip → x-real-ip → x-forwarded-for 第一個；前兩個由代理設定，玩家改不了），只存雜湊；
  --   IPv6 以 /64 網段計算（同一個家用網路可以隨意換尾碼）；拿不到位址時不限制（不擋人；檔頭有確認方法）。
  --   Google 帳號本來就每個帳號每天一次，不受這個限制。
  v_guest := public.hidden_account() is null;
  if v_guest then
    begin
      v_hdr := nullif(current_setting('request.headers', true), '')::jsonb;
    exception when others then v_hdr := null;
    end;
    -- v8（審查 P3）：取第一個「不是空字串」的標頭（原本 cf-connecting-ip 是空字串時整個不限制）
    v_ip := coalesce(nullif(btrim(v_hdr ->> 'cf-connecting-ip'), ''), nullif(btrim(v_hdr ->> 'x-real-ip'), ''),
                     nullif(btrim(split_part(coalesce(v_hdr ->> 'x-forwarded-for', ''), ',', 1)), ''));
    if v_ip is not null then
      begin
        -- v8：IPv4 對應的 IPv6（::ffff:a.b.c.d）照單一位址算（原本取 /64 會讓所有這種位址變成同一個網路 ::/64）
        v_ip := case when family(v_ip::inet) = 6 and not (v_ip::inet <<= '::ffff:0:0/96'::inet) then network(set_masklen(v_ip::inet, 64))::text else host(v_ip::inet) end;
      exception when others then null; -- 不是合法位址：照原字串算
      end;
      -- v9（12-21 製作人定案）：同一個網路同一時間最多 1 個訪客保留名額。已經有一個訪客保留中（任何任務、還沒過期、
      --   保留的帳號還沒綁 Google）→ 一律沒中：回應跟一般沒中完全相同（不說原因），不寫擲骰紀錄、不算訪客次數（保留結束後當天還能試）。
      --   網路雜湊不含日期（保留跨天）；跨任務的併發用網路鎖排隊（每筆請求只拿一把任務鎖、之後才拿網路鎖，不會互卡）。
      v_net := md5('net|' || v_ip);
      perform pg_advisory_xact_lock(hashtext('hidden_net:' || v_net));
      if exists (select 1 from public.hidden_slots s
                  where s.guest_net = v_net and s.status = 'held' and s.held_until > clock_timestamp()
                    and not exists (select 1 from auth.identities i where i.user_id = s.uid and i.provider = 'google')) then
        return jsonb_build_object('result', 'lose');
      end if;
      delete from public.hidden_guest_rolls where day < v_day - 1;
      select n into v_n from public.hidden_guest_rolls where day = v_day and ip_hash = md5(v_day::text || '|' || v_ip) and quest = p_quest;
      if coalesce(v_n, 0) >= 3 then return jsonb_build_object('result', 'guest_limit'); end if;
      insert into public.hidden_guest_rolls (day, ip_hash, quest, n) values (v_day, md5(v_day::text || '|' || v_ip), p_quest, 1)
      on conflict (day, ip_hash, quest) do update set n = public.hidden_guest_rolls.n + 1;
    end if;
  end if;
  if p_quest = 'letter' then delete from public.hidden_letters where uid = v_uid; end if;
  -- v9（12-21 製作人定案）：每個任務的最後一個空位只給已綁 Google 的帳號。訪客擲中、但這個任務只剩這一個空位 → 當作沒中：
  --   照一般沒中寫擲骰紀錄（今天不能再擲）、回應完全相同（不說原因）。郵筒只有 1 個位置，所以訪客擲不到郵筒。
  if random() >= v_rate or (v_guest and (select count(*) from public.hidden_slots where quest = p_quest and status = 'free') <= 1) then
    insert into public.hidden_rolls (uid, quest, day, result, cid, path) values (v_uid, p_quest, v_day, 'lose', v_cid, v_path);
    return jsonb_build_object('result', 'lose');
  end if;
  v_res := gen_random_uuid();
  update public.hidden_slots set status = 'held', uid = v_uid, res_id = v_res, cid = v_cid, char_name = v_name,
         held_until = v_now + interval '48 hours', progress = '{}'::jsonb, done_at = null, guest_net = case when v_guest then v_net end
    where quest = p_quest and slot = v_slot.slot and status = 'free';
  -- v8（審查，多一道保險）：位置在這之間被別人拿走（正常有排隊鎖不會發生）就整筆回滾，不回 win
  if not found then raise exception 'hidden_try: slot % of % was taken', v_slot.slot, p_quest; end if;
  insert into public.hidden_rolls (uid, quest, day, result, slot, cid, path) values (v_uid, p_quest, v_day, 'win', v_slot.slot, v_cid, v_path);
  return jsonb_build_object('result', 'win', 'slot', v_slot.slot, 'res_id', v_res, 'held_until', floor(extract(epoch from v_now + interval '48 hours') * 1000));
end;
$$;

-- 保留中的進度（核對保留編號）：步驟只能「原步重送」或「前進一步」，範圍 0～該任務最終步驟；
--   其他（跳步、倒退、超出範圍）一律拒絕，並回傳伺服器記的步驟，前端從那一步接著依序重送
create or replace function public.hidden_progress(p_quest text, p_res uuid, p_step int, p_cid text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := public.hidden_player();
  v_slot  public.hidden_slots%rowtype;
  v_final int := case p_quest when 'ferry' then 4 when 'eighth' then 2 when 'letter' then 4 else null end;
  v_cur   int;
begin
  if v_uid is null then return jsonb_build_object('result', 'need_google'); end if;
  if v_final is null or p_step is null or p_step < 0 or p_step > v_final then return jsonb_build_object('result', 'bad'); end if;
  if not public.hidden_char_ok(v_uid, left(coalesce(p_cid, ''), 32)) then return jsonb_build_object('result', 'not_bound'); end if;
  perform pg_advisory_xact_lock(hashtext('hidden:' || p_quest));
  select * into v_slot from public.hidden_slots where quest = p_quest and uid = v_uid and res_id = p_res for update;
  if not found or v_slot.cid is distinct from left(coalesce(p_cid, ''), 32) then return jsonb_build_object('result', 'expired'); end if;
  if v_slot.status = 'done' then return jsonb_build_object('result', 'done'); end if;
  if v_slot.status <> 'held' or v_slot.held_until <= clock_timestamp() then return jsonb_build_object('result', 'expired'); end if;
  v_cur := coalesce((v_slot.progress ->> 'step')::int, -1);
  if p_step = v_cur then return jsonb_build_object('result', 'ok', 'step', v_cur); end if;
  if p_step <> v_cur + 1 then return jsonb_build_object('result', 'bad_step', 'step', v_cur); end if;
  update public.hidden_slots set progress = jsonb_build_object('step', p_step) where quest = p_quest and slot = v_slot.slot;
  return jsonb_build_object('result', 'ok', 'step', p_step);
end;
$$;

-- 完成：核對當次保留、角色、最終步驟、期限（鎖內用 clock_timestamp()）
create or replace function public.hidden_finish(p_quest text, p_res uuid, p_cid text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid   uuid := public.hidden_player();
  v_slot  public.hidden_slots%rowtype;
  v_rew   public.hidden_rewards%rowtype;
  v_final int := case p_quest when 'ferry' then 4 when 'eighth' then 2 when 'letter' then 4 else null end;
begin
  if v_uid is null then return jsonb_build_object('result', 'need_google'); end if;
  if v_final is null then return jsonb_build_object('result', 'bad'); end if;
  if not public.hidden_char_ok(v_uid, left(coalesce(p_cid, ''), 32)) then return jsonb_build_object('result', 'not_bound'); end if;
  perform pg_advisory_xact_lock(hashtext('hidden:' || p_quest));
  select * into v_slot from public.hidden_slots where quest = p_quest and uid = v_uid and res_id = p_res for update;
  if not found or v_slot.cid is distinct from left(coalesce(p_cid, ''), 32) then
    return jsonb_build_object('result', 'expired');
  end if;
  if v_slot.status = 'held' then
    if v_slot.held_until <= clock_timestamp() then return jsonb_build_object('result', 'expired'); end if;
    -- 進度必須恰好等於最終步驟（hidden_progress 只能一步一步前進，不會超過）
    if coalesce((v_slot.progress ->> 'step')::int, -1) <> v_final then return jsonb_build_object('result', 'not_finished', 'step', coalesce((v_slot.progress ->> 'step')::int, -1)); end if;
    -- v7：訪客做完了，但要已綁定 Google 才完成、發獎；名額照樣保留到期限（期限內綁定後再叫一次）
    if public.hidden_account() is null then
      return jsonb_build_object('result', 'need_google', 'held_until', floor(extract(epoch from v_slot.held_until) * 1000));
    end if;
    update public.hidden_slots set status = 'done', done_at = clock_timestamp(), held_until = null, guest_net = null where quest = p_quest and slot = v_slot.slot;
  end if;
  insert into public.hidden_rewards (quest, slot, uid, res_id, cid) values (p_quest, v_slot.slot, v_uid, p_res, v_slot.cid) on conflict do nothing;
  select * into v_rew from public.hidden_rewards where quest = p_quest and slot = v_slot.slot;
  if v_rew.res_id <> p_res or v_rew.uid <> v_uid or v_rew.cid is distinct from v_slot.cid then return jsonb_build_object('result', 'expired'); end if;
  return jsonb_build_object('result', 'done', 'slot', v_slot.slot, 'parts', v_rew.parts);
end;
$$;

-- 發獎記號：只認「位置仍屬於自己、已完成、保留編號相同」
create or replace function public.hidden_reward_ack(p_quest text, p_res uuid, p_part text, p_cid text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.hidden_account();
  v_cid text := left(coalesce(p_cid, ''), 32);
begin
  if v_uid is null or p_part not in ('title', 'cosmetic', 'item') or v_cid = '' then return jsonb_build_object('result', 'bad'); end if;
  if not public.hidden_char_ok(v_uid, v_cid) then return jsonb_build_object('result', 'not_bound'); end if;
  -- v5：只認領獎角色本人（發獎紀錄與名額位置的角色都要相同）
  update public.hidden_rewards r set parts = r.parts || jsonb_build_object(p_part, true)
   where r.quest = p_quest and r.uid = v_uid and r.res_id = p_res and r.cid = v_cid
     and exists (select 1 from public.hidden_slots s where s.quest = r.quest and s.slot = r.slot and s.uid = v_uid and s.res_id = p_res and s.cid = v_cid and s.status = 'done');
  return jsonb_build_object('result', case when found then 'ok' else 'none' end);
end;
$$;

-- 重連：自己的位置（保留編號、進度、發獎記號）、今天各任務的結果、投信角色與時間
create or replace function public.hidden_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid uuid := public.hidden_player();
  v_day date := ((clock_timestamp() at time zone 'Asia/Taipei') - interval '5 hours')::date;
begin
  if v_uid is null then return jsonb_build_object('result', 'need_google'); end if;
  return jsonb_build_object('result', 'ok',
    -- v7：訪客也回自己的位置與今天的結果；google＝已綁 Google（可以完成、領獎）
    'google', public.hidden_account() is not null,
    'slots', (select coalesce(jsonb_agg(jsonb_build_object('quest', s.quest, 'slot', s.slot, 'status', s.status, 'res_id', s.res_id, 'cid', s.cid,
                'progress', s.progress, 'expired', s.status = 'held' and s.held_until <= clock_timestamp(),
                'held_until', floor(extract(epoch from s.held_until) * 1000), 'parts', r.parts)), '[]'::jsonb)
              from public.hidden_slots s left join public.hidden_rewards r on r.quest = s.quest and r.slot = s.slot and r.res_id = s.res_id
              where s.uid = v_uid),
    -- v5：權威持有清單——這個帳號各角色實際拿到的限定獎勵（前端只照自己角色 cid 的紀錄恢復）
    'rewards', (select coalesce(jsonb_agg(jsonb_build_object('quest', r.quest, 'slot', r.slot, 'cid', r.cid, 'parts', r.parts)), '[]'::jsonb)
                from public.hidden_rewards r
                join public.hidden_slots s using (quest, slot, uid, res_id, cid)
                join public.hidden_chars c on c.cid = r.cid and c.uid = r.uid
                where r.uid = v_uid and s.status = 'done'),
    'today', (select coalesce(jsonb_object_agg(quest, result), '{}'::jsonb) from public.hidden_rolls where uid = v_uid and day = v_day),
    'letter', (select jsonb_build_object('cid', cid, 'posted_at', floor(extract(epoch from posted_at) * 1000)) from public.hidden_letters where uid = v_uid));
end;
$$;

-- 舊版的函式簽名一併移除，避免留下沒核對保留編號（v2）或領獎角色（v4）的入口
drop function if exists public.hidden_progress(text, int);
drop function if exists public.hidden_finish(text);
drop function if exists public.hidden_reward_ack(text, text);
drop function if exists public.hidden_progress(text, uuid, int);
drop function if exists public.hidden_reward_ack(text, uuid, text);

-- 執行權：先全部撤銷，再逐一授權（Supabase 預設會把新函式的執行權給 anon、authenticated）
revoke all on function public.hidden_char_ok(uuid, text), public.hidden_bind_char(text), public.hidden_titles(text[]), public.hidden_cosmetics(text[]), public.hidden_player() from public, anon, authenticated;
revoke all on function public.hidden_u32_mul(bigint, bigint), public.hidden_weather_kind(timestamptz), public.hidden_clock(),
  public.hidden_account(), public.hidden_letter_post(text), public.hidden_try(text, text, text, text), public.hidden_progress(text, uuid, int, text),
  public.hidden_finish(text, uuid, text), public.hidden_reward_ack(text, uuid, text, text), public.hidden_status() from public, anon, authenticated;
grant execute on function public.hidden_clock() to authenticated;
grant execute on function public.hidden_letter_post(text) to authenticated;
grant execute on function public.hidden_try(text, text, text, text) to authenticated;
grant execute on function public.hidden_progress(text, uuid, int, text) to authenticated;
grant execute on function public.hidden_finish(text, uuid, text) to authenticated;
grant execute on function public.hidden_reward_ack(text, uuid, text, text) to authenticated;
grant execute on function public.hidden_status() to authenticated;
grant execute on function public.hidden_bind_char(text) to authenticated;
grant execute on function public.hidden_titles(text[]) to anon, authenticated;
grant execute on function public.hidden_cosmetics(text[]) to anon, authenticated;

-- ---------------------------------------------------------------------------
-- 清測試資料（上線前執行；名額位置保留）
--   update public.hidden_slots set status = 'free', uid = null, res_id = null, cid = null, char_name = null, held_until = null, progress = '{}'::jsonb, done_at = null, guest_net = null;
--   delete from public.hidden_rewards; delete from public.hidden_rolls; delete from public.hidden_letters; delete from public.hidden_guest_rolls;
--   （角色綁定 hidden_chars 不用清：那是帳號↔角色的對應，不是測試名額）
-- 移除（需要時才執行；會刪掉所有名額與紀錄）
--   drop function if exists public.hidden_cosmetics(text[]), public.hidden_titles(text[]), public.hidden_bind_char(text), public.hidden_char_ok(uuid, text), public.hidden_status(), public.hidden_reward_ack(text, uuid, text, text), public.hidden_finish(text, uuid, text),
--     public.hidden_progress(text, uuid, int, text), public.hidden_try(text, text, text, text), public.hidden_letter_post(text),
--     public.hidden_player(), public.hidden_account(), public.hidden_clock(), public.hidden_game_night(timestamptz), public.hidden_weather_kind(timestamptz), public.hidden_u32_mul(bigint, bigint);
--   drop table if exists public.hidden_rewards, public.hidden_rolls, public.hidden_letters, public.hidden_chars, public.hidden_guest_rolls, public.hidden_slots;
-- ---------------------------------------------------------------------------

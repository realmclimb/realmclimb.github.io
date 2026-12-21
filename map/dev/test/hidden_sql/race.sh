#!/bin/sh
# hidden_quota.sql 併發實跑（v8，12-21 審查）：多個連線「同時」呼叫，確認不超賣、不重複發獎。run.sh 呼叫，輸出接在 expected.txt 最後。
#   用法（單獨跑）：PGHOST=… PGUSER=postgres sh dev/test/hidden_sql/race.sh [SQL 檔]
#   做法：控制連線先拿住 advisory lock 4242（柵欄），工作連線全部排在 pg_advisory_lock_shared(4242) 上，柵欄一放開就幾乎同時送出。
#   擲骰結果用 setseed 固定（每個工作連線送出前 setseed，hidden_try 裡第一次 random() 就是擲骰）。
#   會建立（先刪除）rc_hidden_race 資料庫。
set -e
D=$(dirname "$0")
SQL=${1:-$D/../../docs/hidden/hidden_quota.sql}
DB=rc_hidden_race
P="psql -X -q -v ON_ERROR_STOP=1"
export PGOPTIONS="-c client_min_messages=warning"
T=$(mktemp -d)
trap 'rm -rf "$T"' EXIT
dropdb --if-exists $DB
createdb $DB
$P -d $DB -f "$D/stub.sql" > /dev/null
$P -d $DB -f "$SQL" > /dev/null
U() { printf '%08d-0000-0000-0000-000000000000' "$1"; }
# 使用者：1～60 綁 Google，61～80 是訪客；每人一個已登記的角色 c<編號>
$P -d $DB -c "insert into auth.users select (lpad(i::text, 8, '0') || '-0000-0000-0000-000000000000')::uuid from generate_series(1, 80) i;
  insert into auth.identities select (lpad(i::text, 8, '0') || '-0000-0000-0000-000000000000')::uuid, 'google' from generate_series(1, 60) i;
  insert into public.hidden_chars select 'c' || i, (lpad(i::text, 8, '0') || '-0000-0000-0000-000000000000')::uuid from generate_series(1, 80) i;"
# 找固定擲骰結果的種子：WIN＝第一個 random() < 0.05（三個任務都中）、LOSE＝第一個 random() ≥ 0.2（三個任務都沒中）
seed() { $P -At -d $DB -c "do \$\$ declare c double precision; r double precision; begin for i in 1..5000 loop c := i / 5001.0; perform setseed(c); r := random(); if r >= $1 and r < $2 then perform set_config('t.seed', c::text, false); return; end if; end loop; end \$\$; select current_setting('t.seed');"; }
WIN=$(seed 0 0.05)
LOSE=$(seed 0.2 1)
# race 名稱 指令...：每個指令是一個工作連線要執行的 SQL（同一個柵欄放開）
race() {
  name=$1
  shift
  rm -f "$T"/w_*
  psql -X -q -d $DB -c "select pg_advisory_lock(4242), pg_sleep(1.5)" > /dev/null &
  ctl=$!
  n=0
  until [ "$($P -At -d $DB -c "select count(*) from pg_locks where locktype = 'advisory' and objid = 4242 and granted and mode = 'ExclusiveLock'")" = 1 ]; do
    n=$((n + 1))
    [ $n -lt 200 ] || { echo "柵欄拿不到"; exit 1; }
    sleep 0.05
  done
  i=0
  for q in "$@"; do
    i=$((i + 1))
    (psql -X -q -At -d $DB -c "select pg_advisory_lock_shared(4242); select pg_advisory_unlock_shared(4242);" -c "set role authenticated" -c "$q" 2>&1 | grep -v '^$' | grep -v '^t$' | sed 's/^psql:.*ERROR: */ERROR: /' > "$T/w_$i") &
  done
  wait $ctl
  wait
  printf '%s|' "$name"
  cat "$T"/w_* | sort | uniq -c | awk '{ a[NR] = $2 "×" $1 } END { for (i = 1; i <= NR; i++) printf "%s%s", a[i], (i < NR ? " " : "") }'
  echo
}
as() { echo "set test.uid = '$(U "$1")'; set test.jwt = '${2:-}'; set request.headers = '${3:-}'; select setseed(${4:-$WIN});"; }

# R1：渡船只剩最後一個空位（其他四個別人保留中），8 個 Google 帳號同時擲中 → 只有 1 個 win，其他 busy
$P -d $DB -c "update public.hidden_slots set status = 'held', uid = (lpad(slot::text, 8, '0') || '-0000-0000-0000-000000000000')::uuid, res_id = gen_random_uuid(), cid = 'c' || slot, char_name = '保' || slot, held_until = clock_timestamp() + interval '1 hour' where quest = 'ferry' and slot <= 4"
set --
for i in 11 12 13 14 15 16 17 18; do set -- "$@" "$(as $i) select public.hidden_try('ferry', 'c$i', 'n$i') ->> 'result'"; done
race 'R1 八人同時搶最後一個位置' "$@"
$P -At -d $DB -c "select 'R1 位置與紀錄', (select count(*) from public.hidden_slots where quest = 'ferry' and status = 'held'), (select count(*) from public.hidden_rolls where quest = 'ferry'), (select count(distinct uid) from public.hidden_slots where quest = 'ferry')"

# R2：同一個帳號開 8 個分頁同時擲（第八盞燈）→ 1 個 win、7 個 held；這個帳號只佔 1 個位置、1 筆擲骰紀錄
set --
for k in 1 2 3 4 5 6 7 8; do set -- "$@" "$(as 21) select public.hidden_try('eighth', 'c21', 'n21') ->> 'result'"; done
race 'R2 同一帳號八個分頁同時擲' "$@"
$P -At -d $DB -c "select 'R2 位置與紀錄', (select count(*) from public.hidden_slots where quest = 'eighth' and uid = '$(U 21)'), (select count(*) from public.hidden_rolls where uid = '$(U 21)')"

# R3：同一個保留，8 個分頁同時交件（進度先送到最終步驟）→ 全部 done、發獎紀錄只有 1 筆；同時送三種領獎記號 → 三個都記到
RES=$($P -At -d $DB -c "select res_id from public.hidden_slots where quest = 'eighth' and uid = '$(U 21)'")
$P -At -d $DB -c "set role authenticated" -c "set test.uid = '$(U 21)'" -c "select public.hidden_progress('eighth', '$RES', s, 'c21') ->> 'result' from generate_series(0, 2) s" > /dev/null
set --
for k in 1 2 3 4 5 6 7 8; do set -- "$@" "$(as 21) select public.hidden_finish('eighth', '$RES', 'c21') ->> 'result'"; done
race 'R3 同一保留八個分頁同時交件' "$@"
set --
for p in title cosmetic item title cosmetic item; do set -- "$@" "$(as 21) select public.hidden_reward_ack('eighth', '$RES', '$p', 'c21') ->> 'result'"; done
race 'R3 同時送領獎記號' "$@"
$P -At -d $DB -c "select 'R3 發獎紀錄', count(*), max(parts::text) from public.hidden_rewards where quest = 'eighth'"

# R4：同一個網路 8 個訪客同時擲（都沒中）→ 3 個 lose、5 個 guest_limit；次數表 n＝3
set --
for i in 61 62 63 64 65 66 67 68; do set -- "$@" "$(as $i '{"is_anonymous": true}' '{"cf-connecting-ip": "203.0.113.99"}' "$LOSE") select public.hidden_try('eighth', 'c$i', 'g$i') ->> 'result'"; done
race 'R4 同一網路八個訪客同時擲' "$@"
$P -At -d $DB -c "select 'R4 次數', string_agg(quest || ':' || n, ',') from public.hidden_guest_rolls"

# R5：兩個帳號同時登記同一批（還沒登記的）角色 → 每個角色只有一個帳號拿到
set --
for c in 1 2 3 4 5 6; do for who in 31 32; do set -- "$@" "$(as $who) select public.hidden_bind_char('race$c') ->> 'result'"; done; done
race 'R5 兩個帳號同時登記同一批角色' "$@"
$P -At -d $DB -c "select 'R5 綁定', count(*), count(distinct cid) from public.hidden_chars where cid like 'race%'"

#!/bin/sh
# hidden_quota.sql（v6 起）本機實跑（PostgreSQL 14 以上；不連 Supabase）。
# 用法：在 map/ 底下  PGHOST=/tmp/pgh PGUSER=postgres sh dev/test/hidden_sql/run.sh
#   最後跟 expected.txt 比對（一致就印「一致」，不一致印出差異、結束碼 1；中途出錯印出到出錯為止的輸出、結束碼非 0）。
#   會建立（先刪除）rc_hidden_fresh、rc_hidden_upgrade、rc_hidden_v6up、rc_hidden_v8up、rc_hidden_race（併發，race.sh）五個資料庫。
#   v5 檔取自提交 89bba8f、v6 取自 f3223a6、v8 取自 3e0737f（可用 V5=、V6=、V8= 指定檔案）；SQL= 可指定要測的檔案（預設 dev/docs/hidden/hidden_quota.sql）。
set -e
D=$(dirname "$0")
SQL=${SQL:-$D/../../docs/hidden/hidden_quota.sql}
OUT=$(mktemp)
TMPS="$OUT" # 這次建立的暫存檔，結束時刪掉（硬碟空間小；v8 前每跑一次會留下三個暫存檔）
trap 'rc=$?; if [ $rc -ne 0 ]; then cat "$OUT"; echo "== 執行失敗（結束碼 $rc）"; fi; rm -f $TMPS' EXIT
if [ -z "$V5" ]; then V5=$(mktemp); TMPS="$TMPS $V5"; fi
[ -s "$V5" ] || git show 89bba8f:map/dev/docs/hidden/hidden_quota.sql > "$V5"
if [ -z "$V6" ]; then V6=$(mktemp); TMPS="$TMPS $V6"; fi
[ -s "$V6" ] || git show f3223a6:map/dev/docs/hidden/hidden_quota.sql > "$V6"
if [ -z "$V8" ]; then V8=$(mktemp); TMPS="$TMPS $V8"; fi
[ -s "$V8" ] || git show 3e0737f:map/dev/docs/hidden/hidden_quota.sql > "$V8"
export PGOPTIONS="-c client_min_messages=warning"
P="psql -X -q -v ON_ERROR_STOP=1"
say() { echo "$1" >> "$OUT"; }
run() { "$@" >> "$OUT" 2>&1; }
quiet() { "$@" > /dev/null 2>> "$OUT"; }
for db in rc_hidden_fresh rc_hidden_upgrade rc_hidden_v6up rc_hidden_v8up; do
  dropdb --if-exists $db
  createdb $db
  quiet $P -d $db -f "$D/stub.sql"
done
# v8：全新安裝的資料庫另有雲端存檔表 players 的替身（升級的兩個資料庫沒有 players，測「沒有就跳過」）
quiet $P -d rc_hidden_fresh -f "$D/players_stub.sql"
CHECK="select count(*) filter (where p.proname like 'hidden\_%'), count(*) filter (where p.proname like 'hidden\_%' and p.prosecdef) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'"
TABLES="select string_agg(relname || ':' || relrowsecurity, ' ' order by relname) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'hidden\_%'"
say '== 全新安裝（同一個檔跑兩次）'
quiet $P -d rc_hidden_fresh -f "$SQL"
quiet $P -d rc_hidden_fresh -f "$SQL"
run $P -At -d rc_hidden_fresh -c "$CHECK" -c "$TABLES"
run $P -At -d rc_hidden_fresh -f "$D/fresh_check.sql"
say '== v5 → 目前版本 升級'
quiet $P -d rc_hidden_upgrade -f "$V5"
quiet $P -d rc_hidden_upgrade -f "$D/v5_data.sql"
quiet $P -d rc_hidden_upgrade -f "$SQL"
quiet $P -d rc_hidden_upgrade -f "$SQL"
run $P -At -d rc_hidden_upgrade -c "$CHECK" -c "$TABLES" -c "select cid || '→' || left(uid::text, 2) from public.hidden_chars order by cid"
run $P -At -d rc_hidden_upgrade -f "$D/upgrade_check.sql"
say '== v6 → 目前版本 升級'
quiet $P -d rc_hidden_v6up -f "$V6"
quiet $P -d rc_hidden_v6up -f "$D/v5_data.sql"
quiet $P -d rc_hidden_v6up -f "$SQL"
quiet $P -d rc_hidden_v6up -f "$SQL"
run $P -At -d rc_hidden_v6up -c "$CHECK" -c "$TABLES" -c "select cid || '→' || left(uid::text, 2) from public.hidden_chars order by cid"
run $P -At -d rc_hidden_v6up -f "$D/upgrade_check.sql"
say '== v8 → 目前版本 升級（v9：限定外觀公開查詢）'
quiet $P -d rc_hidden_v8up -f "$V8"
quiet $P -d rc_hidden_v8up -f "$D/v5_data.sql"
quiet $P -d rc_hidden_v8up -f "$SQL"
quiet $P -d rc_hidden_v8up -f "$SQL"
run $P -At -d rc_hidden_v8up -c "$CHECK" -c "$TABLES" -c "select cid || '→' || left(uid::text, 2) from public.hidden_chars order by cid"
run $P -At -d rc_hidden_v8up -f "$D/upgrade_check.sql"
run $P -At -d rc_hidden_v8up -f "$D/cosmetic_check.sql"
say '== 併發（v8：多個連線同時呼叫，race.sh）'
run sh "$D/race.sh" "$SQL"
cat "$OUT"
if diff -u "$D/expected.txt" "$OUT"; then echo '== 與 expected.txt 一致'; else echo '== 與 expected.txt 不一致'; exit 1; fi

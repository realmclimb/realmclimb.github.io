#!/bin/sh
# hidden_quota.sql v6 本機實跑（PostgreSQL 14 以上；不連 Supabase）。
# 用法：在 map/ 底下  PGHOST=/tmp/pgh PGUSER=postgres sh dev/test/hidden_sql/run.sh
#   最後跟 expected.txt 比對（一致就印「一致」，不一致印出差異、結束碼 1）。
#   會建立（先刪除）rc_hidden_fresh、rc_hidden_upgrade 兩個資料庫。v5 檔取自提交 89bba8f（可用 V5=檔案 指定）。
set -e
D=$(dirname "$0")
SQL=${SQL:-$D/../../docs/hidden/hidden_quota.sql}
OUT=$(mktemp)
V5=${V5:-$(mktemp)}
[ -s "$V5" ] || git show 89bba8f:map/dev/docs/hidden/hidden_quota.sql > "$V5"
export PGOPTIONS="-c client_min_messages=warning"
P="psql -X -q -v ON_ERROR_STOP=1"
for db in rc_hidden_fresh rc_hidden_upgrade; do
  dropdb --if-exists $db
  createdb $db
  $P -d $db -f "$D/stub.sql"
done
CHECK="select count(*) filter (where p.proname like 'hidden\_%'), count(*) filter (where p.proname like 'hidden\_%' and p.prosecdef) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public'"
TABLES="select string_agg(relname || ':' || relrowsecurity, ' ' order by relname) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' and relname like 'hidden\_%'"
{
echo '== 全新安裝（同一個檔跑兩次）'
$P -d rc_hidden_fresh -f "$SQL" > /dev/null
$P -d rc_hidden_fresh -f "$SQL" > /dev/null
$P -At -d rc_hidden_fresh -c "$CHECK" -c "$TABLES"
$P -At -d rc_hidden_fresh -f "$D/fresh_check.sql" 2>&1
echo '== v5 → v6 升級'
$P -d rc_hidden_upgrade -f "$V5" > /dev/null
$P -d rc_hidden_upgrade -f "$D/v5_data.sql" > /dev/null
$P -d rc_hidden_upgrade -f "$SQL" > /dev/null
$P -d rc_hidden_upgrade -f "$SQL" > /dev/null
$P -At -d rc_hidden_upgrade -c "$CHECK" -c "$TABLES" -c "select cid || '→' || left(uid::text, 2) from public.hidden_chars order by cid"
$P -At -d rc_hidden_upgrade -f "$D/upgrade_check.sql" 2>&1
} > "$OUT" 2>&1
cat "$OUT"
if diff -u "$D/expected.txt" "$OUT"; then echo '== 與 expected.txt 一致'; else echo '== 與 expected.txt 不一致'; exit 1; fi

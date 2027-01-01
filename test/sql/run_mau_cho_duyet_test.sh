#!/bin/bash
# SPEC-032: áp migration hai lần + test + quay lui trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql); trap 'rm -f "$f"' EXIT
strip() { grep -vE '^\s*(begin|commit);\s*$' "$1"; }
m=sql/mau_cho_duyet_20270101
{ echo "begin; set local lock_timeout = '5s';"; strip $m.sql; strip $m.sql; cat test/sql/mau_cho_duyet_test.sql; strip ${m}_quay_lui.sql
  echo "insert into _t select pg_temp.dem('anon', 'select count(*) from public.water_reports where sample_code like ''CD-%''') = '3', 'quay lui: anon doc nhu cu';"
  echo "insert into _t select count(*) = 10, 'du so muc kiem: ' || count(*) from _t;"
  echo "select count(*) filter (where ok) dat, count(*) filter (where ok is not true) loi, jsonb_agg(name order by name) filter (where ok is not true) muc_loi, jsonb_agg(name order by name) filter (where ok) muc_dat from _t;"; echo "rollback;"; } > "$f"
kq=$(supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating")
echo "$kq"; grep -q '"loi": 0' <<< "$kq" # có mục lỗi thì thoát mã 1

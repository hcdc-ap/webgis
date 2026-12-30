#!/bin/bash
# SPEC-031: quay lui, áp migration hai lần + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql); trap 'rm -f "$f"' EXIT
strip() { grep -vE '^\s*(begin|commit);\s*$' "$1"; }
m=sql/xem_mau_theo_don_vi_20261231
{ echo "begin; set local lock_timeout = '5s';"; strip ${m}_quay_lui.sql; strip $m.sql; strip $m.sql; cat test/sql/xem_mau_theo_don_vi_test.sql; echo "rollback;"; } > "$f"
kq=$(supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating")
echo "$kq"; grep -q '"loi": 0' <<< "$kq" # có mục lỗi thì thoát mã 1

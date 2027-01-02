#!/bin/bash
# SPEC-018 đợt 1: áp 3 tệp (2 lần, kiểm idempotent) + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql); trap 'rm -f "$f"' EXIT
m="sql/delphi_round2_20261212.sql sql/ahp_server_validation_20261211.sql sql/delphi_ahp_de_cuong_20261225.sql"
strip() { grep -vE '^\s*(begin|commit);\s*$' "$1"; } # SPEC-032: bọc lại 22 hàm để test đi qua hàm trung gian như trên CSDL thật
{ echo "begin;"; cat $m $m; strip sql/de_cuong_a_20270102.sql; strip sql/de_cuong_b_20270102.sql; strip sql/boc_ham_definer_20261231.sql; cat "${1:-test/sql/delphi_ahp_de_cuong_test.sql}"; echo "rollback;"; } > "$f"
supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -25

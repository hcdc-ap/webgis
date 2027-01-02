#!/bin/bash
# Áp migration + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại dữ liệu/hàm).
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql)
strip() { grep -vE '^\s*(begin|commit);\s*$' "$1"; } # SPEC-032: bọc lại 22 hàm để test đi qua hàm trung gian như trên CSDL thật
{ echo "begin;"; cat sql/delphi_round2_20261212.sql; strip sql/de_cuong_a_20270102.sql; strip sql/de_cuong_b_20270102.sql; strip sql/boc_ham_definer_20261231.sql; cat test/sql/delphi_round2_test.sql; echo "rollback;"; } > "$f"
supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -25
rm -f "$f"

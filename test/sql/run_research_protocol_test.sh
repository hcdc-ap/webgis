#!/bin/bash
# SPEC-018 đợt 2, 3 và SPEC-021: áp ba migration (2 lần, kiểm idempotent) + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql); trap 'rm -f "$f"' EXIT
strip() { grep -vE '^\s*(begin|commit);\s*$' "$1"; } # SPEC-032: bọc lại 22 hàm để test đi qua hàm trung gian như trên CSDL thật
{ echo "begin; set local lock_timeout = '5s';"; cat sql/research_protocol_20261225.sql sql/research_validation_20261225.sql sql/research_bam_de_cuong_20261226.sql sql/research_protocol_20261225.sql sql/research_validation_20261225.sql sql/research_bam_de_cuong_20261226.sql; strip sql/de_cuong_b_20270102.sql; strip sql/de_cuong_c_20270102.sql; strip sql/boc_ham_definer_20261231.sql; cat test/sql/research_protocol_test.sql; echo "rollback;"; } > "$f"
supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -25

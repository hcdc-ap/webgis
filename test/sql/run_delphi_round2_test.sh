#!/bin/bash
# Áp migration + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại dữ liệu/hàm).
set -e; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql)
{ echo "begin;"; cat sql/delphi_round2_20261212.sql; cat test/sql/delphi_round2_test.sql; echo "rollback;"; } > "$f"
supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -25
rm -f "$f"

#!/bin/bash
# Áp migration SPEC-007 + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
set -e -o pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql)
strip() { grep -v '^\s*begin;\s*$' "$1" | grep -v '^\s*commit;\s*$'; }
{ echo "begin;"; strip sql/station_source_20261214.sql; cat test/sql/station_source_test.sql; echo "rollback;"; } > "$f"
out=$(supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -400) || { echo "$out"; rm -f "$f"; exit 1; }
rm -f "$f"
echo "$out"
# đạt khi có kết quả và không dòng nào "ok": false
echo "$out" | grep -q '"ok": true' || { echo "KHÔNG CÓ KẾT QUẢ TEST"; exit 1; }
if echo "$out" | grep -q '"ok": false'; then echo "CÓ KIỂM TRA THẤT BẠI"; exit 1; fi
echo "TẤT CẢ ĐẠT: $(echo "$out" | grep -c '"ok": true')"

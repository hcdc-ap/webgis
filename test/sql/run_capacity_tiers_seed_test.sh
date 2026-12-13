#!/bin/bash
# Áp migration SPEC-008 (kèm SPEC-007 vì idempotent) + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link.
set -e -o pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql)
strip() { grep -v '^\s*begin;\s*$' "$1" | grep -v '^\s*commit;\s*$'; }
{ echo "begin;"; strip sql/station_source_20261214.sql; strip sql/capacity_tiers_seed_20261214.sql; cat test/sql/capacity_tiers_seed_test.sql; echo "rollback;"; } > "$f"
run() { supabase db query --linked -f "$1" 2>&1 | grep -v "new version\|recommend updating" | tail -400; }
out=$(run "$f") || { echo "$out"; rm -f "$f"; exit 1; }
# lượt 2: admin đã có bộ bậc riêng thì seed không được chèn thêm
f2=$(mktemp --suffix=.sql); c=test/sql/capacity_tiers_seed_custom_test.sql
{ echo "begin;"; strip sql/station_source_20261214.sql; strip sql/capacity_tiers_seed_20261214.sql
  sed '/@@SEED@@/,$d' "$c"; strip sql/capacity_tiers_seed_20261214.sql; sed '1,/@@SEED@@/d' "$c"; echo "rollback;"; } > "$f2"
out2=$(run "$f2") || { echo "$out2"; rm -f "$f" "$f2"; exit 1; }
rm -f "$f" "$f2"
out="$out
$out2"
echo "$out"
echo "$out" | grep -q '"ok": true' || { echo "KHÔNG CÓ KẾT QUẢ TEST"; exit 1; }
if echo "$out" | grep -q '"ok": false'; then echo "CÓ KIỂM TRA THẤT BẠI"; exit 1; fi
echo "TẤT CẢ ĐẠT: $(echo "$out" | grep -c '"ok": true')"

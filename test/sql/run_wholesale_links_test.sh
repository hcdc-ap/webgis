#!/bin/bash
# Áp migration SPEC-009 + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link.
set -e -o pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql)
strip() { grep -v '^\s*begin;\s*$' "$1" | grep -v '^\s*commit;\s*$'; }
# áp migration 2 lần: giữa hai lượt admin sửa 1 liên kết và 1 ngoại lệ; lượt hai không được ghi đè
{ echo "begin;"; strip sql/wholesale_links_20261214.sql
  echo "update public.water_wholesale_links set ghi_chu = 'ADMIN-EDIT' where unit_code = 'bwaco-long-dien';"
  echo "update public.water_facility_adjustments set ghi_chu = 'SPEC-009 ADMIN-EDIT' where csccn_id = (select id from public.v_csccn where btrim(csccn_name) = 'SG 8806');"
  strip sql/wholesale_links_20261214.sql; cat test/sql/wholesale_links_test.sql; echo "rollback;"; } > "$f"
out=$(supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -400) || { echo "$out"; rm -f "$f"; exit 1; }
rm -f "$f"
echo "$out"
echo "$out" | grep -q '"ok": true' || { echo "KHÔNG CÓ KẾT QUẢ TEST"; exit 1; }
if echo "$out" | grep -q '"ok": false'; then echo "CÓ KIỂM TRA THẤT BẠI"; exit 1; fi
echo "TẤT CẢ ĐẠT: $(echo "$out" | grep -c '"ok": true')"

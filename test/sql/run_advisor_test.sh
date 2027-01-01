#!/bin/bash
# SPEC-029: áp migration hai lần + test + quay lui trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
# Giới hạn: trạng thái "trước" do chính tệp quay lui tạo ra, nên test không phát hiện được dòng bị thiếu trong tệp quay lui.
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql); trap 'rm -f "$f"' EXIT
strip() { grep -vE '^\s*(begin|commit);\s*$' "$1"; }
{ echo "begin; set local lock_timeout = '5s';"
  strip sql/xem_mau_theo_don_vi_20261231_quay_lui.sql # SPEC-031 áp sau: gỡ trong giao dịch để kiểm đúng trạng thái của spec này
  strip sql/advisor_20261231_quay_lui.sql # CSDL đã áp migration: quay lui trong giao dịch để có trạng thái "trước"
  cat test/sql/advisor_truoc.sql
  strip sql/advisor_20261231.sql; strip sql/advisor_20261231.sql; cat test/sql/advisor_test.sql
  strip sql/advisor_20261231_quay_lui.sql; cat test/sql/advisor_quay_lui_test.sql
  echo "select count(*) filter (where ok) dat, count(*) filter (where ok is not true) loi, jsonb_agg(name order by name) filter (where ok is not true) muc_loi, jsonb_agg(name order by name) filter (where ok) muc_dat from _t;"; echo "rollback;"; } > "$f"
kq=$(supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating")
echo "$kq"; grep -q '"loi": 0' <<< "$kq" # có mục lỗi thì thoát mã 1

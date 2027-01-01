#!/bin/bash
# SPEC-030: đo, áp migration hai lần, so, quay lui, trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
# Giới hạn: trạng thái "trước" do chính tệp quay lui tạo ra, nên test không phát hiện được dòng bị thiếu trong tệp quay lui.
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql); trap 'rm -f "$f"' EXIT
strip() { grep -vE '^\s*(begin|commit);\s*$' "$1"; }
dau() { sed '/^select pg_temp.dau_vet/,$d' test/sql/advisor_truoc.sql; } # chỉ phần hàm đo dùng chung
{ echo "begin; set local lock_timeout = '5s';"
  strip sql/xem_mau_theo_don_vi_20261231_quay_lui.sql # SPEC-031 áp sau: gỡ trong giao dịch để kiểm đúng trạng thái của spec này
  # đã áp thật thì quay lui trong giao dịch để có trạng thái "trước"
  strip sql/boc_ham_definer_20261231_quay_lui.sql
  dau; echo "select pg_temp.dau_vet('truoc');"; cat test/sql/boc_ham_definer_truoc.sql
  strip sql/boc_ham_definer_20261231.sql; strip sql/boc_ham_definer_20261231.sql; cat test/sql/boc_ham_definer_test.sql
  strip sql/boc_ham_definer_20261231_quay_lui.sql
  echo "select pg_temp.dau_vet('ql'); insert into _t select count(*) = 0, 'quay lui khop ban dau: ' || coalesce(string_agg(k || ' ' || coalesce(a.v,'-') || ' => ' || coalesce(b.v,'-'), '; '), '0') from (select * from _v where pha = 'truoc') a full join (select * from _v where pha = 'ql') b using (k) where a.v is distinct from b.v;"
  echo "select count(*) filter (where ok) dat, count(*) filter (where ok is not true) loi, jsonb_agg(name order by name) filter (where ok is not true) muc_loi, jsonb_agg(name order by name) filter (where ok) muc_dat from _t;"; echo "rollback;"; } > "$f"
kq=$(supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating")
echo "$kq"; grep -q '"loi": 0' <<< "$kq" # có mục lỗi thì thoát mã 1

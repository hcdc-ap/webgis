#!/bin/bash
# SPEC-036 giai đoạn B: áp migration 2 lần + test + quay lui trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql); trap 'rm -f "$f"' EXIT
strip() { grep -vE '^\s*(begin|commit);\s*$' "$1"; }
bam="select string_agg(proname || md5(replace(prosrc, chr(13), '')), ',' order by proname) as v from pg_proc where pronamespace = 'private'::regnamespace and proname in ('ahp_context','ahp_submit','delphi_kenh_trang_thai','research_tinh_tieu_chi','research_chot_danh_sach_ahp')"
A=sql/de_cuong_b_20270102.sql; Q=sql/de_cuong_b_20270102_quay_lui.sql; B=sql/boc_ham_definer_20261231.sql
{ echo "begin; set local lock_timeout = '5s';"
  echo "alter table ahp_submissions add column if not exists lan_nop int not null default 1; delete from ahp_submissions;"   # quay lui từ chối khi có phiếu lần 2; chỉ trong giao dịch này
  strip $Q; strip $B; echo "create temp table _cu as $bam;"   # bản trước migration, kể cả khi đã áp thật
  strip $A; strip $A; strip $B; cat test/sql/de_cuong_b_test.sql
  echo "delete from ahp_submissions;"
  strip $Q; strip $B
  echo "do \$\$ begin assert (select v from _cu) = (select v from ($bam) x), 'quay lui khong tra dung ham cu'; end \$\$;"
  echo "select 'DE_CUONG_B_TEST_ALL_OK' as ket_qua; rollback;"; } > "$f"
supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -25

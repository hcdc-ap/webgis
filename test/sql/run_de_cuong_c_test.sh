#!/bin/bash
# SPEC-036 giai đoạn C: áp migration 2 lần + test + quay lui trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql); trap 'rm -f "$f"' EXIT
strip() { grep -vE '^\s*(begin|commit);\s*$' "$1"; }
bam="select string_agg(proname || md5(replace(prosrc, chr(13), '')), ',' order by proname) as v from pg_proc where pronamespace = 'private'::regnamespace and proname in ('research_lock','research_open_outcome','research_mo_ta_b')"
A=sql/de_cuong_c_20270102.sql; Q=sql/de_cuong_c_20270102_quay_lui.sql; B=sql/boc_ham_definer_20261231.sql
xoa="do \$\$ begin if to_regclass('public.research_ra_ket_luan') is not null then delete from public.research_ra_ket_luan; end if; end \$\$;"   # quay lui từ chối khi đã có kết luận được rà; chỉ trong giao dịch này
{ echo "begin; set local lock_timeout = '5s';"
  # bản trước migration, kể cả khi đã áp thật
  echo "$xoa create table if not exists public.research_ra_ket_luan (id bigint);"; strip $Q; strip $B; echo "drop table public.research_ra_ket_luan; create temp table _cu as $bam;"
  strip $A; strip $A; strip $B; cat test/sql/de_cuong_c_test.sql
  echo "$xoa"; strip $Q; strip $B
  echo "do \$\$ begin assert (select v from _cu) = (select v from ($bam) x), 'quay lui khong tra dung ham cu'; end \$\$;"
  echo "select 'DE_CUONG_C_TEST_ALL_OK' as ket_qua; rollback;"; } > "$f"
supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -25

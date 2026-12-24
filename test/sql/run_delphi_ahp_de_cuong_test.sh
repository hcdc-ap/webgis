#!/bin/bash
# SPEC-018 đợt 1: áp 3 tệp (2 lần, kiểm idempotent) + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql); trap 'rm -f "$f"' EXIT
m="sql/delphi_round2_20261212.sql sql/ahp_server_validation_20261211.sql sql/delphi_ahp_de_cuong_20261225.sql"
{ echo "begin;"; cat $m $m "${1:-test/sql/delphi_ahp_de_cuong_test.sql}"; echo "rollback;"; } > "$f"
supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -25

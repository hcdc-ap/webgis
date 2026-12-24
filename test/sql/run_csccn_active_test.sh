#!/bin/bash
# SPEC-012: áp 2 migration (2 lần, kiểm idempotent) + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql); trap 'rm -f "$f"' EXIT
strip() { grep -v '^\s*begin;\s*$' "$1" | grep -v '^\s*commit;\s*$'; }
{ echo "begin;"; strip sql/csccn_active_20261216.sql; strip sql/csccn_update_2027_20261216.sql; strip sql/csccn_active_20261216.sql; strip sql/csccn_update_2027_20261216.sql; strip sql/csccn_capacity_cnat_20261224.sql; strip sql/csccn_capacity_cnat_20261224.sql; cat test/sql/csccn_active_test.sql; echo "rollback;"; } > "$f"
supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -400

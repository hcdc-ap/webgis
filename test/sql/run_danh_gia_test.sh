#!/bin/bash
# SPEC-016: áp migration 2 lần (kiểm idempotent) + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql); trap 'rm -f "$f"' EXIT
strip() { grep -v '^\s*begin;\s*$' "$1" | grep -v '^\s*commit;\s*$'; }
{ echo "begin;"; strip sql/view_danh_gia_20261224.sql; strip sql/view_danh_gia_20261224.sql; cat test/sql/danh_gia_test.sql; echo "rollback;"; } > "$f"
supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -100

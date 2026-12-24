#!/bin/bash
# SPEC-019: áp migration (2 lần, kiểm idempotent) + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql); trap 'rm -f "$f"' EXIT
{ echo "begin; set local lock_timeout = '5s';"; cat sql/delphi_tu_dong_20261225.sql sql/delphi_tu_dong_20261225.sql test/sql/delphi_tu_dong_test.sql; echo "rollback;"; } > "$f"
supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -25

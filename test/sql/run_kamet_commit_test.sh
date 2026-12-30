#!/bin/bash
# SPEC-025 (5.4): áp migration 2 lần (kiểm idempotent) + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại gì).
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql); trap 'rm -f "$f"' EXIT
{ echo "begin; set local lock_timeout = '5s';"; cat sql/kamet_commit_20261230.sql sql/kamet_commit_20261230.sql test/sql/kamet_commit_test.sql; echo "rollback;"; } > "$f"
supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -25

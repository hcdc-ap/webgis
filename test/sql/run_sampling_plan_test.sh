#!/bin/bash
# Áp migration + seed + test trong 1 giao dịch rồi ROLLBACK trên Supabase đã link (không để lại dữ liệu/hàm).
set -eo pipefail; cd "$(dirname "$0")/../.."
f=$(mktemp --suffix=.sql)
strip() { grep -v '^\s*begin;\s*$' "$1" | grep -v '^\s*commit;\s*$'; }
{ echo "begin;"; strip sql/sampling_plan_20261213.sql; strip sql/water_units_seed_20261213.sql; cat test/sql/sampling_plan_test.sql; echo "rollback;"; } > "$f"
supabase db query --linked -f "$f" 2>&1 | grep -v "new version\|recommend updating" | tail -400
rm -f "$f"

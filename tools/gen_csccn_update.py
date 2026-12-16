# SPEC-012: sinh sql/csccn_update_2027_20261216.sql từ sheet csccn_update_clean. Không sửa tay tệp sinh ra.
# Chạy: python -X utf8 -I tools/gen_csccn_update.py docs/dvcn2026_chuan_hoa_supabase_v2.xlsx sql/csccn_update_2027_20261216.sql
import sys, json, openpyxl

def q(v):
    if v is None or (isinstance(v, str) and not v.strip()):
        return 'null'
    return "'" + str(v).replace("'", "''") + "'"

def num(v):
    if v is None: return 'null'
    f = float(v)
    return str(int(f)) if f == int(f) else repr(f)

src, dst = sys.argv[1], sys.argv[2]
rows = list(openpyxl.load_workbook(src, data_only=True)['csccn_update_clean'].iter_rows(values_only=True))
ix = {k: i for i, k in enumerate(rows[0])}
data = rows[1:]
assert len(data) == 89 and len({r[0] for r in data}) == 89
vals = []
for r in data:
    g = lambda k: r[ix[k]]
    sch = g('capacity_schedule')
    if sch: json.loads(sch)  # phải là JSON hợp lệ
    assert g('is_active') in (True, False) and g('operational_status') in ('active', 'standby', 'merged_pipeline')
    vals.append('(%s,%s,%s,%s,%s,%s,%s,%s,%s,%s)' % (
        q(g('id')), q(g('csccn_name')), q(g('ward_commune')), q(g('phone')),
        'true' if g('is_active') else 'false', q(g('operational_status')), num(g('capacity')),
        q(g('raw_water_source')), q(g('capacity_note')), q(sch)))
out = f"""-- SPEC-012: nạp dữ liệu rà soát KH 2027 cho 89 cơ sở noikiem. TỆP SINH TỰ ĐỘNG từ tools/gen_csccn_update.py, không sửa tay.
-- Chạy SAU sql/csccn_active_20261216.sql. Idempotent (UPDATE theo id); hủy cả lệnh nếu số dòng khớp khác 89.
begin;
do $$
declare n int;
begin
  with d(id, csccn_name, ward_commune, phone, is_active, operational_status, capacity, raw_water_source, capacity_note, capacity_schedule) as (values
{(','+chr(10)).join('    '+v for v in vals)}
  ), u as (
    update public.units t set
      csccn_name = d.csccn_name, ward_commune = d.ward_commune, phone = d.phone,
      is_active = d.is_active, operational_status = d.operational_status, capacity = d.capacity::numeric,
      raw_water_source = d.raw_water_source, capacity_note = d.capacity_note, capacity_schedule = d.capacity_schedule::jsonb
    from d where t.id = d.id::uuid and t.mode = 'noikiem'
    returning 1)
  select count(*) into n from u;
  if n <> 89 then raise exception 'SPEC-012: cap nhat % dong, ky vong 89', n; end if;
end $$;
commit;
"""
open(dst, 'w', encoding='utf-8', newline='\n').write(out)
print('ok', len(vals))

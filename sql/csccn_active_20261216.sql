-- SPEC-012: thêm 4 cột vào units và lọc cơ sở hoạt động trong v_csccn. Idempotent, không xóa dữ liệu.
begin;

alter table public.units add column if not exists is_active boolean not null default true;
alter table public.units add column if not exists operational_status text not null default 'active';
alter table public.units add column if not exists capacity_note text;
alter table public.units add column if not exists capacity_schedule jsonb;

do $$
begin
  if not exists (select 1 from pg_constraint where conrelid = 'public.units'::regclass and conname = 'units_operational_status_chk') then
    alter table public.units add constraint units_operational_status_chk
      check (operational_status in ('active','standby','merged_pipeline') and is_active = (operational_status = 'active'));
  end if;
end $$;

-- 14 cột cũ giữ nguyên thứ tự (CREATE OR REPLACE chỉ cho thêm cột ở cuối).
create or replace view public.v_csccn as
 select id, maphuong, csccn_name, address, ward_commune, phone, capacity, total_households,
        raw_water_source, mode, geom, created_at, lat, lng, geom::geography as geog,
        is_active, operational_status, capacity_note, capacity_schedule
   from public.units
  where mode = 'noikiem' and is_active = true;
alter view public.v_csccn set (security_invoker = true);

commit;

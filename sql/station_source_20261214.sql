-- SPEC-007: nạp trạm nguồn và công suất từ v_csccn; bảng bậc công suất (do admin nhập, không seed số).
-- Idempotent. Không động chạm dòng sẵn có (water_source_stations hiện 0 dòng).
begin;

alter table public.water_source_stations add column if not exists csccn_id uuid;
alter table public.water_source_stations add column if not exists cong_suat_m3_ngay numeric;
do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'water_source_stations_cong_suat_check') then
    alter table public.water_source_stations
      add constraint water_source_stations_cong_suat_check check (cong_suat_m3_ngay is null or cong_suat_m3_ngay >= 0);
  end if;
end $$;
-- Không dùng chỉ mục một phần: ON CONFLICT (csccn_id) của PostgREST không suy ra được chỉ mục có điều kiện.
-- NULL không xung đột với nhau nên dòng nhập tay (csccn_id null) vẫn thêm thoải mái.
create unique index if not exists water_source_stations_csccn_uq on public.water_source_stations (csccn_id);

create table if not exists public.sampling_capacity_tiers (
  nam_ke_hoach      integer not null check (nam_ke_hoach between 2026 and 2100),
  cong_suat_tu      numeric not null check (cong_suat_tu >= 0),   -- m3/ngày, tính cả mốc này
  cong_suat_den     numeric,                                      -- m3/ngày, không tính mốc này; null = không giới hạn
  so_mau_goi_y      integer not null check (so_mau_goi_y >= 0),
  nguon_dieu_khoan  text,
  primary key (nam_ke_hoach, cong_suat_tu),
  check (cong_suat_den is null or cong_suat_den > cong_suat_tu)
);

alter table public.sampling_capacity_tiers enable row level security;
drop policy if exists "Admin read sampling_capacity_tiers" on public.sampling_capacity_tiers;
create policy "Admin read sampling_capacity_tiers" on public.sampling_capacity_tiers for select
  using ((select role from profiles where id = auth.uid())::text = 'admin');
drop policy if exists "Admin write sampling_capacity_tiers" on public.sampling_capacity_tiers;
create policy "Admin write sampling_capacity_tiers" on public.sampling_capacity_tiers for all
  using ((select role from profiles where id = auth.uid())::text = 'admin')
  with check ((select role from profiles where id = auth.uid())::text = 'admin');

commit;

-- =====================================================================
-- MODULE 6 — Đề xuất / đánh giá vị trí lấy mẫu theo bộ tiêu chí
-- Bảng mới (KHÔNG sửa point_attributes / monitoring_points / analysis_runs).
-- Mọi bảng mới bật RLS, chỉ admin đọc/ghi (cùng mẫu với monitoring_points).
-- Nạp dữ liệu vùng cấp nước: chạy tiếp sql/water_units_seed_20261213.sql
-- (sinh tự động bằng tools/gen_water_zones.mjs).
-- =====================================================================

-- ---------- 1. Vùng cấp nước (ước lượng theo địa bàn phường/xã) ----------
create table if not exists public.water_units (
  unit_code    text primary key,
  ten_don_vi   text not null,
  nha_cung_cap text not null
);

create table if not exists public.ward_water_unit (
  ma_xa     text not null check (ma_xa ~ '^[0-9]{8}$'),
  unit_code text not null references public.water_units(unit_code),
  la_chinh  boolean not null,
  primary key (ma_xa, unit_code)
);
-- mỗi phường/xã đúng 1 vùng chính
create unique index if not exists ward_water_unit_one_primary
  on public.ward_water_unit (ma_xa) where la_chinh;

-- ---------- 2. Định mức theo đơn vị, admin nhập (không hard-code) ----------
create table if not exists public.sampling_quota_config (
  nam_ke_hoach      int  not null,
  unit_code         text not null references public.water_units(unit_code),
  tong_mau_dinh_muc int  not null check (tong_mau_dinh_muc >= 0),
  min_dau           int  not null default 0 check (min_dau  >= 0),
  min_giua          int  not null default 0 check (min_giua >= 0),
  min_cuoi          int  not null default 0 check (min_cuoi >= 0),
  cong_suat_m3_ngay numeric check (cong_suat_m3_ngay is null or cong_suat_m3_ngay >= 0),
  nguon_dieu_khoan  text,
  primary key (nam_ke_hoach, unit_code),
  check (min_dau + min_giua + min_cuoi <= tong_mau_dinh_muc)
);

-- ---------- 3. Nhà máy / trạm nguồn (phân loại đầu-giữa-cuối tạm) ----------
create table if not exists public.water_source_stations (
  id           bigint generated always as identity primary key,
  unit_code    text not null references public.water_units(unit_code),
  station_name text not null,
  lat          numeric not null check (lat between -90 and 90),
  lng          numeric not null check (lng between -180 and 180)
);

-- ---------- 4. Điểm ứng viên / điểm kế hoạch (cột thuộc tính trùng point_attributes) ----------
create table if not exists public.plan_points (
  nam_ke_hoach int  not null,
  point_code   text not null,
  lat numeric not null check (lat between -90 and 90),
  lng numeric not null check (lng between -180 and 180),
  nguon        text not null check (nguon in ('2025','2026','moi','nguoi_dung')),
  ma_xa        text check (ma_xa is null or ma_xa ~ '^[0-9]{8}$'),
  unit_code    text references public.water_units(unit_code),
  unit_nguon   text check (unit_nguon in ('chinh','phoi_hop','chinh_tay')),
  canh_bao_giap_ranh boolean not null default false,
  vi_tri_mang  text check (vi_tri_mang in ('Đầu','Giữa','Cuối')),
  vi_tri_nguon text check (vi_tri_nguon in ('khai_bao','ke_thua','tam_phan_loai_khoang_cach','chinh_tay')),
  ke_thua_tu   text,              -- point_code điểm nền được kế thừa thuộc tính
  ke_thua_cach_m numeric,         -- khoảng cách tới điểm nền (m)
  ke_thua_valid_year int,         -- năm hiệu lực của bản thuộc tính nền đã dùng
  do_tin_cay_toa_do text,
  ap_luc_yeu boolean, qua_be_chua boolean, nguon_gieng boolean, tuoi_ong_nam numeric,
  diem_bat_loi boolean, vat_lieu_ong text, water_age_gio numeric, co_khieu_nai boolean,
  gan_o_nhiem boolean, xam_nhap_man boolean, bien_dong_mua boolean, moi_dau_noi boolean,
  mat_do_dan_cu numeric, gan_co_so_nhay_cam boolean, ca_benh_tieu_hoa numeric,
  vung_mu boolean, khoang_cach_diem numeric,
  khong_dat_nam_truoc smallint check (khong_dat_nam_truoc in (0,1)),
  updated_at timestamptz default now(),
  primary key (nam_ke_hoach, point_code)
);

-- ---------- 4b. Cập nhật thuộc tính hạ tầng theo năm hiệu lực (đơn vị cấp nước cải tạo) ----------
-- Bộ nền 2025 (point_attributes) giữ nguyên; bản cập nhật chỉ ghi các trường ổn định đã đổi,
-- trường để null = không đổi so với bản nền. Điểm năm kế hoạch Y dùng bản có valid_year lớn nhất <= Y.
create table if not exists public.point_attribute_versions (
  point_code  text not null,
  valid_year  int  not null check (valid_year >= 2026),
  vi_tri_mang text check (vi_tri_mang in ('Đầu','Giữa','Cuối')),
  ap_luc_yeu boolean, qua_be_chua boolean, nguon_gieng boolean,
  diem_bat_loi boolean, moi_dau_noi boolean, vat_lieu_ong text,
  nguon_cap_nhat text,           -- đơn vị cấp nước / văn bản xác nhận
  created_at timestamptz default now(),
  primary key (point_code, valid_year)
);

-- ---------- 5. Kế hoạch đã chạy (bằng chứng; KHÔNG ghi vào analysis_runs) ----------
create table if not exists public.sampling_plans (
  id             uuid primary key default gen_random_uuid(),
  created_at     timestamptz not null default now(),
  nguoi_tao      text,
  nam_ke_hoach   int  not null,
  che_do         text not null check (che_do in ('A','B')),
  tham_so        jsonb not null,   -- N, định mức, d_min, ngưỡng, λ, K ...
  trong_so       jsonb not null,   -- snapshot criteria_weights
  norm_params    jsonb not null,   -- snapshot tham số chuẩn hóa tham chiếu
  input_checksum text,
  ket_qua        jsonb not null,   -- điểm chọn, hoán đổi, vi phạm
  phien_ban      jsonb
);

-- ---------- 6. RLS: chỉ admin đọc/ghi ----------
do $$
declare t text;
begin
  foreach t in array array['water_units','ward_water_unit','sampling_quota_config',
                           'water_source_stations','plan_points','point_attribute_versions','sampling_plans']
  loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "Admin read %1$s" on public.%1$I', t);
    execute format($p$create policy "Admin read %1$s" on public.%1$I for select
      using ((select role from profiles where id = auth.uid())::text = 'admin')$p$, t);
    execute format('drop policy if exists "Admin write %1$s" on public.%1$I', t);
    execute format($p$create policy "Admin write %1$s" on public.%1$I for all
      using ((select role from profiles where id = auth.uid())::text = 'admin')
      with check ((select role from profiles where id = auth.uid())::text = 'admin')$p$, t);
  end loop;
end $$;

-- ---------- 7. Gán phường cho điểm: ST_Contains nếu geom là đa giác, ngược lại tâm gần nhất ----------
-- Chỉ đọc, security invoker, giới hạn 1000 điểm, chỉ admin gọi được.
create or replace function public.plan_assign_wards(in_lat float8[], in_lng float8[])
returns table(idx int, ma_xa text, phuong_phap text)
language plpgsql stable security invoker set search_path = public as $$
begin
  if coalesce((select role from profiles where id = auth.uid())::text, '') <> 'admin' then
    raise exception 'Chỉ admin';
  end if;
  if in_lat is null or in_lng is null or cardinality(in_lat) <> cardinality(in_lng) then
    raise exception 'Hai mảng tọa độ phải cùng độ dài';
  end if;
  if cardinality(in_lat) > 1000 then
    raise exception 'Tối đa 1000 điểm mỗi lần';
  end if;

  return query
  with p as (
    select i as k, ST_SetSRID(ST_MakePoint(in_lng[i], in_lat[i]), 4326) as g
    from generate_subscripts(in_lat, 1) as i
    where in_lat[i] between -90 and 90 and in_lng[i] between -180 and 180
  )
  select p.k::int,
         lpad(coalesce(c.ma, n.ma), 8, '0'),
         case when c.ma is not null then 'trong_da_giac' else 'tam_gan_nhat' end
  from p
  left join lateral (
    select w."maXa"::text as ma from public.hcm_ward_stats w
    where GeometryType(w.geom) in ('POLYGON','MULTIPOLYGON')
      and ST_Contains(ST_SetSRID(w.geom, 4326), p.g)
    limit 1) c on true
  left join lateral (
    select w."maXa"::text as ma from public.hcm_ward_stats w
    order by w.geom <-> p.g limit 1) n on true;
end $$;

revoke all on function public.plan_assign_wards(float8[], float8[]) from public, anon;
grant execute on function public.plan_assign_wards(float8[], float8[]) to authenticated;

-- ---------- 8. Làm giàu thuộc tính không gian cho điểm theo năm kế hoạch ----------
-- Định nghĩa khớp sql/point_attributes_hq_dbp_20261211.sql (bán kính 300 m), nhưng mốc "trước năm kế hoạch":
--   vung_mu          : điểm chưa từng có mẫu trước 1/1 của năm kế hoạch tại đúng point_code (làm tròn 5 chữ số)
--   khoang_cach_diem : khoảng cách (m) tới điểm có mẫu NĂM TRƯỚC năm kế hoạch gần nhất khác (tập tham chiếu cố định, KHÔNG gồm các điểm đang xét)
-- Chỉ đọc, chỉ admin, tối đa 1000 điểm. Tọa độ ước lượng cấp phường/xã do phía gọi quyết định có dùng hay không.
create or replace function public.plan_enrich_points(in_lat float8[], in_lng float8[], in_year int)
returns table(idx int, mat_do_dan_cu numeric, gan_co_so_nhay_cam boolean, gan_o_nhiem boolean,
              vung_mu boolean, khoang_cach_diem numeric)
language plpgsql stable security invoker set search_path = public as $$
declare v_from date;
begin
  if coalesce((select role from profiles where id = auth.uid())::text, '') <> 'admin' then
    raise exception 'Chỉ admin';
  end if;
  if in_lat is null or in_lng is null or cardinality(in_lat) <> cardinality(in_lng) then
    raise exception 'Hai mảng tọa độ phải cùng độ dài';
  end if;
  if cardinality(in_lat) > 1000 then raise exception 'Tối đa 1000 điểm mỗi lần'; end if;
  if in_year is null or in_year < 2026 or in_year > 2100 then raise exception 'Năm kế hoạch không hợp lệ'; end if;
  v_from := make_date(in_year, 1, 1);

  return query
  with p as (
    select i as k,
           ST_SetSRID(ST_MakePoint(in_lng[i], in_lat[i]), 4326) as g,
           ST_Transform(ST_SetSRID(ST_MakePoint(in_lng[i], in_lat[i]), 4326), 32648) as g32,
           to_char(round(in_lat[i]::numeric, 5), 'FM990.00000') || '_' || to_char(round(in_lng[i]::numeric, 5), 'FM990.00000') as code
    from generate_subscripts(in_lat, 1) as i
    where in_lat[i] between -90 and 90 and in_lng[i] between -180 and 180
  ),
  hist as materialized (  -- DBP01: điểm đã từng có mẫu BẤT KỲ lúc nào trước năm kế hoạch
    select distinct
           to_char(round(w.lat::numeric, 5), 'FM990.00000') || '_' || to_char(round(w.lng::numeric, 5), 'FM990.00000') as code
    from public.water_reports w
    where w.sampling_date < v_from and w.lat between 8 and 24 and w.lng between 102 and 110  -- bỏ tọa độ rác trong water_reports
  ),
  ref as materialized (   -- DBP02: tập điểm giám sát của NĂM TRƯỚC năm kế hoạch (cùng định nghĩa 2025 → 2026)
    select distinct
           to_char(round(w.lat::numeric, 5), 'FM990.00000') || '_' || to_char(round(w.lng::numeric, 5), 'FM990.00000') as code,
           ST_Transform(ST_SetSRID(ST_MakePoint(round(w.lng::numeric, 5)::float8, round(w.lat::numeric, 5)::float8), 4326), 32648) as g32
    from public.water_reports w
    where w.sampling_date >= (v_from - interval '1 year')::date and w.sampling_date < v_from
      and w.lat between 8 and 24 and w.lng between 102 and 110
      and w.status = 'approved'
  ),
  -- Khoảng cách tính trên hệ phẳng UTM 48N (EPSG:32648): sai số < 0,05% ở cự ly này, nhanh hơn nhiều so với ép kiểu geography từng cặp
  rn as materialized (select ST_Transform(r.geom, 32648) as g32,
                             (r.type in ('school','hospital','clinic','doctors')) as sens
                      from public.risk_locations r
                      where r.type in ('school','hospital','clinic','doctors','landfill','waste_disposal','waste transfer station','slaughterhouse')
                        and r.geom is not null and ST_X(r.geom) between 102 and 110 and ST_Y(r.geom) between 8 and 24)
  select p.k::int,
    (select (w."danSo"::float8 / nullif(w."dienTich", 0))::numeric from public.hcm_ward_stats w order by w.geom <-> p.g limit 1),
    exists (select 1 from rn where rn.sens and ST_DWithin(rn.g32, p.g32, 300)),
    exists (select 1 from rn where not rn.sens and ST_DWithin(rn.g32, p.g32, 300)),
    not exists (select 1 from hist where hist.code = p.code),
    (select min(ST_Distance(ref.g32, p.g32))::numeric from ref where ref.code <> p.code)
  from p;
end $$;

revoke all on function public.plan_enrich_points(float8[], float8[], int) from public, anon;
grant execute on function public.plan_enrich_points(float8[], float8[], int) to authenticated;

-- Tính tiêu chí HQ01/HQ02/DBP01/DBP02/KN08 cho point_attributes bằng PostGIS.
-- Định nghĩa (nghiên cứu viên chốt 11/12/2026):
--  * "gần" = trong bán kính 300 m
--  * HQ02 gan_co_so_nhay_cam: có risk_locations loại school/hospital/clinic/doctors trong 300 m
--  * KN08 gan_o_nhiem: có landfill/waste_disposal/waste transfer station/slaughterhouse trong 300 m
--    (xam_nhap_man chưa có dữ liệu -> NULL)
--  * HQ01 mat_do_dan_cu = danSo/dienTich (người/km²) của phường/xã có tâm gần điểm nhất (hcm_ward_stats chỉ có tâm, không có ranh giới)
--  * DBP01 vung_mu: điểm chưa từng có mẫu giám sát nào trước năm 2025 tại đúng vị trí (point_code)
--  * DBP02 khoang_cach_diem: khoảng cách (m) tới điểm giám sát gần nhất khác
-- Chỉ tính các tiêu chí gần/khoảng cách khi tọa độ đáng tin (goc/cao/trung_binh); mật độ cho cả mức thấp (tâm phường/xã).
with a as (
  select point_code, ST_SetSRID(ST_MakePoint(lng::float8, lat::float8),4326) g, do_tin_cay_toa_do c from public.point_attributes
)
update public.point_attributes p set
  ma_xa = case when a.c <> 'khong_tim_thay' then w."maXa"::text end,
  mat_do_dan_cu = case when a.c <> 'khong_tim_thay' then w."danSo"::numeric / nullif(w."dienTich",0) end
from a
join lateral (select "maXa","danSo","dienTich" from public.hcm_ward_stats order by geom <-> a.g limit 1) w on true
where p.point_code = a.point_code;

update public.point_attributes p set
  gan_co_so_nhay_cam = case when p.do_tin_cay_toa_do in ('goc','cao','trung_binh') then exists (
    select 1 from public.risk_locations r where r.type in ('school','hospital','clinic','doctors')
      and ST_DWithin(r.geom::geography, ST_SetSRID(ST_MakePoint(p.lng::float8,p.lat::float8),4326)::geography, 300)) end,
  gan_o_nhiem = case when p.do_tin_cay_toa_do in ('goc','cao','trung_binh') then exists (
    select 1 from public.risk_locations r where r.type in ('landfill','waste_disposal','waste transfer station','slaughterhouse')
      and ST_DWithin(r.geom::geography, ST_SetSRID(ST_MakePoint(p.lng::float8,p.lat::float8),4326)::geography, 300)) end,
  vung_mu = case when p.do_tin_cay_toa_do in ('goc','cao','trung_binh') then not exists (
    select 1 from public.water_reports w where w.sampling_date < '2025-01-01' and w.lat is not null
      and to_char(round(w.lat::numeric,5),'FM990.00000')||'_'||to_char(round(w.lng::numeric,5),'FM990.00000') = p.point_code) end;

update public.point_attributes p set khoang_cach_diem = case when p.do_tin_cay_toa_do in ('goc','cao','trung_binh') then (
  select min(ST_Distance(ST_SetSRID(ST_MakePoint(q.lng::float8,q.lat::float8),4326)::geography, ST_SetSRID(ST_MakePoint(p.lng::float8,p.lat::float8),4326)::geography))
  from public.point_attributes q where q.point_code <> p.point_code and q.do_tin_cay_toa_do in ('goc','cao','trung_binh')) end;

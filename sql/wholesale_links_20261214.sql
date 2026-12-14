-- SPEC-009: liên kết cơ sở cấp sỉ -> khu vực nhận nước (phân bổ mẫu mạng theo dân số) và điều chỉnh theo cơ sở (xà lan Cần Giờ).
-- Idempotent. Không đụng dữ liệu có sẵn. Chạy sau capacity_tiers_seed_20261214.sql.
begin;

create table if not exists public.water_wholesale_links (
  csccn_id  uuid    not null,                                         -- v_csccn.id (cơ sở cấp sỉ)
  unit_code text    not null references public.water_units(unit_code),
  trong_so  numeric not null default 1.0 check (trong_so > 0 and trong_so < 1000000), -- chặn NaN/Infinity (NaN lớn hơn mọi số trong PostgreSQL)
  ghi_chu   text not null check (ghi_chu !~ '^\s*$'),   -- bắt buộc nêu nguồn xác nhận
  primary key (csccn_id, unit_code)
);

create table if not exists public.water_facility_adjustments (
  csccn_id      uuid primary key,
  them_min_cuoi integer not null default 0 check (them_min_cuoi >= 0 and them_min_cuoi <= 5),
  ghi_chu       text not null check (ghi_chu !~ '^\s*$')
);

-- RLS: người dùng đã đăng nhập đọc (để tính đề xuất), chỉ admin ghi, anon không có quyền gì.
alter table public.water_wholesale_links enable row level security;
alter table public.water_facility_adjustments enable row level security;
revoke all on public.water_wholesale_links, public.water_facility_adjustments from anon;

drop policy if exists "Auth read water_wholesale_links" on public.water_wholesale_links;
create policy "Auth read water_wholesale_links" on public.water_wholesale_links for select to authenticated using (true);
drop policy if exists "Admin write water_wholesale_links" on public.water_wholesale_links;
create policy "Admin write water_wholesale_links" on public.water_wholesale_links for all to authenticated
  using ((select role from profiles where id = auth.uid())::text = 'admin')
  with check ((select role from profiles where id = auth.uid())::text = 'admin');

drop policy if exists "Auth read water_facility_adjustments" on public.water_facility_adjustments;
create policy "Auth read water_facility_adjustments" on public.water_facility_adjustments for select to authenticated using (true);
drop policy if exists "Admin write water_facility_adjustments" on public.water_facility_adjustments;
create policy "Admin write water_facility_adjustments" on public.water_facility_adjustments for all to authenticated
  using ((select role from profiles where id = auth.uid())::text = 'admin')
  with check ((select role from profiles where id = auth.uid())::text = 'admin');

-- Seed liên kết (23 dòng): dò cơ sở trong v_csccn theo tên + công suất; không thấy thì bỏ qua dòng đó. Không ghi đè dòng đã có.
insert into public.water_wholesale_links (csccn_id, unit_code, trong_so, ghi_chu)
select c.id, v.unit_code, 1.0, 'SPEC-009: mạng lưới do chủ đề tài cung cấp, chưa đối chiếu với đơn vị cấp nước; sửa bằng SQL khi cần'
from (values
  ('Nhà máy nước Thủ Đức', 700000, 'sawaco-thu-duc'), ('Nhà máy nước Thủ Đức', 700000, 'sawaco-ben-thanh'),
  ('Nhà máy nước Thủ Đức', 700000, 'sawaco-gia-dinh'), ('Nhà máy nước Thủ Đức', 700000, 'sawaco-phu-hoa-tan'),
  ('Nhà máy nước BOO Thủ Đức', 300000, 'sawaco-thu-duc'), ('Nhà máy nước BOO Thủ Đức', 300000, 'sawaco-phu-hoa-tan'),
  ('Nhà máy nước Thủ Đức 3', 300000, 'sawaco-thu-duc'), ('Nhà máy nước Thủ Đức 3', 300000, 'sawaco-phu-hoa-tan'),
  ('Nhà máy nước Tân Hiệp', 300000, 'sawaco-nuoc-ngam'), ('Nhà máy nước Tân Hiệp', 300000, 'sawaco-gia-dinh'),
  ('Nhà máy nước Tân Hiệp', 300000, 'sawaco-tan-hoa'), ('Nhà máy nước Tân Hiệp', 300000, 'sawaco-trung-an'), ('Nhà máy nước Tân Hiệp', 300000, 'sawaco-cho-lon'),
  ('Nhà máy nước Tân Hiệp 2', 300000, 'sawaco-nuoc-ngam'), ('Nhà máy nước Tân Hiệp 2', 300000, 'sawaco-gia-dinh'),
  ('Nhà máy nước Tân Hiệp 2', 300000, 'sawaco-tan-hoa'), ('Nhà máy nước Tân Hiệp 2', 300000, 'sawaco-trung-an'), ('Nhà máy nước Tân Hiệp 2', 300000, 'sawaco-cho-lon'),
  ('Nhà máy nước Kênh Đông', 150000, 'saigon-water-cu-chi'), ('Nhà máy nước Kênh Đông', 150000, 'sawaco-gia-dinh'), ('Nhà máy nước Kênh Đông', 150000, 'sawaco-tan-hoa'),
  ('NMN Hồ Đá Đen', 225000, 'bwaco-ba-ria'), ('NMN Hồ Đá Đen', 225000, 'bwaco-long-dien')
) as v(ten, cong_suat, unit_code)
join public.v_csccn c on lower(btrim(c.csccn_name)) = lower(btrim(v.ten)) and c.capacity::numeric = v.cong_suat
on conflict do nothing;

-- Seed ngoại lệ: hai xà lan trung chuyển Cần Giờ, mỗi xà lan cộng 1 vào "Tối thiểu cuối".
insert into public.water_facility_adjustments (csccn_id, them_min_cuoi, ghi_chu)
select c.id, 1, 'SPEC-009: xà lan trung chuyển Cần Giờ, nước qua xà lan cần tăng giám sát cuối mạng (+1 Tối thiểu cuối mỗi xà lan)'
from (values ('SG 8806', 460), ('SG 1710', 490)) as v(ten, cong_suat)
join public.v_csccn c on lower(btrim(c.csccn_name)) = lower(btrim(v.ten)) and c.capacity::numeric = v.cong_suat
on conflict do nothing;

-- Báo cơ sở không dò được trong v_csccn (tên/công suất đổi) để biết seed thiếu dòng nào.
do $$
declare r record;
begin
  for r in select * from (values ('Nhà máy nước Thủ Đức',700000),('Nhà máy nước BOO Thủ Đức',300000),('Nhà máy nước Thủ Đức 3',300000),('Nhà máy nước Tân Hiệp',300000),
      ('Nhà máy nước Tân Hiệp 2',300000),('Nhà máy nước Kênh Đông',150000),('NMN Hồ Đá Đen',225000)) v(ten,cs)
      where not exists (select 1 from public.v_csccn c where lower(btrim(c.csccn_name)) = lower(btrim(v.ten)) and c.capacity::numeric = v.cs) loop
    raise notice 'SPEC-009: không thấy cơ sở cấp sỉ "%" (% m3/ngày) trong v_csccn, bỏ qua liên kết', r.ten, r.cs;
  end loop;
  for r in select * from (values ('SG 8806',460),('SG 1710',490)) v(ten,cs)
      where not exists (select 1 from public.v_csccn c where lower(btrim(c.csccn_name)) = lower(btrim(v.ten)) and c.capacity::numeric = v.cs) loop
    raise notice 'SPEC-009: không thấy xà lan "%" (% m3/ngày) trong v_csccn, bỏ qua ngoại lệ', r.ten, r.cs;
  end loop;
end $$;

commit;

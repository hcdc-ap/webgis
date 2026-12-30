-- SPEC-031: tài khoản thường xem mẫu theo mã đơn vị (maphuong_temp = units.maphuong), không theo unit_id.
-- Trạm y tế (tyt) xem thêm mẫu nội kiểm của các cơ sở cấp nước cùng phường/xã. Chạy lại được.
-- Cần sql/advisor_20261231.sql trước. Quay lui: sql/xem_mau_theo_don_vi_20261231_quay_lui.sql
begin;
set local lock_timeout = '5s';
drop policy if exists "Admin or own unit read" on public.water_reports;
-- array(select ...) không phụ thuộc dòng nên chỉ tính một lần cho mỗi truy vấn
create policy "Admin or own unit read" on public.water_reports for select to authenticated
  using ((select role from public.profiles where id = (select auth.uid()))::text = 'admin'
      or lower(btrim(maphuong_temp)) = any (array(
           select nullif(lower(btrim(x.maphuong)), '') from public.profiles p
           join public.units u on u.id = p.unit_id
           join public.units x on x.id = u.id
             or (p.role::text = 'tyt' and x.mode = 'noikiem' and lower(btrim(x.ward_commune)) = nullif(lower(btrim(u.ward_commune)), ''))
           where p.id = (select auth.uid()))));

-- Nộp mẫu: cộng thêm vào điều kiện unit_id sẵn có, để đơn vị A không nộp được mẫu mang mã đơn vị B
drop policy if exists "Nguoi thuong chi nop ma don vi minh" on public.water_reports;
create policy "Nguoi thuong chi nop ma don vi minh" on public.water_reports as restrictive for insert to authenticated
  with check ((select role from public.profiles where id = (select auth.uid()))::text = 'admin'
      or lower(btrim(maphuong_temp)) = (select nullif(lower(btrim(u.maphuong)), '') from public.profiles p join public.units u on u.id = p.unit_id
                                        where p.id = (select auth.uid())));
commit;

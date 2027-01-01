-- SPEC-031: QUAY LUI xem_mau_theo_don_vi_20261231.sql (tài khoản thường lại thấy theo unit_id, tức 0 mẫu với dữ liệu hiện tại).
-- Thứ tự quay lui: SPEC-031, rồi 030, rồi 029 (ngược thứ tự áp). Quay lui SPEC-029 một mình làm mất quyền xem theo mã đơn vị.
begin;
set local lock_timeout = '5s';
drop policy if exists "Nguoi thuong chi nop ma don vi minh" on public.water_reports;
drop policy if exists "Admin or own unit read" on public.water_reports;
create policy "Admin or own unit read" on public.water_reports for select to authenticated
  using ((select role from public.profiles where id = (select auth.uid()))::text = 'admin'
      or unit_id = (select unit_id from public.profiles where id = (select auth.uid())));
commit;

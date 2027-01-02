-- SPEC-030: (1) người dùng thường không tự duyệt mẫu; (2) đưa phần xử lý của 23 hàm (22, thêm research_chot_danh_sach_ahp từ SPEC-036 B) DEFINER sang lược đồ private,
-- để lại ở public hàm trung gian INVOKER cùng tên, tham số, kiểu trả về và quyền. Chạy lại được.
-- CHẠY LẠI tệp này sau mỗi migration có "create or replace function public.<một trong 23 hàm>".
-- Quay lui: sql/boc_ham_definer_20261231_quay_lui.sql
begin;
set local lock_timeout = '5s';

-- 1. RESTRICTIVE: cộng thêm vào điều kiện đơn vị sẵn có, không thay chính sách nào
drop policy if exists "Nguoi thuong chi nop mau cho duyet" on public.water_reports;
create policy "Nguoi thuong chi nop mau cho duyet" on public.water_reports as restrictive for insert to authenticated
  with check ((select role from public.profiles where id = (select auth.uid()))::text = 'admin'
      or (status = 'pending' and nguoi_duyet is null and ghi_chu_admin is null));

-- 2. Hàm trung gian
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to anon, authenticated, service_role;
do $$
declare f record; goi text; n int := 0;
  ds text[] := array[
    'ahp_context','ahp_submit','delphi_admin_links','delphi_form_submit','delphi_kenh_trang_thai','delphi_r2_context','delphi_r2_submit',
    'research_dinh_vi_ban_do','research_dinh_vi_nap','research_dinh_vi_xem','research_lock','research_lop_duyet','research_lop_xem',
    'research_mo_ta_a','research_mo_ta_b','research_open_outcome','research_points_sync','research_tinh_tieu_chi',
    'research_toado_cho','research_toado_duyet','research_toado_nhan','research_unlock','research_chot_danh_sach_ahp'];
begin
  for f in select p.oid, p.proname ten, pg_get_function_identity_arguments(p.oid) dinh_danh, pg_get_function_arguments(p.oid) tham_so,
                  pg_get_function_result(p.oid) tra_ve, p.proretset, p.pronargs,
                  case p.provolatile when 'i' then 'immutable' when 's' then 'stable' else 'volatile' end bien_dong,
                  has_function_privilege('anon', p.oid, 'execute') cho_anon
           from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prosecdef and p.proname = any (ds) loop
    execute format('drop function if exists private.%I(%s)', f.ten, f.dinh_danh); -- bản cũ, khi hàm vừa được tạo lại ở public
    execute format('alter function public.%I(%s) set schema private', f.ten, f.dinh_danh);
    goi := format('private.%I(%s)', f.ten, (select coalesce(string_agg('$'||i, ', ' order by i), '') from generate_series(1, f.pronargs) i));
    execute format('create function public.%I(%s) returns %s language sql %s security invoker set search_path = '''' as %L',
      f.ten, f.tham_so, f.tra_ve, f.bien_dong, 'select ' || case when f.proretset then '* from ' else '' end || goi);
    execute format('revoke execute on function public.%I(%s) from public, anon, authenticated', f.ten, f.dinh_danh);
    execute format('grant execute on function public.%I(%s) to authenticated, service_role%s', f.ten, f.dinh_danh, case when f.cho_anon then ', anon' else '' end);
    n := n + 1;
  end loop;
  -- bản cũ ở private mà public không còn hàm cùng chữ ký: bỏ, để quay lui không đưa trở lại (SPEC-032)
  for f in select p.proname ten, pg_get_function_identity_arguments(p.oid) dinh_danh from pg_proc p
           where p.pronamespace = 'private'::regnamespace and p.proname = any (ds)
             and not exists (select 1 from pg_proc b where b.pronamespace = 'public'::regnamespace and b.proname = p.proname and b.proargtypes = p.proargtypes) loop
    execute format('drop function private.%I(%s)', f.ten, f.dinh_danh);
  end loop;
  if (select count(*) from pg_proc a join pg_proc b on b.proname = a.proname and b.proargtypes = a.proargtypes and b.pronamespace = 'public'::regnamespace and not b.prosecdef
      where a.pronamespace = 'private'::regnamespace and a.prosecdef and a.proname = any (ds)) <> 22 + (to_regproc('public.research_chot_danh_sach_ahp') is not null)::int then raise exception 'Khong du cap ham (vua chuyen %)', n; end if;   -- hàm thứ 23 chỉ có sau de_cuong_b
end $$;
commit;

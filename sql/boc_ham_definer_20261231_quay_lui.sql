-- SPEC-030: QUAY LUI boc_ham_definer_20261231.sql (mở lại khả năng tự duyệt mẫu qua API).
-- Thứ tự quay lui: SPEC-031, rồi 030, rồi 029 (ngược thứ tự áp). Quay lui SPEC-029 một mình làm mất quyền xem theo mã đơn vị.
begin;
set local lock_timeout = '5s';
drop policy if exists "Nguoi thuong chi nop mau cho duyet" on public.water_reports;
do $$ declare f record;
  ds text[] := array[
    'ahp_context','ahp_submit','delphi_admin_links','delphi_form_submit','delphi_kenh_trang_thai','delphi_r2_context','delphi_r2_submit',
    'research_dinh_vi_ban_do','research_dinh_vi_nap','research_dinh_vi_xem','research_lock','research_lop_duyet','research_lop_xem',
    'research_mo_ta_a','research_mo_ta_b','research_open_outcome','research_points_sync','research_tinh_tieu_chi',
    'research_toado_cho','research_toado_duyet','research_toado_nhan','research_unlock','research_chot_danh_sach_ahp'];
begin
  for f in select p.proname ten, pg_get_function_identity_arguments(p.oid) dinh_danh,
                  exists (select 1 from pg_proc b where b.pronamespace = 'public'::regnamespace and b.proname = p.proname and b.proargtypes = p.proargtypes and b.prosecdef) da_co_ban_moi
           from pg_proc p where p.pronamespace = to_regnamespace('private') and p.prosecdef and p.proname = any (ds) loop
    if f.da_co_ban_moi then -- migration sau đã tạo lại hàm ở public: giữ bản đó, bỏ bản cũ
      execute format('drop function private.%I(%s)', f.ten, f.dinh_danh);
      continue;
    end if;
    execute format('drop function if exists public.%I(%s)', f.ten, f.dinh_danh);
    execute format('alter function private.%I(%s) set schema public', f.ten, f.dinh_danh);
  end loop;
end $$;
do $$ begin if to_regnamespace('private') is not null then revoke usage on schema private from anon; end if; end $$;
commit;

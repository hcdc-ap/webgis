-- Chạy SAU station_source + capacity_tiers_seed trong cùng giao dịch, rồi ROLLBACK (xem run_capacity_tiers_seed_test.sh).
create temp table _t(ok boolean, name text);
grant all on _t to authenticated, anon;
create temp table _admin as select id from public.profiles where role='admin' limit 1;
grant all on _admin to authenticated, anon;

do $$
declare n int; r record;
begin
  -- 1. seed đúng 4 dòng năm 2026 theo Phụ lục II
  select count(*) into n from public.sampling_capacity_tiers where nam_ke_hoach = 2026;
  insert into _t values (n = 4, 'seed: du 4 bac nam 2026 (' || n || ')');
  select count(*) into n from public.sampling_capacity_tiers where nam_ke_hoach = 2026 and nguon_dieu_khoan like '%Phụ lục II%TT 52/2024/TT-BYT%';
  insert into _t values (n = 4, 'seed: moi bac co nguon trich dan Phu luc II');
  select count(*) into n from public.sampling_capacity_tiers where nam_ke_hoach = 2026 and
    ((cong_suat_tu = 0 and cong_suat_den = 1000 and so_mau_goi_y = 2 and so_mau_be = 1 and mang_vao_cuoi) or
     (cong_suat_tu = 1000 and cong_suat_den = 15000 and so_mau_goi_y = 3 and so_mau_be = 1 and not mang_vao_cuoi) or
     (cong_suat_tu = 15000 and cong_suat_den = 30000 and so_mau_goi_y = 4 and so_mau_be = 1 and not mang_vao_cuoi) or
     (cong_suat_tu = 30000 and cong_suat_den is null and so_mau_goi_y = 4 and so_mau_be = 1 and moi_buoc_m3 = 15000 and them_moi_buoc = 1 and lam_tron = 'xuong' and not mang_vao_cuoi));
  insert into _t values (n = 4, 'seed: gia tri 4 bac dung Phu luc II');

  -- 2. chạy lại seed không nhân đôi và không ghi đè bậc đã sửa
  -- 3. ràng buộc cột mới
  begin insert into public.sampling_capacity_tiers (nam_ke_hoach, cong_suat_tu, so_mau_goi_y, so_mau_be) values (2090, 0, 1, 2); insert into _t values (false, 'be > tong phai bi chan');
  exception when check_violation then insert into _t values (true, 'be > tong bi chan'); end;
  begin insert into public.sampling_capacity_tiers (nam_ke_hoach, cong_suat_tu, so_mau_goi_y, so_mau_be, them_moi_buoc) values (2090, 0, 4, 1, 1); insert into _t values (false, 'them_moi_buoc khong co buoc phai bi chan');
  exception when check_violation then insert into _t values (true, 'them_moi_buoc khong co moi_buoc_m3 bi chan'); end;
  begin insert into public.sampling_capacity_tiers (nam_ke_hoach, cong_suat_tu, so_mau_goi_y, so_mau_be, moi_buoc_m3, them_moi_buoc) values (2090, 0, 4, 1, 0, 1); insert into _t values (false, 'buoc = 0 phai bi chan');
  exception when check_violation then insert into _t values (true, 'buoc = 0 bi chan'); end;
  begin insert into public.sampling_capacity_tiers (nam_ke_hoach, cong_suat_tu, so_mau_goi_y, so_mau_be, lam_tron) values (2090, 0, 4, 1, 'xyz'); insert into _t values (false, 'lam_tron la phai bi chan');
  exception when check_violation then insert into _t values (true, 'lam_tron la bi chan'); end;
  begin insert into public.sampling_capacity_tiers (nam_ke_hoach, cong_suat_tu, so_mau_goi_y, so_mau_be) values (2090, 0, 4, -1); insert into _t values (false, 'be am phai bi chan');
  exception when check_violation then insert into _t values (true, 'be am bi chan'); end;
end $$;

-- 4. quyền: admin đọc được seed; thường và anon không thấy dòng nào
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', (select id from _admin), 'role','authenticated')::text, true);
do $$ declare n int; begin
  select count(*) into n from public.sampling_capacity_tiers where nam_ke_hoach = 2026; insert into _t values (n = 4, 'admin doc duoc seed (' || n || ')');
  begin insert into public.sampling_capacity_tiers (nam_ke_hoach, cong_suat_tu, so_mau_goi_y, so_mau_be, mang_vao_cuoi) values (2091, 0, 2, 1, true); insert into _t values (true, 'admin ghi cot moi');
  exception when others then insert into _t values (false, 'admin ghi cot moi: ' || sqlerrm); end;
end $$;
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role','authenticated')::text, true);
do $$ declare n int; begin
  select count(*) into n from public.sampling_capacity_tiers; insert into _t values (n = 0, 'non-admin khong thay bac nao (thay ' || n || ')');
  begin update public.sampling_capacity_tiers set so_mau_goi_y = 99; get diagnostics n = row_count; insert into _t values (n = 0, 'non-admin khong sua duoc bac (sua ' || n || ' dong)');
  exception when others then insert into _t values (true, 'non-admin bi chan sua'); end;
end $$;
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ declare n int; begin
  begin select count(*) into n from public.sampling_capacity_tiers; insert into _t values (n = 0, 'anon doc bac ra 0 dong');
  exception when insufficient_privilege then insert into _t values (true, 'anon bi chan doc bac'); end;
end $$;
reset role;

select ok, name from _t order by ok, name;

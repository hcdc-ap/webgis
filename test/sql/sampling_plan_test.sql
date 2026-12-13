-- Chạy SAU migration + seed, trong cùng giao dịch, rồi ROLLBACK (xem run_sampling_plan_test.sh).
-- Mọi kiểm tra dùng "do $$ ... raise exception" => lỗi thì cả lệnh dừng với thông báo rõ.
create temp table _t(ok boolean, name text);
grant all on _t to authenticated, anon;

create temp table _admin as select id from public.profiles where role='admin' limit 1; -- lấy trước khi đổi role (RLS)
grant all on _admin to authenticated, anon;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', (select id from _admin), 'role','authenticated')::text, true);

do $$
declare n int; bad int; r record; a int;
begin
  -- 1. tâm của chính 168 phường phải rơi vào đúng phường đó
  select count(*) into bad from (
    select h."maXa" m, x.ma_xa from public.hcm_ward_stats h
    cross join lateral (select * from public.plan_assign_wards(array[h."Y"], array[h."X"])) x
    where lpad(h."maXa"::text,8,'0') <> x.ma_xa) q;
  insert into _t values (bad = 0, 'assign_wards: tam phuong -> dung phuong (sai ' || bad || '/168)');

  -- 2. mã trả về luôn 8 chữ số + có phương pháp
  select count(*) into bad from public.plan_assign_wards(array[10.78,10.9], array[106.7,106.8]) where ma_xa !~ '^[0-9]{8}$' or phuong_phap is null;
  insert into _t values (bad = 0, 'assign_wards: dinh dang 8 so + phuong_phap');

  -- 3. enrich: trả đủ dòng, giá trị hợp lệ
  select count(*) into n from public.plan_enrich_points(array[10.78,10.9,10.7], array[106.7,106.8,106.65], 2027);
  insert into _t values (n = 3, 'enrich: tra du 3 dong');
  select count(*) into bad from public.plan_enrich_points(array[10.78], array[106.7], 2027) where gan_co_so_nhay_cam is null or vung_mu is null;
  insert into _t values (bad = 0, 'enrich: co so nhay cam/vung_mu khong null');

  -- 4. vung_mu: điểm trùng điểm 2025 đã lấy mẫu => KHÔNG phải vùng mù; điểm giữa biển => vùng mù
  select count(*) into n from public.plan_enrich_points(
    (select array_agg(round(lat::numeric,5)::float8) from (select lat,lng from public.water_reports where sampling_date < '2027-01-01' and lat is not null limit 5) s),
    (select array_agg(round(lng::numeric,5)::float8) from (select lat,lng from public.water_reports where sampling_date < '2027-01-01' and lat is not null limit 5) s), 2027) where vung_mu;
  insert into _t values (n = 0, 'enrich: diem da lay mau truoc do khong phai vung mu (so sai: ' || n || ')');
  select count(*) into n from public.plan_enrich_points(array[10.0001], array[107.9999], 2027) where vung_mu;
  insert into _t values (n = 1, 'enrich: diem chua tung lay mau la vung mu');

  -- 5. giới hạn
  begin perform public.plan_assign_wards(array(select 10.7 from generate_series(1,1001)), array(select 106.7 from generate_series(1,1001))); insert into _t values (false,'assign: >1000 phai bi chan');
  exception when others then insert into _t values (true,'assign: >1000 bi chan'); end;
  begin perform * from public.plan_enrich_points(array[10.7], array[106.7], 2025); insert into _t values (false,'enrich: nam 2025 phai bi chan');
  exception when others then insert into _t values (true,'enrich: nam 2025 bi chan'); end;
  begin perform * from public.plan_enrich_points(array[10.7,10.8], array[106.7], 2027); insert into _t values (false,'enrich: lech do dai phai bi chan');
  exception when others then insert into _t values (true,'enrich: lech do dai bi chan'); end;

  -- 6. admin ghi/đọc được bảng mới; ràng buộc hoạt động
  insert into public.sampling_quota_config(nam_ke_hoach, unit_code, tong_mau_dinh_muc, min_dau, min_giua, min_cuoi)
    values (2027, (select unit_code from public.water_units order by unit_code limit 1), 10, 3, 4, 3);
  insert into _t values ((select count(*) from public.sampling_quota_config where nam_ke_hoach = 2027 and tong_mau_dinh_muc = 10 and min_dau = 3 and unit_code = (select unit_code from public.water_units order by unit_code limit 1)) = 1, 'admin: ghi/doc sampling_quota_config');
  begin insert into public.sampling_quota_config(nam_ke_hoach, unit_code, tong_mau_dinh_muc, min_dau, min_giua, min_cuoi)
    values (2028, (select unit_code from public.water_units limit 1), 5, 3, 3, 3); insert into _t values (false,'check min<=tong phai chan');
  exception when check_violation then insert into _t values (true,'check min<=tong chan dung'); end;
  begin insert into public.ward_water_unit(ma_xa, unit_code, la_chinh) values ('123', 'x', true); insert into _t values (false,'ma_xa sai dinh dang phai chan');
  exception when others then insert into _t values (true,'ma_xa sai dinh dang bi chan'); end;
  insert into public.sampling_plans(nam_ke_hoach, che_do, tham_so, trong_so, norm_params, input_checksum, ket_qua, phien_ban)
    values (2027,'A','{}','[]','{}','x','{}','{}');
  insert into _t values ((select count(*) from public.sampling_plans) = 1, 'admin: ghi/doc sampling_plans');
end $$;

-- 7. người dùng thường (không phải admin) và anon
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role','authenticated')::text, true);
do $$
declare n int;
begin
  begin perform public.plan_assign_wards(array[10.7], array[106.7]); insert into _t values (false,'non-admin goi assign phai bi chan');
  exception when others then insert into _t values (true,'non-admin bi chan assign'); end;
  begin perform * from public.plan_enrich_points(array[10.7], array[106.7], 2027); insert into _t values (false,'non-admin goi enrich phai bi chan');
  exception when others then insert into _t values (true,'non-admin bi chan enrich'); end;
  select count(*) into n from public.sampling_plans;      insert into _t values (n = 0, 'non-admin khong doc duoc sampling_plans (thay ' || n || ')');
  select count(*) into n from public.water_units;         insert into _t values (n = 0, 'non-admin khong doc duoc water_units (thay ' || n || ')');
  select count(*) into n from public.sampling_quota_config; insert into _t values (n = 0, 'non-admin khong doc duoc sampling_quota_config (thay ' || n || ')');
  begin insert into public.sampling_plans(nam_ke_hoach, che_do, tham_so, trong_so, norm_params, input_checksum, ket_qua, phien_ban) values (2027,'A','{}','[]','{}','x','{}','{}');
    insert into _t values (false,'non-admin ghi sampling_plans phai bi chan');
  exception when others then insert into _t values (true,'non-admin bi chan ghi sampling_plans'); end;
end $$;

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
begin
  begin perform public.plan_assign_wards(array[10.7], array[106.7]); insert into _t values (false,'anon goi assign phai bi chan');
  exception when others then insert into _t values (true,'anon bi chan assign'); end;
  begin
    insert into _t values ((select count(*) from public.sampling_plans) = 0, 'anon doc sampling_plans ra 0 dong');
  exception when insufficient_privilege then insert into _t values (true,'anon bi chan doc sampling_plans'); end;
end $$;
reset role;

select ok, name from _t order by ok, name;

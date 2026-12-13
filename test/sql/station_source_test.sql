-- Chạy SAU migration station_source_20261214.sql, cùng giao dịch, rồi ROLLBACK (xem run_station_source_test.sh).
create temp table _t(ok boolean, name text);
grant all on _t to authenticated, anon;
create temp table _admin as select id from public.profiles where role='admin' limit 1;
grant all on _admin to authenticated, anon;
create temp table _u as select unit_code from public.water_units order by unit_code limit 1;
grant all on _u to authenticated, anon;

set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', (select id from _admin), 'role','authenticated')::text, true);

do $$
declare n int; id1 uuid; u text;
begin
  select unit_code into u from _u;
  -- 1. admin đọc được nguồn
  select count(*) into n from public.v_csccn;                         insert into _t values (n = 89, 'admin doc v_csccn (' || n || ' dong, ky vong 89)');
  select count(*) into n from public.hcm_ward_stats where "tenXa" is not null and "maXa" is not null;
  insert into _t values (n = 168, 'admin doc hcm_ward_stats tenXa/maXa (' || n || ' dong, ky vong 168)');
  select count(*) into n from public.ward_water_unit;                 insert into _t values (n = 192, 'admin doc ward_water_unit (' || n || ' dong, ky vong 192)');

  -- 2. upsert theo csccn_id không nhân đôi
  select id into id1 from public.v_csccn limit 1;
  insert into public.water_source_stations(unit_code, station_name, lat, lng, csccn_id, cong_suat_m3_ngay) values (u,'A',10.7,106.7,id1,1000)
    on conflict (csccn_id) do update set station_name = excluded.station_name, cong_suat_m3_ngay = excluded.cong_suat_m3_ngay;
  insert into public.water_source_stations(unit_code, station_name, lat, lng, csccn_id, cong_suat_m3_ngay) values (u,'A2',10.7,106.7,id1,2000)
    on conflict (csccn_id) do update set station_name = excluded.station_name, cong_suat_m3_ngay = excluded.cong_suat_m3_ngay;
  select count(*) into n from public.water_source_stations where csccn_id = id1;
  insert into _t values (n = 1, 'upsert csccn_id: nap lai khong nhan doi (' || n || ' dong)');
  insert into _t values ((select station_name || cong_suat_m3_ngay::text from public.water_source_stations where csccn_id = id1) = 'A22000', 'upsert cap nhat ten + cong suat');

  -- 3. dòng nhập tay (csccn_id null) thêm nhiều lần được
  insert into public.water_source_stations(unit_code, station_name, lat, lng) values (u,'tay1',10.7,106.7),(u,'tay2',10.8,106.8);
  select count(*) into n from public.water_source_stations where csccn_id is null and station_name in ('tay1','tay2'); insert into _t values (n = 2, 'dong nhap tay csccn_id null khong xung dot');

  -- 4. ràng buộc
  begin insert into public.water_source_stations(unit_code, station_name, lat, lng, cong_suat_m3_ngay) values (u,'x',10.7,106.7,-1); insert into _t values (false,'cong suat am phai bi chan');
  exception when check_violation then insert into _t values (true,'cong suat am bi chan'); end;
  insert into public.sampling_capacity_tiers values (2090, 0, 1000, 2, 'tt'), (2090, 1000, null, 5, null);
  insert into _t values ((select count(*) from public.sampling_capacity_tiers where nam_ke_hoach = 2090) = 2, 'admin ghi/doc sampling_capacity_tiers');
  begin insert into public.sampling_capacity_tiers values (2090, 0, 500, 1, null); insert into _t values (false,'trung khoa bac phai bi chan');
  exception when unique_violation then insert into _t values (true,'trung khoa bac bi chan'); end;
  begin insert into public.sampling_capacity_tiers values (2028, 100, 100, 1, null); insert into _t values (false,'den<=tu phai bi chan');
  exception when check_violation then insert into _t values (true,'den<=tu bi chan'); end;
  begin insert into public.sampling_capacity_tiers values (2028, -1, null, 1, null); insert into _t values (false,'tu am phai bi chan');
  exception when check_violation then insert into _t values (true,'tu am bi chan'); end;
  begin insert into public.sampling_capacity_tiers values (2028, 0, null, -1, null); insert into _t values (false,'so mau am phai bi chan');
  exception when check_violation then insert into _t values (true,'so mau am bi chan'); end;
  begin insert into public.sampling_capacity_tiers values (1999, 0, null, 1, null); insert into _t values (false,'nam 1999 phai bi chan');
  exception when check_violation then insert into _t values (true,'nam ngoai 2026-2100 bi chan'); end;
end $$;

-- 5. người dùng thường
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role','authenticated')::text, true);
do $$
declare n int; u text;
begin
  select unit_code into u from _u;
  select count(*) into n from public.sampling_capacity_tiers where nam_ke_hoach = 2090; insert into _t values (n = 0, 'non-admin khong doc duoc tiers (thay ' || n || ')');
  select count(*) into n from public.water_source_stations;   insert into _t values (n = 0, 'non-admin khong doc duoc stations (thay ' || n || ')');
  begin insert into public.sampling_capacity_tiers values (2029, 0, null, 1, null); insert into _t values (false,'non-admin ghi tiers phai bi chan');
  exception when others then insert into _t values (true,'non-admin bi chan ghi tiers'); end;
  begin insert into public.water_source_stations(unit_code, station_name, lat, lng) values (u,'x',10.7,106.7); insert into _t values (false,'non-admin ghi stations phai bi chan');
  exception when others then insert into _t values (true,'non-admin bi chan ghi stations'); end;
end $$;

-- 6. anon
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare n int;
begin
  begin select count(*) into n from public.sampling_capacity_tiers where nam_ke_hoach = 2090; insert into _t values (n = 0, 'anon doc tiers ra 0 dong');
  exception when insufficient_privilege then insert into _t values (true,'anon bi chan doc tiers'); end;
  begin select count(*) into n from public.water_source_stations; insert into _t values (n = 0, 'anon doc stations ra 0 dong');
  exception when insufficient_privilege then insert into _t values (true,'anon bi chan doc stations'); end;
  begin insert into public.sampling_capacity_tiers values (2029, 0, null, 1, null); insert into _t values (false,'anon ghi tiers phai bi chan');
  exception when others then insert into _t values (true,'anon bi chan ghi tiers'); end;
  -- v_csccn công khai theo thiết kế (INV-05): ghi nhận hiện trạng
  select count(*) into n from public.v_csccn; insert into _t values (n = 89, 'anon doc v_csccn (cong khai theo thiet ke): ' || n);
end $$;
reset role;

select ok, name from _t order by ok, name;

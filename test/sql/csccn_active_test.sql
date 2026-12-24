-- SPEC-012. Chạy SAU 2 migration trong cùng giao dịch rồi ROLLBACK. Kết quả: 1 bảng (ok, name).
create temp table _t(ok boolean, name text);
grant all on _t to authenticated, anon;
create temp table _admin as select id from public.profiles where role='admin' limit 1;
create temp table _user as select id from public.profiles where role<>'admin' limit 1;
grant all on _admin, _user to authenticated, anon;
do $$ begin if (select count(*) from _admin) <> 1 or (select count(*) from _user) <> 1 then raise exception 'thieu tai khoan admin/thuong de kiem quyen'; end if; end $$;

do $$
declare n int; s numeric; r record;
begin
  select count(*), sum(capacity) into n, s from public.v_csccn;
  insert into _t values (n = 87 and s = 3813756, 'v_csccn: ' || n || ' co so, tong cong suat ' || s || ' (ky vong 87 / 3813756, SPEC-017)');
  select count(*) into n from public.units where mode='noikiem';
  insert into _t values (n = 89, 'units noikiem van 89 dong: ' || n);
  select count(*) into n from public.units where mode='ngoaikiem';
  insert into _t values (n = 170, 'units ngoaikiem khong doi: ' || n);
  select count(*) into n from public.units where is_active = false;
  insert into _t values (n = 2, 'dung 2 dong is_active=false: ' || n);
  select count(*) into n from public.units where (id,operational_status) in (('c34a65a6-34ea-4df3-b3be-d6a9d5659af6','standby'),('c8fc43b0-81ef-436b-962b-9e555e30c18e','merged_pipeline')) and is_active = false;
  insert into _t values (n = 2, '2 dong bi loai la Tan Quy Tay 2 (standby) va Thuan An (merged_pipeline)');
  select count(*) into n from public.v_csccn where id in ('c34a65a6-34ea-4df3-b3be-d6a9d5659af6','c8fc43b0-81ef-436b-962b-9e555e30c18e');
  insert into _t values (n = 0, 'v_csccn khong con 2 co so bi loai');
  select count(*) into n from public.units where capacity_schedule is not null;
  insert into _t values (n > 0, 'capacity_schedule nap duoc: ' || n || ' dong');
  -- 3 nha may can xac nhan: cong suat 2026-2027 phai khop
  for r in select csccn_name, capacity, (select (e->>'capacity')::numeric from jsonb_array_elements(capacity_schedule) e
              where (e->>'from') <= '2027-01-01' and (e->>'to') >= '2027-12-31' limit 1) as cs2027, capacity_note
           from public.v_csccn where id in ('d53203e2-5cc8-460a-bb19-61252f96b254','dfea27b6-8720-4c6e-9ad1-7d207f8918a2','f0ca2d96-2c9b-4f99-9b95-ed85a782a1cc') order by csccn_name loop
    insert into _t values (r.capacity = r.cs2027 and r.capacity = case r.csccn_name when 'NMN Sông Ray' then 15000 when 'Nhà máy nước Uyên Hưng' then 26000 when 'NMN Sông Hỏa' then 7000 end,
      'BANG 3 NHA MAY: ' || r.csccn_name || ' | capacity=' || r.capacity || ' | lo trinh 2027=' || coalesce(r.cs2027::text,'null') || ' | ' || r.capacity_note);
  end loop;
  select count(*) into n from public.v_csccn where id in ('d53203e2-5cc8-460a-bb19-61252f96b254','dfea27b6-8720-4c6e-9ad1-7d207f8918a2','f0ca2d96-2c9b-4f99-9b95-ed85a782a1cc');
  insert into _t values (n = 3, '3 nha may deu co trong v_csccn: ' || n);
  -- check constraint
  begin update public.units set operational_status='khac' where id='c34a65a6-34ea-4df3-b3be-d6a9d5659af6'; insert into _t values (false,'check: trang thai la phai bi tu choi');
  exception when check_violation then insert into _t values (true,'check: trang thai la bi tu choi'); end;
  begin update public.units set is_active=true where id='c34a65a6-34ea-4df3-b3be-d6a9d5659af6'; insert into _t values (false,'check: is_active khong khop trang thai phai bi tu choi');
  exception when check_violation then insert into _t values (true,'check: is_active lech operational_status bi tu choi'); end;
end $$;

-- quyền: user thường và anon không ghi được units; anon đọc được v_csccn
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', (select id from _user), 'role','authenticated')::text, true);
do $$ declare n int; begin
  begin update public.units set capacity = 1 where mode='noikiem'; get diagnostics n = row_count;
    insert into _t values (n = 0, 'user thuong UPDATE units: ' || n || ' dong (ky vong 0)');
  exception when insufficient_privilege then insert into _t values (true, 'user thuong UPDATE units bi chan'); end;
  select count(*) into n from public.v_csccn; insert into _t values (n = 87, 'user thuong doc v_csccn = ' || n);
end $$;
reset role;
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', (select id from _admin), 'role','authenticated')::text, true);
do $$ declare n int; begin
  begin update public.units set capacity = 1 where mode='noikiem'; get diagnostics n = row_count;
    insert into _t values (n = 0, 'admin (khong co chinh sach ghi) UPDATE units: ' || n || ' dong (ky vong 0)');
  exception when insufficient_privilege then insert into _t values (true, 'admin UPDATE units bi chan'); end;
end $$;
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ declare n int; begin
  begin update public.units set capacity = 1 where mode='noikiem'; get diagnostics n = row_count;
    insert into _t values (n = 0, 'anon UPDATE units: ' || n || ' dong (ky vong 0)');
  exception when insufficient_privilege then insert into _t values (true, 'anon UPDATE units bi chan'); end;
  select count(*) into n from public.v_csccn; insert into _t values (n = 87, 'anon doc v_csccn = ' || n);
end $$;
reset role;

-- runner áp mỗi migration 2 lần; mọi assertion trên chạy ở trạng thái sau lần 2 (cộng dồn sẽ làm tổng sai)
-- SPEC-017: sau migration csccn_capacity_cnat_20261224.sql
do $$
declare n int; s numeric;
begin
  select count(*) into n from public.units u join public.water_source_stations w on w.csccn_id=u.id where u.is_active and u.capacity is distinct from w.cong_suat_m3_ngay;
  insert into _t values (n = 0, 'SPEC-017: units.capacity = water_source_stations.cong_suat_m3_ngay cho moi co so hoat dong; lech ' || n);
  select count(*) into n from public.units where csccn_name in ('Nhà máy nước Tân Hiệp','Nhà máy nước Tân Hiệp 2') and capacity = 300000;
  insert into _t values (n = 2, 'SPEC-017: Tan Hiep va Tan Hiep 2 deu 300000: ' || n);
  select sum(capacity) into s from public.units where csccn_name in ('Nhà máy nước Thủ Đức','Chi nhánh cấp nước Dĩ An','Nhà máy nước Kênh Đông');
  insert into _t values (s = 1300000, 'SPEC-017: Thu Duc 750000 + Di An 350000 + Kenh Dong 200000 = ' || s);
  select count(*) into n from (values ('216df3f5-cf3f-4e76-a9b7-af7147d2a1aa',750000),('4c4d60f9-4be8-43b9-aae6-e8b116f3618c',300000),('74edab0b-1ea6-47aa-b550-0e8a200d7ce5',200000),('fcc16c05-8887-41f9-974f-225ff214dd02',50000),('294156cd-e304-466b-84f8-296c7ea41208',15000),('9f6856db-6b71-4535-9d29-e3ae60f130fc',35000),('870c01ca-c5c7-40ba-911e-cc7cb02cc654',350000),('2f015ef5-729b-4e14-badc-3d14d8bd1942',300000),('fdfc97da-e19e-4d1a-982f-a2e52443cd32',50000),('33f04699-a19a-4f40-8c13-af65b18f8a11',3000),('3336b909-4ed8-494f-ae43-04a317bd07dc',20000),('97e827b1-087f-4a2c-b27e-74ebc224a361',40000),('ca92b55d-c6a9-452d-9666-976928697a7a',9500),('95fdbfcb-e3bd-4a23-90b5-63f053fc3189',9500),('7d6302aa-092e-41de-9667-f9ee776091b5',3000)) e(id,cap) join public.units u on u.id=e.id::uuid join public.water_source_stations w on w.csccn_id=u.id where u.capacity=e.cap and w.cong_suat_m3_ngay=e.cap;
  insert into _t values (n = 15, 'SPEC-017: 15 co so dung cong suat ky vong theo tung id (units va stations): ' || n);
  select count(*) into n from (values ('dfea27b6-8720-4c6e-9ad1-7d207f8918a2',26000),('a7e6bd85-eebe-4e1f-b779-aee4eeed574a',3500)) e(id,cap) join public.units u on u.id=e.id::uuid and u.capacity=e.cap;
  insert into _t values (n = 2, 'SPEC-017: Uyen Hung 26000 va Phuoc Vinh 3500 giu nguyen (da xac nhan): ' || n);
  select count(*) into n from public.water_source_stations;
  insert into _t values (n = 89, 'SPEC-017: water_source_stations van 89 dong: ' || n);
end $$;

do $$ declare m text; begin
  select string_agg(name, '; ') into m from _t where ok is not true;
  if m is not null then raise exception 'TEST THAT BAI: %', m; end if;
end $$;
select ok, name from _t order by ok, name;

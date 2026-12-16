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
  insert into _t values (n = 87 and s = 3790956, 'v_csccn: ' || n || ' co so, tong cong suat ' || s || ' (ky vong 87 / 3790956)');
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
do $$ declare m text; begin
  select string_agg(name, '; ') into m from _t where ok is not true;
  if m is not null then raise exception 'TEST THAT BAI: %', m; end if;
end $$;
select ok, name from _t order by ok, name;

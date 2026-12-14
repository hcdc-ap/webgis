-- Chạy SAU wholesale_links_20261214.sql trong cùng giao dịch, rồi ROLLBACK (xem run_wholesale_links_test.sh).
create temp table _t(ok boolean, name text);
grant all on _t to authenticated, anon;
create temp table _admin as select id from public.profiles where role='admin' limit 1;
grant all on _admin to authenticated, anon;

do $$
declare n int; r record;
begin
  -- 1. seed đúng số dòng và đúng từng cơ sở
  select count(*) into n from public.water_wholesale_links; insert into _t values (n = 23, 'seed lien ket: 23 dong (' || n || ')');
  select count(*) into n from public.water_facility_adjustments where them_min_cuoi = 1; insert into _t values (n = 2, 'seed ngoai le: 2 xa lan +1 (' || n || ')');
  select count(*) into n from public.water_facility_adjustments a join public.v_csccn c on c.id = a.csccn_id
    where a.them_min_cuoi = 1 and ((btrim(c.csccn_name) = 'SG 8806' and c.capacity::numeric = 460) or (btrim(c.csccn_name) = 'SG 1710' and c.capacity::numeric = 490));
  insert into _t values (n = 2, 'dung hai xa lan SG 8806 va SG 1710, moi xa lan +1 (' || n || ')');
  select count(*) into n from public.water_wholesale_links where ghi_chu like '%ADMIN-EDIT%'; insert into _t values (n = 1, 'chay lai migration khong de len dong admin da sua (' || n || ')');
  select count(*) into n from public.water_facility_adjustments where ghi_chu like '%ADMIN-EDIT%'; insert into _t values (n = 1, 'chay lai migration khong de len ngoai le admin da sua (' || n || ')');
  select count(*) into n from public.water_wholesale_links l join public.v_csccn c on c.id = l.csccn_id where c.csccn_name in ('SG 8806','SG 1710'); insert into _t values (n = 0, 'xa lan khong bi coi la co so cap si');
  for r in select * from (values ('Nhà máy nước Thủ Đức',700000,4),('Nhà máy nước BOO Thủ Đức',300000,2),('Nhà máy nước Thủ Đức 3',300000,2),
      ('Nhà máy nước Tân Hiệp',300000,5),('Nhà máy nước Tân Hiệp 2',300000,5),('Nhà máy nước Kênh Đông',150000,3),('NMN Hồ Đá Đen',225000,2)) v(ten,cs,sl) loop
    select count(*) into n from public.water_wholesale_links l join public.v_csccn c on c.id = l.csccn_id where btrim(c.csccn_name) = r.ten and c.capacity::numeric = r.cs;
    insert into _t values (n = r.sl, 'lien ket ' || r.ten || ' = ' || r.sl || ' (' || n || ')');
  end loop;
  select count(*) into n from public.water_wholesale_links where ghi_chu is null or ghi_chu = ''; insert into _t values (n = 0, 'moi lien ket co ghi chu nguon');
  select count(distinct unit_code) into n from public.water_wholesale_links where unit_code in ('sawaco-ben-thanh','sawaco-gia-dinh','sawaco-phu-hoa-tan','bwaco-long-dien');
  insert into _t values (n = 4, '4 khu vuc khong co nha may deu nhan nuoc tu cap si (' || n || ')');

  -- 2. bảo toàn tổng mẫu: chia mẫu mạng theo dân số (số dư lớn nhất) phải ra đúng số kỳ vọng và đúng tổng
  -- (công thức bậc chỉ dùng làm đối chứng trong test: >= 30000 -> 4 + floor((cs-30000)/15000), trừ 1 mẫu bể)
  create temp table _pop on commit drop as
    select u.unit_code, sum(s."danSo"::numeric / (select count(*) from public.ward_water_unit x where x.ma_xa = u.ma_xa)) p
    from public.ward_water_unit u join public.hcm_ward_stats s on s."maXa" = u.ma_xa::bigint group by u.unit_code;
  create temp table _alloc on commit drop as
    with f as (select l.csccn_id, c.csccn_name, c.capacity::numeric cs, 4 + floor((c.capacity::numeric - 30000) / 15000) - 1 as mang
               from (select distinct csccn_id from public.water_wholesale_links) l join public.v_csccn c on c.id = l.csccn_id),
    x as (select f.csccn_id, f.csccn_name, f.mang, l.unit_code, f.mang * l.trong_so * p.p / sum(l.trong_so * p.p) over (partition by f.csccn_id) v
          from f join public.water_wholesale_links l on l.csccn_id = f.csccn_id join _pop p on p.unit_code = l.unit_code),
    y as (select *, floor(v) fl, row_number() over (partition by csccn_id order by (v - floor(v)) desc, unit_code) rk,
                 mang - sum(floor(v)) over (partition by csccn_id) du from x)
    select csccn_name, unit_code, (fl + case when rk <= du then 1 else 0 end)::int mau, mang::int mang from y;
  select count(*) into n from _alloc a join (select csccn_name, sum(mau) s, max(mang) m from _alloc group by 1) t using (csccn_name) where t.s <> t.m;
  insert into _t values (n = 0, 'bao toan: moi nha may chia du dung so mau mang');
  select sum(mau) into n from _alloc; insert into _t values (n = 158, 'tong mau mang phan bo = 158 (' || n || ')');
  select count(*) into n from (values
      ('Nhà máy nước Thủ Đức','sawaco-thu-duc',22),('Nhà máy nước Thủ Đức','sawaco-ben-thanh',6),('Nhà máy nước Thủ Đức','sawaco-gia-dinh',11),('Nhà máy nước Thủ Đức','sawaco-phu-hoa-tan',8),
      ('Nhà máy nước BOO Thủ Đức','sawaco-thu-duc',15),('Nhà máy nước BOO Thủ Đức','sawaco-phu-hoa-tan',6),
      ('Nhà máy nước Thủ Đức 3','sawaco-thu-duc',15),('Nhà máy nước Thủ Đức 3','sawaco-phu-hoa-tan',6),
      ('Nhà máy nước Tân Hiệp','sawaco-nuoc-ngam',2),('Nhà máy nước Tân Hiệp','sawaco-gia-dinh',3),('Nhà máy nước Tân Hiệp','sawaco-tan-hoa',4),('Nhà máy nước Tân Hiệp','sawaco-trung-an',5),('Nhà máy nước Tân Hiệp','sawaco-cho-lon',7),
      ('Nhà máy nước Tân Hiệp 2','sawaco-nuoc-ngam',2),('Nhà máy nước Tân Hiệp 2','sawaco-gia-dinh',3),('Nhà máy nước Tân Hiệp 2','sawaco-tan-hoa',4),('Nhà máy nước Tân Hiệp 2','sawaco-trung-an',5),('Nhà máy nước Tân Hiệp 2','sawaco-cho-lon',7),
      ('Nhà máy nước Kênh Đông','saigon-water-cu-chi',2),('Nhà máy nước Kênh Đông','sawaco-gia-dinh',4),('Nhà máy nước Kênh Đông','sawaco-tan-hoa',5),
      ('NMN Hồ Đá Đen','bwaco-ba-ria',8),('NMN Hồ Đá Đen','bwaco-long-dien',8)) e(ten,u,k)
    left join _alloc a on btrim(a.csccn_name) = e.ten and a.unit_code = e.u where a.mau is distinct from e.k;
  insert into _t values (n = 0, 'phan bo dung 23 gia tri ky vong (sai ' || n || ')');

  -- 3. ràng buộc
  select id into r from public.v_csccn limit 1;
  begin insert into public.water_wholesale_links (csccn_id, unit_code, trong_so, ghi_chu) values (r.id, 'sawaco-thu-duc', 0, 'x'); insert into _t values (false, 'trong_so = 0 phai bi chan');
  exception when check_violation then insert into _t values (true, 'trong_so = 0 bi chan'); end;
  begin insert into public.water_wholesale_links (csccn_id, unit_code, trong_so, ghi_chu) values (r.id, 'sawaco-thu-duc', -1, 'x'); insert into _t values (false, 'trong_so am phai bi chan');
  exception when check_violation then insert into _t values (true, 'trong_so am bi chan'); end;
  begin insert into public.water_wholesale_links (csccn_id, unit_code, ghi_chu) values (r.id, 'khong-co-khu-vuc-nay', 'x'); insert into _t values (false, 'unit_code la phai bi chan');
  exception when foreign_key_violation then insert into _t values (true, 'unit_code khong ton tai bi chan'); end;
  begin insert into public.water_wholesale_links (csccn_id, unit_code, ghi_chu) values (r.id, 'sawaco-thu-duc', 'x'), (r.id, 'sawaco-thu-duc', 'x'); insert into _t values (false, 'trung khoa phai bi chan');
  exception when unique_violation then insert into _t values (true, 'trung (csccn_id, unit_code) bi chan'); end;
  begin insert into public.water_wholesale_links (csccn_id, unit_code, trong_so, ghi_chu) values (r.id, 'sawaco-cho-lon', 'NaN'::numeric, 'x'); insert into _t values (false, 'trong_so NaN phai bi chan');
  exception when check_violation then insert into _t values (true, 'trong_so NaN bi chan'); end;
  begin insert into public.water_wholesale_links (csccn_id, unit_code, trong_so, ghi_chu) values (r.id, 'sawaco-cho-lon', 'Infinity'::numeric, 'x'); insert into _t values (false, 'trong_so Infinity phai bi chan');
  exception when check_violation then insert into _t values (true, 'trong_so Infinity bi chan'); end;
  begin insert into public.water_wholesale_links (csccn_id, unit_code, ghi_chu) values (r.id, 'sawaco-cho-lon', E'\t\n '); insert into _t values (false, 'ghi_chu trong phai bi chan');
  exception when check_violation then insert into _t values (true, 'ghi_chu trong bi chan'); end;
  begin insert into public.water_wholesale_links (csccn_id, unit_code) values (r.id, 'sawaco-cho-lon'); insert into _t values (false, 'thieu ghi_chu phai bi chan');
  exception when not_null_violation then insert into _t values (true, 'lien ket thieu ghi_chu bi chan'); end;
  begin insert into public.water_facility_adjustments (csccn_id, them_min_cuoi, ghi_chu) values (gen_random_uuid(), -1, 'x'); insert into _t values (false, 'them_min_cuoi am phai bi chan');
  exception when check_violation then insert into _t values (true, 'them_min_cuoi am bi chan'); end;
  begin insert into public.water_facility_adjustments (csccn_id, them_min_cuoi, ghi_chu) values (gen_random_uuid(), 6, 'x'); insert into _t values (false, 'them_min_cuoi > 5 phai bi chan');
  exception when check_violation then insert into _t values (true, 'them_min_cuoi > 5 bi chan'); end;
  begin insert into public.water_facility_adjustments (csccn_id, them_min_cuoi) values (gen_random_uuid(), 1); insert into _t values (false, 'thieu ghi_chu phai bi chan');
  exception when not_null_violation then insert into _t values (true, 'thieu ghi_chu bi chan'); end;
end $$;

-- 4. quyền: admin đọc + ghi
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', (select id from _admin), 'role','authenticated')::text, true);
do $$ declare n int; begin
  select count(*) into n from public.water_wholesale_links; insert into _t values (n = 23, 'admin doc 23 lien ket (' || n || ')');
  select count(*) into n from public.water_facility_adjustments; insert into _t values (n = 2, 'admin doc 2 ngoai le (' || n || ')');
  begin update public.water_wholesale_links set trong_so = 1.5 where unit_code = 'bwaco-long-dien'; get diagnostics n = row_count; insert into _t values (n = 1, 'admin sua trong_so (' || n || ')');
  exception when others then insert into _t values (false, 'admin sua: ' || sqlerrm); end;
  begin delete from public.water_facility_adjustments where ghi_chu like 'SPEC-009%' and them_min_cuoi = 1 and csccn_id = (select csccn_id from public.water_facility_adjustments limit 1); get diagnostics n = row_count; insert into _t values (n = 1, 'admin xoa 1 ngoai le (' || n || ')');
  exception when others then insert into _t values (false, 'admin xoa: ' || sqlerrm); end;
end $$;

-- 5. người dùng thường: đọc được, không ghi được
select set_config('request.jwt.claims', json_build_object('sub', gen_random_uuid(), 'role','authenticated')::text, true);
do $$ declare n int; begin
  select count(*) into n from public.water_wholesale_links; insert into _t values (n = 23, 'nguoi dung thuong doc 23 lien ket (' || n || ')');
  select count(*) into n from public.water_facility_adjustments; insert into _t values (n >= 1, 'nguoi dung thuong doc ngoai le (' || n || ')');
  begin update public.water_wholesale_links set trong_so = 9; get diagnostics n = row_count; insert into _t values (n = 0, 'nguoi dung thuong khong sua duoc lien ket (sua ' || n || ')');
  exception when others then insert into _t values (true, 'nguoi dung thuong bi chan sua lien ket'); end;
  begin delete from public.water_wholesale_links; get diagnostics n = row_count; insert into _t values (n = 0, 'nguoi dung thuong khong xoa duoc lien ket (xoa ' || n || ')');
  exception when others then insert into _t values (true, 'nguoi dung thuong bi chan xoa lien ket'); end;
  begin insert into public.water_facility_adjustments (csccn_id, them_min_cuoi, ghi_chu) values (gen_random_uuid(), 1, 'x'); insert into _t values (false, 'nguoi dung thuong them ngoai le phai bi chan');
  exception when others then insert into _t values (true, 'nguoi dung thuong bi chan them ngoai le'); end;
  begin update public.water_facility_adjustments set them_min_cuoi = 5; get diagnostics n = row_count; insert into _t values (n = 0, 'nguoi dung thuong khong sua duoc ngoai le (sua ' || n || ')');
  exception when others then insert into _t values (true, 'nguoi dung thuong bi chan sua ngoai le'); end;
end $$;
reset role;

-- 6. anon: không đọc, không ghi
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ declare n int; begin
  begin select count(*) into n from public.water_wholesale_links; insert into _t values (n = 0, 'anon doc lien ket ra 0 dong');
  exception when insufficient_privilege then insert into _t values (true, 'anon bi chan doc lien ket'); end;
  begin select count(*) into n from public.water_facility_adjustments; insert into _t values (n = 0, 'anon doc ngoai le ra 0 dong');
  exception when insufficient_privilege then insert into _t values (true, 'anon bi chan doc ngoai le'); end;
  begin insert into public.water_wholesale_links (csccn_id, unit_code, ghi_chu) values (gen_random_uuid(), 'sawaco-thu-duc', 'x'); insert into _t values (false, 'anon them phai bi chan');
  exception when others then insert into _t values (true, 'anon bi chan them lien ket'); end;
end $$;
reset role;

select ok, name from _t order by ok, name;

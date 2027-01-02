-- SPEC-018 đợt 2. Dữ liệu tổng hợp, trong giao dịch ROLLBACK: bash test/sql/run_research_protocol_test.sh
create or replace function pg_temp.loi(q text, can text) returns boolean language plpgsql as $f$
begin
  begin execute q; exception when others then
    if position(can in sqlerrm) = 0 then raise exception 'LOI KHAC MONG DOI [%] thay vi [%]', sqlerrm, can; end if; return true; end;
  return false;
end $f$;
do $$ begin assert (select count(*) from information_schema.columns where table_schema = 'public' and table_name like 'research\_%' and (column_name ~ 'khong_dat|hl_vs|ket_cuc')) = 0, 'co cot ket cuc'; end $$;
delete from research_lop_nguon;   -- lớp thật (nếu có) không được ảnh hưởng test
insert into research_datasets (id, ten, loai, ky_xet_tu, ky_xet_den, nguong_ap_luc_m) values ('tt', 'thu', 'chinh', '2026-01-01', '2026-12-31', null), ('trong', 'rong', 'chinh', '2026-01-01', '2026-12-31', null);
insert into research_kenh_khoa (id, khoa_bam) values (1, encode(sha256(repeat('r', 40)::bytea), 'hex')) on conflict (id) do update set khoa_bam = excluded.khoa_bam;
-- 20 điểm: 1 Côn Đảo, 1 ngoài khơi, còn lại lấy tâm phường thật
insert into research_points (dataset_id, diem_id, lat, lng) select 'tt', 'T' || lpad(n::text, 2, '0'), case n when 1 then 8.693636 when 2 then 9.5 else lat end, case n when 1 then 106.602617 when 2 then 107.6 else lng end
  from (select row_number() over (order by "maXa") n, ST_Y(geom) lat, ST_X(geom) lng from hcm_ward_stats order by "maXa" limit 20) x;
insert into research_dataset_samples values ('tt', 'M1', 'T01', 'dinh_ky');
create temp table _r as select jsonb_agg(jsonb_build_object('diem_id', diem_id, 'vi_tri_mang', 'Cuối', 'ap_luc_m', 8, 'qua_be_chua', false, 'so_khieu_nai', 0, 'tuoi_ong_nam', 12.5, 'uoc_luong', jsonb_build_array('KN04'), 'ngay_thu_thap', '2027-01-15', 'ty_le_gieng', 5) order by diem_id) p from research_points where dataset_id = 'tt';
grant select on _r to anon, authenticated;
create function pg_temp.db(sua jsonb default '{}', thu boolean default false, giam boolean default false) returns jsonb language sql as $f$ select research_points_sync(repeat('r', 40), 'tt', jsonb_set(p, '{0}', p->0 || sua), thu, giam) from _r $f$;

set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin
  assert pg_temp.loi('select * from research_points', 'permission denied') and pg_temp.loi('select * from research_kenh_khoa', 'permission denied') and pg_temp.loi('select * from research_locks', 'permission denied'), 'anon doc bang';
  assert pg_temp.loi($q$select research_tinh_tieu_chi('tt')$q$, 'permission denied') and pg_temp.loi($q$select research_unlock(gen_random_uuid(), 'ly do dai dong')$q$, 'permission denied'), 'anon goi ham admin';
  assert pg_temp.loi($q$select _research_mo('tt')$q$, 'permission denied'), 'anon goi ham noi bo';
  assert pg_temp.loi($q$select research_points_sync(repeat('x', 40), 'tt', '[]')$q$, 'Khóa kênh') and pg_temp.loi($q$select research_points_sync(null, 'tt', '[]')$q$, 'Khóa kênh'), 'sai khoa';
  assert pg_temp.loi($q$select research_points_sync(repeat('r', 40), 'tt', (select p - 0 from _r))$q$, 'không khớp'), 'thieu diem';
  assert pg_temp.loi($q$select research_points_sync(repeat('r', 40), 'tt', (select p || jsonb_build_array(p->0) from _r))$q$, 'không khớp'), 'trung diem';
  assert pg_temp.loi($q$select pg_temp.db('{"diem_id":"LA"}')$q$, 'không khớp'), 'ma la';
  assert pg_temp.loi($q$select research_points_sync(repeat('r', 40), 'tt', (select jsonb_agg(e - 'ty_le_gieng') from _r, jsonb_array_elements(p) e))$q$, 'bản cũ'), 'script cu';
  assert pg_temp.loi($q$select pg_temp.db('{"ty_le_gieng":101}')$q$, 'check') and pg_temp.loi($q$select pg_temp.db('{"ty_le_gieng":-1}')$q$, 'check'), 'ty le gieng ngoai khoang';
  assert pg_temp.loi($q$select pg_temp.db('{"diem_bat_loi":true}')$q$, 'xr05_can_cu') and (pg_temp.db('{"diem_bat_loi":true,"can_cu_bat_loi":"Cốt nền cao"}', true)->>'thu')::boolean, 'XR05 Co phai kem can cu';
  assert pg_temp.loi($q$select pg_temp.db('{"vi_tri_mang":"Khác"}')$q$, 'check') and pg_temp.loi($q$select pg_temp.db('{"tuoi_ong_nam":999}')$q$, 'check') and pg_temp.loi($q$select pg_temp.db('{"uoc_luong":["HQ01"]}')$q$, 'ước lượng'), 'gia tri sai';
  assert (pg_temp.db('{}', true)->>'thu')::boolean, 'ban thu';
end $$;
reset role;
do $$ begin assert (select count(vi_tri_mang) from research_points where dataset_id = 'tt') = 0, 'ban thu phai hoan tac'; end $$;
do $$ begin assert (select ten_tieu_chi from delphi_criteria where ma_tieu_chi = 'KN07') like 'Khu vực đã có mạng%', 'ten XR07'; assert (select nguong_ap_luc_m from research_datasets where id = 'nk2026') = 10, 'nguong XR02 mac dinh'; assert (select bool_and(can_tinh_lai) from research_points where dataset_id = 'nk2026'), 'doi nguong phai tinh lai'; end $$;
set local role anon;
do $$ declare x jsonb; begin
  x := pg_temp.db('{"tuoi_ong_nam":null,"mat_do_dan_cu":9,"lat":1}'); assert (x->>'n')::int = 20 and (x#>>'{co_du_lieu,XR04}')::int = 19 and (x#>>'{co_du_lieu,XR07}')::int = 20, 'dong bo: ' || x;
  assert pg_temp.loi($q$select research_points_sync(repeat('r', 40), 'tt', (select jsonb_agg(e - 'vi_tri_mang') from _r, jsonb_array_elements(p) e))$q$, 'xóa nhầm'), 'sut du lieu';
  assert pg_temp.loi($q$select research_points_sync(repeat('r', 40), 'tt', (select jsonb_agg(e || '{"ty_le_gieng":null,"nguon_gieng":true}') from _r, jsonb_array_elements(p) e))$q$, 'XR07_ty_le'), 'mat ty le gieng';
end $$;
reset role;
do $$ begin
  assert (select count(vi_tri_mang) from research_points where dataset_id = 'tt') = 20, 'sut du lieu ma van ghi';
  assert (select lat = 8.693636 and mat_do_dan_cu is null and tuoi_ong_nam is null and ap_luc_yeu is null and co_khieu_nai is false from research_points where dataset_id = 'tt' and diem_id = 'T01'), 'cot cam bi ghi, hoac null thanh 0, hoac XR02 tinh khi chua co nguong';
end $$;

-- người dùng thường
create temp table _u as select (select id from profiles where role::text = 'admin' limit 1) ad, (select id from profiles where role::text <> 'admin' limit 1) us; grant select on _u to authenticated;
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', us)::text, true) from _u; set local role authenticated;
do $$ begin
  assert (select count(*) from research_points) = 0 and (select count(*) from research_locks) = 0, 'nguoi thuong doc duoc';
  assert pg_temp.loi($q$select research_tinh_tieu_chi('tt')$q$, 'Chỉ admin') and pg_temp.loi($q$select research_lock('tt', '{}', '[]', 'abc', now())$q$, 'Chỉ admin') and pg_temp.loi($q$select research_unlock(gen_random_uuid(), 'ly do dai dong')$q$, 'Chỉ admin'), 'nguoi thuong goi ham admin';
  assert pg_temp.loi($q$insert into research_datasets values ('z', 'z', 'chinh', now(), now())$q$, 'permission denied'), 'ghi thang';
end $$;
reset role; select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', ad, 'email', 'admin@test')::text, true) from _u; set local role authenticated;
do $$ declare x jsonb; begin
  assert pg_temp.loi($q$update research_points set lat = 10$q$, 'permission denied'), 'admin ghi thang';
  x := research_tinh_tieu_chi('tt', 10); assert (x->>'n')::int = 20 and (x->>'ngoai_ranh_gioi')::int >= 1 and (x->>'vi_tri_12_thang_truoc')::int > 1000, 'tinh tieu chi: ' || x;
  assert (select ap_luc_yeu from research_points where dataset_id = 'tt' and diem_id = 'T03'), 'XR02 theo nguong';
  assert (select ma_xa is not null and vung_mu is not null from research_points where dataset_id = 'tt' and diem_id = 'T01'), 'Con Dao phai trong ranh gioi';
  assert (select ma_xa is null and mat_do_dan_cu is null and vung_mu is null from research_points where dataset_id = 'tt' and diem_id = 'T02'), 'ngoai khoi phai null, khong doan';
  assert (select count(*) from research_points where dataset_id = 'tt' and (gan_o_nhiem is not null or kc_o_nhiem_m is not null or bien_dong_mua is not null)) = 0 and x->'XR08' = 'null', 'chua co lop thi XR08 phai trong';
  assert (select bool_and(khoang_cach_diem > 1) from research_points where dataset_id = 'tt'), 'BP02';
end $$;
reset role;
-- đối chiếu BP01, BP02 bằng cách tính khác (geography, làm lại từ đầu)
do $$ declare s int; begin
  select count(*) into s from research_points p where dataset_id = 'tt' and abs(khoang_cach_diem - (select min(d) from (select ST_Distance(ST_SetSRID(ST_MakePoint(w.lng::float8, w.lat::float8), 4326)::geography, ST_SetSRID(ST_MakePoint(p.lng::float8, p.lat::float8), 4326)::geography) d
    from water_reports w join units u on lower(trim(u.maphuong)) = lower(trim(w.maphuong_temp)) and u.mode = 'ngoaikiem' where status = 'approved' and extract(year from sampling_date) = 2025) q where d > 2)) > 0.002 * khoang_cach_diem + 1;
  assert s = 0, 'BP02 lech ' || s;
end $$;

-- tọa độ từ trang tính (mục 4.7): T03 gắn với một mẫu 2026 có thật (giao dịch ROLLBACK)
create temp table _m as select sample_code sc, lat, lng from water_reports where status = 'approved' and sampling_date between '2026-01-01' and '2026-12-31' and lat between 10.5 and 11 and lng between 106.5 and 106.9 and sample_code in (select sample_code from water_reports group by 1 having count(*) = 1) order by sample_code limit 1;
update research_points p set lat = m.lat, lng = m.lng from _m m where dataset_id = 'tt' and diem_id = 'T03';
insert into research_dataset_samples select 'tt', sc, 'T03', 'dinh_ky' from _m; grant select on _m to anon, authenticated;
create temp table _wr as select md5(string_agg(w::text, '|' order by id)) h from water_reports w where sample_code not in (select sc from _m);
create function pg_temp.td(ma text, dlat numeric, dlng numeric default 0, thu boolean default false, xn text default null) returns jsonb language sql as $f$ select research_toado_nhan(repeat('r', 40), 'tt', jsonb_build_array(jsonb_build_object('diem_id', ma, 'lat', lat + dlat, 'lng', lng + dlng, 'xac_nhan', xn)), thu) from _m $f$;
set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ declare x jsonb; begin
  assert pg_temp.loi('select * from research_toado_de_xuat', 'permission denied') and pg_temp.loi($q$select * from research_toado_cho('tt')$q$, 'permission denied') and pg_temp.loi($q$select research_toado_duyet('tt', '{1}', true, null)$q$, 'permission denied'), 'anon duyet';
  assert pg_temp.loi($q$select research_toado_nhan(repeat('x', 40), 'tt', '[]')$q$, 'Khóa kênh'), 'sai khoa toa do';
  assert pg_temp.loi($q$select pg_temp.td('LA', 0)$q$, 'lạ hoặc trùng') and pg_temp.loi($q$select pg_temp.td('T03', 5)$q$, 'ngoài khoảng') and pg_temp.loi($q$select research_toado_nhan(repeat('r', 40), 'tt', '[{"diem_id":"T03","lat":10.5}]')$q$, 'ngoài khoảng'), 'dau vao toa do';
  x := pg_temp.td('T03', 0.000005); assert (x->>'moi')::int = 0, 'duoi 1 m khong tao: ' || x;
  x := pg_temp.td('T03', -1.8, 1.0); assert (x->>'moi')::int = 0 and x->'ngoai_ranh_gioi' = '["T03"]', 'ngoai TP: ' || x;
  x := pg_temp.td('T03', 0.001, 0, true); assert (x->>'moi')::int = 1, 'ban thu';
  x := pg_temp.td('T03', 0.001); assert (x->>'moi')::int = 1 and (x->>'cho_duyet')::int = 1, 'ban thu phai hoan tac, ban that phai ghi: ' || x;
  x := pg_temp.td('T03', 0.001, 0, false, 'Đúng – đã đo GPS tại vòi lấy mẫu'); assert (x->>'moi')::int = 1 and (x->>'cho_duyet')::int = 1, 'xac nhan doi thi phai la de xuat moi';
  x := pg_temp.td('T03', 0.001, 0, false, 'Đúng – đã đo GPS tại vòi lấy mẫu'); assert (x->>'moi')::int = 0 and (x->>'cho_duyet')::int = 1, 'gui lai khong nhan doi';
  x := pg_temp.td('T03', 0.002); assert (x->>'moi')::int = 1 and (x->>'cho_duyet')::int = 1, 'so moi thay so cu';
end $$;
reset role;
do $$ begin
  assert (select array_agg(trang_thai order by id) from research_toado_de_xuat where dataset_id = 'tt') = '{thay_the,thay_the,cho_duyet}', 'nhat ky';
  assert (select abs(lech_m - 221) < 3 from research_toado_de_xuat where dataset_id = 'tt' and trang_thai = 'cho_duyet'), 'khoang lech';
  assert (select p.lat = m.lat and w.lat = m.lat from _m m join water_reports w on w.sample_code = sc join research_points p on p.dataset_id = 'tt' and p.diem_id = 'T03'), 'nhan de xuat ma da doi toa do that';
end $$;
select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', us)::text, true) from _u; set local role authenticated;
do $$ begin assert (select count(*) from research_toado_de_xuat) = 0 and pg_temp.loi($q$select * from research_toado_cho('tt')$q$, 'Chỉ admin') and pg_temp.loi($q$select research_toado_duyet('tt', '{1}', true, null)$q$, 'Chỉ admin'), 'nguoi thuong duyet toa do'; end $$;
reset role; select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', ad, 'email', 'admin@test')::text, true) from _u; set local role authenticated;
create function pg_temp.duyet(ok boolean, gc text default null, muc int default null) returns jsonb language sql as $f$ select research_toado_duyet('tt', array(select id from research_toado_de_xuat where dataset_id = 'tt' and trang_thai = 'cho_duyet'), ok, gc, muc::smallint) $f$;
do $$ declare x jsonb; i bigint; begin
  assert (select count(*) = 1 and min(dia_chi) is not null and min(xa_moi) is not null from research_toado_cho('tt')), 'danh sach cho';
  assert pg_temp.loi('select pg_temp.duyet(false)', 'lý do') and pg_temp.loi('select pg_temp.duyet(true, null, 1)', 'lý do') and pg_temp.loi($q$select pg_temp.duyet(true, 'x', 4)$q$, 'check') and pg_temp.loi($q$select research_toado_duyet('tt', '{}', true, null)$q$, 'Chưa chọn'), 'thieu ly do';
  x := pg_temp.duyet(false, 'Đơn vị nhập nhầm'); assert (x->>'n')::int = 1 and (x->>'mau')::int = 0, 'tu choi';
  x := pg_temp.td('T03', 0.002); assert (x->>'moi')::int = 0 and (x->>'cho_duyet')::int = 0, 'da tu choi khong hien lai';
  perform pg_temp.td('T03', 0.003); select id into i from research_toado_cho('tt');
  assert pg_temp.loi(format($q$select research_toado_duyet('tt', '{%s,0}', true, null)$q$, i), 'tải lại') , 'mot id hong thi ca lan khong ghi';
end $$;
reset role; update water_reports set lat = lat + 0.01 where sample_code = (select sc from _m); set local role authenticated;
do $$ begin assert pg_temp.loi('select pg_temp.duyet(true)', 'sửa ở nơi khác'), 'water_reports da doi'; end $$;
reset role; update water_reports set lat = (select lat from _m) where sample_code = (select sc from _m); update research_points set lat = lat + 0.01 where dataset_id = 'tt' and diem_id = 'T03'; set local role authenticated;
do $$ begin assert pg_temp.loi('select pg_temp.duyet(true)', 'đã khác'), 'research_points da doi'; end $$;
reset role; update research_points set lat = (select lat from _m) where dataset_id = 'tt' and diem_id = 'T03'; insert into research_dataset_samples values ('tt', 'KHONG-CO', 'T03', 'dinh_ky'); set local role authenticated;
do $$ begin assert pg_temp.loi('select pg_temp.duyet(true)', 'Không thấy đủ mẫu'), 'chi doi duoc mot phan mau'; end $$;
reset role; delete from research_dataset_samples where dataset_id = 'tt' and sample_code = 'KHONG-CO'; set local role authenticated;
do $$ declare x jsonb; begin
  x := pg_temp.duyet(true, 'GPS tại vòi', 1); assert (x->>'n')::int = 1 and (x->>'mau')::int = 1, 'duyet: ' || x;
  assert (select p.lat = m.lat + 0.003 and p.muc_dinh_vi = 1 and p.can_tinh_lai from _m m, research_points p where p.dataset_id = 'tt' and p.diem_id = 'T03'), 'diem phai doi';
  assert (select nguoi_xu_ly = 'admin@test' and lat_cu = m.lat from research_toado_de_xuat, _m m where dataset_id = 'tt' and trang_thai = 'da_duyet'), 'nhat ky duyet';
  perform pg_temp.td('T01', 0); assert pg_temp.loi('select pg_temp.duyet(true)', 'Không thấy đủ mẫu'), 'diem khong co mau that';
  perform pg_temp.duyet(false, 'Dọn sau test');
end $$;
reset role;
do $$ begin
  assert (select w.lat = m.lat + 0.003 and w.lng = m.lng from _m m join water_reports w on w.sample_code = sc), 'water_reports phai doi';
  assert (select h from _wr) = (select md5(string_agg(w::text, '|' order by id)) from water_reports w where sample_code not in (select sc from _m)), 'dong khac cua water_reports bi doi';
end $$;


-- khóa (SPEC-036: phải đủ mức định vị mới khóa được)
create temp table _muc as select diem_id, muc_dinh_vi m from research_points where dataset_id = 'tt'; update research_points set muc_dinh_vi = 1 where dataset_id = 'tt';
delete from ahp_submissions;
update delphi_criteria set trang_thai = 'ung_vien';
update delphi_criteria set trang_thai = 'giu_lai' where ma_tieu_chi in ('KN01', 'HQ01'); delete from criteria_weights;
insert into criteria_weights (ma_tieu_chi, nhom, w_nhom, w_cuc_bo, w_toan_cuc) select ma_tieu_chi, nhom, 0.5, 1, 0.5 from delphi_criteria where trang_thai = 'giu_lai';
create temp table _d as select jsonb_agg(jsonb_build_object('diem_id', diem_id, 'do_phu_r', 1, 'r', v, 'xep_hang', hg, 'do_phu_nc', 1, 'r_nc', v, 'nhom_nc', case when v <= 0.2 then 'Thấp' when v <= 0.3 then 'Trung bình' else 'Cao' end) order by diem_id) d, max(cap_nhat) t from (select *, rank() over (order by v desc) hg from (select *, (0.1 * (1 + right(diem_id, 1)::int % 4)) v from research_points where dataset_id = 'tt') a) b; grant select on _d to authenticated;
update delphi_criteria set bat_buoc = true where trang_thai = 'giu_lai';
create function pg_temp.pl(sua jsonb default '{}') returns jsonb language sql as $f$ select '{"trong_so":{"KN01":0.5,"HQ01":0.5},"tieu_chi":[{"ma":"KN01","du_kien":"BB"},{"ma":"HQ01","du_kien":"BB"}],"chong_lan":[],"jenks_r_nc":[0.2,0.3],"nguong":{"XR02":10,"XR08":500,"HQ02":300},"ly_do_bo_cap_nuoc":"chưa ghi nhóm"}'::jsonb || sua $f$;
set local role authenticated;
do $$ declare k jsonb; begin
  assert pg_temp.loi($q$select research_lock('trong', pg_temp.pl(), '[]', 'Nguoi A', null)$q$, 'chưa có điểm'), 'khoa bo rong';
  assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl(), d, 'Nguoi A', t - interval '1 second') from _d$q$, 'đã thay đổi'), 'du lieu cu';
  assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl('{"trong_so":{"KN01":0.6,"HQ01":0.4}}'), d, 'Nguoi A', t) from _d$q$, 'Trọng số'), 'trong so khac';
  assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl('{"tieu_chi":[{"ma":"KN01","du_kien":"TC"},{"ma":"HQ01","du_kien":"BB"}]}'), d, 'Nguoi A', t) from _d$q$, 'Phân loại'), 'bat buoc cu';
  assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl('{"chong_lan":[{"a":"KN01"}]}'), d, 'Nguoi A', t) from _d$q$, 'chồng lấn'), 'chong lan';
  assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl('{"jenks_r_nc":null}'), d, 'Nguoi A', t) from _d$q$, 'Jenks'), 'thieu jenks';
  assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl(), d - 0, 'Nguoi A', t) from _d$q$, 'đủ mọi điểm'), 'thieu diem';
  assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl(), (select jsonb_agg(jsonb_build_object('diem_id', x->'diem_id')) from jsonb_array_elements(d) x), 'Nguoi A', t) from _d$q$, 'nhất quán'), 'diem rong';
  assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl(), jsonb_set(d, '{0,xep_hang}', '99'), 'Nguoi A', t) from _d$q$, 'nhất quán') and pg_temp.loi($q$select research_lock('tt', pg_temp.pl(), jsonb_set(d, '{0,do_phu_r}', '0.3'), 'Nguoi A', t) from _d$q$, 'nhất quán') and pg_temp.loi($q$select research_lock('tt', pg_temp.pl(), jsonb_set(d, '{0,nhom_nc}', 'null'), 'Nguoi A', t) from _d$q$, 'nhất quán'), 'hang, do phu, nhom sai';
end $$;
do $$ begin assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl(), d, 'Nguoi A', t) from _d$q$, 'vừa đổi tọa độ'), 'chua tinh lai ma khoa duoc'; perform research_tinh_tieu_chi('tt', 10); end $$;
reset role; drop table _d; create temp table _d as select jsonb_agg(jsonb_build_object('diem_id', diem_id, 'do_phu_r', 1, 'r', v, 'xep_hang', hg, 'do_phu_nc', 1, 'r_nc', v, 'nhom_nc', case when v <= 0.2 then 'Thấp' when v <= 0.3 then 'Trung bình' else 'Cao' end) order by diem_id) d, max(cap_nhat) t from (select *, rank() over (order by v desc) hg from (select *, (0.1 * (1 + right(diem_id, 1)::int % 4)) v from research_points where dataset_id = 'tt') a) b; grant select on _d to authenticated;
set local role authenticated; do $$ begin assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl(), d, 'Nguoi A', t) from _d$q$, 'chưa gắn mẫu'), 'diem khong co mau'; end $$;
reset role; insert into research_dataset_samples select 'tt', 'M' || diem_id, diem_id, 'dinh_ky' from research_points where dataset_id = 'tt'; set local role authenticated;
do $$ declare k jsonb; begin
  assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl(), d, ' ', t) from _d$q$, 'check'), 'thieu nguoi tham du';
  assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl() - 'nguong', d, 'Nguoi A', t) from _d$q$, 'thiếu ngưỡng') and pg_temp.loi($q$select research_lock('tt', pg_temp.pl('{"nguong":{"XR02":"10","XR08":500,"HQ02":300}}'), d, 'Nguoi A', t) from _d$q$, 'thiếu ngưỡng'), 'khoa thieu nguong';
  assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl('{"nguong":{"XR02":12,"XR08":500,"HQ02":300}}'), d, 'Nguoi A', t) from _d$q$, 'không khớp ngưỡng') and pg_temp.loi($q$select research_lock('tt', pg_temp.pl('{"nguong":{"XR02":10,"XR08":250,"HQ02":300}}'), d, 'Nguoi A', t) from _d$q$, 'không khớp ngưỡng') and pg_temp.loi($q$select research_lock('tt', pg_temp.pl('{"nguong":{"XR02":10,"XR08":500,"HQ02":300.5}}'), d, 'Nguoi A', t) from _d$q$, 'không khớp ngưỡng'), 'khoa sai nguong';
  select research_lock('tt', pg_temp.pl(), d, 'Nguoi A', t) into k from _d; assert k->>'sha256' ~ '^[0-9a-f]{64}$' and (k->>'n')::int = 20, 'khoa';
  assert (select sha256 = encode(sha256(convert_to(payload::text, 'UTF8')), 'hex') and nguoi_lap = 'admin@test' from research_locks where dataset_id = 'tt'), 'bam khong tai lap duoc';
  assert pg_temp.loi($q$select pg_temp.db()$q$, 'đang khóa') and pg_temp.loi($q$select pg_temp.td('T03', 0.01)$q$, 'đang khóa') and pg_temp.loi($q$select research_toado_duyet('tt', '{1}', true, null)$q$, 'đang khóa') and pg_temp.loi($q$select research_tinh_tieu_chi('tt')$q$, 'đang khóa') and pg_temp.loi($q$select research_lock('tt', '{}', '[]', 'abc', now())$q$, 'đang khóa'), 'dang khoa van sua';
  assert pg_temp.loi($q$update delphi_criteria set mqi = 1$q$, 'đang khóa') and pg_temp.loi($q$delete from criteria_weights$q$, 'đang khóa'), 'khoa khong chan bang goc';
  assert pg_temp.loi($q$select research_unlock((select id from research_locks where dataset_id = 'tt'), 'ngan')$q$, 'lý do'), 'thieu ly do';
  perform research_unlock((select id from research_locks where dataset_id = 'tt'), 'Sửa ngưỡng áp lực');
  assert (select huy_luc is not null and payload is not null from research_locks where dataset_id = 'tt') and (select count(r_nc) from research_points where dataset_id = 'tt') = 0, 'huy khoa';
  update delphi_criteria set mqi = 1;
  perform research_tinh_tieu_chi('tt'); assert (select count(ap_luc_yeu) from research_points where dataset_id = 'tt') = 0, 'xoa nguong phai xoa XR02';
end $$;
reset role; update research_points p set muc_dinh_vi = m from _muc where p.dataset_id = 'tt' and p.diem_id = _muc.diem_id;
create temp table _rl as select * from risk_locations; delete from risk_locations; set local role authenticated;
do $$ begin assert pg_temp.loi($q$select research_tinh_tieu_chi('tt')$q$, 'Thiếu lớp trường học'), 'thieu lop ma HQ02 thanh 0'; end $$;
reset role;

-- ===== đợt 3: lớp ranh XR08 =====
create function pg_temp.mo(d text) returns jsonb language sql as $f$ select research_open_outcome(d, (select id from research_locks where dataset_id = d and huy_luc is null)) $f$;
insert into risk_locations select * from _rl;
insert into research_lop_nguon (id, loai, ten, ngay_lay, geom) select 'way/' || n, l, 'thu', '2026-12-25', ST_Multi(ST_Transform(ST_Buffer(ST_Transform(ST_SetSRID(ST_MakePoint(lng::float8 + dx, lat::float8), 4326), 32648), 50), 4326))
  from research_points, (values (1, 'khu_cong_nghiep', 0.0, 'T03'), (2, 'nghia_trang', 0.0065, 'T04')) v(n, l, dx, d) where dataset_id = 'tt' and diem_id = d;
do $$ begin assert pg_temp.loi($q$insert into research_lop_nguon (id, loai, ngay_lay, geom) select 'way/9', 'nha_may', now(), geom from research_lop_nguon limit 1$q$, 'check'), 'loai la'; end $$;
set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin assert pg_temp.loi('select * from research_lop_nguon', 'permission denied') and pg_temp.loi($q$select research_lop_duyet('{way/1}', 'dung')$q$, 'permission denied') and pg_temp.loi($q$select * from research_lop_xem('tt')$q$, 'permission denied') and pg_temp.loi($q$select pg_temp.mo('tt')$q$, 'permission denied'), 'anon dot 3'; end $$;
reset role; select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', us)::text, true) from _u; set local role authenticated;
do $$ begin assert (select count(*) from research_lop_nguon) = 0 and pg_temp.loi($q$select research_lop_duyet('{way/1}', 'dung')$q$, 'Chỉ admin') and pg_temp.loi($q$select * from research_lop_xem('tt')$q$, 'Chỉ admin') and pg_temp.loi($q$select pg_temp.mo('tt')$q$, 'Chỉ admin') and pg_temp.loi($q$select * from research_dinh_vi_xem('tt')$q$, 'Chỉ admin') and pg_temp.loi($q$select research_dinh_vi_nap('tt', '[]')$q$, 'Chỉ admin') and pg_temp.loi($q$select research_dinh_vi_ban_do('tt')$q$, 'Chỉ admin'), 'nguoi thuong dot 3'; end $$;
reset role; select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', ad, 'email', 'admin@test')::text, true) from _u; set local role authenticated;
do $$ declare x jsonb; begin
  assert pg_temp.loi($q$update research_lop_nguon set trang_thai = 'dung'$q$, 'permission denied') and pg_temp.loi($q$select research_lop_duyet('{}', 'dung')$q$, 'Chưa chọn') and pg_temp.loi($q$select research_lop_duyet('{way/1}', 'x')$q$, 'không hợp lệ'), 'dau vao duyet lop';
  assert (select count(*) = 2 and min(so_diem) >= 1 from research_lop_xem('tt')), 'xem lop';
  assert research_lop_duyet('{way/1}', 'dung') = 1, 'duyet 1 vung'; assert (select bool_and(can_tinh_lai) from research_points where dataset_id = 'tt'), 'duyet lop phai bat tinh lai';
  x := research_tinh_tieu_chi('tt'); assert x->'XR08' = 'null' and (select count(kc_o_nhiem_m) from research_points where dataset_id = 'tt') = 0, 'con vung chua ra ma da tinh: ' || x;
  perform research_lop_duyet('{way/2}', 'dung'); x := research_tinh_tieu_chi('tt');
  assert (select gan_o_nhiem and kc_o_nhiem_m = 0 from research_points where dataset_id = 'tt' and diem_id = 'T03'), 'nam trong khu';
  assert (select not gan_o_nhiem and kc_o_nhiem_m between 600 and 720 from research_points where dataset_id = 'tt' and diem_id = 'T04'), 'cach khoang 660 m';
  assert (select count(gan_o_nhiem) = 20 and bool_and(gan_co_so_nhay_cam = (kc_nhay_cam_m <= 300)) from research_points where dataset_id = 'tt'), 'du 0 va 1, HQ02 khop khoang cach';
  x := research_tinh_tieu_chi('tt', null, 1000); assert (select gan_o_nhiem from research_points where dataset_id = 'tt' and diem_id = 'T04') and (x->>'ban_kinh_o_nhiem_m')::int = 1000, 'ban kinh moi';
  x := research_tinh_tieu_chi('tt'); assert (x->>'ban_kinh_o_nhiem_m')::int = 1000, 'khong gui ban kinh thi giu so da chot';
  assert pg_temp.loi($q$select research_tinh_tieu_chi('tt', null, 1)$q$, 'check'), 'ban kinh vo ly';
  perform research_lop_duyet('{way/1}', 'loai'); x := research_tinh_tieu_chi('tt'); assert x->'XR08' = 'null', 'khong con khu cong nghiep nao thi trong';
  perform research_lop_duyet('{way/1}', 'dung'); perform research_tinh_tieu_chi('tt', 10, 500);
end $$;

-- ===== mức định vị =====
reset role; update research_points set muc_dinh_vi = null, can_cu_dinh_vi = null, nguon_dinh_vi = null, xac_nhan_dv = null, xac_nhan_luc = null where dataset_id = 'tt';
create function pg_temp.dv(m int default 2, c text default 'Đúng đường và phường', lech numeric default 0) returns jsonb language sql as $f$ select jsonb_agg(jsonb_build_object('diem_id', diem_id, 'lat', lat + lech, 'lng', lng, 'muc', m, 'can_cu', c)) from research_points where dataset_id = 'tt' and diem_id <= 'T02' $f$;
set local role authenticated;
do $$ declare r jsonb; t0 timestamptz; begin
  assert pg_temp.loi($q$select research_dinh_vi_nap('tt', pg_temp.dv(4))$q$, 'Mức phải là'), 'muc 4'; assert pg_temp.loi($q$select research_dinh_vi_nap('tt', pg_temp.dv(1, ' x '))$q$, 'căn cứ'), 'thieu can cu';
  assert pg_temp.loi($q$select research_dinh_vi_nap('tt', pg_temp.dv(1, 'GPS tại vòi', 0.0001))$q$, 'tọa độ đã đổi'), 'tep cu'; assert pg_temp.loi($q$select research_dinh_vi_nap('tt', pg_temp.dv() || pg_temp.dv())$q$, 'lặp lại'), 'lap';
  assert pg_temp.loi($q$select research_dinh_vi_nap('tt', '[]')$q$, 'từ 1 đến'), 'rong'; assert pg_temp.loi($q$select research_dinh_vi_nap('tt', pg_temp.dv() || '[{"diem_id":"LA","lat":1,"lng":1,"muc":1,"can_cu":"GPS tai voi"}]')$q$, 'LA'), 'ma la';
  assert (select count(muc_dinh_vi) = 0 from research_points where dataset_id = 'tt'), 'loi ma van ghi';
  r := research_dinh_vi_nap('tt', pg_temp.dv()); assert (r->>'doi')::int = 2 and (r->>'con_trong')::int = (select count(*) - 2 from research_points where dataset_id = 'tt'), 'nap dung'; assert (select count(*) = 2 from research_dinh_vi_xem('tt') where muc = 2), 'xem';
  assert (research_dinh_vi_nap('tt', pg_temp.dv())->>'doi')::int = 0, 'nap lai khong doi gi';
  assert pg_temp.loi($q$select research_dinh_vi_nap('tt', pg_temp.dv(3))$q$, 'Mức đã đổi'), 'tep cu ghi de muc moi';
  assert (research_dinh_vi_nap('tt', (select jsonb_agg(e || '{"muc_cu":2}') from jsonb_array_elements(pg_temp.dv(3)) e))->>'doi')::int = 2, 'doi muc bang tep moi';
end $$;
reset role; update research_points set muc_dinh_vi = null, can_cu_dinh_vi = null, nguon_dinh_vi = null, xac_nhan_dv = null, xac_nhan_luc = null where dataset_id = 'tt';
do $$ begin assert not has_function_privilege('anon', 'research_dinh_vi_xem(text)', 'execute') and not has_function_privilege('anon', 'research_dinh_vi_nap(text, jsonb)', 'execute'), 'anon'; end $$;

-- ===== mức định vị tự động từ câu trả lời của đơn vị =====
insert into research_doi_chieu_ban_do select 'tt', diem_id, lat, lng, case diem_id when 'T02' then 'lech' else 'phu_hop' end, 'cách 5 m' from research_points where dataset_id = 'tt' and diem_id <= 'T05';
create function pg_temp.tl(d text, x text, lech numeric default 0, thu boolean default false) returns text language sql as $f$ select research_toado_nhan(repeat('r', 40), 'tt', (select jsonb_build_array(jsonb_build_object('diem_id', diem_id, 'lat', lat + lech, 'lng', lng, 'xac_nhan', x)) from research_points where dataset_id = 'tt' and diem_id = d), thu)::text $f$;
create function pg_temp.mv(d text) returns text language sql as $f$ select coalesce(muc_dinh_vi::text, '-') || coalesce(nguon_dinh_vi, '-') from research_points where dataset_id = 'tt' and diem_id = d $f$;
select set_config('nc.kenh', (select count(*)::text from research_kenh_khoa where khoa_bam = encode(sha256(convert_to(repeat('r', 40), 'UTF8')), 'hex')), true);
set local role authenticated;
do $$ declare c text; t0 timestamptz; begin
  assert current_setting('nc.kenh') = '1', 'thieu khoa kenh gia';
  perform pg_temp.tl('T01', 'Đúng – đã đo GPS tại vòi lấy mẫu', 0, true); assert pg_temp.mv('T01') = '--', 'chay thu khong ghi';
  perform pg_temp.tl('T01', 'Đúng – đã đo GPS tại vòi lấy mẫu'); assert pg_temp.mv('T01') = '1don_vi', 'GPS'; select can_cu_dinh_vi, cap_nhat into c, t0 from research_points where dataset_id = 'tt' and diem_id = 'T01'; assert c ~ 'GPS.*nhận ngày \d\d/\d\d/\d{4}', 'can cu ' || c;
  perform pg_temp.tl('T02', 'Đúng – khớp chính xác địa chỉ'); assert pg_temp.mv('T02') = '--', 'mau thuan ban do thi khong tu xep';
  perform pg_temp.tl('T06', 'Đúng – khớp chính xác địa chỉ'); assert pg_temp.mv('T06') = '1don_vi', 'chua doi chieu van nhan';
  perform pg_temp.tl('T03', 'Gần đúng – đúng đoạn đường, lệch không quá 200 m'); assert pg_temp.mv('T03') = '2don_vi', 'gan dung'; perform pg_temp.tl('T03', 'Chưa kiểm tra được'); assert pg_temp.mv('T03') = '--', 'rut cau tra loi';
  perform pg_temp.tl('T04', 'Sai – đã ghi tọa độ đúng ở hai cột bên cạnh'); perform pg_temp.tl('T07', 'Câu lạ'); assert pg_temp.mv('T04') = '--' and pg_temp.mv('T07') = '--', 'sai hoac la';
  assert research_dinh_vi_ban_do('tt') = 2 and pg_temp.mv('T03') = '2ban_do' and pg_temp.mv('T05') = '2ban_do' and pg_temp.mv('T02') = '--' and pg_temp.mv('T04') = '--' and pg_temp.mv('T01') = '1don_vi', 'nhan theo ban do';
  perform pg_temp.tl('T03', 'Chưa kiểm tra được'); assert pg_temp.mv('T03') = '2ban_do', 'chua tra loi thi giu ban do'; perform pg_temp.tl('T03', 'Đúng – khớp chính xác địa chỉ'); assert pg_temp.mv('T03') = '1don_vi', 'don vi duoc uu tien';
  perform pg_temp.tl('T05', 'Sai – đã ghi tọa độ đúng ở hai cột bên cạnh'); assert pg_temp.mv('T05') = '--', 'don vi bao sai thi bo muc ban do';
  assert pg_temp.loi($q$select research_dinh_vi_nap('tt', (select jsonb_agg(jsonb_build_object('diem_id', diem_id, 'lat', lat, 'lng', lng, 'muc', 2, 'muc_cu', 2, 'can_cu', 'Tệp cũ')) from research_points where dataset_id = 'tt' and diem_id = 'T05'))$q$, 'Mức đã đổi'), 'tep cu khoi phuc muc da bo';
  perform research_dinh_vi_nap('tt', (select jsonb_agg(jsonb_build_object('diem_id', diem_id, 'lat', lat, 'lng', lng, 'muc', 3, 'can_cu', 'Nhóm đã xem')) from research_points where dataset_id = 'tt' and diem_id = 'T02'));
  perform pg_temp.tl('T02', 'Gần đúng – đúng đoạn đường, lệch không quá 200 m'); assert pg_temp.mv('T02') = '3nhom', 'nhom xep thi khong tu doi';
  perform pg_temp.tl('T08', 'Đúng – khớp chính xác địa chỉ', 0.002); assert pg_temp.mv('T08') = '--', 'toa do tren trang khac toa do dang dung';
  assert (select count(*) = 1 from research_dinh_vi_xem('tt') where ban_do = 'lech' and nguon = 'nhom'), 'xem kem doi chieu'; assert pg_temp.loi('select * from research_doi_chieu_ban_do', 'permission denied'), 'doc thang bang doi chieu';
end $$;
reset role; update research_points set muc_dinh_vi = 2, can_cu_dinh_vi = 'cũ', nguon_dinh_vi = 'ban_do', xac_nhan_dv = null where dataset_id = 'tt' and diem_id = 'T04'; update research_doi_chieu_ban_do set ket_qua = 'lech' where dataset_id = 'tt' and diem_id = 'T04'; set local role authenticated;
do $$ begin perform pg_temp.tl('T04', null); assert pg_temp.mv('T04') = '--', 'doi chieu lai thay lech thi bo muc ban do'; end $$;
reset role; do $$ begin assert not has_function_privilege('anon', 'research_dinh_vi_ban_do(text)', 'execute') and not has_function_privilege('authenticated', '_research_dinh_vi_ap(text)', 'execute'), 'quyen ham moi'; end $$;
update research_toado_de_xuat set trang_thai = 'tu_choi' where dataset_id = 'tt' and trang_thai = 'cho_duyet'; delete from research_doi_chieu_ban_do where dataset_id = 'tt';
update research_points set muc_dinh_vi = null, can_cu_dinh_vi = null, nguon_dinh_vi = null, xac_nhan_dv = null, xac_nhan_luc = null where dataset_id = 'tt';

-- ===== đợt 3: mở kết cục (kết cục GIẢ, mẫu giả tạo trong giao dịch) =====
reset role; delete from research_dataset_samples where dataset_id = 'tt';
insert into water_reports (sample_code, status, sampling_date, hl_vs, lat, lng, ph, ecoli) select 'TT-' || k, 'approved', ('2026-03-01'::date + k), h, 10.7, 106.7, 7, case when k = 1 then null else 0 end
  from (values (1, 'Đ'), (2, 'K'), (3, 'Đ'), (4, 'K'), (5, null), (6, ' k '), (7, 'Đ'), (8, null), (10, 'K')) v(k, h);
insert into water_reports (sample_code, status, sampling_date, hl_vs, lat, lng, ph, ecoli) select 'TT-' || diem_id, 'approved', '2026-04-01', 'Đ', 10.7, 106.7, 7, 0 from research_points where dataset_id = 'tt' and diem_id > 'T06';
insert into research_dataset_samples values ('tt','TT-1','T01','dinh_ky'), ('tt','TT-2','T01','dinh_ky'), ('tt','TT-3','T02','dinh_ky'), ('tt','TT-4','T02','dot_xuat'), ('tt','TT-5','T03','dinh_ky'), ('tt','TT-6','T04','dot_xuat'), ('tt','TT-7','T05','dinh_ky'), ('tt','TT-8','T05','dinh_ky'), ('tt','TT-9','T06','dinh_ky'), ('tt','TT-10','T06','khac');
insert into research_dataset_samples select 'tt', 'TT-' || diem_id, diem_id, 'dinh_ky' from research_points where dataset_id = 'tt' and diem_id > 'T06';
drop table _d; create temp table _d as select jsonb_agg(jsonb_build_object('diem_id', diem_id, 'do_phu_r', 1, 'r', v, 'xep_hang', hg, 'do_phu_nc', 1, 'r_nc', v, 'nhom_nc', case when v <= 0.2 then 'Thấp' when v <= 0.3 then 'Trung bình' else 'Cao' end) order by diem_id) d, max(cap_nhat) t from (select *, rank() over (order by v desc) hg from (select *, (0.1 * (1 + right(diem_id, 1)::int % 4)) v from research_points where dataset_id = 'tt') a) b; grant select on _d to authenticated;
set local role authenticated;
do $$ begin
  assert pg_temp.loi($q$select pg_temp.mo('tt')$q$, 'Chưa khóa'), 'mo khi chua khoa'; assert pg_temp.loi($q$select research_open_outcome('khong-co', null)$q$, 'Chưa khóa'), 'bo la';
  assert pg_temp.loi($q$select research_lock('tt', pg_temp.pl(), d, 'Nguoi A', t) from _d$q$, 'chưa xếp mức'), 'khoa khi chua xep muc dinh vi';
  reset role; update research_points set muc_dinh_vi = 1 where dataset_id = 'tt'; update _d set t = (select max(cap_nhat) from research_points where dataset_id = 'tt') where true; set local role authenticated;
  perform research_lock('tt', pg_temp.pl(), d, 'Nguoi A', t) from _d;
  assert pg_temp.loi($q$select research_open_outcome('tt', gen_random_uuid())$q$, 'đã thay đổi'), 'mo ban khoa khac';
  reset role; update research_points set muc_dinh_vi = null where dataset_id = 'tt' and diem_id = 'T01'; set local role authenticated; assert pg_temp.loi($q$select pg_temp.mo('tt')$q$, 'chưa xếp mức'), 'chua xep muc dinh vi';
  assert pg_temp.loi($q$select research_dinh_vi_nap('tt', pg_temp.dv())$q$, 'đang khóa'), 'dang khoa van xep muc';
  reset role; update research_points set muc_dinh_vi = 1 where dataset_id = 'tt'; set local role authenticated;
  assert pg_temp.loi($q$select pg_temp.mo('tt')$q$, 'không khớp đúng một'), 'thieu ket qua xet nghiem';
  assert (select outcome_opened_at is null from research_locks where dataset_id = 'tt' and huy_luc is null), 'mo loi ma da ghi moc';
  assert pg_temp.loi($q$select research_lop_duyet('{way/1}', 'loai')$q$, 'đang khóa'), 'dang khoa van sua lop';
end $$;
reset role; insert into water_reports (sample_code, status, sampling_date, hl_vs, lat, lng) values ('TT-9', 'approved', '2026-04-01', 'Đ', 10.7, 106.7); set local role authenticated;
create temp table _mo as select pg_temp.mo('tt') x;
do $$ declare m jsonb; begin
  select jsonb_object_agg(e->>'diem_id', e) into m from _mo, jsonb_array_elements(x->'diem') e;
  assert (select count(*) from jsonb_object_keys(m)) = 20 and (select not (x->>'bo_sung')::boolean and x->>'mo_boi' = 'admin@test' from _mo), 'mo lan dau';
  assert (m#>>'{T01,khong_dat}')::int = 1 and (m#>>'{T01,khong_dat_mau_dau}')::int = 0 and (m#>>'{T01,n_mau}')::int = 2, 'co mau K thi khong dat; mau dau dat';
  assert (m#>>'{T02,khong_dat}')::int = 0 and (m#>>'{T02,khong_dat_gop_dot_xuat}')::int = 1, 'dot xuat chi vao cot gop';
  assert m#>'{T03,khong_dat}' = 'null' and m#>'{T05,khong_dat}' = 'null', 'trong thi chua xac dinh, khong phai dat';
  assert m#>'{T04,khong_dat}' = 'null' and (m#>>'{T04,khong_dat_gop_dot_xuat}')::int = 1 and (m#>>'{T04,n_mau}')::int = 0, 'chi co dot xuat'; assert (m#>>'{T06,khong_dat_gop_dot_xuat}')::int = 0, 'mau loai khac khong vao ket cuc nao';
  assert m#>'{T01,du_nhom_a}' = 'null', 'chua co danh muc nhom A';
  assert (select array_agg(k order by k) from jsonb_object_keys(m->'T01') k) = '{diem_id,du_nhom_a,khong_dat,khong_dat_gop_dot_xuat,khong_dat_mau_dau,khong_dat_nhom_a,n_mau}', 'tra thua cot';
end $$;
reset role; update research_locks set outcome_opened_at = '2027-06-20' where dataset_id = 'tt' and huy_luc is null; update research_datasets set thong_so_nhom_a = '{ph,ecoli}' where id = 'tt'; set local role authenticated;
do $$ declare y jsonb; m jsonb; begin
  y := pg_temp.mo('tt'); assert (y->>'mo_luc')::timestamptz = '2027-06-20', 'goi lai doi moc mo';
  select jsonb_object_agg(e->>'diem_id', e) into m from jsonb_array_elements(y->'diem') e; assert m#>'{T01,du_nhom_a}' = 'true' and (m#>>'{T01,khong_dat_nhom_a}')::int = 1 and m#>'{T04,khong_dat_nhom_a}' = 'null', 'du nhom A: T01 co mot mau thieu, tinh theo mau du';
  perform research_unlock((select id from research_locks where dataset_id = 'tt' and huy_luc is null), 'Sửa sau khi đã mở');
  assert (select count(*) from research_locks where dataset_id = 'tt' and outcome_opened_at is not null) = 1, 'huy khoa phai giu moc mo';
end $$;
do $$ begin perform research_lock('tt', pg_temp.pl(), d, 'Nguoi A', t) from _d; assert (pg_temp.mo('tt')->>'bo_sung')::boolean, 'khoa lai sau khi mo phai la phan tich bo sung'; end $$;
reset role; update research_points set lock_id = null where dataset_id = 'tt' and diem_id = 'T01'; set local role authenticated;
do $$ begin assert pg_temp.loi($q$select pg_temp.mo('tt')$q$, 'không thuộc bản khóa'), 'diem ngoai ban khoa'; end $$;
reset role;
select 'KQ: TAT CA DAT' as x;

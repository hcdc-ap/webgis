-- SPEC-036 giai đoạn C. Dữ liệu và kết cục GIẢ, chạy trong giao dịch ROLLBACK: bash test/sql/run_de_cuong_c_test.sh
create or replace function pg_temp.loi(q text, can text) returns boolean language plpgsql as $f$
begin
  begin execute q; exception when others then
    if position(can in sqlerrm) = 0 then raise exception 'LOI KHAC MONG DOI [%] thay vi [%]', sqlerrm, can; end if; return true; end;
  return false;
end $f$;
create temp table _idc as select (select id from public.profiles where role::text = 'admin' limit 1) as ad, (select id from public.profiles where role::text <> 'admin' limit 1) as us;
grant select on _idc to authenticated, anon;
delete from ahp_submissions; delete from criteria_weights;   -- chỉ trong giao dịch này
update delphi_criteria set trang_thai = case when ma_tieu_chi in ('KN01', 'HQ01') then 'giu_lai' else 'loai' end, bat_buoc = ma_tieu_chi = 'KN01' where true;
insert into criteria_weights (ma_tieu_chi, nhom, w_nhom, w_cuc_bo, w_toan_cuc) select ma_tieu_chi, nhom, 0.5, 1, 0.5 from delphi_criteria where trang_thai = 'giu_lai';
insert into research_datasets (id, ten, loai, ky_xet_tu, ky_xet_den, nguong_ap_luc_m) values ('tc', 'thu C', 'chinh', '2026-01-01', '2026-12-31', 10);
insert into research_points (dataset_id, diem_id, lat, lng, loai_mau, muc_dinh_vi) select 'tc', 'C' || i, 10.7, 106.7, case i when 5 then ' nghd ' else 'HGD' end, case i when 4 then 3 when 1 then null else 1 end from generate_series(1, 5) i;
insert into water_reports (sample_code, status, sampling_date, hl_vs, lat, lng, ecoli) select 'TC-' || i, 'approved', '2026-03-01', case i when 2 then 'K' else 'Đ' end, 10.7, 106.7, case when i <= 2 then 3 else 0 end from generate_series(1, 6) i;
insert into research_dataset_samples select 'tc', 'TC-' || i, 'C' || i, 'dinh_ky' from generate_series(1, 5) i;
update research_points set can_tinh_lai = false where dataset_id = 'tc';
create function pg_temp.d(r4 numeric default null, r5 numeric default null) returns jsonb language sql as $f$
  select jsonb_agg(jsonb_build_object('diem_id', 'C' || i, 'do_phu_r', case when v is null then 0 else 1 end, 'r', v, 'xep_hang', h, 'do_phu_nc', case when v is null then 0 else 1 end, 'r_nc', v, 'nhom_nc', case when v <= 0.2 then 'Thấp' when v <= 0.3 then 'Trung bình' when v is not null then 'Cao' end) order by i)
  from (select i, v, case when v is not null then rank() over (order by v desc nulls last) end h from (values (1, 0.1), (2, 0.4), (3, 0.3), (4, r4), (5, r5)) x(i, v)) y $f$;
create function pg_temp.pl(sua jsonb default '{}') returns jsonb language sql as $f$
  select '{"trong_so":{"KN01":0.5,"HQ01":0.5},"tieu_chi":[{"ma":"KN01","du_kien":"BB","chot":"BB"},{"ma":"HQ01","du_kien":"TC","chot":"TC"}],"chong_lan":[],"jenks_r_nc":[0.2,0.3],"nguong":{"XR02":10,"XR08":500,"HQ02":300},"ly_do_bo_cap_nuoc":"chưa ghi nhóm"}'::jsonb || sua $f$;
create function pg_temp.khoa(pl jsonb default pg_temp.pl(), d jsonb default pg_temp.d()) returns jsonb language sql as $f$ select research_lock('tc', pl, d, 'Nguoi A', (select max(cap_nhat) from research_points where dataset_id = 'tc')) $f$;
create function pg_temp.mo() returns jsonb language sql as $f$ select research_open_outcome('tc', (select id from research_locks where dataset_id = 'tc' and huy_luc is null)) $f$;
create function pg_temp.kd(x jsonb, d text) returns text language sql as $f$ select e->>'khong_dat' from jsonb_array_elements(x->'diem') e where e->>'diem_id' = d $f$;
create temp table _wr as select md5(string_agg(w::text, '|' order by w.id)) h from water_reports w;

-- 1. Quyền: anon và người dùng thường không đọc, không ghi
set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin assert pg_temp.loi('select * from research_nhat_ky_cham', 'permission denied') and pg_temp.loi('select * from research_ra_ket_luan', 'permission denied'), 'anon'; end $$;
reset role; insert into research_nhat_ky_cham (dataset_id, nguoi, bam_trong_so, so_diem_r, ghi_chu) values ('tc', 'x', repeat('0', 64), 1, 'dòng có sẵn');
set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true) from _idc;
do $$ begin
  assert (select count(*) = 0 from research_nhat_ky_cham) and (select count(*) = 0 from research_ra_ket_luan), 'nguoi thuong doc';
  assert pg_temp.loi($q$insert into research_nhat_ky_cham (dataset_id, bam_trong_so, so_diem_r, ghi_chu) values ('tc', repeat('a', 64), 1, 'thu')$q$, 'row-level security'), 'nguoi thuong ghi nhat ky';
end $$;
-- 2. Admin: chỉ thêm; người và thời điểm do máy chủ ghi
select set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated', 'email', 'admin@test')::text, true) from _idc;
insert into research_nhat_ky_cham (dataset_id, bam_trong_so, so_diem_r, ghi_chu) values ('tc', repeat('a', 64), 3, 'Chấm lần đầu');
do $$ begin
  assert (select nguoi = 'admin@test' and luc = now() from research_nhat_ky_cham where ghi_chu = 'Chấm lần đầu'), 'nguoi, thoi diem';
  assert pg_temp.loi($q$insert into research_nhat_ky_cham (dataset_id, nguoi, bam_trong_so, so_diem_r, ghi_chu) values ('tc', 'gia', repeat('a', 64), 1, 'thu')$q$, 'permission denied'), 'gia nguoi';
  assert pg_temp.loi($q$insert into research_nhat_ky_cham (dataset_id, luc, bam_trong_so, so_diem_r, ghi_chu) values ('tc', '2026-01-01', repeat('a', 64), 1, 'thu')$q$, 'permission denied'), 'gia thoi diem';
  assert pg_temp.loi($q$update research_nhat_ky_cham set ghi_chu = 'sua'$q$, 'permission denied') and pg_temp.loi($q$delete from research_nhat_ky_cham$q$, 'permission denied'), 'sua, xoa nhat ky';
  assert pg_temp.loi($q$insert into research_nhat_ky_cham (dataset_id, bam_trong_so, so_diem_r, ghi_chu) values ('tc', 'abc', 1, 'thu')$q$, 'check') and pg_temp.loi($q$insert into research_nhat_ky_cham (dataset_id, bam_trong_so, so_diem_r, ghi_chu) values ('tc', repeat('a', 64), 1, '  ')$q$, 'check'), 'gioi han nhat ky';
  assert pg_temp.loi($q$select _research_bam_mau('tc')$q$, 'permission denied') and pg_temp.loi($q$select _research_bam_nguong()$q$, 'permission denied') and pg_temp.loi($q$select _research_ket_luan_ra('tc', 'TC-1')$q$, 'permission denied'), 'ham noi bo';
end $$;

-- 3. Điều kiện khóa mới
do $$ begin assert pg_temp.loi('select pg_temp.khoa()', 'chưa xếp mức định vị'), 'thieu muc'; end $$;
reset role; update research_points set muc_dinh_vi = 1 where dataset_id = 'tc' and diem_id = 'C1'; set local role authenticated;
do $$ begin
  assert pg_temp.loi('select pg_temp.khoa(d => pg_temp.d(0.25))', 'Mức 3') and pg_temp.loi('select pg_temp.khoa(d => pg_temp.d(null, 0.25))', 'Mức 3'), 'Muc 3, gieng khoan co R';
  assert pg_temp.loi($q$select pg_temp.khoa(pg_temp.pl() - 'ly_do_bo_cap_nuoc')$q$, 'Thiếu bộ trọng số bỏ nhóm'), 'thieu ly do';
  assert pg_temp.loi($q$select pg_temp.khoa(pg_temp.pl('{"trong_so_bo_cap_nuoc":{"KN01":1}}'))$q$, 'không hợp lệ') and pg_temp.loi($q$select pg_temp.khoa(pg_temp.pl('{"trong_so_bo_cap_nuoc":{"KN01":0.5,"HQ01":0.4}}'))$q$, 'không hợp lệ') and pg_temp.loi($q$select pg_temp.khoa(pg_temp.pl('{"trong_so_bo_cap_nuoc":{"KN01":1.5,"HQ01":-0.5}}'))$q$, 'không hợp lệ'), 'trong so bo cap nuoc sai';
end $$;
reset role; update research_datasets set danh_sach_ahp = '{"tieu_chi":[{"ma":"KN01","giu":true,"chot":"TC"},{"ma":"HQ01","giu":true,"chot":"TC"},{"ma":"KN02","giu":false,"chot":"TC"}]}' where id = 'tc'; set local role authenticated;
do $$ begin assert pg_temp.loi('select pg_temp.khoa()', 'đã chốt trước AHP'), 'phan loai khac danh sach AHP'; end $$;
reset role; update research_datasets set danh_sach_ahp = jsonb_set(danh_sach_ahp, '{tieu_chi,0,chot}', '"BB"') where id = 'tc'; set local role authenticated;
do $$ begin
  assert pg_temp.loi($q$insert into research_ra_ket_luan (dataset_id, sample_code, sau, nguoi_ra, can_cu) values ('tc', 'TC-1', 'K', 'Nguoi B', 'phieu goc')$q$, 'Chưa mở kết quả'), 'ra khi chua khoa';
  perform pg_temp.khoa(pg_temp.pl('{"trong_so_bo_cap_nuoc":{"KN01":0.7,"HQ01":0.3}}'));
  assert (select bam_mau ~ '^[0-9a-f]{64}$' and bam_nguong ~ '^[0-9a-f]{64}$' and bam_mau <> bam_nguong from research_locks where dataset_id = 'tc'), 'hai ma bam';
  assert pg_temp.loi($q$insert into research_ra_ket_luan (dataset_id, sample_code, sau, nguoi_ra, can_cu) values ('tc', 'TC-1', 'K', 'Nguoi B', 'phieu goc')$q$, 'Chưa mở kết quả'), 'ra khi chua mo';
end $$;

-- 4. Mã băm: danh sách mẫu hoặc bảng ngưỡng đổi thì không mở; kết quả xét nghiệm đổi thì mã băm không đổi
reset role;
do $$ declare m text := (select bam_mau from research_locks where dataset_id = 'tc'); begin
  assert m = (select encode(sha256(convert_to('[' || string_agg(format('["%s", "%s", "%s"]', sample_code, diem_id, loai_hinh_gs), ', ' order by sample_code collate "C") || ']', 'UTF8')), 'hex') from research_dataset_samples where dataset_id = 'tc'), 'bam mau tinh lai';
  update water_reports set hl_vs = 'K' where sample_code = 'TC-3'; assert _research_bam_mau('tc') = m, 'bam mau phu thuoc ket qua'; update water_reports set hl_vs = 'Đ' where sample_code = 'TC-3';
end $$;
insert into research_dataset_samples values ('tc', 'TC-6', 'C1', 'dinh_ky'); set local role authenticated;
do $$ begin assert pg_temp.loi('select pg_temp.mo()', 'Danh sách mẫu đã khác'), 'them mau'; end $$;
reset role; delete from research_dataset_samples where sample_code = 'TC-6'; update research_dataset_samples set loai_hinh_gs = 'dot_xuat' where sample_code = 'TC-1'; set local role authenticated;
do $$ begin assert pg_temp.loi('select pg_temp.mo()', 'Danh sách mẫu đã khác'), 'doi loai hinh'; end $$;
reset role; update research_dataset_samples set loai_hinh_gs = 'dinh_ky' where sample_code = 'TC-1';
create temp table _ng as select limit_max v from threshold_configs where param_code = 'ecoli'; update threshold_configs set limit_max = coalesce(limit_max, 0) + 1 where param_code = 'ecoli'; set local role authenticated;
do $$ begin assert pg_temp.loi('select pg_temp.mo()', 'Bảng ngưỡng quy chuẩn đã khác') and (select outcome_opened_at is null from research_locks where dataset_id = 'tc'), 'doi nguong'; end $$;
reset role; update threshold_configs set limit_max = (select v from _ng) where param_code = 'ecoli'; set local role authenticated;

-- 5. Mở rồi rà: kết luận mới nhất có hiệu lực ở cả kiểm chứng và mô tả; water_reports giữ nguyên
do $$ declare x jsonb; b jsonb; begin
  x := pg_temp.mo(); assert pg_temp.kd(x, 'C1') = '0' and pg_temp.kd(x, 'C2') = '1', 'mo: ' || x;
  insert into research_ra_ket_luan (dataset_id, sample_code, sau, nguoi_ra, can_cu) values ('tc', 'TC-1', 'K', 'Nguoi B', 'phieu goc so 1');
  assert (select truoc = 'Đ' and nguoi_nhap = 'admin@test' from research_ra_ket_luan where dataset_id = 'tc'), 'ket luan truoc do may chu ghi';
  assert pg_temp.kd(pg_temp.mo(), 'C1') = '1', 'ket cuc theo ket luan da ra';
  b := research_mo_ta_b('tc'); assert b#>>'{ket_qua,0,hl}' = 'K' and b#>>'{ket_qua,0,hl_goc}' = 'Đ' and (b#>>'{ket_qua,0,da_ra}')::boolean and not (b#>>'{ket_qua,1,da_ra}')::boolean and b#>>'{ket_qua,1,hl}' = 'K', 'mo ta B: ' || b#>>'{ket_qua,0}';
  insert into research_ra_ket_luan (dataset_id, sample_code, sau, nguoi_ra, can_cu) values ('tc', 'TC-1', 'Đ', 'Nguoi B', 'ra lai phieu goc');
  assert pg_temp.kd(pg_temp.mo(), 'C1') = '0' and (select count(*) = 2 from research_ra_ket_luan where dataset_id = 'tc'), 'lan ra moi nhat';
  assert pg_temp.loi($q$insert into research_ra_ket_luan (dataset_id, sample_code, truoc, sau, nguoi_ra, can_cu) values ('tc', 'TC-1', 'K', 'K', 'Nguoi B', 'phieu goc')$q$, 'permission denied'), 'gia ket luan truoc';
  assert pg_temp.loi($q$insert into research_ra_ket_luan (dataset_id, sample_code, sau, nguoi_ra, can_cu) values ('tc', 'TC-6', 'K', 'Nguoi B', 'phieu goc')$q$, 'foreign key') and pg_temp.loi($q$insert into research_ra_ket_luan (dataset_id, sample_code, sau, nguoi_ra, can_cu) values ('tc', 'TC-1', 'X', 'Nguoi B', 'phieu goc')$q$, 'check') and pg_temp.loi($q$insert into research_ra_ket_luan (dataset_id, sample_code, sau, nguoi_ra, can_cu) values ('tc', 'TC-1', 'K', 'Nguoi B', 'x')$q$, 'check'), 'gioi han';
  assert pg_temp.loi($q$update research_ra_ket_luan set sau = 'K'$q$, 'permission denied') and pg_temp.loi($q$delete from research_ra_ket_luan$q$, 'permission denied'), 'sua, xoa';
end $$;
select set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true) from _idc;
do $$ begin assert (select count(*) = 0 from research_ra_ket_luan) and pg_temp.loi($q$insert into research_ra_ket_luan (dataset_id, sample_code, sau, nguoi_ra, can_cu) values ('tc', 'TC-1', 'K', 'Nguoi C', 'phieu goc')$q$, 'row-level security'), 'nguoi thuong ra'; end $$;
reset role;
do $$ begin assert (select h from _wr) = (select md5(string_agg(w::text, '|' order by w.id)) from water_reports w), 'water_reports bi doi'; end $$;

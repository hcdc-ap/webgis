-- SPEC-036 giai đoạn B. Dữ liệu tổng hợp, chạy trong giao dịch ROLLBACK: bash test/sql/run_de_cuong_b_test.sh
-- Không đọc kết quả đạt/không đạt; water_reports chỉ dùng để đếm vị trí năm 2025.
create or replace function pg_temp.loi(q text, can text) returns boolean language plpgsql as $f$
begin
  begin execute q; exception when others then
    if position(can in sqlerrm) = 0 then raise exception 'LOI KHAC MONG DOI [%] thay vi [%]', sqlerrm, can; end if; return true; end;
  return false;
end $f$;
create temp table _idb as select (select id from public.profiles where role::text = 'admin' limit 1) as ad, (select id from public.profiles where role::text <> 'admin' limit 1) as us;
grant select on _idb to authenticated, anon;
delete from ahp_submissions; delete from delphi_responses;   -- chỉ trong giao dịch này
update delphi_experts set active = (ma_chuyen_gia in ('CG01', 'CG02')) where true;
insert into delphi_expert_tokens (ma_chuyen_gia, token) values ('CG01', repeat('a', 32)), ('CG02', repeat('b', 32)) on conflict (ma_chuyen_gia) do update set token = excluded.token;
insert into delphi_kenh_khoa (id, khoa_bam) values (1, encode(sha256(repeat('k', 40)::bytea), 'hex')) on conflict (id) do update set khoa_bam = excluded.khoa_bam;
update delphi_criteria set trang_thai = case when ma_tieu_chi in ('KN01', 'KN02', 'KN03', 'KN04', 'HQ01') then 'giu_lai' else 'loai' end where true;
update research_datasets set chot_ahp_luc = null where true;
-- CG01 đủ hai vòng, CG02 chỉ vòng 1
insert into delphi_responses (ma_chuyen_gia, vong, ma_tieu_chi, nhom, can_thiet, phu_hop, kha_thi, kha_nang_do)
  select x.cg, x.v, ma_tieu_chi, nhom, 4, 4, 4, 3 from delphi_criteria, (values ('CG01', 1), ('CG01', 2), ('CG02', 1)) x(cg, v) where ma_tieu_chi = 'KN01';
insert into research_datasets (id, ten, loai, ky_xet_tu, ky_xet_den) values ('tb', 'thu B', 'chinh', '2026-01-01', '2026-12-31'), ('tb_cu', 'thu B truoc', 'chinh', '1990-01-01', '1990-12-31'), ('tb_mr', 'thu B mo rong', 'mo_rong', '2026-01-01', '2026-12-31');
insert into research_points (dataset_id, diem_id, lat, lng) select d, 'B' || row_number() over (partition by d), lat, lng
  from unnest(array['tb', 'tb_cu']) d, (select distinct on (round(lat::numeric, 2), round(lng::numeric, 2)) lat, lng from water_reports where status = 'approved' and lat between 10.7 and 10.9 and lng between 106.6 and 106.8 limit 20) w;
create function pg_temp.kq(giu text[], bo text[] default '{}', ly text default 'Có dữ liệu dưới 50%') returns jsonb language sql as $f$
  select jsonb_build_object('tieu_chi', (select jsonb_agg(x) from (select jsonb_build_object('ma', g, 'giu', true) x from unnest(giu) g union all select jsonb_build_object('ma', b, 'giu', false, 'ly_do', ly) from unnest(bo) b) t)) $f$;
create function pg_temp.chot(k jsonb, ds text default 'tb') returns integer language sql as $f$ select research_chot_danh_sach_ahp(ds, k, (select max(cap_nhat) from research_points where dataset_id = ds)) $f$;
create function pg_temp.nop(cg text, khoa text, ma text[], m jsonb, lan int default 1) returns integer language sql as $f$
  select ahp_submit(cg, repeat(case cg when 'CG01' then 'a' else 'b' end, 32), jsonb_build_array(jsonb_build_object('ma_tran_key', khoa, 'lan_nop', lan, 'items', (select jsonb_agg(jsonb_build_object('ma_tieu_chi', x)) from unnest(ma) x), 'matrix', m, 'weights', m, 'lambda_max', 0, 'ci', 0, 'cr', 0))) $f$;
create function pg_temp.xau() returns jsonb language sql as $f$ select jsonb_build_array(jsonb_build_array(1, 9, 1.0/9), jsonb_build_array(1.0/9, 1, 9), jsonb_build_array(9, 1.0/9, 1)) $f$;
create function pg_temp.tt(cg text) returns jsonb language sql as $f$ select x from jsonb_array_elements(delphi_kenh_trang_thai(repeat('k', 40))->'chuyen_gia') x where x->>'ma' = cg $f$;

-- 1. BP01, BP02 chỉ từ mẫu ngoại kiểm
set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated', 'email', 'admin@test')::text, true) from _idb;
create temp table _tb as select research_tinh_tieu_chi('tb', 10) kq; create temp table _cu2 as select research_tinh_tieu_chi('tb_cu', 10) kq;
reset role;
do $$ declare x jsonb := (select kq from _tb); nk int; nn int; tong int; vt int; begin
  with m as (select w.lat, w.lng, (select u.mode from units u where lower(trim(u.maphuong)) = case lower(trim(w.maphuong_temp)) when 'xabinhmy' then 'xabinhm' else lower(trim(w.maphuong_temp)) end) mode from water_reports w
    where w.status = 'approved' and w.sampling_date >= '2025-01-01' and w.sampling_date < '2026-01-01' and w.lat between 8 and 12 and w.lng between 105 and 108)
  select count(*) filter (where mode = 'ngoaikiem'), count(*) filter (where mode = 'noikiem'), count(*), count(distinct (round(lat::numeric, 5), round(lng::numeric, 5))) filter (where mode = 'ngoaikiem') into nk, nn, tong, vt from m;
  assert nk > 0 and nn > 0 and (x->>'mau_ngoai_kiem')::int = nk and (x->>'mau_noi_kiem')::int = nn and (x->>'mau_khong_ro')::int = tong - nk - nn, 'dem mau: ' || x || ' / ' || nk || ' ' || nn || ' ' || tong;
  assert (x->>'vi_tri_12_thang_truoc')::int = vt, 'vi tri ngoai kiem: ' || x || ' / ' || vt;
  -- khoảng cách đúng bằng khoảng cách tới vị trí NGOẠI KIỂM gần nhất, tính lại độc lập
  assert (select bool_and(abs(p.khoang_cach_diem - g.d) < 1) from research_points p cross join lateral (
    select min(ST_Distance(ST_Transform(ST_SetSRID(ST_MakePoint(p.lng, p.lat), 4326), 32648), ST_Transform(ST_SetSRID(ST_MakePoint(round(w.lng::numeric, 5)::float8, round(w.lat::numeric, 5)::float8), 4326), 32648))) d
    from water_reports w join units u on lower(trim(u.maphuong)) = lower(trim(w.maphuong_temp)) and u.mode = 'ngoaikiem'
    where w.status = 'approved' and w.sampling_date >= '2025-01-01' and w.sampling_date < '2026-01-01' and w.lat between 8 and 12 and w.lng between 105 and 108
      and ST_Distance(ST_Transform(ST_SetSRID(ST_MakePoint(p.lng, p.lat), 4326), 32648), ST_Transform(ST_SetSRID(ST_MakePoint(round(w.lng::numeric, 5)::float8, round(w.lat::numeric, 5)::float8), 4326), 32648)) > 1.5) g where p.dataset_id = 'tb'), 'BP02 khac khoang cach toi vi tri ngoai kiem';
  x := (select kq from _cu2);
  assert (x->>'vi_tri_12_thang_truoc')::int = 0 and (x->>'mau_ngoai_kiem')::int = 0 and (select count(vung_mu) + count(khoang_cach_diem) = 0 and count(mat_do_dan_cu) > 0 from research_points where dataset_id = 'tb_cu'), 'khong co mau ngoai kiem thi BP de trong: ' || x;
end $$;

-- 2. Quyền chốt danh sách
set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin assert pg_temp.loi($q$select research_chot_danh_sach_ahp('tb', '{}', now())$q$, 'permission denied'), 'anon chot'; end $$;
reset role; set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true) from _idb;
do $$ begin assert pg_temp.loi($q$select research_chot_danh_sach_ahp('tb', '{}', now())$q$, 'Chỉ admin'), 'nguoi thuong chot'; end $$;
select set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated', 'email', 'admin@test')::text, true) from _idb;

-- 3. Điều kiện chốt
do $$ begin assert pg_temp.loi($q$select pg_temp.chot(pg_temp.kq('{KN01,KN02,KN03,HQ01}', '{KN04}'))$q$, 'chưa xếp mức định vị'), 'thieu muc dinh vi'; end $$;
reset role; update research_points set muc_dinh_vi = 1 where dataset_id = 'tb'; update research_points set can_tinh_lai = true where dataset_id = 'tb' and diem_id = 'B1';
set local role authenticated;
do $$ begin assert pg_temp.loi($q$select pg_temp.chot(pg_temp.kq('{KN01,KN02,KN03,HQ01}', '{KN04}'))$q$, 'tính lại tiêu chí'), 'can tinh lai'; end $$;
reset role; update research_points set can_tinh_lai = false where dataset_id = 'tb'; set local role authenticated;
do $$ begin
  assert pg_temp.loi($q$select research_chot_danh_sach_ahp('tb', pg_temp.kq('{KN01,KN02,KN03,HQ01}', '{KN04}'), '2020-01-01')$q$, 'đã thay đổi sau khi xem'), 'moc cu';
  assert pg_temp.loi($q$select research_chot_danh_sach_ahp('tb', pg_temp.kq('{KN01,KN02,KN03,HQ01}', '{KN04}'), null)$q$, 'đã thay đổi sau khi xem'), 'moc rong';
  assert pg_temp.loi($q$select pg_temp.chot('{}')$q$, 'không hợp lệ') and pg_temp.loi($q$select pg_temp.chot(null)$q$, 'không hợp lệ'), 'rong';
  assert pg_temp.loi($q$select pg_temp.chot(pg_temp.kq('{KN01,KN02,KN03,HQ01}'))$q$, 'không khớp'), 'thieu tieu chi';
  assert pg_temp.loi($q$select pg_temp.chot(pg_temp.kq('{KN01,KN02,KN03,HQ01}', '{KN04,KN05}'))$q$, 'không khớp'), 'thua tieu chi';
  assert pg_temp.loi($q$select pg_temp.chot(pg_temp.kq('{KN01}', '{KN02,KN03,KN04,HQ01}'))$q$, 'ít nhất 2'), 'mot tieu chi';
  assert pg_temp.loi($q$select pg_temp.chot(pg_temp.kq('{KN01,KN02,KN03,HQ01}', '{KN04}', ' '))$q$, 'phải có lý do'), 'thieu ly do';
  assert pg_temp.loi($q$select research_chot_danh_sach_ahp('tb_mr', pg_temp.kq('{KN01}'), now())$q$, 'bộ dữ liệu chính'), 'bo mo rong';
end $$;
reset role; do $$ begin assert not _ahp_da_chot() and (select count(*) from delphi_criteria where trang_thai = 'giu_lai') = 5, 'bi tu choi thi khong doi gi'; end $$;
update delphi_criteria set trang_thai = 'giu_lai' where nhom = 'KN'; set local role authenticated;
do $$ begin assert pg_temp.loi($q$select pg_temp.chot(pg_temp.kq((select array_agg(ma_tieu_chi::text) from delphi_criteria where trang_thai = 'giu_lai')))$q$, 'tối đa 7'), 'hon 7 tieu chi'; end $$;
reset role; update delphi_criteria set trang_thai = 'vong_sau' where ma_tieu_chi = 'KN11'; set local role authenticated;
do $$ begin assert pg_temp.loi($q$select pg_temp.chot(pg_temp.kq('{KN01,HQ01}'))$q$, 'Chưa chốt xong'), 'dang vong 2'; end $$;
reset role; update delphi_criteria set trang_thai = case when ma_tieu_chi in ('KN01', 'KN02', 'KN03', 'KN04', 'HQ01') then 'giu_lai' else 'loai' end where true; set local role authenticated;

-- 4. Chốt, chốt lại khi chưa có phiếu (xét lại từ danh sách ban đầu)
do $$ begin
  assert pg_temp.chot(pg_temp.kq('{KN01,KN02,HQ01}', '{KN03,KN04}')) = 3, 'so tieu chi';
  assert (select string_agg(ma_tieu_chi, ',' order by ma_tieu_chi) from delphi_criteria where trang_thai = 'du_tru') = 'KN03,KN04', 'chot lan 1';
  assert pg_temp.loi($q$select pg_temp.chot(pg_temp.kq('{KN01,KN02,HQ01}'))$q$, 'không khớp'), 'chot lai phai du danh sach ban dau';
  assert pg_temp.chot(pg_temp.kq('{KN01,KN02,KN03,HQ01}', '{KN04}')) = 4, 'chot lai khi chua co phieu';
  assert (select chot_ahp_boi = 'admin@test' and danh_sach_ahp is not null from research_datasets where id = 'tb') and (select trang_thai = 'giu_lai' from delphi_criteria where ma_tieu_chi = 'KN03'), 'ghi bien ban';
end $$;
reset role;
do $$ begin
  assert _ahp_da_chot(), 'cong mo';
  update delphi_criteria set trang_thai = 'loai' where ma_tieu_chi = 'KN03'; assert not _ahp_da_chot(), 'tieu chi doi thi cong dong';
  update delphi_criteria set trang_thai = 'giu_lai' where ma_tieu_chi = 'KN03'; assert _ahp_da_chot(), 'tra lai thi mo';
end $$;

-- 5. Kênh thư: chỉ người đủ hai vòng
set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin
  assert delphi_kenh_trang_thai(repeat('k', 40))->>'giai_doan' = 'ahp' and pg_temp.tt('CG01') is not null and pg_temp.tt('CG02') is null, 'moi AHP: du hai vong';
  -- 6. Nộp tối đa hai lần; CR cao được ghi, CR do máy chủ tính
  assert pg_temp.nop('CG01', 'KN', '{KN01,KN02,KN03}', pg_temp.xau()) = 1, 'lan 1 CR cao van ghi';
  assert pg_temp.nop('CG01', 'GROUP', '{KN,HQ}', '[[1,2],[0.5,1]]') = 1, 'GROUP';
  assert not (pg_temp.tt('CG01')->>'da_nop')::boolean and length(pg_temp.tt('CG01')->>'token') = 32, 'con phai xem lai thi van nhac';
  assert pg_temp.loi($q$select pg_temp.nop('CG01', 'GROUP', '{KN,HQ}', '[[1,3],[0.333333333333,1]]', 2)$q$, 'không cần gửi lại'), 'da dat thi khong nop lai';
  assert pg_temp.loi($q$select ahp_submit('CG01', repeat('a', 32), (select jsonb_agg(x) from (select jsonb_build_object('ma_tran_key', 'KN', 'items', '[{"ma_tieu_chi":"KN01"},{"ma_tieu_chi":"KN02"},{"ma_tieu_chi":"KN03"}]'::jsonb, 'matrix', pg_temp.xau()) x from generate_series(1, 2)) t))$q$, 'chỉ gửi một lần'), 'hai lan trong mot phieu';
  assert pg_temp.loi($q$select pg_temp.nop('CG01', 'KN', '{KN01,KN02,KN03}', pg_temp.xau(), null)$q$, 'ghi nhận trước đó'), 'thieu so lan nop';
  assert pg_temp.loi($q$select ahp_submit('CG01', repeat('a', 32), jsonb_build_array(jsonb_build_object('ma_tran_key', 'KN', 'lan_nop', 1, 'items', '[{"ma_tieu_chi":"KN01"},{"ma_tieu_chi":"KN02"},{"ma_tieu_chi":"KN03"}]'::jsonb, 'matrix', pg_temp.xau(), 'weights', '[1,1,1]'::jsonb)))$q$, 'ghi nhận trước đó'), 'gui lai lan 1 khong tieu mat lan xem lai';
  assert pg_temp.nop('CG01', 'KN', '{KN01,KN02,KN03}', pg_temp.xau(), 2) = 1, 'lan 2 CR van cao thi van ghi';
  assert pg_temp.loi($q$select pg_temp.nop('CG01', 'KN', '{KN01,KN02,KN03}', '[[1,1,1],[1,1,1],[1,1,1]]', 3)$q$, 'đã dùng lần xem lại'), 'lan 3';
  assert (pg_temp.tt('CG01')->>'da_nop')::boolean, 'het luot thi thoi nhac';
  assert (select string_agg((x->>'ma_tran_key') || (x->>'lan_nop'), ',' order by x->>'ma_tran_key', x->>'lan_nop') from jsonb_array_elements(ahp_context('CG01', repeat('a', 32))->'submissions') x) = 'GROUP1,KN1,KN2', 'context tra ca hai lan';
  assert not exists (select 1 from jsonb_array_elements(ahp_context('CG01', repeat('a', 32))->'submissions') x where x ? 'weights' or x ? 'lambda_max' or x ? 'ci'), 'khong tra trong so';
  assert pg_temp.loi($q$select ahp_context('CG02', repeat('b', 32))$q$, 'đủ hai vòng') and pg_temp.loi($q$select pg_temp.nop('CG02', 'GROUP', '{KN,HQ}', '[[1,2],[0.5,1]]')$q$, 'đủ hai vòng'), 'chi co vong 1 thi khong vao duoc AHP';
  assert pg_temp.loi('select * from research_datasets', 'permission denied'), 'anon doc danh sach chot';
end $$;
reset role;
do $$ begin
  assert (select count(*) from ahp_submissions) = 3 and (select bool_and(cr > 1) from ahp_submissions where ma_tran_key = 'KN'), 'CR tinh lai o may chu, khong tin so 0 gui len';
  assert pg_temp.loi($q$update ahp_submissions set lan_nop = 3 where ma_tran_key = 'GROUP'$q$, 'ahp_submissions_lan_nop_check'), 'lan_nop 3';
  assert pg_temp.loi($q$update ahp_submissions set lan_nop = 1 where ma_tran_key = 'KN'$q$, 'uq_ahp'), 'trung lan nop';
end $$;

-- 7. Có phiếu rồi: giữ nguyên danh sách thì được, đổi thì không
set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated', 'email', 'admin@test')::text, true) from _idb;
do $$ begin
  assert pg_temp.loi($q$select pg_temp.chot(pg_temp.kq('{KN01,KN02,HQ01}', '{KN03,KN04}'))$q$, 'không đổi danh sách'), 'doi danh sach khi da co phieu';
  assert pg_temp.chot(pg_temp.kq('{KN01,KN02,KN03,HQ01}', '{KN04}')) = 4, 'cung danh sach thi duoc';
end $$;
reset role;

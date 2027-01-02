-- SPEC-019. Dữ liệu tổng hợp, chạy trong giao dịch ROLLBACK: bash test/sql/run_delphi_tu_dong_test.sh
create or replace function pg_temp.loi(q text, can text) returns boolean language plpgsql as $f$
begin
  begin execute q; exception when others then
    if position(can in sqlerrm) = 0 then raise exception 'LOI KHAC MONG DOI [%] thay vi [%]', sqlerrm, can; end if; return true; end;
  return false;
end $f$;
delete from delphi_responses; delete from ahp_submissions;   -- chỉ trong giao dịch này
update delphi_criteria set trang_thai = 'ung_vien'; update delphi_experts set active = (ma_chuyen_gia in ('CG01', 'CG02'));
insert into delphi_kenh_khoa (id, khoa_bam) values (1, encode(sha256(repeat('k', 40)::bytea), 'hex')) on conflict (id) do update set khoa_bam = excluded.khoa_bam;
create temp table _p as select cg, jsonb_agg(jsonb_build_object('ma_chuyen_gia', cg, 'ma_tieu_chi', ma_tieu_chi, 'can_thiet', 4, 'phu_hop', 5, 'kha_thi', 4, 'kha_nang_do', 3)) as p from delphi_criteria, unnest(array['CG01', 'CG02', 'CG03', 'CG77']) cg group by cg;
grant select on _p to anon, authenticated;
create function pg_temp.nop(cg_ text, sua jsonb default '{}', thu boolean default false) returns jsonb language sql as $f$
  select delphi_form_submit(repeat('k', 40), jsonb_set(p, '{0}', p->0 || sua), thu) from _p where cg = cg_ $f$;
create function pg_temp.tt() returns jsonb language sql as $f$ select delphi_kenh_trang_thai(repeat('k', 40)) $f$;
create function pg_temp.da_nop(cg_ text) returns boolean language sql as $f$ select (x->>'da_nop')::boolean from jsonb_array_elements(pg_temp.tt()->'chuyen_gia') x where x->>'ma' = cg_ $f$;

set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin
  assert pg_temp.loi('select * from delphi_kenh_khoa', 'permission denied'), 'anon doc bang khoa';
  assert pg_temp.loi($q$select _delphi_kenh_auth('x')$q$, 'permission denied'), 'anon goi ham noi bo';
  assert pg_temp.loi($q$select delphi_form_submit(repeat('x', 40), '[]')$q$, 'Khóa kênh'), 'sai khoa';
  assert pg_temp.loi($q$select delphi_form_submit(null, '[]')$q$, 'Khóa kênh'), 'khoa null';
  assert pg_temp.loi($q$select delphi_kenh_trang_thai(repeat('x', 40))$q$, 'Khóa kênh'), 'sai khoa trang thai';
  assert pg_temp.loi($q$select delphi_form_submit(repeat('k', 40), '[]')$q$, 'không hợp lệ'), 'rong';
  assert pg_temp.loi($q$select delphi_form_submit(repeat('k', 40), (select p - 0 from _p where cg = 'CG01'))$q$, 'đủ 16'), 'thieu tieu chi';
  assert pg_temp.loi($q$select delphi_form_submit(repeat('k', 40), (select p || jsonb_build_array(p->0) from _p where cg = 'CG01'))$q$, 'đủ 16'), 'trung tieu chi';
  assert pg_temp.loi($q$select pg_temp.nop('CG01', '{"ma_chuyen_gia":"CG02"}')$q$, 'đúng một chuyên gia'), 'hai ma';
  assert pg_temp.loi($q$select pg_temp.nop('CG77')$q$, 'chưa bật'), 'ma la';
  assert pg_temp.loi($q$select pg_temp.nop('CG03')$q$, 'chưa bật'), 'ma chua bat';
  assert pg_temp.loi($q$select pg_temp.nop('CG01', '{"can_thiet":6}')$q$, 'ngoài thang'), 'likert 6';
  assert pg_temp.loi($q$select pg_temp.nop('CG01', '{"kha_nang_do":4}')$q$, 'ngoài thang'), 'do luong 4';
  assert pg_temp.loi($q$select pg_temp.nop('CG01', '{"kha_thi":3.5}')$q$, 'ngoài thang'), 'le';
  assert pg_temp.loi($q$select pg_temp.nop('CG01', '{"kha_thi":"4"}')$q$, 'không hợp lệ'), 'chuoi';
  assert pg_temp.nop('CG03', '{}', true) = '{"ok":true,"n":16,"thu":true}', 'ban thu';
  assert pg_temp.tt()->>'giai_doan' = 'vong1' and jsonb_array_length(pg_temp.tt()->'chuyen_gia') = 2 and not pg_temp.da_nop('CG01'), 'vong1: chi nguoi dang bat';
  assert not (pg_temp.tt()::text ~ 'ho_ten|don_vi|can_thiet'), 'khong lo ho ten/diem';
end $$;
reset role;
do $$ begin assert (select count(*) from delphi_responses) = 0, 'ban thu/loi khong duoc de lai dong nao'; end $$;
set local role anon;
do $$ begin
  assert (pg_temp.nop('CG01')->>'n')::int = 16 and (pg_temp.nop('CG01', '{"can_thiet":2}')->>'n')::int = 16, 'nop va nop lai';
  assert pg_temp.da_nop('CG01') and not pg_temp.da_nop('CG02'), 'da nop vong 1';
  assert pg_temp.tt() #> '{chuyen_gia,1,token}' = 'null', 'vong 1 khong tra ma bi mat';
end $$;
reset role;
do $$ begin
  assert (select count(*) from delphi_responses) = 16 and (select count(*) from delphi_responses where can_thiet = 2) = 1, 'nop lai thi thay phieu cu';
  update delphi_criteria set trang_thai = 'vong_sau' where ma_tieu_chi = 'KN01';
  assert pg_temp.tt()->>'giai_doan' is null, 'dang chot do dang';
  update delphi_criteria set trang_thai = 'vong_sau';
  assert pg_temp.loi($q$select pg_temp.nop('CG02')$q$, 'đã đóng'), 'phieu muon';
  assert pg_temp.tt()->>'giai_doan' = 'vong2' and jsonb_array_length(pg_temp.tt()->'chuyen_gia') = 1 and not pg_temp.da_nop('CG01') and length(pg_temp.tt() #>> '{chuyen_gia,0,token}') = 32, 'vong2: chi nguoi da co vong 1';
  insert into delphi_responses (ma_chuyen_gia, vong, ma_tieu_chi, nhom, can_thiet, phu_hop, kha_thi, kha_nang_do) select 'CG01', 2, ma_tieu_chi, nhom, 4, 4, 4, 3 from delphi_criteria;
  assert pg_temp.da_nop('CG01') and pg_temp.tt() #> '{chuyen_gia,0,token}' = 'null', 'da nop vong 2';
  update delphi_criteria set trang_thai = case when ma_tieu_chi in ('KN01', 'KN02', 'HQ01') then 'giu_lai' else 'loai' end;
  update research_datasets set chot_ahp_luc = null where true;
  assert pg_temp.tt()->>'giai_doan' is null, 'chua chot danh sach AHP thi khong gui thu';
  update research_datasets set chot_ahp_luc = now(), danh_sach_ahp = (select jsonb_build_object('tieu_chi', jsonb_agg(jsonb_build_object('ma', ma_tieu_chi, 'giu', true))) from delphi_criteria where trang_thai = 'giu_lai') where loai = 'chinh';
  assert pg_temp.tt()->>'giai_doan' = 'ahp' and not pg_temp.da_nop('CG01'), 'ahp chua nop';
  insert into ahp_submissions (ma_chuyen_gia, ma_tran_key, items, matrix, weights, thoi_gian) values ('CG01', 'KN', '[{"ma_tieu_chi":"KN02"},{"ma_tieu_chi":"KN01"}]', '[[1,2],[0.5,1]]', '[0.6,0.4]', now());
  assert not pg_temp.da_nop('CG01'), 'thieu GROUP';
  insert into ahp_submissions (ma_chuyen_gia, ma_tran_key, items, matrix, weights, thoi_gian) values ('CG01', 'GROUP', '[{"ma_tieu_chi":"KN"},{"ma_tieu_chi":"HQ"}]', '[[1,2],[0.5,1]]', '[0.6,0.4]', now());
  assert pg_temp.da_nop('CG01'), 'du ma tran';
  update delphi_criteria set trang_thai = 'giu_lai' where ma_tieu_chi = 'KN03';
  assert pg_temp.tt()->>'giai_doan' is null, 'tieu chi doi thi cong AHP dong';
  update research_datasets set danh_sach_ahp = (select jsonb_build_object('tieu_chi', jsonb_agg(jsonb_build_object('ma', ma_tieu_chi, 'giu', true))) from delphi_criteria where trang_thai = 'giu_lai') where loai = 'chinh';
  assert not pg_temp.da_nop('CG01'), 'bo tieu chi doi thi phai nop lai';
  update criteria_weights set updated_at = now();
  assert pg_temp.tt()->>'giai_doan' is null, 'da luu trong so thi thoi nhac';
end $$;
select 'DELPHI_TU_DONG_TEST_ALL_OK' as ket_qua;

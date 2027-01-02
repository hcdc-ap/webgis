-- SPEC-018 đợt 1. Dữ liệu tổng hợp, chạy trong giao dịch ROLLBACK: bash test/sql/run_delphi_ahp_de_cuong_test.sh
create or replace function pg_temp.loi(q text, can text) returns boolean language plpgsql as $f$
begin
  begin execute q; exception when others then
    if position(can in sqlerrm) = 0 then raise exception 'LOI KHAC MONG DOI [%] thay vi [%]', sqlerrm, can; end if; return true; end;
  return false;
end $f$;
create temp table _id as select (select id from public.profiles where role::text = 'admin' limit 1) as ad, (select id from public.profiles where role::text <> 'admin' limit 1) as us;
grant select on _id to authenticated, anon;
do $$ begin assert (select ad is not null and us is not null from _id), 'can co 1 admin va 1 nguoi dung thuong'; end $$;

update delphi_experts set active = true where ma_chuyen_gia = 'CG01';
insert into delphi_expert_tokens (ma_chuyen_gia, token) values ('CG01', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa') on conflict (ma_chuyen_gia) do update set token = excluded.token;
update delphi_criteria set trang_thai = case ma_tieu_chi when 'KN01' then 'giu_lai' when 'HQ01' then 'giu_lai' when 'KN02' then 'vong_sau' when 'KN03' then 'du_tru' else 'khong_dong_thuan' end;
insert into delphi_responses (ma_chuyen_gia, vong, ma_tieu_chi, nhom, can_thiet, phu_hop, kha_thi, kha_nang_do) values ('CG01', 1, 'KN02', 'KN', 4, 4, 4, 3), ('CG01', 2, 'KN01', 'KN', 4, 4, 4, 3);
update research_datasets set chot_ahp_luc = now(), danh_sach_ahp = (select jsonb_build_object('tieu_chi', jsonb_agg(jsonb_build_object('ma', ma_tieu_chi, 'giu', true))) from delphi_criteria where trang_thai = 'giu_lai') where loai = 'chinh';   -- SPEC-036: cổng AHP
do $$ begin
  assert pg_temp.loi($q$update delphi_criteria set trang_thai = 'linh tinh' where ma_tieu_chi = 'KN01'$q$, 'delphi_criteria_trang_thai_check'), 'trang thai la';
  assert pg_temp.loi($q$update delphi_responses set kha_nang_do = 4$q$, 'delphi_responses_kha_nang_do_check'), 'kha_nang_do 4 o bang';
  assert (select count(*) from criteria_weights) > 2, 'can co trong so cu de kiem viec xoa';
end $$;

-- anon: không đọc được chuyên gia, không lưu được trọng số; trang chuyên gia vẫn chạy; khả năng đo lường 1–3
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin
  assert (select count(*) from delphi_experts) = 0, 'anon doc duoc delphi_experts';
  assert pg_temp.loi($q$select save_criteria_weights('[]', 0, null)$q$, 'permission denied'), 'anon goi duoc save_criteria_weights';
  assert jsonb_array_length(delphi_r2_context('CG01', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->'criteria') = 1, 'context vong 2';
  assert jsonb_array_length(ahp_context('CG01', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->'criteria') = 2, 'context ahp';
  assert pg_temp.loi($q$select delphi_r2_submit('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','[{"ma_tieu_chi":"KN02","can_thiet":4,"phu_hop":4,"kha_thi":4,"kha_nang_do":4}]')$q$, 'phải là 1, 2 hoặc 3'), 'nop kha_nang_do 4';
  assert (delphi_r2_submit('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','[{"ma_tieu_chi":"KN02","can_thiet":5,"phu_hop":4,"kha_thi":4,"kha_nang_do":3}]')->>'n')::int = 1, 'nop dung';
end $$;
reset role;

-- người dùng thường
set local role authenticated;
select set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true) from _id;
do $$ begin
  assert (select count(*) from delphi_experts) = 0, 'nguoi thuong doc duoc delphi_experts';
  assert pg_temp.loi($q$select save_criteria_weights('[{"ma_tieu_chi":"KN01","w_toan_cuc":1}]', 0, null)$q$, 'Chỉ admin'), 'nguoi thuong luu trong so';
end $$;

-- admin
select set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated')::text, true) from _id;
do $$ begin
  assert (select count(*) from delphi_experts) >= 10, 'admin doc delphi_experts';
  assert pg_temp.loi($q$select save_criteria_weights('[]', 0, null)$q$, 'không hợp lệ'), 'rong';
  assert pg_temp.loi($q$select save_criteria_weights('[{"ma_tieu_chi":"KN01","w_nhom":1,"w_cuc_bo":1,"w_toan_cuc":1}]', 0, null)$q$, 'không khớp'), 'thieu tieu chi';
  assert pg_temp.loi($q$select save_criteria_weights('[{"ma_tieu_chi":"KN01","w_nhom":0.6,"w_cuc_bo":1,"w_toan_cuc":0.6},{"ma_tieu_chi":"HQ01","w_nhom":0.4,"w_cuc_bo":1,"w_toan_cuc":0.39}]', 0, null)$q$, 'lệch quá'), 'tong lech';
  assert pg_temp.loi($q$select save_criteria_weights('[{"ma_tieu_chi":"KN01","w_nhom":0.6,"w_cuc_bo":1,"w_toan_cuc":1.2},{"ma_tieu_chi":"HQ01","w_nhom":0.4,"w_cuc_bo":1,"w_toan_cuc":-0.2}]', 0, null)$q$, 'âm'), 'am';
  assert pg_temp.loi($q$select save_criteria_weights('[{"ma_tieu_chi":"KN01","w_toan_cuc":0.6},{"ma_tieu_chi":"HQ01","w_nhom":0.4,"w_cuc_bo":1,"w_toan_cuc":0.4}]', 0, null)$q$, 'null value'), 'thieu cot';
  assert pg_temp.loi($q$select save_criteria_weights('[{"ma_tieu_chi":"KN01","w_nhom":0.6,"w_cuc_bo":1,"w_toan_cuc":0.6},{"ma_tieu_chi":"HQ01","w_nhom":0.4,"w_cuc_bo":1,"w_toan_cuc":0.4}]', 0, now())$q$, 'đã thay đổi'), 'moc phieu cu';
  assert pg_temp.loi($q$select save_criteria_weights('[{"ma_tieu_chi":"KN01","w_nhom":0.6,"w_cuc_bo":1,"w_toan_cuc":0.6},{"ma_tieu_chi":"HQ01","w_nhom":0.4,"w_cuc_bo":1,"w_toan_cuc":0.4}]', 1, null)$q$, 'đã thay đổi'), 'so phieu khac';
  assert (select count(*) from criteria_weights) > 2, 'loi thi khong xoa gi';
  assert save_criteria_weights('[{"ma_tieu_chi":"KN01","w_nhom":0.6,"w_cuc_bo":1,"w_toan_cuc":0.6},{"ma_tieu_chi":"HQ01","w_nhom":0.4,"w_cuc_bo":1,"w_toan_cuc":0.4}]', 0, null) = 2, 'luu dung';
  assert (select array_agg(ma_tieu_chi order by ma_tieu_chi) from criteria_weights) = array['HQ01', 'KN01'], 'tieu chi da loai phai bien mat';
end $$;
reset role;
select 'DELPHI_AHP_DE_CUONG_TEST_ALL_OK' as ket_qua;

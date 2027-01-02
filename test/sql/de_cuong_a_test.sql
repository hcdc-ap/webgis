-- SPEC-036 giai đoạn A. Dữ liệu tổng hợp, chạy trong giao dịch ROLLBACK: bash test/sql/run_de_cuong_a_test.sh
create or replace function pg_temp.loi(q text, can text) returns boolean language plpgsql as $f$
begin
  begin execute q; exception when others then
    if position(can in sqlerrm) = 0 then raise exception 'LOI KHAC MONG DOI [%] thay vi [%]', sqlerrm, can; end if; return true; end;
  return false;
end $f$;
create temp table _id as select (select id from public.profiles where role::text = 'admin' limit 1) as ad, (select id from public.profiles where role::text <> 'admin' limit 1) as us;
grant select on _id to authenticated, anon;
update delphi_experts set active = true, nhom_chuyen_gia = null where ma_chuyen_gia = 'CG01';
insert into delphi_expert_tokens (ma_chuyen_gia, token) values ('CG01', repeat('a', 32)) on conflict (ma_chuyen_gia) do update set token = excluded.token;
update delphi_criteria set trang_thai = case when ma_tieu_chi in ('KN01', 'KN02') then 'giu_lai' else 'loai' end where true;
update research_datasets set chot_ahp_luc = null where true;
create temp table _n as select count(*) as n from ahp_submissions;

set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin
  assert pg_temp.loi($q$select ahp_context('CG01', repeat('a', 32))$q$, 'Bước so sánh cặp chưa mở'), 'context khi chua chot';
  assert pg_temp.loi($q$select ahp_submit('CG01', repeat('a', 32), '[{"ma_tran_key":"KN","items":[{"ma_tieu_chi":"KN01"},{"ma_tieu_chi":"KN02"}],"matrix":[[1,2],[0.5,1]],"weights":[0.67,0.33],"lambda_max":2,"ci":0,"cr":0}]')$q$, 'Bước so sánh cặp chưa mở'), 'submit khi chua chot';
  assert pg_temp.loi($q$select ahp_context('CG01', repeat('b', 32))$q$, 'Liên kết không hợp lệ'), 'sai ma bi mat: khong lo trang thai cong';
  assert pg_temp.loi('select _ahp_da_chot()', 'permission denied'), 'anon goi ham noi bo';
  assert pg_temp.loi($q$update delphi_experts set nhom_chuyen_gia = 'y_te' where ma_chuyen_gia = 'CG01'$q$, 'permission denied'), 'anon ghi nhom';
end $$;
reset role;
do $$ begin assert (select count(*) from ahp_submissions) = (select n from _n), 'nop bi tu choi khong duoc ghi'; end $$;
-- chỉ bộ dữ liệu mở rộng được chốt thì vẫn đóng
update research_datasets set chot_ahp_luc = now() where loai <> 'chinh';
do $$ begin assert not _ahp_da_chot(), 'bo mo rong khong mo cong'; end $$;

set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true) from _id;
update delphi_experts set nhom_chuyen_gia = 'y_te' where ma_chuyen_gia = 'CG01';
select set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated')::text, true) from _id;
do $$ declare n int; begin
  assert (select nhom_chuyen_gia is null from delphi_experts where ma_chuyen_gia = 'CG01'), 'nguoi thuong khong ghi duoc nhom';
  update delphi_experts set nhom_chuyen_gia = 'cap_nuoc' where ma_chuyen_gia = 'CG01'; get diagnostics n = row_count; assert n = 1, 'admin ghi nhom';
  assert pg_temp.loi($q$update delphi_experts set nhom_chuyen_gia = 'khac' where ma_chuyen_gia = 'CG01'$q$, 'delphi_experts_nhom_chuyen_gia_check'), 'gia tri la';
end $$;
reset role;
update research_datasets set chot_ahp_luc = now() where loai = 'chinh';
set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin assert jsonb_array_length(ahp_context('CG01', repeat('a', 32))->'criteria') = 2, 'da chot thi mo'; end $$;
reset role;

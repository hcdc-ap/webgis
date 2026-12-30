-- SPEC-025 (5.4). Dữ liệu tổng hợp, chạy trong giao dịch ROLLBACK: bash test/sql/run_kamet_commit_test.sh
create or replace function pg_temp.loi(q text, can text) returns boolean language plpgsql as $f$
begin
  begin execute q; exception when others then
    if position(can in sqlerrm) = 0 then raise exception 'LOI KHAC MONG DOI [%] thay vi [%]', sqlerrm, can; end if; return true; end;
  return false;
end $f$;
create temp table _id as select (select id from public.profiles where role::text = 'admin' limit 1) as ad, (select id from public.profiles where role::text <> 'admin' limit 1) as us;
do $$ begin assert (select ad is not null and us is not null from _id), 'can co 1 admin va 1 nguoi dung thuong'; end $$;

insert into delphi_responses (ma_chuyen_gia, vong, ma_tieu_chi, nhom, can_thiet, phu_hop, kha_thi, kha_nang_do)
  select e, v, 'KN01', 'KN', 4, 4, null, 3 from unnest(array['CG01', 'CG02']) e, generate_series(1, 2) v on conflict do nothing;
-- gói như trình duyệt gửi: r = kết quả mọi tiêu chí, p = mọi phiếu
create temp table _g as select
  (select jsonb_agg(jsonb_build_object('ma_tieu_chi', ma_tieu_chi, 'trang_thai', case when ma_tieu_chi = 'KN01' then 'giu_lai' else 'du_tru' end, 'mqi', 4.25, 'vqi', null, 'doi_toi_da', 1)) from delphi_criteria) r,
  (select jsonb_agg(to_jsonb(d) - 'thoi_gian' - 'id') from delphi_responses d) p;
grant select on _id, _g to authenticated, anon;
create temp table _truoc as select ma_tieu_chi, trang_thai, mqi from delphi_criteria; grant select on _truoc to authenticated;

set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin assert pg_temp.loi('select commit_kamet(r, p) from _g', 'permission denied'), 'anon goi duoc'; end $$;
reset role;
set local role authenticated; select set_config('request.jwt.claims', json_build_object('sub', us, 'role', 'authenticated')::text, true) from _id;
do $$ begin assert pg_temp.loi('select commit_kamet(r, p) from _g', 'Chỉ admin'), 'nguoi thuong chot duoc'; end $$;

select set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated')::text, true) from _id;
do $$ begin
  assert pg_temp.loi($q$select commit_kamet('{}', '[]')$q$, 'không hợp lệ') and pg_temp.loi($q$select commit_kamet(null, null)$q$, 'không hợp lệ') and pg_temp.loi($q$select commit_kamet('[]', '[]')$q$, 'không hợp lệ'), 'dau vao xau';
  assert pg_temp.loi($q$select commit_kamet(r, (select jsonb_agg(i) from generate_series(1, 5001) i)) from _g$q$, 'không hợp lệ'), 'qua gioi han phieu';
  assert pg_temp.loi('select commit_kamet(r, p - 0) from _g', 'đã thay đổi'), 'thieu phieu';
  assert pg_temp.loi($q$select commit_kamet(r, jsonb_set(p, '{0,can_thiet}', to_jsonb((p->0->>'can_thiet')::int % 5 + 1))) from _g$q$, 'đã thay đổi'), 'phieu da sua';
  assert pg_temp.loi($q$select commit_kamet(r, jsonb_set(p, '{0,kha_thi}', case when p->0->>'kha_thi' is null then '2' else 'null' end::jsonb)) from _g$q$, 'đã thay đổi'), 'o trong khac o co diem';
  assert pg_temp.loi('select commit_kamet(r, jsonb_set(p, ''{0}'', p->1)) from _g', 'đã thay đổi'), 'dung so dong nhung lap phieu';
  assert pg_temp.loi('select commit_kamet(r - 0, p) from _g', 'không khớp bộ tiêu chí'), 'thieu tieu chi';
  assert pg_temp.loi('select commit_kamet(r || (r->0), p) from _g', 'không khớp bộ tiêu chí'), 'lap tieu chi';
  assert pg_temp.loi($q$select commit_kamet(r || '[{"ma_tieu_chi":"ZZ99","trang_thai":"loai"}]', p) from _g$q$, 'không khớp bộ tiêu chí'), 'thua tieu chi';
  assert pg_temp.loi($q$select commit_kamet(jsonb_set(r, '{0,trang_thai}', '"linh tinh"'), p) from _g$q$, 'Trạng thái'), 'trang thai la';
  assert pg_temp.loi($q$select commit_kamet(r #- '{0,trang_thai}', p) from _g$q$, 'Trạng thái'), 'thieu trang thai';
  assert pg_temp.loi($q$select commit_kamet(jsonb_set(r, '{3,mqi}', '"abc"'), p) from _g$q$, 'invalid input'), 'chi so khong phai so';
  assert not exists (select ma_tieu_chi, trang_thai, mqi from delphi_criteria except select * from _truoc), 'loi thi khong dong nao duoc doi';
  assert (select commit_kamet(r, p) from _g) = (select count(*) from delphi_criteria), 'chot dung';
  assert (select count(*) from delphi_criteria where trang_thai = 'giu_lai') = 1 and (select count(*) from delphi_criteria where mqi <> 4.25 or mqi is null or vqi is not null or doi_toi_da is distinct from 1) = 0, 'ghi du moi dong';
end $$;
reset role;

-- đang khóa nghiên cứu thì không chốt được
insert into research_datasets (id, ten, loai, ky_xet_tu, ky_xet_den) values ('tt_kamet', 'thu', 'mo_rong', '2090-01-01', '2090-12-31') on conflict do nothing;
insert into research_locks (dataset_id, payload, sha256, nguoi_lap, nguoi_tham_du) values ('tt_kamet', '{}', 'x', 'thu', 'thu nghiem');
set local role authenticated;
do $$ begin assert pg_temp.loi('select commit_kamet(r, p) from _g', 'đang khóa'), 'dang khoa van chot duoc'; end $$;
reset role;
select 'KAMET_COMMIT_TEST_ALL_OK' as ket_qua;

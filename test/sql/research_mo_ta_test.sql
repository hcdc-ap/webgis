-- SPEC-027. Trong giao dịch ROLLBACK: bash test/sql/run_research_mo_ta_test.sh. Kết cục GIẢ; không đọc kết cục của nk2026.
create or replace function pg_temp.loi(q text, can text) returns boolean language plpgsql as $f$
begin
  begin execute q; exception when others then
    if position(can in sqlerrm) = 0 then raise exception 'LOI KHAC MONG DOI [%] thay vi [%]', sqlerrm, can; end if; return true; end;
  return false;
end $f$;
insert into research_datasets (id, ten, loai, ky_xet_tu, ky_xet_den) values ('tt', 'thu', 'chinh', '2026-01-01', '2026-12-31'), ('trong', 'rong', 'chinh', '2026-01-01', '2026-12-31');
insert into research_points (dataset_id, diem_id, lat, lng, loai_mau, ma_xa, muc_dinh_vi, vi_tri_mang) values ('tt', 'T01', 10.7, 106.7, 'NMN', '70135157', 1, null), ('tt', 'T02', 10.7, 106.7, 'NTM', '70101063', null, 'Cuối');
insert into water_reports (sample_code, status, sampling_date, hl_vs, vs, lat, lng, ph, donvilaymau, maquan, loaimau_id) values
  ('TTMT-1', 'approved', '2026-03-01', 'K', 'Đ', 10.7, 106.7, 9, 'KHUVUC2', 'chinhanhcapnuocthudaumot', 'NMN'), ('TTMT-2', 'approved', '2026-03-02', 'Đ', 'Đ', 10.7, 106.7, null, 'KHUVUC1', 'khong-co-co-so', 'NTM');
insert into research_dataset_samples values ('tt', 'TTMT-1', 'T01', 'dinh_ky'), ('tt', 'TTMT-2', 'T02', 'dot_xuat');
create temp table _u as select (select id from profiles where role::text = 'admin' limit 1) ad, (select id from profiles where role::text <> 'admin' limit 1) us; grant select on _u to authenticated;

set local role anon; select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$ begin
  assert pg_temp.loi($q$select research_mo_ta_a('tt')$q$, 'permission denied') and pg_temp.loi($q$select research_mo_ta_b('tt')$q$, 'permission denied') and pg_temp.loi($q$select * from _research_mau('tt')$q$, 'permission denied'), 'anon';
end $$;
reset role; select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', us)::text, true) from _u; set local role authenticated;
do $$ begin
  assert pg_temp.loi($q$select research_mo_ta_a('tt')$q$, 'Chỉ admin') and pg_temp.loi($q$select research_mo_ta_b('tt')$q$, 'Chỉ admin'), 'nguoi thuong';
end $$;
reset role; select set_config('request.jwt.claims', json_build_object('role', 'authenticated', 'sub', ad)::text, true) from _u; set local role authenticated;
do $$ declare a jsonb; begin
  assert pg_temp.loi($q$select _research_mau('tt')$q$, 'permission denied'), 'ham noi bo';
  a := research_mo_ta_a('tt');
  assert jsonb_array_length(a->'mau') = 2 and jsonb_array_length(a->'xa') = 168 and not (a->>'da_mo')::boolean, 'so dong';
  assert (select array_agg(k order by k) from jsonb_object_keys(a#>'{mau,0}') k) = '{diem_id,khu_vuc,loai_hinh,loai_mau,ma_xa,muc,stt,vi_tri_mang,vung_cap_nuoc}', 'phan A tra thua cot';
  -- xã thuộc TP.HCM cũ nhưng cơ sở BIWASE phụ trách: theo cơ sở; cơ sở lạ thì để trống, không đoán
  assert a#>>'{mau,0,vung_cap_nuoc}' = 'biwase' and a#>>'{mau,0,khu_vuc}' = 'KHUVUC2' and a#>'{mau,1,vung_cap_nuoc}' = 'null' and a#>>'{mau,1,vi_tri_mang}' = 'Cuối', 'co so phu trach: ' || (a->>'mau');
  assert pg_temp.loi($q$select research_mo_ta_b('tt')$q$, 'Chưa mở'), 'B khi chua khoa';
  assert pg_temp.loi($q$select research_mo_ta_a('trong')$q$, 'không có mẫu') and pg_temp.loi($q$select research_mo_ta_a(null)$q$, 'không có mẫu'), 'bo rong';
end $$;
reset role; insert into research_locks (dataset_id, payload, sha256, nguoi_lap, nguoi_tham_du) values ('tt', '{}', 'x', 'a', 'Nguoi A'); set local role authenticated;
do $$ begin
  assert pg_temp.loi($q$select research_mo_ta_b('tt')$q$, 'Chưa mở'), 'B khi da khoa ma chua mo';
end $$;
reset role; do $$ begin assert (select outcome_opened_at is null from research_locks where dataset_id = 'tt'), 'B khong duoc tu mo'; end $$;
update research_locks set outcome_opened_at = now() where dataset_id = 'tt'; set local role authenticated;
do $$ declare b jsonb; begin
  b := research_mo_ta_b('tt');
  assert (research_mo_ta_a('tt')->>'da_mo')::boolean and not (b->>'bo_sung')::boolean and jsonb_array_length(b->'ket_qua') = 2, 'B sau khi mo';
  assert b#>>'{ket_qua,0,hl}' = 'K' and (b#>>'{ket_qua,0,gt,ph}')::numeric = 9 and b#>'{ket_qua,1,gt}' ? 'ph' = false, 'gia tri B';
  assert jsonb_array_length(b->'nguong') = 99, 'du 99 thong so';
end $$;
-- thông số nào trong bảng ngưỡng cũng có cột cùng tên ở water_reports
reset role; do $$ begin assert not exists (select 1 from threshold_configs t where not exists (select 1 from information_schema.columns c where c.table_schema = 'public' and c.table_name = 'water_reports' and c.column_name = t.param_code)), 'thong so khong co cot'; end $$;
update research_locks set huy_luc = now(), ly_do_huy = 'thu' where dataset_id = 'tt'; set local role authenticated;
do $$ begin assert pg_temp.loi($q$select research_mo_ta_b('tt')$q$, 'Chưa mở'), 'huy khoa thi khong xem B'; end $$;
reset role; insert into research_locks (dataset_id, payload, sha256, nguoi_lap, nguoi_tham_du, outcome_opened_at) values ('tt', '{}', 'y', 'a', 'Nguoi A', now()); set local role authenticated;
do $$ begin assert (research_mo_ta_b('tt')->>'bo_sung')::boolean, 'mo lai la phan tich bo sung'; end $$;
reset role; delete from water_reports where sample_code = 'TTMT-2'; set local role authenticated;
do $$ begin assert pg_temp.loi($q$select research_mo_ta_a('tt')$q$, 'không khớp đúng một'), 'thieu mau'; end $$;
-- bộ thật: chỉ phần A
do $$ declare a jsonb; t timestamptz := clock_timestamp(); begin
  a := research_mo_ta_a('nk2026');
  assert (select array[count(*), count(*) filter (where e->>'loai_hinh' = 'dinh_ky'), count(*) filter (where e->>'loai_hinh' = 'dot_xuat'), count(*) filter (where e->>'khu_vuc' = 'KHUVUC1'), count(*) filter (where e->>'khu_vuc' = 'KHUVUC2'), count(*) filter (where e->>'khu_vuc' = 'KHUVUC3'), count(*) filter (where e->>'vung_cap_nuoc' is null)]
    from jsonb_array_elements(a->'mau') e) = '{462,449,13,247,137,78,0}', 'so mau nk2026 khac de cuong';
  assert clock_timestamp() - t < interval '4 seconds', 'cham: ' || (clock_timestamp() - t);
  if not (a->>'da_mo')::boolean then assert pg_temp.loi($q$select research_mo_ta_b('nk2026')$q$, 'Chưa mở'), 'nk2026 chua mo ma xem duoc'; end if;
  perform set_config('t.kq', (clock_timestamp() - t)::text || ' ' || (select jsonb_object_agg(v, n)::text from (select e->>'vung_cap_nuoc' v, count(*) n from jsonb_array_elements(a->'mau') e group by 1) q), true);
end $$;
reset role;
select 'KQ: TAT CA DAT ' || current_setting('t.kq') as x;

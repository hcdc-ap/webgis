-- =====================================================================
-- SPEC-025 (5.4): chốt KAMET trong MỘT giao dịch.
-- Áp sau delphi_ahp_de_cuong_20261225.sql, TRƯỚC khi đưa web lên. Chạy lại an toàn, không động tới dữ liệu có sẵn.
-- =====================================================================
create or replace function public.commit_kamet(p_rows jsonb, p_phieu jsonb)
returns integer language plpgsql security invoker set search_path = public, pg_temp as $$
declare n int;
begin
  if coalesce((select role from profiles where id = auth.uid())::text, '') <> 'admin' then raise exception 'Chỉ admin'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_typeof(p_phieu) is distinct from 'array' then raise exception 'Dữ liệu chốt không hợp lệ'; end if;
  if jsonb_array_length(p_rows) not between 1 and 200 or jsonb_array_length(p_phieu) > 5000 then raise exception 'Dữ liệu chốt không hợp lệ'; end if;

  -- Giao diện tính từ phiếu đã tải: khóa để không ai nộp chen giữa, rồi so NỘI DUNG (nhập lại CSV không đổi thoi_gian).
  -- Khóa tiêu chí TRƯỚC phiếu, cùng thứ tự với RPC nộp phiếu (for share tiêu chí rồi insert), để không khóa chéo.
  lock table delphi_criteria in share row exclusive mode;
  perform 1 from delphi_criteria for update;
  lock table delphi_responses in share mode;
  if (select count(*) from delphi_responses) <> jsonb_array_length(p_phieu)
     or exists (
       select ma_chuyen_gia, vong::numeric, ma_tieu_chi, can_thiet::numeric, phu_hop::numeric, kha_thi::numeric, kha_nang_do::numeric from delphi_responses
       except
       select ma_chuyen_gia, vong, ma_tieu_chi, can_thiet, phu_hop, kha_thi, kha_nang_do from jsonb_to_recordset(p_phieu)
         as x(ma_chuyen_gia text, vong numeric, ma_tieu_chi text, can_thiet numeric, phu_hop numeric, kha_thi numeric, kha_nang_do numeric)) then
    raise exception 'Phiếu Delphi đã thay đổi sau khi tính: bấm Tính lại rồi chốt';
  end if;

  if (select array_agg(x->>'ma_tieu_chi' order by x->>'ma_tieu_chi') from jsonb_array_elements(p_rows) x)
     is distinct from (select array_agg(ma_tieu_chi::text order by ma_tieu_chi::text) from delphi_criteria) then
    raise exception 'Danh sách chốt không khớp bộ tiêu chí';
  end if;
  if exists (select 1 from jsonb_array_elements(p_rows) x where coalesce(x->>'trang_thai', '') not in ('giu_lai', 'loai', 'vong_sau', 'khong_dong_thuan', 'du_tru')) then
    raise exception 'Trạng thái không hợp lệ';
  end if;

  update delphi_criteria c
     set trang_thai = x.trang_thai, mdqi = x.mdqi, mqi = x.mqi, qqi = x.qqi, vqi = x.vqi, doi_toi_da = x.doi_toi_da,
         icvi = x.icvi, mqi_kha_thi = x.mqi_kha_thi, ty_le_chua_co_dl = x.ty_le_chua_co_dl
    from jsonb_to_recordset(p_rows) as x(ma_tieu_chi text, trang_thai text, mdqi numeric, mqi numeric, qqi numeric, vqi numeric,
         doi_toi_da smallint, icvi numeric, mqi_kha_thi numeric, ty_le_chua_co_dl numeric)
   where c.ma_tieu_chi = x.ma_tieu_chi;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.commit_kamet(jsonb, jsonb) from public, anon;
grant execute on function public.commit_kamet(jsonb, jsonb) to authenticated;

-- =====================================================================
-- AHP (ahp.html?expert=CGxx&k=<mã bí mật>) dùng CÙNG mã bí mật với Delphi vòng 2 (bảng delphi_expert_tokens).
-- Gỡ các policy anon trên ahp_submissions (trước đây ai biết/đoán mã CG01..CG10 đều đọc/ghi được).
-- Chuyên gia chỉ đi qua 2 hàm SECURITY DEFINER; admin vẫn đọc qua policy "Admin read ahp_submissions".
-- Yêu cầu đã chạy sql/delphi_round2_20261212.sql. Chạy lại an toàn.
-- =====================================================================
drop policy if exists "Expert insert own ahp" on public.ahp_submissions;
drop policy if exists "Expert update own ahp" on public.ahp_submissions;
drop policy if exists "Expert read own ahp_submissions" on public.ahp_submissions;

create or replace function public.ahp_context(p_expert text, p_token text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp stable as $$
declare e text := public._delphi_auth(p_expert, p_token);
begin
  return jsonb_build_object(
    'ho_ten', (select ho_ten from delphi_experts where ma_chuyen_gia = e),
    'criteria', coalesce((select jsonb_agg(jsonb_build_object('ma_tieu_chi', ma_tieu_chi, 'ten_tieu_chi', ten_tieu_chi, 'nhom', nhom, 'thu_tu', thu_tu) order by thu_tu)
                          from delphi_criteria where trang_thai = 'giu_lai'), '[]'::jsonb),
    'submissions', coalesce((select jsonb_agg(jsonb_build_object('ma_tran_key', ma_tran_key, 'items', items, 'matrix', matrix, 'weights', weights, 'lambda_max', lambda_max, 'ci', ci, 'cr', cr))
                             from ahp_submissions where ma_chuyen_gia = e), '[]'::jsonb));
end $$;
revoke all on function public.ahp_context(text, text) from public;
grant execute on function public.ahp_context(text, text) to anon, authenticated;

create or replace function public.ahp_submit(p_expert text, p_token text, p_rows jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare e text := public._delphi_auth(p_expert, p_token); r jsonb; k text; got text[]; want text[]; n int := 0;
begin
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 8 then
    raise exception 'Dữ liệu không hợp lệ';
  end if;
  perform 1 from delphi_criteria where trang_thai = 'giu_lai' for share;
  for r in select * from jsonb_array_elements(p_rows) loop
    k := r->>'ma_tran_key';
    if k is null or k not in ('GROUP','KN','HQ','DBP') then raise exception 'Khóa ma trận không hợp lệ'; end if;
    if jsonb_typeof(r->'items') is distinct from 'array' or jsonb_typeof(r->'matrix') is distinct from 'array'
       or jsonb_typeof(r->'weights') is distinct from 'array' then raise exception 'Dữ liệu ma trận không hợp lệ'; end if;
    select coalesce(array_agg(x->>'ma_tieu_chi' order by x->>'ma_tieu_chi'), '{}') into got from jsonb_array_elements(r->'items') x;
    if k = 'GROUP' then
      select coalesce(array_agg(distinct nhom order by nhom), '{}') into want from delphi_criteria where trang_thai = 'giu_lai';
    else
      select coalesce(array_agg(ma_tieu_chi order by ma_tieu_chi), '{}') into want from delphi_criteria where trang_thai = 'giu_lai' and nhom = k;
    end if;
    if got is distinct from want or coalesce(array_length(want, 1), 0) < 2 then
      raise exception 'Tập tiêu chí của ma trận % không khớp bộ tiêu chí hiện tại', k;
    end if;
    if jsonb_array_length(r->'matrix') <> array_length(want, 1) or jsonb_array_length(r->'weights') <> array_length(want, 1) then
      raise exception 'Kích thước ma trận % không khớp', k;
    end if;
    insert into ahp_submissions (ma_chuyen_gia, ma_tran_key, items, matrix, weights, lambda_max, ci, cr, thoi_gian)
    values (e, k, r->'items', r->'matrix', r->'weights', (r->>'lambda_max')::numeric, (r->>'ci')::numeric, (r->>'cr')::numeric, now())
    on conflict (ma_chuyen_gia, ma_tran_key) do update
      set items = excluded.items, matrix = excluded.matrix, weights = excluded.weights,
          lambda_max = excluded.lambda_max, ci = excluded.ci, cr = excluded.cr, thoi_gian = now();
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function public.ahp_submit(text, text, jsonb) from public;
grant execute on function public.ahp_submit(text, text, jsonb) to anon, authenticated;

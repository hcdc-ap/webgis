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
do $t$
declare tok text; ctx jsonb; kn text[]; rows jsonb; n int; ok boolean;
begin
  update delphi_experts set active = true where ma_chuyen_gia = 'CG01';
  insert into delphi_expert_tokens (ma_chuyen_gia) values ('CG01') on conflict do nothing;
  select token into tok from delphi_expert_tokens where ma_chuyen_gia = 'CG01';
  set local role anon;
  ctx := ahp_context('CG01', tok);
  assert jsonb_array_length(ctx->'criteria') >= 2, 'context criteria';
  begin perform ahp_context('CG01', 'sai-sai-sai-sai-sai-sai'); assert false, 'wrong token accepted'; exception when others then assert sqlerrm like 'Liên kết%', sqlerrm; end;
  begin perform ahp_context('CG02', tok); assert false, 'other code accepted'; exception when others then assert sqlerrm like 'Liên kết%', sqlerrm; end;
  select array_agg(x->>'ma_tieu_chi' order by x->>'ma_tieu_chi') into kn from jsonb_array_elements(ctx->'criteria') x where x->>'nhom'='KN';
  rows := jsonb_build_array(jsonb_build_object('ma_tran_key','KN','items',(select jsonb_agg(jsonb_build_object('ma_tieu_chi',c,'nhom','KN')) from unnest(kn) c),
     'matrix',(select jsonb_agg((select jsonb_agg(1) from unnest(kn))) from unnest(kn)),'weights',(select jsonb_agg(1.0/array_length(kn,1)) from unnest(kn)),'lambda_max',5,'ci',0,'cr',0));
  assert ahp_submit('CG01', tok, rows) = 1, 'submit';
  assert ahp_submit('CG01', tok, rows) = 1, 'resubmit';
  begin perform ahp_submit('CG01', tok, jsonb_set(rows, '{0,items}', '[{"ma_tieu_chi":"KN01"},{"ma_tieu_chi":"ZZ"}]')); assert false, 'bad items'; exception when others then assert sqlerrm like 'Tập tiêu chí%', sqlerrm; end;
  begin perform ahp_submit('CG01', tok, '[{"ma_tran_key":"XX"}]'); assert false, 'bad key'; exception when others then assert sqlerrm like 'Khóa%', sqlerrm; end;
  begin perform ahp_submit('CG01', 'x', rows); assert false, 'no token'; exception when others then assert sqlerrm like 'Liên kết%', sqlerrm; end;
  assert jsonb_array_length(ahp_context('CG01', tok)->'submissions') = 1, 'one row after resubmit';
  -- trực tiếp: anon không đọc/ghi được ahp_submissions
  assert (select count(*) from ahp_submissions) = 0, 'anon read';
  begin insert into ahp_submissions (ma_chuyen_gia, ma_tran_key, items, matrix, weights) values ('CG01','KN','[]','[]','[]'); assert false, 'anon insert'; exception when others then assert sqlerrm not like 'anon insert', sqlerrm; end;
  reset role;
  raise notice 'AHP_TOKEN_TEST_ALL_OK';
end $t$;
rollback;

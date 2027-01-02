-- =====================================================================
-- SPEC-036 giai đoạn A: nhóm chuyên gia; thống kê vòng 1 cho cả ba phương diện; chưa chốt danh sách AHP thì chưa mở AHP.
-- Chạy lại an toàn, không xóa dữ liệu. Áp TRƯỚC khi đưa web lên (pipeline.js đọc hai cột mới).
-- Sau tệp này PHẢI chạy lại sql/boc_ham_definer_20261231.sql (SPEC-030). Quay lui: sql/de_cuong_a_20270102_quay_lui.sql
-- =====================================================================
begin;
set local lock_timeout = '5s';
alter table public.delphi_experts add column if not exists nhom_chuyen_gia text
  constraint delphi_experts_nhom_chuyen_gia_check check (nhom_chuyen_gia in ('cap_nuoc', 'y_te', 'doc_lap'));
-- Ba cột này do RPC chốt danh sách ở giai đoạn B ghi
alter table public.research_datasets add column if not exists danh_sach_ahp jsonb, add column if not exists chot_ahp_luc timestamptz, add column if not exists chot_ahp_boi text;

create or replace function public._ahp_da_chot() returns boolean language sql stable set search_path = public, pg_temp as
$$ select exists (select 1 from research_datasets where loai = 'chinh' and chot_ahp_luc is not null) $$;
revoke all on function public._ahp_da_chot() from public, anon, authenticated;

create or replace function public.delphi_r2_context(p_expert text, p_token text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp stable as $$
declare e text := _delphi_auth(p_expert, p_token);
begin
  return jsonb_build_object('ma_chuyen_gia', e, 'criteria', coalesce((
    select jsonb_agg(jsonb_build_object(
      'ma_tieu_chi', c.ma_tieu_chi, 'ten_tieu_chi', c.ten_tieu_chi, 'nhom', c.nhom, 'thu_tu', c.thu_tu,
      'stats1', (select jsonb_build_object('n', max(k.n) filter (where k.pd = 'can_thiet'), 'mqi', max(k.mqi) filter (where k.pd = 'can_thiet'),
                   'mdqi', max(k.mdqi) filter (where k.pd = 'can_thiet'), 'qqi', max(k.qqi) filter (where k.pd = 'can_thiet'))
                   || jsonb_object_agg(k.pd, jsonb_build_object('mqi', k.mqi, 'mdqi', k.mdqi, 'qqi', k.qqi)) filter (where k.pd <> 'can_thiet')
                 from (select d.pd, count(d.v) as n, round(avg(d.v)::numeric, 3) as mqi, percentile_cont(0.5) within group (order by d.v) as mdqi,
                         (percentile_cont(0.75) within group (order by d.v) - percentile_cont(0.25) within group (order by d.v)) / 2 as qqi
                       from delphi_responses r cross join lateral (values ('can_thiet', r.can_thiet), ('phu_hop', r.phu_hop), ('kha_thi', r.kha_thi)) d(pd, v)
                       where r.vong = 1 and r.ma_tieu_chi = c.ma_tieu_chi group by d.pd) k),
      'v1', (select jsonb_build_object('can_thiet', r.can_thiet, 'phu_hop', r.phu_hop, 'kha_thi', r.kha_thi, 'kha_nang_do', r.kha_nang_do)
             from delphi_responses r where r.ma_chuyen_gia = e and r.vong = 1 and r.ma_tieu_chi = c.ma_tieu_chi),
      'v2', (select jsonb_build_object('can_thiet', r.can_thiet, 'phu_hop', r.phu_hop, 'kha_thi', r.kha_thi, 'kha_nang_do', r.kha_nang_do)
             from delphi_responses r where r.ma_chuyen_gia = e and r.vong = 2 and r.ma_tieu_chi = c.ma_tieu_chi)
    ) order by c.thu_tu) from delphi_criteria c where c.trang_thai = 'vong_sau'), '[]'::jsonb));
end $$;

create or replace function public.delphi_kenh_trang_thai(p_khoa text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare gd text; nc int;
begin
  perform _delphi_kenh_auth(p_khoa);
  insert into delphi_expert_tokens (ma_chuyen_gia) select x.ma_chuyen_gia from delphi_experts x on conflict do nothing;
  select count(*) into nc from delphi_criteria;
  gd := case
    when not exists (select 1 from delphi_criteria where trang_thai <> 'ung_vien') then 'vong1'
    when exists (select 1 from delphi_criteria where trang_thai = 'ung_vien') then null
    when exists (select 1 from delphi_criteria where trang_thai = 'vong_sau') then 'vong2'
    when (select count(*) from delphi_criteria where trang_thai = 'giu_lai') < 2 then null
    when (select max(updated_at) from criteria_weights) >= (select max(thoi_gian) from ahp_submissions) then null   -- đã lưu trọng số: hết việc
    when not _ahp_da_chot() then null   -- chưa chốt danh sách tiêu chí vào AHP: chưa gửi thư
    else 'ahp' end;
  return jsonb_build_object('giai_doan', gd,
    'criteria', (select jsonb_agg(jsonb_build_object('ma_tieu_chi', ma_tieu_chi, 'ten_tieu_chi', ten_tieu_chi, 'nhom', nhom, 'thu_tu', thu_tu) order by thu_tu) from delphi_criteria),
    'chuyen_gia', coalesce((select jsonb_agg(jsonb_build_object('ma', y.ma, 'da_nop', y.da_nop, 'token', case when gd <> 'vong1' and not y.da_nop then y.token end) order by y.ma) from (   -- mã bí mật chỉ trả khi cần dựng link
      select x.ma_chuyen_gia as ma, t.token, case gd
        when 'vong1' then (select count(*) from delphi_responses r where r.ma_chuyen_gia = x.ma_chuyen_gia and r.vong = 1) = nc
        when 'vong2' then not exists (select 1 from delphi_criteria c where c.trang_thai = 'vong_sau' and not exists (
               select 1 from delphi_responses r where r.ma_chuyen_gia = x.ma_chuyen_gia and r.vong = 2 and r.ma_tieu_chi = c.ma_tieu_chi))
        else not exists (   -- mọi ma trận bắt buộc đã nộp với đúng bộ tiêu chí hiện tại
          select 1 from (
            select 'GROUP' as khoa, array_agg(distinct nhom order by nhom) as muc from delphi_criteria where trang_thai = 'giu_lai' having count(distinct nhom) >= 2
            union all select nhom, array_agg(ma_tieu_chi order by ma_tieu_chi) from delphi_criteria where trang_thai = 'giu_lai' group by nhom having count(*) >= 2) m
          where not exists (select 1 from ahp_submissions s where s.ma_chuyen_gia = x.ma_chuyen_gia and s.ma_tran_key = m.khoa
            and (select array_agg(i->>'ma_tieu_chi' order by i->>'ma_tieu_chi') from jsonb_array_elements(s.items) i) = m.muc)) end as da_nop
      from delphi_experts x join delphi_expert_tokens t using (ma_chuyen_gia)
      where gd is not null and x.active and (gd = 'vong1' or exists (select 1 from delphi_responses r where r.ma_chuyen_gia = x.ma_chuyen_gia and r.vong = 1))) y), '[]'::jsonb));
end $$;

create or replace function public.ahp_context(p_expert text, p_token text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp stable as $$
declare e text := public._delphi_auth(p_expert, p_token);
begin
  if not _ahp_da_chot() then raise exception 'Bước so sánh cặp chưa mở: nhóm nghiên cứu chưa chốt danh sách tiêu chí'; end if;
  return jsonb_build_object(
    'ho_ten', (select ho_ten from delphi_experts where ma_chuyen_gia = e),
    'criteria', coalesce((select jsonb_agg(jsonb_build_object('ma_tieu_chi', ma_tieu_chi, 'ten_tieu_chi', ten_tieu_chi, 'nhom', nhom, 'thu_tu', thu_tu) order by thu_tu)
                          from delphi_criteria where trang_thai = 'giu_lai'), '[]'::jsonb),
    'submissions', coalesce((select jsonb_agg(jsonb_build_object('ma_tran_key', ma_tran_key, 'items', items, 'matrix', matrix, 'weights', weights, 'lambda_max', lambda_max, 'ci', ci, 'cr', cr))
                             from ahp_submissions where ma_chuyen_gia = e), '[]'::jsonb));
end $$;

create or replace function public.ahp_submit(p_expert text, p_token text, p_rows jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare e text := public._delphi_auth(p_expert, p_token); r jsonb; k text; got text[]; want text[]; n int := 0;
begin
  if not _ahp_da_chot() then raise exception 'Bước so sánh cặp chưa mở: nhóm nghiên cứu chưa chốt danh sách tiêu chí'; end if;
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
revoke all on function public.delphi_r2_context(text, text), public.delphi_kenh_trang_thai(text), public.ahp_context(text, text), public.ahp_submit(text, text, jsonb) from public;
grant execute on function public.delphi_r2_context(text, text), public.delphi_kenh_trang_thai(text), public.ahp_context(text, text), public.ahp_submit(text, text, jsonb) to anon, authenticated;
commit;

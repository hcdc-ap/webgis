-- SPEC-036 giai đoạn B: QUAY LUI de_cuong_b_20270102.sql, trả 6 hàm về bản giai đoạn A, bỏ RPC chốt danh sách. Giữ cột lan_nop và danh sách đã chốt.
-- Sau tệp này PHẢI chạy lại sql/boc_ham_definer_20261231.sql (SPEC-030).
begin;
set local lock_timeout = '5s';
do $$ begin if exists (select 1 from public.ahp_submissions where lan_nop = 2) then
  raise exception 'Đã có phiếu AHP lần 2: bản cũ chỉ giữ được một phiếu mỗi ma trận. Quyết định cách giữ dữ liệu trước khi quay lui'; end if; end $$;
alter table public.ahp_submissions drop constraint if exists uq_ahp, add constraint uq_ahp unique (ma_chuyen_gia, ma_tran_key);
drop function if exists public.research_chot_danh_sach_ahp(text, jsonb, timestamptz);
create or replace function public._ahp_da_chot() returns boolean language sql stable set search_path = public, pg_temp as
$$ select exists (select 1 from research_datasets where loai = 'chinh' and chot_ahp_luc is not null) $$;
revoke all on function public._ahp_da_chot() from public, anon, authenticated;

create or replace function public.validate_ahp_submission()
returns trigger language plpgsql set search_path = public, pg_temp as $$
declare
  n int; i int; j int; v numeric; vt numeric; s numeric; lam numeric := 0; ci numeric; ri numeric; cr numeric;
  ris numeric[] := array[0,0,0.58,0.9,1.12,1.24,1.32,1.41,1.45,1.49,1.51];
  cs numeric[] := '{}'; w numeric[] := '{}';
begin
  if jsonb_typeof(new.matrix) <> 'array' or jsonb_typeof(new.items) <> 'array' then
    raise exception 'AHP: matrix/items phai la mang';
  end if;
  n := jsonb_array_length(new.matrix);
  if n < 2 or n > 15 or n <> jsonb_array_length(new.items) then
    raise exception 'AHP: ma tran khong khop so tieu chi (n=%)', n;
  end if;
  -- mỗi item phải là object có ma_tieu_chi không rỗng, không trùng
  if exists (
    select 1 from jsonb_array_elements(new.items) e
    where jsonb_typeof(e) <> 'object' or coalesce(e->>'ma_tieu_chi','') = ''
  ) or (
    select count(distinct e->>'ma_tieu_chi') from jsonb_array_elements(new.items) e
  ) <> n then
    raise exception 'AHP: items thieu/trung ma_tieu_chi';
  end if;
  for i in 0..n-1 loop
    if jsonb_array_length(new.matrix->i) <> n then raise exception 'AHP: ma tran khong vuong'; end if;
    cs[i+1] := 0;
  end loop;
  for i in 0..n-1 loop
    for j in 0..n-1 loop
      v := (new.matrix->i->>j)::numeric;
      vt := (new.matrix->j->>i)::numeric;
      if v is null or vt is null or v < (1.0/9 - 1e-6) or v > 9 + 1e-6 then
        raise exception 'AHP: gia tri ngoai thang Saaty tai (%,%)', i, j;
      end if;
      if i = j and abs(v - 1) > 1e-9 then raise exception 'AHP: duong cheo phai bang 1'; end if;
      if abs(v * vt - 1) > 1e-6 then raise exception 'AHP: khong nghich dao tai (%,%)', i, j; end if;
      cs[j+1] := cs[j+1] + v;
    end loop;
  end loop;
  for i in 0..n-1 loop
    s := 0;
    for j in 0..n-1 loop s := s + (new.matrix->i->>j)::numeric / cs[j+1]; end loop;
    w[i+1] := s / n;
  end loop;
  for i in 0..n-1 loop
    s := 0;
    for j in 0..n-1 loop s := s + (new.matrix->i->>j)::numeric * w[j+1]; end loop;
    lam := lam + s / w[i+1];
  end loop;
  lam := lam / n;
  ci := (lam - n) / (n - 1);
  ri := case when n <= 2 then 0 else ris[least(n, 11)] end;
  cr := case when ri = 0 then 0 else ci / ri end;
  if cr > 0.1 + 1e-9 then
    raise exception 'AHP: CR=% vuot nguong 0,10', round(cr, 4);
  end if;
  new.weights := to_jsonb(w);
  new.lambda_max := lam; new.ci := ci; new.cr := cr;
  return new;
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

create or replace function public.research_tinh_tieu_chi(p_dataset text, p_nguong_ap_luc_m numeric default null, p_ban_kinh_o_nhiem_m numeric default null)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare d research_datasets; kq jsonb; co_lop boolean;
begin
  perform _research_admin();
  d := _research_mo(p_dataset);
  update research_datasets set nguong_ap_luc_m = p_nguong_ap_luc_m where id = p_dataset; d.nguong_ap_luc_m := p_nguong_ap_luc_m;   -- null = chưa có ngưỡng
  if p_ban_kinh_o_nhiem_m is not null then update research_datasets set ban_kinh_o_nhiem_m = p_ban_kinh_o_nhiem_m where id = p_dataset; d.ban_kinh_o_nhiem_m := p_ban_kinh_o_nhiem_m; end if;
  -- XR08: còn vùng chưa rà, hoặc chưa có khu công nghiệp nào được dùng, thì để trống chứ không ghi 0
  co_lop := exists (select 1 from research_lop_nguon where loai = 'khu_cong_nghiep' and trang_thai = 'dung') and not exists (select 1 from research_lop_nguon where trang_thai = 'cho_duyet');
  create temp table _nguon on commit drop as select ST_Transform(geom, 32648) g from research_lop_nguon where trang_thai = 'dung' and co_lop;
  create temp table _xa on commit drop as
    select f->'properties'->>'maXa' ma, max((f->'properties'->>'danSo')::numeric) ds, max((f->'properties'->>'dienTich')::numeric) dt,
           ST_Transform(ST_UnaryUnion(ST_Collect(ST_MakeValid(ST_SetSRID(ST_GeomFromGeoJSON(f->'geometry'), 4326)))), 32648) g
    from settings s, jsonb_array_elements(s.geojson->'features') f where s.name = 'HCM_Boundaries' group by 1;
  create temp table _p on commit drop as
    select diem_id, ST_Transform(ST_SetSRID(ST_MakePoint(lng::float8, lat::float8), 4326), 32648) g from research_points where dataset_id = p_dataset;
  -- vị trí ngoại kiểm trong 12 tháng trước kỳ xét
  create temp table _truoc on commit drop as
    select distinct ST_Transform(ST_SetSRID(ST_MakePoint(round(lng::numeric, 5)::float8, round(lat::numeric, 5)::float8), 4326), 32648) g
    from water_reports where status = 'approved' and sampling_date >= d.ky_xet_tu - interval '12 months' and sampling_date < d.ky_xet_tu
      and lat between 8 and 12 and lng between 105 and 108;
  if not exists (select 1 from _xa) then raise exception 'Thiếu lớp ranh giới phường/xã'; end if;
  if not exists (select 1 from _truoc) then raise exception 'Không có vị trí ngoại kiểm nào trong 12 tháng trước kỳ xét'; end if;
  if not exists (select 1 from risk_locations where type in ('school', 'hospital', 'clinic', 'doctors')) then raise exception 'Thiếu lớp trường học, cơ sở y tế: không tính HQ02 thành 0'; end if;
  create index on _truoc using gist (g);
  create temp table _xa_co on commit drop as select x.ma from _xa x where exists (select 1 from _truoc t where ST_Intersects(x.g, t.g));

  update research_points r set
    ma_xa = x.ma, mat_do_dan_cu = x.ds / nullif(x.dt, 0), giap_ranh = ST_DWithin(ST_Boundary(x.g), p.g, 200),
    vung_mu = case when x.ma is not null then x.ma not in (select ma from _xa_co) end,
    khoang_cach_diem = (select ST_Distance(t.g, p.g) from _truoc t where ST_Distance(t.g, p.g) > 1.5 order by t.g <-> p.g limit 1),   -- "điểm khác": bỏ chính vị trí đó (1,5 m = sai số làm tròn tọa độ 5 chữ số)
    gan_co_so_nhay_cam = exists (select 1 from risk_locations l where l.type in ('school', 'hospital', 'clinic', 'doctors')
      and ST_DWithin(ST_Transform(l.geom, 32648), p.g, 300)),
    kc_nhay_cam_m = (select min(ST_Distance(ST_Transform(l.geom, 32648), p.g)) from risk_locations l where l.type in ('school', 'hospital', 'clinic', 'doctors')),
    kc_o_nhiem_m = k.kc, gan_o_nhiem = k.kc <= d.ban_kinh_o_nhiem_m,
    ap_luc_yeu = r.ap_luc_m < d.nguong_ap_luc_m, can_tinh_lai = false, cap_nhat = now()
  from _p p left join lateral (select * from _xa where ST_Intersects(_xa.g, p.g) order by ma limit 1) x on true
    left join lateral (select min(ST_Distance(n.g, p.g)) kc from _nguon n) k on true
  where r.dataset_id = p_dataset and r.diem_id = p.diem_id;

  select jsonb_build_object('n', count(*), 'ngoai_ranh_gioi', count(*) filter (where ma_xa is null), 'giap_ranh', count(*) filter (where giap_ranh),
    'BP01', count(*) filter (where vung_mu), 'HQ02', count(*) filter (where gan_co_so_nhay_cam), 'XR08', case when co_lop then count(*) filter (where gan_o_nhiem) end, 'ban_kinh_o_nhiem_m', d.ban_kinh_o_nhiem_m, 'vi_tri_12_thang_truoc', (select count(*) from _truoc)) into kq
  from research_points where dataset_id = p_dataset;
  drop table _xa, _p, _truoc, _xa_co, _nguon;
  return kq;
end $$;
revoke all on function public.delphi_kenh_trang_thai(text), public.ahp_context(text, text), public.ahp_submit(text, text, jsonb) from public;
grant execute on function public.delphi_kenh_trang_thai(text), public.ahp_context(text, text), public.ahp_submit(text, text, jsonb) to anon, authenticated;
revoke all on function public.research_tinh_tieu_chi(text, numeric, numeric) from public, anon;
grant execute on function public.research_tinh_tieu_chi(text, numeric, numeric) to authenticated;
commit;

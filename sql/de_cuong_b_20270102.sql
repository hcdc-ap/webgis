-- =====================================================================
-- SPEC-036 giai đoạn B: BP01, BP02 chỉ tính mẫu ngoại kiểm; chốt danh sách tiêu chí vào AHP; AHP nộp tối đa 2 lần, ghi cả CR > 0,10.
-- Áp SAU de_cuong_a_20270102.sql, TRƯỚC khi đưa web lên. Chạy lại an toàn, không xóa dữ liệu.
-- Sau tệp này PHẢI chạy lại sql/boc_ham_definer_20261231.sql (SPEC-030). Quay lui: sql/de_cuong_b_20270102_quay_lui.sql
-- =====================================================================
begin;
set local lock_timeout = '5s';
alter table public.ahp_submissions add column if not exists lan_nop integer not null default 1;
alter table public.ahp_submissions drop constraint if exists ahp_submissions_lan_nop_check, add constraint ahp_submissions_lan_nop_check check (lan_nop in (1, 2));
alter table public.ahp_submissions drop constraint if exists uq_ahp, add constraint uq_ahp unique (ma_chuyen_gia, ma_tran_key, lan_nop);

-- Danh sách đã chốt phải đúng bằng các tiêu chí đang giữ: chốt lại KAMET làm tiêu chí đổi thì cổng tự đóng
create or replace function public._ahp_da_chot() returns boolean language sql stable set search_path = public, pg_temp as
$$ select exists (select 1 from research_datasets d where d.loai = 'chinh' and d.chot_ahp_luc is not null
     and (select array_agg(x->>'ma' order by x->>'ma') from jsonb_array_elements(d.danh_sach_ahp->'tieu_chi') x where (x->>'giu')::boolean)
       = (select array_agg(ma_tieu_chi::text order by ma_tieu_chi::text) from delphi_criteria where trang_thai = 'giu_lai')) $$;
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
  -- CR > 0,10 vẫn ghi (SPEC-036): cần biết số chuyên gia phải xem lại; bước tổng hợp loại ma trận không đạt
  new.weights := to_jsonb(w);
  new.lambda_max := lam; new.ci := ci; new.cr := cr;
  return new;
end $$;

create or replace function public.ahp_context(p_expert text, p_token text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp stable as $$
declare e text := public._delphi_auth(p_expert, p_token);
begin
  if not _ahp_da_chot() then raise exception 'Bước so sánh cặp chưa mở: nhóm nghiên cứu chưa chốt danh sách tiêu chí'; end if;
  if (select count(distinct vong) from delphi_responses where ma_chuyen_gia = e) < 2 then raise exception 'Bước so sánh cặp dành cho chuyên gia đã trả lời đủ hai vòng Delphi'; end if;
  return jsonb_build_object(
    'ho_ten', (select ho_ten from delphi_experts where ma_chuyen_gia = e),
    'criteria', coalesce((select jsonb_agg(jsonb_build_object('ma_tieu_chi', ma_tieu_chi, 'ten_tieu_chi', ten_tieu_chi, 'nhom', nhom, 'thu_tu', thu_tu) order by thu_tu)
                          from delphi_criteria where trang_thai = 'giu_lai'), '[]'::jsonb),
    'submissions', coalesce((select jsonb_agg(jsonb_build_object('ma_tran_key', ma_tran_key, 'items', items, 'matrix', matrix, 'cr', cr, 'lan_nop', lan_nop) order by ma_tran_key, lan_nop)
                             from ahp_submissions where ma_chuyen_gia = e), '[]'::jsonb));
end $$;

create or replace function public.ahp_submit(p_expert text, p_token text, p_rows jsonb)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare e text := public._delphi_auth(p_expert, p_token); r jsonb; k text; got text[]; want text[]; n int := 0; lan int; dat boolean;
begin
  if not _ahp_da_chot() then raise exception 'Bước so sánh cặp chưa mở: nhóm nghiên cứu chưa chốt danh sách tiêu chí'; end if;
  if (select count(distinct vong) from delphi_responses where ma_chuyen_gia = e) < 2 then raise exception 'Bước so sánh cặp dành cho chuyên gia đã trả lời đủ hai vòng Delphi'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 or jsonb_array_length(p_rows) > 8 then
    raise exception 'Dữ liệu không hợp lệ';
  end if;
  if (select count(distinct x->>'ma_tran_key') from jsonb_array_elements(p_rows) x) <> jsonb_array_length(p_rows) then raise exception 'Mỗi ma trận chỉ gửi một lần trong một phiếu'; end if;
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
    -- đề cương 2.3.3: chỉ ma trận CR > 0,10 được xem lại, một lần; cr do trigger tính lại ở máy chủ
    select count(*), coalesce(bool_or(cr <= 0.1 + 1e-9), false) into lan, dat from ahp_submissions where ma_chuyen_gia = e and ma_tran_key = k;
    if (r->>'lan_nop')::int is distinct from lan + 1 then raise exception 'Phần % đã được ghi nhận trước đó. Xin tải lại trang để xem phiếu đang lưu', k; end if;   -- gửi lại do mất phản hồi mạng không được tiêu mất lần xem lại
    if dat then raise exception 'Phần % đã được ghi nhận và đạt yêu cầu, không cần gửi lại', k; end if;
    if lan >= 2 then raise exception 'Phần % đã dùng lần xem lại, không gửi thêm được', k; end if;
    insert into ahp_submissions (ma_chuyen_gia, ma_tran_key, lan_nop, items, matrix, weights, lambda_max, ci, cr, thoi_gian)
    values (e, k, lan + 1, r->'items', r->'matrix', r->'weights', (r->>'lambda_max')::numeric, (r->>'ci')::numeric, (r->>'cr')::numeric, now());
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
          where not exists (select 1 from ahp_submissions s where s.ma_chuyen_gia = x.ma_chuyen_gia and s.ma_tran_key = m.khoa and (s.cr <= 0.1 + 1e-9 or s.lan_nop = 2)   -- CR cao ở lần 1: còn phải xem lại
            and (select array_agg(i->>'ma_tieu_chi' order by i->>'ma_tieu_chi') from jsonb_array_elements(s.items) i) = m.muc)) end as da_nop
      from delphi_experts x join delphi_expert_tokens t using (ma_chuyen_gia)
      where gd is not null and x.active and (gd = 'vong1' or exists (select 1 from delphi_responses r where r.ma_chuyen_gia = x.ma_chuyen_gia and r.vong = 1))
        and (gd <> 'ahp' or exists (select 1 from delphi_responses r where r.ma_chuyen_gia = x.ma_chuyen_gia and r.vong = 2))) y), '[]'::jsonb));
end $$;

-- p_ket_qua = ScoringCore.chonTieuChi (quy tắc chọn chỉ nằm ở lõi); ở đây kiểm tính nhất quán rồi ghi. Trả số tiêu chí vào AHP.
create or replace function public.research_chot_danh_sach_ahp(p_dataset text, p_ket_qua jsonb, p_cap_nhat timestamptz)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare u text; d research_datasets; xet text[]; gui text[]; giu text[]; cu text[];
begin
  u := _research_admin();
  d := _research_mo(p_dataset);
  if d.loai <> 'chinh' then raise exception 'Chỉ chốt danh sách AHP trên bộ dữ liệu chính'; end if;
  if jsonb_typeof(p_ket_qua->'tieu_chi') is distinct from 'array' then raise exception 'Dữ liệu chốt không hợp lệ'; end if;
  -- cùng thứ tự khóa với ahp_submit và commit_kamet: tiêu chí trước, phiếu sau
  lock table delphi_criteria in share row exclusive mode;
  perform 1 from delphi_criteria for update;
  lock table ahp_submissions in share mode;
  if exists (select 1 from delphi_criteria where trang_thai in ('ung_vien', 'vong_sau')) then raise exception 'Chưa chốt xong Delphi vòng 2'; end if;
  if not exists (select 1 from research_points where dataset_id = p_dataset) then raise exception 'Bộ dữ liệu chưa có điểm nào'; end if;
  if exists (select 1 from research_points where dataset_id = p_dataset and can_tinh_lai) then raise exception 'Có điểm mới hoặc vừa đổi tọa độ: tính lại tiêu chí từ bản đồ rồi chốt lại'; end if;
  if exists (select 1 from research_points where dataset_id = p_dataset and muc_dinh_vi is null) then raise exception 'Còn điểm chưa xếp mức định vị (Bảng 2.6)'; end if;
  if (select max(cap_nhat) from research_points where dataset_id = p_dataset) is distinct from p_cap_nhat then raise exception 'Dữ liệu điểm đã thay đổi sau khi xem: mở lại danh sách rồi chốt'; end if;
  select array_agg(x->>'ma' order by x->>'ma') into cu from jsonb_array_elements(d.danh_sach_ahp->'tieu_chi') x where (x->>'giu')::boolean;
  -- danh sách cũ còn hiệu lực thì xét lại từ đúng danh sách ban đầu, gồm cả tiêu chí đã bỏ ở bước này
  if d.chot_ahp_luc is not null and cu = (select array_agg(ma_tieu_chi::text order by ma_tieu_chi::text) from delphi_criteria where trang_thai = 'giu_lai') then select array_agg(x->>'ma' order by x->>'ma') into xet from jsonb_array_elements(d.danh_sach_ahp->'tieu_chi') x;
  else select array_agg(ma_tieu_chi::text order by ma_tieu_chi::text) into xet from delphi_criteria where trang_thai = 'giu_lai'; end if;
  select array_agg(x->>'ma' order by x->>'ma'), array_agg(x->>'ma' order by x->>'ma') filter (where (x->>'giu')::boolean) into gui, giu from jsonb_array_elements(p_ket_qua->'tieu_chi') x;
  if gui is distinct from xet then raise exception 'Danh sách chốt không khớp các tiêu chí được giữ sau Delphi'; end if;
  if coalesce(cardinality(giu), 0) < 2 then raise exception 'Cần ít nhất 2 tiêu chí vào AHP'; end if;
  if exists (select 1 from jsonb_array_elements(p_ket_qua->'tieu_chi') x where jsonb_typeof(x->'giu') is distinct from 'boolean' or (not (x->>'giu')::boolean and length(trim(coalesce(x->>'ly_do', ''))) < 5)) then raise exception 'Tiêu chí bị bỏ phải có lý do'; end if;
  if exists (select 1 from delphi_criteria where ma_tieu_chi = any (giu) group by nhom having count(*) > 7) then raise exception 'Mỗi nhóm tối đa 7 tiêu chí vào AHP'; end if;
  if exists (select 1 from ahp_submissions) and giu is distinct from cu then raise exception 'Đã có phiếu AHP theo danh sách trước: không đổi danh sách được nữa'; end if;
  update delphi_criteria set trang_thai = case when ma_tieu_chi = any (giu) then 'giu_lai' else 'du_tru' end where ma_tieu_chi = any (xet);
  update research_datasets set danh_sach_ahp = p_ket_qua, chot_ahp_luc = now(), chot_ahp_boi = u where id = p_dataset;
  return cardinality(giu);
end $$;
revoke all on function public.research_chot_danh_sach_ahp(text, jsonb, timestamptz) from public, anon;
grant execute on function public.research_chot_danh_sach_ahp(text, jsonb, timestamptz) to authenticated;

create or replace function public.research_tinh_tieu_chi(p_dataset text, p_nguong_ap_luc_m numeric default null, p_ban_kinh_o_nhiem_m numeric default null)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare d research_datasets; kq jsonb; co_lop boolean; co_truoc boolean; so jsonb;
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
  -- vị trí lấy mẫu trong 12 tháng trước kỳ xét; nội kiểm/ngoại kiểm theo đơn vị lấy mẫu (xabinhmy: mã gõ sai đã biết của xabinhm)
  create temp table _mau on commit drop as
    select m.lat, m.lng, (select lower(trim(u.mode)) from units u where lower(trim(u.maphuong)) = case m.ma when 'xabinhmy' then 'xabinhm' else m.ma end limit 1) che_do
    from (select lat, lng, lower(trim(maphuong_temp)) ma from water_reports where status = 'approved' and sampling_date >= d.ky_xet_tu - interval '12 months' and sampling_date < d.ky_xet_tu
      and lat between 8 and 12 and lng between 105 and 108) m;
  select jsonb_build_object('mau_ngoai_kiem', count(*) filter (where che_do = 'ngoaikiem'), 'mau_noi_kiem', count(*) filter (where che_do = 'noikiem'),
    'mau_khong_ro', count(*) filter (where che_do is null or che_do not in ('ngoaikiem', 'noikiem'))) into so from _mau;
  create temp table _truoc on commit drop as
    select distinct ST_Transform(ST_SetSRID(ST_MakePoint(round(lng::numeric, 5)::float8, round(lat::numeric, 5)::float8), 4326), 32648) g from _mau where che_do = 'ngoaikiem';
  co_truoc := exists (select 1 from _truoc);   -- không có mẫu ngoại kiểm nào thì BP01, BP02 để trống, không phải "mọi nơi là vùng mù"
  if not exists (select 1 from _xa) then raise exception 'Thiếu lớp ranh giới phường/xã'; end if;
  if not exists (select 1 from risk_locations where type in ('school', 'hospital', 'clinic', 'doctors')) then raise exception 'Thiếu lớp trường học, cơ sở y tế: không tính HQ02 thành 0'; end if;
  create index on _truoc using gist (g);
  create temp table _xa_co on commit drop as select x.ma from _xa x where exists (select 1 from _truoc t where ST_Intersects(x.g, t.g));

  update research_points r set
    ma_xa = x.ma, mat_do_dan_cu = x.ds / nullif(x.dt, 0), giap_ranh = ST_DWithin(ST_Boundary(x.g), p.g, 200),
    vung_mu = case when x.ma is not null and co_truoc then x.ma not in (select ma from _xa_co) end,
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
    'BP01', count(*) filter (where vung_mu), 'HQ02', count(*) filter (where gan_co_so_nhay_cam), 'XR08', case when co_lop then count(*) filter (where gan_o_nhiem) end, 'ban_kinh_o_nhiem_m', d.ban_kinh_o_nhiem_m, 'vi_tri_12_thang_truoc', (select count(*) from _truoc)) || so into kq
  from research_points where dataset_id = p_dataset;
  drop table _xa, _p, _mau, _truoc, _xa_co, _nguon;
  return kq;
end $$;
revoke all on function public.delphi_kenh_trang_thai(text), public.ahp_context(text, text), public.ahp_submit(text, text, jsonb) from public;
grant execute on function public.delphi_kenh_trang_thai(text), public.ahp_context(text, text), public.ahp_submit(text, text, jsonb) to anon, authenticated;
revoke all on function public.research_tinh_tieu_chi(text, numeric, numeric) from public, anon;
grant execute on function public.research_tinh_tieu_chi(text, numeric, numeric) to authenticated;
commit;

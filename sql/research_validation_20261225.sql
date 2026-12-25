-- =====================================================================
-- SPEC-018 đợt 3 (mục 4.8, 4.9): XR08 từ lớp ranh công khai; mở kết cục sau khi khóa. Chạy SAU research_protocol_20261225.sql.
-- Idempotent. Không sửa dữ liệu có sẵn; không đọc kết cục ngoài hàm research_open_outcome.
-- =====================================================================
create table if not exists public.research_lop_nguon (
  id text primary key check (id ~ '^(way|relation)/[0-9]+$'),
  loai text not null check (loai in ('khu_cong_nghiep', 'bai_chon_lap', 'nghia_trang')),
  ten text check (length(ten) <= 200),
  nguon text not null default '© OpenStreetMap contributors, ODbL',
  ngay_lay date not null,
  trang_thai text not null default 'cho_duyet' check (trang_thai in ('cho_duyet', 'dung', 'loai')),
  nguoi_duyet text, duyet_luc timestamptz,
  geom geometry(MultiPolygon, 4326) not null check (ST_IsValid(geom) and not ST_IsEmpty(geom))
);
alter table public.research_lop_nguon enable row level security;
revoke all on public.research_lop_nguon from public, anon, authenticated;
grant select on public.research_lop_nguon to authenticated;
drop policy if exists "Admin read research_lop_nguon" on public.research_lop_nguon;
create policy "Admin read research_lop_nguon" on public.research_lop_nguon for select using ((select role from public.profiles where id = auth.uid())::text = 'admin');

alter table public.research_points add column if not exists kc_o_nhiem_m numeric check (kc_o_nhiem_m >= 0), add column if not exists kc_nhay_cam_m numeric check (kc_nhay_cam_m >= 0);
-- nhóm A theo QCVN 01-1:2024/BYT, nhóm nghiên cứu xác nhận; null = chưa có danh mục thì không chạy phân tích "đủ nhóm A"
alter table public.research_datasets add column if not exists ban_kinh_o_nhiem_m numeric not null default 500 check (ban_kinh_o_nhiem_m between 50 and 5000), add column if not exists thong_so_nhom_a text[];
-- 10 thông số nhóm A của QCVN 01-1:2024/BYT, chủ dự án xác nhận 25/12/2026
update public.research_datasets set thong_so_nhom_a = '{coli_tong,ecoli,mau,muivi,ph,do_duc,asen,clo_du,pec,amoni}' where id = 'nk2026' and thong_so_nhom_a is null;

-- Đổi số tham số: bỏ chữ ký cũ, nếu không PostgREST không chọn được hàm.
drop function if exists public.research_tinh_tieu_chi(text, numeric);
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

-- Danh sách vùng để nhóm rà với danh mục chính thức; so_diem = số điểm nghiên cứu trong 1.000 m.
create or replace function public.research_lop_xem(p_dataset text)
returns table (id text, loai text, ten text, trang_thai text, lat numeric, lng numeric, dien_tich_ha numeric, so_diem bigint)
language plpgsql security definer set search_path = public, extensions, pg_temp as $$
begin
  perform _research_admin();
  return query
    with p as (select ST_Transform(ST_SetSRID(ST_MakePoint(q.lng::float8, q.lat::float8), 4326), 32648) g from research_points q where q.dataset_id = p_dataset)
    select n.id, n.loai, n.ten, n.trang_thai, round(ST_Y(ST_PointOnSurface(n.geom))::numeric, 5), round(ST_X(ST_PointOnSurface(n.geom))::numeric, 5),
      round((ST_Area(ST_Transform(n.geom, 32648)) / 10000)::numeric, 1), (select count(*) from p where ST_DWithin(p.g, ST_Transform(n.geom, 32648), 1000))
    from research_lop_nguon n order by 2, 8 desc, 3 nulls last, 1;
end $$;

create or replace function public.research_lop_duyet(p_ids text[], p_trang_thai text)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare u text; n int;
begin
  u := _research_admin();
  perform 1 from research_datasets order by id for update;   -- chờ lần khóa đang dở, không đổi lớp sau khi đã khóa
  if exists (select 1 from research_locks where huy_luc is null) then raise exception 'Bộ dữ liệu đang khóa'; end if;
  if p_trang_thai is null or p_trang_thai not in ('dung', 'loai', 'cho_duyet') then raise exception 'Trạng thái không hợp lệ'; end if;
  if coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Chưa chọn vùng nào'; end if;
  update research_lop_nguon set trang_thai = p_trang_thai, nguoi_duyet = u, duyet_luc = now() where id = any (p_ids) and trang_thai <> p_trang_thai;
  get diagnostics n = row_count;
  if n > 0 then update research_points set can_tinh_lai = true, cap_nhat = now() where true; end if;   -- mọi bộ dữ liệu đều phải tính lại tiêu chí
  return n;
end $$;

-- ---------------------------------------------------------------------
-- Mở kết cục (mục 4.9). Chỉ khi đang khóa và mọi điểm được chấm theo đúng bản khóa. Không trả địa chỉ, mã mẫu, giá trị xét nghiệm.
-- hl_vs: K = không đạt, Đ = đạt, khác = chưa xác định (null), không coi là đạt.
-- ---------------------------------------------------------------------
create or replace function public.research_open_outcome(p_dataset text, p_lock uuid)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare u text; l research_locks; a text[]; kq jsonb;
begin
  u := _research_admin();
  perform 1 from research_datasets where id = p_dataset for update;
  select * into l from research_locks where dataset_id = p_dataset and huy_luc is null for update;
  if l.id is null then raise exception 'Chưa khóa tiêu chí và trọng số: không được mở kết quả'; end if;
  if l.id is distinct from p_lock then raise exception 'Bản khóa đã thay đổi: tải lại rồi xác nhận lại'; end if;
  if exists (select 1 from research_points where dataset_id = p_dataset and muc_dinh_vi is null) then raise exception 'Còn điểm chưa xếp mức định vị (Bảng 2.6): hủy khóa, xếp mức rồi khóa lại'; end if;
  if exists (select 1 from research_points where dataset_id = p_dataset and lock_id is distinct from l.id) then raise exception 'Có điểm không thuộc bản khóa hiện tại'; end if;
  select thong_so_nhom_a into a from research_datasets where id = p_dataset;
  if exists (select 1 from research_dataset_samples s where dataset_id = p_dataset and (select count(*) from water_reports w where w.sample_code = s.sample_code and w.status = 'approved') <> 1) then
    raise exception 'Có mẫu không khớp đúng một kết quả xét nghiệm đã duyệt'; end if;
  with m as (
    select s.diem_id, s.loai_hinh_gs = 'dinh_ky' dk, s.loai_hinh_gs in ('dinh_ky', 'dot_xuat') gop, case upper(btrim(w.hl_vs)) when 'K' then 1 when 'Đ' then 0 end kd, w.sampling_date ngay, s.sample_code ma,
      case when a is not null then (select bool_and(coalesce(btrim(to_jsonb(w)->>c), '') <> '') from unnest(a) c) end du_a
    from research_dataset_samples s join water_reports w on w.sample_code = s.sample_code and w.status = 'approved' where s.dataset_id = p_dataset
  ), d as (   -- có mẫu K thì không đạt; không có K mà còn mẫu chưa xác định thì chưa xác định
    select diem_id, count(*) filter (where dk) n_mau,
      case when bool_or(kd = 1) filter (where dk) then 1 when bool_and(kd is not null) filter (where dk) then 0 end kd,
      case when bool_or(kd = 1) filter (where gop) then 1 when bool_and(kd is not null) filter (where gop) then 0 end kd_gop,
      (array_agg(kd order by ngay, ma) filter (where dk))[1] kd_dau, bool_or(du_a) filter (where dk) du_a,
      case when bool_or(kd = 1) filter (where dk and du_a) then 1 when bool_and(kd is not null) filter (where dk and du_a) then 0 end kd_a
    from m group by diem_id
  )
  select jsonb_agg(jsonb_build_object('diem_id', diem_id, 'khong_dat', kd, 'khong_dat_gop_dot_xuat', kd_gop, 'khong_dat_mau_dau', kd_dau, 'n_mau', n_mau, 'du_nhom_a', du_a, 'khong_dat_nhom_a', kd_a) order by diem_id) into kq from d;
  if l.outcome_opened_at is null then
    update research_locks set outcome_opened_at = now(), outcome_opened_by = u where id = l.id returning * into l;
  end if;
  return jsonb_build_object('lock_id', l.id, 'sha256', l.sha256, 'mo_luc', l.outcome_opened_at, 'mo_boi', l.outcome_opened_by,
    'bo_sung', exists (select 1 from research_locks where dataset_id = p_dataset and id <> l.id and outcome_opened_at is not null), 'diem', kq);
end $$;

-- ---------- Mức định vị (Bảng 2.6 đề cương, SPEC-018 mục 4.10) ----------
drop function if exists public.research_dinh_vi_xem(text);
create or replace function public.research_dinh_vi_xem(p_dataset text)
returns table (diem_id text, dia_chi text, ten_xa text, lat numeric, lng numeric, muc smallint, can_cu text, nguon text, xac_nhan text, ban_do text, ban_do_mo_ta text)
language plpgsql security definer set search_path = public, pg_temp stable as $$
begin
  perform _research_admin();
  return query select p.diem_id, (select min(w.diachi::text) from research_dataset_samples s join water_reports w on w.sample_code = s.sample_code where s.dataset_id = p.dataset_id and s.diem_id = p.diem_id and w.status = 'approved'),
    p.ma_xa, p.lat, p.lng, p.muc_dinh_vi, p.can_cu_dinh_vi, p.nguon_dinh_vi, p.xac_nhan_dv, b.ket_qua, b.mo_ta
    from research_points p left join research_doi_chieu_ban_do b on b.dataset_id = p.dataset_id and b.diem_id = p.diem_id and abs(b.lat - p.lat) <= 0.000001 and abs(b.lng - p.lng) <= 0.000001
    where p.dataset_id = p_dataset order by p.diem_id;
end $$;

-- Nạp cả tệp trong một giao dịch: một dòng sai thì không ghi gì. Tọa độ trong tệp phải còn trùng CSDL, để mức không gắn nhầm vào vị trí đã đổi.
create or replace function public.research_dinh_vi_nap(p_dataset text, p_dong jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare x text; n int;
begin
  perform _research_admin();
  perform _research_mo(p_dataset);
  if jsonb_typeof(p_dong) is distinct from 'array' or jsonb_array_length(p_dong) not between 1 and 5000 then raise exception 'Tệp phải có từ 1 đến 5.000 dòng đã xếp mức'; end if;
  create temp table _dv on commit drop as select e->>'diem_id' ma, (e->>'lat')::numeric la, (e->>'lng')::numeric ln, (e->>'muc')::int muc, (e->>'muc_cu')::int muc_cu, btrim(e->>'can_cu') cc from jsonb_array_elements(p_dong) e;
  select string_agg(ma, ', ') into x from (select ma from _dv group by ma having count(*) > 1 limit 10) t;
  if x is not null then raise exception 'Mã điểm lặp lại: %', x; end if;
  select string_agg(coalesce(ma, '(trống)'), ', ') into x from (select ma from _dv where muc is null or muc not between 1 and 3 or coalesce(length(cc), 0) not between 5 and 500 limit 10) t;
  if x is not null then raise exception 'Mức phải là 1, 2, 3 và căn cứ từ 5 đến 500 ký tự: %', x; end if;
  select string_agg(coalesce(ma, '(trống)'), ', ') into x from (select ma from _dv left join research_points p on p.dataset_id = p_dataset and p.diem_id = ma where p.diem_id is null or la is null or ln is null or abs(p.lat - la) > 0.000001 or abs(p.lng - ln) > 0.000001 limit 10) t;
  if x is not null then raise exception 'Không có mã điểm, hoặc tọa độ đã đổi so với tệp (tải tệp mới rồi xếp lại): %', x; end if;
  select string_agg(ma, ', ') into x from (select ma from _dv join research_points p on p.dataset_id = p_dataset and p.diem_id = ma where p.muc_dinh_vi is distinct from muc and p.muc_dinh_vi is distinct from muc_cu limit 10) t;
  if x is not null then raise exception 'Mức đã đổi sau khi bạn tải tệp (tải tệp mới): %', x; end if;
  update research_points p set muc_dinh_vi = d.muc, can_cu_dinh_vi = d.cc, nguon_dinh_vi = 'nhom', cap_nhat = now() from _dv d
    where p.dataset_id = p_dataset and p.diem_id = d.ma and (p.muc_dinh_vi, p.can_cu_dinh_vi) is distinct from (d.muc::smallint, d.cc);
  get diagnostics n = row_count; drop table _dv;
  return jsonb_build_object('doi', n, 'con_trong', (select count(*) from research_points where dataset_id = p_dataset and muc_dinh_vi is null));
end $$;

-- Nhận Mức 2 cho điểm chưa xếp, đơn vị chưa trả lời, đã đối chiếu đúng phường và cách đường cùng tên không quá 200 m.
create or replace function public.research_dinh_vi_ban_do(p_dataset text)
returns int language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  perform _research_admin();
  perform _research_mo(p_dataset);
  update research_points p set muc_dinh_vi = 2, can_cu_dinh_vi = 'Đối chiếu bản đồ công khai: ' || b.mo_ta, nguon_dinh_vi = 'ban_do', cap_nhat = now() from research_doi_chieu_ban_do b
    where p.dataset_id = p_dataset and b.dataset_id = p.dataset_id and b.diem_id = p.diem_id and b.ket_qua = 'phu_hop' and abs(b.lat - p.lat) <= 0.000001 and abs(b.lng - p.lng) <= 0.000001
      and p.muc_dinh_vi is null and coalesce(p.xac_nhan_dv, 'Chưa kiểm tra được') = 'Chưa kiểm tra được';
  get diagnostics n = row_count; return n;
end $$;

revoke all on function public.research_dinh_vi_ban_do(text) from public, anon;
grant execute on function public.research_dinh_vi_ban_do(text) to authenticated;
revoke all on function public.research_dinh_vi_xem(text), public.research_dinh_vi_nap(text, jsonb) from public, anon;
grant execute on function public.research_dinh_vi_xem(text), public.research_dinh_vi_nap(text, jsonb) to authenticated;
revoke all on function public.research_tinh_tieu_chi(text, numeric, numeric), public.research_lop_xem(text), public.research_lop_duyet(text[], text), public.research_open_outcome(text, uuid) from public, anon;
grant execute on function public.research_tinh_tieu_chi(text, numeric, numeric), public.research_lop_xem(text), public.research_lop_duyet(text[], text), public.research_open_outcome(text, uuid) to authenticated;

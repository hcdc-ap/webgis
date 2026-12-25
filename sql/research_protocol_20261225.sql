-- =====================================================================
-- SPEC-018 đợt 2: bộ dữ liệu nghiên cứu, thuộc tính 2026, điểm R và R_NC, khóa tiêu chí - trọng số.
-- Áp sau delphi_tu_dong_20261225.sql. Chạy lại an toàn. Không đụng monitoring_points, point_attributes, water_reports.
-- Bảng chỉ admin đọc; mọi thao tác ghi đi qua hàm (không cấp INSERT/UPDATE/DELETE trực tiếp).
-- KHÔNG có cột kết cục (đạt/không đạt) ở bất kỳ bảng nào dưới đây.
-- =====================================================================
create table if not exists public.research_datasets (
  id text primary key,
  ten text not null,
  loai text not null check (loai in ('chinh', 'mo_rong')),
  ky_xet_tu date not null,
  ky_xet_den date not null check (ky_xet_den >= ky_xet_tu),
  nguong_ap_luc_m numeric check (nguong_ap_luc_m > 0)     -- XR02: chỉ có sau khi hội đồng chuyên gia xác nhận
);

create table if not exists public.research_locks (
  id uuid primary key default gen_random_uuid(),
  dataset_id text not null references public.research_datasets(id),
  payload jsonb not null,
  sha256 text not null,
  nguoi_lap text not null,
  nguoi_tham_du text not null check (length(trim(nguoi_tham_du)) between 3 and 500),
  locked_at timestamptz not null default now(),
  outcome_opened_at timestamptz,
  outcome_opened_by text,
  huy_luc timestamptz,
  huy_boi text,
  ly_do_huy text,
  check ((huy_luc is null) = (ly_do_huy is null))
);
create unique index if not exists research_locks_mot_khoa on public.research_locks (dataset_id) where huy_luc is null;

create table if not exists public.research_points (
  dataset_id text not null references public.research_datasets(id),
  diem_id text not null check (diem_id ~ '^[A-Za-z0-9-]{1,20}$'),
  lat numeric not null check (lat between 8 and 12),        -- gồm đặc khu Côn Đảo (khoảng 8,7)
  lng numeric not null check (lng between 105 and 108),
  loai_mau text,
  ma_xa text,
  giap_ranh boolean,                                        -- cách ranh giới phường/xã dưới 200 m
  -- đơn vị cấp nước điền
  vi_tri_mang text check (vi_tri_mang in ('Đầu', 'Giữa', 'Cuối')),
  ap_luc_m numeric check (ap_luc_m between 0 and 200),
  ap_luc_yeu boolean,
  water_age_gio numeric check (water_age_gio between 0 and 2000),
  tuoi_ong_nam numeric check (tuoi_ong_nam between 0 and 150),
  vat_lieu_ong text,
  diem_bat_loi boolean,
  qua_be_chua boolean,
  nguon_gieng boolean,
  so_khieu_nai integer check (so_khieu_nai >= 0),
  co_khieu_nai boolean,
  moi_dau_noi boolean,
  uoc_luong text[] not null default '{}',
  nguon_du_lieu text,
  ngay_thu_thap date,
  -- hệ thống tính hoặc HCDC nạp
  gan_o_nhiem boolean, xam_nhap_man boolean, bien_dong_mua boolean, mat_do_dan_cu numeric,
  gan_co_so_nhay_cam boolean, ca_benh_tieu_hoa numeric, vung_mu boolean, khoang_cach_diem numeric,
  -- kết quả chấm (chỉ ghi khi khóa)
  do_phu_r numeric, r_uu_tien numeric check (r_uu_tien between 0 and 1), xep_hang integer,
  do_phu_nc numeric, r_nc numeric check (r_nc between 0 and 1), nhom_nc text check (nhom_nc in ('Thấp', 'Trung bình', 'Cao')),
  lock_id uuid references public.research_locks(id),
  -- định vị (mục 4.7): mức theo Bảng 2.6 đề cương, null = chưa xếp; can_tinh_lai = tọa độ mới chưa tính tiêu chí từ bản đồ
  muc_dinh_vi smallint check (muc_dinh_vi between 1 and 3),
  can_cu_dinh_vi text,
  can_tinh_lai boolean not null default true,
  cap_nhat timestamptz not null default now(),
  primary key (dataset_id, diem_id)
);

create table if not exists public.research_dataset_samples (
  dataset_id text not null,
  sample_code text not null,
  diem_id text not null,
  loai_hinh_gs text not null check (loai_hinh_gs in ('dinh_ky', 'dot_xuat', 'khac')),
  primary key (dataset_id, sample_code),
  foreign key (dataset_id, diem_id) references public.research_points (dataset_id, diem_id)
);

-- Đề xuất tọa độ từ trang tính (mục 4.7). Vừa là danh sách chờ duyệt vừa là nhật ký: không xóa dòng.
create table if not exists public.research_toado_de_xuat (
  id bigint generated always as identity primary key,
  dataset_id text not null,
  diem_id text not null,
  lat_cu numeric not null, lng_cu numeric not null,
  lat numeric not null, lng numeric not null,
  lech_m numeric not null,
  xa_cu text, xa_moi text not null,
  xac_nhan text,                                            -- câu trả lời của đơn vị cấp nước
  trang_thai text not null default 'cho_duyet' check (trang_thai in ('cho_duyet', 'da_duyet', 'tu_choi', 'thay_the')),
  nguoi_xu_ly text,
  ghi_chu text,                                             -- căn cứ khi duyệt, lý do khi từ chối
  tao_luc timestamptz not null default now(),
  xu_ly_luc timestamptz,
  foreign key (dataset_id, diem_id) references public.research_points (dataset_id, diem_id)
);
create unique index if not exists research_toado_mot_cho on public.research_toado_de_xuat (dataset_id, diem_id) where trang_thai = 'cho_duyet';

create table if not exists public.research_kenh_khoa (
  id smallint primary key default 1 check (id = 1),
  khoa_bam text not null check (khoa_bam ~ '^[0-9a-f]{64}$'),
  cap_nhat timestamptz not null default now()
);

do $$ declare t text; begin
  foreach t in array array['research_datasets', 'research_locks', 'research_points', 'research_dataset_samples', 'research_toado_de_xuat', 'research_kenh_khoa'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from anon, authenticated', t);
    if t <> 'research_kenh_khoa' then       -- bảng khóa: không policy, chỉ hàm DEFINER đọc
      execute format('grant select on table public.%I to authenticated', t);
      execute format('drop policy if exists "Admin read %s" on public.%I', t, t);
      execute format('create policy "Admin read %s" on public.%I for select using ((select role from public.profiles where id = auth.uid())::text = ''admin'')', t, t);
    end if;
  end loop;
end $$;

create or replace function public._research_admin()
returns text language plpgsql security definer set search_path = public, pg_temp stable as $$
begin
  if coalesce((select role from profiles where id = auth.uid())::text, '') <> 'admin' then raise exception 'Chỉ admin'; end if;
  return coalesce(auth.jwt()->>'email', auth.uid()::text);
end $$;

-- Giữ khóa dòng bộ dữ liệu (đồng bộ, tính, khóa không chen nhau) và từ chối khi đang có bản khóa.
create or replace function public._research_mo(p_dataset text)
returns research_datasets language plpgsql security definer set search_path = public, pg_temp as $$
declare d research_datasets;
begin
  select * into d from research_datasets where id = p_dataset for update;
  if d.id is null then raise exception 'Không có bộ dữ liệu này'; end if;
  if exists (select 1 from research_locks where dataset_id = p_dataset and huy_luc is null) then raise exception 'Bộ dữ liệu đang khóa'; end if;
  return d;
end $$;

-- ---------------------------------------------------------------------
-- Đồng bộ thuộc tính từ trang tính. p_rows phải có ĐỦ mọi điểm của bộ dữ liệu; ô thiếu là null (không bao giờ là 0).
-- p_thu: kiểm và ghi như thật rồi hoàn tác. p_cho_giam: chấp nhận số ô có dữ liệu giảm quá 10%.
-- ---------------------------------------------------------------------
create or replace function public.research_points_sync(p_khoa text, p_dataset text, p_rows jsonb, p_thu boolean default false, p_cho_giam boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare d research_datasets; truoc jsonb; sau jsonb; k text; n int;
begin
  if p_khoa is null or length(p_khoa) < 32 or not exists (
    select 1 from research_kenh_khoa where khoa_bam = encode(sha256(convert_to(p_khoa, 'UTF8')), 'hex')) then raise exception 'Khóa kênh không hợp lệ'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 5000 then raise exception 'Dữ liệu không hợp lệ'; end if;
  d := _research_mo(p_dataset);
  if (select array_agg(x->>'diem_id' order by x->>'diem_id') from jsonb_array_elements(p_rows) x)
     is distinct from (select array_agg(diem_id order by diem_id) from research_points where dataset_id = p_dataset) then
    raise exception 'Danh sách mã điểm không khớp bộ dữ liệu (thiếu, thừa hoặc trùng mã)';
  end if;
  if exists (select 1 from jsonb_array_elements(p_rows) x, jsonb_array_elements_text(coalesce(x->'uoc_luong', '[]')) u
             where u not in ('KN01', 'KN02', 'KN03', 'KN04', 'KN05', 'KN06', 'KN07', 'KN10', 'KN11')) then raise exception 'Mã tiêu chí ước lượng không hợp lệ'; end if;
  truoc := _research_dem(p_dataset);
  begin
    update research_points p set
      vi_tri_mang = r.vi_tri_mang, ap_luc_m = r.ap_luc_m, ap_luc_yeu = r.ap_luc_m < d.nguong_ap_luc_m, water_age_gio = r.water_age_gio,
      tuoi_ong_nam = r.tuoi_ong_nam, vat_lieu_ong = left(r.vat_lieu_ong, 60), diem_bat_loi = r.diem_bat_loi, qua_be_chua = r.qua_be_chua,
      nguon_gieng = r.nguon_gieng, so_khieu_nai = r.so_khieu_nai, co_khieu_nai = r.so_khieu_nai > 0, moi_dau_noi = r.moi_dau_noi,
      uoc_luong = coalesce(r.uoc_luong, '{}'), nguon_du_lieu = left(r.nguon_du_lieu, 60), ngay_thu_thap = r.ngay_thu_thap, cap_nhat = now()
    from jsonb_to_recordset(p_rows) r(diem_id text, vi_tri_mang text, ap_luc_m numeric, water_age_gio numeric, tuoi_ong_nam numeric, vat_lieu_ong text,
      diem_bat_loi boolean, qua_be_chua boolean, nguon_gieng boolean, so_khieu_nai integer, moi_dau_noi boolean, uoc_luong text[], nguon_du_lieu text, ngay_thu_thap date)
    where p.dataset_id = p_dataset and p.diem_id = r.diem_id;
    get diagnostics n = row_count;
    sau := _research_dem(p_dataset);
    if not coalesce(p_cho_giam, false) then
      for k in select jsonb_object_keys(truoc) loop
        if (sau->>k)::int < 0.9 * (truoc->>k)::int then raise exception 'Số ô có dữ liệu của % giảm từ % xuống %: có thể bị xóa nhầm, chưa ghi gì', k, truoc->>k, sau->>k; end if;
      end loop;
    end if;
    if p_thu then raise exception using errcode = 'P0T18', message = 'hoan tac ban thu'; end if;
  exception when sqlstate 'P0T18' then null;
  end;
  return jsonb_build_object('ok', true, 'n', n, 'thu', coalesce(p_thu, false), 'co_du_lieu', sau);
end $$;

create or replace function public._research_dem(p_dataset text)
returns jsonb language sql security definer set search_path = public, pg_temp stable as $$
  select jsonb_build_object('XR01', count(vi_tri_mang), 'XR02', count(ap_luc_m), 'XR03', count(water_age_gio), 'XR04', count(tuoi_ong_nam), 'XR05', count(diem_bat_loi),
    'XR06', count(qua_be_chua), 'XR07', count(nguon_gieng), 'XR10', count(so_khieu_nai), 'XR11', count(moi_dau_noi)) from research_points where dataset_id = p_dataset
$$;

-- ---------------------------------------------------------------------
-- Tiêu chí tính từ bản đồ, theo Bảng 2.2. Khoảng cách trên UTM 48N (EPSG:32648).
-- XR08 KHÔNG tính: chưa có lớp khu công nghiệp và bản đồ xâm nhập mặn. Nếu chỉ ghi 1 cho nơi gần nghĩa trang/bãi rác thì
-- "có dữ liệu" sẽ trùng với "có nguy cơ" và làm lệch điểm. XR09 KHÔNG tính: ngưỡng chênh lệch mùa chờ Delphi.
-- ---------------------------------------------------------------------
create or replace function public.research_tinh_tieu_chi(p_dataset text, p_nguong_ap_luc_m numeric default null)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare d research_datasets; kq jsonb;
begin
  perform _research_admin();
  d := _research_mo(p_dataset);
  update research_datasets set nguong_ap_luc_m = p_nguong_ap_luc_m where id = p_dataset; d.nguong_ap_luc_m := p_nguong_ap_luc_m;   -- null = chưa có ngưỡng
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
    ap_luc_yeu = r.ap_luc_m < d.nguong_ap_luc_m, can_tinh_lai = false, cap_nhat = now()
  from _p p left join lateral (select * from _xa where ST_Intersects(_xa.g, p.g) order by ma limit 1) x on true
  where r.dataset_id = p_dataset and r.diem_id = p.diem_id;

  select jsonb_build_object('n', count(*), 'ngoai_ranh_gioi', count(*) filter (where ma_xa is null), 'giap_ranh', count(*) filter (where giap_ranh),
    'BP01', count(*) filter (where vung_mu), 'HQ02', count(*) filter (where gan_co_so_nhay_cam), 'vi_tri_12_thang_truoc', (select count(*) from _truoc)) into kq
  from research_points where dataset_id = p_dataset;
  drop table _xa, _p, _truoc, _xa_co;
  return kq;
end $$;

-- ---------------------------------------------------------------------
-- Khóa (Bảng P9.1). Điểm do scoring-core.js tính; máy chủ kiểm dữ liệu chưa đổi, bộ trọng số khớp, đủ mọi điểm, rồi băm và ghi trong một giao dịch.
-- ---------------------------------------------------------------------
create or replace function public.research_lock(p_dataset text, p_payload jsonb, p_diem jsonb, p_nguoi_tham_du text, p_cap_nhat timestamptz)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare u text; l uuid; h text; n int; j1 numeric; j2 numeric;
begin
  u := _research_admin();
  perform _research_mo(p_dataset);
  lock table delphi_responses, ahp_submissions, delphi_criteria, criteria_weights in share mode;   -- chờ người đang ghi dở, chặn người ghi mới
  if not exists (select 1 from criteria_weights) then raise exception 'Chưa có trọng số'; end if;
  if (select max(thoi_gian) from ahp_submissions) > (select max(updated_at) from criteria_weights) then raise exception 'Có phiếu AHP mới hơn bộ trọng số: tổng hợp và lưu trọng số lại trước khi khóa'; end if;
  if not exists (select 1 from research_points where dataset_id = p_dataset) then raise exception 'Bộ dữ liệu chưa có điểm nào'; end if;
  if (select max(cap_nhat) from research_points where dataset_id = p_dataset) is distinct from p_cap_nhat then raise exception 'Dữ liệu điểm đã thay đổi sau khi chấm: chấm lại rồi khóa'; end if;
  if (select jsonb_object_agg(ma_tieu_chi, round(w_toan_cuc, 9)) from criteria_weights)
     is distinct from (select jsonb_object_agg(e.key, round((e.value #>> '{}')::numeric, 9)) from jsonb_each(p_payload->'trong_so') e) then raise exception 'Trọng số đã thay đổi sau khi chấm: chấm lại rồi khóa'; end if;
  if exists (select ma_tieu_chi from criteria_weights except select ma_tieu_chi from delphi_criteria where trang_thai = 'giu_lai')
     or exists (select ma_tieu_chi from delphi_criteria where trang_thai = 'giu_lai' except select ma_tieu_chi from criteria_weights) then raise exception 'Bộ trọng số không khớp các tiêu chí đang giữ lại'; end if;
  if (select array_agg(x->>'diem_id' order by x->>'diem_id') from jsonb_array_elements(p_diem) x)
     is distinct from (select array_agg(diem_id order by diem_id) from research_points where dataset_id = p_dataset) then raise exception 'Kết quả chấm không đủ mọi điểm'; end if;
  if (select jsonb_object_agg(x->>'ma', x->>'du_kien') from jsonb_array_elements(p_payload->'tieu_chi') x)
     is distinct from (select jsonb_object_agg(ma_tieu_chi, case when bat_buoc then 'BB' else 'TC' end) from delphi_criteria where trang_thai = 'giu_lai') then raise exception 'Phân loại bắt buộc/tùy chọn đã thay đổi sau khi chấm: chấm lại rồi khóa'; end if;
  if jsonb_typeof(p_payload->'chong_lan') is distinct from 'array' or p_payload->'chong_lan' <> '[]' then raise exception 'Còn tiêu chí chồng lấn chưa xử lý'; end if;
  j1 := (p_payload#>>'{jenks_r_nc,0}')::numeric; j2 := (p_payload#>>'{jenks_r_nc,1}')::numeric;
  if j1 is null or j2 is null or j1 >= j2 then raise exception 'Thiếu ngưỡng Jenks'; end if;
  -- công thức chỉ nằm ở scoring-core.js; ở đây kiểm tính nhất quán của kết quả gửi lên
  if exists (
    select 1 from (select *, 1 + count(*) filter (where r is not null) over (order by r desc nulls last range between unbounded preceding and current row exclude group) h_ from jsonb_to_recordset(p_diem) x(diem_id text, do_phu_r numeric, r numeric, xep_hang integer, do_phu_nc numeric, r_nc numeric, nhom_nc text)) x
    where do_phu_r is null or do_phu_nc is null or (r is null) <> (xep_hang is null) or (r is not null and (xep_hang <> h_ or do_phu_r < 0.499999)) or (r_nc is not null and do_phu_nc < 0.499999)
       or nhom_nc is distinct from (case when r_nc is null then null when r_nc <= j1 then 'Thấp' when r_nc <= j2 then 'Trung bình' else 'Cao' end)) then
    raise exception 'Kết quả chấm không nhất quán (độ phủ, hạng hoặc nhóm)'; end if;
  if exists (select 1 from research_points where dataset_id = p_dataset and can_tinh_lai) then raise exception 'Có điểm vừa đổi tọa độ: tính lại tiêu chí từ bản đồ rồi chấm lại'; end if;
  if exists (select diem_id from research_points where dataset_id = p_dataset except select diem_id from research_dataset_samples where dataset_id = p_dataset) then raise exception 'Có điểm chưa gắn mẫu nào'; end if;
  h := encode(sha256(convert_to(jsonb_build_object('payload', p_payload, 'diem', p_diem)::text, 'UTF8')), 'hex');
  insert into research_locks (dataset_id, payload, sha256, nguoi_lap, nguoi_tham_du) values (p_dataset, jsonb_build_object('payload', p_payload, 'diem', p_diem), h, u, trim(p_nguoi_tham_du)) returning id into l;
  update research_points r set do_phu_r = x.do_phu_r, r_uu_tien = x.r, xep_hang = x.xep_hang, do_phu_nc = x.do_phu_nc, r_nc = x.r_nc, nhom_nc = x.nhom_nc, lock_id = l
  from jsonb_to_recordset(p_diem) x(diem_id text, do_phu_r numeric, r numeric, xep_hang integer, do_phu_nc numeric, r_nc numeric, nhom_nc text)
  where r.dataset_id = p_dataset and r.diem_id = x.diem_id;
  get diagnostics n = row_count;
  return jsonb_build_object('id', l, 'sha256', h, 'n', n);
end $$;

create or replace function public.research_unlock(p_lock uuid, p_ly_do text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
declare u text; ds text;
begin
  u := _research_admin();
  if length(trim(coalesce(p_ly_do, ''))) < 10 then raise exception 'Phải ghi lý do hủy khóa (ít nhất 10 ký tự)'; end if;
  update research_locks set huy_luc = now(), huy_boi = u, ly_do_huy = trim(p_ly_do) where id = p_lock and huy_luc is null returning dataset_id into ds;
  if ds is null then raise exception 'Không có bản khóa còn hiệu lực'; end if;
  update research_points set do_phu_r = null, r_uu_tien = null, xep_hang = null, do_phu_nc = null, r_nc = null, nhom_nc = null, lock_id = null where dataset_id = ds;
end $$;

-- ---------------------------------------------------------------------
-- Tọa độ từ trang tính (mục 4.7): research_toado_nhan chỉ tạo đề xuất; tọa độ thật chỉ đổi ở research_toado_duyet do admin gọi.
-- p_rows: [{diem_id, lat, lng, xac_nhan}], được thiếu điểm (dòng lỗi script đã bỏ), không được trùng hoặc lạ mã.
-- ---------------------------------------------------------------------
-- Mức định vị tự động (mục 4.11). Nguồn 'nhom' (tệp Excel, duyệt tọa độ) không bao giờ bị đổi tự động.
alter table public.research_points add column if not exists nguon_dinh_vi text check (nguon_dinh_vi in ('don_vi', 'ban_do', 'nhom')),
  add column if not exists xac_nhan_dv text, add column if not exists xac_nhan_luc timestamptz;
update public.research_points set nguon_dinh_vi = 'nhom' where muc_dinh_vi is not null and nguon_dinh_vi is null;   -- mức có trước khi thêm cột là do admin xếp
-- Kết quả đối chiếu ngoại tuyến với bản đồ công khai; chỉ có giá trị cho đúng tọa độ đã đối chiếu.
create table if not exists public.research_doi_chieu_ban_do (
  dataset_id text not null, diem_id text not null, lat numeric not null, lng numeric not null,
  ket_qua text not null check (ket_qua in ('phu_hop', 'lech', 'khong_ro')), mo_ta text not null,
  primary key (dataset_id, diem_id), foreign key (dataset_id, diem_id) references public.research_points (dataset_id, diem_id)
);
alter table public.research_doi_chieu_ban_do enable row level security;
revoke all on public.research_doi_chieu_ban_do from public, anon, authenticated;

create or replace function public._research_muc_dv(p text) returns smallint language sql immutable set search_path = public, pg_temp as $$
  select case normalize(p, NFC) when 'Đúng – đã đo GPS tại vòi lấy mẫu' then 1 when 'Đúng – khớp chính xác địa chỉ' then 1 when 'Gần đúng – đúng đoạn đường, lệch không quá 200 m' then 2 end::smallint $$;

create or replace function public._research_dinh_vi_ap(p_dataset text) returns void language sql security definer set search_path = public, pg_temp as $$
  update research_points p set muc_dinh_vi = m.muc, can_cu_dinh_vi = m.cc, nguon_dinh_vi = m.nguon, cap_nhat = now()
  from (select q.diem_id, dv.muc, case when dv.muc is not null then format('Đơn vị cấp nước trả lời trên trang Data_2026: "%s", nhận ngày %s', q.xac_nhan_dv, to_char(q.xac_nhan_luc at time zone 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY')) end cc, case when dv.muc is not null then 'don_vi' end nguon
      from research_points q left join research_doi_chieu_ban_do b on b.dataset_id = q.dataset_id and b.diem_id = q.diem_id and abs(b.lat - q.lat) <= 0.000001 and abs(b.lng - q.lng) <= 0.000001
      -- đơn vị ghi "Đúng" nhưng bản đồ cho thấy lệch: để trống cho admin xem
      cross join lateral (select case when b.ket_qua is distinct from 'lech' then _research_muc_dv(q.xac_nhan_dv) end muc) dv
      where q.dataset_id = p_dataset and q.nguon_dinh_vi is distinct from 'nhom'
        and not (q.nguon_dinh_vi is not distinct from 'ban_do' and b.ket_qua is not distinct from 'phu_hop' and coalesce(q.xac_nhan_dv, 'Chưa kiểm tra được') = 'Chưa kiểm tra được')) m
  where p.dataset_id = p_dataset and p.diem_id = m.diem_id and (p.muc_dinh_vi, p.can_cu_dinh_vi, p.nguon_dinh_vi) is distinct from (m.muc, m.cc, m.nguon) $$;

create or replace function public.research_toado_nhan(p_khoa text, p_dataset text, p_rows jsonb, p_thu boolean default false)
returns jsonb language plpgsql security definer set search_path = public, extensions, pg_temp as $$
declare moi int; ngoai text[]; cho int;
begin
  if p_khoa is null or length(p_khoa) < 32 or not exists (
    select 1 from research_kenh_khoa where khoa_bam = encode(sha256(convert_to(p_khoa, 'UTF8')), 'hex')) then raise exception 'Khóa kênh không hợp lệ'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) > 5000 then raise exception 'Dữ liệu không hợp lệ'; end if;
  perform _research_mo(p_dataset);
  if (select count(*) <> count(distinct x->>'diem_id') from jsonb_array_elements(p_rows) x)
     or exists (select x->>'diem_id' from jsonb_array_elements(p_rows) x except select diem_id from research_points where dataset_id = p_dataset) then raise exception 'Mã điểm lạ hoặc trùng'; end if;
  begin
    create temp table _t on commit drop as
      select p.diem_id, p.lat lat_cu, p.lng lng_cu, round(r.lat, 7) lat, round(r.lng, 7) lng, left(nullif(trim(r.xac_nhan), ''), 100) xac_nhan, null::text xa_cu, null::text xa_moi,
        ST_Transform(ST_SetSRID(ST_MakePoint(p.lng::float8, p.lat::float8), 4326), 32648) g_cu, ST_Transform(ST_SetSRID(ST_MakePoint(r.lng::float8, r.lat::float8), 4326), 32648) g
      from jsonb_to_recordset(p_rows) r(diem_id text, lat numeric, lng numeric, xac_nhan text) join research_points p on p.dataset_id = p_dataset and p.diem_id = r.diem_id
      where r.lat between 8 and 12 and r.lng between 105 and 108;
    if (select count(*) from _t) <> jsonb_array_length(p_rows) then raise exception 'Tọa độ trống hoặc ngoài khoảng cho phép'; end if;
    -- số hoặc xác nhận trên trang đã khác đề xuất đang chờ: thay bằng đề xuất có id mới, để admin không duyệt theo thông tin cũ
    update research_toado_de_xuat q set trang_thai = 'thay_the', xu_ly_luc = now() from _t t
      where q.dataset_id = p_dataset and q.trang_thai = 'cho_duyet' and q.diem_id = t.diem_id and (q.lat, q.lng, q.lat_cu, q.lng_cu, q.xac_nhan) is distinct from (t.lat, t.lng, t.lat_cu, t.lng_cu, t.xac_nhan);
    -- câu trả lời chỉ gắn với điểm khi tọa độ trên trang trùng tọa độ đang dùng
    update research_points p set xac_nhan_dv = normalize(t.xac_nhan, NFC), xac_nhan_luc = now() from _t t
      where p.dataset_id = p_dataset and p.diem_id = t.diem_id and ST_Distance(t.g, t.g_cu) < 1 and p.xac_nhan_dv is distinct from normalize(t.xac_nhan, NFC);
    perform _research_dinh_vi_ap(p_dataset);
    delete from _t where ST_Distance(g, g_cu) < 1;
    if exists (select 1 from _t) then
      create temp table _x on commit drop as
        select f->'properties'->>'tenXa' ten, ST_Transform(ST_SetSRID(ST_MakeValid(ST_GeomFromGeoJSON(f->'geometry')), 4326), 32648) g
        from settings s, jsonb_array_elements(s.geojson->'features') f where s.name = 'HCM_Boundaries';
      update _t set xa_moi = (select ten from _x where ST_Intersects(_x.g, _t.g) order by ten limit 1), xa_cu = (select ten from _x where ST_Intersects(_x.g, _t.g_cu) order by ten limit 1) where true;   -- kênh API chặn UPDATE không có WHERE
      drop table _x;
    end if;
    select array_agg(diem_id order by diem_id) into ngoai from _t where xa_moi is null;
    insert into research_toado_de_xuat (dataset_id, diem_id, lat_cu, lng_cu, lat, lng, lech_m, xa_cu, xa_moi, xac_nhan)
      select p_dataset, diem_id, lat_cu, lng_cu, lat, lng, round(ST_Distance(g, g_cu)::numeric, 1), xa_cu, xa_moi, xac_nhan from _t t
      where xa_moi is not null and not exists (select 1 from research_toado_de_xuat q where q.dataset_id = p_dataset and q.diem_id = t.diem_id and q.trang_thai in ('cho_duyet', 'tu_choi')
        and (q.lat, q.lng, q.lat_cu, q.lng_cu) = (t.lat, t.lng, t.lat_cu, t.lng_cu));
    get diagnostics moi = row_count;
    drop table _t;
    select count(*) into cho from research_toado_de_xuat where dataset_id = p_dataset and trang_thai = 'cho_duyet';
    if p_thu then raise exception using errcode = 'P0T18', message = 'hoan tac ban thu'; end if;
  exception when sqlstate 'P0T18' then null;
  end;
  return jsonb_build_object('ok', true, 'moi', moi, 'cho_duyet', cho, 'ngoai_ranh_gioi', coalesce(to_jsonb(ngoai), '[]'));
end $$;

-- Danh sách chờ duyệt kèm địa chỉ. Hàm riêng để giao diện nghiên cứu không phải đọc water_reports (có kết quả xét nghiệm).
create or replace function public.research_toado_cho(p_dataset text)
returns table (id bigint, diem_id text, dia_chi text, xa_cu text, xa_moi text, lech_m numeric, lat numeric, lng numeric, xac_nhan text)
language plpgsql security definer set search_path = public, pg_temp stable as $$
begin
  perform _research_admin();
  return query select q.id, q.diem_id, (select min(w.diachi::text) from research_dataset_samples s join water_reports w on w.sample_code = s.sample_code join research_datasets d on d.id = s.dataset_id
      where s.dataset_id = q.dataset_id and s.diem_id = q.diem_id and w.status = 'approved' and w.sampling_date between d.ky_xet_tu and d.ky_xet_den),
    q.xa_cu, q.xa_moi, q.lech_m, q.lat, q.lng, q.xac_nhan
  from research_toado_de_xuat q where q.dataset_id = p_dataset and q.trang_thai = 'cho_duyet' order by q.lech_m desc, q.diem_id;
end $$;

-- Duyệt (đổi research_points và water_reports của đúng các mẫu trong bộ) hoặc từ chối. Một đề xuất hỏng thì cả lần bấm không ghi gì.
create or replace function public.research_toado_duyet(p_dataset text, p_ids bigint[], p_duyet boolean, p_ghi_chu text, p_muc smallint default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare u text; d research_datasets; q research_toado_de_xuat; n int := 0; m int := 0; k int; gc text := nullif(trim(p_ghi_chu), '');
begin
  u := _research_admin();
  d := _research_mo(p_dataset);
  if p_duyet is null or coalesce(cardinality(p_ids), 0) = 0 then raise exception 'Chưa chọn đề xuất nào'; end if;
  if gc is null and (not p_duyet or p_muc is not null) then raise exception 'Phải ghi lý do từ chối hoặc căn cứ của mức định vị'; end if;
  for q in select * from research_toado_de_xuat where id = any(p_ids) and dataset_id = p_dataset and trang_thai = 'cho_duyet' order by id for update loop
    if p_duyet then
      update research_points set lat = q.lat, lng = q.lng, muc_dinh_vi = p_muc, can_cu_dinh_vi = gc, nguon_dinh_vi = case when p_muc is not null then 'nhom' end, xac_nhan_dv = null, xac_nhan_luc = null, can_tinh_lai = true, cap_nhat = now()
        where dataset_id = p_dataset and diem_id = q.diem_id and lat = q.lat_cu and lng = q.lng_cu;
      if not found then raise exception 'Tọa độ đang dùng của % đã khác lúc nhận đề xuất: chờ lần đồng bộ sau', q.diem_id; end if;
      perform 1 from research_dataset_samples s join water_reports w on w.sample_code = s.sample_code where s.dataset_id = p_dataset and s.diem_id = q.diem_id for update of w;   -- không ai sửa chen giữa lúc kiểm và ghi
      if exists (select 1 from research_dataset_samples s join water_reports w on w.sample_code = s.sample_code where s.dataset_id = p_dataset and s.diem_id = q.diem_id
          and w.status = 'approved' and w.sampling_date between d.ky_xet_tu and d.ky_xet_den and (w.lat is null or w.lng is null or abs(w.lat - q.lat_cu) > 0.00001 or abs(w.lng - q.lng_cu) > 0.00001)) then
        raise exception 'Tọa độ của mẫu tại % trong water_reports đã bị sửa ở nơi khác: kiểm tra trước khi duyệt', q.diem_id; end if;
      update water_reports w set lat = q.lat, lng = q.lng from research_dataset_samples s
        where s.dataset_id = p_dataset and s.diem_id = q.diem_id and w.sample_code = s.sample_code and w.status = 'approved' and w.sampling_date between d.ky_xet_tu and d.ky_xet_den;
      get diagnostics k = row_count; m := m + k;
      if k = 0 or k <> (select count(*) from research_dataset_samples where dataset_id = p_dataset and diem_id = q.diem_id) then
        raise exception 'Không thấy đủ mẫu đã duyệt của % trong water_reports', q.diem_id; end if;
    end if;
    update research_toado_de_xuat set trang_thai = case when p_duyet then 'da_duyet' else 'tu_choi' end, nguoi_xu_ly = u, ghi_chu = gc, xu_ly_luc = now() where id = q.id;
    n := n + 1;
  end loop;
  if n <> (select count(distinct x) from unnest(p_ids) x) then raise exception 'Có đề xuất đã được xử lý hoặc đã thay đổi: tải lại danh sách'; end if;
  return jsonb_build_object('n', n, 'mau', m);
end $$;

-- Đang khóa thì không đổi được phiếu, tiêu chí, trọng số (kể cả admin).
create or replace function public._research_chan_ghi()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from research_locks where huy_luc is null) then raise exception 'Tiêu chí và trọng số đang khóa: phải hủy khóa có lý do trước khi sửa'; end if;
  return null;
end $$;
do $$ declare t text; begin
  foreach t in array array['delphi_criteria', 'delphi_responses', 'ahp_submissions', 'criteria_weights'] loop
    execute format('drop trigger if exists trg_research_chan_ghi on public.%I', t);
    execute format('create trigger trg_research_chan_ghi before insert or update or delete or truncate on public.%I for each statement execute function public._research_chan_ghi()', t);
  end loop;
end $$;

revoke all on function public._research_dinh_vi_ap(text), public._research_muc_dv(text) from public, anon, authenticated;
revoke all on function public._research_admin(), public._research_mo(text), public._research_dem(text), public._research_chan_ghi() from public, anon, authenticated;
revoke all on function public.research_points_sync(text, text, jsonb, boolean, boolean) from public;
grant execute on function public.research_points_sync(text, text, jsonb, boolean, boolean) to anon, authenticated;   -- tự kiểm khóa kênh
revoke all on function public.research_toado_nhan(text, text, jsonb, boolean), public.research_toado_cho(text), public.research_toado_duyet(text, bigint[], boolean, text, smallint) from public, anon;
grant execute on function public.research_toado_nhan(text, text, jsonb, boolean) to anon, authenticated;   -- tự kiểm khóa kênh
grant execute on function public.research_toado_cho(text), public.research_toado_duyet(text, bigint[], boolean, text, smallint) to authenticated;
revoke all on function public.research_tinh_tieu_chi(text, numeric), public.research_lock(text, jsonb, jsonb, text, timestamptz), public.research_unlock(uuid, text) from public, anon;
grant execute on function public.research_tinh_tieu_chi(text, numeric), public.research_lock(text, jsonb, jsonb, text, timestamptz), public.research_unlock(uuid, text) to authenticated;

insert into public.research_datasets (id, ten, loai, ky_xet_tu, ky_xet_den)
values ('nk2026', 'Ngoại kiểm 2026 (462 mẫu, 462 điểm)', 'chinh', '2026-01-01', '2026-12-31') on conflict (id) do nothing;

-- =====================================================================
-- SPEC-036 giai đoạn C: nhật ký chấm điểm; khóa kèm mã băm danh sách mẫu và bảng ngưỡng; rà kết luận K/Đ sau khi mở kết quả.
-- Chạy SAU de_cuong_b_20270102.sql. Idempotent, không sửa và không xóa dữ liệu có sẵn. Quay lui: de_cuong_c_20270102_quay_lui.sql
-- Sau tệp này PHẢI chạy lại sql/boc_ham_definer_20261231.sql (SPEC-030).
-- =====================================================================
begin;
set local lock_timeout = '5s';
alter table public.research_locks add column if not exists bam_mau text, add column if not exists bam_nguong text;

-- 1. Nhật ký chấm: người và thời điểm do máy chủ ghi, không sửa, không xóa
create table if not exists public.research_nhat_ky_cham (
  id bigint generated always as identity primary key,
  dataset_id text not null references public.research_datasets(id),
  luc timestamptz not null default now(),
  nguoi text not null default coalesce(auth.jwt()->>'email', auth.uid()::text),
  bam_trong_so text not null check (bam_trong_so ~ '^[0-9a-f]{64}$'),
  so_diem_r int not null check (so_diem_r >= 0),
  ghi_chu text not null check (length(trim(ghi_chu)) between 3 and 500)
);

-- 2. Kết luận cuối theo phiếu gốc. Mỗi lần rà thêm một dòng, dòng mới nhất có hiệu lực; không sửa water_reports
create table if not exists public.research_ra_ket_luan (
  id bigint generated always as identity primary key,
  dataset_id text not null,
  sample_code text not null,
  truoc text,                                               -- do máy chủ chép từ water_reports
  sau text not null check (sau in ('K', 'Đ')),
  nguoi_ra text not null check (length(trim(nguoi_ra)) between 3 and 200),
  can_cu text not null check (length(trim(can_cu)) between 5 and 500),
  nguoi_nhap text not null default coalesce(auth.jwt()->>'email', auth.uid()::text),
  luc timestamptz not null default now(),
  foreign key (dataset_id, sample_code) references public.research_dataset_samples (dataset_id, sample_code)
);
create index if not exists research_ra_ket_luan_mau on public.research_ra_ket_luan (dataset_id, sample_code, id desc);

do $$ declare t text; begin
  foreach t in array array['research_nhat_ky_cham', 'research_ra_ket_luan'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant select on table public.%I to authenticated', t);
    execute format('drop policy if exists "Admin read %s" on public.%I', t, t);
    execute format('create policy "Admin read %s" on public.%I for select to authenticated using ((select role from public.profiles where id = (select auth.uid()))::text = ''admin'')', t, t);
    execute format('drop policy if exists "Admin insert %s" on public.%I', t, t);
    execute format('create policy "Admin insert %s" on public.%I for insert to authenticated with check ((select role from public.profiles where id = (select auth.uid()))::text = ''admin'')', t, t);
  end loop;
end $$;
-- chỉ cấp các cột người dùng được điền: cột người, thời điểm, kết luận trước luôn do máy chủ ghi
grant insert (dataset_id, bam_trong_so, so_diem_r, ghi_chu) on public.research_nhat_ky_cham to authenticated;
grant insert (dataset_id, sample_code, sau, nguoi_ra, can_cu) on public.research_ra_ket_luan to authenticated;

create or replace function public._research_ra_truoc()
returns trigger language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not exists (select 1 from research_locks where dataset_id = new.dataset_id and huy_luc is null and outcome_opened_at is not null) then raise exception 'Chưa mở kết quả: chưa được rà kết luận'; end if;
  select hl_vs into new.truoc from water_reports where sample_code = new.sample_code and status = 'approved';
  return new;
end $$;
drop trigger if exists trg_research_ra_truoc on public.research_ra_ket_luan;
create trigger trg_research_ra_truoc before insert on public.research_ra_ket_luan for each row execute function public._research_ra_truoc();

create or replace function public._research_ket_luan_ra(p_dataset text, p_mau text) returns text language sql security definer stable set search_path = public, pg_temp as
$$ select sau from research_ra_ket_luan where dataset_id = p_dataset and sample_code = p_mau order by id desc limit 1 $$;

-- 3. Hai mã băm. Danh sách mẫu chỉ gồm mã mẫu, điểm, loại hình: không đọc kết quả xét nghiệm
create or replace function public._research_bam_mau(p_dataset text) returns text language sql security definer stable set search_path = public, pg_temp as
$$ select encode(sha256(convert_to(coalesce(jsonb_agg(jsonb_build_array(sample_code, diem_id, loai_hinh_gs) order by sample_code collate "C"), '[]')::text, 'UTF8')), 'hex') from research_dataset_samples where dataset_id = p_dataset $$;
create or replace function public._research_bam_nguong() returns text language sql security definer stable set search_path = public, pg_temp as
$$ select encode(sha256(convert_to(coalesce(jsonb_agg(jsonb_build_array(param_code, limit_min, limit_max) order by param_code collate "C"), '[]')::text, 'UTF8')), 'hex') from threshold_configs $$;
revoke all on function public._research_ra_truoc(), public._research_ket_luan_ra(text, text), public._research_bam_mau(text), public._research_bam_nguong() from public, anon, authenticated;

-- 4. Khóa: đòi đủ mức định vị, ghi hai mã băm
create or replace function public.research_lock(p_dataset text, p_payload jsonb, p_diem jsonb, p_nguoi_tham_du text, p_cap_nhat timestamptz)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare u text; l uuid; h text; n int; j1 numeric; j2 numeric; w jsonb := p_payload->'trong_so_bo_cap_nuoc'; ahp jsonb;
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
  if exists (select 1 from research_points where dataset_id = p_dataset and muc_dinh_vi is null) then raise exception 'Còn điểm chưa xếp mức định vị (Bảng 2.6): xếp mức rồi chấm lại'; end if;
  if exists (select 1 from jsonb_to_recordset(p_diem) x(diem_id text, r numeric, r_nc numeric) join research_points p on p.dataset_id = p_dataset and p.diem_id = x.diem_id
    where (p.muc_dinh_vi = 3 or upper(btrim(p.loai_mau)) = 'NGHD') and (x.r is not null or x.r_nc is not null)) then raise exception 'Điểm Mức 3 hoặc giếng khoan tự khai thác không được có R, R_NC: tải lại trang rồi chấm lại'; end if;
  -- phân loại BB/TC lúc chấm phải đúng là phân loại đã chốt trước AHP
  select danh_sach_ahp into ahp from research_datasets where id = p_dataset;
  if ahp is not null and (select jsonb_object_agg(x->>'ma', x->>'chot') from jsonb_array_elements(p_payload->'tieu_chi') x)
     is distinct from (select jsonb_object_agg(x->>'ma', x->>'chot') from jsonb_array_elements(ahp->'tieu_chi') x where (x->>'giu')::boolean) then raise exception 'Tiêu chí hoặc phân loại bắt buộc/tùy chọn không còn đúng danh sách đã chốt trước AHP: xem lại Chốt danh sách AHP'; end if;
  -- bộ trọng số bỏ nhóm cấp nước: có đủ tiêu chí và tổng bằng 1, hoặc ghi lý do không có
  if jsonb_typeof(w) = 'object' then
    if (select array_agg(k order by k) from jsonb_object_keys(w) k) is distinct from (select array_agg(ma_tieu_chi order by ma_tieu_chi) from criteria_weights)
       or (select abs(sum((e.value #>> '{}')::numeric) - 1) > 0.001 or min((e.value #>> '{}')::numeric) < 0 from jsonb_each(w) e) then raise exception 'Bộ trọng số bỏ nhóm cấp nước không hợp lệ'; end if;
  elsif coalesce(length(trim(p_payload->>'ly_do_bo_cap_nuoc')), 0) < 5 then raise exception 'Thiếu bộ trọng số bỏ nhóm cấp nước hoặc lý do không có'; end if;
  if exists (select diem_id from research_points where dataset_id = p_dataset except select diem_id from research_dataset_samples where dataset_id = p_dataset) then raise exception 'Có điểm chưa gắn mẫu nào'; end if;
  -- Bảng 2.2: ngưỡng ghi trong biên bản phải đúng là ngưỡng đã dùng để mã hóa từng điểm
  if exists (select 1 from unnest(array['XR02', 'XR08', 'HQ02']) m where jsonb_typeof(p_payload#>array['nguong', m]) is distinct from 'number') then raise exception 'Biên bản khóa thiếu ngưỡng XR02, XR08 hoặc HQ02'; end if;
  if exists (select 1 from research_datasets where id = p_dataset and (nguong_ap_luc_m, ban_kinh_o_nhiem_m) is distinct from ((p_payload#>>'{nguong,XR02}')::numeric, (p_payload#>>'{nguong,XR08}')::numeric))
     or exists (select 1 from research_points where dataset_id = p_dataset and (ap_luc_yeu is distinct from (ap_luc_m < (p_payload#>>'{nguong,XR02}')::numeric)
       or gan_o_nhiem is distinct from (kc_o_nhiem_m <= (p_payload#>>'{nguong,XR08}')::numeric) or gan_co_so_nhay_cam is distinct from (kc_nhay_cam_m <= (p_payload#>>'{nguong,HQ02}')::numeric))) then
    raise exception 'Ngưỡng trong biên bản không khớp ngưỡng đã dùng: tính lại tiêu chí từ bản đồ, chấm lại rồi khóa'; end if;
  if (p_payload#>>'{nguong,HQ02}')::numeric <> 300 then raise exception 'HQ02 được tính với bán kính 300 m: ngưỡng trong biên bản không khớp ngưỡng đã dùng'; end if;   -- research_tinh_tieu_chi cố định 300
  h := encode(sha256(convert_to(jsonb_build_object('payload', p_payload, 'diem', p_diem)::text, 'UTF8')), 'hex');
  insert into research_locks (dataset_id, payload, sha256, nguoi_lap, nguoi_tham_du, bam_mau, bam_nguong) values (p_dataset, jsonb_build_object('payload', p_payload, 'diem', p_diem), h, u, trim(p_nguoi_tham_du), _research_bam_mau(p_dataset), _research_bam_nguong()) returning id into l;
  update research_points r set do_phu_r = x.do_phu_r, r_uu_tien = x.r, xep_hang = x.xep_hang, do_phu_nc = x.do_phu_nc, r_nc = x.r_nc, nhom_nc = x.nhom_nc, lock_id = l
  from jsonb_to_recordset(p_diem) x(diem_id text, do_phu_r numeric, r numeric, xep_hang integer, do_phu_nc numeric, r_nc numeric, nhom_nc text)
  where r.dataset_id = p_dataset and r.diem_id = x.diem_id;
  get diagnostics n = row_count;
  return jsonb_build_object('id', l, 'sha256', h, 'n', n);
end $$;

-- 5. Mở kết quả: so lại hai mã băm; kết luận đã rà thay cho cột gốc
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
  if l.bam_mau is distinct from _research_bam_mau(p_dataset) then raise exception 'Danh sách mẫu đã khác lúc khóa: không mở kết quả. Khôi phục danh sách cũ, hoặc hủy khóa có lý do rồi khóa lại'; end if;
  if l.bam_nguong is distinct from _research_bam_nguong() then raise exception 'Bảng ngưỡng quy chuẩn đã khác lúc khóa: không mở kết quả. Khôi phục ngưỡng cũ, hoặc hủy khóa có lý do rồi khóa lại'; end if;
  select thong_so_nhom_a into a from research_datasets where id = p_dataset;
  if exists (select 1 from research_dataset_samples s where dataset_id = p_dataset and (select count(*) from water_reports w where w.sample_code = s.sample_code and w.status = 'approved') <> 1) then
    raise exception 'Có mẫu không khớp đúng một kết quả xét nghiệm đã duyệt'; end if;
  with m as (
    select s.diem_id, s.loai_hinh_gs = 'dinh_ky' dk, s.loai_hinh_gs in ('dinh_ky', 'dot_xuat') gop, case upper(btrim(coalesce(_research_ket_luan_ra(p_dataset, s.sample_code), w.hl_vs))) when 'K' then 1 when 'Đ' then 0 end kd, w.sampling_date ngay, s.sample_code ma,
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

-- 6. Mô tả (SPEC-027): dùng cùng kết luận đã rà với phần kiểm chứng
create or replace function public.research_mo_ta_b(p_dataset text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp stable as $$
declare l research_locks;
begin
  perform _research_admin();
  select * into l from research_locks where dataset_id = p_dataset and huy_luc is null and outcome_opened_at is not null;
  if l.id is null then raise exception 'Chưa mở kết quả: khóa tiêu chí rồi mở ở Chấm điểm nguy cơ'; end if;
  return jsonb_build_object('mo_luc', l.outcome_opened_at,
    'bo_sung', exists (select 1 from research_locks where dataset_id = p_dataset and id <> l.id and outcome_opened_at is not null),
    'nhom_a', (select thong_so_nhom_a from research_datasets where id = p_dataset),
    'nguong', (select jsonb_agg(jsonb_build_object('param_code', param_code, 'limit_min', limit_min, 'limit_max', limit_max) order by stt) from threshold_configs),
    'ket_qua', (select jsonb_agg(jsonb_build_object('stt', m.stt, 'diem_id', m.diem_id, 'hl', coalesce(_research_ket_luan_ra(p_dataset, (m.w).sample_code), (m.w).hl_vs), 'hl_goc', (m.w).hl_vs, 'da_ra', _research_ket_luan_ra(p_dataset, (m.w).sample_code) is not null, 'vs', (m.w).vs, 'xn', (m.w).hl_xn, 'mt', (m.w).hl_mt,
        'gt', (select jsonb_object_agg(t.param_code, j.v -> t.param_code) from threshold_configs t where jsonb_typeof(j.v -> t.param_code) <> 'null')) order by m.stt)
      from _research_mau(p_dataset) m cross join lateral (select to_jsonb(m.w) v) j));
end $$;
revoke all on function public.research_lock(text, jsonb, jsonb, text, timestamptz), public.research_open_outcome(text, uuid), public.research_mo_ta_b(text) from public, anon;
grant execute on function public.research_lock(text, jsonb, jsonb, text, timestamptz), public.research_open_outcome(text, uuid), public.research_mo_ta_b(text) to authenticated;
commit;

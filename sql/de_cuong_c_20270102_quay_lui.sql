-- SPEC-036 giai đoạn C: QUAY LUI de_cuong_c_20270102.sql, trả 3 hàm về bản cũ. Giữ nguyên hai cột mã băm, nhật ký chấm và kết luận đã rà.
-- Sau tệp này PHẢI chạy lại sql/boc_ham_definer_20261231.sql (SPEC-030).
begin;
set local lock_timeout = '5s';
do $$ begin if to_regclass('public.research_ra_ket_luan') is not null and exists (select 1 from public.research_ra_ket_luan) then
  raise exception 'Đã có kết luận được rà: bản cũ không đọc bảng này nên kết cục sẽ đổi. Quyết định cách xử lý trước khi quay lui'; end if; end $$;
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
  -- Bảng 2.2: ngưỡng ghi trong biên bản phải đúng là ngưỡng đã dùng để mã hóa từng điểm
  if exists (select 1 from unnest(array['XR02', 'XR08', 'HQ02']) m where jsonb_typeof(p_payload#>array['nguong', m]) is distinct from 'number') then raise exception 'Biên bản khóa thiếu ngưỡng XR02, XR08 hoặc HQ02'; end if;
  if exists (select 1 from research_datasets where id = p_dataset and (nguong_ap_luc_m, ban_kinh_o_nhiem_m) is distinct from ((p_payload#>>'{nguong,XR02}')::numeric, (p_payload#>>'{nguong,XR08}')::numeric))
     or exists (select 1 from research_points where dataset_id = p_dataset and (ap_luc_yeu is distinct from (ap_luc_m < (p_payload#>>'{nguong,XR02}')::numeric)
       or gan_o_nhiem is distinct from (kc_o_nhiem_m <= (p_payload#>>'{nguong,XR08}')::numeric) or gan_co_so_nhay_cam is distinct from (kc_nhay_cam_m <= (p_payload#>>'{nguong,HQ02}')::numeric))) then
    raise exception 'Ngưỡng trong biên bản không khớp ngưỡng đã dùng: tính lại tiêu chí từ bản đồ, chấm lại rồi khóa'; end if;
  if (p_payload#>>'{nguong,HQ02}')::numeric <> 300 then raise exception 'HQ02 được tính với bán kính 300 m: ngưỡng trong biên bản không khớp ngưỡng đã dùng'; end if;   -- research_tinh_tieu_chi cố định 300
  h := encode(sha256(convert_to(jsonb_build_object('payload', p_payload, 'diem', p_diem)::text, 'UTF8')), 'hex');
  insert into research_locks (dataset_id, payload, sha256, nguoi_lap, nguoi_tham_du) values (p_dataset, jsonb_build_object('payload', p_payload, 'diem', p_diem), h, u, trim(p_nguoi_tham_du)) returning id into l;
  update research_points r set do_phu_r = x.do_phu_r, r_uu_tien = x.r, xep_hang = x.xep_hang, do_phu_nc = x.do_phu_nc, r_nc = x.r_nc, nhom_nc = x.nhom_nc, lock_id = l
  from jsonb_to_recordset(p_diem) x(diem_id text, do_phu_r numeric, r numeric, xep_hang integer, do_phu_nc numeric, r_nc numeric, nhom_nc text)
  where r.dataset_id = p_dataset and r.diem_id = x.diem_id;
  get diagnostics n = row_count;
  return jsonb_build_object('id', l, 'sha256', h, 'n', n);
end $$;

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
    'ket_qua', (select jsonb_agg(jsonb_build_object('stt', m.stt, 'diem_id', m.diem_id, 'hl', (m.w).hl_vs, 'vs', (m.w).vs, 'xn', (m.w).hl_xn, 'mt', (m.w).hl_mt,
        'gt', (select jsonb_object_agg(t.param_code, j.v -> t.param_code) from threshold_configs t where jsonb_typeof(j.v -> t.param_code) <> 'null')) order by m.stt)
      from _research_mau(p_dataset) m cross join lateral (select to_jsonb(m.w) v) j));
end $$;
drop trigger if exists trg_research_ra_truoc on public.research_ra_ket_luan;
drop function if exists public._research_ra_truoc(), public._research_ket_luan_ra(text, text), public._research_bam_mau(text), public._research_bam_nguong();
revoke insert on public.research_ra_ket_luan from authenticated;
revoke all on function public.research_lock(text, jsonb, jsonb, text, timestamptz), public.research_open_outcome(text, uuid), public.research_mo_ta_b(text) from public, anon;
grant execute on function public.research_lock(text, jsonb, jsonb, text, timestamptz), public.research_open_outcome(text, uuid), public.research_mo_ta_b(text) to authenticated;
commit;

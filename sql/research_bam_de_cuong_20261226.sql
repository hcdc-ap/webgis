-- =====================================================================
-- SPEC-021: công cụ bám đề cương 26/12/2026. Chạy SAU research_protocol_20261225.sql và research_validation_20261225.sql
-- (chạy lại một trong hai tệp đó thì phải chạy lại tệp này). Idempotent, không xóa dữ liệu.
-- XR07 đổi nghĩa: khu vực đã có mạng cấp nước nhưng người dân còn dùng nước giếng, đo theo phường/xã.
-- =====================================================================
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'research_points' and column_name = 'ty_le_gieng')
     and exists (select 1 from public.research_points where nguon_gieng is not null) then
    raise exception 'Đã có câu trả lời XR07 theo câu hỏi cũ (nguồn nước tại điểm): xử lý trước, không dùng lẫn với định nghĩa mới'; end if;
end $$;
alter table public.research_points add column if not exists ty_le_gieng numeric check (ty_le_gieng between 0 and 100),   -- % hộ; null = chưa biết
  add column if not exists can_cu_bat_loi text;                                                                          -- XR05: điều kiện và căn cứ do đơn vị cấp nước ghi
alter table public.research_points drop constraint if exists research_points_xr05_can_cu, add constraint research_points_xr05_can_cu check (diem_bat_loi is not true or length(trim(coalesce(can_cu_bat_loi, ''))) > 0);
comment on column public.research_points.nguon_gieng is 'XR07 dạng Có/Không: phường/xã đã có mạng nhưng còn hộ dùng nước giếng cho sinh hoạt (không phải nguồn nước tại điểm)';
-- XR02: 10 m theo TCVN 13606:2023 mục 5.4.1 (Bảng 2.2)
alter table public.research_datasets alter column nguong_ap_luc_m set default 10;
with d as (update public.research_datasets set nguong_ap_luc_m = 10 where id = 'nk2026' and nguong_ap_luc_m is null and not exists (select 1 from public.research_locks where dataset_id = 'nk2026' and huy_luc is null) returning id)
update public.research_points p set can_tinh_lai = true from d where p.dataset_id = d.id;   -- XR02 phải mã hóa lại theo ngưỡng vừa đặt
-- Tên tiêu chí hiện trên phiếu: chỉ đổi khi chưa có phiếu nào trả lời theo tên cũ
do $$ begin
  if exists (select 1 from public.delphi_criteria where ma_tieu_chi = 'KN07' and ten_tieu_chi = 'Nguồn giếng khoan') then
    if exists (select 1 from public.delphi_responses where ma_tieu_chi = 'KN07') then raise exception 'Đã có phiếu Delphi trả lời theo định nghĩa XR07 cũ: không tự đổi tên'; end if;
    update public.delphi_criteria set ten_tieu_chi = 'Khu vực đã có mạng cấp nước nhưng người dân còn dùng nước giếng' where ma_tieu_chi = 'KN07';
  end if;
end $$;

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
  -- bản script cũ hỏi nguồn nước tại điểm, khác nghĩa XR07 hiện nay: không nhận lẫn
  if exists (select 1 from jsonb_array_elements(p_rows) x where not x ? 'ty_le_gieng') then raise exception 'Script đồng bộ là bản cũ (XR07 đã đổi cách hỏi): dán lại tools/appscript_thuoc_tinh_2026.gs'; end if;
  if exists (select 1 from jsonb_array_elements(p_rows) x, jsonb_array_elements_text(coalesce(x->'uoc_luong', '[]')) u
             where u not in ('KN01', 'KN02', 'KN03', 'KN04', 'KN05', 'KN06', 'KN07', 'KN10', 'KN11')) then raise exception 'Mã tiêu chí ước lượng không hợp lệ'; end if;
  truoc := _research_dem(p_dataset);
  begin
    update research_points p set
      vi_tri_mang = r.vi_tri_mang, ap_luc_m = r.ap_luc_m, ap_luc_yeu = r.ap_luc_m < d.nguong_ap_luc_m, water_age_gio = r.water_age_gio,
      tuoi_ong_nam = r.tuoi_ong_nam, vat_lieu_ong = left(r.vat_lieu_ong, 60), diem_bat_loi = r.diem_bat_loi, qua_be_chua = r.qua_be_chua,
      nguon_gieng = r.nguon_gieng, ty_le_gieng = r.ty_le_gieng, can_cu_bat_loi = left(r.can_cu_bat_loi, 300), so_khieu_nai = r.so_khieu_nai, co_khieu_nai = r.so_khieu_nai > 0, moi_dau_noi = r.moi_dau_noi,
      uoc_luong = coalesce(r.uoc_luong, '{}'), nguon_du_lieu = left(r.nguon_du_lieu, 60), ngay_thu_thap = r.ngay_thu_thap, cap_nhat = now()
    from jsonb_to_recordset(p_rows) r(diem_id text, vi_tri_mang text, ap_luc_m numeric, water_age_gio numeric, tuoi_ong_nam numeric, vat_lieu_ong text,
      diem_bat_loi boolean, qua_be_chua boolean, nguon_gieng boolean, ty_le_gieng numeric, can_cu_bat_loi text, so_khieu_nai integer, moi_dau_noi boolean, uoc_luong text[], nguon_du_lieu text, ngay_thu_thap date)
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
    'XR06', count(qua_be_chua), 'XR07', count(coalesce(ty_le_gieng::text, nguon_gieng::text)), 'XR07_ty_le', count(ty_le_gieng), 'XR10', count(so_khieu_nai), 'XR11', count(moi_dau_noi)) from research_points where dataset_id = p_dataset
$$;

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

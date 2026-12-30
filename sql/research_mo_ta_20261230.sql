-- =====================================================================
-- SPEC-027: dữ liệu cho bảng mô tả thực trạng bộ nghiên cứu (Mục tiêu 1). Chạy SAU research_validation_20261225.sql.
-- Idempotent. Chỉ đọc: không tạo bảng, không sửa dữ liệu. Kết quả xét nghiệm chỉ ra sau khi đã mở bằng research_open_outcome.
-- =====================================================================
-- Danh sách mẫu của bộ dữ liệu; stt chỉ để ghép hai phần, không trả mã mẫu.
create or replace function public._research_mau(p_dataset text)
returns table (stt bigint, diem_id text, loai_hinh text, w public.water_reports) language plpgsql security definer set search_path = public, pg_temp stable as $$
begin
  if not exists (select 1 from research_dataset_samples s where s.dataset_id = p_dataset) then raise exception 'Bộ dữ liệu không có mẫu nào'; end if;
  if exists (select 1 from research_dataset_samples s where s.dataset_id = p_dataset and (select count(*) from water_reports r where r.sample_code = s.sample_code and r.status = 'approved') <> 1) then
    raise exception 'Có mẫu không khớp đúng một kết quả xét nghiệm đã duyệt'; end if;
  return query select row_number() over (order by s.sample_code), s.diem_id, s.loai_hinh_gs, r from research_dataset_samples s join water_reports r on r.sample_code = s.sample_code and r.status = 'approved' where s.dataset_id = p_dataset;
end $$;

-- Phần A: không trả kết luận, giá trị xét nghiệm, mã mẫu, địa chỉ, tọa độ điểm.
-- left join để hàm kiểm tra luôn chạy, kể cả khi bộ chưa có điểm nào
create or replace function public.research_mo_ta_a(p_dataset text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp stable as $$
begin
  perform _research_admin();
  return jsonb_build_object(
    'mau', (select jsonb_agg(jsonb_build_object('stt', m.stt, 'diem_id', m.diem_id, 'loai_hinh', m.loai_hinh, 'khu_vuc', (m.w).donvilaymau, 'loai_mau', coalesce(p.loai_mau, (m.w).loaimau_id),
        'vi_tri_mang', p.vi_tri_mang, 'ma_xa', p.ma_xa, 'muc', p.muc_dinh_vi,
        -- theo cơ sở phụ trách cấp nước của mẫu, không theo phường/xã: cơ sở có thể cấp nước sang khu vực khác
        'vung_cap_nuoc', (select case when count(distinct wu.nha_cung_cap) = 1 then min(wu.nha_cung_cap) end from units c join water_source_stations t on t.csccn_id = c.id join water_units wu on wu.unit_code = t.unit_code
          where c.mode = 'noikiem' and c.maphuong = (m.w).maquan)) order by m.stt)
      from _research_mau(p_dataset) m left join research_points p on p.dataset_id = p_dataset and p.diem_id = m.diem_id),
    'xa', (select jsonb_agg(jsonb_build_object('ma', lpad(h."maXa"::text, 8, '0'), 'ten', h."tenXa", 'lat', ST_Y(h.geom), 'lng', ST_X(h.geom)) order by h."maXa") from hcm_ward_stats h),
    'da_mo', exists (select 1 from research_locks l where l.dataset_id = p_dataset and l.huy_luc is null and l.outcome_opened_at is not null));
end $$;

-- Phần B: chỉ khi bản khóa đang hiệu lực đã được mở kết quả. Hàm này không tự mở và không ghi thời điểm mở.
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

revoke all on function public._research_mau(text) from public, anon, authenticated;
revoke all on function public.research_mo_ta_a(text), public.research_mo_ta_b(text) from public, anon;
grant execute on function public.research_mo_ta_a(text), public.research_mo_ta_b(text) to authenticated;

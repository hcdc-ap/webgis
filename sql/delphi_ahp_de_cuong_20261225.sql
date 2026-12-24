-- =====================================================================
-- SPEC-018 đợt 1: Delphi – AHP theo đề cương sau rà soát.
-- Thứ tự áp: delphi_round2_20261212.sql (đã sửa: khả năng đo lường 1–3) → ahp_server_validation_20261211.sql
-- (đã thêm RI n = 11) → tệp này. Chạy lại an toàn. DELETE duy nhất: criteria_weights, trong save_criteria_weights.
-- =====================================================================

-- 1. Trạng thái và chỉ số mới của tiêu chí
alter table public.delphi_criteria add column if not exists doi_toi_da smallint;
alter table public.delphi_criteria add column if not exists icvi numeric;
alter table public.delphi_criteria add column if not exists mqi_kha_thi numeric;
alter table public.delphi_criteria add column if not exists ty_le_chua_co_dl numeric;
alter table public.delphi_criteria drop constraint if exists delphi_criteria_trang_thai_check;
alter table public.delphi_criteria add constraint delphi_criteria_trang_thai_check
  check (trang_thai in ('ung_vien', 'giu_lai', 'loai', 'vong_sau', 'khong_dong_thuan', 'du_tru'));

-- 2. Khả năng đo lường: 3 = có sẵn ngay, 2 = có thể thu thập trong kỳ, 1 = chưa có dữ liệu
alter table public.delphi_responses drop constraint if exists delphi_responses_kha_nang_do_check;
alter table public.delphi_responses add constraint delphi_responses_kha_nang_do_check check (kha_nang_do between 1 and 3);

-- 3. Họ tên chuyên gia: chỉ admin đọc (cam kết ẩn danh ở Phụ lục 1). Chuyên gia vẫn vào bằng RPC DEFINER kiểm mã bí mật.
drop policy if exists "Public read active experts" on public.delphi_experts;
drop policy if exists "Admin read delphi_experts" on public.delphi_experts;
create policy "Admin read delphi_experts" on public.delphi_experts for select
  using ((select role from public.profiles where id = auth.uid())::text = 'admin');

-- 4. Lưu trọng số trong MỘT giao dịch: bỏ tiêu chí không còn trong bộ rồi ghi bộ mới.
create or replace function public.save_criteria_weights(p_rows jsonb, p_so_phieu integer, p_phieu_moi_nhat timestamptz)
returns integer language plpgsql security invoker set search_path = public, pg_temp as $$
declare n int; got text[]; want text[]; s numeric;
begin
  if coalesce((select role from profiles where id = auth.uid())::text, '') <> 'admin' then raise exception 'Chỉ admin'; end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then raise exception 'Dữ liệu trọng số không hợp lệ'; end if;
  -- giao diện tính từ phiếu đã tải: có phiếu mới hoặc sửa sau đó thì phải tính lại; khóa để không ai nộp chen giữa
  lock table ahp_submissions in share mode;
  if (select count(*) from ahp_submissions) is distinct from p_so_phieu::bigint
     or (select max(thoi_gian) from ahp_submissions) is distinct from p_phieu_moi_nhat then
    raise exception 'Phiếu AHP đã thay đổi sau khi tổng hợp: mở lại bảng tổng hợp để tính lại rồi lưu';
  end if;
  perform 1 from delphi_criteria where trang_thai = 'giu_lai' for share;
  select array_agg(x->>'ma_tieu_chi' order by x->>'ma_tieu_chi'), sum((x->>'w_toan_cuc')::numeric) into got, s from jsonb_array_elements(p_rows) x;
  select array_agg(ma_tieu_chi order by ma_tieu_chi) into want from delphi_criteria where trang_thai = 'giu_lai';
  if got is distinct from want then raise exception 'Bộ trọng số không khớp các tiêu chí đang giữ lại'; end if;
  if exists (select 1 from jsonb_array_elements(p_rows) x where coalesce((x->>'w_toan_cuc')::numeric, -1) < 0) then raise exception 'Trọng số âm hoặc thiếu'; end if;
  if abs(s - 1) >= 0.001 then raise exception 'Tổng trọng số = % (lệch quá 0,001)', round(s, 4); end if;
  delete from criteria_weights where ma_tieu_chi <> all (got);
  insert into criteria_weights (ma_tieu_chi, nhom, w_nhom, w_cuc_bo, w_toan_cuc, updated_at)
  select c.ma_tieu_chi, c.nhom, (x->>'w_nhom')::numeric, (x->>'w_cuc_bo')::numeric, (x->>'w_toan_cuc')::numeric, now()
  from jsonb_array_elements(p_rows) x join delphi_criteria c on c.ma_tieu_chi = x->>'ma_tieu_chi'
  on conflict (ma_tieu_chi) do update set nhom = excluded.nhom, w_nhom = excluded.w_nhom, w_cuc_bo = excluded.w_cuc_bo,
    w_toan_cuc = excluded.w_toan_cuc, updated_at = now();
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.save_criteria_weights(jsonb, integer, timestamptz) from public, anon;
grant execute on function public.save_criteria_weights(jsonb, integer, timestamptz) to authenticated;

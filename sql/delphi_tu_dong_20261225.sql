-- =====================================================================
-- SPEC-019: kênh tự động Google Form (Apps Script) <-> webapp. Áp sau delphi_ahp_de_cuong_20261225.sql. Chạy lại an toàn.
-- Khóa kênh là chuỗi ngẫu nhiên 244 bit nằm trong Script Properties; CSDL chỉ giữ băm SHA-256.
-- Chỉ mã chuyên gia và điểm đi qua kênh; họ tên, đơn vị, email, ý kiến tự do ở lại Google.
-- =====================================================================
create table if not exists public.delphi_kenh_khoa (
  id smallint primary key default 1 check (id = 1),
  khoa_bam text not null check (khoa_bam ~ '^[0-9a-f]{64}$'),
  cap_nhat timestamptz not null default now()
);
alter table public.delphi_kenh_khoa enable row level security;   -- không có policy nào: chỉ hàm DEFINER đọc
revoke all on table public.delphi_kenh_khoa from anon, authenticated;

create or replace function public._delphi_kenh_auth(p_khoa text)
returns void language plpgsql security definer set search_path = public, pg_temp stable as $$
begin
  if p_khoa is null or length(p_khoa) < 32 or not exists (
    select 1 from delphi_kenh_khoa where khoa_bam = encode(sha256(convert_to(p_khoa, 'UTF8')), 'hex')) then
    raise exception 'Khóa kênh không hợp lệ';
  end if;
end $$;
revoke all on function public._delphi_kenh_auth(text) from public, anon, authenticated;

-- Phiếu vòng 1 của MỘT chuyên gia. p_thu = true: kiểm và ghi y như thật rồi hoàn tác (bỏ qua yêu cầu "Đang bật").
create or replace function public.delphi_form_submit(p_khoa text, p_rows jsonb, p_thu boolean default false)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare e text; need text[]; got text[]; a jsonb; k text; v numeric; n int;
begin
  perform _delphi_kenh_auth(p_khoa);
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 100 then raise exception 'Dữ liệu phiếu không hợp lệ'; end if;
  perform 1 from delphi_criteria for share;       -- admin không mở vòng 2 chen giữa
  if exists (select 1 from delphi_criteria where trang_thai <> 'ung_vien') then raise exception 'Vòng 1 đã đóng'; end if;
  if (select count(distinct x->>'ma_chuyen_gia') from jsonb_array_elements(p_rows) x) <> 1 then raise exception 'Mỗi lần nộp đúng một chuyên gia'; end if;
  e := p_rows->0->>'ma_chuyen_gia';
  if not exists (select 1 from delphi_experts where ma_chuyen_gia = e and (active or coalesce(p_thu, false))) then raise exception 'Mã chuyên gia không có trong danh mục hoặc chưa bật'; end if;
  select array_agg(ma_tieu_chi order by ma_tieu_chi) into need from delphi_criteria;
  select array_agg(x->>'ma_tieu_chi' order by x->>'ma_tieu_chi') into got from jsonb_array_elements(p_rows) x where x->>'ma_chuyen_gia' = e;
  if got is distinct from need then raise exception 'Phiếu phải trả lời đủ % tiêu chí, mỗi tiêu chí một lần', array_length(need, 1); end if;
  for a in select * from jsonb_array_elements(p_rows) loop
    foreach k in array array['can_thiet', 'phu_hop', 'kha_thi', 'kha_nang_do'] loop
      if jsonb_typeof(a->k) is distinct from 'number' then raise exception 'Điểm % của % không hợp lệ', k, a->>'ma_tieu_chi'; end if;
      v := (a->>k)::numeric;
      if v <> trunc(v) or v < 1 or v > (case when k = 'kha_nang_do' then 3 else 5 end) then raise exception 'Điểm % của % ngoài thang', k, a->>'ma_tieu_chi'; end if;
    end loop;
  end loop;
  begin
    insert into delphi_responses (ma_chuyen_gia, vong, ma_tieu_chi, ten_tieu_chi, nhom, can_thiet, phu_hop, kha_thi, kha_nang_do, thoi_gian)
    select e, 1, c.ma_tieu_chi, c.ten_tieu_chi, c.nhom, (x->>'can_thiet')::numeric::int, (x->>'phu_hop')::numeric::int, (x->>'kha_thi')::numeric::int, (x->>'kha_nang_do')::numeric::int, now()
    from jsonb_array_elements(p_rows) x join delphi_criteria c on c.ma_tieu_chi = x->>'ma_tieu_chi'
    on conflict (ma_chuyen_gia, vong, ma_tieu_chi) do update
      set can_thiet = excluded.can_thiet, phu_hop = excluded.phu_hop, kha_thi = excluded.kha_thi, kha_nang_do = excluded.kha_nang_do, thoi_gian = now();
    get diagnostics n = row_count;
    if p_thu then raise exception using errcode = 'P0T19', message = 'hoan tac ban thu'; end if;
  exception when sqlstate 'P0T19' then null;
  end;
  return jsonb_build_object('ok', true, 'n', n, 'thu', coalesce(p_thu, false));
end $$;

-- Việc cần gửi thư: giai đoạn hiện tại và ai chưa nộp. Chỉ trả chuyên gia "Đang bật"; không trả họ tên hay điểm.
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
revoke all on function public.delphi_form_submit(text, jsonb, boolean) from public;
revoke all on function public.delphi_kenh_trang_thai(text) from public;
grant execute on function public.delphi_form_submit(text, jsonb, boolean) to anon, authenticated;
grant execute on function public.delphi_kenh_trang_thai(text) to anon, authenticated;

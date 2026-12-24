-- =====================================================================
-- Delphi vòng 2 ngay trong webapp (trang delphi.html?expert=CGxx&k=<mã bí mật>)
-- + cho admin ghi đè khi nhập lại CSV + admin lấy link kèm mã bí mật cho 10 chuyên gia.
-- Chuyên gia KHÔNG có quyền đọc/ghi trực tiếp delphi_responses (chỉ admin). Mọi thao tác đi qua hàm
-- SECURITY DEFINER, yêu cầu ĐỦ mã chuyên gia + mã bí mật ngẫu nhiên (122 bit) của riêng họ, vì mã CG01..CG10
-- liên tiếp nên dễ đoán. Sai mã/sai bí mật/không active đều trả CÙNG một thông báo (không lộ mã nào tồn tại).
-- Chạy lại an toàn.
-- =====================================================================

drop policy if exists "Admin update delphi_responses" on public.delphi_responses;
create policy "Admin update delphi_responses"
  on public.delphi_responses for update
  using ((select role from public.profiles where id = auth.uid())::text = 'admin')
  with check ((select role from public.profiles where id = auth.uid())::text = 'admin');

-- Admin bật/tắt chuyên gia (active) ngay trên giao diện điều phối
drop policy if exists "Admin update delphi_experts" on public.delphi_experts;
create policy "Admin update delphi_experts"
  on public.delphi_experts for update
  using ((select role from public.profiles where id = auth.uid())::text = 'admin')
  with check ((select role from public.profiles where id = auth.uid())::text = 'admin');

-- Mã bí mật: bảng bật RLS và KHÔNG có policy nào => anon/authenticated không đọc/ghi được; chỉ hàm definer truy cập.
create table if not exists public.delphi_expert_tokens (
  ma_chuyen_gia text primary key references public.delphi_experts(ma_chuyen_gia) on delete cascade,
  token text not null default replace(gen_random_uuid()::text, '-', '')
);
alter table public.delphi_expert_tokens enable row level security;
revoke all on table public.delphi_expert_tokens from anon, authenticated;

-- Nội bộ: xác thực (mã + bí mật + active) rồi trả mã chuẩn hóa
create or replace function public._delphi_auth(p_expert text, p_token text)
returns text language plpgsql security definer set search_path = public, pg_temp stable as $$
declare e text := upper(btrim(coalesce(p_expert, '')));
begin
  if p_token is null or length(p_token) < 16 or not exists (
       select 1 from delphi_experts x join delphi_expert_tokens t using (ma_chuyen_gia)
       where x.ma_chuyen_gia = e and x.active and t.token = p_token) then
    raise exception 'Liên kết không hợp lệ hoặc chưa được kích hoạt';
  end if;
  return e;
end $$;
revoke all on function public._delphi_auth(text, text) from public, anon, authenticated;

-- Admin: lấy mã + bí mật của mọi chuyên gia (tự tạo bí mật nếu còn thiếu) để dựng link gửi đi
create or replace function public.delphi_admin_links()
returns table (ma_chuyen_gia text, active boolean, token text)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if coalesce((select role from profiles where id = auth.uid())::text, '') <> 'admin' then
    raise exception 'Chỉ admin';
  end if;
  insert into delphi_expert_tokens (ma_chuyen_gia) select x.ma_chuyen_gia from delphi_experts x on conflict do nothing;
  return query select x.ma_chuyen_gia, x.active, t.token
               from delphi_experts x join delphi_expert_tokens t using (ma_chuyen_gia) order by x.ma_chuyen_gia;
end $$;
revoke all on function public.delphi_admin_links() from public, anon;
grant execute on function public.delphi_admin_links() to authenticated;

-- Ngữ cảnh vòng 2: tiêu chí 'vong_sau' + thống kê nhóm vòng 1 (tính từ dữ liệu vòng 1) + điểm CỦA CHÍNH chuyên gia đó
create or replace function public.delphi_r2_context(p_expert text, p_token text)
returns jsonb language plpgsql security definer set search_path = public, pg_temp stable as $$
declare e text := _delphi_auth(p_expert, p_token);
begin
  return jsonb_build_object('ma_chuyen_gia', e, 'criteria', coalesce((
    select jsonb_agg(jsonb_build_object(
      'ma_tieu_chi', c.ma_tieu_chi, 'ten_tieu_chi', c.ten_tieu_chi, 'nhom', c.nhom, 'thu_tu', c.thu_tu,
      'stats1', (select jsonb_build_object('n', count(r.can_thiet), 'mqi', round(avg(r.can_thiet)::numeric, 3),
                   'mdqi', percentile_cont(0.5) within group (order by r.can_thiet),
                   'qqi', (percentile_cont(0.75) within group (order by r.can_thiet) - percentile_cont(0.25) within group (order by r.can_thiet)) / 2)
                 from delphi_responses r where r.vong = 1 and r.ma_tieu_chi = c.ma_tieu_chi and r.can_thiet is not null),
      'v1', (select jsonb_build_object('can_thiet', r.can_thiet, 'phu_hop', r.phu_hop, 'kha_thi', r.kha_thi, 'kha_nang_do', r.kha_nang_do)
             from delphi_responses r where r.ma_chuyen_gia = e and r.vong = 1 and r.ma_tieu_chi = c.ma_tieu_chi),
      'v2', (select jsonb_build_object('can_thiet', r.can_thiet, 'phu_hop', r.phu_hop, 'kha_thi', r.kha_thi, 'kha_nang_do', r.kha_nang_do)
             from delphi_responses r where r.ma_chuyen_gia = e and r.vong = 2 and r.ma_tieu_chi = c.ma_tieu_chi)
    ) order by c.thu_tu) from delphi_criteria c where c.trang_thai = 'vong_sau'), '[]'::jsonb));
end $$;

-- Nộp vòng 2: đúng tập tiêu chí 'vong_sau' (khóa dòng để admin không chốt giữa chừng), mỗi tiêu chí đã có điểm
-- 'cần thiết' vòng 1 của chính chuyên gia (để ghép Vqi), điểm nguyên 1..5. Nộp lại = ghi đè.
create or replace function public.delphi_r2_submit(p_expert text, p_token text, p_answers jsonb)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare e text := _delphi_auth(p_expert, p_token); need text[]; got text[]; a jsonb; k text; v numeric; n int;
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'array' then raise exception 'Dữ liệu nộp không hợp lệ'; end if;
  select coalesce(array_agg(s.ma_tieu_chi order by s.ma_tieu_chi), '{}') into need
    from (select ma_tieu_chi from delphi_criteria where trang_thai = 'vong_sau' for share) s;
  if coalesce(array_length(need, 1), 0) = 0 then raise exception 'Hiện không có tiêu chí nào cần đánh giá vòng 2'; end if;
  select coalesce(array_agg(x->>'ma_tieu_chi' order by x->>'ma_tieu_chi'), '{}') into got from jsonb_array_elements(p_answers) x;
  if got is distinct from need then raise exception 'Cần trả lời đúng % tiêu chí của vòng 2, mỗi tiêu chí một lần', array_length(need, 1); end if;
  if exists (select 1 from unnest(need) m where not exists (
       select 1 from delphi_responses r where r.ma_chuyen_gia = e and r.vong = 1 and r.ma_tieu_chi = m and r.can_thiet is not null)) then
    raise exception 'Thiếu điểm vòng 1 của mã này cho một tiêu chí vòng 2';
  end if;
  for a in select * from jsonb_array_elements(p_answers) loop
    foreach k in array array['can_thiet', 'phu_hop', 'kha_thi', 'kha_nang_do'] loop
      if jsonb_typeof(a->k) is distinct from 'number' then raise exception 'Điểm % của % không hợp lệ', k, a->>'ma_tieu_chi'; end if;
      v := (a->>k)::numeric;
      if v <> trunc(v) or v < 1 or v > 5 then raise exception 'Điểm % của % phải là số nguyên 1-5', k, a->>'ma_tieu_chi'; end if;
      if k = 'kha_nang_do' and v > 3 then raise exception 'Khả năng đo lường của % phải là 1, 2 hoặc 3', a->>'ma_tieu_chi'; end if;
    end loop;
  end loop;
  insert into delphi_responses (ma_chuyen_gia, vong, ma_tieu_chi, ten_tieu_chi, nhom, can_thiet, phu_hop, kha_thi, kha_nang_do, thoi_gian)
  select e, 2, c.ma_tieu_chi, c.ten_tieu_chi, c.nhom,
         (x->>'can_thiet')::numeric::int, (x->>'phu_hop')::numeric::int, (x->>'kha_thi')::numeric::int, (x->>'kha_nang_do')::numeric::int, now()
  from jsonb_array_elements(p_answers) x join delphi_criteria c on c.ma_tieu_chi = x->>'ma_tieu_chi'
  on conflict (ma_chuyen_gia, vong, ma_tieu_chi) do update
    set can_thiet = excluded.can_thiet, phu_hop = excluded.phu_hop, kha_thi = excluded.kha_thi,
        kha_nang_do = excluded.kha_nang_do, thoi_gian = now();
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'n', n);
end $$;

revoke all on function public.delphi_r2_context(text, text) from public;
revoke all on function public.delphi_r2_submit(text, text, jsonb) from public;
grant execute on function public.delphi_r2_context(text, text) to anon, authenticated;
grant execute on function public.delphi_r2_submit(text, text, jsonb) to anon, authenticated;

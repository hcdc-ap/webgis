-- SPEC-032: người chưa đăng nhập chỉ đọc mẫu đã duyệt; gỡ quyền ghi công khai ai_daily_insights nếu còn. Chạy lại được.
-- Đưa web lên TRƯỚC (bản admin nhập Excel có gửi status). Quay lui: sql/mau_cho_duyet_20270101_quay_lui.sql
begin;
set local lock_timeout = '5s';
-- RESTRICTIVE: cộng thêm vào chính sách đọc công khai sẵn có, không thay chính sách nào
drop policy if exists "Cong khai chi xem mau da duyet" on public.water_reports;
create policy "Cong khai chi xem mau da duyet" on public.water_reports as restrictive for select to anon
  using (status = 'approved');
-- Hai chính sách ghi công khai do bản cũ của security_hardening_20261112.sql tạo
drop policy if exists "Pipeline insert ai_daily_insights" on public.ai_daily_insights;
drop policy if exists "Pipeline update ai_daily_insights" on public.ai_daily_insights;
commit;

-- SPEC-032: QUAY LUI mau_cho_duyet_20270101.sql (anon lại đọc được mẫu chờ duyệt). Không mở lại quyền ghi ai_daily_insights.
begin;
set local lock_timeout = '5s';
drop policy if exists "Cong khai chi xem mau da duyet" on public.water_reports;
commit;

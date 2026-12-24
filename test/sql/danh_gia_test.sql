-- SPEC-016. Chạy SAU migration trong cùng giao dịch rồi ROLLBACK. Kết quả: 1 bảng (ok, name).
create temp table _t(ok boolean, name text);
do $$
declare d int; k int; c int; n_all int; n_view int; rid uuid; v text;
begin
  select count(*) into n_all from public.water_reports;
  select count(*) into n_view from public.view_report_results;
  insert into _t values (n_all = n_view, 'view giu nguyen so dong: ' || n_view || ' / ' || n_all);
  select count(*) filter (where danh_gia_tu_dong='Đạt'), count(*) filter (where danh_gia_tu_dong='Không đạt'), count(*) filter (where danh_gia_tu_dong='Chưa đánh giá')
    into d, k, c from public.view_report_results;
  insert into _t values (d = (select count(*) from public.water_reports where hl_vs='Đ'), 'Dat = hl_vs Đ: ' || d);
  insert into _t values (k = (select count(*) from public.water_reports where hl_vs='K'), 'Khong dat = hl_vs K: ' || k);
  insert into _t values (c = 0 and d + k = n_all, 'hien chua co dong Chua danh gia: ' || c);
  -- đổi tạm 1 dòng (sẽ ROLLBACK): hl_vs trống / chữ thường / khoảng trắng
  select id into rid from public.water_reports where hl_vs='Đ' limit 1;
  update public.water_reports set hl_vs = null where id = rid;
  select danh_gia_tu_dong into v from public.view_report_results where id = rid;
  insert into _t values (v = 'Chưa đánh giá', 'hl_vs NULL -> ' || coalesce(v,'null'));
  update public.water_reports set hl_vs = ' k ' where id = rid;
  select danh_gia_tu_dong into v from public.view_report_results where id = rid;
  insert into _t values (v = 'Không đạt', 'hl_vs " k " -> ' || coalesce(v,'null'));
  update public.water_reports set hl_vs = '' where id = rid;
  select danh_gia_tu_dong into v from public.view_report_results where id = rid;
  insert into _t values (v = 'Chưa đánh giá', 'hl_vs rong -> ' || coalesce(v,'null'));
  insert into _t values ((select reloptions::text like '%security_invoker=on%' from pg_class where oid='public.view_report_results'::regclass), 'view giu security_invoker');
end $$;
do $$ begin if exists (select 1 from _t where ok is distinct from true) then raise exception 'danh_gia_test: co kiem tra that bai'; end if; end $$;
select * from _t order by 2;

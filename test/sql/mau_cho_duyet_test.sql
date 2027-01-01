-- SPEC-032: chạy SAU migration, trong giao dịch ROLLBACK (xem run_mau_cho_duyet_test.sh). Các dòng CD-* là dữ liệu giả.
create temp table _t(ok boolean, name text);
create temp table _u as select (select id from public.profiles where role::text = 'admin' order by id limit 1) ad, p.id th, p.unit_id dv, u.maphuong ma
  from public.profiles p join public.units u on u.id = p.unit_id where p.role::text = 'csccn' and btrim(u.maphuong) <> '' order by p.id limit 1;
create temp table _n as select count(*) filter (where status = 'approved') duyet, count(*) tong from public.water_reports;
insert into public.water_reports(sample_code, maphuong_temp, status) select 'CD-' || i, ma, (array['approved', 'pending', null])[i] from _u, generate_series(1, 3) i;
create function pg_temp.dem(v text, dk text) returns text language plpgsql as $$ declare r text; begin
  begin
    perform set_config('request.jwt.claims', case v when 'anon' then '{"role":"anon"}' else json_build_object('sub', (select case v when 'admin' then ad else th end from pg_temp._u), 'role', 'authenticated')::text end, true);
    perform set_config('role', case v when 'anon' then 'anon' else 'authenticated' end, true);
    execute dk into r;
  exception when others then r := sqlstate; end;
  perform set_config('role', 'postgres', true); return r; end $$;
insert into _t select pg_temp.dem('anon', 'select string_agg(sample_code, '','' order by sample_code) from public.' || b || ' where sample_code like ''CD-%''') = 'CD-1', 'anon chi thay mau da duyet: ' || b from unnest(array['water_reports', 'view_report_results']) b;
insert into _t select pg_temp.dem('anon', 'select count(*) from public.view_report_results')::bigint = duyet + 1, 'anon van thay du mau da duyet' from _n;
insert into _t select pg_temp.dem('admin', 'select count(*) from public.view_report_results')::bigint = tong + 3, 'admin thay ca mau cho duyet' from _n;
insert into _t select pg_temp.dem('thuong', 'select count(*) from public.water_reports where sample_code like ''CD-%''') = '3', 'quyen doc cua tai khoan thuong khong doi';
insert into _t select pg_temp.dem('anon', 'insert into public.ai_daily_insights default values returning ''duoc''') = '42501', 'anon khong ghi duoc ai_daily_insights';
insert into _t select pg_temp.dem(v, 'with x as (update public.ai_daily_insights set analysis_text = analysis_text returning 1) select count(*) from x') in ('0', '42501'), v || ' khong sua duoc ai_daily_insights' from unnest(array['anon', 'thuong']) v;
insert into _t select pg_temp.dem('admin', format('insert into public.water_reports(sample_code, maphuong_temp, status) values (''CD-2'', %L, ''approved'') on conflict (sample_code) do update set status = excluded.status returning status', ma)) = 'approved', 'admin ghi de thi mau cho duyet thanh da duyet' from _u;

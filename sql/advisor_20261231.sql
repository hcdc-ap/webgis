-- SPEC-029: xử lý cảnh báo Supabase Advisor. Chạy lại được, nhưng PHẢI chạy tiếp sql/xem_mau_theo_don_vi_20261231.sql (SPEC-031). Quay lui: sql/advisor_20261231_quay_lui.sql
begin;
set local lock_timeout = '5s';

-- 1. Chính sách đọc trùng với "Admin write" (ALL, cùng điều kiện) -> bỏ
do $$ declare t text; begin
  foreach t in array array['monitoring_points','plan_points','point_attribute_versions','point_attributes',
    'sampling_capacity_tiers','sampling_plans','sampling_quota_config','ward_water_unit','water_source_stations','water_units'] loop
    execute format('drop policy if exists %I on public.%I', 'Admin read '||t, t);
  end loop;
  -- Bảng có chính sách đọc riêng: tách "Admin write" (ALL) thành ba lệnh ghi
  foreach t in array array['criteria_weights','water_facility_adjustments','water_wholesale_links'] loop
    execute format('drop policy if exists %I on public.%I', 'Admin write '||t, t);
    execute format('drop policy if exists %I on public.%I', 'Admin insert '||t, t);
    execute format('drop policy if exists %I on public.%I', 'Admin update '||t, t);
    execute format('drop policy if exists %I on public.%I', 'Admin delete '||t, t);
    execute format($p$create policy %I on public.%I for insert to authenticated with check ((select role from public.profiles where id = (select auth.uid()))::text = 'admin')$p$, 'Admin insert '||t, t);
    execute format($p$create policy %I on public.%I for update to authenticated using ((select role from public.profiles where id = (select auth.uid()))::text = 'admin') with check ((select role from public.profiles where id = (select auth.uid()))::text = 'admin')$p$, 'Admin update '||t, t);
    execute format($p$create policy %I on public.%I for delete to authenticated using ((select role from public.profiles where id = (select auth.uid()))::text = 'admin')$p$, 'Admin delete '||t, t);
  end loop;
end $$;
drop policy if exists "Allow authenticated read access" on public.ai_daily_insights; -- đã có "Public read"

drop policy if exists "Admins have full access" on public.water_reports;
drop policy if exists "Users can view their own unit data" on public.water_reports;
drop policy if exists "Users can insert their own unit data" on public.water_reports;
drop policy if exists "Admin or own unit read" on public.water_reports;
drop policy if exists "Admin or own unit insert" on public.water_reports;
drop policy if exists "Admin update water_reports" on public.water_reports;
drop policy if exists "Admin delete water_reports" on public.water_reports;
create policy "Admin or own unit read" on public.water_reports for select to authenticated
  using ((select role from public.profiles where id = (select auth.uid()))::text = 'admin'
      or unit_id = (select unit_id from public.profiles where id = (select auth.uid())));
create policy "Admin or own unit insert" on public.water_reports for insert to authenticated
  with check ((select role from public.profiles where id = (select auth.uid()))::text = 'admin'
      or unit_id = (select unit_id from public.profiles where id = (select auth.uid())));
create policy "Admin update water_reports" on public.water_reports for update to authenticated
  using ((select role from public.profiles where id = (select auth.uid()))::text = 'admin')
  with check ((select role from public.profiles where id = (select auth.uid()))::text = 'admin');
create policy "Admin delete water_reports" on public.water_reports for delete to authenticated
  using ((select role from public.profiles where id = (select auth.uid()))::text = 'admin');

-- 2. Các chính sách còn gọi auth.uid() theo từng dòng -> bọc trong select (chạy lại không bọc hai lần)
do $$ declare p record; begin
  for p in select tablename, policyname, qual, with_check from pg_policies
           where schemaname = 'public' and coalesce(qual,'')||coalesce(with_check,'') ~ 'auth\.uid\(\)'
             and coalesce(qual,'')||coalesce(with_check,'') !~* 'select auth\.uid\(\)' loop
    execute format('alter policy %I on public.%I', p.policyname, p.tablename)
      || coalesce(' using ('||replace(p.qual,'auth.uid()','(select auth.uid())')||')','')
      || coalesce(' with check ('||replace(p.with_check,'auth.uid()','(select auth.uid())')||')','');
  end loop;
end $$;

-- 3. Bảng chỉ hàm DEFINER/service_role dùng: ghi rõ là từ chối
do $$ declare t text; begin
  foreach t in array array['delphi_expert_tokens','delphi_kenh_khoa','notifications','research_doi_chieu_ban_do','research_kenh_khoa'] loop
    execute format('drop policy if exists "Khong truy cap truc tiep" on public.%I', t);
    execute format('create policy "Khong truy cap truc tiep" on public.%I as restrictive for all to anon, authenticated using (false) with check (false)', t);
  end loop;
end $$;

-- 4. Hàm
alter function public.validate_ahp_submission() set search_path = public, pg_temp;
revoke execute on function public.handle_new_user() from public, anon, authenticated;   -- chỉ trigger gọi
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;   -- chỉ event trigger gọi
alter function public.get_reports_hcdc(text, text) security invoker;

-- 5. Materialized view: lưới rủi ro sang lược đồ không mở qua API, web vẫn đọc cùng tên qua view
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated, service_role;
do $$ begin
  if to_regclass('private.mv_risk_hexagons') is null then
    alter materialized view public.mv_risk_hexagons set schema private;
  end if;
end $$;
revoke all on private.mv_risk_hexagons from public, anon, authenticated;
grant select on private.mv_risk_hexagons to authenticated;
create or replace view public.mv_risk_hexagons with (security_invoker = on) as select * from private.mv_risk_hexagons;
revoke all on public.mv_risk_hexagons from public, anon, authenticated;
grant select on public.mv_risk_hexagons to authenticated, service_role;
create or replace function public.refresh_risk_views() returns void language plpgsql set search_path to 'public' as $f$
begin
  set local statement_timeout = '300s';
  refresh materialized view private.mv_risk_hexagons;
end $f$;
revoke execute on function public.refresh_risk_views() from public, anon, authenticated;
grant execute on function public.refresh_risk_views() to service_role;
revoke all on public.mv_report_results from public, anon, authenticated;

-- 6. Extension
alter extension vector set schema extensions;
alter extension unaccent set schema extensions;
alter function public.match_knowledge(extensions.vector, double precision, integer) set search_path = public, extensions;

-- 7. Chỉ mục
drop index if exists public.idx_epi_diarrhea_geom, public.idx_epidemic_geom, public.idx_ward_stats_geom, public.idx_mv_fail_samples;
create index if not exists idx_plan_points_unit_code on public.plan_points(unit_code);
create index if not exists idx_research_dataset_samples_diem on public.research_dataset_samples(dataset_id, diem_id);
create index if not exists idx_research_points_lock_id on public.research_points(lock_id);
create index if not exists idx_sampling_quota_config_unit_code on public.sampling_quota_config(unit_code);
create index if not exists idx_ward_water_unit_unit_code on public.ward_water_unit(unit_code);
create index if not exists idx_water_source_stations_unit_code on public.water_source_stations(unit_code);
create index if not exists idx_water_wholesale_links_unit_code on public.water_wholesale_links(unit_code);

-- 8. spatial_ref_sys: không bật được RLS (thuộc supabase_admin), nhưng anon đang có quyền ghi -> chặn bằng trigger
create or replace function public._chan_ghi_spatial_ref_sys() returns trigger language plpgsql set search_path = pg_catalog, pg_temp as $f$
begin
  if current_user in ('anon', 'authenticated') then raise exception 'spatial_ref_sys: chi doc' using errcode = '42501'; end if;
  return null;
end $f$;
revoke execute on function public._chan_ghi_spatial_ref_sys() from public, anon, authenticated;
-- "or replace": postgres có quyền TRIGGER nhưng không phải chủ bảng nên không DROP TRIGGER được
create or replace trigger trg_chan_ghi before insert or update or delete or truncate on public.spatial_ref_sys
  for each statement execute function public._chan_ghi_spatial_ref_sys();

-- 9. (Câu hỏi 1) Dữ liệu dịch tễ: chỉ admin đọc
drop policy if exists "Allow public read" on public.epidemic_diarrhea;
drop policy if exists "Admin read epidemic_diarrhea" on public.epidemic_diarrhea;
create policy "Admin read epidemic_diarrhea" on public.epidemic_diarrhea for select to authenticated
  using ((select role from public.profiles where id = (select auth.uid()))::text = 'admin');
commit;

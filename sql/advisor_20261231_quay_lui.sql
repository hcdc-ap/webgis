-- SPEC-029: QUAY LUI advisor_20261231.sql về trạng thái đo ngày 2026-12-31.
-- CẢNH BÁO: nới lại quyền đọc, ghi của một số bảng; chỉ dùng khi có sự cố và phải siết lại ngay.
-- Thứ tự quay lui: SPEC-031, rồi 030, rồi 029 (ngược thứ tự áp). Quay lui SPEC-029 một mình làm mất quyền xem theo mã đơn vị.
begin;
set local lock_timeout = '5s';

-- 1. Chính sách
drop policy if exists "Admin insert criteria_weights" on public.criteria_weights;
drop policy if exists "Admin update criteria_weights" on public.criteria_weights;
drop policy if exists "Admin delete criteria_weights" on public.criteria_weights;
drop policy if exists "Admin insert water_facility_adjustments" on public.water_facility_adjustments;
drop policy if exists "Admin update water_facility_adjustments" on public.water_facility_adjustments;
drop policy if exists "Admin delete water_facility_adjustments" on public.water_facility_adjustments;
drop policy if exists "Admin insert water_wholesale_links" on public.water_wholesale_links;
drop policy if exists "Admin update water_wholesale_links" on public.water_wholesale_links;
drop policy if exists "Admin delete water_wholesale_links" on public.water_wholesale_links;
drop policy if exists "Admin or own unit read" on public.water_reports;
drop policy if exists "Admin or own unit insert" on public.water_reports;
drop policy if exists "Admin update water_reports" on public.water_reports;
drop policy if exists "Admin delete water_reports" on public.water_reports;
drop policy if exists "Admin read epidemic_diarrhea" on public.epidemic_diarrhea;
drop policy if exists "Khong truy cap truc tiep" on public.delphi_expert_tokens;
drop policy if exists "Khong truy cap truc tiep" on public.delphi_kenh_khoa;
drop policy if exists "Khong truy cap truc tiep" on public.notifications;
drop policy if exists "Khong truy cap truc tiep" on public.research_doi_chieu_ban_do;
drop policy if exists "Khong truy cap truc tiep" on public.research_kenh_khoa;
drop policy if exists "Admin read ahp_submissions" on public.ahp_submissions;
create policy "Admin read ahp_submissions" on public.ahp_submissions for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Allow authenticated read access" on public.ai_daily_insights;
create policy "Allow authenticated read access" on public.ai_daily_insights for SELECT to authenticated using (true);
drop policy if exists "Admin insert analysis_runs" on public.analysis_runs;
create policy "Admin insert analysis_runs" on public.analysis_runs for INSERT to public with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read analysis_runs" on public.analysis_runs;
create policy "Admin read analysis_runs" on public.analysis_runs for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin write criteria_weights" on public.criteria_weights;
create policy "Admin write criteria_weights" on public.criteria_weights for ALL to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin update delphi_criteria" on public.delphi_criteria;
create policy "Admin update delphi_criteria" on public.delphi_criteria for UPDATE to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read delphi_experts" on public.delphi_experts;
create policy "Admin read delphi_experts" on public.delphi_experts for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin update delphi_experts" on public.delphi_experts;
create policy "Admin update delphi_experts" on public.delphi_experts for UPDATE to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin insert delphi_responses" on public.delphi_responses;
create policy "Admin insert delphi_responses" on public.delphi_responses for INSERT to public with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read delphi_responses" on public.delphi_responses;
create policy "Admin read delphi_responses" on public.delphi_responses for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin update delphi_responses" on public.delphi_responses;
create policy "Admin update delphi_responses" on public.delphi_responses for UPDATE to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Allow public read" on public.epidemic_diarrhea;
create policy "Allow public read" on public.epidemic_diarrhea for SELECT to anon, authenticated using (true);
drop policy if exists "Admin read monitoring_points" on public.monitoring_points;
create policy "Admin read monitoring_points" on public.monitoring_points for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin write monitoring_points" on public.monitoring_points;
create policy "Admin write monitoring_points" on public.monitoring_points for ALL to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read plan_points" on public.plan_points;
create policy "Admin read plan_points" on public.plan_points for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin write plan_points" on public.plan_points;
create policy "Admin write plan_points" on public.plan_points for ALL to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read point_attribute_versions" on public.point_attribute_versions;
create policy "Admin read point_attribute_versions" on public.point_attribute_versions for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin write point_attribute_versions" on public.point_attribute_versions;
create policy "Admin write point_attribute_versions" on public.point_attribute_versions for ALL to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read point_attributes" on public.point_attributes;
create policy "Admin read point_attributes" on public.point_attributes for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin write point_attributes" on public.point_attributes;
create policy "Admin write point_attributes" on public.point_attributes for ALL to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile" on public.profiles for SELECT to public using ((auth.uid() = id));
drop policy if exists "Admin read research_dataset_samples" on public.research_dataset_samples;
create policy "Admin read research_dataset_samples" on public.research_dataset_samples for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read research_datasets" on public.research_datasets;
create policy "Admin read research_datasets" on public.research_datasets for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read research_locks" on public.research_locks;
create policy "Admin read research_locks" on public.research_locks for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read research_lop_nguon" on public.research_lop_nguon;
create policy "Admin read research_lop_nguon" on public.research_lop_nguon for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read research_points" on public.research_points;
create policy "Admin read research_points" on public.research_points for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read research_toado_de_xuat" on public.research_toado_de_xuat;
create policy "Admin read research_toado_de_xuat" on public.research_toado_de_xuat for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read sampling_capacity_tiers" on public.sampling_capacity_tiers;
create policy "Admin read sampling_capacity_tiers" on public.sampling_capacity_tiers for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin write sampling_capacity_tiers" on public.sampling_capacity_tiers;
create policy "Admin write sampling_capacity_tiers" on public.sampling_capacity_tiers for ALL to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read sampling_plans" on public.sampling_plans;
create policy "Admin read sampling_plans" on public.sampling_plans for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin write sampling_plans" on public.sampling_plans;
create policy "Admin write sampling_plans" on public.sampling_plans for ALL to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read sampling_quota_config" on public.sampling_quota_config;
create policy "Admin read sampling_quota_config" on public.sampling_quota_config for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin write sampling_quota_config" on public.sampling_quota_config;
create policy "Admin write sampling_quota_config" on public.sampling_quota_config for ALL to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read ward_water_unit" on public.ward_water_unit;
create policy "Admin read ward_water_unit" on public.ward_water_unit for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin write ward_water_unit" on public.ward_water_unit;
create policy "Admin write ward_water_unit" on public.ward_water_unit for ALL to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin write water_facility_adjustments" on public.water_facility_adjustments;
create policy "Admin write water_facility_adjustments" on public.water_facility_adjustments for ALL to authenticated using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admins have full access" on public.water_reports;
create policy "Admins have full access" on public.water_reports for ALL to authenticated using ((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())) = 'admin'::user_role));
drop policy if exists "Users can insert their own unit data" on public.water_reports;
create policy "Users can insert their own unit data" on public.water_reports for INSERT to authenticated with check ((unit_id = ( SELECT profiles.unit_id FROM profiles WHERE (profiles.id = auth.uid()))));
drop policy if exists "Users can view their own unit data" on public.water_reports;
create policy "Users can view their own unit data" on public.water_reports for SELECT to authenticated using ((unit_id = ( SELECT profiles.unit_id FROM profiles WHERE (profiles.id = auth.uid()))));
drop policy if exists "Admin read water_source_stations" on public.water_source_stations;
create policy "Admin read water_source_stations" on public.water_source_stations for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin write water_source_stations" on public.water_source_stations;
create policy "Admin write water_source_stations" on public.water_source_stations for ALL to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin read water_units" on public.water_units;
create policy "Admin read water_units" on public.water_units for SELECT to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin write water_units" on public.water_units;
create policy "Admin write water_units" on public.water_units for ALL to public using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));
drop policy if exists "Admin write water_wholesale_links" on public.water_wholesale_links;
create policy "Admin write water_wholesale_links" on public.water_wholesale_links for ALL to authenticated using (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text)) with check (((( SELECT profiles.role FROM profiles WHERE (profiles.id = auth.uid())))::text = 'admin'::text));

-- 2. Hàm
alter function public.validate_ahp_submission() reset search_path;
grant execute on function public.handle_new_user(), public.rls_auto_enable(), public.refresh_risk_views() to public, anon, authenticated;
alter function public.get_reports_hcdc(text, text) security definer;
drop function if exists public._chan_ghi_spatial_ref_sys() cascade; -- kéo theo trigger trg_chan_ghi

-- 3. Materialized view
drop view if exists public.mv_risk_hexagons;
alter materialized view private.mv_risk_hexagons set schema public;
do $$ begin drop schema private; exception when dependent_objects_still_exist then raise notice 'giu luoc do private: con doi tuong khac'; end $$;
grant select on public.mv_risk_hexagons, public.mv_report_results to public, anon, authenticated;
create or replace function public.refresh_risk_views() returns void language plpgsql set search_path to 'public' as $f$
BEGIN
  -- Nâng giới hạn thời gian chạy lên 5 phút cho tác vụ này
  SET LOCAL statement_timeout = '300s';
  REFRESH MATERIALIZED VIEW public.mv_risk_hexagons;
END;
$f$;

-- 4. Extension
alter extension vector set schema public;
alter extension unaccent set schema public;
alter function public.match_knowledge(public.vector, double precision, integer) set search_path = public;

-- 5. Chỉ mục
drop index if exists public.idx_plan_points_unit_code;
drop index if exists public.idx_research_dataset_samples_diem;
drop index if exists public.idx_research_points_lock_id;
drop index if exists public.idx_sampling_quota_config_unit_code;
drop index if exists public.idx_ward_water_unit_unit_code;
drop index if exists public.idx_water_source_stations_unit_code;
drop index if exists public.idx_water_wholesale_links_unit_code;
create index if not exists idx_epi_diarrhea_geom on public.epidemic_diarrhea using gist (geom);
create index if not exists idx_epidemic_geom on public.epidemic_diarrhea using gist (geom);
create index if not exists idx_ward_stats_geom on public.hcm_ward_stats using gist (geom);
create index if not exists idx_mv_fail_samples on public.mv_report_results using btree (hl_vs) where (hl_vs = 'K'::text);
commit;

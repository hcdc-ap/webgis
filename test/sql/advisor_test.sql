-- SPEC-029: kiểm SAU migration (đã áp hai lần), cùng giao dịch, rồi ROLLBACK.
select pg_temp.do_quyen('sau');

-- 1. Ma trận quyền chỉ được đổi đúng các ô đã duyệt (mục 4.2 và câu hỏi 1)
create temp table _doi as
  select coalesce(a.vai, b.vai) vai, coalesce(a.bang, b.bang) bang, coalesce(a.viec, b.viec) viec, a.kq truoc, b.kq sau
  from (select * from _q where pha = 'truoc') a full join (select * from _q where pha = 'sau') b using (vai, bang, viec)
  where a.kq is distinct from b.kq;
insert into _t select count(*) = 0, 'ma tran quyen: khong doi ngoai pham vi: ' || coalesce(string_agg(concat_ws(' ', vai, bang, viec, truoc, '->', sau), '; '), '0')
  from _doi where not (
       (bang = 'mv_risk_hexagons' and vai = 'anon' and sau = 'loi 42501')
    or (bang = 'mv_report_results' and sau = 'loi 42501')
    or (bang = 'epidemic_diarrhea' and vai <> 'admin' and viec = 'doc' and sau = '0')
    or (bang = 'spatial_ref_sys' and viec <> 'doc' and sau = 'loi 42501'));
insert into _t select (select count(*) from _q where pha = 'truoc') > 300, 'ma tran quyen: so o da do ' || (select count(*) from _q where pha = 'truoc');
insert into _t select count(*) = 2 and bool_and(sau = '0'), 'epidemic_diarrhea: anon va thuong khong doc duoc dong nao' from _doi where bang = 'epidemic_diarrhea' and viec = 'doc';
insert into _t select kq::int > 0, 'epidemic_diarrhea: admin van doc ' || kq from _q where pha = 'sau' and vai = 'admin' and bang = 'epidemic_diarrhea' and viec = 'doc';
insert into _t select count(*) = 9 and bool_and(kq = 'loi 42501'), 'spatial_ref_sys: ba vai deu bi chan sua, xoa, them' from _q where pha = 'sau' and bang = 'spatial_ref_sys' and viec <> 'doc';
insert into _t select pg_temp.thu(v, 'truncate public.spatial_ref_sys') like 'loi%', 'spatial_ref_sys: chan truncate, ' || v from unnest(array['anon','thuong']) v;

-- 2. water_reports theo đơn vị
insert into _t select kq::bigint >= 3 and kq::bigint = (select count(*) from public.water_reports w where w.unit_id = u.unit_id), 'water_reports: thuong chi thay don vi minh ' || kq
  from _q, _u u where u.vai = 'thuong' and pha = 'sau' and _q.vai = 'thuong' and bang = 'water_reports' and viec = 'doc';
insert into _t select pg_temp.thu('thuong', format('insert into public.water_reports(unit_id, sample_code) values (%L, ''ADV-TEST'')', unit_id)) = '1', 'water_reports: thuong them duoc cho don vi minh' from _u where vai = 'thuong';
insert into _t select pg_temp.thu('thuong', format('insert into public.water_reports(unit_id, sample_code) values (%L, ''ADV-TEST'')', x.id)) = 'loi 42501', 'water_reports: thuong bi chan them cho don vi khac'
  from (select n.id from public.units n, _u u where u.vai = 'thuong' and n.id <> u.unit_id limit 1) x;
insert into _t select pg_temp.thu('admin', format('insert into public.water_reports(unit_id, sample_code) values (%L, ''ADV-TEST'')', x.id)) = '1', 'water_reports: admin them duoc cho moi don vi'
  from (select n.id from public.units n, _u u where u.vai = 'admin' and n.id is distinct from u.unit_id limit 1) x;
insert into _t select pg_temp.thu('thuong', $$select count(*) from public.get_reports_hcdc('2020-01-01','2030-01-01') r where r.unit_id is distinct from (select unit_id from public.profiles where id = auth.uid())$$) = '0', 'get_reports_hcdc: thuong khong thay don vi khac';
insert into _t select pg_temp.thu('thuong', $$select count(*) from public.get_reports_hcdc('2020-01-01','2030-01-01')$$) = '3', 'get_reports_hcdc: thuong thay du 3 mau don vi minh';
insert into _t select pg_temp.thu('anon', $$select count(*) from public.get_reports_hcdc('2020-01-01','2030-01-01')$$)::bigint > 0, 'get_reports_hcdc: anon van dung duoc';

-- 3. Trigger còn chạy sau khi thu quyền hàm
insert into auth.users(id, email) values ('00000000-0000-4000-8000-0000000adb01', 'advisor@test.invalid');
insert into _t select count(*) = 1, 'handle_new_user: van tao profiles tyt' from public.profiles where id = '00000000-0000-4000-8000-0000000adb01' and role = 'tyt';
create table public._adv_bang_moi(a int);
insert into _t select relrowsecurity, 'rls_auto_enable: bang moi van tu bat RLS' from pg_class where oid = 'public._adv_bang_moi'::regclass;
drop table public._adv_bang_moi;
insert into _t select pg_temp.thu(v, 'select public.refresh_risk_views()') = 'loi 42501', 'refresh_risk_views: bi chan, ' || v from unnest(array['anon','admin']) v;

-- 4. Đường chạy của service_role (pipeline, chatbot)
set local role service_role;
do $$ declare n int; begin
  perform public.refresh_risk_views();
  perform count(*) from public.mv_risk_hexagons;
  select count(*) into n from public.match_knowledge((select embedding from public.hcdc_knowledge where embedding is not null limit 1), 0.2, 5);
  if n = 0 then raise exception 'match_knowledge khong tra dong nao'; end if;
  perform count(*) from public.epidemic_diarrhea;
end $$;
set local role postgres;
insert into _t values (true, 'service_role: refresh_risk_views, match_knowledge, epidemic_diarrhea chay duoc');
insert into _t select pg_temp.thu('admin', 'select count(*) from public.get_optimized_sampling_points_v5(''{}'', 20, 1, ''{}'', true, true)')::int > 0, 'get_optimized_sampling_points_v5: van tra diem';

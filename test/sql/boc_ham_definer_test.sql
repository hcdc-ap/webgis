-- SPEC-030: kiểm SAU migration, cùng giao dịch, rồi ROLLBACK.
select pg_temp.do_ham('sau');
insert into _t select count(*) = 0, '22 ham: ket qua va loi y het truoc khi boc, ba vai: ' || coalesce(string_agg(concat_ws(' ', ham, vai, ca, a.kq, '=>', b.kq), '; '), '0')
  from (select * from _h where pha = 'truoc') a full join (select * from _h where pha = 'sau') b using (ham, vai, ca) where a.kq is distinct from b.kq;
insert into _t select count(*) = 6 * (select count(*) from _q0), 'so luot goi da so: ' || count(*) from _h where pha = 'sau';
insert into _t select count(*) >= 5, 'admin nhan ket qua that (khong chi so loi): ' || count(*) from _h where pha = 'sau' and vai = 'admin' and ca = 'du tham so' and kq like 'kq %';
insert into _t select count(*) = 0, 'anon va thuong khong lay duoc gi: ' || coalesce(string_agg(ham || ' ' || vai || ' ' || kq, '; '), '0') from _h where pha = 'sau' and vai <> 'admin' and kq like 'kq %';
insert into _t select count(*) in (22, 23) and bool_and(q.a = has_function_privilege('anon', p.oid, 'execute') and has_function_privilege('authenticated', p.oid, 'execute') and q.c = has_function_privilege('service_role', p.oid, 'execute')
    and q.ts = pg_get_function_arguments(p.oid) and q.tv = pg_get_function_result(p.oid) and q.vo = p.provolatile and not p.prosecdef),
  'chu ky, quyen, kieu tra ve giu nguyen: ' || count(*) from _q0 q join pg_proc p on p.proname = q.proname and p.pronamespace = 'public'::regnamespace;
insert into _t select count(*) = 0, 'khong con ham DEFINER nam o public (tru PostGIS): ' || coalesce(string_agg(proname, ','), '0') from pg_proc p
  where pronamespace = 'public'::regnamespace and prosecdef and has_function_privilege('authenticated', oid, 'execute') and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e');

-- water_reports: tự duyệt
create temp table _w(vai text, ta text, cot text, gt text, cho boolean);
insert into _w values ('thuong','mac dinh','','',true), ('thuong','status=pending',', status',', ''pending''',true), ('thuong','status=approved',', status',', ''approved''',false),
  ('thuong','status=null',', status',', null',false), ('thuong','nguoi_duyet',', nguoi_duyet',', ''gia''',false), ('thuong','ghi_chu_admin',', ghi_chu_admin',', ''gia''',false), ('admin','approved',', status, nguoi_duyet',', ''approved'', ''a''',true);
insert into _t select (pg_temp.thu(w.vai, format('insert into public.water_reports(unit_id, sample_code%s) values (%L, ''BOC-TEST''%s)', cot, u.unit_id, gt)) = case when cho then '1' else 'loi 42501' end),
  'nop mau ' || w.vai || ' ' || ta from _w w join _u u using (vai);
insert into _t select pg_temp.thu('admin', 'insert into public.water_reports(sample_code, status) select sample_code, ''approved'' from public.water_reports order by id limit 5 on conflict (sample_code) do update set status = excluded.status') = '5', 'admin ghi de mau bang upsert nhu web';
insert into _t select pg_temp.thu('thuong', 'update public.water_reports set status = ''approved'' where unit_id = (select unit_id from public.profiles where id = auth.uid())') = '0', 'thuong khong sua duoc mau da nop';

-- SPEC-031: chạy SAU migration, trong giao dịch ROLLBACK (xem run_xem_mau_theo_don_vi_test.sh).
create temp table _t(ok boolean, name text);
-- Kỳ vọng tính độc lập bằng quyền postgres, cho MỌI tài khoản thường
create temp table _ky_vong as
  select p.id, p.role::text vai, count(w.id) n, coalesce(sum(hashtext(w.id::text)::bigint), 0) bam, count(*) filter (where w.id is not null and x.id <> p.unit_id) them
  from public.profiles p join public.units u on u.id = p.unit_id
  join public.units x on x.id = p.unit_id or (p.role::text = 'tyt' and x.mode = 'noikiem' and btrim(x.ward_commune) ilike btrim(u.ward_commune))
  left join public.water_reports w on btrim(w.maphuong_temp) ilike replace(btrim(x.maphuong), '_', '\_')
  where p.role::text <> 'admin' group by 1, 2;
create temp table _thay(id uuid, n bigint, bam numeric, ms numeric);
create function pg_temp.vao(u uuid) returns void language plpgsql as $$ begin
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true); end $$;
create function pg_temp.nop(u uuid, dv uuid, ma text, them text default '') returns text language plpgsql as $$ declare r text; begin
  begin perform pg_temp.vao(u);
    execute format('insert into public.water_reports(unit_id, maphuong_temp, sample_code%s) values (%L, %L, ''XM-TEST''%s)', case when them = '' then '' else ', status' end, dv, ma, them);
    raise exception using errcode = 'ZZ999';
  exception when others then r := case sqlstate when 'ZZ999' then 'duoc' else sqlstate end; end;
  perform set_config('role', 'postgres', true); return r; end $$;
do $$ declare r record; a bigint; b numeric; t timestamptz; begin
  for r in select id from pg_temp._ky_vong loop
    perform pg_temp.vao(r.id); t := clock_timestamp();
    select count(*), coalesce(sum(hashtext(id::text)::bigint), 0) into a, b from public.view_report_results;
    perform set_config('role', 'postgres', true);
    insert into pg_temp._thay values (r.id, a, b, extract(epoch from clock_timestamp() - t) * 1000);
  end loop; end $$;
insert into _t select count(*) = 0, 'moi tai khoan thay dung tap mau ky vong, sai: ' || count(*) from _ky_vong k left join _thay t using (id) where t.n is distinct from k.n or t.bam is distinct from k.bam;
insert into _t select count(*) = (select count(*) from public.profiles where role::text <> 'admin'), 'da kiem du tai khoan: ' || count(*) from _thay;
insert into _t select count(*) filter (where vai = 'tyt' and them > 0) > 0 and count(*) filter (where vai <> 'tyt' and them > 0) = 0, 'chi tram y te thay them mau noi kiem: ' || count(*) filter (where them > 0) || ' tram, ' || sum(them) || ' mau' from _ky_vong;
insert into _t select max(ms) < 1000, 'cham nhat ' || round(max(ms)) || ' ms (gioi han 8000)' from _thay;

create temp table _k as select t.id tyt, t.unit_id dv_tyt, a.maphuong ma_tyt, c.id coso, c.unit_id dv_coso, b.maphuong ma_coso
  from public.profiles t join public.units a on a.id = t.unit_id join public.units b on b.mode = 'noikiem' and b.ward_commune = a.ward_commune join public.profiles c on c.unit_id = b.id and c.role::text = 'csccn'
  where t.role::text = 'tyt' order by t.id, c.id limit 1;
insert into _t select pg_temp.nop(tyt, dv_tyt, ma_tyt) = 'duoc', 'tram nop mau cua minh' from _k;
insert into _t select pg_temp.nop(coso, dv_coso, ma_coso) = 'duoc', 'co so nop mau cua minh' from _k;
insert into _t select pg_temp.nop(tyt, dv_tyt, ma_coso) = '42501', 'tram bi chan nop thay co so' from _k;
insert into _t select pg_temp.nop(coso, dv_coso, ma_tyt) = '42501', 'co so bi chan nop thay tram' from _k;
insert into _t select pg_temp.nop(tyt, dv_tyt, null) = '42501', 'chan nop khong co ma' from _k;
insert into _t select pg_temp.nop(tyt, dv_tyt, ma_tyt, ', ''approved''') = '42501', 'van chan tu duyet' from _k;

do $$ declare n bigint; a uuid := (select id from public.profiles where role::text = 'admin' order by id limit 1); tong bigint := (select count(*) from public.water_reports); m uuid := gen_random_uuid(); begin
  perform pg_temp.vao(a); select count(*) into n from public.view_report_results; perform set_config('role', 'postgres', true);
  insert into pg_temp._t values (n = tong, 'admin thay du ' || n);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true); perform set_config('role', 'anon', true);
  select count(*) into n from public.view_report_results; perform set_config('role', 'postgres', true);
  insert into pg_temp._t values (n = tong, 'anon khong doi ' || n);
  perform pg_temp.vao(m); select count(*) into n from public.view_report_results; perform set_config('role', 'postgres', true);
  insert into pg_temp._t values (n = 0, 'nguoi khong co ho so/don vi thay 0');
end $$;
-- Mã hoặc tên xã để trống không được coi là trùng nhau
do $$ declare k record; n bigint; g bigint; begin
  select * into k from pg_temp._k; select count(*) into g from public.water_reports where lower(maphuong_temp) = lower(k.ma_tyt);
  update public.units set ward_commune = ' ' where id in (k.dv_tyt, k.dv_coso);
  perform pg_temp.vao(k.tyt); select count(*) into n from public.view_report_results; perform set_config('role', 'postgres', true);
  insert into pg_temp._t values (n = g, 'xa de trong: tram chi thay mau cua minh ' || n);
  update public.units set maphuong = ' ' where id = k.dv_tyt;
  insert into pg_temp._t values (pg_temp.nop(k.tyt, k.dv_tyt, ' ') = '42501', 'ma de trong: chan nop');
end $$;
insert into _t select count(*) = 15, 'du so muc kiem: ' || count(*) from _t;
select count(*) filter (where ok) dat, count(*) filter (where ok is not true) loi, jsonb_agg(name order by name) filter (where ok is not true) muc_loi, jsonb_agg(name order by name) filter (where ok) muc_dat from _t;

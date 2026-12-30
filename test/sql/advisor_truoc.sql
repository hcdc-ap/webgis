-- SPEC-029: hàm đo dùng chung, chạy TRƯỚC migration, trong giao dịch ROLLBACK (xem run_advisor_test.sh).
create temp table _t(ok boolean, name text);
create temp table _q(pha text, vai text, bang text, viec text, kq text);
create temp table _v(pha text, k text, v text);
create temp table _u as
  select 'anon' vai, null::uuid id, null::uuid unit_id union all
  (select 'thuong', p.id, p.unit_id from public.profiles p where p.role <> 'admin' and p.unit_id is not null order by p.id limit 1) union all
  (select 'admin', p.id, p.unit_id from public.profiles p where p.role = 'admin' order by p.id limit 1);

-- Chưa mẫu nào gắn đơn vị của người dùng thường: gán tạm 3 mẫu trong giao dịch để kiểm nhánh "đơn vị mình".
update public.water_reports set unit_id = (select unit_id from _u where vai = 'thuong') where id in (select id from public.water_reports order by id limit 3);

create function pg_temp.dong_vai(v text) returns void language plpgsql as $$
declare u uuid := (select id from pg_temp._u where vai = v);
begin
  if u is null and v <> 'anon' then raise exception 'thieu nguoi dung cho vai %', v; end if;
  perform set_config('request.jwt.claims', case when u is null then '{"role":"anon"}' else json_build_object('sub', u, 'role', 'authenticated')::text end, true);
  perform set_config('role', case when u is null then 'anon' else 'authenticated' end, true);
end $$;

-- Chạy một lệnh dưới vai v, luôn hoàn tác; trả số dòng chạm hoặc mã lỗi.
create function pg_temp.thu(v text, lenh text) returns text language plpgsql as $$
declare n bigint; r text;
begin
  begin
    perform pg_temp.dong_vai(v);
    if lenh ~* '^select' then execute lenh into n; else execute lenh; get diagnostics n = row_count; end if;
    raise exception using errcode = 'ZZ999', message = coalesce(n, 0)::text;
  exception when others then r := case when sqlstate = 'ZZ999' then sqlerrm else 'loi ' || sqlstate end;
  end;
  perform set_config('role', 'postgres', true);
  return r;
end $$;

-- Ma trận quyền: đọc mọi bảng/view, thử ghi mọi bảng của ứng dụng dưới ba vai.
create function pg_temp.do_quyen(p text) returns void language plpgsql as $$
declare r record; v text; c text;
begin
  for r in select cl.relname t, cl.relkind k,
             (select quote_ident(attname) from pg_attribute a where a.attrelid = cl.oid and attnum > 0 and not attisdropped and attgenerated = '' and attidentity = '' order by attnum limit 1) cot,
             (select quote_ident(attname) from pg_attribute a where a.attrelid = cl.oid and attidentity <> '' limit 1) dinh_danh
           from pg_class cl where relnamespace = 'public'::regnamespace and relkind in ('r','v','m')
             and relname not in ('geometry_columns','geography_columns') loop
    foreach v in array array['anon','thuong','admin'] loop
      insert into pg_temp._q values (p, v, r.t, 'doc', pg_temp.thu(v, format('select count(*) from public.%I', r.t)));
      if r.k = 'r' then
        c := format('ctid = (select ctid from public.%I limit 1)', r.t);
        insert into pg_temp._q values
          (p, v, r.t, 'sua', pg_temp.thu(v, format('update public.%I set %s = %s where %s', r.t, r.cot, r.cot, c))),
          (p, v, r.t, 'xoa', pg_temp.thu(v, format('delete from public.%I where %s', r.t, c))),
          (p, v, r.t, 'them', pg_temp.thu(v, case when r.dinh_danh is null then format('insert into public.%I default values', r.t)
             else format('insert into public.%I(%s) overriding system value values (-1)', r.t, r.dinh_danh) end));
      end if;
    end loop;
  end loop;
end $$;

-- Dấu vết lược đồ, quyền (đã sắp xếp) để so sau khi quay lui.
create function pg_temp.dau_vet(p text) returns void language sql as $$
  insert into pg_temp._v
  select p, 'chinh sach ' || tablename || '/' || policyname, concat_ws('|', cmd, roles, qual, with_check) from pg_policies where schemaname in ('public','private')
  union all select p, 'chi muc ' || indexname, indexdef from pg_indexes where schemaname in ('public','private')
  union all select p, 'ham ' || pronamespace::regnamespace || '.' || proname || '(' || pg_get_function_identity_arguments(f.oid) || ')', concat_ws('|', prosecdef, proconfig, md5(regexp_replace(prosrc, '\s+', ' ', 'g')),
      (select string_agg(x::text, ',' order by x::text) from aclexplode(coalesce(proacl, acldefault('f', proowner))) x))
    from pg_proc f where pronamespace::regnamespace::text in ('public','private') and not exists (select 1 from pg_depend d where d.objid = f.oid and d.deptype = 'e')
  union all select p, 'bang ' || relnamespace::regnamespace || '.' || relname, concat_ws('|', relkind, relnamespace::regnamespace, relrowsecurity, reloptions,
      (select string_agg(x::text, ',' order by x::text) from aclexplode(coalesce(relacl, acldefault('r', relowner))) x))
    from pg_class where relnamespace::regnamespace::text in ('public','private') and relkind in ('r','v','m')
  union all select p, 'trigger ' || tgname || ' ' || tgrelid::regclass, pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
  union all select p, 'extension ' || extname, extnamespace::regnamespace::text from pg_extension
  union all select p, 'luoc do ' || nspname, nspacl::text from pg_namespace where nspname !~ '^pg_'
$$;

select pg_temp.dau_vet('truoc');
select pg_temp.do_quyen('truoc');

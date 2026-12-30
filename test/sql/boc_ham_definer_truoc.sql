-- SPEC-030: đo 22 hàm TRƯỚC khi bọc (nạp sau advisor_truoc.sql để dùng pg_temp.thu, _u, _t, dau_vet).
create temp table _h(pha text, ham text, vai text, ca text, kq text);
-- Gọi hàm public dưới một vai, trả md5 toàn bộ kết quả hoặc nguyên văn lỗi; luôn hoàn tác.
create function pg_temp.goi(v text, lenh text) returns text language plpgsql as $$
declare r text;
begin
  begin
    perform pg_temp.dong_vai(v);
    execute format('select coalesce(string_agg(x::text, ''|'' order by x::text), ''rong'') from %s x', lenh) into r;
    raise exception using errcode = 'ZZ999', message = 'kq ' || length(r) || ' ' || md5(r);
  exception when others then r := case when sqlstate = 'ZZ999' then sqlerrm else sqlstate || ' ' || sqlerrm end;
  end;
  perform set_config('role', 'postgres', true);
  return r;
end $$;
create function pg_temp.do_ham(p text) returns void language plpgsql as $$
declare f record; v text; ca text; a text; bo text := (select dataset_id from public.research_points limit 1);
begin
  for f in select p2.oid, p2.proname, p2.proargtypes::oid[] t, p2.proargnames n, p2.pronargs - p2.pronargdefaults bat_buoc, p2.pronargs from pg_proc p2
           where pronamespace = 'public'::regnamespace and proname ~ '^(ahp_(context|submit)|delphi_(admin_links|form_submit|kenh_trang_thai|r2_context|r2_submit)|research_)' and prokind = 'f' and prorettype <> 'trigger'::regtype loop
    foreach v in array array['anon','thuong','admin'] loop
      foreach ca in array array['du tham so','bo tham so mac dinh'] loop
        -- gọi theo TÊN tham số như PostgREST
        select coalesce(string_agg(quote_ident(f.n[array_lower(f.n,1) + o::int - 1]) || ' => ' || case format_type(x, null)
            when 'text' then quote_literal(case when f.n[array_lower(f.n,1) + o::int - 1] = 'p_dataset' then bo else 'SAI' end)
            when 'jsonb' then '''[]''::jsonb' when 'boolean' then 'true' else 'null::' || format_type(x, null) end, ', ' order by o), '')
          into a from unnest(f.t) with ordinality q(x, o) where ca = 'du tham so' or o <= f.bat_buoc;
        insert into pg_temp._h values (p, f.proname, v, ca, pg_temp.goi(v, format('public.%I(%s)', f.proname, a)));
      end loop;
    end loop;
  end loop;
end $$;
select pg_temp.do_ham('truoc');
create temp table _q0 as select 'anon'::text vai, proname, has_function_privilege('anon', oid, 'execute') a, has_function_privilege('authenticated', oid, 'execute') b, has_function_privilege('service_role', oid, 'execute') c,
  pg_get_function_arguments(oid) ts, pg_get_function_result(oid) tv, provolatile vo from pg_proc where pronamespace = 'public'::regnamespace and prosecdef and has_function_privilege('authenticated', oid, 'execute') and proname !~ '^st_';

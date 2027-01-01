# SPEC-029 — Xử lý cảnh báo Supabase Advisor

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai trên CSDL 2026-12-31; commit `34b8e3d` |
| Ngày lập / cập nhật | 2026-12-31 |
| Người đề xuất | Chủ đề tài |
| Người duyệt | Chủ đề tài, 2026-12-31, theo đề xuất ở mục 9 |
| Liên quan | INV-05, INV-11, INV-13; `01` mục 3, 4, 6 |

## 1. Bối cảnh và mục tiêu
`supabase db advisors --linked` ngày 2026-12-31 trả **178 cảnh báo**. Mục tiêu: xóa **139** cảnh báo bằng một migration, giữ nguyên hành vi của web; **39** cảnh báo còn lại có lý do ghi rõ từng loại.

| Cảnh báo | Số | Xử lý | Còn lại |
|---|---|---|---|
| `multiple_permissive_policies` | 71 | Gộp chính sách | 0 |
| `auth_rls_initplan` | 42 | Bọc `(select auth.uid())` | 0 |
| `authenticated_security_definer_function_executable` | 28 | Siết 3 hàm; 22 hàm giữ có chủ đích; 3 hàm PostGIS | 25 |
| `anon_security_definer_function_executable` | 14 | Siết 3 hàm; 8 hàm giữ có chủ đích; 3 hàm PostGIS | 11 |
| `unindexed_foreign_keys` | 7 | Thêm 7 chỉ mục | 0 |
| `rls_enabled_no_policy` | 5 | Thêm chính sách từ chối tường minh | 0 |
| `extension_in_public` | 3 | Chuyển `vector`, `unaccent`; `postgis` không chuyển được | 1 |
| `materialized_view_in_api` | 2 | 1 chuyển lược đồ, 1 thu quyền | 0 |
| `duplicate_index` | 2 | Bỏ 3 chỉ mục trùng | 0 |
| `rls_disabled_in_public` | 1 | `spatial_ref_sys` thuộc `supabase_admin`; chặn ghi bằng trigger | 1 |
| `function_search_path_mutable` | 1 | Đặt `search_path` | 0 |
| `unused_index` | 1 | Bỏ | 0 |
| `auth_leaked_password_protection` | 1 | Người quản trị bật trên Dashboard | 1 |

Bảy chỉ mục khóa ngoại mới có thể hiện thành `unused_index` (INFO) cho đến khi được dùng lần đầu, vì các bảng này nhỏ.

## 2. Phạm vi
**Trong phạm vi:** `sql/advisor_20261231.sql`, test SQL, cập nhật `00`, `01`, `CLAUDE.md`, `README.md`.
**Ngoài phạm vi:** sửa mã web; xóa hàm hay dữ liệu cũ; kiểm JWT của Edge Function `hcdc-chatbot`.

## 3. Bất biến bị ảnh hưởng
| Mục | Ảnh hưởng | Cách giữ / đề xuất đổi |
|---|---|---|
| INV-05 | Viết lại chính sách RLS | Ma trận quyền giữ nguyên, trừ các thay đổi ở mục 4.2 và mục 9 |
| INV-11 | `epidemic_diarrhea` là dữ liệu cần hạn chế | Chỉ admin đọc, xem câu hỏi 1 |
| INV-13 | Có `drop policy`, `drop index` | Không xóa dữ liệu; duyệt spec này là duyệt các lệnh đó |

## 4. Thiết kế
### 4.1. Migration
```sql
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
```

### 4.2. Quyền thay đổi thật
| Đối tượng | Trước | Sau | Căn cứ |
|---|---|---|---|
| `get_reports_hcdc` | Người dùng thường nhận mẫu của mọi đơn vị | Chỉ mẫu đơn vị mình; `anon` và admin như cũ | Mã hiện tại không gọi hàm này |
| `mv_risk_hexagons` | `anon` đọc được | Cần đăng nhập | Từ 05/2026 chỉ `authenticated` đọc |
| `mv_report_results` | `anon`, `authenticated` đọc | Không ai qua API; `get_optimized_sampling_points()` bản cũ ngừng chạy với người dùng | Mã hiện tại dùng bản `_v5` |
| `refresh_risk_views` | Ai cũng gọi được (lệnh làm mới vẫn bị từ chối) | Chỉ `service_role` | Pipeline gọi bằng `service_role` |
| `spatial_ref_sys` | `anon` có quyền sửa, xóa hệ tọa độ | Chỉ đọc | Mất dòng 32648 thì mọi khoảng cách tính sai hoặc lỗi |

### 4.3. Cảnh báo giữ lại
- **30 cảnh báo hàm `DEFINER`** (8 `anon`, 22 `authenticated`): phiếu AHP/Delphi và kênh Google kiểm mã bí mật; hàm `research_*` và `delphi_admin_links` tự kiểm admin. Các bảng phía sau cố ý không cho ghi thẳng, nên đổi sang `INVOKER` sẽ phải mở quyền bảng, kém an toàn hơn.
- **8 cảnh báo PostGIS** (`st_estimatedextent` 6, `extension_in_public` 1, `spatial_ref_sys` 1): thuộc `supabase_admin`, `postgres` không đổi được. Chuyển lược đồ phải nhờ Supabase hỗ trợ và phải sửa `search_path` của mọi hàm không gian.
- **1 cảnh báo mật khẩu lộ**: bật ở Dashboard, phần Authentication; tính năng này có thể cần gói trả phí.

### 4.4. Giao diện và tệp tĩnh
Không áp dụng: web đọc `mv_risk_hexagons` cùng tên, cùng cột.

## 5. Quy tắc nghiệp vụ
Không đổi công thức hay số liệu.

## 6. Bảo mật và quyền riêng tư
- `epidemic_diarrhea` chỉ admin và `service_role` đọc. Web không đọc bảng này; pipeline đọc bằng `service_role`.

## 7. Kế hoạch kiểm thử
| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| SQL + RLS | `test/sql/advisor_test.sql`, `run_advisor_test.sh` | Áp migration hai lần; so ma trận quyền trước/sau cho anon, thường, admin; ghi `water_reports` sai đơn vị bị chặn; `spatial_ref_sys` bị chặn ghi; tạo người dùng vẫn sinh `profiles`; bảng mới vẫn tự bật RLS; `match_knowledge` và `refresh_risk_views` chạy bằng `service_role` | Có (`ROLLBACK`) |
| Hồi quy SQL | Các `test/sql/run_*.sh` | Không vỡ RPC cũ | Có (`ROLLBACK`) |
| Hồi quy | Nhóm 1 trong `CLAUDE.md` | Không vỡ hành vi cũ | Không |
| Sau khi áp | `supabase db advisors --linked` | Còn 39 cảnh báo, cộng tối đa 7 `unused_index` | Chỉ đọc |

## 8. Triển khai và quay lui
Test `ROLLBACK` đạt, được phép, rồi mới áp thật; làm ngoài giờ vì các lệnh khóa bảng trong chốc lát (`lock_timeout` 5 giây thì tự dừng). Trước khi áp, viết tệp SQL quay lui cho **mọi** thay đổi: chính sách, quyền và thuộc tính hàm, chỉ mục, lược đồ của materialized view và extension, quyền trên view, trigger (gỡ bằng `drop function ... cascade`, vì `postgres` không `drop trigger` được trên bảng này). Tệp này được chạy thử trong cùng giao dịch `ROLLBACK`: áp, quay lui, rồi so với trạng thái đầu.

Rủi ro chưa kiểm được khi chưa chạy thử: `postgres` có chuyển được `vector`, `unaccent` hay không. Nếu bị từ chối thì bỏ bước 6 và ghi 2 cảnh báo đó vào mục 4.3.

## 9. Câu hỏi mở
| # | Câu hỏi | Đề xuất | Người quyết |
|---|---|---|---|
| 1 | Quyền đọc `epidemic_diarrhea`? | Chỉ admin | Chủ đề tài |
| 2 | Bỏ quyền ghi công khai `ai_daily_insights`? | Không cần làm: đo lại `pg_policies` thì hai chính sách ghi đã không còn, tài liệu nền ghi lạc hậu. Sửa `00`, `01`, `README.md` | Đã xong |
| 3 | 30 cảnh báo hàm `DEFINER`: giữ và ghi lý do, hay bọc qua lược đồ `private` để hết cảnh báo? | Giữ. Bọc thêm 22 hàm trung gian mà không tăng an toàn | Chủ đề tài |
| 4 | Chính sách ghi `water_reports` (có từ trước) chỉ kiểm đơn vị, nên tài khoản thường gọi thẳng API có thể tự đặt `status = 'approved'`. Sửa ở đây hay spec riêng? | Spec riêng: phải thống nhất luồng nộp và duyệt mẫu trước | Chủ đề tài |

## 10. Tiêu chí hoàn thành
- [x] Spec được duyệt trước khi viết mã
- [x] Test SQL (`ROLLBACK`) và hồi quy đạt, ghi số đạt/lỗi
- [x] Review chéo; từng phát hiện đã kiểm chứng
- [x] Áp thật khi được phép; chạy lại advisor và ghi số còn lại
- [x] `00`, `01`, `CLAUDE.md`, `README.md` cập nhật
- [x] Mục 11 đã điền

## 11. Trạng thái triển khai
**Đã áp thật ngày 2026-12-31 (chủ đề tài duyệt), commit `34b8e3d`.**

- Advisor sau khi áp: 46 cảnh báo (39 giữ lại, 7 `unused_index`).
- Kiểm bằng khóa công khai: `epidemic_diarrhea` trả 0 dòng, `mv_risk_hexagons` và `mv_report_results` bị từ chối, 10 bảng/view công khai khác vẫn đọc được.
- Việc còn mở: bật chặn mật khẩu lộ trên Dashboard; spec riêng cho luồng duyệt mẫu; ba test SQL cũ có số kỳ vọng lạc hậu.

Kết quả chạy thử `ROLLBACK` trước khi áp:

- `run_advisor_test.sh`: 23 mục đạt, 0 lỗi (áp hai lần, ma trận 492 ô quyền, quay lui về đúng trạng thái đầu).
- Đếm bằng bộ quy tắc `splinter` trong cùng kiểu giao dịch: còn 38 cảnh báo cộng 7 `unused_index`; mục mật khẩu nằm ngoài CSDL nên tổng là 39 cộng 7.
- Chuyển `vector`, `unaccent` sang `extensions` chạy được.
- Nhóm 1: 26 tệp test JavaScript đạt, `stats_core.py` hai bản giống nhau. Chưa chạy hai test Python vì không đụng tới phần đó.
- 12 bộ test SQL cũ chạy trên nền migration: 9 đạt; `csccn_active`, `station_source`, `wholesale_links` lỗi giống hệt khi không có migration (dữ liệu đã đổi so với số kỳ vọng ghi cứng trong test).
- Review mã: nhận 5 điểm (mã thoát của test, hai kiểm tra lỏng, quay lui khi `private` còn đối tượng, chính sách từ chối thành `restrictive`). Bỏ 1 điểm của agy về lưới rủi ro: chỉ có số đếm theo ô 500 m, web cần người đăng nhập đọc.

Review chéo bản spec (2026-12-31):
- Codex, `drop trigger` không chạy lại được: đúng, đã đổi sang `create or replace trigger`.
- Codex, kế hoạch quay lui thiếu: đúng, đã mở rộng mục 8.
- Codex, `refresh_risk_views` thiếu quyền: bỏ. ACL đo được cho thấy `service_role` có quyền `MAINTAIN` trên view này và quyền được giữ khi đổi lược đồ; test sẽ kiểm lại.
- agy, lộ lỗ hổng nếu đẩy spec lên sớm: đúng, đã ghi ở mục 6.
- agy, tài khoản thường tự duyệt mẫu: đúng, có từ trước; đưa vào câu hỏi 4.

## 12. Duyệt
Người dùng ghi "duyệt SPEC-029", kèm trả lời bốn câu hỏi ở mục 9.

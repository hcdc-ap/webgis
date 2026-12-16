# SPEC-012 — Chốt 87 cơ sở cấp nước hoạt động cho Kế hoạch 2027 (cột `is_active`, cập nhật `v_csccn`, nạp dữ liệu rà soát)

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai |
| Ngày lập / cập nhật | 2026-12-16 |
| Người đề xuất | Chủ đề tài (yêu cầu), Claude (soạn) |
| Người duyệt | Chủ đề tài, 2026-12-16 (kèm 4 quyết định mục 9) |
| Liên quan | SPEC-007/008/009 (Module 6 đọc `v_csccn`), INV-03, INV-05, INV-06, INV-13; `01` mục 2.1 (`units`) |

## 1. Bối cảnh và mục tiêu
Tệp `docs/dvcn2026_chuan_hoa_supabase_v2.xlsx` (sheet `csccn_update_clean`, 89 dòng) đã chốt **87 cơ sở hoạt động** cho Kế hoạch 2027 và **2 cơ sở loại trừ** (Tân Quý Tây 2: dự phòng; Thuận An: đường ống thuộc CNCN Dĩ An). Mục tiêu: sau migration, `v_csccn` trả đúng **87 dòng, tổng công suất 3.790.956 m³/ngđ**; bảng gốc vẫn giữ 89 dòng `noikiem`.

## 2. Phạm vi
**Trong phạm vi:** (a) thêm 4 cột vào bảng gốc `units`; (b) tạo lại view `v_csccn` có 4 cột mới và lọc `is_active`; (c) nạp 9 trường từ Excel cho 89 dòng theo `id`; (d) test SQL trong giao dịch `ROLLBACK`; (e) cập nhật `01` mục 2.1.
**Ngoài phạm vi:** dùng `capacity_schedule` để tính công suất theo năm (chỉ lưu dữ liệu; Module 6 vẫn đọc `capacity`); sửa `app.js` (bản đồ); xóa/sửa 2 dòng `water_source_stations` cũ; áp thật lên DB vận hành (cần lệnh riêng sau báo cáo kiểm chứng).

## 3. Bất biến và đặc tả nền bị ảnh hưởng
| Mục | Ảnh hưởng | Cách giữ nguyên |
|---|---|---|
| INV-05 (RLS) | `units` giữ chính sách `Public read units` (chỉ SELECT); view `v_csccn` giữ `security_invoker=true` | Không đổi chính sách; test anon/thường không ghi được |
| INV-06 | Không chạm `point_attributes`, `monitoring_points`, `analysis_runs` | Giữ |
| INV-13 | Migration idempotent, không `DROP/DELETE/TRUNCATE` dữ liệu | Không xóa dòng nào; `UPDATE` ghi đè 9 trường theo `id` (xem câu hỏi 9.2) |
| 01 mục 2.1 | Bảng `units` thêm 4 cột; `v_csccn` đổi định nghĩa | Cập nhật `01` cùng đợt |

## 4. Thiết kế
### 4.1 Dữ liệu và RLS
Hiện trạng đo trên DB thật (2026-12-16): bảng gốc là **`units`** (259 dòng: 89 `noikiem`, 170 `ngoaikiem`); `v_csccn` = `SELECT id, maphuong, csccn_name, address, ward_commune, phone, capacity, total_households, raw_water_source, mode, geom, created_at, lat, lng, geom::geography AS geog FROM units WHERE mode='noikiem'`; 89 dòng, tổng 3.380.696; `anon` và `authenticated` đọc được view; `units` chỉ có chính sách SELECT công khai. Chỉ `view_report_results` cũng đọc `units` (không qua `v_csccn`), không bị ảnh hưởng.

Migration 1 `sql/csccn_active_20261216.sql` (idempotent):
```sql
alter table public.units add column if not exists is_active boolean not null default true;
alter table public.units add column if not exists operational_status text not null default 'active';
alter table public.units add column if not exists capacity_note text;
alter table public.units add column if not exists capacity_schedule jsonb;
-- check ràng buộc giá trị, thêm có điều kiện (idempotent)
--   operational_status in ('active','standby','merged_pipeline')
create or replace view public.v_csccn as
  select <14 cột cũ giữ nguyên thứ tự>, geom::geography as geog,
         is_active, operational_status, capacity_note, capacity_schedule
  from public.units where mode = 'noikiem' and is_active = true;
alter view public.v_csccn set (security_invoker = true);
```
`CREATE OR REPLACE VIEW` chỉ cho thêm cột **ở cuối**, nên 4 cột mới đặt sau `geog`; quyền `select` của view được giữ (test xác nhận). Dòng `ngoaikiem` nhận mặc định `is_active = true`, không đổi hành vi.

Migration 2 `sql/csccn_update_2027_20261216.sql`: **sinh bằng script** `tools/gen_csccn_update.py` từ sheet `csccn_update_clean` (INV-13: không sửa tay), gồm 89 câu `update public.units set csccn_name, ward_commune, phone, is_active, operational_status, capacity, raw_water_source, capacity_note, capacity_schedule where id = '<uuid>' and mode='noikiem'`. Mỗi `update` phải ảnh hưởng đúng 1 dòng (khối `do $$` kiểm tổng 89, báo lỗi và hủy nếu lệch). Không đụng `address`, `lat`, `lng`, `geom`, `total_households`, `maphuong`, `mode`.

Ma trận quyền: không đổi. anon/thường: chỉ đọc `units` và `v_csccn`; ghi bị chặn (không có chính sách ghi). Migration chạy bằng quyền quản trị CLI.

### 4.2 Logic thuần
Không áp dụng (không đổi công thức).
### 4.3 Giao diện
Không đổi mã trong spec này. Module 6 (`plan-ui.js`) và `rpc_v6.sql` tự nhận 87 dòng qua `v_csccn`. Cột mới chỉ lộ ra khi `select *`. Xem câu hỏi 9.3 về bản đồ.
### 4.4 Tệp tĩnh và triển khai
Không thêm tệp tĩnh, không đổi `?v=`. Thêm 2 tệp `sql/` (không phải tệp tĩnh nạp từ `index.html`); thêm `tools/gen_csccn_update.py`.

## 5. Quy tắc nghiệp vụ
- `is_active=false` ⇔ `operational_status in ('standby','merged_pipeline')`; `true` ⇔ `'active'` (thêm `check` ràng buộc nhất quán).
- Công suất lấy cột `capacity` của Excel (đã là công suất áp dụng KH 2027); `capacity_schedule` là lộ trình giấy phép, chưa dùng để tính.
- Chuỗi JSON trong Excel được kiểm hợp lệ (`jsonb`) khi sinh SQL; ô rỗng thành `null`.

## 6. Bảo mật và quyền riêng tư
Dữ liệu là thông tin cơ sở cấp nước (tên, phường, công suất), không có tên hộ dân. `phone` trong Excel hiện rỗng cho 89 dòng (đã kiểm) nên không nạp số điện thoại cá nhân. `anon` vốn đọc được `units`/`v_csccn`; 4 cột mới là thông tin vận hành, không nhạy cảm (ghi chú công văn rà soát: xem câu hỏi 9.4).

## 7. Kế hoạch kiểm thử
| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| SQL + RLS | `test/sql/csccn_active_test.sql` + `run_csccn_active_test.sh` (mẫu `run_sampling_plan_test.sh`) | Áp cả 2 migration trong một giao dịch rồi `ROLLBACK`; `v_csccn` = 87 dòng, tổng 3.790.956; `units` noikiem vẫn 89; 2 dòng `is_active=false` đúng id; 3 nhà máy có lộ trình; `ngoaikiem` 170 dòng không đổi; `check` từ chối trạng thái sai; admin/thường/`anon` không UPDATE được `units`, `anon` SELECT được `v_csccn`; áp lần 2 vẫn đạt (idempotent) | Có (ROLLBACK, không để lại gì) |
| Hồi quy | Nhóm 1 ở `CLAUDE.md` mục 5 (`planner_core_test`, `plan_ui_smoke_test`) | Không vỡ | Không |
| Đối chiếu | Truy vấn trước/sau: số dòng, tổng `capacity`, danh sách thay đổi công suất | Khớp sheet `audit_changes_summary` | Chỉ đọc |

## 8. Triển khai, đo đạc và quay lui
1. Chờ duyệt spec → viết migration + script sinh + test.
2. Chạy test `ROLLBACK`; **báo cáo kiểm chứng** (87 / 3.790.956, 2 dòng loại, 3 nhà máy có lộ trình) cho chủ đề tài xác nhận.
3. Chỉ sau xác nhận bằng lời mới áp thật (commit).
4. **Quay lui:** trước khi áp, xuất bản sao 9 trường cũ của 89 dòng ra tệp ngoài git để khôi phục bằng `update`; view cũ khôi phục bằng `create or replace view` (bỏ 4 cột và `is_active`). Cột mới có thể để lại (vô hại). Giá trị cũ của 9 trường **chỉ khôi phục được nhờ bản sao này**.

## 9. Rủi ro và câu hỏi mở (⚠)
| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 9.1 | 3 nhà máy `NEED_CONFIRM_SCHEDULE`: Excel **đã có** lộ trình (Sông Ray 15.000 cho 2026–2027, Uyên Hưng 26.000 cho 11/2025–11/2028, Sông Hỏa 7.000 cho 8/2025–2029), nhưng cờ vẫn yêu cầu xác nhận | Nạp đúng như Excel; báo cáo bảng 3 dòng này để chủ đề tài xác nhận trước khi áp thật | Chủ đề tài |
| 9.2 | `UPDATE` ghi đè tên, phường, công suất cũ của 89 dòng (không `DELETE`). Công suất đổi ở nhiều dòng (tổng +410.260, vd. Tân Hiệp 300.000→630.000, Uyên Hưng 38.500→26.000, Long Tân 6.000→990) | Duyệt spec này coi như duyệt ghi đè; bắt buộc sao lưu 9 trường trước khi áp; liệt kê thay đổi trong báo cáo | Chủ đề tài |
| 9.3 | Bản đồ (`app.js:1001`, `:2244`, `:2932`) đọc thẳng bảng `units`, **không qua `v_csccn`**: bản đồ vẫn hiển thị 2 cơ sở bị loại. Yêu cầu "bản đồ tự nhận 87" không đạt chỉ bằng view | Tách spec riêng (SPEC-013) nếu muốn bản đồ lọc `is_active` (sửa truy vấn trong `app.js`, tăng `?v=`); spec này chỉ đổi view | Chủ đề tài |
| 9.4 | `water_source_stations` đã có **2 dòng** trỏ `csccn_id` của 2 cơ sở bị loại (trên tổng 89). Dòng này không còn trong `v_csccn` nên không còn được đồng bộ; Module 6 vẫn có thể dùng công suất cũ ở các dòng đó. `water_wholesale_links` và `water_facility_adjustments` không tham chiếu 2 cơ sở này (0 dòng) | Không xóa trong spec này (INV-13); kiểm tra sau áp thật; xin duyệt riêng để xóa/vô hiệu 2 dòng | Chủ đề tài |
| 9.5 | Không còn truy vấn nào cần đọc cả 89 dòng qua `v_csccn`: `plan-ui.js:95,541` (nạp trạm và định mức) và `rpc_v6.sql:6,21` (tổng công suất theo phường) đều cần chỉ cơ sở hoạt động. Đã kiểm bằng grep trong mã; chưa kiểm hàm/view phía DB ngoài `view_report_results` (không dùng `v_csccn`) | Chấp nhận | — |
| 9.6 | `capacity` bên ngoài lệch gốc: Excel là chuỗi thô ở `capacity_kh2027_raw` (vd. "5000-6000" lấy trần 6.000) | Dùng cột `capacity` đã chuẩn hóa; giữ nguyên diễn giải trong `capacity_note` | Chủ đề tài |

## 10. Tiêu chí hoàn thành
- [ ] Spec được duyệt trước khi viết mã
- [ ] Test SQL (ROLLBACK) đạt, ghi số đạt/lỗi
- [ ] RLS: kiểm admin / thường / anon
- [ ] Báo cáo kiểm chứng được chủ đề tài xác nhận trước khi áp thật
- [ ] Review chéo xong (`.sql`: cả hai reviewer); từng phát hiện đã kiểm chứng
- [ ] Cập nhật `01` mục 2.1 và mục 11 của spec này

## 11. Trạng thái triển khai
Áp lên DB vận hành ngày 2026-12-16 (`sql/csccn_active_20261216.sql` rồi `sql/csccn_update_2027_20261216.sql`).
- Test `test/sql/run_csccn_active_test.sh` (ROLLBACK, mỗi migration áp 2 lần): 18/18 đạt, 0 lỗi; thử đổi tổng kỳ vọng thì test fail.
- Review chéo: Codex 1 CAO + 4 TB + 1 THẤP (runner không báo lỗi, assertion không làm fail, idempotency không thật, kiểm theo ID/trạng thái, thiếu tài khoản kiểm quyền): đã sửa hết; agy (bảo mật): OK.
- Đo trên DB thật sau áp: `v_csccn` 87 dòng, tổng 3.790.956; `units` noikiem 89 (2 dòng `is_active=false`), ngoaikiem 170; `capacity_schedule` 7 dòng; `water_source_stations` vẫn 89 dòng (không xóa).
- Sao lưu 89 dòng gốc: `docs/backup_units_noikiem_20261216.json` (ngoài git).
- Việc còn mở: SPEC-013 (bản đồ lọc/gắn nhãn `is_active` ở `app.js:1001,2244,2932`, giữ tra cứu mẫu lịch sử); 2 dòng `water_source_stations` cũ của cơ sở bị loại giữ nguyên; chưa chạy lại Nhóm 1 (không đổi mã JS).

## 12. Duyệt
Đã duyệt (chủ đề tài, 2026-12-16).

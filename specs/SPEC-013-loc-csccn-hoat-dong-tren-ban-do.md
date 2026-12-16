# SPEC-013 — Lọc và gắn nhãn cơ sở cấp nước hoạt động ở giao diện chính (`app.js`), giữ nguyên tra cứu lịch sử

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai |
| Ngày lập / cập nhật | 2026-12-16 |
| Người đề xuất | Chủ đề tài (yêu cầu), Claude (soạn) |
| Người duyệt | Chủ đề tài, 2026-12-16 (kèm 4 quyết định mục 9) |
| Liên quan | SPEC-012 (cột `is_active`, `operational_status`, `capacity_note` đã áp lên `units`), INV-02, INV-03, INV-04, INV-12 |

## 1. Bối cảnh và mục tiêu
Sau SPEC-012, `units` có 89 dòng `noikiem` (87 hoạt động, 2 loại) và 170 `ngoaikiem`. `v_csccn` đã lọc đúng 87, nhưng `app.js` đọc thẳng `units` nên vài màn hình vẫn tính 2 cơ sở bị loại như đang hoạt động. Mục tiêu: các chỗ **mô tả danh mục hiện hành** chỉ dùng cơ sở hoạt động; các chỗ **tra cứu lịch sử** vẫn thấy đủ 89 kèm nhãn trạng thái; không mất hay lỗi mẫu cũ.

## 2. Khảo sát (đã đọc mã, chưa sửa gì)
Hai điều khác với giả định ban đầu:
1. **Bản đồ không vẽ cơ sở từ `units`.** Điểm trên bản đồ (`app.js:1237`, `:1256`, `:1292`) lấy từ `filteredData` (mẫu từ `view_report_results`). `units` chỉ là bảng tra mã đơn vị (`maphuong`) → tên và `mode`. Do đó bản đồ **không hiện thêm hay bớt cơ sở** khi lọc `units`; nhãn trạng thái chỉ hiện trên chú giải/popup của mẫu thuộc cơ sở đó.
2. **`init-core.js` không đọc `units`** (chỉ có danh sách cột của `water_reports`/view), và `monitoring_points` khóa theo `point_code`, không liên quan `units`. Cả hai **không thuộc phạm vi**. `select('*')` ở `:1001` đã trả sẵn 3 cột mới nên không cần đổi danh sách cột.

Số liệu thật (đọc-chỉ, 2026-12-16): Thuận An có **58 mẫu** (2024-02-18 → 2026-06-23, cả 58 đã duyệt); Tân Quý Tây 2 có **0 mẫu**.

| # | Vị trí | Việc đang làm | Luồng | Đề xuất |
|---|---|---|---|---|
| A | `app.js:1001`, `:1035`, `:1044` | Nạp toàn bộ `units` (259) → tra `mode`/tên cho mọi mẫu | Lịch sử | **Giữ nguyên** (không lọc). Tính thêm `d._trang_thai` cho mẫu thuộc cơ sở không hoạt động |
| B | `app.js:1048-1058` (`#f-ward`) | Danh sách chọn đơn vị lấy từ `allData` | Lịch sử | Giữ đủ tên; thêm hậu tố nhãn trạng thái cho cơ sở không hoạt động, vd. "Chi nhánh cấp nước Thuận An (đã sáp nhập đường ống)" |
| C | `app.js:2244` + `:2910-2975` (`renderComplianceTable`, bảng "Tiến độ nộp mẫu") | `units noikiem` + công suất → định mức quý | Hiện hành + lịch sử | Chỉ liệt kê `is_active = true`; cơ sở không hoạt động **chỉ hiện nếu có mẫu trong kỳ đang lọc**, kèm huy hiệu trạng thái và không tính vào hàng Tổng công suất/định mức (nhưng tính mẫu thực nộp riêng) |
| D | `app.js:7236` (`aggregateReportData`, thẻ báo cáo Word `TONG_DV_PT`, `N*_PT`, `TONG_CS_TT`, dân số) | `allCSCCN` = mọi `noikiem` | Hiện hành | Danh mục (`*_PT`, tổng công suất, dân số) lấy `is_active`; tập "đã kiểm tra" (`visitedUnits`, `checkedUnits`) vẫn tính trên cả 89 để mẫu cũ của cơ sở bị loại không biến mất khỏi số liệu kiểm tra |
| E | `app.js:1952` (nhập mẫu Excel) | Tập `maphuong` hợp lệ = mọi `units` | Nhập mới | Không chặn mã cơ sở không hoạt động; hiện **cảnh báo** "cơ sở đang dự phòng/đã sáp nhập" ở dòng đó (xem 9.1) |
| F | `plan-ui.js`, `rpc_v6.sql` | Qua `v_csccn` | Hiện hành | Không đổi (đã đúng 87 từ SPEC-012) |
| G | `view_report_results`, `get_reports_hcdc` | Join `units` | Lịch sử | Không đổi (không lọc `is_active`; mẫu cũ vẫn tra được) |

## 3. Phạm vi
**Trong phạm vi:** logic thuần mới trong `csccn-core.js` (đúng INV-02) + nối vào `app.js` tại A–E; test; cập nhật `README.md`.
**Ngoài phạm vi:** đổi DB/RLS/view (đã xong ở SPEC-012); xóa hoặc vô hiệu 2 dòng `water_source_stations` cũ; dùng `capacity_schedule` để tính công suất theo năm; đổi công thức định mức `getRequiredSamples`.

## 4. Bất biến bị ảnh hưởng
| Mục | Ảnh hưởng | Giữ nguyên |
|---|---|---|
| INV-02 | Quy tắc chọn cơ sở/nhãn là logic quyết định | Đặt trong `csccn-core.js` UMD thuần, `app.js` chỉ gọi |
| INV-03 | Nhãn trạng thái | Bảng nhãn theo `operational_status` ở một chỗ trong lõi; không hard-code tên "Dĩ An": lý do chi tiết đọc từ `capacity_note` (tooltip) |
| INV-04 | Thêm tệp tĩnh | `index.html` (thẻ `<script>` có `?v=`), `README.md`, ghi chú whitelist `STATIC_FILES` của `server.js`; tăng `?v=` của `app.js` |
| INV-12 | Chuỗi `capacity_note`/tên vào HTML | Qua `escapeHtml` |
| Hành vi | Không đổi công thức tính điểm/định mức; chỉ đổi **tập đơn vị đầu vào** ở C, D | Điều kiện chặn của `CLAUDE.md` mục 1: C và D đụng luồng xử lý dữ liệu nên phải duyệt qua spec này |

## 5. Thiết kế
### 5.1 Lõi `csccn-core.js` (UMD, không DOM/Supabase)
- `isActive(u)`: `u.is_active !== false` (thiếu cột → coi là hoạt động, tương thích khi DB cũ).
- `statusLabel(u)`: `active` → `''`; `standby` → `Dự phòng`; `merged_pipeline` → `Đã sáp nhập (đường ống)`; giá trị lạ → `Không hoạt động`.
- `activeUnits(units)`: `units.filter(isActive)`.
- `unitsForProgress(units, reports, key)`: hoạt động + không hoạt động nhưng có mẫu trong `reports`; trả `{unit, active, badge, note, count}` (giữ thứ tự đầu vào như bảng hiện hành; khớp mã cơ sở không hoạt động không phân biệt hoa/thường).
- `catalogUnits(units)`: dòng `noikiem` hoạt động (cho D); `checkedPool(units)`: mọi `noikiem` (cho "đã kiểm tra").

### 5.2 Giao diện
- A: sau khi có `unitByCode`, gán `d._trang_thai = statusLabel(u)`; popup/bảng chi tiết mẫu hiển thị nhãn khi khác rỗng.
- B: tên trong `#f-ward` giữ nguyên **giá trị** (`option.value` = tên gốc để lọc không đổi), chỉ đổi `textContent` thêm nhãn.
- C: thay `cacheUnits` (đã `.eq('mode','noikiem')`) bằng cùng truy vấn thêm cột `is_active, operational_status, capacity_note`; bảng gọi `unitsForProgress`. Hàng cơ sở không hoạt động có huy hiệu xám và tooltip `capacity_note`, **không cộng vào** `totalCap`, `totalReq`.
- D: thay `allCSCCN` bằng `catalogUnits(units)` cho mọi thẻ danh mục; `visitedUnits`/`checkedUnits` dùng `checkedPool`.
- E: thêm mảng cảnh báo (không phải lỗi chặn nhập).
- Mọi chuỗi động qua `escapeHtml`; không đổi định dạng CSV/Word.

### 5.3 Tệp tĩnh
Tệp mới `csccn-core.js` (thẻ trước `app.js` trong `index.html`, `?v=` mới); tăng `?v=` của `app.js`; thêm `csccn-core.js` vào mục "Triển khai" của `README.md`, kèm ghi chú **thêm vào `STATIC_FILES` của `server.js` trên máy local** (không vào git).

## 6. Bảo mật
Không đổi RLS, RPC, quyền. `capacity_note` là văn bản từ DB: bắt buộc `escapeHtml` khi đưa vào tooltip/HTML. Không thêm dữ liệu nhạy cảm.

## 7. Kế hoạch kiểm thử
| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi | `test/csccn_core_test.js` (mới) | `isActive` với thiếu cột/`null`; 3 trạng thái và giá trị lạ; `activeUnits` = 87 trên fixture tổng hợp 89 dòng; `unitsForProgress` giữ cơ sở loại có mẫu, bỏ cơ sở loại không có mẫu; thứ tự ổn định khi xáo trộn đầu vào; `catalogUnits` ≠ `checkedPool` | Không |
| **Hồi quy tra cứu lịch sử** | `test/csccn_history_test.js` (mới, chạy `app.js` tra cứu bằng Supabase giả, theo mẫu `plan_ui_smoke_test.js`) | Mẫu của cơ sở loại vẫn có `csccn_name`, `_mode='noikiem'`, `_trang_thai` đúng; `#f-ward` vẫn có tên và `value` gốc; `aggregateReportData` trên fixture: tập "đã kiểm tra" tính cả cơ sở loại, `TONG_DV_PT` chỉ đếm hoạt động; bảng tiến độ không cộng cơ sở loại vào tổng định mức; **test phải fail khi bỏ bản sửa** | Không |
| Tĩnh | `test/init_core_test.js` (có sẵn) | Thứ tự tải `unitsPromise`/`allData` không đổi | Không |
| Nhóm 1 | Toàn bộ lệnh ở `CLAUDE.md` mục 5, nhóm 1, kèm `diff stats_core.py stats_service/stats_core.py` | Không vỡ; báo số đạt/lỗi từng tệp | Không |
| Đọc DB thật (Nhóm 2, cần bạn cho phép) | truy vấn chỉ đọc | `view_report_results` vẫn trả 58 mẫu của Thuận An; `select * from units` có 259 dòng | Có, chỉ đọc |
| Giao diện thật | thử tay (puppeteer đã bật ở dự án) | Chọn "Thuận An" ở bộ lọc, kỳ 2024–2026: vẫn thấy 58 mẫu, nhãn đúng; bảng tiến độ kỳ 2027 không có Thuận An | Chỉ đọc |

## 8. Triển khai và quay lui
Chỉ đổi tệp tĩnh; không migration. Quay lui: `git revert` commit của spec; không có thay đổi dữ liệu. Sau triển khai: tăng `?v=` để Service Worker nạp lại.

## 9. Rủi ro và câu hỏi mở (⚠)
| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 9.1 | Nhập mẫu mới (E) cho cơ sở dự phòng: chặn hay chỉ cảnh báo? | Chỉ cảnh báo (cơ sở dự phòng vẫn có thể được lấy mẫu; không mất dữ liệu) | Chủ đề tài |
| 9.2 | Báo cáo Word cho **kỳ cũ** (vd. 2025) sẽ không còn đếm Thuận An ở phần danh mục (`*_PT`) vì D lọc theo trạng thái hiện hành, nên số liệu in lại kỳ cũ có thể khác bản đã phát hành | Chấp nhận (danh mục = hiện hành); hoặc yêu cầu lọc theo kỳ (cần dữ liệu `ngày hiệu lực`, hiện chưa có) | Chủ đề tài |
| 9.3 | Bảng tiến độ (C): cơ sở loại có mẫu trong kỳ hiển thị nhưng không tính định mức, nên tỷ lệ chung có thể không khớp tổng từng hàng | Hiển thị chú thích dưới bảng; hoặc luôn ẩn cơ sở loại (mất thông tin 58 mẫu của Thuận An) | Chủ đề tài |
| 9.4 | Nhãn "Đã sáp nhập Dĩ An" theo yêu cầu bị hard-code tên đơn vị | Dùng nhãn chung "Đã sáp nhập (đường ống)", lý do cụ thể (Dĩ An) lấy từ `capacity_note` trong tooltip | Chủ đề tài |
| 9.5 | `app.js` là tệp đơn khối ~330 KB; sửa nhiều điểm dễ lệch | Chỉ chạm A–E, không refactor; Supabase giả trong test khóa hành vi | — |
| 9.6 | Yêu cầu nhắc `monitoring_points`: bảng này không liên quan `units` | Không đổi; `view_report_results` là nguồn mẫu | — |

## 10. Tiêu chí hoàn thành
- [ ] Spec được duyệt trước khi viết mã
- [ ] `csccn_core_test` + `csccn_history_test` đạt; chứng minh fail khi bỏ bản sửa
- [ ] Toàn bộ Nhóm 1 đạt (ghi số đạt/lỗi)
- [ ] Thử tay trên giao diện thật với Thuận An (58 mẫu) và Tân Quý Tây 2
- [ ] Review chéo (logic JS: Codex) và kiểm chứng từng phát hiện
- [ ] README, `?v=`, ghi chú `server.js` xong; mục 11 điền số đo thật

## 11. Trạng thái triển khai
Triển khai và commit 2026-12-16:
- Tệp: `csccn-core.js` (mới), `app.js` (A–E), `index.html` (thẻ `csccn-core.js?v=20261216a`, `app.js?v=20261216a`), `README.md`, `CLAUDE.md` (Nhóm 1), `server.js` local (đã thêm whitelist; không vào git), 2 test mới.
- Test: `csccn_core_test` 8 đạt/0 lỗi; `csccn_history_test` 14 đạt/0 lỗi (chạy `aggregateReportData` thật trích từ `app.js`); bỏ bản sửa D/C thì 3 test fail. Toàn bộ Nhóm 1 đạt (ahp, kamet_rules, review_fixes, idw_core, kriging_core, pipeline_core, delphi_import_core, appscript_convert, tab1_fail_count, planner_core 90, plan_ui_smoke 55, init_core 19, water_params 6) và `diff stats_core.py` không khác biệt.
- Đọc DB thật: `view_report_results` và `water_reports` đều còn 58 mẫu của Thuận An; `units` 259 dòng.
- Review chéo (Codex, JS logic): 2 CAO (truy vấn cột mới vỡ trên DB chưa áp SPEC-012 → đổi sang `select('*')`), 2 TB (khớp mã hoa/thường → khớp không phân biệt hoa/thường cho hàng không hoạt động; cảnh báo nhập chỉ cho dòng hợp lệ), 1 THẤP (thứ tự: giữ thứ tự đầu vào như bảng hiện hành, sửa lại mục 5.1). Đã sửa và chạy lại test.
- Chưa làm: thử tay trên giao diện thật (puppeteer); cảnh báo nhập Excel dùng toast chung chứ chưa có chú thích từng dòng.

## 12. Duyệt
Đã duyệt (chủ đề tài, 2026-12-16).

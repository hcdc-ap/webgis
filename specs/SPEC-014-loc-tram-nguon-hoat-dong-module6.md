# SPEC-014 — Module 6: chỉ dùng trạm nguồn của cơ sở đang hoạt động khi chia vị trí Đầu/Giữa/Cuối

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai |
| Ngày lập / cập nhật | 2026-12-16 |
| Người đề xuất | Chủ đề tài (chọn Phương án 1), Claude (soạn) |
| Người duyệt | Chủ đề tài, 2026-12-16 (kèm chấp nhận 9.1, 9.2 và cho phép đọc DB thật) |
| Liên quan | SPEC-007 (trạm nguồn từ `v_csccn`), SPEC-012 (cột `is_active`), SPEC-013; INV-02, INV-03, INV-08, INV-13 |

## 1. Bối cảnh và mục tiêu
Sau SPEC-012, `v_csccn` chỉ còn 87 cơ sở hoạt động, nhưng `water_source_stations` còn 89 dòng có `csccn_id`, trong đó 2 dòng trỏ tới cơ sở đã loại. `plan-ui.js` dựng `stationsByUnit` từ **toàn bộ** bảng (dòng 113-114) rồi truyền cho `PlannerCore.classifyPositions` (dòng 185, 287): khoảng cách tới trạm gần nhất quyết định điểm nào là Đầu/Giữa/Cuối, nên trạm của cơ sở đã loại vẫn làm lệch phân loại. Đo trên DB thật (2026-12-16, chỉ đọc):

| Dòng `water_source_stations` | `unit_code` | Số trạm cùng khu vực | Tác động |
|---|---|---|---|
| id 100 — Trạm cấp nước Tân Qúy Tây 2 (dự phòng) | `sawaco-nong-thon` | 6 | **Có**: 1/6 trạm tham chiếu, đổi mốc tam phân |
| id 102 — Chi nhánh cấp nước Thuận An (sáp nhập) | `biwase-di-an` | 2 | Gần như không: trùng tọa độ với CNCN Dĩ An |

Mục tiêu: `classifyPositions` chỉ thấy trạm của cơ sở hoạt động và trạm nhập tay; không sửa DB.

## 2. Phạm vi
**Trong phạm vi:** một hàm thuần mới trong `planner-core.js`; `plan-ui.js` gọi hàm đó khi dựng `stationsByUnit`; thông báo số trạm bị bỏ qua; test; ghi chú README nếu cần.
**Ngoài phạm vi:** đổi/xóa dòng `water_source_stations` hoặc thêm cột `is_active` vào bảng này (không đụng DB, không migration); lưu lại định mức 2027 (admin làm trên giao diện); đổi công thức tam phân; đổi `SPEC-007` nạp trạm.

## 3. Bất biến bị ảnh hưởng
| Mục | Ảnh hưởng | Giữ nguyên |
|---|---|---|
| INV-02 | Quy tắc chọn trạm là logic quyết định | Đặt ở `planner-core.js` (UMD thuần), `plan-ui.js` chỉ gọi |
| INV-08 | Kết quả phải tái lập | Hàm xác định, không ngẫu nhiên; đầu vào (bảng trạm, `v_csccn`) đã nằm trong kết quả qua `ket_qua`/`input_checksum` |
| INV-06 | Không ghi `point_attributes`/`monitoring_points`/`analysis_runs` | Không ghi gì |
| `CLAUDE.md` mục 1 | Đụng luồng xử lý dữ liệu của Module 6 | Qua spec này |

## 4. Thiết kế
### 4.1 Dữ liệu và RLS
Không đổi DB, RLS, RPC. Không migration.

### 4.2 Logic thuần (`planner-core.js`)
`filterActiveStations(stationRows, activeCsccnIds)` → `{ kept, ignored, unknown }`
- `activeCsccnIds`: tập (`Set` hoặc mảng) `id` của `v_csccn`. Là `null/undefined` khi **không đọc được** `v_csccn` → `unknown: true`, `kept` = toàn bộ (không bỏ trạm nào, vì không biết cơ sở nào hoạt động), `ignored` = [].
- Giữ dòng có `csccn_id` rỗng/null (trạm nhập tay) hoặc `csccn_id` thuộc tập; bỏ dòng có `csccn_id` không thuộc tập.
- Không đổi mảng đầu vào; giữ thứ tự; dòng rỗng/`null` bị bỏ qua an toàn.
Export thêm vào `module.exports` của `PlannerCore`.

### 4.3 Giao diện (`plan-ui.js`)
- Dòng 113-114: `PlannerCore.filterActiveStations(stations, activeCsccnIds)`, với `activeCsccnIds` là tập `id` lấy ngay từ lần đọc `v_csccn` (null chỉ khi CHÍNH `v_csccn` lỗi; lỗi `hcm_ward_stats` không làm mất bộ lọc) rồi dựng `stationsByUnit` từ `f.kept`.
- `ctx.stationRows` giữ **toàn bộ** dòng (các chỗ dòng 408 và 550 tra theo `csccn_id` của cơ sở trong `v_csccn`, nên không bị ảnh hưởng).
- `ctx.stationsIgnored = f.ignored.length`; `ctx.stationsUnknown = f.unknown`. Hàm `loadedMsg` thêm: "N trạm nguồn của cơ sở không còn hoạt động được bỏ qua khi chia Đầu/Giữa/Cuối." khi N > 0; hoặc cảnh báo "Không đọc được v_csccn: dùng toàn bộ trạm nguồn" khi `unknown`. Mọi chuỗi động qua `esc`/văn bản thường.
- `csccn` trong ngữ cảnh đã tải trước dòng 113? `loaded` gồm cả `csccn` ở dòng 104, nên có sẵn.

### 4.4 Tệp tĩnh
Không thêm tệp. Tăng `?v=` của `planner-core.js` và `plan-ui.js` trong `index.html`.

## 5. Quy tắc nghiệp vụ
- Trạm hợp lệ ⇔ `csccn_id` rỗng **hoặc** nằm trong `v_csccn` (87 cơ sở hiện tại). Khi cơ sở được bật lại `is_active = true`, trạm tự được dùng lại, không cần sửa DB.
- Khu vực chỉ còn 0 trạm hợp lệ: `classifyPositions` đã xử lý (`vi_tri_mang = null`, "Chưa xác định vị trí mạng"); không đổi.

## 6. Bảo mật
Không đổi quyền. Không thêm đầu vào người dùng.

## 7. Kế hoạch kiểm thử
| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi | thêm vào `test/planner_core_test.js` | giữ trạm nhập tay (`csccn_id` null và `''`); giữ trạm thuộc tập; bỏ trạm ngoài tập; `activeCsccnIds = null` giữ tất cả và `unknown = true`; không đổi đầu vào; đầu vào xấu; Set và mảng cho cùng kết quả; sau lọc, `classifyPositions` ra kết quả khác khi bỏ trạm lệch (ca số liệu tổng hợp) | Không |
| Giao diện (Supabase giả) | thêm vào `test/plan_ui_smoke_test.js` | bảng trạm có 1 dòng thuộc cơ sở đã loại: `stationsByUnit` không chứa tọa độ đó; `stationRows` vẫn đủ; thông báo có số bỏ qua; `v_csccn` lỗi thì dùng toàn bộ và cảnh báo | Không |
| Hồi quy | Nhóm 1 ở `CLAUDE.md` mục 5 (gồm `csccn_*`), `diff stats_core.py ...` | Không vỡ; báo số đạt/lỗi | Không |
| Phải fail khi bỏ bản sửa | gỡ lời gọi `filterActiveStations` trong `plan-ui.js` | Test giao diện fail | Không |
| Đọc DB thật (Nhóm 2, cần bạn cho phép) | truy vấn chỉ đọc | Đếm trạm `csccn_id` không thuộc `v_csccn` = 2; đo số điểm của `sawaco-nong-thon` đổi Đầu/Giữa/Cuối trước/sau lọc (tính ngoại tuyến từ `point_attributes`, không ghi) | Chỉ đọc |
| Giao diện thật | thử tay với admin (puppeteer) | Mở Module 6 năm 2027: thông báo "2 trạm ... được bỏ qua"; phân loại vị trí `sawaco-nong-thon` hợp lý | Chỉ đọc (không bấm Lưu) |

Review chéo: logic JS ⇒ Codex.

## 8. Triển khai và quay lui
Chỉ đổi tệp tĩnh. Quay lui: `git revert` (không có thay đổi dữ liệu). Sau triển khai tăng `?v=` để Service Worker nạp lại.

## 9. Rủi ro và câu hỏi mở (⚠)
| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 9.1 | Kế hoạch chạy lại sau SPEC-014 có thể cho vị trí Đầu/Giữa/Cuối khác ở `sawaco-nong-thon` so với lần chạy cũ (cùng tham số). Kế hoạch đã lưu giữ nguyên bằng chứng cũ (`sampling_plans`) | Chấp nhận; ghi vào mục 11 số điểm đổi (đo ở mục 7) | Chủ đề tài |
| 9.2 | Dòng `water_source_stations` của cơ sở loại vẫn nằm trong DB, nên bảng "trạm nguồn" trong giao diện (nếu hiển thị danh sách) vẫn liệt kê chúng | Ghi chú thông báo ở 4.3; làm sạch dữ liệu để spec riêng (cần duyệt xóa/đánh dấu) | Chủ đề tài |
| 9.3 | Trạm nhập tay (`csccn_id` null) luôn được giữ, kể cả nằm gần cơ sở đã loại | Chấp nhận (do admin chủ động nhập) | — |
| 9.4 | Khi `v_csccn` đọc lỗi thì không lọc (an toàn nhưng quay về hành vi cũ) | Có cảnh báo hiển thị; đề xuất này không chặn kế hoạch | — |

## 10. Tiêu chí hoàn thành
- [ ] Spec được duyệt trước khi viết mã
- [ ] Test lõi + giao diện đạt; chứng minh fail khi bỏ bản sửa
- [ ] Toàn bộ Nhóm 1 đạt (ghi số đạt/lỗi)
- [ ] Đo trước/sau ở `sawaco-nong-thon` ghi vào mục 11
- [ ] Review chéo (Codex), kiểm chứng từng phát hiện
- [ ] `?v=` tăng cho `planner-core.js`, `plan-ui.js`

## 11. Trạng thái triển khai
Triển khai 2026-12-16 (chưa commit):
- Tệp: `planner-core.js` (`filterActiveStations`), `plan-ui.js` (lọc khi dựng `stationsByUnit`, thông báo, `window.planDebugCtx` chỉ cho kiểm thử), `index.html` (`planner-core.js?v=20261216a`, `plan-ui.js?v=20261216a`), 2 test mở rộng (không thêm tệp test nên `CLAUDE.md` Nhóm 1 không đổi).
- Test: `planner_core_test` 95 đạt/0 lỗi (thêm 5), `plan_ui_smoke_test` 58 đạt/0 lỗi (thêm 3). Bỏ lời gọi lọc ở `plan-ui.js`: 1 test giao diện fail; bỏ điều kiện lọc ở lõi: 3 test fail. Toàn bộ Nhóm 1 đạt, `diff stats_core.py` không khác biệt.
- Đo trên DB thật (chỉ đọc, 2026-12-16; phân loại thuần theo tọa độ, bỏ `vi_tri_mang` sẵn có của 1.323 điểm hợp lệ): 89 trạm → giữ 87, bỏ 2 (id 100 `sawaco-nong-thon`, id 102 `biwase-di-an`). `sawaco-nong-thon`: 29 điểm nền, **6 điểm đổi** (Giữa→Đầu 2, Đầu→Giữa 2, Giữa→Cuối 1, Cuối→Giữa 1; trạm 6→5). `biwase-di-an`: 23 điểm, 0 đổi (2→1 trạm). Toàn TP 6/1.323 điểm. Trong kế hoạch thật chỉ điểm chưa có `vi_tri_mang` mới bị tam phân, nên tác động thực tế nhỏ hơn hoặc bằng số này.
- Review chéo (Codex): 1 TB — lỗi `hcm_ward_stats` làm mất bộ lọc dù `v_csccn` đọc được; đã sửa (lấy tập id ngay từ lần đọc `v_csccn`), thêm test, chạy lại đạt.
- Chưa làm: thử tay trên giao diện thật (cần đăng nhập admin; chỉ có kiểm thử bằng Supabase giả).

## 12. Duyệt
Đã duyệt (chủ đề tài, 2026-12-16).

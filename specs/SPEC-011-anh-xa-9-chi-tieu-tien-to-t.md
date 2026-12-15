# SPEC-011 — Thống nhất khóa chỉ tiêu `WATER_PARAMS` với tên cột thực tế (9 chỉ tiêu tiền tố `t_`, thêm 1 chỉ tiêu thiếu)

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai |
| Ngày lập / cập nhật | 2026-12-14 |
| Người đề xuất | Claude (theo yêu cầu của người dùng, sau phát hiện ở SPEC-010) |
| Người duyệt | Người dùng, 2026-12-14 (giữ mặc định mục 9) |
| Liên quan | SPEC-010 (`init-core.js`, mục 11 "Khác biệt" số 2), `INV-03`, `INV-07`, `INV-10` |

## 1. Bối cảnh và mục tiêu

`WATER_PARAMS` (`app.js:110`) liệt kê 98 chỉ tiêu; `key` của mỗi mục được dùng như **tên cột** của `view_report_results` / `water_reports` và như **mã ngưỡng** (`threshold_configs.param_code`) khi gọi `checkStatus(param.key, …)`. Đối chiếu với DB thật (2026-12-14, chỉ đọc):

- **9 khóa bắt đầu bằng chữ số không phải tên cột**: `1_1_1_tricloroetan`, `1_2_dicloroetan`, `1_2_dicloroeten`, `1_2_diclorobenzen`, `1_2_dibromo_3_cloropropan`, `1_2_dicloropropan`, `1_3_dichloropropen`, `2_4_d`, `2_4_db`. Cột thật (cả ở `water_reports` và view) và mã ngưỡng đều là **`t_` + khóa** (ví dụ `t_2_4_d`). Không có cột nào tên `2_4_d`.
- **Hệ quả:** trong `renderDetailTable` (bảng "Chỉ tiêu chi tiết", `app.js:2746`) biểu thức `r[param.key]` luôn `undefined` nên `count = 0` và dòng bị ẩn: 9 chỉ tiêu này **không bao giờ hiện** dù DB có dữ liệu (1.297 trên 7.822 mẫu có giá trị, số 0 đến 2, ngưỡng 1 đến 2000 µg/L, toàn bộ đạt).
- **Thiếu 1 chỉ tiêu**: `threshold_configs` có 99 mã, `WATER_PARAMS` chỉ phủ 89 + 9 lệch = 98; mã `t_2_4_6_triclorophenol` (cột có thật, 1.307 mẫu có giá trị 0 đến 20, ngưỡng 200) **không có mục nào trong `WATER_PARAMS`** (đã tìm `2,4,6` và `triclorophenol` trong `app.js`: không có).
- **Phần đã đúng:** `renderSummaryTable` (`app.js:2634`) duyệt `Object.keys(hàng)` đối chiếu `thresholdMap` nên **đã tính** cả 10 cột `t_` (bảng tổng hợp đúng). Cột `danh_gia_tu_dong` của view chỉ lấy từ `hl_vs` (định nghĩa view), không phụ thuộc các chỉ tiêu này. Các hàm khác (`geterrs`, `renderAlertTable`, xuất báo cáo) dùng tên cột tường minh, không dùng `WATER_PARAMS`.

**Mục tiêu:** bảng "Chỉ tiêu chi tiết" hiện đủ 99 chỉ tiêu có dữ liệu (thêm 10 dòng), `WATER_PARAMS`, cột DB và mã ngưỡng thống nhất 1–1, có test chặn tái diễn. **Không đổi** số liệu bảng tổng hợp, cảnh báo, điểm R, hay `danh_gia_tu_dong`.

## 2. Phạm vi

**Trong phạm vi:**
- Sửa `key` của 9 mục thành tên cột thật (`t_` + khóa) và thêm mục `t_2_4_6_triclorophenol` vào `WATER_PARAMS`.
- Dọn `init-core.js` (bỏ danh sách ngoại lệ, bỏ 10 cột ngưỡng khỏi `FIXED_REPORT_COLUMNS` vì đã đến từ `WATER_PARAMS`) và test liên quan.
- Test nhất quán giữa `WATER_PARAMS`, lược đồ view và mã ngưỡng.

**Ngoài phạm vi:**
- Không đổi DB (không đổi tên cột, không migration, không đụng `threshold_configs`).
- Không đổi giá trị ngưỡng, đơn vị đo, `checkStatus`, hay logic `renderSummaryTable`.
- Không đổi `stats_core.py` / `stats_service/stats_core.py` (xem mục 3).
- Không sửa nhập liệu (Excel/Apps Script).

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên |
|---|---|---|
| `INV-10` (`stats_core.py` đồng bộ hai bản) | **Không chạm.** Đã tìm trong `stats_core.py` và `stats_service/stats_core.py`: không có tên chỉ tiêu nước nào; hai tệp này chỉ xử lý chỉ số R, ROC, hồi quy trên `point_attributes` (từ khóa `threshold` trong file là ngưỡng ROC, không phải `threshold_configs`). `predict_ai.py` (không thuộc `INV-10`) chỉ đọc hai cột tường minh `ecoli`, `coli_tong`, không dùng 9 khóa này. | Không sửa; vẫn chạy `diff stats_core.py stats_service/stats_core.py` ở bước kiểm thử |
| `INV-03` (Zero-Hardcode) | Danh sách chỉ tiêu là dữ liệu mô tả đã nằm trong `WATER_PARAMS` | Không thêm danh sách thứ hai; test lấy `WATER_PARAMS` từ `app.js` |
| `INV-07` (thiếu dữ liệu là `null`) | Mẫu không có giá trị ở các cột này vẫn là `null`, không đếm vào "số mẫu đo" | Giữ nguyên điều kiện lọc trong `renderDetailTable` |
| `specs/02-MODULES-BASELINE.md` (Module 1–5) | Không đề cập `WATER_PARAMS` | Không ảnh hưởng |

## 4. Thiết kế

### 4.1 Dữ liệu và RLS
Không áp dụng: không đổi bảng, cột, RLS, RPC, migration. Chỉ đổi cách mã đọc cột đã tồn tại.

### 4.2 Logic thuần (`init-core.js`)
- `buildReportSelect`: không cần đổi hàm; sau khi `key` đã là tên cột hợp lệ, `skipped` luôn rỗng. Giữ kiểm tra `COLUMN_RE` như hàng rào.
- Bỏ 10 cột `t_...` khỏi `FIXED_REPORT_COLUMNS` (đã đến từ `WATER_PARAMS`, tránh hai nguồn sự thật). Test "mọi mã ngưỡng đều được chọn" của SPEC-010 giữ nguyên và sẽ bắt nếu sau này thiếu.

### 4.3 Giao diện (`app.js`)
Phương án đề xuất **A: đổi `key` thành tên cột thật**:

| Tên hiển thị | `key` cũ | `key` mới |
|---|---|---|
| 1,1,1-Tricloroetan | `1_1_1_tricloroetan` | `t_1_1_1_tricloroetan` |
| 1,2-Dicloroetan | `1_2_dicloroetan` | `t_1_2_dicloroetan` |
| 1,2-Dicloroeten | `1_2_dicloroeten` | `t_1_2_dicloroeten` |
| 1,2-Diclorobenzen | `1_2_diclorobenzen` | `t_1_2_diclorobenzen` |
| 1,2-Dibromo-3-cloropropan | `1_2_dibromo_3_cloropropan` | `t_1_2_dibromo_3_cloropropan` |
| 1,2-Dicloropropan | `1_2_dicloropropan` | `t_1_2_dicloropropan` |
| 1,3-Dichloropropen | `1_3_dichloropropen` | `t_1_3_dichloropropen` |
| 2,4-D | `2_4_d` | `t_2_4_d` |
| 2,4-DB | `2_4_db` | `t_2_4_db` |
| 2,4,6-Triclorophenol (mới, đặt trong nhóm thuốc BVTV/hữu cơ, vị trí xem ⚠ 2) | không có | `t_2_4_6_triclorophenol` |

Vì `key` được dùng làm cột, mã ngưỡng và nhãn "Mã thông số" trong bảng, chỉ cần đổi `key`; không thêm hàm ánh xạ. Cột "Mã thông số" sẽ hiện `t_2_4_d`… (khớp DB và `threshold_configs`).

Các phương án đã cân nhắc:
- **B. Hàm ánh xạ** `columnOf(key)` ("thêm `t_` nếu bắt đầu bằng chữ số") dùng ở `renderDetailTable` và `init-core.js`: giữ nguyên nhãn cũ nhưng thêm một lớp ánh xạ phải nhớ ở mọi chỗ dùng `param.key`; dễ sót như chính lỗi này. Không chọn.
- **C. Đổi tên cột/ngưỡng trong DB** về dạng không tiền tố: cần migration trên bảng dữ liệu nghiên cứu, nhập liệu và view đều phải đổi. Không chọn.

Tác động giao diện: bảng "Chỉ tiêu chi tiết" tăng 10 dòng (nếu có dữ liệu trong khoảng lọc), mỗi dòng đều đạt 100% với dữ liệu hiện tại. Không đổi bảng tổng hợp, cảnh báo, bản đồ, xuất file.

### 4.4 Tệp tĩnh và triển khai
- Tệp sửa: `app.js` (`WATER_PARAMS`), `init-core.js`, `index.html` (tăng `?v=` của `app.js` và `init-core.js`), `test/init_core_test.js`.
- Không thêm tệp tĩnh mới (không cần cập nhật `README.md` mục triển khai hay `server.js`).

## 5. Thuật toán và quy tắc nghiệp vụ

- `checkStatus(code, value, thresholdMap)` giữ nguyên: ngưỡng lấy theo `param_code` (`limit_min`/`limit_max`), giá trị `null`/rỗng/`'N/A'` coi là đạt và không đếm vào "số mẫu đo".
- Quy ước: **`key` trong `WATER_PARAMS` là tên cột của `view_report_results` và đồng thời là `threshold_configs.param_code`**. Chỉ tiêu mới thêm phải tuân theo, đã có test chặn.
- Mọi giá trị 0 cũng được tính là mẫu đo (đạt); đây là hành vi hiện có với các chỉ tiêu khác.

## 6. Bảo mật và quyền riêng tư
Không thêm bảng/cột được đọc ngoài cột đã được `SPEC-010` chọn; không nới quyền; không dữ liệu cá nhân. Tên chỉ tiêu và mã đưa vào bảng qua cơ chế dựng HTML hiện có (`param.name` cố định trong mã, `param.key` không đến từ người dùng).

## 7. Kế hoạch kiểm thử

| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Nhất quán dữ liệu | `test/init_core_test.js` (đổi `KNOWN_MISMATCH` thành rỗng) | (a) mọi `key` của `WATER_PARAMS` là cột của view (đối chiếu `test/fixtures/view_report_results_columns.json`) và `skipped` rỗng; (b) tập `key` của `WATER_PARAMS` **bằng đúng** tập mã trong `test/fixtures/threshold_param_codes.json` (99 mã, hai chiều: không thiếu, không thừa); (c) không trùng `key` | Không |
| Mutation | thủ công | Trả lại một khóa cũ (ví dụ `2_4_d`), hoặc bỏ mục 2,4,6-TCP: test (a)/(b) phải thất bại | Không |
| Hồi quy | Nhóm 1 của `CLAUDE.md` mục 5 + `diff stats_core.py stats_service/stats_core.py` | Không vỡ hành vi cũ; `stats_core.py` không đổi | Không |
| Giao diện thật | Thử tay với admin trên bản đã triển khai (chỉ đọc) | Tab "Thống kê & Phân tích" → "Chỉ tiêu chi tiết": thêm đúng 10 dòng, mỗi dòng "Số mẫu đo" bằng số mẫu có giá trị trong khoảng lọc (đối chiếu truy vấn đếm trên DB), 100% đạt; các dòng cũ giữ nguyên số liệu; bảng tổng hợp và cảnh báo không đổi | Đọc |

Lưu ý đã biết: `renderDetailTable` nằm trong `app.js` (không có test đơn vị), nên phần hiển thị chỉ kiểm bằng thử tay ở dòng cuối.

## 8. Triển khai, đo đạc và quay lui
- Thứ tự: sửa `WATER_PARAMS` và `init-core.js` → test → thử tay.
- Đo: số dòng bảng chi tiết trước/sau; số liệu bảng tổng hợp trước/sau trùng nhau trên cùng khoảng lọc.
- Quay lui: `git revert` commit; không có dữ liệu hay lược đồ nào bị đổi.

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 1 | Nhãn "Mã thông số" đổi từ `2_4_d` sang `t_2_4_d`. Người dùng có cần hiện mã không có tiền tố không? | Chấp nhận hiện đúng tên cột (khớp DB/ngưỡng); nếu cần có thể hiển thị bỏ tiền tố `t_` (một dòng) | Người dùng |
| 2 | Tên hiển thị và vị trí nhóm của chỉ tiêu mới `t_2_4_6_triclorophenol` ("2,4,6-Triclorophenol"): theo thứ tự cột view nó đứng sau nhóm thuốc BVTV (trước `bromat`). | Đặt trong nhóm "THUỐC BVTV" sau `trifuralin`, tên "2,4,6-Triclorophenol" | Người dùng xác nhận tên/nhóm theo Phụ lục chỉ tiêu |
| 3 | Bảng chi tiết tăng 10 dòng, toàn đạt: có làm người dùng hiểu nhầm là chỉ tiêu mới được đo? | Đây là dữ liệu đã có trong DB (khoảng 1.300 mẫu), chỉ chưa từng được hiển thị; ghi chú trong báo cáo triển khai | Người dùng |
| 4 | Chỉ tiêu `t_*` có 940/1297 mẫu bằng 0 (nghi quy ước nhập "không phát hiện" = 0). Hiển thị 100% đạt có đúng ý nghĩa nghiệp vụ không? | Giữ quy ước hiện có (giống các chỉ tiêu khác); không suy diễn thêm | Người dùng |
| 5 | Ngưỡng 10 mã này có đúng đơn vị so với giá trị nhập không (µg/L)? Đã thấy giá trị lớn nhất 2 (và 20 cho 2,4,6-TCP), thấp hơn nhiều so với ngưỡng 30 đến 2000, nên chưa có mẫu nào không đạt để kiểm tra chiều vi phạm. | Ngoài phạm vi (không đổi ngưỡng); nên có người chuyên môn rà lại khi có mẫu vượt | Người dùng |

## 10. Tiêu chí hoàn thành
- [ ] Spec được duyệt trước khi viết mã
- [ ] Test nhất quán (a), (b), (c) đạt, ghi số đạt/lỗi; đã thử đột biến thì thất bại
- [ ] Nhóm 1 của `CLAUDE.md` mục 5 đạt; `diff stats_core.py stats_service/stats_core.py` sạch
- [ ] Thử tay với admin: bảng chi tiết thêm đúng 10 dòng, các số liệu khác không đổi
- [ ] Review chéo xong (Codex: đúng đắn; thay đổi chỉ là dữ liệu mô tả nên không bắt buộc `agy`)
- [ ] `?v=` đã tăng (`app.js`, `init-core.js`)
- [ ] `specs/00`, `01`, `02` cập nhật nếu bị ảnh hưởng (dự kiến: không)
- [ ] Mục 11 đã điền

## 11. Trạng thái triển khai (điền sau khi làm)
- Commit: xem lịch sử git (commit "SPEC-011").
- Kết quả kiểm thử: nhóm 1 đạt hết (có `test/water_params_test.js` mới: 5 test; `init_core_test` 19 test, danh sách lệch rỗng); `diff stats_core.py` sạch. Thử đột biến (trả khóa `2_4_d`, bỏ mục 2,4,6-TCP) đều làm test thất bại. Test `renderDetailTable` chạy hàm thật trích từ `app.js` trong `vm`, xác nhận đọc đúng 10 chỉ tiêu.
- Khác biệt so với spec: mục 2,4,6-Triclorophenol đặt trong nhóm THUỐC BVTV ngay sau Trifuralin (mặc định ⚠ 2); đơn vị `µg/L` là của `threshold_configs`, bảng chi tiết hiện không có cột đơn vị nên không đổi. 10 cột ngưỡng bỏ khỏi `FIXED_REPORT_COLUMNS` (nay đến từ `WATER_PARAMS`). `?v=`: `app.js` 20261214f, `init-core.js` 20261214c.
- Review chéo (Codex): 1 phát hiện [THẤP], `app.js:2798` huy hiệu tỷ lệ đạt tô xanh khi làm tròn thành 100,0% dù có mẫu không đạt. Đúng, nhưng là hành vi có sẵn với mọi chỉ tiêu, ngoài phạm vi: để lại.
- Kiểm chứng trên GitHub Pages (admin, chỉ đọc, bản `4036699`): bảng "Chỉ tiêu chi tiết" có 99 dòng; 10 chỉ tiêu `t_...` có số mẫu đo 1297, 1297, 1297, 1298, 1297, 1297, 1297, 1297, 1297 và 1307 (thứ tự 9 chỉ tiêu lệch rồi 2,4,6-TCP), bằng số đếm không null trên DB; đều đạt hết, không có mẫu không đạt. Kiểm bằng cách gọi `renderDetailTable` với `allData` và `threshold_configs` thật trên trang, chưa bấm tay qua tab giao diện.
- Theo yêu cầu sau duyệt: chuyển `2,4,6-Triclorophenol` sang nhóm Phenol (ngay sau Pentachlorophenol); test cập nhật theo.
- Việc còn mở / nợ kỹ thuật: không còn. Đã sửa 2026-12-15: huy hiệu tỷ lệ đạt chỉ xanh khi không có mẫu không đạt (`fail > 0` thì đỏ, kể cả khi làm tròn 100,0%), có test hồi quy trong `water_params_test.js`.

## 12. Duyệt
Đã duyệt. Người dùng ghi "duyệt SPEC-011" (ngày, phạm vi; kèm trả lời các câu ⚠ 1 đến 5 nếu muốn đổi mặc định). Thay đổi phạm vi sau duyệt phải cập nhật spec và xin duyệt lại.

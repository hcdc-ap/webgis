# SPEC-016 — Đọc giá trị xét nghiệm (ND, <x, dấu phẩy), nhãn "Chưa đánh giá" và chuẩn hóa mã loại mẫu

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai; migration view đã áp DB thật ngày 2026-12-24 (7.442 Đạt / 380 Không đạt / 0 Chưa đánh giá, không đổi). Đã kiểm trên trình duyệt (24/12). Đã commit |
| Ngày lập / cập nhật | 2026-12-24 |
| Người đề xuất | Claude (từ `docs/HoidongNCKH/_workspace_5TV/PROPOSAL_TO_CODEBASE_AUDIT.md`, mục C2–C4) |
| Người duyệt | Chủ đề tài, 2026-12-24 (phạm vi mã + test + chạy thử ROLLBACK; chưa duyệt áp DB) |
| Liên quan | INV-02, INV-03, INV-06, INV-07; SPEC-011 (`WATER_PARAMS`) |

## 1. Bối cảnh và mục tiêu
Ba lỗi dữ liệu ngầm: (1) `checkStatus` dùng `parseFloat`, nên `ND`, `<LOD`, `0,5` thành NaN hoặc sai; đường nhập Excel chép nguyên ô, không chuẩn hóa; (2) cột `danh_gia_tu_dong` của view đưa mọi `hl_vs` khác `Đ` (kể cả trống) thành "Không đạt"; (3) mã loại mẫu bẩn (`NMN `, `NCC,HD`, `TCN>1000`) làm tách nhóm khi thống kê và `VALID_LOAI_MAU` không được dùng. Mục tiêu: không tạo mẫu "không đạt/đạt" giả, số liệu nền 2025 (2.515 mẫu, 359 không đạt) không đổi.

## 2. Phạm vi
**Trong:** `water-value-core.js` (mới) + test; `checkStatus`, bước xem trước nhập Excel, `countGroup`, các chỗ so `danh_gia_tu_dong` trong `app.js`; migration view `sql/view_danh_gia_20261224.sql` + test SQL ROLLBACK.
**Ngoài:** `UPDATE` dữ liệu lịch sử (INV-06); công suất Tân Hiệp (xử lý riêng); đổi công thức chấm điểm R; cột `hl_vs` do HCDC cấp.

## 3. Bất biến bị ảnh hưởng
| Mục | Ảnh hưởng | Cách giữ |
|---|---|---|
| INV-02 | Logic mới ở lõi thuần | `water-value-core.js` không dùng DOM/DB |
| INV-03 | Danh sách mã loại mẫu, ngưỡng | Lấy từ `VALID_LOAI_MAU`, `threshold_configs`; không hard-code trong lõi |
| INV-06 | Không sửa dữ liệu nền | Chuẩn hóa khi đọc/nhập; không `UPDATE` |
| INV-07 | Thiếu là `null` | Ô trống/`N/A` -> thiếu, không vào mẫu số |

## 4. Thiết kế
- `parseLabValue/evaluateValue`: `ND`/`KPH`/"không phát hiện" -> 0 rồi so ngưỡng (clo_du, ph vẫn Không đạt); `<x` chất ô nhiễm: 0 khi `x <= max`, ngược lại chặn; `<x` ở thông số có ngưỡng dưới (ph, clo_du) và `<LOD` không số: chặn; không có cấu hình ngưỡng: chặn; vi sinh: đạt khi 0; `0,5` -> 0,5; `1.234,5` -> 1234,5; `0.005`, `1.234` giữ nguyên; `1,234,567` và chữ rác: không hợp lệ (ok=false).
- Nhập Excel: `WaterValueCore.normalizeReportRow` chuẩn hóa thông số, `lat`/`lng` (`10,8` không bị `parseFloat` cắt thành 10) và `loaimau_id` một lần; cùng kết quả dùng cho bảng xem trước và `cleanData` gửi `INSERT`/`upsert` (`muivi` là cột text nên bỏ qua). Tải `threshold_configs`; ô bị chặn/không hợp lệ làm dòng lỗi; giá trị hợp lệ ghi dạng số; mã loại mẫu chuẩn hóa, mã lạ chỉ cảnh báo.
- `normalizeLoaiMau`: không phân biệt hoa thường/khoảng trắng; `NCC,HD` -> `NCC, HD`; `TCN>1000` -> `TCN > 1000 m3`, `TCN<1000` -> `TCN < 1000 m3` (chỉ khi khớp duy nhất).
- View: `danh_gia_tu_dong` = `Đạt` (`Đ`), `Không đạt` (`K`), `Chưa đánh giá` (còn lại); so `upper(btrim())`. App: chỉ `Không đạt` là không đạt; "Chưa đánh giá" không vào tử số hay mẫu số của dashboard.

## 5. Kiểm thử
`node test/water_value_core_test.js` (11 nhóm); `test/water_params_test.js`, `test/tab1_fail_count_test.js` (số nền 2.515/359 không đổi); `bash test/sql/run_danh_gia_test.sh` (migration áp 2 lần + 8 kiểm tra trong giao dịch ROLLBACK).

## 6. Việc còn mở
- Quyết định (24/12): bỏ qua `test/scoring_test.js` và `test/validation_test.js` trong SPEC-016 để giữ an toàn `criteria_weights` production (seed ghi đè rồi `DELETE` KN01/KN02, trọng số AHP thật 0,150 và 0,125).
- Việc tiếp theo (spec riêng): cách ly seed của hai test này bằng mã tiêu chí test riêng (không dùng KN01/KN02) hoặc chạy trên bản sao DB.
- Đã chốt (24/12): vi sinh có ngưỡng `max = 0` (không có min) nhận đúng `<1` (kèm hoặc không kèm `CFU`, `CFU/100mL`, `MPN/100mL`) -> 0 (Đạt). `<=1`, `<2`, `<10`, `<1,5`, `<LOD` không số và mọi thông số hóa lý vẫn bị chặn.
- Triển khai: thêm `water-value-core.js` vào whitelist `server.js` trên máy chạy local.

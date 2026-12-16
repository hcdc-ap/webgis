# SPEC-015 — Module 6: tổng định mức đồng bộ theo DOM (`syncQuotaTotalsFromDom`) — lập hồi tố

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai |
| Ngày lập / cập nhật | 2026-12-16 |
| Người đề xuất | Chủ đề tài (yêu cầu), Claude (soạn) |
| Người duyệt | Chủ đề tài, 2026-12-16 (duyệt hồi tố, sau khi triển khai) |
| Liên quan | SPEC-008 (định mức đề xuất), SPEC-014; INV-02 (giao diện không viết lại công thức tính điểm) |

**Ghi chú quy trình:** thay đổi này được viết trước, spec lập sau (hồi tố) theo đồng ý của chủ đề tài. Nó chỉ đổi cách **hiển thị tổng** ở bảng định mức, không đổi dữ liệu lưu.

## 1. Bối cảnh và mục tiêu
Bảng định mức Module 6 có hàng "Tổng cộng" và dòng tóm tắt (`#plan-quota-total`). Sau khi bấm "Điền theo gợi ý", tổng đứng yên cho tới khi gõ vào một ô, và dòng tóm tắt không cho biết còn số chưa lưu. Mục tiêu: tổng luôn khớp các ô đang hiển thị, đúng bằng số sẽ được lưu, và có ghi chú "— chưa lưu" khi còn ô nền vàng.

## 2. Phạm vi
**Trong phạm vi:** `plan-ui.js` (hàm hiển thị tổng), `index.html` (`?v=`), test giao diện.
**Ngoài phạm vi:** `savePlanQuota` (không đổi), DB/RLS, công thức định mức, `planner-core.js`.

## 3. Thiết kế (`plan-ui.js`)
`syncQuotaTotalsFromDom()` (thay thân của `window.planQuotaTotals`, tên cũ giữ làm bí danh vì thuộc tính `oninput` của ô nhập vẫn gọi):
- Đọc mọi `<input>` trong `#plan-quota`, nhóm theo `data-u` / `data-k`.
- Bỏ khu vực có ô "Tổng số mẫu" đã nhập rồi để trống (đúng điều kiện bỏ qua của `savePlanQuota`).
- Mỗi giá trị 4 cột `tong_mau_dinh_muc`, `min_dau`, `min_giua`, `min_cuoi` = `Math.max(0, Math.round(Number(v)) || 0)`: cùng cách làm tròn với `savePlanQuota` (`Math.round(Number(...))`), nên ô `2,9` hiện 3 và lưu 3; ô rỗng/chữ/âm = 0 (khi lưu, số âm vẫn bị từ chối bằng thông báo lỗi).
- Cập nhật `#qt-tong`, `#qt-dau`, `#qt-giua`, `#qt-cuoi` và `#plan-quota-total`: ` — Tổng: N mẫu (Đầu: a | Giữa: b | Cuối: c)`, thêm ` — chưa lưu` khi còn ô mang lớp `plan-suggested` (nền vàng).

Gọi ở: cuối `renderQuotaTable`; cuối `planFillSuggestion` (trước đây thiếu); cuối `renderQuotaKeep` sau khi khôi phục ô nhập dở; và sự kiện `input` ủy quyền trên `#plan-quota` (gắn một lần, cờ `_quotaSyncBound`).
Ô khôi phục trong `renderQuotaKeep` được gỡ lớp `plan-suggested` (đó là ô admin đã sửa; nếu giữ nền vàng, lần dựng bảng kế tiếp sẽ ghi đè bằng gợi ý).

`index.html`: `plan-ui.js?v=20261216b`. Không thêm tệp tĩnh.

## 4. Review chéo (Codex, 2 vòng) và cách xử lý
| Vòng | Phát hiện | Xử lý |
|---|---|---|
| 1 [TB] | `parseInt` làm số hiển thị lệch số lưu (`2.9` hiện 2 lưu 3; `1e2` hiện 1 lưu 100) | Dùng cùng `Math.round(Number(...))` với lưu (khác công thức `parseInt` đề nghị ban đầu) |
| 1 [TB] | `renderQuotaKeep` khôi phục ô nhưng không đồng bộ lại tổng | Gọi `syncQuotaTotalsFromDom()` sau khi khôi phục |
| 2 [TB] | Ô khôi phục còn nền vàng, lần dựng sau bị ghi đè bằng gợi ý | Gỡ `plan-suggested` khi khôi phục |
| 2 [TB] | Tổng cộng cả khu vực mà `savePlanQuota` bỏ qua (tổng mẫu trống) | Bỏ khu vực có ô tổng mẫu trống khỏi tổng |
Chưa chạy lại Codex sau lần sửa cuối (quy ước tối đa 1 vòng review lại).

## 5. Kiểm thử
- `plan_ui_smoke_test`: **59 đạt, 0 lỗi** (thêm ca "Tổng định mức theo DOM": ép số, làm tròn, bỏ khu vực trống tổng, ghi chú "— chưa lưu", cập nhật sau "Điền theo gợi ý" và khi gõ, bắt sự kiện `input` một lần, kiểm mã nguồn cho đồng bộ sau khôi phục và gỡ nền vàng). Ca cũ "Tổng số mẫu…" được chỉnh để mỗi (khu vực, cột) chỉ có một ô như bảng thật.
- Bỏ lời gọi đồng bộ sau khôi phục ô: 1 test fail.
- Toàn bộ Nhóm 1 đạt (`ahp`, `kamet_rules`, `review_fixes`, `idw_core`, `kriging_core`, `pipeline_core`, `delphi_import_core`, `appscript_convert`, `tab1_fail_count`, `planner_core` 95, `plan_ui_smoke` 59, `init_core` 19, `water_params` 6, `csccn_core` 8, `csccn_history` 14); `diff stats_core.py stats_service/stats_core.py` không khác biệt.

## 6. Rủi ro và việc còn mở
- Chưa thử tay trên giao diện thật (cần đăng nhập admin); test dùng DOM giả nên chưa kiểm sự kiện `input` của trình duyệt thật.
- Hành vi hiển thị đổi nhẹ: ô thập phân nay làm tròn (trước: cộng riêng từng ô đã làm tròn, kết quả tương tự), khu vực trống tổng mẫu không còn cộng vào tổng.

## 7. Trạng thái triển khai
Đã triển khai 2026-12-16; commit ghi trong lịch sử git cùng spec này.

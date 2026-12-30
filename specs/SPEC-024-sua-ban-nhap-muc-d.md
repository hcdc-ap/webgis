# SPEC-024 — Sửa bản nháp mục Đ của Mẫu số 03 sau review

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai; chưa xuất thử ra Google Docs |
| Ngày lập / cập nhật | 2026-12-30 |
| Người đề xuất | Chủ đề tài (từ kết quả review commit `a334690`) |
| Người duyệt | Chủ đề tài, 30/12/2026 (theo phương án đề xuất ở 9.1–9.3) |
| Liên quan | SPEC-016, SPEC-022, SPEC-023; INV-02, INV-07 |

## 1. Bối cảnh và mục tiêu
Review SPEC-023 phát hiện 6 trường hợp câu nháp ở mục Đ sai hoặc thiếu, có thể đi vào báo cáo trình ký nếu người lập không nhận ra. Mục tiêu: câu nháp không tự mâu thuẫn, không báo thiếu số liệu của tháng chưa kết thúc, không bỏ sót đơn vị nộp thiếu tháng hoặc mẫu không rõ thông số, và không gợi ý sai hướng xử lý.

## 2. Phạm vi
**Trong phạm vi:** câu nội kiểm N3, N4, K2; danh sách thông số ở N2, N3; câu xử lý clo dư ở K1; cách đọc chữ ở cột mùi vị (`muivi`).
**Ngoài phạm vi (không làm trong spec này):** thẻ và mẫu Google Docs; công thức tần suất nhóm A ở C.1.1 (4); công suất đơn vị và Module 6; sửa dữ liệu đã lưu; đổi cột kết luận đạt/không đạt của mẫu.

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên / đề xuất đổi |
|---|---|---|
| INV-02 | Đổi quy tắc soạn câu và đọc giá trị | Sửa trong `report-core.js`, `water-value-core.js`; giao diện chỉ gọi lõi |
| INV-07 | Câu nháp đang bỏ qua mẫu không rõ thông số | Nêu rõ số mẫu này |
| SPEC-023 mục 5 | N4, K2 chỉ xét đơn vị chưa nộp mẫu nào và tháng thiếu chung | Thay bằng mục 5 dưới đây |

## 4. Thiết kế
### 4.1 Dữ liệu và RLS
Không đổi bảng, quyền hay truy vấn. Không có migration.

### 4.2 Logic thuần
- `report-core.js`: sửa phần soạn mục Đ. Chữ ký `buildMau03` và tập 178 thẻ giữ nguyên.
- `water-value-core.js`: `evaluateValue` nhận mã `muivi` thì coi các chữ ở mục 5.6 là giá trị 0. Sửa ở lõi để báo cáo và hai chỗ đang gọi hàm này trong `app.js` cho cùng kết quả.

### 4.3 Giao diện
Không có điều khiển mới. Nếu duyệt câu 9.2: hai chỗ liệt kê lỗi trong `app.js` (`geterrs` và xuất CSV) dùng cùng cách đọc mùi vị.

### 4.4 Tệp tĩnh và triển khai
Không có tệp mới. Tăng `?v=` của từng tệp JS được sửa trong `index.html`.

## 5. Thuật toán và quy tắc nghiệp vụ

| # | Hiện tại | Sau khi sửa |
|---|---|---|
| 5.1 | N3 đếm đơn vị đang hoạt động nhưng đếm mẫu của cả đơn vị đã ngừng, sinh câu "0/4 đơn vị… với 1 mẫu" | Đếm mọi đơn vị thực sự có mẫu. Chỉ ghi mẫu số khi tất cả thuộc danh mục đang hoạt động; nếu không thì ghi "X đơn vị, trong đó Y đơn vị không còn trong danh mục hoạt động" |
| 5.2 | N4 xét cả 12 tháng | Chỉ xét tháng của kỳ đã kết thúc (ngày cuối nhỏ hơn ngày lập báo cáo), kể cả khi tìm tháng nộp nhiều nhất. Kỳ chưa kết thúc thì thêm câu "Kỳ báo cáo chưa kết thúc, số liệu tính đến ngày dd/mm/yyyy". Chưa có tháng nào kết thúc thì không có N4, K2 |
| 5.3 | Đơn vị nộp thiếu tháng không được nêu | N4 thêm: "K đơn vị đã nộp nhưng thiếu kết quả ít nhất một tháng". Chỉ xét đơn vị đang hoạt động, đã có mẫu và các tháng đã kết thúc. K > 0 thì có K2 |
| 5.4 | Danh sách thông số bỏ mẫu không đạt không rõ nguyên nhân | N2, N3 thêm "không rõ thông số n mẫu", dùng chung phép đếm với các bảng |
| 5.5 | Clo dư cao hay thấp đều ghi "duy trì clo dư trên mạng lưới" | Dùng câu đúng cho cả hai hướng: "kiểm soát khử trùng, giữ clo dư trong giới hạn cho phép" |
| 5.6 | Mùi vị ghi bằng chữ "Không" bị tính là không đạt | Không phân biệt hoa thường, dấu và khoảng trắng thừa: `không`, `không mùi`, `không mùi vị`, `không có mùi`, `không có mùi lạ`, `không có mùi vị lạ` được đọc là 0. Chữ khác vẫn không đạt như hiện nay |

Ảnh hưởng của 5.6: số mẫu không đạt về mùi ở bảng B.2, C.1.2 và ở thống kê có thể **giảm**. Tổng số mẫu đạt/không đạt không đổi vì lấy từ cột kết luận. Mẫu không đạt chỉ vì chữ "Không" ở cột mùi sẽ chuyển sang "không rõ thông số".

Mục 5.3 chỉ nêu số đơn vị, không nêu tên, giống câu "chưa có kết quả nội kiểm" hiện nay.

## 6. Bảo mật và quyền riêng tư
Không đổi dữ liệu gửi đi, trừ vài con số tổng hợp trong câu. Không thêm tên, địa chỉ hay tọa độ.

## 7. Kế hoạch kiểm thử

| Tầng | Tệp | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi báo cáo | `test/report_core_test.js` | Mỗi mục 5.1–5.5 một ca hồi quy; biên ngày 14 và 15; kỳ chưa bắt đầu; vẫn đủ 178 thẻ | Không |
| Lõi đọc giá trị | `test/water_value_core_test.js` | 5.6: các chữ được nhận, chữ lạ vẫn không đạt, thông số khác không đổi | Không |
| Hồi quy | Nhóm 1 trong `CLAUDE.md` | Không vỡ hành vi cũ | Không |
| Dữ liệu thật | Chỉ đọc, **khi được cho phép**: liệt kê các giá trị `muivi` khác nhau và số lượng | Danh sách chữ ở 5.6 đã đủ chưa | Chỉ đọc |

Ca "đúng một nửa" trong test SPEC-023 phải đổi kỳ vọng: hai đơn vị ở ca đó thiếu tháng nên theo 5.3 sẽ được nêu. Mỗi ca mới phải thất bại khi gỡ bản sửa tương ứng.

## 8. Triển khai, đo đạc và quay lui
Chỉ đẩy tệp tĩnh. Quay lui: hoàn tác commit và tăng `?v=`. Báo cáo Google Docs đã xuất trước đó không tự đổi; muốn có câu mới phải xuất lại.

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 9.1 | ⚠ Đơn vị nộp thiếu bao nhiêu tháng thì nêu ở 5.3? | Từ 1 tháng, vì C.1.1 (4) cũng đòi đủ 12 tháng. Đơn vị mới hoạt động giữa kỳ sẽ bị tính là thiếu, do hệ thống không có ngày bắt đầu | Chủ đề tài |
| 9.2 | ⚠ Danh sách mẫu và file CSV cũng đang báo lỗi "Mùi vị: Không". Sửa luôn? | Có, cùng một nguyên nhân | Chủ đề tài |
| 9.3 | ⚠ Cho phép đọc các giá trị `muivi` trên CSDL thật? | Có, chỉ đọc giá trị và số lượng, trước khi viết mã | Chủ đề tài |

## 10. Tiêu chí hoàn thành
- [x] Spec được duyệt trước khi viết mã
- [x] Test lõi và nhóm 1 đạt, ghi số đạt/lỗi
- [x] Review chéo xong, từng phát hiện đã kiểm chứng
- [x] `?v=` đã tăng
- [x] SPEC-023 mục 5 có ghi chú dẫn tới SPEC-024
- [x] Mục 11 đã điền

RLS, SQL và dọn dữ liệu test: không áp dụng, vì không đổi CSDL.

## 11. Trạng thái triển khai
- Commit: xem lịch sử git, thông điệp bắt đầu bằng "SPEC-024".
- Đã làm: 5.1–5.5 trong `report-core.js`; 5.6 là hàm `khongMui` trong `water-value-core.js`, dùng ở `evaluateValue` và ba chỗ liệt kê lỗi mùi vị trong `app.js` (`geterrs`, xuất CSV, bảng Cảnh báo vốn chỉ nhận chữ "không").
- Dữ liệu thật (chỉ đọc, 30/12/2026): `muivi` chỉ có `0` (6.917 mẫu) hoặc trống (905 mẫu), chưa có dòng nào ghi chữ. Vì vậy 5.6 hiện **không làm đổi** số liệu nào, chỉ phòng khi file nhập ghi chữ.
- Kiểm thử: `report_core_test` 28 đạt, 0 lỗi; `water_value_core_test` 16 nhóm đạt; các test nhóm 1 đạt. Gỡ từng bản sửa 5.1–5.6 thì test đều thất bại.
- Test SPEC-023 đổi kỳ vọng ở ca tháng thiếu, theo mục 7.
- Review chéo (Codex), 2 phát hiện: (1) cách đọc mùi vị nhận rộng hơn mục 5.6, đã sửa thành danh sách chính xác kèm test; (2) mẫu ghi ngày sau ngày lập báo cáo vẫn được tính, không sửa vì sẽ đổi tổng ở các bảng, ngoài phạm vi.
- Giao diện thật (30/12/2026, chạy local, tài khoản admin, chỉ đọc): bản xem trước kỳ 2026 hiện đủ mục Đ, số trong câu khớp bảng, 178 thẻ, không có lỗi console. Cả 72 đơn vị đã nộp đều thiếu ít nhất một tháng, vì số liệu từ 15/09/2026 chưa đầy đủ.
- Việc còn mở: xuất thử ra Google Docs; quyết định có cảnh báo mẫu ghi ngày trong tương lai không (cần spec riêng).

## 12. Duyệt
Người dùng ghi "duyệt SPEC-024", kèm trả lời 9.1–9.3 nếu khác phương án đề xuất.

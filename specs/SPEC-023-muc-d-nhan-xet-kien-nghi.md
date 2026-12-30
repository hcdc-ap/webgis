# SPEC-023 — Tự soạn mục Đ (Nhận xét, kiến nghị) của Mẫu số 03 từ số liệu

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai trong mã; chờ sửa mẫu Google Docs và xuất thật |
| Ngày lập / cập nhật | 2026-12-29 |
| Người đề xuất | Chủ đề tài |
| Người duyệt | Chủ đề tài, 29/12/2026 (gồm mục 9.1: có nêu tên đơn vị) |
| Liên quan | SPEC-022; INV-02, INV-03, INV-07, INV-12 |

## 1. Bối cảnh và mục tiêu
Mục Đ của Mẫu số 03 đang là dòng chấm trong mẫu Google Docs, người lập phải tự viết. Mục tiêu: khi xuất báo cáo, mục Đ có sẵn bản nháp sinh từ chính số liệu của kỳ, đổi năm hoặc đổi dữ liệu thì câu chữ đổi theo. Người lập vẫn đọc và sửa trước khi trình ký.

## 2. Phạm vi
**Trong phạm vi:** hai thẻ mới `NHAN_XET`, `KIEN_NGHI` trong `report-core.js`; hiện trong bản xem trước; test.
**Ngoài phạm vi:** gọi AI để viết văn; ô sửa nội dung trên web (sửa trong Google Docs); tự chuyển mẫu đột xuất sang B.3; đổi CSDL.

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên |
|---|---|---|
| INV-02 | Thêm quy tắc soạn câu | Nằm trong lõi `report-core.js`, có test Node |
| INV-03 | Câu có số liệu, tên đơn vị, tên tháng | Mọi số, tên, năm lấy từ dữ liệu. Chỉ câu khung và bảng "nhóm thông số → hướng xử lý" là văn bản, đặt một chỗ |
| INV-07 | Thiếu dữ liệu | Không đủ căn cứ thì bỏ câu, không viết "0" hay "tốt" |
| INV-12 | Xem trước dùng HTML | Escape như các thẻ khác |

## 4. Thiết kế
### 4.1 Dữ liệu và RLS
Không đổi. Dùng dữ liệu `buildMau03` đã nhận.

### 4.2 Lõi
`buildMau03` trả thêm `tags.NHAN_XET`, `tags.KIEN_NGHI`: chuỗi nhiều dòng, mỗi ý một dòng bắt đầu bằng "- ". Tổng số thẻ từ 176 lên 178.

### 4.3 Giao diện
Thêm thẻ "Đ. Nhận xét, kiến nghị (bản nháp)" vào bản xem trước.

### 4.4 Mẫu Google Docs (chủ đề tài tự sửa)
Trong mẫu, thay hai dòng chấm ở mục Đ bằng:
`1. Nhận xét` / `{{NHAN_XET}}` / `2. Kiến nghị` / `{{KIEN_NGHI}}`. Không cần sửa Apps Script vì script thay mọi thẻ nhận được. Mẫu chưa có thẻ thì báo cáo vẫn xuất như cũ.

### 4.5 Tệp tĩnh
Tăng `?v=` của `report-core.js`, `app.js`. Không có tệp mới.

## 5. Quy tắc nghiệp vụ
> Các câu N2, N3, N4, K1, K2 đã được chỉnh theo SPEC-024 (mục 5); khi khác nhau thì theo SPEC-024.

Mỗi câu chỉ xuất hiện khi điều kiện đúng.

**Nhận xét**

| # | Điều kiện | Nội dung sinh ra |
|---|---|---|
| N1 | Có mẫu ngoại kiểm | Số đơn vị được giám sát trên tổng số phụ trách; số mẫu; tỷ lệ đạt |
| N2 | Có mẫu ngoại kiểm không đạt | Thông số không đạt kèm số mẫu; tên đơn vị có mẫu không đạt kèm số mẫu, xếp giảm dần |
| N3 | Có mẫu nội kiểm | Số đơn vị có kết quả trên tổng số phụ trách; số mẫu; tỷ lệ đạt; thông số không đạt |
| N4 | Có đơn vị chưa có kết quả nội kiểm, hoặc có tháng thiếu | Số đơn vị chưa có kết quả; các tháng của kỳ có số đơn vị nộp dưới **một nửa** tháng nộp nhiều nhất; kết luận "chưa đủ cơ sở đánh giá tần suất cả năm" |
| N5 | Có mẫu nội kiểm thiếu thông số nhóm A | Số mẫu thiếu; thông số thiếu nhiều nhất |

**Kiến nghị**

| # | Điều kiện | Nội dung sinh ra |
|---|---|---|
| K1 | Có mẫu ngoại kiểm hoặc nội kiểm không đạt | Đề nghị các đơn vị liên quan tìm nguyên nhân, khắc phục, xét nghiệm lại; thêm hướng xử lý theo nhóm thông số có vượt |
| K2 | Như N4 | Đề nghị đơn vị chưa nộp hoặc nộp thiếu bổ sung kết quả nội kiểm |
| K3 | Như N5 | Đề nghị xét nghiệm đủ thông số nhóm A |
| K4 | Có đơn vị thiếu số hộ | Đề nghị đơn vị cung cấp số hộ, số dân được cấp nước |

Hướng xử lý theo nhóm: vi sinh và clo dư → kiểm soát khử trùng, duy trì clo dư trên mạng lưới; độ đục, màu, sắt, mangan → kiểm tra công đoạn lọc, súc xả đường ống, bể chứa; pH → kiểm soát hóa chất điều chỉnh pH; thông số khác → rà soát nguồn nước và công nghệ xử lý.

Câu chữ không khẳng định nguyên nhân, không nhận định "an toàn" hay "nguy cơ" vì số liệu không đủ để kết luận. Ngưỡng "một nửa" là hằng số có tên trong lõi.

## 6. Bảo mật và quyền riêng tư
Gửi thêm tên đơn vị cấp nước và số mẫu không đạt tới Apps Script hiện có. Không gửi địa chỉ, tọa độ, tên hộ.

## 7. Kế hoạch kiểm thử

| Tầng | Tệp | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi | `test/report_core_test.js` | Đủ 178 thẻ; đổi dữ liệu thì câu đổi; không có mẫu không đạt thì không có N2, K1; không có dữ liệu thì chuỗi rỗng; tháng thiếu đúng biên một nửa; nhóm thông số đúng hướng xử lý; số trong câu bằng số ở bảng | Không |
| Hồi quy | Nhóm 1 trong `CLAUDE.md` | Không vỡ hành vi cũ | Không |
| Xuất thật | Chủ đề tài xuất lại sau khi sửa mẫu | Mục Đ xuống dòng đúng, không còn `{{` | Chỉ đọc |

## 8. Triển khai và quay lui
Sửa mẫu Google Docs và đẩy mã cùng lúc: nếu mẫu có thẻ mà mã chưa lên thì báo cáo in nguyên `{{NHAN_XET}}`. Quay lui: hoàn tác commit và trả lại hai dòng chấm.

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi | Đề xuất |
|---|---|---|
| 9.1 | Có nêu tên đơn vị có mẫu ngoại kiểm không đạt? | Có, để cơ quan nhận báo cáo biết nơi cần xử lý |
| 9.2 | Sửa tay số ở bảng B.2.1 sau khi xuất (ví dụ chuyển mẫu chung cư sang B.3) | Phải sửa cả câu tương ứng ở mục Đ; nêu trong hướng dẫn |

## 10. Tiêu chí hoàn thành
- [x] Spec được duyệt trước khi viết mã
- [x] Test lõi và hồi quy đạt, ghi số đạt/lỗi
- [x] Review chéo xong, từng phát hiện đã kiểm chứng
- [x] `?v=` đã tăng; hướng dẫn sử dụng đã cập nhật
- [ ] Xuất thử một báo cáo thật
- [x] Mục 11 đã điền

## 11. Trạng thái triển khai
- Commit: xem lịch sử git, thông điệp bắt đầu bằng "SPEC-023".
- Đã làm: thẻ `NHAN_XET`, `KIEN_NGHI` trong `report-core.js`; thẻ xem trước trong `app.js`; hướng dẫn mục 6A.
- Tháng thiếu tính theo tháng của kỳ (ngày 15 đến ngày 14) và ghi bằng ngày, tháng liền nhau được gộp.
- Kiểm thử: `report_core_test` 23 đạt, 0 lỗi; toàn bộ test nhóm 1 đạt. Chạy lõi trên dữ liệu thật kỳ 2026 (chỉ đọc): số trong câu khớp các bảng.
- Review chéo (Codex), 5 phát hiện: 4 đã sửa kèm test (mẫu chưa đánh giá, tỷ số đơn vị ngừng hoạt động, đơn vị trùng tên, kỳ không có mẫu nội kiểm); 1 bỏ vì `?v=` đã tăng ở `index.html`.
- Việc còn mở: chủ đề tài thêm hai thẻ vào mẫu Google Docs sau khi mã đã lên web, rồi xuất thử.

## 12. Duyệt
Người dùng ghi "duyệt SPEC-023".

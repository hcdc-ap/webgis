# SPEC-028 — Ghi rõ số tạm và bộ nền 2025 trên webapp

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai 2026-12-30 |
| Ngày lập / cập nhật | 2026-12-30 |
| Người đề xuất | Chủ đề tài |
| Người duyệt | Chủ đề tài, 2026-12-30 |
| Liên quan | SPEC-027 (Tab 1 bộ 2026); INV-02, INV-03, INV-07; `02` mục 5 |

## 1. Bối cảnh và mục tiêu
Kết quả nghiên cứu được trình bày trên webapp, sau này đưa vào báo cáo đề tài dạng Word. Chủ đề tài quyết định ngày 30/12/2026: **tạm thời không cần xuất PDF**. Mục tiêu: người xem cửa sổ **Kết quả nghiên cứu**, hoặc lấy số từ đây sang Word, không nhầm số tạm hay số bộ nền 2025 thành kết quả của đề tài.

## 2. Phạm vi
**Trong phạm vi:** nhãn số tạm ở Tab 2 (web và CSV); câu hướng dẫn ở Tab 3; khung nhìn bản đồ 2026 ở Tab 1.

**Ngoài phạm vi:** mọi thay đổi về PDF (nút hiện có giữ nguyên, không sửa thêm); tạo tệp Word; công thức, trọng số và dữ liệu trong CSDL; đề cương.

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên / đề xuất đổi |
|---|---|---|
| INV-02 | Có quy tắc xét "số tạm" | Đặt trong `ahp-core.js`, giao diện chỉ gọi |
| INV-03 | Câu ở Tab 3 ghi cứng N≈1.219 (thực tế 1.330) | Bỏ số ghi cứng |
| INV-07 | Trọng số chưa có chuyên gia đang trông như kết quả | Ghi rõ là số tạm |

## 4. Thiết kế
### 4.1. Dữ liệu và RLS
Không áp dụng: không đổi bảng, quyền, hàm hay dữ liệu.

### 4.2. Tab 2: trọng số AHP
Hàm thuần mới trong `ahp-core.js` trả danh sách lý do; rỗng nghĩa là số chính thức. Trọng số là **số tạm** khi có một trong các điều sau:
- chưa có tiêu chí nào được giữ lại;
- chưa có chuyên gia AHP hợp lệ, hoặc kết quả còn là sơ bộ;
- mã tiêu chí trong bảng trọng số khác danh sách tiêu chí được giữ lại.

Khi là số tạm: tên bảng thành "Bảng trọng số AHP (số tạm)"; khung cảnh báo nêu lý do và câu "Không dùng làm kết quả đề tài"; dòng đầu trong bảng ghi "SỐ TẠM" để CSV mang theo nhãn; thẻ "Tổng trọng số" không hiện màu xanh kèm dấu đạt. Đủ điều kiện thì nhãn tự mất.

### 4.3. Tab 3
Bỏ "N≈1.219". Ghi rõ: "Tab này dùng **bộ nền 2025**, không phải kết quả của đề tài. Kiểm chứng bộ 2026 ở Chấm điểm nguy cơ."

### 4.4. Tab 1: bản đồ 2026
Canh theo các phường/xã đất liền để đọc được. Đặc khu Côn Đảo vẫn được vẽ; số điểm của đặc khu ghi thành một dòng dưới bản đồ. Đặc khu nhận theo tên "Đặc khu" trong danh mục phường/xã, không ghi cứng mã.

### 4.5. Tệp tĩnh
Không thêm tệp. Tăng `?v=` của `app.js` và `ahp-core.js` (cả `index.html` và `ahp.html`).

## 5. Quy tắc nghiệp vụ
Không đổi con số nào; chỉ đổi nhãn và khung nhìn.

## 6. Bảo mật và quyền riêng tư
Không đổi quyền. Bản đồ vẫn ở mức phường/xã. Chữ lấy từ CSDL được escape.

## 7. Kế hoạch kiểm thử

| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi | `test/ahp_test.js` | Từng lý do số tạm; đủ điều kiện thì không còn nhãn | Không |
| Giao diện | `test/nghien_cuu_ui_smoke_test.js` | Nhãn có trong bảng (nên có trong CSV); bản đồ bỏ đặc khu khi canh khung nhưng vẫn vẽ | Không |
| Hồi quy | Nhóm 1 trong `CLAUDE.md` | Không vỡ hành vi cũ | Không |
| Giao diện thật | Admin mở Tab 1, 2, 3 | Nhãn đúng, bản đồ đọc được | Chỉ đọc |

## 8. Triển khai và quay lui
Chỉ là tệp tĩnh, đưa lên sau khi được phép push. Quay lui bằng cách trả lại bản web trước.

## 9. Rủi ro và câu hỏi mở
Không có câu hỏi cần quyết. Rủi ro ghi nhận: nút xuất PDF còn trên web nhưng các lỗi trình bày đã biết của nó (nút bấm bị in, bảng sang trang mất tiêu đề, biểu đồ co nhỏ) không được sửa trong spec này.

## 10. Tiêu chí hoàn thành
- [x] Spec được duyệt trước khi viết mã
- [x] Test đạt, ghi số đạt/lỗi; đã xem giao diện thật
- [x] Review chéo; từng phát hiện đã kiểm chứng
- [x] `?v=`, `02`, `HUONG_DAN_NGHIEN_CUU.md` đã cập nhật
- [x] Mục 11 đã điền

## 11. Trạng thái triển khai
**2026-12-30, đã đưa lên web (chủ đề tài duyệt).**

- 27 tệp test JavaScript không cần CSDL đạt.
- Đã xem bằng dữ liệu thật (admin, nạp tạm mã mới vào trang, chỉ đọc): Tab 2 hiện số tạm với hai lý do (chưa có tiêu chí được giữ lại, chưa có chuyên gia hợp lệ); bản đồ canh theo đất liền, Côn Đảo ghi 5 điểm.
- Codex: 1 phát hiện, đã sửa (câu chú thích đặc khu).

## 12. Duyệt
Người dùng ghi "duyệt SPEC-028".

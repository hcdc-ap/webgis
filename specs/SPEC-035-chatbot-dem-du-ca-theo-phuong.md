# SPEC-035 — Chatbot đếm đủ ca tiêu chảy theo phường/xã

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai 2027-01-02; chờ chủ đề tài hỏi lại tháng 6/2026 |
| Ngày lập / cập nhật | 2027-01-02 |
| Người đề xuất | Phát hiện khi chủ đề tài hỏi thử chatbot (SPEC-033) |
| Người duyệt | Chủ đề tài, 2027-01-02 |
| Liên quan | SPEC-029, SPEC-033; INV-05 |

## 1. Bối cảnh và mục tiêu
Chatbot đếm đúng tổng số ca nhưng chia theo phường/xã từ **50 dòng đầu** (`.limit(50)`, không có thứ tự). Kỳ có trên 50 ca thì số theo phường và xếp hạng đều sai. Tháng 6/2026 (227 ca, 75 phường/xã):

| Phường | Chatbot trả lời | CSDL |
|---|---|---|
| Tân Hưng | không nhắc | **15** (cao nhất) |
| Bình Trưng | không nhắc | 14 |
| An Khánh | 5, "nhiều nhất" | 13 |
| Tân Mỹ | 5, "nhiều nhất" | 9 |

Mục tiêu: số ca theo phường/xã cộng lại bằng đúng tổng số ca, với mọi kỳ.

## 2. Phạm vi
**Trong phạm vi:** phần dịch tễ trong `supabase/functions/hcdc-chatbot/index.ts`, test. **Ngoài phạm vi:** dữ liệu trong `epidemic_diarrhea`, quyền truy cập, câu lệnh cho AI ngoài phần số liệu dịch tễ, web.

## 3. Bất biến bị ảnh hưởng
Không đổi bất biến. INV-05: đọc ít dữ liệu người bệnh hơn.

## 4. Thiết kế
- Đọc đủ mọi dòng của kỳ, theo trang 1.000 dòng, `order('id')`. Năm 2026 có 2.647 ca, tức 3 trang.
- Chỉ lấy `ward_commune, classification` thay cho `select('*')`: ngày sinh, địa chỉ người bệnh không còn được tải vào hàm.
- Chuẩn hóa tên phường về Unicode NFC trước khi gộp: 9 ca tháng 6/2026 (Phường Tân Mỹ) lưu dạng tổ hợp.
- Chuỗi gửi AI ghi rõ số ca từng phường, xếp giảm dần, bằng nhau thì theo tên: `Phường A: 15 ca (phân loại...)`. Hiện chuỗi này không có số ca.
- Số dòng đọc được khác tổng số ca, hoặc một trang bị lỗi: báo không đọc được số liệu (như SPEC-033), không trả lời số thiếu.
- CSDL, lõi JS, giao diện, tệp tĩnh: không đổi.

## 5. Quy tắc nghiệp vụ
Giữ điều kiện hiện có: `diagnosis = 'Tiêu chảy'`, theo `admission_date`. Ca không ghi phường/xã gộp vào "Chưa xác định".

## 6. Bảo mật
AI vẫn chỉ nhận số gộp. Quyền gọi giữ như SPEC-033.

## 7. Kế hoạch kiểm thử
| Tầng | Kiểm gì | Chạm hệ thống thật? |
|---|---|---|
| `test/chatbot_quyen_test.js` (thêm ca) | 2.647 ca giả: tổng theo phường bằng 2.647, thứ tự đúng; tên NFC và NFD gộp một; trang lỗi hoặc thiếu dòng thì báo lỗi; không chọn cột cá nhân. Đặt lại giới hạn 50 thì test thất bại | Không |
| Hồi quy | Nhóm 1 | Không |
| Sau triển khai | Gọi bằng khóa công khai nhận 401; chủ đề tài hỏi lại tháng 6/2026: cao nhất là Tân Hưng 15, Bình Trưng 14 | Có, chỉ đọc |

## 8. Triển khai và quay lui
So bản đang chạy với repo, triển khai, kiểm 401, commit và push. Quay lui: tệp ở commit `5b010df`.

## 9. Rủi ro và câu hỏi mở
| # | Rủi ro | Phương án | Người quyết |
|---|---|---|---|
| 1 | Câu hỏi cả năm gửi AI danh sách dài hơn (tối đa khoảng 168 phường/xã) | Chấp nhận | — |
| 2 | Thêm tối đa vài truy vấn mỗi câu hỏi | Chấp nhận; đọc ít cột hơn trước | — |

## 10. Tiêu chí hoàn thành
- [x] Spec được duyệt trước khi viết mã
- [x] Test đạt, và thất bại khi đặt lại giới hạn 50
- [x] Review chéo xong
- [ ] Hỏi lại tháng 6/2026 khớp CSDL
- [x] `CLAUDE.md` cập nhật số spec

## 11. Trạng thái triển khai
**Ngày 2027-01-02: đã triển khai phiên bản 72.**

- `test/chatbot_quyen_test.js` 17 nhóm ca đạt; thất bại khi đặt lại giới hạn 50, bỏ thứ tự, bỏ chuẩn hóa tên, bỏ kiểm tổng, chọn mọi cột. Nhóm 1: 28/28 tệp đạt.
- Gọi thật bằng khóa công khai: 401. Mã đang chạy giống repo.
- Review chéo, đã sửa: tên phường toàn khoảng trắng gộp vào "Chưa xác định" (Codex).
- Review chéo, không sửa: lọc theo đơn vị (agy; trái câu 1 mục 9 SPEC-033 đã duyệt); giới hạn khoảng ngày (agy; cả bảng chỉ 2.709 dòng, tối đa 3 trang); gộp bằng một truy vấn SQL để tránh lệch khi dữ liệu đổi giữa hai trang (Codex; cần migration, chỉ xảy ra khi vừa xóa vừa thêm ca đúng lúc hỏi).
- Chưa kiểm: câu trả lời thật bằng tài khoản đăng nhập.

## 12. Duyệt
Chờ chủ đề tài ghi "duyệt SPEC-035".

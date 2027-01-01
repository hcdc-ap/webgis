# SPEC-030 — Chặn tự duyệt mẫu và bọc 22 hàm quyền cao

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai trên CSDL 2026-12-31; commit `34b8e3d` |
| Ngày lập / cập nhật | 2026-12-31 |
| Người đề xuất / duyệt | Chủ đề tài, 2026-12-31: "thực hiện luôn, nhưng phải đảm bảo webapp vận hành đúng, chính xác" |
| Liên quan | SPEC-029 (câu hỏi 3, 4), INV-05, INV-13 |

## 1. Mục tiêu
1. Người dùng thường gọi thẳng API không tự đặt được mẫu nước thành "đã duyệt".
2. Advisor hết 30 cảnh báo hàm `SECURITY DEFINER` của ứng dụng; web và Google Script không phải sửa.

## 2. Phạm vi
**Trong phạm vi:** `sql/boc_ham_definer_20261231.sql`, tệp quay lui, test. **Ngoài phạm vi:** mã web, nội dung 22 hàm, 8 cảnh báo PostGIS, mục mật khẩu lộ, giao diện duyệt mẫu.

## 3. Bất biến
INV-05: thêm ràng buộc phía server, không nới quyền. INV-13: chạy lại được, không đổi dữ liệu.

## 4. Thiết kế
- **Tự duyệt:** thêm chính sách `RESTRICTIVE` cho `INSERT` trên `water_reports`: không phải admin thì `status = 'pending'` và `nguoi_duyet`, `ghi_chu_admin` để trống. Hiện trạng: 7.822 mẫu đều đã duyệt; web không gửi `unit_id` nên người dùng thường chưa nộp được mẫu qua web, vì vậy không luồng nào đang chạy bị ảnh hưởng. Admin nhập và ghi đè như cũ.
- **Bọc hàm:** chuyển 22 hàm sang lược đồ `private` (không mở qua API), giữ nguyên thân hàm và quyền. Ở `public` để hàm trung gian `SECURITY INVOKER` cùng tên, tham số, giá trị mặc định, kiểu trả về, tính biến động và quyền gọi.
- Kiểm mã bí mật và kiểm admin vẫn nằm trong thân hàm. Việc bọc chủ yếu làm sạch advisor, không thay các kiểm tra đó.

## 5. Quy tắc nghiệp vụ
Không đổi công thức hay số liệu.

## 6. Quy tắc bảo trì
Migration nào `create or replace` một trong 22 hàm ở `public` sẽ thay hàm trung gian bằng hàm `DEFINER` (vẫn chạy đúng, nhưng cảnh báo hiện lại). Chạy lại `sql/boc_ham_definer_20261231.sql` ngay sau đó. Thêm hàm `DEFINER` mới thì thêm tên vào danh sách.

## 7. Kế hoạch kiểm thử
| Tệp / lệnh | Kiểm gì |
|---|---|
| `test/sql/run_boc_ham_definer_test.sh` | 132 lượt gọi trước/sau giống hệt; chữ ký, quyền giữ nguyên; các ca tự duyệt; quay lui |
| Test SQL Delphi, AHP, KAMET, `research_*` | Chạy với 22 hàm đã bọc |
| `test/sim/*_db_rollback.js` | Trọn quy trình Delphi, AHP, khóa, mở kết cục, kiểm chứng |
| Sau khi áp | Gọi API bằng khóa công khai; mở web; chạy lại advisor |

## 8. Triển khai và quay lui
Test `ROLLBACK` đạt rồi mới áp thật. Quay lui: `sql/boc_ham_definer_20261231_quay_lui.sql`.

## 9. Rủi ro
Nếu sau này cho người dùng thường nộp mẫu qua web thì cần gửi `unit_id` và để admin duyệt; làm ở spec riêng.

## 10. Trạng thái triển khai
**Đã áp thật ngày 2026-12-31, commit `34b8e3d`.**

- `run_boc_ham_definer_test.sh` 16/16, `run_advisor_test.sh` 23/23 (chạy lại sau khi áp).
- 6 bộ test SQL Delphi, AHP, KAMET, `research_*` và hai mô phỏng trọn quy trình đạt khi đi qua hàm đã bọc (các runner khi đó chưa tự nạp hàm bọc; SPEC-032 bổ sung); 27 tệp test JavaScript đạt.
- 11 hàm gọi qua API bằng khóa công khai: phản hồi giống hệt trước và sau khi áp. Trang AHP và Delphi trên web thật hiện đúng thông báo với mã sai.
- Advisor: 15 cảnh báo (8 PostGIS, 1 mật khẩu lộ, 6 `unused_index`).
- Review: sửa quay lui (giới hạn 22 hàm, giữ bản mới hơn ở `public`) và phép đếm theo chữ ký. Bỏ: tách lược đồ riêng (`private` không mở qua API, quyền từng hàm đã kiểm); quyền `authenticated` (cả 22 hàm vốn đã có); chạy khi chưa có `private` (SPEC-029 đã tạo).
- Chưa kiểm: thao tác bằng tài khoản đăng nhập trên trình duyệt; Google Script thật với khóa đúng.

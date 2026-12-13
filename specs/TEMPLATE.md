<!--
HƯỚNG DẪN DÙNG MẪU (xóa khối chú thích này khi tạo spec thật)
- Sao chép tệp này thành specs/SPEC-XXX-<ten-ngan>.md (XXX tăng dần; từ SPEC-007 trở đi).
- Điền đủ mọi mục. Mục không áp dụng thì ghi "Không áp dụng" kèm lý do một dòng, không bỏ trống.
- Điểm chưa chắc ghi bằng dấu ⚠ ở mục 9 và hỏi người duyệt; không tự quyết thay.
- DỪNG sau khi hoàn thành mục 1–10 và chờ người dùng duyệt (mục 12). Không viết mã trước khi có duyệt.
- Spec đã triển khai thì điền mục 11 và cập nhật specs/00, 01, 02 nếu bất biến, lược đồ/RLS hoặc đặc tả nền thay đổi.
-->

# SPEC-XXX — <Tên ngắn gọn của nâng cấp>

| Mục | Giá trị |
|---|---|
| Trạng thái | Dự thảo / Chờ duyệt / Đã duyệt / Đang triển khai / Đã triển khai / Hủy |
| Ngày lập / cập nhật | YYYY-MM-DD |
| Người đề xuất | |
| Người duyệt | (điền khi được duyệt, kèm ngày) |
| Liên quan | SPEC khác, module, bất biến (`INV-xx`) |

## 1. Bối cảnh và mục tiêu
Vấn đề cần giải quyết, ai dùng, vì sao bây giờ. Một đến ba câu cho mục tiêu đo được (ví dụ "chạy dưới 10 giây với 2.700 điểm").

## 2. Phạm vi
**Trong phạm vi:** …
**Ngoài phạm vi (không làm trong spec này):** …

## 3. Bất biến và đặc tả nền bị ảnh hưởng
Liệt kê mục của `00-INVARIANTS.md` và `02-MODULES-BASELINE.md` mà thay đổi **chạm tới**. Nếu cần **đổi** một bất biến, nêu lý do và nội dung mới.

| Mục | Ảnh hưởng | Cách giữ nguyên / đề xuất đổi |
|---|---|---|

## 4. Thiết kế
### 4.1 Dữ liệu và RLS
- Bảng/cột mới hoặc đổi (DDL đầy đủ), khóa, ràng buộc `check`.
- Ma trận quyền mới (anon / thường / admin) cho từng bảng; chính sách RLS cụ thể.
- Hàm RPC mới: tham số, loại (`invoker`/`definer`), quyền `execute`, kiểm admin/mã bí mật, giới hạn đầu vào, thời gian chạy dự kiến với role `authenticated`.
- Migration: tên tệp `sql/<ten>_YYYYMMDD.sql`, idempotent; có cần nạp dữ liệu ban đầu không; **dữ liệu có sẵn bị động chạm không** (mặc định: không).

### 4.2 Logic thuần (`*-core.js`)
- Hàm công khai mới/đổi (chữ ký, đầu vào/đầu ra), quy tắc phá thế, xử lý `null`, độ phức tạp. Không DOM, không Supabase.

### 4.3 Giao diện (`*-ui.js` / `app.js`)
- Màn hình, điều khiển, trạng thái lỗi/rỗng/đang tải, cảnh báo hiển thị cho người dùng. Chỉ admin hay mọi người dùng.
- Cách escape HTML và vô hiệu hóa công thức CSV/Excel.

### 4.4 Tệp tĩnh và triển khai
- Tệp mới/đổi; vị trí thẻ trong `index.html` và giá trị `?v=` mới; dòng thêm vào mục "Triển khai" của `README.md`; **ghi chú thêm whitelist `STATIC_FILES` của `server.js` (local, không vào git)**.

## 5. Thuật toán và quy tắc nghiệp vụ
Công thức, ngưỡng, giá trị mặc định (và nơi cấu hình chúng, theo INV-03), thứ tự ưu tiên khi bằng nhau, trường hợp biên.

## 6. Bảo mật và quyền riêng tư
Dữ liệu nhạy cảm đi qua đâu; ai đọc/ghi được; bề mặt tấn công mới (XSS, injection, `anon` gọi RPC); nội dung công khai theo chủ đích nếu có (nêu căn cứ).

## 7. Kế hoạch kiểm thử
| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi JS | `test/<ten>_core_test.js` | ca thường, biên, đầu vào xấu, tái lập (xáo trộn đầu vào cho cùng kết quả) | Không |
| Giao diện (Supabase giả) | `test/<ten>_ui_smoke_test.js` | luồng chính, lỗi, XSS, snapshot lưu | Không |
| SQL + RLS | `test/sql/<ten>_test.sql` + `run_<ten>_test.sh` | admin được; thường và `anon` bị chặn; giới hạn đầu vào; `check`; **trong giao dịch `ROLLBACK`** | Có (không để lại gì) |
| Hồi quy | các test ở `CLAUDE.md` mục 5 liên quan module bị ảnh hưởng | không vỡ hành vi cũ | Theo từng test |
| Giao diện thật | thử tay với admin | ghi chú dữ liệu test đã tạo và đã dọn | Có (dọn sạch, đếm dòng trước/sau) |

Mỗi lỗi sửa kèm test hồi quy; kiểm tra test **fail** khi gỡ bản sửa.

## 8. Triển khai, đo đạc và quay lui
- Thứ tự chạy migration/seed; ai chạy; trên môi trường nào trước.
- Số đo hiệu năng cần báo (đo bằng role `authenticated`, dữ liệu thật).
- **Cách quay lui:** bước SQL/tệp để hoàn tác; dữ liệu nào không hoàn tác được.

## 9. Rủi ro và câu hỏi mở (⚠)
| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|

## 10. Tiêu chí hoàn thành
- [ ] Spec được duyệt trước khi viết mã
- [ ] Test lõi + giao diện + SQL (ROLLBACK) đạt, ghi số đạt/lỗi
- [ ] RLS: kiểm admin / thường / anon
- [ ] Review chéo xong (đường dẫn `.sql`/RLS: cả hai reviewer); từng phát hiện đã kiểm chứng
- [ ] `?v=` đã tăng; `README.md` (Triển khai + ghi chú whitelist `server.js`) đã cập nhật
- [ ] `specs/00`, `01`, `02` cập nhật nếu bị ảnh hưởng
- [ ] Dữ liệu test trên DB thật đã dọn sạch (đếm dòng trước/sau)
- [ ] Mục 11 đã điền

## 11. Trạng thái triển khai (điền sau khi làm)
- Commit: `<hash>`
- Kết quả kiểm thử: …
- Số đo hiệu năng: …
- Khác biệt so với spec: …
- Việc còn mở / nợ kỹ thuật: …

## 12. Duyệt
Người dùng ghi "duyệt SPEC-XXX" (ngày, phạm vi được duyệt). Thay đổi phạm vi sau duyệt phải cập nhật spec và xin duyệt lại.

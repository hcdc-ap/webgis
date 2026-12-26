# SPEC-020 — Khớp câu hỏi thu dữ liệu với định nghĩa tiêu chí, hỏi ngưỡng ở Delphi vòng 1

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai phần mã; chờ chủ form và chủ trang tính dán script |
| Ngày lập / cập nhật | 2026-12-25 |
| Người đề xuất | Nhóm nghiên cứu (sau khi sửa định nghĩa XR05, XR07, XR09, XR10, HQ03 ở Bảng 2.2 đề cương) |
| Người duyệt | Người dùng, 2026-12-25 (kèm hai quy tắc ⚠ số 1 và 2) |
| Liên quan | SPEC-018 mục 4.6, SPEC-019; Bảng 2.2 đề cương |

## 1. Bối cảnh và mục tiêu
Bảng 2.2 vừa được làm rõ. Đối chiếu ngày 25/12/2026:

| Tiêu chí | Đề cương | Hệ thống hiện tại | Kết luận |
|---|---|---|---|
| XR05 | Đơn vị cấp nước đánh giá theo ngưỡng chuyên gia chốt | Câu hỏi Có/Không, không nêu ngưỡng | Lệch |
| XR07 | Nước tại chính điểm lấy từ giếng/nguồn tự khai thác; mức phường chỉ khi thiếu | Hỏi "Khu dân cư tại đây có dùng giếng khoan..." | Lệch |
| XR09 | Trị tuyệt đối chênh lệch, điểm phần trăm, trên ngưỡng | Không tính (chờ ngưỡng) | Không trái |
| XR10 | Phường/xã có ít nhất một phản ánh | Tiêu đề không nêu đơn vị; hướng dẫn ghi "phường/xã hoặc khu vực"; `co_khieu_nai = so_khieu_nai > 0` | Lệch ở câu hỏi, công thức đúng |
| HQ03 | Ca/100.000 dân, min–max | Cột số, min–max; chưa có dữ liệu | Khớp |

Ngoài ra đề cương ghi ngưỡng do chuyên gia Delphi chốt, nhưng phiếu vòng 1 không có câu nào hỏi ngưỡng.

Mục tiêu: người điền trả lời đúng điều đề cương định nghĩa; ngưỡng có nơi để chuyên gia đề xuất.

## 2. Phạm vi
**Trong phạm vi:** tiêu đề và hướng dẫn 3 cột (XR05, XR07, XR10) của trang `Data_2026`; `tools/appscript_thuoc_tinh_2026.gs`; thêm câu hỏi ngưỡng vào Google Form vòng 1 bằng `tools/appscript_delphi_form.gs`; test và hướng dẫn.

**Ngoài phạm vi:** không đổi lược đồ CSDL, RLS, `scoring-core.js`, công thức R và R_NC. Không tính XR09, HQ03. Không tự động tổng hợp ngưỡng.

## 3. Bất biến và đặc tả nền bị ảnh hưởng
| Mục | Ảnh hưởng | Cách giữ nguyên / đề xuất đổi |
|---|---|---|
| Zero-Hardcode | Ngưỡng | Không ghi số ngưỡng vào mã; ngưỡng XR02, XR08 vẫn nhập trên web như hiện nay |
| Thiếu dữ liệu không thành 0 | XR07, XR10 | Giữ nguyên quy tắc của SPEC-018 |

## 4. Thiết kế
### 4.1 Dữ liệu và RLS
Không áp dụng: tên cột CSDL và hàm đồng bộ giữ nguyên.

### 4.2 Câu hỏi trên trang `Data_2026`
| Tiêu chí | Tiêu đề mới | Hướng dẫn mới |
|---|---|---|
| XR05 | XR05. Điểm có bất lợi về thủy lực theo ngưỡng hướng dẫn không? | Chọn "Có" nếu cốt nền cao, xa nguồn cấp hoặc lưu lượng nhỏ, theo ngưỡng do nhóm nghiên cứu gửi sau Delphi. Chưa nhận được ngưỡng thì chọn "Chưa có số liệu". Không tính áp lực thấp (XR02) và nhánh cụt (XR03). |
| XR07 | XR07. Nước tại chính điểm này có lấy từ giếng khoan hoặc nguồn tự khai thác không? | "Có": lấy từ giếng/nguồn tự khai thác; "Không": lấy từ mạng cấp nước tập trung. Chỉ biết tình hình chung của phường/xã thì vẫn trả lời, và ghi XR07 ở cột ước lượng. |
| XR10 | XR10. Số vụ phản ánh, khiếu nại về chất lượng nước trong phường/xã, năm 2026 | Đếm trong phường/xã của điểm, từ 01/01/2026 đến 31/12/2026. Các điểm cùng phường/xã ghi cùng một số. Đã tra và không có thì ghi 0. |

Script chỉ nhận tiêu đề mới. Trang còn tiêu đề cũ thì script dừng, gửi thư báo và CSDL giữ nguyên dữ liệu trước đó.

### 4.3 Kiểm tra thêm khi đồng bộ
Các điểm cùng `Phường/xã` có số vụ XR10 khác nhau thì ghi vào trang `Loi_dong_bo` và coi XR10 của phường/xã đó là thiếu, không tự chọn số.

### 4.4 Câu hỏi ngưỡng trong phiếu Delphi vòng 1

**Đã hủy bởi SPEC-021 (26/12/2026):** ngưỡng quy định trước ở Bảng 2.2; phiếu không hỏi ngưỡng. Câu hỏi XR05, XR07 ở mục 4 cũng được SPEC-021 thay.
Hàm `themCauNguong()` thêm một phần cuối form, các câu trả lời ngắn, không bắt buộc:

1. XR02: áp lực tối thiểu tại điểm (mét cột nước).
2. XR05: ngưỡng cốt nền, khoảng cách tới nguồn cấp, lưu lượng (ba câu).
3. XR08: bán kính vùng đệm nguồn ô nhiễm (đề xuất ban đầu 500 m).
4. XR09: chênh lệch tỷ lệ không đạt giữa hai mùa (điểm phần trăm); các tháng thuộc mùa mưa.
5. HQ02: bán kính quanh trường học, bệnh viện (đề xuất ban đầu 300 m).

Hàm sao lưu form trước khi sửa, không sửa khi form đã có phiếu, chạy lại không tạo câu trùng. Câu trả lời nằm trong Google Sheet của form, không vào CSDL; bộ đọc phiếu hiện đã bỏ qua các câu chữ khác.

### 4.5 Tệp tĩnh và triển khai
Không đổi tệp nạp từ `index.html`, không đổi `?v=`.

## 5. Quy tắc nghiệp vụ
XR07 lấy từ thông tin mức phường là **ước lượng**: theo SPEC-018, giá trị này coi là thiếu ở phân tích chính và chỉ dùng ở phân tích độ nhạy.

## 6. Bảo mật và quyền riêng tư
Không thêm dữ liệu gửi ra ngoài: `Phường/xã` chỉ đọc trong script, không gửi lên CSDL. Không ghi ID form hoặc trang tính vào kho mã.

## 7. Kế hoạch kiểm thử
| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Script | `node test/appscript_thuoc_tinh_test.js` | tiêu đề mới; tiêu đề cũ bị từ chối; XR10 lệch trong cùng phường bị báo và thành thiếu | Không |
| Script | `node test/appscript_delphi_form_test.js` | thêm đủ câu; chạy lại không trùng; form có phiếu thì không sửa | Không |
| Script | `node test/appscript_delphi_tu_dong_test.js` | phiếu có câu ngưỡng vẫn đọc đủ 16 tiêu chí; bỏ trống câu ngưỡng vẫn nhận | Không |
| Hồi quy | nhóm 1 trong `CLAUDE.md` mục 5 | không vỡ hành vi cũ | Không |

## 8. Triển khai và quay lui
1. Trước khi mở vòng 1: chủ form dán script mới, chạy `themCauNguong`.
2. Trước khi gửi trang tính cho đơn vị cấp nước: đổi 3 tiêu đề, hướng dẫn trên trang và dán script mới **trong cùng một lần**, rồi chạy `chayThu`.
3. Ô XR05, XR07, XR10 đã điền theo câu hỏi cũ phải được người điền xem lại.

Quay lui: khôi phục 3 tiêu đề và script cũ; form có bản sao lưu. CSDL không đổi.

## 9. Rủi ro và câu hỏi mở (⚠)
| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 1 | ⚠ XR07 chỉ có thông tin mức phường | Coi là ước lượng (mục 5) | Người dùng |
| 2 | ⚠ Cách chốt ngưỡng từ câu trả lời vòng 1 | Lấy trung vị, trình lại ở vòng 2, ghi biên bản khóa | Người dùng |
| 3 | XR07 bắt buộc: thiếu nhiều thì dưới 70% và chuyển thành tùy chọn | Giữ quy tắc đề cương | Đã có |
| 4 | Google Form đã mở và có phiếu | Không sửa form; gửi câu hỏi ngưỡng riêng | Người dùng |

## 10. Tiêu chí hoàn thành
- [x] Spec được duyệt trước khi viết mã
- [x] Các test mục 7 đạt, ghi số đạt/lỗi
- [x] Review chéo, từng phát hiện đã kiểm chứng
- [x] `HUONG_DAN_NGHIEN_CUU.md` cập nhật
- [x] Mục 11 đã điền

## 11. Trạng thái triển khai
- Commit: cùng commit với tệp spec này (2026-12-25).
- Kiểm thử 2026-12-25: toàn bộ nhóm 1 đạt (21 tệp Node, kiểm chứng thống kê Python, so `stats_core.py`). Không chạm CSDL.
- Review chéo: agy không có phát hiện; Codex 3. Đã thêm test bỏ trống câu ngưỡng. Bỏ 2: khóa chống chạy đồng thời (hàm chỉ chủ form chạy một lần) và kiểm loại câu trùng tiêu đề (tiêu đề chỉ do script này tạo).
- Lỗi có sẵn của SPEC-018, lộ ra khi chạy `chayThu` thật ngày 25/12/2026: kênh API từ chối `UPDATE` không có `WHERE` trong `research_toado_nhan` và `research_lop_duyet`. Đã thêm `where true` (không đổi hành vi) và `test/sql_where_test.js`. Test SQL (ROLLBACK) đạt; đã áp hai hàm lên CSDL thật 25/12/2026, dữ liệu trước và sau không đổi.
- Việc còn mở: chủ form chạy `themCauNguong`; chủ trang tính dán script mới và đổi 3 tiêu đề trong cùng một lần, rồi chạy `chayThu`.

## 12. Duyệt
Người dùng ghi "duyệt SPEC-020".

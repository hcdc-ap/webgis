# SPEC-021 — Công cụ bám đề cương: phiếu Delphi, ngưỡng đặt trước, phân tích độ nhạy

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai mã và CSDL; chờ người dùng chạy script trên form và trang tính |
| Ngày lập / cập nhật | 2026-12-26 (viết lại sau khi bỏ câu hỏi ngưỡng) |
| Người đề xuất | Nhóm nghiên cứu |
| Người duyệt | Người dùng, 26/12/2026 |
| Liên quan | SPEC-018, SPEC-019, SPEC-020 (hủy mục 4.4: câu hỏi ngưỡng); INV-02, INV-03, INV-07 |

## 1. Bối cảnh và mục tiêu
Đề cương (bản 26/12/2026) là chuẩn duy nhất. Hội đồng chuyên gia gồm nhiều lĩnh vực nên Delphi chỉ đánh giá tiêu chí; ngưỡng được quy định trước ở Bảng 2.2 (mục 2.4.2). Mục tiêu: hết mọi dòng "Lệch" dưới đây, không thêm quy tắc nào ngoài đề cương.

| Bước (Bảng 2.7) | Đề cương | Công cụ hiện tại | Kết luận |
|---|---|---|---|
| 1 | Mức định vị, loại Mức 3, không gộp tự động | Trang Nghiên cứu 2026 | Khớp |
| 3–5 | Mốc thang riêng cho từng phương diện (Phụ lục 4) | Form và `delphi.js` ghi "Rất không đồng ý … Rất đồng ý" | **Lệch 1** |
| 4 | Cột "Đơn vị cung cấp; tần suất" và "Ý kiến" | Script sửa form không tạo; form thật chưa kiểm | **Lệch 2** |
| 4–5 | Phiếu không hỏi ngưỡng; định nghĩa và ngưỡng gửi kèm phiếu | Script có hàm thêm 8 câu ngưỡng; phiếu không hiện định nghĩa | **Lệch 3** |
| 6 | XR05: đơn vị cấp nước đánh giá theo hồ sơ mạng, ghi điều kiện và căn cứ | Câu hỏi ghi "theo ngưỡng hướng dẫn", không có cột căn cứ | **Lệch 4** |
| 6 | XR02 dưới 10 m; XR08 500 m; HQ02 300 m | XR02 để trống cho admin nhập; XR08 mặc định 500; HQ02 300 | **Lệch 5** (XR02) |
| 6 | XR07: tỷ lệ hộ còn dùng nước giếng cho sinh hoạt ở nơi đã có mạng cấp nước, theo phường/xã; dùng Có/Không cho mọi điểm khi dưới 70% điểm có tỷ lệ | Hỏi nguồn nước giếng tại chính điểm lấy mẫu, lưu 0/1 | **Lệch 8** |
| 7–8 | AHP, R, R_NC, độ phủ, Jenks | `ahp-core.js`, `scoring-core.js` | Khớp |
| 9 | Biên bản khóa ghi ngưỡng đã dùng và thay đổi nếu có (Phụ lục 9) | Bản khóa chưa ghi | **Lệch 6** |
| 11 | Độ nhạy (viii) có XR02 ở 20 m; (xi) loại XR10, XR11, HQ03 | Chưa có hai phương án này | **Lệch 7** |

## 2. Phạm vi
**Trong phạm vi:** tám dòng "Lệch".
**Ngoài phạm vi:** tính XR09 và HQ03 (làm khi tiêu chí được giữ lại); tập mở rộng từ 01/7/2025; công thức R, R_NC, KAMET, AHP; dữ liệu 2025.

## 3. Bất biến và đặc tả nền bị ảnh hưởng
| Mục | Ảnh hưởng | Cách giữ |
|---|---|---|
| INV-02 | Hai phương án độ nhạy mới | Thêm vào `phuongAnDoNhay` trong `scoring-core.js`, có test Node |
| INV-03 | Ngưỡng 10 m, 20 m | Đặt một chỗ trong `scoring-core.js`, cạnh các bán kính độ nhạy đang có |
| INV-07 | Điểm thiếu áp lực | Vẫn là NA, không thành 0 |

## 4. Thiết kế
### 4.1 Dữ liệu và RLS
Không có bảng mới, không đổi RLS. Thêm cột tỷ lệ XR07 (0–100, NULL khi chưa biết) và cột căn cứ XR05; cách đo XR07 do lõi suy ra từ dữ liệu và ghi vào bản khóa (`xr07_cach_do`), không lưu cột riêng để không lệch nhau; cột 0/1 hiện có được giữ. Tên XR07 trên phiếu đổi theo Bảng 2.2, chỉ khi chưa có phiếu nào. Giá trị XR07 trả lời theo câu hỏi cũ không được dùng lại. `research_lock` kiểm bản khóa có đủ ngưỡng XR02, XR08, HQ02 khớp giá trị đang dùng để tính (migration `sql/research_bam_de_cuong_20261226.sql`, idempotent).

### 4.2 Logic thuần
`phuongAnDoNhay` thêm `xr02_20` (tính lại từ áp lực gốc; thiếu áp lực gốc thì ghi lý do không chạy) và `bo_su_viec` (loại XR10, XR11, HQ03 rồi chuẩn hóa lại trọng số).

Chọn cách đo XR07 (tỷ lệ hoặc 0/1) trên tỷ lệ điểm có dữ liệu, trước khi phân loại BB/TC và không đọc kết cục; tỷ lệ được chuẩn hóa min–max bằng hàm sẵn có.

### 4.3 Giao diện và script
- `tools/appscript_delphi_form.gs`: bỏ `themCauNguong`; mốc thang đúng nguyên văn Phụ lục 4; định nghĩa và ngưỡng ở Bảng 2.2 làm dòng hướng dẫn của từng câu; thêm hai câu không bắt buộc "Đơn vị cung cấp; tần suất" và "Ý kiến". Form đã có phiếu thì không sửa.
- `delphi.js`: mốc thang và định nghĩa như trên. Hai nơi cùng đọc `THANG`, `DINH_NGHIA` trong `delphi-import-core.js`.
- `tools/appscript_thuoc_tinh_2026.gs` và trang `Data_2026`: thay câu XR07 bằng hai cột (tỷ lệ %; Có/Không/NA), sửa câu XR05, thêm cột "XR05. Điều kiện và căn cứ".
- `app.js`: ô ngưỡng XR02 điền sẵn 10; biên bản khóa có dòng ngưỡng.

### 4.4 Tệp tĩnh và triển khai
Không có tệp tĩnh mới. Tăng `?v=` của tệp được sửa.

## 5. Thuật toán và quy tắc nghiệp vụ
Theo Bảng 2.2, mục 2.4.2 và 2.6.2 của đề cương, không có quy tắc riêng.

## 6. Bảo mật và quyền riêng tư
Không thu thêm thông tin cá nhân. Không ghi ID form, Sheet vào kho mã.

## 7. Kế hoạch kiểm thử
| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi JS | `test/scoring_core_test.js` | hai phương án mới; thiếu áp lực; áp lực đúng 10 và 20 m; bỏ hết tiêu chí sự việc; XR07 ở đúng 70% và dưới 70%, tỷ lệ 0 khác NULL | Không |
| Script | `test/appscript_delphi_form_test.js`, `test/appscript_delphi_tu_dong_test.js`, `test/appscript_thuoc_tinh_test.js` | chữ khớp Phụ lục 4; không còn câu ngưỡng; bộ đọc phiếu bỏ qua hai câu mới | Không |
| Giao diện | `test/nghien_cuu_ui_smoke_test.js` | ngưỡng điền sẵn, biên bản khóa | Không |
| SQL | `test/sql/run_research_protocol_test.sh`, `test/sim/quy_trinh_db_rollback.js` | từ chối khóa khi thiếu hoặc lệch ngưỡng; kết cục giả; ROLLBACK | Có, không để lại gì |

## 8. Triển khai, đo đạc và quay lui
Test ROLLBACK, xin phép áp migration, đưa web lên, sau cùng người dùng chạy script trên form. Quay lui: khôi phục hàm cũ, cột mới để trống.

## 9. Rủi ro và câu hỏi mở (⚠)
| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 1 | ⚠ Nguồn tỷ lệ hộ dùng giếng: phường/xã có thể không có số liệu | Hỏi UBND, trạm y tế phường/xã; không có thì theo quy tắc 70% của đề cương | Người dùng |
| 2 | Form thật có thể khác script | Kiểm cấu trúc trước khi sửa, khác thì dừng | Script tự kiểm |

## 10. Tiêu chí hoàn thành
- [x] Spec được duyệt trước khi viết mã
- [x] Không còn dòng "Lệch" ở mục 1
- [x] Test lõi, giao diện, SQL (ROLLBACK) đạt, ghi số đạt/lỗi
- [x] Review chéo xong (cả hai reviewer)
- [x] `?v=` đã tăng; `specs/01`, `02` cập nhật
- [x] Dữ liệu test đã dọn sạch
- [x] Mục 11 đã điền

## 11. Trạng thái triển khai

**26/12/2026:** viết xong mã cho cả tám dòng "Lệch". Migration đã áp lên CSDL thật ngày 26/12/2026 (người dùng duyệt), kiểm lại đạt. Chưa chạy script trên form và trang tính thật.

| Lệch | Nơi sửa |
|---|---|
| 1, 2, 3 | `delphi-import-core.js` (một nguồn chữ), `tools/appscript_delphi_form.gs`, `delphi.js`, `delphi.html` |
| 4, 8 | `tools/appscript_thuoc_tinh_2026.gs` (hàm `doiCauHoi` đổi trang tính), `scoring-core.js` (`cachDoGieng`) |
| 5, 6 | `scoring-core.js` (`NGUONG_DE_CUONG`), `app.js`, `research_lock` |
| 7 | `scoring-core.js` (`phuongAnDoNhay`) |

**Kiểm tra:** nhóm 1 của `CLAUDE.md` mục 5 đạt hết; `run_research_protocol_test.sh`, `run_delphi_tu_dong_test.sh` và `quy_trinh_db_rollback.js` đạt, dấu vết CSDL trước và sau không đổi. Hai bài SQL không chạy cùng lúc được (Supabase CLI đổi mật khẩu tạm mỗi lần đăng nhập).

**Review chéo:** hai vòng, 12 phát hiện, sửa 10. Không sửa: (1) server tự lấy ngưỡng thay cho client, vì `research_lock` đã từ chối ngưỡng không khớp; (2) dữ liệu XR07 cũ lọt vào khi chạy lại migration cũ cùng script cũ, vì README quy định chạy lại tệp SPEC-021 ngay sau đó và CSDL từ chối script cũ.

**Còn mở:** người dùng dán hai script rồi chạy `suaForm`, `doiCauHoi`.

## 12. Duyệt
Người dùng duyệt ngày 26/12/2026 ("duyệt SPEC-021"). Áp migration lên CSDL thật và commit cần cho phép riêng.

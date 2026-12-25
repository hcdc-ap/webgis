# SPEC-019 — Tự động hóa từ thu phiếu Delphi đến kết quả nghiên cứu

| Mục | Giá trị |
|---|---|
| Trạng thái | **Đã duyệt, đã viết mã và test, đã áp migration và nạp băm khóa (25/12/2026); chờ chủ form chạy `thuNghiem`** |
| Ngày lập / cập nhật | 2026-12-25 |
| Người đề xuất | Chủ dự án ("từ khi triển khai đến nhận kết quả nghiên cứu sẽ hoàn toàn tự động") |
| Người duyệt | Chủ dự án, 2026-12-25 (Google Form cho vòng 1, tự gửi email từ tài khoản chủ form, giữ 2 điểm duyệt) |
| Liên quan | SPEC-018 đợt 1 (phải áp migration trước), Module 1–5, INV-02, INV-05, INV-13 |

## 1. Bối cảnh và mục tiêu
Hiện admin phải: tải CSV từ Google Sheet, nạp tay, sao chép 20 link gửi từng chuyên gia, tự nhắc người chưa nộp, rồi bấm chạy từng đoạn. Mục tiêu: **admin chỉ còn 2 lần bấm duyệt** (chốt tiêu chí, lưu trọng số); mọi việc khác tự chạy.

## 2. Phạm vi
**Trong phạm vi:**
1. Phiếu vòng 1 nộp trên Google Form tự vào `delphi_responses`.
2. Tự gửi email link vòng 2, link AHP và thư nhắc.
3. Bảng "QUY TRÌNH TỰ ĐỘNG" tự chạy tiếp khi admin mở, tới điểm duyệt kế tiếp.
4. Bài thử trọn quy trình trên form thật, có bước dọn.

**Ngoài phạm vi:** tự chốt thay người (mục 5.3); dữ liệu 2026 và điểm nguy cơ theo đề cương (SPEC-018 đợt 2, 3); thu thuộc tính từ đơn vị cấp nước.

## 3. Bất biến và đặc tả nền bị ảnh hưởng
| Mục | Ảnh hưởng | Cách giữ nguyên / đề xuất đổi |
|---|---|---|
| INV-02 lõi thuần | Apps Script cần đổi nhãn sang điểm | Dán nguyên `delphi-import-core.js` vào dự án Apps Script, không viết lại công thức |
| INV-05 quyền riêng tư | Có thêm đường ghi từ ngoài | Chỉ gửi mã chuyên gia và điểm; họ tên, đơn vị, email, ý kiến tự do ở lại Google |
| `02` mục 1 | Thêm kênh nhập tự động | Giữ nhập CSV làm dự phòng; cập nhật `02` cùng đợt |

## 4. Thiết kế
### 4.1 Dữ liệu và RLS
- Migration `sql/delphi_tu_dong_YYYYMMDD.sql`. Bảng `delphi_kenh_khoa(khoa_bam text)` bật RLS, không có policy: chỉ lưu **băm** SHA-256 của khóa kênh.
- `delphi_form_submit(p_khoa text, p_rows jsonb)`, `SECURITY DEFINER`, `anon` gọi được nhưng phải đúng khóa. Kiểm: đủ 16 tiêu chí, đúng một mã chuyên gia có trong danh mục, Likert 1–5, khả năng đo lường 1–3. **Từ chối khi vòng 1 đã đóng** (có tiêu chí khác `ung_vien`), nên phiếu muộn không làm hỏng kết quả đã chốt. Nộp lại khi vòng còn mở thì thay phiếu cũ.
- `delphi_viec_can_gui(p_khoa text)`, `SECURITY DEFINER`: trả mã chuyên gia đang bật, giai đoạn (`vong2` / `ahp`), đã nộp hay chưa và mã bí mật để dựng link. Không trả họ tên hay điểm.
- Dữ liệu có sẵn: không động tới.

### 4.2 Logic thuần
- `pipeline-core.js`: thêm `viecTuChay(assess)` trả các bước được chạy không cần hỏi. Có test.

### 4.3 Apps Script (gắn với form, tài khoản chủ form)
- `tools/appscript_delphi_tu_dong.gs`: `caiDat()` tạo khóa kênh ngẫu nhiên, lưu ở Script Properties, in ra băm để admin nạp vào CSDL, và cài 2 trigger.
- Trigger nộp phiếu: đổi nhãn bằng lõi, gọi `delphi_form_submit`; lỗi thì gửi email cho chủ form.
- Trigger mỗi ngày: gọi `delphi_viec_can_gui`, gửi link cho người chưa nhận, nhắc người chưa nộp sau 3 ngày, tối đa 3 lần. Email lấy từ một trang riêng "Danh bạ" trong Sheet, admin điền một lần.

### 4.4 Giao diện
- Mở bảng điều phối thì tự chạy tới điểm duyệt kế tiếp; nút hiện có vẫn giữ. Tăng `?v=` các tệp liên quan.

## 5. Quy tắc nghiệp vụ
1. Đóng vòng 1 là lúc admin bấm mở vòng 2 (không tự đóng theo ngày).
2. Chuyển bước giữ nguyên điều kiện hiện có: đủ phiếu vòng 2; ít nhất 8 chuyên gia AHP hợp lệ.
3. **Giữ 2 điểm duyệt của người.** Quy tắc là tất định nên máy tính được, nhưng đề cương cam kết kết quả do hai người tính độc lập và biên bản khóa bộ tiêu chí – trọng số trước khi xem kết cục. Tự chốt hoàn toàn sẽ làm mất bằng chứng này.

## 6. Bảo mật và quyền riêng tư
- **Form và Sheet không được để "bất kỳ ai có link đều sửa được"**: Sheet sẽ chứa họ tên, email và điểm từng người.
- Mã CG01–CG10 dễ đoán, form không kiểm được người nộp. Giảm thiểu: gửi link form điền sẵn mã riêng cho từng người, đối chiếu email nộp với Danh bạ, lệch thì không nhập và báo chủ form.
- Lộ khóa kênh: kẻ xấu ghi được phiếu vòng 1 khi vòng còn mở và đọc được mã bí mật link. Đổi khóa bằng cách chạy lại `caiDat()`.

## 7. Kế hoạch kiểm thử
| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi JS | `pipeline_core_test.js` | bước nào được tự chạy; không bao giờ tự chốt | Không |
| Apps Script (giả) | `test/appscript_delphi_tu_dong_test.js` | gửi đúng dữ liệu, không có họ tên/email; nhắc tối đa 3 lần; mã lệch email | Không |
| SQL + RLS | `test/sql/run_delphi_tu_dong_test.sh` | sai khóa, thiếu tiêu chí, vòng đã đóng, nộp lại, `anon` không đọc bảng khóa | Có (ROLLBACK) |
| Toàn quy trình | `node test/sim/quy_trinh_db_rollback.js` (đã có) | CSV đến kiểm chứng thống kê, so dấu vết DB trước/sau | Có (ROLLBACK) |
| Form thật | `thuNghiem()` trong Apps Script | nộp 1 phiếu mã `CG99` (chỉ tồn tại lúc thử), kiểm tới CSDL, rồi xóa phiếu, dòng Sheet, dòng CSDL và mã `CG99` | Có (dọn sạch, đếm dòng trước/sau) |

## 8. Triển khai và quay lui
1. Áp migration SPEC-018 đợt 1. 2. Chủ form chạy `suaForm` (`tools/appscript_delphi_form.gs`). 3. Áp migration SPEC-019. 4. Chủ form chạy `caiDat`. 5. Chạy `thuNghiem`. 6. Đưa giao diện lên.
**Quay lui:** gỡ 2 trigger, `drop function` hai RPC; quay về nhập CSV. Phiếu đã nhập vẫn giữ.

## 9. Rủi ro và câu hỏi mở (⚠)
| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 1 | Giữ 2 lần bấm duyệt hay tự chốt cả | **Giữ** (mục 5.3) | Chủ dự án |
| 2 | Thu vòng 1 bằng Google Form hay trên `delphi.html` như vòng 2 | **Google Form** vì đã có và giữ thông tin cá nhân ngoài CSDL. `delphi.html` an toàn hơn về định danh nhưng phải thêm chỗ lưu thông tin chuyên gia | Chủ dự án |
| 3 | Tự gửi email từ tài khoản chủ form | Có, tối đa 3 lần nhắc | Chủ dự án |
| 4 | Hội đồng đạo đức cần biết kênh thu phiếu và thư nhắc | Ghi vào hồ sơ đạo đức trước khi gửi | Chủ nhiệm đề tài |

## 10. Tiêu chí hoàn thành
- [ ] Spec được duyệt trước khi viết mã
- [ ] Mọi test ở mục 7 đạt, ghi số đạt/lỗi
- [ ] Review chéo cả hai reviewer
- [ ] `?v=`, `README.md`, `HUONG_DAN_NGHIEN_CUU.md`, `specs/01`, `02` đã cập nhật
- [ ] Dữ liệu thử đã dọn sạch (đếm dòng trước/sau)

## 11. Trạng thái triển khai (25/12/2026)
**Tệp:** `sql/delphi_tu_dong_20261225.sql`, `tools/appscript_delphi_tu_dong.gs`, `pipeline-core.js` (`tuChay`), `pipeline.js`, `app.js` (cảnh báo đóng vòng 1), `?v=20261225b`.

**Khác với thiết kế:**
- `delphi_viec_can_gui` đổi tên `delphi_kenh_trang_thai`, trả thêm danh mục tiêu chí để dùng một hàm cho cả hai việc.
- Chỉ nhận phiếu và gửi thư cho chuyên gia **Đang bật**: cài xong chưa gửi gì cho tới khi admin bật.
- Bản thử không nộp phiếu `CG99` mà dùng `p_thu`: CSDL ghi thật rồi hoàn tác, phiếu giả chỉ nằm trong bộ nhớ, nên không có gì phải dọn.
- Mở bảng điều phối chỉ tự chạy chấm điểm và kiểm chứng, không tự bật hộp thoại duyệt.

- Thư gửi dạng HTML kèm bản chữ thuần; `thuNghiem` gửi 3 thư mẫu. Thêm `chinhForm` (mỗi người 1 phiếu, được sửa, tắt xem tổng hợp để giữ tính độc lập của Delphi).

**Kiểm thử:** `appscript_delphi_tu_dong_test.js`, `pipeline_core_test.js`, `pipeline_ui_smoke_test.js`, `run_delphi_tu_dong_test.sh` (ROLLBACK, áp hai lần) và `quy_trinh_db_rollback.js` (vòng 1 đi qua kênh form) đều đạt.

**Review chéo:** Codex 6, agy 2 phát hiện. Sửa 6: khóa chống phiếu cũ đè phiếu mới, báo chủ form khi lỗi trạng thái, thư lỗi không tính lượt, hiện lỗi khi tự chạy, chỉ trả mã bí mật khi cần, bắt buộc form thu email. Bỏ 2: hội đồng dưới 8 người được ra kết quả "sơ bộ" theo đề cương (SPEC-018); CR > 0,10 đã bị `trg_validate_ahp` từ chối lúc nộp.

**Còn mở:**
- Đã xử lý: 8 tiêu chí `giu_lai` từ bản dựng thử được đưa về `ung_vien` (chủ dự án duyệt, có sao lưu) để vòng 1 mở.
- Chủ form chạy `thuNghiem`. Chưa thử trigger và email trên Google thật.
- Script không phân biệt được email "Đã xác minh" với email tự nhập: chủ form phải chọn đúng trong cài đặt.

## 12. Duyệt
Người dùng ghi "duyệt SPEC-019" (ngày, phạm vi).

# SPEC-036 — Công cụ chạy đúng đề cương bản tháng 01/2027, tự động từ Delphi đến Chương 3

| Mục | Giá trị |
|---|---|
| Trạng thái | **Đã duyệt 2027-01-02**, xong giai đoạn A và B, còn giai đoạn C |
| Ngày lập / cập nhật | 2027-01-02 |
| Người đề xuất | Rà soát codebase sau khi chốt đề cương |
| Người duyệt | Chủ dự án (2027-01-02) |
| Liên quan | SPEC-018, 019, 020, 021, 025, 026, 027, 030; INV-02, 03, 05, 06, 07, 08, 10, 13 |

## 1. Bối cảnh và mục tiêu

Đề cương vừa sửa là chuẩn duy nhất. Công cụ còn chạy theo bản cũ (SPEC-018, 026). Đã mở mã kiểm chứng; năm lệch nặng nhất:

| # | Hiện trạng | Hậu quả |
|---|---|---|
| 1 | Phiếu vòng 2 chọn sẵn điểm vòng 1 (`delphi.js`, biến `prev`) | Chuyên gia bấm gửi là giữ nguyên điểm, độ ổn định cao giả tạo |
| 2 | Chốt KAMET xong là kênh tự chuyển sang giai đoạn `ahp` và gửi thư mời (`delphi_kenh_trang_thai`) | Chuyên gia so sánh cặp trên danh sách chưa xử lý chồng lấn |
| 3 | Trigger từ chối ma trận CR > 0,10 (`ahp_server_validation_20261211.sql`) | Không ghi được CR lần đầu như đề cương yêu cầu |
| 4 | BP01, BP02 tính trên mọi mẫu đã duyệt của 12 tháng trước (`research_tinh_tieu_chi`, bảng tạm `_truoc`) | Lẫn mẫu nội kiểm năm 2025 |
| 5 | Điểm Mức 3 vẫn vào min/max, Jenks, xếp hạng (`chamBoDuLieu`) | Sai phạm vi phân tích |

**Mục tiêu:** sau khi người dùng nhập liệu và bấm các nút chốt, mọi con số của Bảng 3.1–3.9 và biên bản khóa do công cụ tính và xuất ra, không có bước tính tay. Các quyết định chuyên môn (chốt phiếu, chốt danh sách, khóa, mở kết cục) **vẫn do người bấm**, có chủ đích.

## 2. Phạm vi

Ba giai đoạn, làm và kiểm thử riêng, theo mốc của đề tài:

- **A. Trước khi gửi phiếu Delphi:** mục 5.1.
- **B. Trước khi phát phiếu AHP:** mục 5.2.
- **C. Trước khi khóa và trước khi mở kết cục:** mục 5.3, 5.4.

**Ngoài phạm vi:** kênh báo cáo hằng ngày, chatbot, Module 6, số liệu nền 2025, xuất PDF, tự quyết thay người ở các bước chốt.

## 3. Bất biến bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ |
|---|---|---|
| INV-02 | Thêm hàm vào `ahp-core.js`, `scoring-core.js`, `stats_core.py` | Giao diện chỉ gọi lõi |
| INV-03 | Thêm ngưỡng 50% khu vực, 50% tiêu chí tùy chọn, 2 chuyên gia, 20 và 5 biến cố | Mỗi ngưỡng đặt một chỗ, cạnh các ngưỡng hiện có |
| INV-06 | Kiểm chứng nền 2025 không được đổi | Sửa ở `chamBoDuLieu` và hàm `research_*`, **không** sửa `normalizeValue`; `test/module5_test.js` phải giữ nguyên số |
| INV-10 | Sửa `stats_core.py` | Sửa cả hai bản, `diff` rỗng |
| INV-05, 13 | Cột, bảng, RPC mới | RLS chỉ admin; chạy lại `boc_ham_definer_20261231.sql`; test ROLLBACK |

`02-MODULES-BASELINE.md` cập nhật quy tắc KAMET, chọn tiêu chí, AHP, kiểm chứng trong cùng đợt.

## 4. Thiết kế

### 4.1 Dữ liệu và RLS

Migration `sql/de_cuong_202701_a.sql`, `_b.sql`, `_c.sql` (idempotent; tên kèm ngày khi làm). Không xóa dữ liệu có sẵn.

- `delphi_experts`: thêm `nhom_chuyen_gia text check (nhom_chuyen_gia in ('cap_nuoc','y_te','doc_lap'))`. Trống thì cảnh báo, không chặn.
- `ahp_submissions`: thêm `lan_nop int not null default 1 check (lan_nop in (1,2))`; khóa duy nhất thành `(ma_chuyen_gia, ma_tran_key, lan_nop)`.
- `research_datasets`: thêm `danh_sach_ahp jsonb`, `chot_ahp_luc timestamptz`, `chot_ahp_boi text`.
- `research_locks`: thêm `bam_mau text`, `bam_nguong text`.
- Bảng `research_nhat_ky_cham` (thời điểm, người, mã băm trọng số, số điểm có R, ghi chú): chỉ admin thêm và đọc, không sửa, không xóa.
- RPC mới, chỉ admin: `research_chot_danh_sach_ahp`. RPC sửa: `research_tinh_tieu_chi`, `research_lock`, `research_open_outcome`, `delphi_kenh_trang_thai`, `delphi_r2_context`, `ahp_context`, `ahp_submit`; trigger `validate_ahp_submission`.

### 4.2 Tệp đổi

Lõi: `ahp-core.js`, `scoring-core.js`, `stats_core.py` (hai bản), `stata-core.js`, `delphi-import-core.js`, `pipeline-core.js`. Giao diện: `delphi.js`, `ahp.js`, `app.js`, `idw-blind.js`, `index.html`. Script: `tools/appscript_delphi_form.gs`, `tools/appscript_delphi_tu_dong.gs`, `tools/doi_chieu_2_nguoi.py`, `tools/doi_chieu_2026.py`. Không thêm tệp tĩnh mới. Tăng `?v=` từng tệp được nạp.

## 5. Quy tắc nghiệp vụ

### 5.1 Giai đoạn A — Delphi

1. Vòng 2 **không chọn sẵn** ô nào; điểm vòng 1 chỉ hiện dạng chữ. Chuyên gia mở lại phiếu vòng 2 đã nộp thì thấy điểm vòng 2 của mình.
2. Thống kê vòng 1 cho **cả ba phương diện**.
3. Ổn định (Bảng 1.3, trường hợp 2): giữ, trừ khi có **từ 2 chuyên gia trở lên** mà |v2 − v1| ≥ 2 và |v2 − trung vị vòng 2| > |v1 − trung vị vòng 2|. Số chuyên gia như vậy được hiển thị cho mọi tiêu chí.
4. I-CVI làm tròn 2 chữ số khi so 0,78 (7/9 đạt); S-CVI/Ave dùng I-CVI chưa làm tròn.
5. XR09 (`KN09`) sau vòng 2 luôn vào `du_tru`, lý do ghi theo đề cương.
6. Bỏ cắt "tối đa 7 tiêu chí mỗi nhóm" khỏi bước KAMET, chuyển sang 5.2.
7. Nhóm chuyên gia: báo khi nhóm cấp nước vượt 1/3 panel.
8. **Cổng thư AHP:** kênh chỉ sang giai đoạn `ahp` khi `chot_ahp_luc` đã có. `ahp_context`, `ahp_submit` cũng đòi điều kiện này.
9. Chữ trên phiếu và thư: định nghĩa BP01, BP02 (mẫu ngoại kiểm 2025), XR09 (hỏi cho kỳ sau), bỏ câu "đã được điền sẵn". Chủ form dán lại hai Apps Script, tạo lại form và chạy thử.

### 5.2 Giai đoạn B — Chốt danh sách và AHP

1. BP01, BP02: chỉ lấy mẫu có đơn vị lấy mẫu (`maphuong_temp` tra `units`) là ngoại kiểm, kể cả mã gõ sai đã biết `xabinhmy`. Trả về số mẫu dùng, số mẫu loại vì nội kiểm, số mẫu không tra được mã. Không có mẫu ngoại kiểm nào thì để trống, không báo lỗi dừng.
2. Hàm lõi `chonTieuChi(points, criteria)`, thứ tự cố định:
   - bỏ điểm Mức 3 và điểm giếng khoan tự khai thác khỏi mọi tỷ lệ; bỏ tiêu chí cùng một giá trị ở mọi điểm;
   - BB giữ khi ≥ 70% chung và ≥ 50% ở từng khu vực, không đạt thì thành TC;
   - TC dưới 50% dữ liệu thì vào dự trữ;
   - cặp cùng nhóm có |Spearman| ≥ 0,8: giữ tiêu chí hơn theo Mqi, I-CVI, tỷ lệ dữ liệu, mã;
   - tối đa 7 tiêu chí mỗi nhóm theo Mqi, I-CVI, mã.
   Mỗi tiêu chí bị loại kèm lý do. Hàm không nhận kết cục. Kèm tỷ lệ điểm đủ đồng thời mọi BB, chung và theo khu vực.
3. Nút "Chốt danh sách AHP" ghi danh sách, lý do, thời điểm, người chốt.
4. AHP: cho nộp CR > 0,10 ở lần 1 và ghi lại; được sửa **một lần** (lần 2). Chỉ báo CR và cặp mâu thuẫn nhất **sau khi** nộp lần 1; không hiện trọng số cho chuyên gia. Tổng hợp dùng lần nộp cuối; ma trận cuối còn CR > 0,10 thì không đưa vào. Báo cáo số chuyên gia phải sửa.
5. Hội đồng AHP là người đã trả lời **đủ hai vòng** Delphi, áp dụng ở mọi nơi đang chỉ xét vòng 1.
6. Dưới 8 chuyên gia hợp lệ: ghi "sơ bộ", kèm phương án trọng số bằng nhau. Tính thêm bộ trọng số khi bỏ nhóm cấp nước, giữ nguyên danh sách tiêu chí.

### 5.3 Giai đoạn C — Chấm điểm, khóa, bản đồ

1. Điểm Mức 3 và điểm giếng khoan tự khai thác vẫn có dòng nhưng R, R_NC trống; không vào min/max, Jenks, hạng, và không vào mẫu số của các tỷ lệ 70%, 50%; số điểm được báo cáo riêng. Nếu cả BP01 và BP02 vào dự trữ thì R trùng R_NC: không báo cáo tương quan giữa hai điểm số.
2. Tiêu chí cùng giá trị bị bỏ khỏi phép tính **và** khỏi tổng trọng số.
3. Khoảng R: thấp nhất = Σ wᵢx′ᵢ với trọng số gốc; cao nhất = thấp nhất + tổng trọng số thiếu. Kiểm bằng ví dụ của đề cương: 0,28–0,73 và 0,305–0,755.
4. Spearman giữa R và R_NC. Tỷ lệ đủ điều kiện theo khu vực và loại mẫu.
5. Mỗi lần chấm thử ghi một dòng nhật ký **trước khi** hiện kết quả.
6. Khóa: máy chủ tự tính hai mã băm (danh sách mẫu; `threshold_configs`), đòi đủ mức định vị; lúc mở kết cục so lại, khác thì từ chối. Khóa kèm bộ trọng số bỏ nhóm cấp nước.
7. Bản đồ R và R_NC 2026 xem được **ngay sau khi khóa, trước khi mở kết cục**. Vùng mù: lưới 500 m, D = P90, độ nhạy P75 và P95, đọc điểm 2026 đã khóa, lọc theo vùng thử nghiệm.
8. Đối chiếu khi mở: liệt kê mẫu có cột kết luận (K/Đ) lệch với kết quả từng thông số theo bảng ngưỡng đã khóa; không tự sửa. Người rà (không xem R, R_NC) ghi kết luận cuối theo phiếu gốc; lưu kết luận trước, sau và người rà.

### 5.4 Giai đoạn C — Kiểm chứng

1. Hai khoảng tin cậy: bootstrap cụm và Hanley–McNeil trên thang logit; AUC bằng 0 hoặc 1 thì không tính khoảng; nếu có từ 10 điểm không đạt thì kết luận theo p chính xác hai phía của Mann–Whitney (p < 0,05: có tín hiệu khi AUC = 1, ngược chiều khi AUC = 0). Chỉ AUC của phân tích chính được dùng để kết luận. Điểm đồng hạng tại mốc 20% tính theo phần của nhóm nằm trong mốc.
2. Số không đạt trong phân tích chính:

| Số điểm không đạt | Công cụ trả về |
|---|---|
| 0 | Chỉ mô tả R_NC |
| 1–4 | AUC, p chính xác, vị trí từng điểm trong bảng xếp hạng; không có khoảng tin cậy |
| 5–9 | Thêm khoảng tin cậy; không kết luận |
| ≥ 10 | Cả hai khoảng trên 0,5: có tín hiệu. Cả hai dưới 0,5: ngược chiều. Còn lại: chưa xác định |

3. Dưới 20 điểm không đạt: p chính xác cho Mann–Whitney và xu hướng Cochran–Armitage (hiện Mann–Whitney xét theo n ≤ 200, xu hướng luôn xấp xỉ).
4. Thêm AUC riêng nhóm Hậu quả. Tỷ lệ phát hiện ở 20% dùng khoảng Wilson (hiện dùng bootstrap).
5. Độ nhạy còn thiếu: (xii) bỏ nhóm cấp nước; (xiii) chỉ tiêu chí có dữ liệu ở mọi điểm được xếp hạng; (xiv) cho thiếu BB **luôn** chạy. Mỗi điểm một mẫu thì (i), (ii) ghi "không áp dụng".
6. Lý do trống của mỗi chỉ số hiện trên bảng, không để ô trắng.
7. Xuất Bảng 3.6–3.9 đúng khung đề cương bằng `exportTableCSV` có sẵn.
8. Người thứ hai: một tệp `.do` cho Stata đọc CSV webapp xuất ra, so lệch ≤ 0,001; biên bản bỏ dòng "Stata: không dùng".

## 6. Bảo mật và quyền riêng tư

- Trước khi khóa, không hàm nào của khu vực đề tài trả cột kết quả 2026.
- **Giới hạn không giải quyết bằng mã:** tài khoản admin vẫn xem được kết quả ở màn hình giám sát hằng ngày. Việc tách vai dựa vào phân công trong Phụ lục 13.
- CR, trọng số, nhóm chuyên gia chỉ admin đọc. Chuyên gia chỉ thấy phiếu của mình qua mã bí mật.

## 7. Kế hoạch kiểm thử

| Tầng | Tệp | Kiểm gì |
|---|---|---|
| Lõi JS | `kamet_rules_test.js`, `ahp_test.js`, `scoring_core_test.js`, `delphi_import_core_test.js`, `pipeline_core_test.js` | 1 và 2 người rời xa; hội tụ 3→5 được giữ; 7/9 đạt; XR09 dự trữ; thứ tự `chonTieuChi`; khoảng R theo ví dụ; Mức 3; tiêu chí hằng |
| Thống kê | `stats_research_test.py`, `stata_core_test.js`, `verify.py`, `independent_check.py` | 0, 3, 5, 12, 25 điểm không đạt; Hanley–McNeil tính lại độc lập; p chính xác so với liệt kê hết ca nhỏ |
| Giao diện giả lập | `ahp_ui_smoke_test.js`, `nghien_cuu_ui_smoke_test.js`, `appscript_*_test.js` | Vòng 2 không có ô chọn sẵn; nộp lần 1 CR cao, lần 2 là hết; không hiện trọng số |
| SQL (ROLLBACK) | các `run_*_test.sh` liên quan và test mới cho từng migration | Ba vai; thư AHP không đi trước khi chốt; băm lệch thì không mở; lần nộp thứ 3 bị chặn |
| Toàn quy trình (ROLLBACK) | `quy_trinh_db_rollback.js`, `nghien_cuu_2026_db_rollback.js` | Kết cục **giả**; dấu vết CSDL trước và sau như nhau |
| Hồi quy | nhóm 1 của `CLAUDE.md`, `module5_test.js` | Số nền 2025 không đổi |

Không dùng kết quả xét nghiệm thật của 2026 trong bất kỳ test nào.

## 8. Triển khai và quay lui

- Mỗi giai đoạn: test → review chéo cả hai reviewer → xin phép áp migration → deploy. A, B, C có thể duyệt cùng lúc nhưng áp CSDL riêng.
- **Trong lúc A chưa xong:** tắt lịch tự gửi của kênh ("Đang bật") trước khi chốt KAMET.
- Quay lui: mỗi migration có tệp khôi phục định nghĩa hàm cũ; cột mới để nguyên, không ảnh hưởng mã cũ. Thư đã gửi không thu hồi được, nên phải chạy thử trước bằng địa chỉ nội bộ.

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi | Đề xuất (áp dụng nếu chỉ ghi "duyệt") |
|---|---|---|
| 1 | Khu vực của mốc 50% lấy theo đâu? | Theo `ma_xa`, như Bảng 3.3 hiện nay |
| 2 | Có hiện CR khi chuyên gia đang điền không? | Không; chỉ sau khi nộp lần 1 |
| 3 | Mã đơn vị 2025 không tra được thì sao? | Không tính vào BP01, BP02; báo số lượng |
| 4 | Ai là người tính thứ hai bằng Stata? | Chủ nhiệm chỉ định; không phải người vận hành webapp |

## 10. Tiêu chí hoàn thành

- [x] Spec được duyệt trước khi viết mã
- [ ] Giai đoạn A: test đạt, review chéo, migration áp, gửi thử nội bộ đủ ba loại thư
- [x] Giai đoạn B: test đạt, review chéo, migration áp, số mẫu ngoại kiểm 2025 được báo
- [x] Giai đoạn C: test đạt, review chéo, migration áp, chạy toàn quy trình trên kết cục giả
- [ ] Số nền 2025 không đổi; hai bản `stats_core.py` giống hệt
- [x] `?v=`, `README.md`, `00`, `01`, `02` cập nhật

## 11. Trạng thái triển khai

**Giai đoạn A (02/01/2027): đã áp CSDL cùng bước bọc 22 hàm trong một giao dịch, đã đưa lên web.**

- Migration `sql/de_cuong_a_20270102.sql` (kèm tệp quay lui). Sau khi áp phải chạy lại `boc_ham_definer_20261231.sql`.
- Nhóm 1 đạt toàn bộ, gồm sổ Excel tính độc lập theo quy tắc mới và test mới `test/delphi_ui_smoke_test.js`.
- Review chéo: agy không phát hiện lỗi. Codex nêu hai lỗi, đã sửa cả hai: đếm người nộp chỉ theo KN01; cảnh báo ghép mã che lý do dự trữ của KN09.
- Test `ROLLBACK` trên CSDL thật (02/01/2027) đạt: bốn test Delphi/AHP/KAMET, `run_de_cuong_a_test.sh` (mới), `quy_trinh_db_rollback.js` với dấu vết CSDL trước và sau không đổi. Tệp quay lui trả đúng bốn hàm đang chạy.
- Form vòng 1 đã sửa và rà lại (16 tiêu chí khớp), bỏ câu họ tên và đơn vị; `thuNghiem` đạt, ba thư mẫu đã gửi cho chủ form.
- Còn mở: chạy lại `thuNghiem` sau khi áp CSDL; ghi nhóm chuyên gia trước khi bật.
- Từ lúc áp A tới khi xong B, AHP đóng vì chưa có RPC chốt danh sách.

**Giai đoạn B (02/01/2027): đã áp CSDL cùng bước bọc 23 hàm trong một giao dịch, đã đưa lên web.**

- Migration `sql/de_cuong_b_20270102.sql` (kèm tệp quay lui); áp sau A, rồi chạy lại `boc_ham_definer_20261231.sql` (nay 23 hàm).
- "Khu vực" trong quy tắc 70%/50% là **ba khu vực do ba nhóm đơn vị cấp nước quản lý** (3 số đầu `ma_xa`: 701, 711, 717), không phải từng phường/xã. Ngưỡng 50% ở từng khu vực là quy tắc của spec này; đề cương mục 2.5.1 chỉ nêu 70% chung.
- Loại BB/TC sau rà soát ghi trong `danh_sach_ahp`, không sửa `delphi_criteria.bat_buoc`. Giai đoạn C dùng lại đúng loại này khi chấm điểm.
- Danh sách chốt chỉ có hiệu lực khi đúng bằng các tiêu chí đang `giu_lai`: chốt lại KAMET làm đổi tiêu chí thì AHP tự đóng. Có phiếu AHP rồi thì không đổi danh sách được.
- Chuyên gia còn ma trận CR > 0,10 ở lần 1 vẫn nhận thư nhắc; gửi lại y nguyên cũng tính là đã xem lại.
- Số mẫu 2025 có tọa độ hợp lệ (chỉ đọc): 1.360 ngoại kiểm ở 1.182 vị trí được dùng cho BP01, BP02; 1.155 nội kiểm bị loại; 0 mẫu không tra được đơn vị.
- Nhóm 1 đạt toàn bộ (28 test Node, 2 test Python, `diff` `stats_core` không lệch), cùng `doi_chieu_2_nguoi_test.py` (Excel tính độc lập) và `simulation_e2e.js`. Test `ROLLBACK` trên CSDL thật đạt: `run_de_cuong_b_test.sh` (mới, gồm quay lui), bảy test SQL liên quan và hai mô phỏng toàn quy trình; sau đó CSDL không đổi. Trang AHP đã xem trên trình duyệt với máy chủ giả, màn hình rộng và hẹp (501 px).
- Review chéo hai vòng. Đã sửa: máy chủ kiểm chuyên gia đủ hai vòng Delphi; khóa ô khi đang gửi; gửi lại do mất mạng không tiêu lần xem lại (`lan_nop` bắt buộc khớp); hết lượt mà không ai đạt thì báo cần xử lý; CR hiện bốn chữ số. Không sửa: chuyên gia nộp sau khi đã lưu trọng số (thiết kế sẵn có: bảng điều phối đòi tính lại, `research_lock` từ chối bộ trọng số cũ hơn phiếu); số vùng mù hiện 0 khi không có mẫu ngoại kiểm (đã có dòng báo BP để trống ngay bên dưới). Để giai đoạn C: chấm điểm theo loại BB/TC đã chốt.
- Chưa chốt được danh sách thật: 462 điểm chưa có mức định vị.

**Giai đoạn C (02/01/2027): đã áp CSDL cùng bước bọc 23 hàm trong một giao dịch, đã đưa lên web.**

- Migration `sql/de_cuong_c_20270102.sql` (kèm tệp quay lui); áp sau B, rồi chạy lại `boc_ham_definer_20261231.sql`.
- Thêm so với mục 4.1: bảng `research_ra_ket_luan` (kết luận đã rà, chỉ thêm, chỉ sau khi mở) và các hàm nội bộ `_research_bam_mau`, `_research_bam_nguong`, `_research_ket_luan_ra`. `water_reports` không bị sửa.
- Khoảng R chia cho tổng trọng số gốc của các tiêu chí còn lại sau khi bỏ tiêu chí cùng giá trị, để điểm đủ dữ liệu có R thấp = R = R cao.
- Nhóm 1 đạt toàn bộ. Phần tính của mô phỏng 2026 khớp cách tính độc lập ở 60, 12, 5 và 3 điểm không đạt; sổ Excel tính lại khớp.
- Đã chạy trên trình duyệt với dữ liệu giả 462 điểm: chấm thử, khóa, bản đồ, rà kết luận, kiểm chứng bằng Pyodide (55 giây), vùng mù (ranh giới giả).
- Review chéo: đã sửa đọc lại kết cục sau khi rà; không hiện R cho người vừa rà; không đọc kết luận đã rà trước khi mở; nhật ký đọc đủ trang; mã hiển thị được mã hóa HTML; sổ Excel và phép tính độc lập khi mọi tiêu chí XR, HQ bị bỏ. Khi kiểm chứng ý của review, phát hiện mã băm trọng số gửi kèm tiền tố `sha256:` nên máy chủ sẽ từ chối mọi lần chấm thử; đã sửa và test bắt được. Không sửa: nhật ký chấm do trình duyệt của admin ghi (toàn bộ phép chấm vốn chạy ở trình duyệt); bản khóa theo cấu trúc cũ; ô CSV của mã điểm (mã do hệ thống đặt).
- Bổ sung theo yêu cầu người dùng (02/01/2027): (a) màn hình **Sửa kết luận đã rà**, chỉ thêm dòng mới, kết quả chạy trước lần sửa không còn được đưa vào biên bản; (b) bảng độ ổn định thứ hạng R khi đổi trọng số ±10%, ±20% tính riêng trong từng khu vực và loại mẫu (`ScoringCore.onDinhTheo`, hệ số Spearman thấp nhất, lưu ở `on_dinh`), theo mục hạn chế rò rỉ thông tin (v) của đề cương; (c) tệp `.do` tự cộng p chính xác của xu hướng; (d) p chính xác của Mann–Whitney dùng bảng gọn, trường hợp 462 điểm chia đều tính dưới 1 giây thay vì cần khoảng 300 MB.
- Test `ROLLBACK` trên CSDL thật (02/01/2027) đạt: `run_de_cuong_c_test.sh` (gồm quay lui), `run_research_protocol_test.sh`, `run_research_mo_ta_test.sh`, `nghien_cuu_2026_db_rollback.js`, `quy_trinh_db_rollback.js`. Số dòng, cột, chính sách và hàm trước và sau giống hệt.
- Mô phỏng phát hiện điểm có R bằng nhau bị tách hạng do sai số dấu phẩy động; đã làm tròn R, R_NC ở chữ số thập phân thứ 12 trong `chamBoDuLieu` (số nền 2025 không đổi). Review sau bổ sung: biên bản chỉ dùng kết quả kiểm chứng đọc sau kết luận rà mới nhất; Bảng 3.6 và S-CVI/Ave giữ kết luận Delphi của tiêu chí bị loại khi chốt danh sách AHP.
- Giới hạn: `tools/kiem_chung_2026.do` chưa chạy trên Stata vì máy phát triển không có phần mềm này. Chạy thử bằng hai tệp dữ liệu giả `test/fixtures/kiem_chung_gia_12.csv`, `kiem_chung_gia_60.csv` trước khi dùng với số liệu thật; kết quả đúng là "lệch: 0".

## 12. Duyệt

Người dùng duyệt toàn bộ ngày 02/01/2027 (kèm phương án mặc định của bốn câu hỏi mở).

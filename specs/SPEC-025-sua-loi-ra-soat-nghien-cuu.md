# SPEC-025 — Sửa 11 phát hiện của đợt rà soát phần nghiên cứu

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai; đã push lên `main` ngày 30/12/2026 (commit b2fb736) |
| Ngày lập / cập nhật | 2026-12-30 |
| Người đề xuất | Chủ đề tài (từ kết quả rà soát ngày 30/12/2026) |
| Người duyệt | Chủ đề tài, 30/12/2026 (cả hai đợt, theo phương án đề xuất ở 9.1–9.4) |
| Liên quan | Module 1–6; SPEC-006, 018, 019, 021; INV-02, 04, 05, 06, 07, 08, 13 |

## 1. Bối cảnh và mục tiêu
Đợt rà soát tìm ra 11 điểm cần sửa trong phần nghiên cứu. Các test hiện có đều đạt nên chưa test nào bắt được chúng. Bốn điểm đầu có thể làm sai trọng số, sai bộ tiêu chí hoặc mất hiệu lực của phân tích chính.

Mục tiêu:
- Sửa cả 11 điểm. Mục 5.1–5.10 đều có test hồi quy.
- Không đổi công thức R, R_NC, KAMET, AHP và thống kê.
- Module 6 chế độ B, 80 điểm và 1.330 ứng viên: 10 bước hoán đổi xong dưới 3 giây. Hiện nay một bước mất 10,6 giây.

## 2. Phạm vi
**Trong phạm vi:** 11 mục ở phần 5, chia hai đợt để sửa và kiểm tra riêng:
- **Đợt 1** (trước khi thu phiếu và mở kết quả 2026): 5.1–5.4.
- **Đợt 2**: 5.5–5.11.

**Ngoài phạm vi:**
- Ba điểm nhỏ đã bỏ khỏi báo cáo: hàm phân vị viết hai nơi, nhánh cập nhật thuộc tính chỉ test dùng, thứ tự chạy lại SQL.
- Tính lại hoặc sửa dữ liệu 2025 đã lưu.
- Cho máy chủ tự tính KAMET.
- Nút xuất PDF không thuộc phần nghiên cứu.

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên / đề xuất đổi |
|---|---|---|
| INV-02 | Sửa lõi và giao diện | Quy tắc nằm ở `*-core.js`; Tab 2 gọi lại `AHPCore.tongHopAhp`, không viết công thức riêng |
| INV-05, INV-13 | Thêm một hàm CSDL | Hàm kiểm admin ở máy chủ; migration chạy lại được; có test SQL `ROLLBACK` |
| INV-06 | Thứ hạng của các điểm 2025 bằng R có thể đổi ở lần chấm sau | Không tự chấm lại. R và nhóm ưu tiên không đổi |
| INV-07 | Lỗi mạng đang bị hiểu là "thiếu dữ liệu" | Có lỗi thì dừng |
| INV-08 | Xếp hạng chưa phá thế theo `point_code` | Sửa cho đúng bất biến, không đổi bất biến |
| `02`, Module 1, 3, 5, 6 | Cách chốt KAMET, xếp hạng, Tab 2, hoán đổi | Cập nhật trong cùng đợt |

## 4. Thiết kế
### 4.1 Dữ liệu và RLS
Không có bảng hay cột mới, không đổi chính sách RLS. Thêm một hàm trong `sql/kamet_commit_20261230.sql`:

`commit_kamet(p_rows jsonb, p_phieu jsonb) returns integer`

- `security invoker`, `search_path = public, pg_temp`. Thu hồi quyền của `public`, `anon`; cấp cho `authenticated`; trong hàm kiểm `role = 'admin'`.
- `p_rows`: kết quả của từng tiêu chí (`ma_tieu_chi`, `trang_thai` và 8 chỉ số đang ghi hiện nay). `p_phieu`: các phiếu mà trình duyệt đã dùng để tính.
- Các bước, trong một giao dịch:
  1. Kiểm kiểu và giới hạn: `p_rows` tối đa 200 dòng, `p_phieu` tối đa 5.000 dòng.
  2. Khóa `delphi_responses` ở chế độ `share` để không ai nộp chen giữa.
  3. So `p_phieu` với toàn bộ `delphi_responses` theo mã chuyên gia, vòng, mã tiêu chí và bốn điểm. Khác thì từ chối: "Phiếu Delphi đã thay đổi sau khi tính: bấm Tính lại rồi chốt".
  4. Tập mã trong `p_rows` phải trùng đủ `delphi_criteria`, không thừa, không lặp.
  5. Ghi tất cả bằng một lệnh `UPDATE`.
- So nội dung phiếu thay vì so số phiếu và mốc thời gian, vì nhập lại CSV từ trình duyệt không cập nhật `thoi_gian`.
- Trigger `_research_chan_ghi` vẫn chặn khi nghiên cứu đang khóa.
- Migration không đụng tới dữ liệu có sẵn. Quyền `UPDATE` trực tiếp của admin giữ nguyên vì bước nhập lại CSV còn dùng.

| Vai trò | Gọi `commit_kamet` |
|---|---|
| anon | Không có quyền |
| Người dùng thường | Bị từ chối: "Chỉ admin" |
| Admin | Được |

### 4.2 Logic thuần
- `ahp-core.js`: công khai hàm `xepLaiMaTran` đã có.
- `scoring-core.js`: `rankAndGroupByQuartile` thêm khóa phụ `point_code`.
- `pipeline-core.js`: điều kiện chuyển vòng 2 sang chờ duyệt.
- `planner-core.js`: `proposeSwapsB` tính tăng dần; chữ ký và kết quả giữ nguyên.

### 4.3 Giao diện
- `ahp.js`: 5.1. `app.js`: các mục còn lại.
- Thông báo lỗi nói rõ chưa lưu gì và cần làm gì tiếp. Chuỗi từ CSDL vẫn được escape.

### 4.4 Tệp tĩnh và triển khai
Không có tệp tĩnh mới. Tăng `?v=` của từng tệp JS được sửa ở cả `index.html` và `ahp.html`. README thêm dòng về migration: **áp SQL trước khi đưa web đợt 1 lên**.

## 5. Quy tắc sau khi sửa

### Đợt 1
| # | Hiện tại | Sau khi sửa |
|---|---|---|
| 5.1 | `ahp.js` điền lại phiếu AHP cũ theo vị trí, nên có thể gán điểm sang cặp tiêu chí khác | Xếp lại ma trận theo mã bằng `xepLaiMaTran`. Cùng bộ tiêu chí nhưng khác thứ tự thì vẫn điền đúng. Khác bộ thì để trống và báo: "Bộ tiêu chí đã thay đổi, xin so sánh lại phần này". Nút Gửi khóa tới khi làm đủ |
| 5.2 | Mở kết quả 2026 rồi mới so với bản khóa | Đọc bản khóa, tính lại và so khớp trước khi hiện hộp xác nhận. Lệch thì dừng, chưa ghi thời điểm mở. Sau khi mở vẫn kiểm đủ kết cục cho mọi điểm |
| 5.3 | Kiểm chứng 2025 bỏ qua lỗi khi đọc trọng số và thuộc tính | Có lỗi ở bất kỳ lô nào thì dừng, báo lỗi, không chạy thống kê và không lưu bằng chứng |
| 5.4 | Chốt KAMET bằng 16 lệnh riêng trên số liệu có thể đã cũ | Gọi `commit_kamet`. Hoặc ghi đủ, hoặc không ghi gì. Phiếu đã đổi thì yêu cầu tính lại |

### Đợt 2
| # | Hiện tại | Sau khi sửa |
|---|---|---|
| 5.5 | Mỗi cặp hoán đổi thử đều kiểm lại toàn bộ kế hoạch | Mỗi bước tính một lần khoảng cách từ ứng viên tới các điểm trong kế hoạch, rồi chỉ tính phần thay đổi của đơn vị và khoảng cách. Thứ tự ưu tiên, phá thế và kết quả giữ nguyên |
| 5.6 | PDF hỏng chữ tiếng Việt; tab dài bị ép hoặc cắt mất | Trang bìa và tiêu đề là HTML được chụp cùng nội dung. Ảnh dài chia thành nhiều trang, cắt ở mép dưới của dòng bảng hoặc khối gần nhất. Chân trang chỉ dùng chữ không dấu. Hai nút dùng chung một hàm |
| 5.7 | Không ghi được `analysis_runs` vẫn báo đã ghi; không điểm nào có R vẫn trả về thành công | Không ghi được bằng chứng: báo lỗi "R đã lưu nhưng chưa có bằng chứng, hãy chạy lại" và trả về `false`. Không điểm nào có R: trả về `false` |
| 5.8 | Tab 2 ghi "CR tổng hợp" nhưng là trung bình CR từng phiếu, đếm cả phiếu không hợp lệ | Lấy CR của ma trận gộp và số chuyên gia hợp lệ từ `tongHopAhp`, như Module 2. Dưới 8 người thì ghi "sơ bộ". Phiếu bị loại chỉ nêu số lượng, không nêu mã |
| 5.9 | Hai điểm cùng R đổi hạng theo thứ tự tải; sáu lệnh tải theo trang không sắp thứ tự | Hạng: R giảm dần, rồi `point_code` tăng dần. Sáu lệnh tải thêm `.order(...)` theo khóa duy nhất của bảng |
| 5.10 | Vòng 2 thiếu một người thì bảng điều phối chờ mãi | Khi **mọi** tiêu chí vòng 2 đã có ít nhất 6 câu trả lời của người thuộc hội đồng thì chuyển sang "Chờ bạn duyệt", ghi rõ "9/10 phiếu, chốt sẽ đóng vòng 2". Không tự chốt. Ngưỡng 6 lấy từ `AHPCore.NGUONG` |
| 5.11 | Chức năng AI diễn giải bị ẩn, không dùng | Xóa đoạn mã trong `app.js`, nút và khung trong `index.html`. Không đụng hàm `gemini-proxy` |

Ca biên của 5.10: đủ tất cả phiếu thì vẫn chuyển sang chờ duyệt như hiện nay, kể cả khi hội đồng dưới 6 người.

## 6. Bảo mật và quyền riêng tư
- Trình duyệt của admin gửi lại điểm Delphi kèm mã chuyên gia cho chính CSDL đang lưu chúng. Không có họ tên, không gửi ra dịch vụ ngoài.
- Bề mặt mới duy nhất là `commit_kamet`, được chặn như ở 4.1.
- 5.11 bỏ một đường gửi số liệu sang Gemini.
- Test chỉ dùng dữ liệu giả.

## 7. Kế hoạch kiểm thử

| Tầng | Tệp | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Giao diện AHP | `test/ahp_ui_smoke_test.js` (mới) | 5.1: đổi bộ, đổi thứ tự, giữ nguyên bộ; nút Gửi; ma trận nhóm | Không |
| Giao diện nghiên cứu | `test/nghien_cuu_ui_smoke_test.js` | 5.2: bản khóa lệch thì không gọi mở kết quả. 5.3: lỗi ở lô thứ hai. 5.4: tham số gửi đi và khi bị từ chối. 5.6: tab dài ra nhiều trang. 5.7, 5.8 | Không |
| Lõi | `test/review_fixes_test.js`, `test/pipeline_core_test.js` | 5.9: xáo trộn đầu vào cho cùng hạng; sáu lệnh tải đều có sắp thứ tự. 5.10: 5, 6, 9 và 10 phiếu; một tiêu chí thiếu | Không |
| Lõi | `test/planner_core_test.js` | 5.5: so với cách tính cũ trên nhiều bộ ngẫu nhiên có hạt giống cố định, kết quả phải giống hệt; đo thời gian | Không |
| SQL | `test/sql/kamet_commit_test.sql`, `run_kamet_commit_test.sh` (mới) | admin được; thường và anon bị chặn; phiếu thêm hoặc sửa thì từ chối; thiếu, thừa, lặp mã; trạng thái lạ; lỗi thì không dòng nào đổi; đang khóa thì chặn; chạy migration hai lần | Có, `ROLLBACK` |
| Hồi quy | Nhóm 1 trong `CLAUDE.md` | Không vỡ hành vi cũ | Không |
| Giao diện thật | Chạy local, tài khoản admin | Mở Tab 2, xuất hai PDF rồi xem từng trang. Không chốt KAMET, không mở kết quả, không chấm điểm | Chỉ đọc |

Ca 9/10 phiếu trong `pipeline_core_test.js` đổi kỳ vọng từ "chờ" sang "chờ bạn duyệt". Mỗi ca mới phải thất bại khi gỡ bản sửa tương ứng.

## 8. Triển khai, đo đạc và quay lui
1. Sửa đợt 1, chạy test, review chéo cả hai reviewer.
2. Chạy test SQL `ROLLBACK`, rồi áp migration, **khi được cho phép** (câu 9.1).
3. Đưa web đợt 1 lên khi được yêu cầu commit và push. Sau đó làm đợt 2.

- **Số đo cần báo:** thời gian 5.5 với 40, 80 và 1.000 điểm. Mức 1.000 điểm chưa có mục tiêu; vẫn quá chậm thì báo lại, không tự mở rộng phạm vi.
- **Quay lui:** hoàn tác commit và tăng `?v=`. Web cũ vẫn chạy khi hàm mới còn trong CSDL; muốn gỡ thì `drop function commit_kamet(jsonb, jsonb)`.
- **Không hoàn tác được:** trạng thái tiêu chí đã chốt. Muốn đổi phải tính lại và chốt lại.

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 9.1 | ⚠ Cho phép chạy test SQL `ROLLBACK` và áp migration `commit_kamet` lên Supabase? | Có, và chỉ áp khi test đạt. Thiếu bước này thì chưa đưa 5.4 lên web được | Chủ đề tài |
| 9.2 | ⚠ Vòng 2 cho chốt khi mỗi tiêu chí có ít nhất 6 câu trả lời, dù chưa đủ người? | Có, vì 6 là mức tối thiểu đang dùng để kết luận. Hộp xác nhận vẫn cảnh báo thiếu phiếu | Chủ đề tài |
| 9.3 | ⚠ Xóa hẳn chức năng AI diễn giải? | Có. Cần lại thì lấy từ lịch sử git | Chủ đề tài |
| 9.4 | Có thể đã có phiếu AHP bị điền sai từ trước (5.1). Chưa kiểm vì đợt rà soát không đọc CSDL | Chỉ đọc số phiếu AHP, thời gian nộp và danh sách mã tiêu chí. Có phiếu đáng ngờ thì báo, không tự sửa | Chủ đề tài |
| 9.5 | PDF vẫn là ảnh nên không chọn hay tìm được chữ | Chấp nhận; nhúng phông tiếng Việt cần thêm tệp tĩnh lớn | Chủ đề tài |
| 9.6 | Checksum của lần chấm 2025 kế tiếp có thể khác lần trước do hạng của các điểm bằng R | Ghi chú vào `02`; không tính lại lần cũ | Chủ đề tài |

## 10. Tiêu chí hoàn thành
- [x] Spec được duyệt trước khi viết mã
- [x] Test lõi, giao diện và SQL (ROLLBACK) đạt, ghi số đạt/lỗi
- [x] `commit_kamet`: kiểm admin, người dùng thường, anon
- [x] 5.5 cho kết quả giống hệt cách cũ và đạt mục tiêu thời gian
- [x] Review chéo xong, từng phát hiện đã kiểm chứng
- [x] `?v=` đã tăng; README có dòng migration
- [x] `specs/01`, `02` và `HUONG_DAN_NGHIEN_CUU.md` (điều kiện chốt vòng 2) đã cập nhật
- [x] `CLAUDE.md`: thêm hai test mới, số spec tiếp theo là `SPEC-026`
- [x] Mục 11 đã điền

Dọn dữ liệu test: không áp dụng, vì test SQL chạy trong `ROLLBACK`.

## 11. Trạng thái triển khai
- Commit: xem lịch sử git, thông điệp bắt đầu bằng "SPEC-025".
- Đã làm: đủ 5.1–5.11. Migration `sql/kamet_commit_20261230.sql` đã áp lên Supabase ngày 30/12/2026, sau khi test `ROLLBACK` đạt; bảng tiêu chí giống hệt trước và sau, `anon` không có quyền gọi.
- Câu 9.4: CSDL có 0 phiếu AHP và 0 phiếu Delphi, nên lỗi 5.1 chưa ảnh hưởng dữ liệu nào.
- Kiểm thử: 25 test JS, `stats_research_test.py` và test SQL `ROLLBACK` đạt. Gỡ từng bản sửa 5.1–5.10 thì test đều thất bại. 5.5 giống hệt cách tính cũ trên 150 bộ ngẫu nhiên.
- Số đo 5.5 (1.330 ứng viên, 10 bước): 40 điểm 0,3 giây; 80 điểm 0,4 giây; 1.000 điểm 6,7 giây.
- Giao diện thật (local, admin): Tab 2 và hai tệp PDF không có lỗi console, không ghi CSDL. PDF tổng 6 trang, 1,6 MB, mất khoảng 22 giây khi xuất ngay lúc vừa mở cửa sổ. Chưa có kết quả kiểm chứng thật nên PDF kiểm chứng được thử với bảng giả 90 dòng.
- Thêm trong phạm vi 5.6 sau khi xem PDF thật: nén ảnh (trước đó 46 MB), chờ các tab tải xong và biểu đồ vẽ xong, canh lại khung bản đồ Tab 1, vẽ ranh giới bằng canvas vì lớp SVG bị chụp lệch.
- Review chéo (Codex, agy), hai lượt. Đã sửa: khóa bảng tiêu chí khi chốt, thứ tự khóa để không khóa chéo với lúc chuyên gia nộp phiếu, dữ liệu test SQL phụ thuộc phiếu có sẵn, nhãn lần chạy ở chân trang PDF, chụp PDF khi chưa tải xong, escape mã ma trận ở Tab 2, phiên bản cache.
- Không sửa: (1) máy chủ tự tính KAMET, ngoài phạm vi; (2) ma trận AHP hỏng cấu trúc, vì trigger ở CSDL đã từ chối; (3) tiêu chí đổi nhóm giữa lúc tính và chốt, vì không có chức năng nào đổi nhóm; (4) mã chuyên gia kiểu `__proto__`, vì mã lấy từ danh sách do admin cấp; (5) bản khóa đổi trong lúc chờ xác nhận, vì dữ liệu đang khóa không ghi được và hàm mở kết quả nhận đúng mã bản khóa.
- Đã sửa 30/12/2026 (người dùng yêu cầu): (a) chân trang và bìa PDF ghi `run_time` của kết quả đang hiện ở Tab 3, chưa chạy thì ghi rõ; kết quả đổi giữa lúc chụp thì không lưu tệp; lưu bằng chứng lỗi thì PDF, CSV vẫn theo kết quả đang hiện; (b) Tab 1 hoặc Tab 2 tải lỗi thì không xuất PDF tổng; mở lại cửa sổ thì chờ lượt tải trước xong, mở lại giữa lúc xuất thì không lưu tệp. Còn mở: số mẫu 2025 đổi đúng lúc Tab 1 đang tải thì chỉ cảnh báo ở console, PDF vẫn xuất.
- Việc còn mở: `app.js` có một lệnh tải `water_reports` theo trang cũng thiếu sắp thứ tự (chức năng phân tích ngoài nghiên cứu, ngoài phạm vi). Chưa thử chốt KAMET và mở kết quả trên giao diện thật vì sẽ ghi dữ liệu.

## 12. Duyệt
Người dùng ghi "duyệt SPEC-025", kèm trả lời 9.1–9.4 nếu khác phương án đề xuất. Có thể duyệt riêng đợt 1.

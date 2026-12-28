# SPEC-022 — Báo cáo tổng hợp theo Mẫu số 03 mới (TT 67/2026/TT-BYT, VBHN 31)

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai trong mã, trừ bước ước tính bậc công suất cho mẫu ngoại kiểm (9.8); đã xuất thử thật 28/12/2026 |
| Ngày lập / cập nhật | 2026-12-28 |
| Người đề xuất | Chủ đề tài |
| Người duyệt | Chủ đề tài, 28/12/2026 (bản 2, gồm truy vấn chỉ đọc ở 9.8) |
| Liên quan | SPEC-011, SPEC-013, SPEC-016, SPEC-017; INV-02, INV-03, INV-04, INV-07, INV-12 |

## 1. Bối cảnh và mục tiêu
TT 67/2026/TT-BYT (hiệu lực 28/12/2026) thay toàn bộ phụ lục biểu mẫu của TT 52/2024. Hai mẫu ứng dụng đang xuất (`MẪU SỐ 03-TT52`, `MẪU SỐ 04-TT52`) không còn đúng. Mục tiêu: nút Báo cáo xuất đúng Mẫu số 03 mới (VBHN 31, trang 38–45), điền tự động **nhiều nhất có thể**, kể cả số ước tính, và ghi chú rõ chỗ nào thiếu, chỗ nào ước tính để người lập báo cáo cập nhật.

Hạn nộp: 30 ngày sau khi kết thúc kỳ (điểm đ khoản 2 Điều 6). Kỳ 2026 kết thúc 14/12/2026, nên hạn là **13/01/2027**.

### Thay đổi của quy định so với ứng dụng hiện tại

| Nội dung | Ứng dụng hiện tại | Mẫu 03 mới |
|---|---|---|
| Kỳ báo cáo | Quý / 6 tháng / năm, theo thanh trượt | Chỉ báo cáo năm, 15/12 năm trước đến 14/12 |
| Mẫu 04 | Trung tâm y tế huyện (ứng dụng ghi "TYT") | Là phiếu kết quả nội kiểm của **đơn vị cấp nước**; không còn mẫu tổng hợp cho tuyến huyện/xã |
| Bậc công suất | 100–<1.000; 1.000–15.000; 15.000–30.000; >30.000. Ngoại kiểm HCDC dùng bậc khác (1.000/10.000/100.000) | <1.000; 1.000–<15.000; 15.000–<30.000; ≥30.000 ở mọi bảng |
| Ngoại kiểm (B) | Tách HCDC và tuyến huyện | Gộp cơ quan y tế; tách **đơn vị cấp nước** (B.2, theo bậc) và **đơn vị sử dụng nước** (B.3) |
| Nội kiểm (C) | 2 cột (<1.000, ≥1.000), số liệu dồn vào cột đầu | 4 cột bậc; thêm phần đơn vị sử dụng nước (C.2) |
| Thông số | 9 thông số | Thêm Amoni; B.3 và C.2 thêm Trực khuẩn mủ xanh, Tụ cầu vàng |
| Mục D | Cơ quan có thẩm quyền | Viện chuyên ngành thuộc Bộ Y tế và cơ quan có thẩm quyền |

### Lỗi sẵn có trong báo cáo hiện tại (đọc từ mã và mẫu cũ, sẽ hết khi thay mẫu)
1. Mục A.3 mẫu 03 cũ dùng thẻ `TYLE_BAO_PHU_PX` (tỷ lệ của riêng nhóm <1.000 m³) làm tỷ lệ toàn thành phố.
2. `total_households` (số **hộ**) được in như số **dân**, chia cho hằng số 9.400.000 viết cứng trong `app.js`.
3. Mẫu 04 cũ dùng thẻ `TY_LE_DAN_PX`, mã sinh `TYLE_DAN_PX`: thẻ không được thay.
4. Số mẫu "đạt" tính bằng tổng trừ không đạt, nên mẫu `Chưa đánh giá` (SPEC-016) sẽ bị tính là đạt.
5. Ngưỡng viết cứng trong `aggregateReportData`, không theo `threshold_configs`.

## 2. Phạm vi
**Trong phạm vi:** lõi `report-core.js`; cửa sổ xem trước và xuất; mẫu Google Docs mới; hướng dẫn sử dụng; test.
**Ngoài phạm vi:** Mẫu 01, 02, 04, 05, 06; nhập liệu hồ sơ/kinh phí/biện pháp khắc phục vào ứng dụng; đổi lược đồ CSDL; đánh giá tần suất nhóm B (chưa có danh mục nhóm B của quy chuẩn địa phương).

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên |
|---|---|---|
| INV-02 | Logic báo cáo đang nằm trong `app.js` | Chuyển sang lõi thuần `report-core.js` |
| INV-03 | Ngưỡng, dân số viết cứng | Ngưỡng từ `threshold_configs`; năm chọn được; bậc công suất theo Thông tư đặt một chỗ trong lõi |
| INV-07 | Ô thiếu dữ liệu đang thành 0 | Không tính được thì để trống, không ghi 0 |
| INV-04, INV-12 | Tệp tĩnh mới; xem trước dùng HTML | `?v=`, README, ghi chú `server.js`; escape |

## 4. Thiết kế
### 4.1 Dữ liệu và RLS
Không đổi bảng, RLS, RPC. Thêm cột `loaimau_id` (đã có trong view) vào `FIXED_REPORT_COLUMNS` của `init-core.js`. Đọc `danSo` từ `hcm_ward_stats`. Với admin, đọc thêm `ward_water_unit`, `water_source_stations` (RLS chỉ cho admin) để suy bậc công suất của mẫu ngoại kiểm; tài khoản khác vẫn xuất được, các mẫu đó nằm ở Ghi chú.

### 4.2 Lõi `report-core.js`
- `reportPeriod(nam)` → từ 15/12/(nam−1) 00:00 đến hết 14/12/nam. `defaultYear(homNay)` → kỳ đã kết thúc gần nhất.
- `buildMau03({reports, units, thresholds, danSoTinh, nguoiMoiHo, vungCapNuoc, nam, homNay})` → `{tags, canhBao}`, đủ đúng 176 thẻ của mẫu; giá trị là chuỗi đã định dạng kiểu Việt Nam.
- Dùng lại `CsccnCore` (danh mục hiện hành, giữ mẫu lịch sử) và `WaterValueCore.evaluateValue`.

### 4.3 Giao diện
- Cửa sổ báo cáo: ô chọn **Năm báo cáo** thay cho danh sách mẫu 03/04; kỳ luôn đúng 15/12–14/12, không phụ thuộc thanh trượt.
- Ô **Số người/hộ** (không bắt buộc, không có mặc định) để ước tính số dân ở A.3.
- Xem trước: A, B.2 và C.1 theo 4 bậc, và **danh sách lưu ý** giống trang cuối của file xuất.
- Bỏ `aggregateReportData` cũ và `createHealthReport` (mã Apps Script không chạy trong trình duyệt); sửa `test/csccn_history_test.js` sang lõi mới, giữ nguyên các ca hồi quy SPEC-013.

### 4.4 Mẫu Google Docs và Apps Script
- Mẫu `MẪU SỐ 03-TT67 (VBHN 31)` đã nằm trong thư mục báo cáo của tài khoản chạy Apps Script (ID không ghi ở đây vì repo công khai).
- Ứng dụng vẫn gửi `{type: '03', data: tags}` tới Web App hiện có. Apps Script đang chạy **không có trong repo** và khác đoạn trong `app.js` (tên file xuất khác), nên chủ đề tài tự làm: chuyển Doc vào thư mục `1DVT-63FnQXhFhJ5mhWR9KSOyPl7jfseJ`, thay ID mẫu `'03'` trong Apps Script, triển khai **phiên bản mới trên cùng deployment** để giữ URL. Tài khoản chạy script phải có quyền đọc Doc.
- Kiểm trong script: thẻ rỗng phải thay bằng chuỗi rỗng. Nếu script dùng `|| '0'` như đoạn trong `app.js` thì đổi thành `?? ''`, nếu không ô chưa có dữ liệu sẽ in thành 0.

- Trang cuối của mẫu là bảng **Lưu ý cho người lập báo cáo** (ngoài Mẫu 03, xóa trước khi trình ký): từng mục, nguồn số liệu, việc cần bổ sung, ô đánh dấu đã rà soát.

### 4.5 Tệp tĩnh
`report-core.js` mới: thẻ trong `index.html`, mục Triển khai của `README.md`, ghi chú whitelist `server.js`. Tăng `?v=` của `app.js`, `init-core.js`.

## 5. Quy tắc nghiệp vụ
Hậu tố `_1`…`_4` là bốn bậc công suất; số có tỷ lệ in dạng `12 (3,4%)`.

| Nhóm thẻ | Vị trí | Cách tính |
|---|---|---|
| `PT_DV*`, `PT_HO*` | A.1, C.1.1 | `units` có `mode = 'noikiem'`, `is_active`; tổng `total_households`. Ghi chú số cơ sở thiếu công suất, thiếu số hộ |
| `CONG_SUAT_TK` | A.2 | Tổng `units.capacity` (công suất thiết kế, SPEC-017). Công suất thực tế không có dữ liệu: điền tay |
| `SO_DAN`, `TYLE_DAN` | A.3 | Có nhập Số người/hộ: tổng hộ × hệ số, chia tổng `danSo`; lưu ý ghi "ước tính" và hệ số. Không nhập: `SO_DAN` in "n hộ", tỷ lệ in "……" |
| `NGK_*`, `GS_*` | A.4, B.2 | Mẫu có đơn vị lấy mẫu `mode = 'ngoaikiem'`, xếp bậc theo quy tắc dưới bảng |
| `NOK_*` | B.2.2 dòng 2, C.1.2 | Mẫu có đơn vị lấy mẫu `mode = 'noikiem'`; bậc theo cơ sở lấy mẫu |
| `TSA_*` | C.1.1 dòng 4 | Tần suất nhóm A, xem dưới |
| `LUU_Y_*`, `*_GHICHU` | Trang cuối, cột Ghi chú | Câu lưu ý sinh theo dữ liệu, có số đếm cụ thể |

**Xếp bậc công suất cho mẫu ngoại kiểm** (dừng ở bước đầu tiên khớp):
1. `maquan` trùng `maphuong` của một cơ sở nội kiểm: dùng cơ sở đó.
2. **Ước tính:** phường của đơn vị lấy mẫu → khu vực cấp nước chính (`ward_water_unit.la_chinh`) → cơ sở có công suất lớn nhất của khu vực. Phường có nhiều nguồn có thể bị xếp sai bậc.
3. Không suy được: không vào cột nào, đếm ở Ghi chú.

Ghi chú B.2.1 luôn nêu số mẫu của từng bước. `NGK_DV_*`, `GS_DV*`, `GS_HO` đếm cả cơ sở suy ra ở bước 2, nên cũng là ước tính.

**Tần suất nội kiểm nhóm A:** chia kỳ thành 12 tháng, từ ngày 15 đến ngày 14.
- `TSA_DV`: số cơ sở có ít nhất 1 mẫu đủ 10 thông số nhóm A trong cả 12 tháng.
- `TSA_DUNG`: mẫu đủ 10 thông số, thuộc cơ sở và tháng đạt số mẫu tối thiểu theo điểm c khoản 1 Điều 4 (2, 3, 4 mẫu cho ba bậc đầu; bậc ≥30.000 là 4 mẫu cộng 1 cho mỗi 15.000 m³ tăng thêm). `TSA_KDUNG`: các mẫu nội kiểm còn lại.
- Chỉ xét mẫu đã có trong hệ thống: cơ sở chưa nộp đủ kết quả sẽ bị tính là chưa đạt; lưu ý nêu rõ điều này.

**Quy tắc chung**
- Đạt/không đạt theo `danh_gia_tu_dong`. Mẫu `Chưa đánh giá` không tính vào đạt hay không đạt, nêu ở lưu ý.
- Thông số không đạt: chỉ xét mẫu không đạt, so `threshold_configs`. Dòng "….." (`*_KHAC`) liệt kê thông số ngoài nhóm A kèm số mẫu.
- Tỷ lệ đạt/không đạt chia cho tổng mẫu của cột; tỷ lệ từng thông số chia cho số mẫu có xét nghiệm thông số đó.
- Cơ sở thiếu công suất không xếp bậc nào, nêu tên ở lưu ý (hiện nay bị tính là <1.000).
- Đơn vị sử dụng nước (A.5, B.3): chưa giám sát định kỳ nên để trống, lưu ý bổ sung các đợt đột xuất.
- Điền tay vì hệ thống không có dữ liệu: B.1; B.2.2 dòng 1, 4, 5; C.1.1 dòng 3, 5, 6, 7; C.2; D; Đ.

## 6. Bảo mật và quyền riêng tư
Chỉ gửi số tổng hợp và tên thông số tới Apps Script như hiện nay; không gửi địa chỉ, tọa độ hay tên hộ. Không có bề mặt tấn công mới.

## 7. Kế hoạch kiểm thử

| Tầng | Tệp | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi | `test/report_core_test.js` | Biên kỳ (14/12, 15/12), biên bậc (999, 1.000, 15.000, 30.000), chưa đánh giá, thiếu công suất, mẫu chưa gắn bậc, tổng các cột cộng ghi chú bằng tổng mẫu, ba bước xếp bậc, tần suất nhóm A, đủ đúng 176 thẻ | Không |
| Hồi quy | `test/csccn_history_test.js`, `init_core_test.js`, `water_params_test.js` | Không vỡ SPEC-010, 011, 013 | Không |
| Xuất thật | Thử tay sau khi thay ID trong Apps Script | Không còn `{{` trong file; số khớp bản xem trước | Chỉ đọc |

## 8. Triển khai và quay lui
Thứ tự: đổi mẫu trong Apps Script và đẩy mã **cùng lúc**, vì thẻ cũ và mới khác nhau. Quay lui: trả ID mẫu cũ và hoàn tác commit. Không có dữ liệu bị thay đổi.

## 9. Câu hỏi mở (⚠)

| # | Câu hỏi | Kết quả |
|---|---|---|
| 9.1 | Mẫu ngoại kiểm chưa gắn cơ sở cấp nước | Chủ đề tài (28/12/2026): điền nhiều nhất có thể, có ghi chú. Áp dụng cách xếp bậc ở mục 5 |
| 9.2 | Đơn vị sử dụng nước | Chủ đề tài: chưa giám sát định kỳ, hầu như chỉ đột xuất. Để trống, có lưu ý |
| 9.3 | Số dân | Theo hướng "điền nhiều nhất": ô Số người/hộ tùy chọn, không tự đặt hệ số |
| 9.4 | Mẫu số tỷ lệ từng thông số | Đề xuất: số mẫu có xét nghiệm thông số đó |
| 9.5 | Đơn vị báo cáo | Đề xuất: "SỞ Y TẾ TP. HỒ CHÍ MINH / TRUNG TÂM KIỂM SOÁT BỆNH TẬT" như mẫu cũ |
| 9.6 | Bỏ "Mẫu 04: TYT" | Chủ đề tài: chỉ còn Mẫu 03, một kỳ mỗi năm |
| 9.7 | Mẫu cho kỳ 2026 (TT 67 không có điều khoản chuyển tiếp về mẫu) | Đề xuất: dùng mẫu mới; hỏi Cục Phòng bệnh nếu cần chắc chắn |
| 9.8 ⚠ | Độ phủ khi xếp bậc mẫu ngoại kiểm | Đã đo (mục 11). Bước 2 của mục 5 cho kết quả sai rõ nên **chưa viết**; chờ chủ đề tài chọn cách |

## 10. Tiêu chí hoàn thành
- [x] Spec được duyệt trước khi viết mã
- [x] Test lõi và hồi quy đạt, ghi số đạt/lỗi
- [x] Review chéo xong, từng phát hiện đã kiểm chứng
- [x] `?v=` đã tăng; `README.md`, `HUONG_DAN_SU_DUNG.md` mục 6A đã cập nhật
- [ ] Xuất thử một báo cáo thật, không còn thẻ `{{…}}`
- [x] Mục 11 đã điền

## 11. Trạng thái triển khai
- Commit: xem lịch sử git, thông điệp bắt đầu bằng "SPEC-022".
- Đã làm: `report-core.js`, cửa sổ báo cáo trong `app.js`/`index.html`, cột `status` trong `init-core.js`, whitelist `server.js` (local), tài liệu, test. Mẫu Google Docs 176 thẻ, đối chiếu bằng mắt với trang 38–45 của VBHN 31.
- Khác bản gốc: dòng nhắc "(Bổ sung số liệu về số dân (hoặc số hộ)…)" thay bằng dòng "Số hộ được cung cấp nước sạch"; ô tiêu đề gạch chéo ở C.1.2 ghi thành "Nội dung \ Công suất"; thêm trang lưu ý.

**Số đếm trên Supabase, kỳ 15/12/2025–14/12/2026 (chỉ đọc, 28/12/2026)**

| Nội dung | Kết quả |
|---|---|
| Cơ sở hoạt động / thiếu công suất / thiếu số hộ | 87 / 0 / 69 |
| Bậc công suất 1, 2, 3, 4 | 19, 44, 7, 17 |
| Mẫu nội kiểm | 4.288 (4.280 đạt, 8 không đạt); 1.307 mẫu chờ duyệt |
| Mẫu nội kiểm đủ 10 thông số nhóm A | 2.962; 1.306 mẫu thiếu Asen |
| Mẫu ngoại kiểm | 517 (504 đạt, 13 không đạt), đều đã duyệt |
| Ngoại kiểm có `maquan` trùng một nhà máy | **0 / 517** |
| Ngoại kiểm suy được theo khu vực cấp nước | 414 / 517; 336 mẫu ở khu vực có nhà máy thuộc nhiều bậc |

Quy tắc "nhà máy lớn nhất khu vực" xếp cả 25 mẫu loại `TCN < 1000 m3` vào bậc ≥ 30.000 m³, nên không dùng.

- Khác biệt so với spec: chưa viết bước 2 xếp bậc và chưa đọc `ward_water_unit`, `water_source_stations`. Không thêm `loaimau_id` vì B.3 để trống; thêm `status` để cảnh báo mẫu chờ duyệt.
- Kiểm thử: `report_core_test` 18 đạt, 0 lỗi; toàn bộ test không cần DB đều đạt; thử giao diện trong Chrome với dữ liệu giả (mở, đổi năm, hệ số sai, xuất với máy chủ giả).
- Review chéo (Codex), 5 phát hiện: 3 đã sửa (tổng công suất 0 khi thiếu dữ liệu, câu ghi chú, giới hạn số người/hộ); 1 là phần 9.8; 1 bỏ vì chín thông số là cột số nên không thể có giá trị `<x`.
- Xuất thử thật 28/12/2026: tính thẻ bằng `report-core.js` từ dữ liệu kỳ 2026, gửi tới Web App đang chạy (mẫu mới trong thư mục báo cáo). Kết quả: thành công sau 7,2 giây, 8 trang, 176 thẻ đều được thay, tổng số khớp bảng trên. Chưa bấm nút trên giao diện khi đăng nhập thật.
- Việc còn mở: 9.8; cột `maquan` bị bỏ khi nhập Excel (dự kiến SPEC-023).

## 12. Duyệt
Người dùng ghi "duyệt SPEC-022", và cho phép hay không truy vấn chỉ đọc ở 9.8.

# SPEC-018 — Đồng bộ Module 1–5 với đề cương sau rà soát khoa học (25/12/2026)

| Mục | Giá trị |
|---|---|
| Trạng thái | **Đợt 1: đã áp lên DB thật (25/12/2026). Đợt 2 (gồm mục 4.6, 4.7): đã áp lên DB thật (25/12/2026).** Đợt 3 (mục 4.8, 4.9): **đã duyệt 25/12/2026**, xong mã và test, **đã áp lên DB thật** 25/12/2026 |
| Ngày lập / cập nhật | 2026-12-25 |
| Người đề xuất | Claude, theo yêu cầu của chủ dự án ngày 2026-12-25 |
| Người duyệt | Chủ dự án duyệt đợt 1 ngày 2026-12-25 (gồm `DELETE` trên `criteria_weights` trong RPC và phần tự động hóa đối chiếu hai người) |
| Liên quan | Đề cương `DE_CUONG_BOTIEUCHI_NGOAIKIEM_2026_hoanthien_5TV.docx` (chữ xanh dương đậm); `_workspace_5TV/RA_SOAT_KHOA_HOC_20261225.md`; Module 1–5; SPEC-006, SPEC-016, SPEC-017; INV-02, 03, 05, 06, 07, 08, 10, 13 |

## 1. Bối cảnh và mục tiêu
Webapp tính đúng theo đặc tả riêng (`02-MODULES-BASELINE.md`) nhưng đặc tả đó khác đề cương ở quy tắc Delphi, điểm dùng để kiểm chứng, cách phân nhóm, bộ dữ liệu và việc khóa trước khi xem kết cục. Đề cương yêu cầu tính hai lần độc lập và lệch không quá 0,001; webapp chỉ dùng được cho việc này khi hai bên cùng quy tắc.

Mục tiêu đo được:
1. Với cùng dữ liệu đầu vào, mọi số KAMET, I-CVI, trọng số, R, R_NC, nhóm Jenks và AUC lệch ≤ 0,001 so với tính độc lập bằng Excel/Stata.
2. Không mở được kết cục trong webapp khi chưa có bản khóa tiêu chí – trọng số.
3. Dữ liệu nền 2025 (2.515 mẫu, 1.330 điểm, 296 không đạt) giữ nguyên từng dòng.

## 2. Phạm vi
**Trong phạm vi:** Module 1 (Delphi, KAMET, I-CVI), Module 2 (AHP), Module 3 (điểm R, R_NC, vùng mù), Module 4 (thống kê), Module 5 (hiển thị theo bộ dữ liệu), khóa phiên bản, xuất số liệu đối chiếu, quyền đọc `delphi_experts`, 6 lỗi review SPEC-017.

**Ngoài phạm vi (không làm trong spec này):**
- Module 6 áp dụng hai lớp (mẫu tối thiểu ngẫu nhiên theo tầng, mẫu tăng thêm theo R). Việc này phải đổi INV-08 (cấm chọn ngẫu nhiên) nên đề nghị lập `SPEC-019`.
- GEE/mô hình hỗn hợp cấp mẫu (đề cương chỉ "cân nhắc" khi đủ biến cố): làm bằng Stata khi cần.
- Nạp thuộc tính thật từ đơn vị cấp nước; sửa dữ liệu 2025; tách `app.js`.
- Đổi trạng thái công khai của repo (chủ dự án đã quyết giữ công khai).

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên / đề xuất đổi |
|---|---|---|
| INV-02 | Thêm công thức | Đặt trong `ahp-core.js`, `scoring-core.js`, `stats_core.py`; giao diện chỉ gọi |
| INV-03 | Năm 2025 đang cố định ở `app.js:3954, 4512` | **Đổi:** đơn vị làm việc là *bộ dữ liệu nghiên cứu* (`research_datasets`), không phải năm |
| INV-05 | `delphi_experts` đang cho anon đọc | **Siết:** chỉ admin đọc; chuyên gia vẫn vào bằng RPC kiểm mã bí mật |
| INV-06 | Không ghi vào bảng nền 2025 | **Giữ:** kết quả mới ở bảng mới; `monitoring_points`, `point_attributes`, `analysis_runs` cũ không bị sửa hay xóa. `analysis_runs` chỉ thêm dòng mới |
| INV-07 | Độ phủ 50% | **Giữ và bổ sung:** thiếu tiêu chí bắt buộc thì R = `null`; xét riêng cho R và R_NC |
| INV-08 | Tái lập được | **Giữ:** bootstrap có seed cố định, không chọn điểm ngẫu nhiên |
| INV-10 | Sửa `stats_core.py` | Sửa cả hai bản, chạy lại `verify.py` và `independent_check.py` |
| INV-13 | Lưu trọng số cần xóa tiêu chí đã loại | Xin duyệt `DELETE` **chỉ** trên `criteria_weights`, trong RPC mục 4.1 |
| `02` mục 1–5 | Quy tắc KAMET, 4 nhóm tứ phân vị, `max = min → 0,5`, năm 2025 | Viết lại các dòng tương ứng cùng đợt |

## 4. Thiết kế

### 4.1 Dữ liệu và RLS
Migration `sql/research_protocol_YYYYMMDD.sql`, idempotent, bật RLS mọi bảng mới, chỉ admin đọc/ghi, anon và người dùng thường bị chặn.

| Bảng mới | Cột chính | Ghi chú |
|---|---|---|
| `research_datasets` | `id` text PK, `ten`, `loai` check (`chinh`, `mo_rong`), `tu_ngay`, `den_ngay`, `mo_ta` | Ví dụ `nk2026` (chính), `mr2025h2` (mở rộng, từ 01/7/2025) |
| `research_dataset_samples` | (`dataset_id`, `sample_code`) PK, `diem_id`, `loai_hinh_gs` check (`dinh_ky`, `dot_xuat`, `khac`) | Danh sách mẫu **chốt sẵn**, không suy từ khoảng ngày: CSDL năm 2026 có nhiều mẫu hơn hẳn 462 mẫu của đề cương. `nk2026` phải có đúng 462 mẫu: 449 `dinh_ky` và 13 `dot_xuat` (chủ dự án xác nhận 25/12/2026); mẫu đột xuất là `loaimau_id` bằng `NNON` (7) hoặc `NCC, ON` (6); lệch thì báo lỗi khi nạp. `diem_id` theo khóa định danh Bảng 2.6, không gộp theo tọa độ hay bán kính |
| `research_points` | (`dataset_id`, `diem_id`) PK, `lat`, `lng`, `ma_xa`, `muc_dinh_vi` 1–3, các cột thuộc tính **cùng tên** `point_attributes`, `do_phu_r`, `r_uu_tien`, `xep_hang`, `do_phu_nc`, `r_nc`, `nhom_nc`, `lock_id` | **Không có cột kết cục.** Cùng tên cột để dùng lại `ScoringCore.CRITERIA_MAP` |
| `research_locks` | `id`, `dataset_id`, `payload` jsonb, `sha256`, `nguoi_lap`, `nguoi_tham_du`, `locked_at`, `outcome_opened_at`, `outcome_opened_by`, `huy_luc`, `ly_do_huy` | Tương ứng Bảng P9.1 của đề cương. Không có quyền `DELETE` |

RPC (`security invoker`, tự kiểm `role = 'admin'`, thu hồi `public`/`anon`):
- `save_criteria_weights(p_rows jsonb)`: trong một giao dịch, xóa mã không còn trong `p_rows` rồi upsert; từ chối nếu tổng lệch quá 0,001 hoặc đang có bản khóa. Thay cho upsert ở `app.js:3840`, vốn để lại trọng số của tiêu chí đã loại.
- `research_lock(p_dataset, p_payload, p_nguoi_tham_du)`: băm phía server `sha256(convert_to(payload::text,'UTF8'))`. `payload` gồm tiêu chí, phân loại BB/TC sau rà soát, trọng số, tham số chuẩn hóa (min/max và phân vị 5/95), ngưỡng Jenks của R_NC, ngưỡng KAMET, phiên bản lõi.
- `research_unlock(p_lock, p_ly_do)`: ghi `huy_luc` và lý do (bắt buộc), giữ dòng cũ.
- `research_open_outcome(p_dataset)`: đòi bản khóa còn hiệu lực và mọi điểm đã được chấm theo đúng `lock_id`; ghi thời điểm mở lần đầu; kết cục chính chỉ lấy từ mẫu `dinh_ky`; trả `diem_id`, `khong_dat` (1 = không đạt), `khong_dat_gop_dot_xuat`, `khong_dat_mau_dau`, `n_mau`, `du_nhom_a`.

Trigger: khi có bản khóa còn hiệu lực, chặn ghi vào `delphi_criteria`, `delphi_responses`, `ahp_submissions`, `criteria_weights`.

Sửa đổi khác:
- `delphi_r2_submit`: `kha_nang_do` chỉ nhận 1–3 (hiện bắt 1–5, `sql/delphi_round2_20261212.sql:96`). Mã: 3 = Có sẵn ngay, 2 = Có thể thu thập trong kỳ, 1 = Chưa có dữ liệu. Giữ cột số, không đổi kiểu.
- `delphi_criteria.trang_thai` thêm `khong_dong_thuan`, `du_tru`; thêm cột `icvi`, `mqi_kha_thi`, `ty_le_chua_co_dl`, `doi_toi_da`.
- `trg_validate_ahp`: thêm RI(11) = 1,51 để khớp `ahp-core.js`.
- `sql/ahp_schema.sql`: bỏ đoạn tạo lại chính sách cho phép ghi trực tiếp `ahp_submissions` (chạy lại tệp này hiện mở lại quyền mà `ahp_token_20261212.sql` đã đóng); bỏ chính sách đọc công khai `delphi_experts`. `sql/scoring_schema.sql`: thêm `enable row level security` cho `point_attributes`, `analysis_runs`.

Dữ liệu có sẵn bị động chạm: chỉ `criteria_weights` (khi admin lưu trọng số mới). Sao lưu 8 dòng hiện có trước khi áp.

### 4.2 Logic thuần

**`ahp-core.js`**
- `kametDecision(mqi, qqi, vqi, doiToiDa)` theo bảng mục 5.1. Chưa có vòng 2 thì **luôn** trả `vong_sau`. Nhờ đó RPC vòng 2 hiện có (lọc `trang_thai = 'vong_sau'`) gửi lại đủ mọi tiêu chí mà không phải sửa.
- `icvi(diemPhuHop)`: tỷ lệ mức 4–5; trả `null` khi dưới 6 câu trả lời. `scviAve(ds)`.
- `quyetDinhTieuChi({kamet, icvi, mqiKhaThi, tyLeChuaCoDL, n})` trả `giu_lai`, `loai`, `khong_dong_thuan` hoặc `du_tru`.
- `chonToiDa(ds, 7)`: giới hạn mỗi nhóm, ưu tiên Mqi, I-CVI, rồi mã tiêu chí.

**`delphi-import-core.js`**: hàng "Khả năng đo lường" nhận ba nhãn chữ của phiếu và số 1–3; giá trị khác thì báo lỗi, không ghi gì.

**`pipeline-core.js`**: vòng 1 chỉ mở vòng 2; hai trạng thái mới tính là đã kết luận; bước AHP cho admin đóng khi có ít nhất 8 chuyên gia hợp lệ, dưới 8 gắn nhãn "sơ bộ".

**`scoring-core.js`**
- `computeRiskScoreForPoint(..., {minCoverage, requiredCodes})`: thiếu mã bắt buộc thì `R = null`, kèm lý do.
- R_NC **không có công thức mới**: gọi lại hàm trên với `weightRows` chỉ gồm nhóm KN và HQ. Độ phủ và tiêu chí bắt buộc vì vậy tự được xét trong phạm vi hai nhóm.
- `max = min → 0` (hiện là 0,5, `scoring-core.js:170`).
- `computeNormalizationParams(..., [pThap, pCao])`: mặc định min/max; phân vị 5/95 cho độ nhạy.
- `jenksBreaks(values, 3)` (quy hoạch động, kết quả chính xác), `tertileBreaks(values)`, `nhom3(R, breaks)` → Thấp/Trung bình/Cao. Dưới 3 giá trị khác nhau thì trả `null` và báo "không phân nhóm được". Thay `rankAndGroupByQuartile`.
- `phanLoaiBatBuoc(rows, codes, 0.7)`: tỷ lệ điểm có dữ liệu từng tiêu chí, đề xuất chuyển BB sang TC.
- `capChongLan(rows, codes, 0.8)`: Spearman giữa các tiêu chí cùng nhóm.
- `maHienThi(ma)`: `KN` ↔ `XR`, `DBP` ↔ `BP`. Khóa trong CSDL giữ nguyên.
- `aggregateSamplesToPoints` nhận khóa điểm `diem_id`; mẫu có `hl_vs` rỗng là "chưa xác định", không tính là đạt (hiện tính là đạt, `scoring-core.js:56`).

**`stats_core.py`** (cả hai bản)
- Đầu vào `R` là R_NC; nhóm còn ba: `thap`, `tb`, `cao`.
- Khối `phan_tich_chinh`: AUC và khoảng tin cậy 95% bootstrap theo cụm phường/xã, 2.000 lần, seed cố định. Bootstrap thường chuyển xuống phần độ nhạy.
- Quy tắc theo số biến cố: 0 → chỉ mô tả; 1–9 → AUC kèm khoảng tin cậy và cờ `khong_ket_luan`; từ 10 → "thăm dò".
- Bảng 3 × 2 có ô kỳ vọng dưới 5: `scipy.stats.fisher_exact` cho bảng r × c, thay cho χ² kèm cảnh báo. Xác nhận bản scipy ghim trong Pyodide chạy được và đo thời gian trước khi chốt.
- Hồi quy đa biến không chạy khi EPV < 10 (hiện vẫn chạy kèm cảnh báo).
- Thêm: tỷ lệ phát hiện ở 20% điểm R_NC cao nhất (lấy `ceil(0,2N)`, bằng điểm ở ranh giới thì tính theo kỳ vọng); AUC mẫu đầu tiên; AUC riêng nhóm KN; AUC trọng số bằng nhau; AUC phân vị 5/95; AUC chỉ mẫu đủ nhóm A; AUC loại định vị Mức 2; AUC khi gộp thêm mẫu đột xuất.
- Bỏ so sánh với ngưỡng Q3 của tứ phân vị.

### 4.3 Giao diện (admin)
- Chọn *bộ dữ liệu* ở đầu Module 3–5; tiêu đề, bộ lọc và nhãn lấy theo bộ dữ liệu. Tab thực trạng vẫn xem được 2025.
- Module 1: thêm I-CVI, khả thi, tỷ lệ "chưa có dữ liệu", kết luận cuối. `delphi.js`: "Khả năng đo lường" thành ba nút chọn.
- Module 3: bảng tỷ lệ dữ liệu từng tiêu chí và đề xuất BB/TC; nút **Khóa tiêu chí – trọng số** (xác nhận hai bước, hiện mã băm); **không tải, không hiển thị kết cục** trước khi mở.
- Module 4: nút chạy chỉ bật khi đã khóa; phân tích chính đặt trên cùng, phụ và độ nhạy ở dưới; hiện rõ "không kết luận" khi dưới 10 biến cố.
- Vùng mù (`idw-blind.js`): thêm hồ sơ "Đề cương": lưới 500 m, ngưỡng là phân vị 90 (độ nhạy 75, 95) của khoảng cách tới điểm gần nhất, chọn vùng thử nghiệm, nội suy R_NC. Ngưỡng tin cậy 10% giữ như hiện có.
- Nút **Xuất số liệu đối chiếu**: CSV đầu vào đã ẩn danh, giá trị chuẩn hóa, trọng số, R, R_NC, nhóm và mọi chỉ số, đủ 6 chữ số thập phân; dùng `PlannerCore.csvSafe`.
- Sửa nhãn "Hiệu quả" thành "Hậu quả" (`app.js:3404, 3748`, `ahp.js:13`); trích bậc mẫu là "điểm c khoản 1 Điều 4 TT 52/2024/TT-BYT" thay cho "Phụ lục II" (`plan-ui.js:408`).
- Phân trang có `.order()` theo khóa duy nhất ở `fetchAllRows` (`app.js:3880`) và các vòng lặp cùng kiểu; truy vấn `delphi_responses` chuyển sang phân trang; kiểm `error` ở `app.js:5390, 5401` (hiện bỏ qua lỗi nên có thể kiểm chứng trên dữ liệu thiếu).
- Mọi chuỗi vào HTML qua `escapeHtml`.

### 4.4 Tệp tĩnh và triển khai
Không thêm tệp tĩnh mới nên không cần sửa whitelist `server.js`. Tăng `?v=` của `app.js`, `ahp-core.js`, `scoring-core.js`, `delphi-import-core.js`, `pipeline-core.js`, `pipeline.js`, `idw-blind.js`, `plan-ui.js`, cùng tệp nạp từ `ahp.html`, `delphi.html` và `stats_core.py` nếu có `?v=`.

### 4.5 Sáu lỗi review SPEC-017 (chỉ tài liệu và test)
1. README: cảnh báo chạy lại `csccn_update_2027_20261216.sql` sẽ ghi đè công suất; phải chạy tiếp `csccn_capacity_cnat_20261224.sql`.
2. README: chuyển bước SPEC-017 xuống sau `station_source_20261214.sql` và sau khi nạp trạm.
3. README: nói rõ định mức phải điền và lưu lại vì công suất đổi.
4. Chú thích đầu `csccn_capacity_cnat_20261224.sql`: ghi đúng là đặt lại cả 15 dòng mỗi lần chạy.
5. SPEC-017: ngầm Sài Gòn 55.000 → 50.000 là "5 → 5", không phải "5 → 4".
6. `test/sql/csccn_active_test.sql`: gắn công suất với đúng `id` của Uyên Hưng (26.000) và Phước Vĩnh (3.500).

### 4.6 Kênh thuộc tính 2026 từ Google Sheet (đợt 2, bổ sung 25/12/2026, **đã duyệt**)

**Dữ liệu vào.** Trang `Data_2026`: 462 điểm (`NK26-001` đến `NK26-462`), mỗi điểm một dòng, ứng với đúng 462 mẫu ngoại kiểm. Tọa độ giữ nguyên gốc; mẫu trùng tọa độ nhưng khác địa chỉ hoặc loại mẫu là các điểm riêng. NK26-230 và NK26-462 (TCN KCN Hiệp Phước) ghi cùng địa chỉ nhưng cách nhau hơn 1 km nên không gộp. Trang không chứa mã mẫu, kết quả xét nghiệm hay cờ đạt/không đạt. Trang `Data` (2025) giữ nguyên và không dùng để kiểm chứng.

| Nguồn | Tiêu chí |
|---|---|
| Đơn vị cấp nước điền | XR01–XR07, XR10, XR11; vật liệu ống chỉ mô tả |
| Hệ thống tính (SQL, UTM 48N) | HQ01, HQ02, BP01, BP02 |
| Chưa tính được | XR08 (thiếu lớp khu công nghiệp và xâm nhập mặn), XR09 (ngưỡng chênh lệch mùa chờ Delphi) |
| HCDC nạp nếu dùng | HQ03 (tỷ suất cấp phường) |

**Bảng.**
- `research_dataset_samples` cho `nk2026`: nạp một lần từ bảng ánh xạ nội bộ (mã mẫu, `diem_id`, loại hình). Kiểm bắt buộc: 462 mẫu, 449 định kỳ, 13 đột xuất, 462 điểm.
- `research_points` thêm: `ap_luc_m` (giá trị gốc; `ap_luc_yeu` chỉ tính sau khi có ngưỡng Delphi), `so_khieu_nai`, `uoc_luong text[]` (mã tiêu chí chỉ ước lượng), `nguon_du_lieu`, `ngay_thu_thap`, `dong_bo_luc`.

**Đồng bộ.** Apps Script là dự án riêng của chủ trang (không gắn với trang tính, vì người có quyền sửa trang sẽ đọc được khóa), chạy hằng ngày, gọi RPC `research_points_sync(p_khoa, p_dataset, p_rows, p_thu)`:
- Dùng khóa kênh riêng, chỉ lưu băm SHA-256 (cách của SPEC-019). **Không** đặt `service_role` trong trang tính chia sẻ.
- Chỉ nhận `diem_id` đã có và chỉ ghi cột do đơn vị cấp nước điền. Không sửa tọa độ, không thêm hay xóa điểm.
- Ô trống, "N/A", "Chưa có", "Chưa rõ" → `null`, không bao giờ thành 0. Giá trị ngoài danh mục hoặc ngoài khoảng → bỏ ô đó và ghi vào trang `Loi_dong_bo`; ô hợp lệ khác vẫn nhận.
- XR01 chỉ nhận Đầu, Giữa, Cuối; "Nguồn/trạm", "Bể chứa trung gian", "Khác" → `null` và báo để nhóm quyết.
- Từ chối toàn bộ khi bộ dữ liệu đang khóa (`research_locks`).
- Nếu số ô có giá trị của một tiêu chí giảm quá 10% so với lần trước thì không ghi, gửi email cho chủ trang (chống xóa nhầm).

**Tỷ lệ có dữ liệu.** Mã trong `uoc_luong` được lưu nhưng coi là thiếu khi tính tỷ lệ 70% và điểm R. Dùng giá trị ước lượng chỉ ở phân tích độ nhạy, có nhãn riêng.

**Kỳ xét.** Là năm 2026, đã ghi vào đề cương ngay sau Bảng 2.2, nên "12 tháng trước" của BP01, BP02 là dữ liệu ngoại kiểm 2025. Không dùng 4.251 mẫu 2026 còn lại trong `water_reports`: tên các tệp nguồn còn lưu cho thấy có mẫu nội kiểm và bảng không có cột phân biệt.

**Tọa độ hợp lệ** xét theo ranh giới sau sáp nhập, gồm đặc khu Côn Đảo (vĩ độ khoảng 8,7). Biểu mẫu cũ dùng khung vĩ độ từ 10 nên xếp nhầm 5 điểm Côn Đảo vào Mức 3; đã sửa trong `Data_2026`.

**Mã điểm đã cấp là cố định.** Không chạy lại `nk26_build.py`: mã sắp theo loại mẫu, nên 4 mẫu vừa đổi sang `NCC, ON` sẽ làm đổi mã.

**Kiểm thử.** Lõi chuyển đổi chạy Node: ô trống, "Chưa có", dấu phẩy thập phân, sai danh mục, trùng mã, mã lạ, điểm Côn Đảo. SQL `ROLLBACK`: khóa sai, anon, đang khóa, ghi cột cấm, sụt dữ liệu quá 10%, đủ 462/449/13/462.

### 4.7 Nhận tọa độ từ Google Sheet, có người duyệt (đợt 2, bổ sung 25/12/2026, **đã duyệt**)

**Nguyên tắc:** trang tính chỉ tạo *đề xuất*. Tọa độ thật chỉ đổi khi admin duyệt từng điểm trên webapp.

**Nguồn đề xuất của một điểm:** nếu có đủ "Vĩ độ đúng" và "Kinh độ đúng" thì lấy hai cột này; nếu không thì lấy "Vĩ độ hiện có", "Kinh độ hiện có" (nhóm nghiên cứu đang sửa thẳng ở đây). Chỉ có một trong hai cột "đúng" là lỗi, ghi vào trang `Loi_dong_bo`. Lệch dưới 1 m so với tọa độ đang dùng thì không tạo đề xuất. Câu trả lời ở cột "Tọa độ hiện có đúng vị trí lấy mẫu không?" được gửi kèm.

**Dữ liệu:**
- Bảng mới `research_toado_de_xuat`: bộ dữ liệu, mã điểm, tọa độ cũ, tọa độ đề xuất, xác nhận của đơn vị, phường chứa tọa độ mới, khoảng lệch (m), trạng thái (`cho_duyet`, `da_duyet`, `tu_choi`, `thay_the`), người duyệt, thời điểm, lý do. Mỗi điểm tối đa một đề xuất chờ duyệt. Không xóa dòng: đây là nhật ký. Chỉ admin đọc, ghi qua hàm.
- `research_points` thêm `muc_dinh_vi` (1, 2, 3 theo Bảng 2.6 đề cương; `null` là chưa xếp) và `can_cu_dinh_vi`.

**Hàm (`security definer`):**
- `research_toado_nhan`: script gọi bằng khóa kênh hiện có, có chế độ chạy thử. Từ chối tọa độ ngoài ranh giới TP.HCM. Đề xuất đã bị từ chối không tự hiện lại nếu số không đổi.
- `research_toado_duyet`: chỉ admin; nhận danh sách mã đề xuất, duyệt hoặc từ chối (từ chối phải có lý do), kèm mức định vị và căn cứ. Khi duyệt, cập nhật `research_points` và các dòng `water_reports` gắn với điểm trong `research_dataset_samples`, trong một giao dịch. Từ chối nếu tọa độ đang dùng đã khác "tọa độ cũ" của đề xuất. Sau khi duyệt, tiêu chí tính từ bản đồ của bộ dữ liệu phải tính lại trước khi khóa.
- Cả hai hàm từ chối khi bộ dữ liệu đang khóa.

**Mức định vị:** hệ thống chỉ gợi ý, admin quyết. Gợi ý Mức 1 chỉ khi đơn vị xác nhận đã đo GPS tại vòi hoặc khớp chính xác địa chỉ. Nhiều số lẻ không phải bằng chứng Mức 1.

**Giao diện (khối "Bộ dữ liệu nghiên cứu 2026"):** bảng đề xuất chờ duyệt gồm mã điểm, địa chỉ, phường cũ và mới, khoảng lệch, xác nhận của đơn vị; xếp khoảng lệch lớn lên đầu, đánh dấu điểm lệch trên 1 km; nút duyệt và từ chối.

**Thứ tự triển khai:** áp migration → nạp 462 điểm với tọa độ hiện có → nhận và duyệt đề xuất → tính tiêu chí → khóa. Thay cho thứ tự "sửa hết tọa độ rồi mới áp SQL", vì danh sách chờ duyệt cần có bảng trên CSDL trước.

**Kiểm thử:** lõi script (ưu tiên cột, thiếu một cột, dấu phẩy thập phân, không đổi); SQL `ROLLBACK` (admin, người dùng thường, anon, khóa kênh sai, ngoài ranh giới, đang khóa, tọa độ cũ đã đổi, duyệt hai lần, đúng số dòng `water_reports` bị đổi); giao diện với Supabase giả; review chéo hai bên.

**Ngoài phạm vi:** `monitoring_points` và dữ liệu 2025; tự duyệt; gửi địa chỉ ra dịch vụ bản đồ.

### 4.8 XR08 từ bản đồ công khai (đợt 3, **đã duyệt**)

**Quyết định của chủ dự án 25/12/2026:** lấy khu công nghiệp từ OpenStreetMap; phần xâm nhập mặn để trống nếu không tìm được dữ liệu.

**Lỗi phải tránh.** `CRITERIA_MAP.KN08` gộp `gan_o_nhiem` và `xam_nhap_man` theo "hoặc": một cột đúng thì được 1, còn cột trống thì cả tiêu chí trống. Nếu cột mặn trống ở mọi điểm, điểm gần nguồn ô nhiễm được 1, mọi điểm khác thành trống và không điểm nào được 0. Khi đó "có dữ liệu" trùng với "có nguy cơ".

**Quy tắc:** nếu **không điểm nào** trong bộ dữ liệu có `xam_nhap_man`, XR08 chỉ xét `gan_o_nhiem` (1 = có nguồn ô nhiễm trong bán kính, 0 = không có). Bản khóa ghi `xr08_khong_xet_man: true`, giao diện và tệp xuất ghi "chưa xét xâm nhập mặn". Không ghi `xam_nhap_man = false` thay cho "không biết". Nếu có dữ liệu mặn cho một phần điểm thì giữ quy tắc "hoặc" hiện tại. Sửa trong `chamBoDuLieu`; `CRITERIA_MAP` và luồng 2025 không đổi.

**Dữ liệu.** Bảng mới `research_lop_nguon`, chỉ admin đọc/ghi:

| Cột | Ghi chú |
|---|---|
| `id` text PK | Mã đối tượng OSM, ví dụ `way/123` |
| `loai` check | `khu_cong_nghiep`, `bai_chon_lap`, `nghia_trang` (đúng danh mục Bảng 2.2) |
| `ten`, `nguon`, `ngay_lay` | Nguồn ghi "© OpenStreetMap contributors, ODbL" |
| `trang_thai` check | `cho_duyet`, `dung`, `loai`; chỉ `dung` được tính |
| `geom` | Đa giác, WGS84 |

- Không dùng `risk_locations` cho XR08: ở đó nghĩa trang (129) và bãi chôn lấp (1) chỉ là **điểm**, nên khoảng cách tới ranh giới bị tính xa hơn thực tế; thêm đa giác vào đó còn làm đổi lớp bản đồ đang dùng và Module 6.
- Tải bằng script ngoại tuyến, không gửi tọa độ hay địa chỉ điểm ra ngoài. Tải thiếu vùng nào thì dừng, không nạp một phần.
- Chỉ lấy đất công nghiệp có tên khu công nghiệp hoặc khu chế xuất. Nhà máy lẻ không thuộc danh mục. Tải thử 25/12/2026 (gồm cả tỉnh lân cận): 847 vùng công nghiệp, 654 có tên, 360 nghĩa trang, 13 bãi chôn lấp. **Chưa đếm được số điểm trong 500 m** vì máy chủ từ chối một phần lượt tải.
- Nhóm đối chiếu danh sách với danh mục khu công nghiệp chính thức trước khi chuyển sang `dung`. OSM thiếu một khu thì điểm gần khu đó bị ghi 0 sai; đây là hạn chế phải nêu trong báo cáo.

**Cột và hàm.**
- `research_points` thêm `kc_o_nhiem_m`, `kc_nhay_cam_m` (khoảng cách tới nguồn gần nhất, UTM 48N). Từ đó tính được độ nhạy XR08 ở 250 và 1.000 m, HQ02 ở 200 và 500 m mà không cần truy vấn lại.
- `research_datasets` thêm `ban_kinh_o_nhiem_m`, mặc định 500; hội đồng Delphi chốt trước khi khóa.
- `research_tinh_tieu_chi` nhận thêm bán kính và ghi `gan_o_nhiem`. Chưa có lớp khu công nghiệp ở trạng thái `dung` thì `gan_o_nhiem` để trống, không ghi 0. Đổi số tham số nên phải bỏ chữ ký hàm cũ rồi tạo lại cùng quyền.

**Đề cương cần sửa cho khớp** (Bảng 2.2, dòng XR08), chỉ sửa khi chủ dự án duyệt:
- Cột nguồn: "Lớp bản đồ của cơ quan quản lý" thành "Ranh khu công nghiệp, bãi chôn lấp, nghĩa trang từ OpenStreetMap, đối chiếu danh mục của cơ quan quản lý; bản đồ xâm nhập mặn của cơ quan quản lý (nếu có)".
- Thêm vào định nghĩa: "Khi không có bản đồ xâm nhập mặn cho toàn bộ điểm, tiêu chí chỉ xét nguồn ô nhiễm và ghi rõ trong biên bản khóa".

### 4.9 Kiểm chứng trên bộ 2026 (đợt 3, **đã duyệt**)

Thay phần `stats_core.py` của mục 4.2: thêm hàm mới, **không sửa** `run_full_validation`, để số nền 2025 giữ nguyên.

**Trình tự bắt buộc:** đơn vị điền xong thuộc tính, tọa độ đã rà → Delphi và AHP xong → tính tiêu chí, chấm thử → khóa → **mở kết cục** → kiểm chứng.

**Mở kết cục.** `research_open_outcome(p_dataset)`, chỉ admin:
- Từ chối khi chưa có khóa còn hiệu lực hoặc có điểm mang `lock_id` khác.
- Ghi `outcome_opened_at`, `outcome_opened_by` ở lần đầu; gọi lại không đổi mốc này.
- Kết cục chính: từ mẫu `dinh_ky`, 1 = có ít nhất một mẫu không đạt. `hl_vs` là "K" thì không đạt, "Đ" thì đạt, trống hoặc giá trị khác thì "chưa xác định", không coi là đạt. Điểm chỉ có mẫu đột xuất không có kết cục chính, nên phân tích chính có tối đa 449 điểm.
- Trả `diem_id`, `khong_dat`, `khong_dat_gop_dot_xuat`, `khong_dat_mau_dau`, `n_mau`, `du_nhom_a`. Không trả địa chỉ, mã mẫu hay giá trị xét nghiệm.
- **Khóa lại sau khi đã mở:** vẫn được, nhưng mọi kết quả từ bản khóa mới tự gắn nhãn "phân tích bổ sung", vì đề cương yêu cầu tách riêng thay đổi sau khi mở kết cục.

**Phân tích.** Hàm mới `run_research_validation` ở cả hai bản `stats_core.py`:

| Nhóm | Nội dung |
|---|---|
| Chính | AUC của R_NC; khoảng tin cậy 95% bootstrap theo cụm phường/xã, 2.000 lần, seed 42; báo số lần lặp hợp lệ |
| Quy tắc biến cố | 0: không tính AUC, chỉ mô tả. 1–9: có AUC và khoảng tin cậy, ghi "không kết luận". Từ 10: "thăm dò" |
| Phụ | Bảng 3 × 2 theo nhóm Jenks đã khóa (χ², hoặc Fisher–Freeman–Halton khi có ô kỳ vọng dưới 5); xu hướng Cochran–Armitage; Mann–Whitney; độ nhạy, độ đặc hiệu tại ngưỡng Youden; tỷ lệ phát hiện ở 20% điểm cao nhất; AUC riêng nhóm Khả năng xảy ra |
| Độ nhạy | Trọng số bằng nhau; trọng số ±10% và ±20%; chuẩn hóa phân vị 5–95; chỉ mẫu đủ nhóm A; loại định vị Mức 2; gộp mẫu đột xuất; bỏ điểm giáp ranh; XR08 ở 250 và 1.000 m; HQ02 ở 200 và 500 m; giữ giá trị ước lượng |
| Hồi quy | Chỉ chạy khi có ít nhất 10 biến cố cho mỗi biến |

- **Fisher 3 × 2** tự liệt kê mọi bảng có cùng tổng biên. Kết quả chính xác, không ngẫu nhiên, không phụ thuộc cách làm của từng bản scipy.
- Điểm số cho phân tích độ nhạy do `scoring-core.js` tính (INV-02). Trước khi chạy, tính lại R_NC và so với bản khóa; lệch quá 0,000001 thì dừng.
- **Mỗi điểm hiện chỉ có một mẫu** (462 mẫu, 462 điểm). Vì vậy "chỉ dùng mẫu đầu tiên" cho kết quả trùng phân tích chính, và "hiệu chỉnh theo số lần lấy mẫu" không áp dụng được. Giao diện ghi rõ như vậy, không trình bày thành bằng chứng độc lập.
- Phân tích nào thiếu dữ liệu thì ghi "chưa chạy được" kèm lý do, không bỏ im lặng.

**Giao diện.** Trong khối "Bộ dữ liệu nghiên cứu 2026": nút **Mở kết quả và kiểm chứng**, chỉ bật khi đã khóa, xác nhận hai bước. Phân tích chính ở trên cùng. Có bản đồ điểm theo nhóm R_NC và hạng R. Nút **Xuất số liệu đối chiếu** thêm kết cục và mọi chỉ số, để người thứ hai tính lại (lệch ≤ 0,001). Kết quả lưu thành dòng mới trong `analysis_runs`, kèm `lock_id` và mã băm.

**Kiểm thử thêm:**
- Lõi JS: cột mặn trống toàn bộ thì có đủ 0 và 1; trống một phần thì giữ quy tắc cũ; test phải fail khi gỡ bản sửa.
- Python: 0, 1, 9, 10 biến cố; Fisher đối chiếu tính tay và scipy; cụm; 20% có điểm trùng; `verify.py` cho số 2025 không đổi.
- SQL `ROLLBACK`: mở khi chưa khóa bị từ chối; người thường và anon bị chặn; mốc mở không đổi khi gọi lại; khóa lại sau khi mở có nhãn bổ sung; thiếu lớp khu công nghiệp thì XR08 trống.
- Mọi test dùng **kết cục giả**. Không chạy thử trên kết quả thật của 2026 trước khi khóa, kể cả trong `ROLLBACK`.

**Không làm trong đợt này:** vùng mù lưới 500 m (chưa chọn vùng thử nghiệm); GEE hoặc mô hình hỗn hợp; bộ mở rộng từ 01/7/2025 (xem mục 9, dòng 16).

### 4.10 Xếp mức định vị bằng tệp Excel (bổ sung 25/12/2026, **đã duyệt**)

**Vấn đề:** `research_toado_duyet` chỉ ghi mức khi đổi tọa độ, nên điểm giữ nguyên tọa độ không xếp được mức và bộ dữ liệu không khóa được.

- Admin tải tệp Excel (mã điểm, địa chỉ, tọa độ, mức, căn cứ, liên kết bản đồ), nhóm điền mức 1, 2, 3 theo Bảng 2.6 và căn cứ, rồi nạp lại. Ô mức để trống nghĩa là chưa xếp. Hệ thống không tự gán mức.
- `research_dinh_vi_xem(p_dataset)`: chỉ admin, trả địa chỉ, không trả kết quả xét nghiệm.
- `research_dinh_vi_nap(p_dataset, p_dong)`: chỉ admin, từ chối khi đang khóa. Một dòng sai thì cả tệp không được ghi: mã lạ, mã lặp, mức ngoài 1–3, căn cứ dưới 5 ký tự, tọa độ khác CSDL quá 0,000001 độ, hoặc mức đã bị người khác đổi sau lúc tải tệp. Chỉ cập nhật dòng có thay đổi.
- `ScoringCore.docDinhVi` đọc và kiểm tệp trước khi gửi. Giao diện hiện tỷ lệ Mức 1 và 2 so với mục tiêu 90%.
- Mỗi điểm chỉ giữ mức và căn cứ hiện hành, không có nhật ký các lần nạp.
- Review chéo: Codex 3, đã sửa cả ba; agy 1 góp ý chặn ký tự công thức ở cột Căn cứ, bỏ vì ô .xlsx lưu dạng chữ và chỉ admin nạp.

### 4.11 Mức định vị tự động từ trang `Data_2026` (bổ sung 25/12/2026, **đã duyệt**)

Thay quy tắc "admin quyết từng điểm" ở mục 4.7 và "không tự gán" ở mục 4.10 cho câu trả lời của đơn vị cấp nước. Script Google không đổi.

| Câu trả lời ở cột "Tọa độ hiện có đúng vị trí lấy mẫu không?" | Ghi vào CSDL |
|---|---|
| Đúng – đã đo GPS tại vòi lấy mẫu; Đúng – khớp chính xác địa chỉ | Mức 1 |
| Gần đúng – đúng đoạn đường, lệch không quá 200 m | Mức 2 |
| Sai – đã ghi tọa độ đúng ở hai cột bên cạnh | Trống; đi theo luồng duyệt tọa độ mục 4.7 |
| Chưa kiểm tra được, để trống | Giữ mức theo bản đồ nếu có, không thì trống |

- Chỉ nhận câu trả lời khi tọa độ trên trang cách tọa độ đang dùng dưới 1 m. Căn cứ ghi nguyên câu trả lời và ngày nhận. Đơn vị đổi hoặc rút câu trả lời thì mức đổi theo.
- `research_doi_chieu_ban_do` (không vai trò nào đọc thẳng): kết quả đối chiếu ngoại tuyến, gắn với đúng tọa độ đã đối chiếu. `lech` mà đơn vị trả lời "Đúng" thì để trống, hiện ở danh sách cần xem.
- `research_dinh_vi_ban_do`: admin bấm để nhận Mức 2 cho điểm `phu_hop` mà đơn vị chưa trả lời. `phu_hop` là tọa độ nằm trong đúng phường/xã ghi ở địa chỉ và cách đường cùng tên không quá 200 m.
- `research_points.nguon_dinh_vi`: `don_vi`, `ban_do`, `nhom`. Mức do nhóm xếp (tệp Excel, duyệt tọa độ) không bị đổi tự động. Mức có trước khi thêm cột được coi là `nhom`. Dòng không sửa trong tệp Excel thì không gửi.
- Rủi ro: Mức 1 dựa vào lời khai của đơn vị, không có ảnh hay tệp GPS kèm theo. Đường cùng tên trên bản đồ không xác nhận đúng số nhà, nên chỉ nhận Mức 2.
- Review chéo: Codex 5, sửa 4, bỏ 1 vì nêu theo mục 4.7 và 4.10 cũ; agy 3, sửa phần xuất Excel, bỏ yêu cầu admin duyệt từng câu trả lời (trái quyết định đã duyệt) và yêu cầu nạp lại dòng không sửa thành mức của nhóm.

## 5. Thuật toán và quy tắc nghiệp vụ

### 5.1 Quyết định tiêu chí (sau vòng 2)

| Trường hợp (phương diện "cần thiết") | Kết quả KAMET |
|---|---|
| Mqi ≥ 3,5; Qqi ≤ 0,5; Vqi < 15% | giữ |
| Mqi ≥ 3,5; Qqi ≤ 0,5; Vqi ≥ 15% | giữ nếu không ai đổi quá 1 mức, ngược lại `khong_dong_thuan` |
| Qqi > 0,5 | `khong_dong_thuan` |
| Mqi < 3,5; Qqi ≤ 0,5 | `loai` (ghi chú "chưa ổn định" nếu Vqi ≥ 15%) |

Thứ tự xét: dưới 6 câu trả lời hợp lệ → `du_tru`; KAMET không giữ → theo bảng; I-CVI < 0,78 → `loai`; trung bình khả thi < 3,5 hoặc trên 50% chọn "Chưa có dữ liệu" → `du_tru`; còn lại → `giu_lai`.

### 5.2 Định nghĩa tiêu chí cần đổi cách tính

| Mã đề cương (CSDL) | Hiện tại | Theo đề cương |
|---|---|---|
| XR04 (KN04) | tuổi ống | giữ; vật liệu chỉ mô tả |
| XR08 (KN08) | bán kính 300 m | 500 m; độ nhạy 250 và 1.000 m |
| HQ02 | 300 m | giữ 300 m; độ nhạy 200 và 500 m |
| HQ01 | phường gán theo tâm gần nhất | phường chứa điểm khi có ranh giới đa giác; nếu chỉ có tâm thì báo rõ trên giao diện |
| BP01 (DBP01) | chưa từng có mẫu tại đúng `point_code` | phường/xã không có điểm giám sát trong 12 tháng trước kỳ xét |
| BP02 (DBP02) | điểm gần nhất, mọi thời gian | điểm gần nhất trong 12 tháng trước kỳ xét |

Tính bằng SQL trên UTM 48N, ghi vào `research_points`, không ghi `point_attributes`.

### 5.3 Hằng số (đặt một chỗ mỗi loại)
Độ phủ 50%; ngưỡng BB 70%; Spearman 0,8; tối đa 7 tiêu chí/nhóm; I-CVI 0,78; S-CVI/Ave 0,90; tối thiểu 6 câu trả lời; tối thiểu 8 chuyên gia AHP; 10 biến cố; 20% điểm cao nhất. Các mức 70%, 0,8, 7 và 8 do nhóm nghiên cứu đề xuất, không phải chuẩn quốc tế; nhóm đã thống nhất ngày 25/12/2026, cùng mức ≥ 80% vị trí lấy mẫu được.

## 6. Bảo mật và quyền riêng tư
- Bảng mới chỉ admin. RPC từ chối anon và người dùng thường. Payload khóa không chứa tên hộ dân hay chuyên gia (chỉ mã).
- Đọc công khai họ tên chuyên gia ở `delphi_experts` trái cam kết ẩn danh của phiếu chấp thuận (Phụ lục 1), nên phải đóng **trước khi mời chuyên gia**.
- Khóa là kiểm soát quy trình: admin có quyền SQL vẫn đọc được `water_reports`. Bằng chứng là mã băm, thời điểm khóa và thời điểm mở, không phải ngăn chặn tuyệt đối.
- Kết quả ngoại kiểm được công khai theo Điều 5 TT 52/2024/TT-BYT; tên cá nhân thì không (INV-05, INV-11).

## 7. Kế hoạch kiểm thử

| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi JS | `kamet_rules_test.js` (viết lại), `ahp_test.js`, `delphi_import_core_test.js`, `pipeline_core_test.js` | đủ 4 trường hợp và mọi biên (3,5; 0,5; 15%), I-CVI, 5 và 6 câu trả lời, nhãn chữ, dưới/từ 8 chuyên gia | Không |
| Lõi JS | `scoring_core_test.js` (mới) | R_NC tính tay; đủ 50% ở R nhưng thiếu ở R_NC; thiếu BB; max = min; Jenks đối chiếu vét cạn trên tập nhỏ; giá trị trùng; mẫu "chưa xác định"; xáo trộn đầu vào cho cùng kết quả | Không |
| Python | `verify.py`, `independent_check.py`, ca mới | 0, 1, 9, 10 biến cố; Fisher 3 × 2; bootstrap cụm; EPV; 20% có điểm trùng | Không |
| Đầu–cuối | `test/sim/simulation_e2e.js` | KAMET → AHP → khóa → R_NC → kiểm chứng | Không |
| SQL + RLS | `test/sql/research_protocol_test.sql` + `run_*.sh`; `run_delphi_round2_test.sh`; `run_csccn_active_test.sh` | admin được, thường và anon bị chặn; khóa chặn ghi; điểm chỉ có mẫu đột xuất không vào phân tích chính; hủy khóa thiếu lý do bị từ chối; mở kết cục khi chưa khóa bị từ chối; tiêu chí đã loại biến mất khỏi `criteria_weights`; trang chuyên gia vẫn chạy khi anon không đọc được `delphi_experts` | Có, `ROLLBACK` |
| Hồi quy | toàn bộ nhóm 1 của `CLAUDE.md` mục 5; `module5_test.js` | số nền 2025 không đổi; Module 6 không vỡ do `max = min → 0` | Nhóm 2 cần phép riêng |

Mỗi lỗi sửa kèm test fail khi gỡ bản sửa.

## 8. Triển khai, đo đạc và quay lui

| Đợt | Nội dung | Cần xong trước |
|---|---|---|
| 1 | Delphi, KAMET, I-CVI, AHP, `save_criteria_weights`, quyền `delphi_experts`, mục 4.5 | Khi mời chuyên gia thử nghiệm (sớm nhất tháng 01, chậm nhất tháng 02/2027) |
| 2 | Bộ dữ liệu, thuộc tính, R và R_NC, khóa, vùng mù | Khóa tiêu chí (trước 21/5/2027) |
| 3 | `stats_core.py`, Module 4–5, xuất đối chiếu | Kiểm chứng (giữa tháng 6/2027) |

- Mỗi đợt: test `ROLLBACK` đạt → review chéo Codex và agy → xin phép áp DB thật → áp → kiểm lại.
- Số đo cần báo: thời gian RPC với role `authenticated`; thời gian Pyodide với 2.000 lần bootstrap cụm.
- Quay lui: bảng mới bỏ được mà không ảnh hưởng dữ liệu cũ; `criteria_weights` phục hồi từ bản sao; hàm RPC và chính sách cũ chạy lại từ tệp SQL trước đó. Phiếu chuyên gia đã thu theo mã 1–3 không chuyển ngược về thang 1–5.

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 1 | Webapp chưa biết 462 mẫu nào thuộc bộ dữ liệu chính | **Đã giải quyết 25/12/2026:** tệp Excel gốc của nhóm, bảng ánh xạ nội bộ và `water_reports` khớp 462/462 mã mẫu; 462 điểm; 13 mẫu đột xuất nhận theo `loaimau_id` | Đã xong |
| 2 | ⚠ Tập mở rộng từ 01/7/2025 cần trường "loại hình giám sát" để phân tầng và loại mẫu do sự cố | Nhóm gắn `loai_hinh_gs` trong cùng danh sách | Chủ dự án |
| 3 | ⚠ Duyệt `DELETE` trên `criteria_weights` trong RPC lưu trọng số | **Đã duyệt 25/12/2026**, có sao lưu trước khi áp | Chủ dự án |
| 4 | ⚠ Module 6 theo hai lớp của đề cương | Lập SPEC-019 sau đợt 1 | Chủ dự án |
| 5 | Lược đồ `delphi_criteria`, `delphi_responses` không có trong repo, có thể có `check` chặn giá trị mới | Đọc lược đồ thật (chỉ đọc) đầu đợt 1, cập nhật spec nếu khác | Người triển khai |
| 6 | Có thể đã có phiếu Delphi/AHP từ sau ngày ghi "0 dòng" (13/12/2026) | Đếm lại trước khi áp; nếu có thì dừng và hỏi | Người triển khai |
| 7 | Chạy thử 2025 với trọng số giả cho AUC khoảng 0,53 (README) | Không suy ra kết quả đề tài; báo cáo trung thực dù kết quả yếu | Nhóm nghiên cứu |
| 9 | Kỳ xét cho BP01, BP02 (mục 4.6) | **Đã duyệt 25/12/2026:** năm 2026; đã ghi vào đề cương | Đã xong |
| 11 | XR08 thiếu lớp khu công nghiệp và bản đồ xâm nhập mặn | **Đã quyết hướng 25/12/2026:** khu công nghiệp lấy từ OpenStreetMap, phần mặn để trống nếu không có dữ liệu (mục 4.8) | Chủ dự án |
| 15 | ⚠ Cụm công nghiệp có tính là "khu công nghiệp" trong XR08 không | Không tính ở phân tích chính, vì Bảng 2.2 chỉ ghi khu công nghiệp; muốn tính thì sửa định nghĩa trước Delphi | Nhóm nghiên cứu |
| 16 | ⚠ Dưới 10 điểm không đạt thì đề cương dùng bộ mở rộng từ 01/7/2025 làm nguồn chính, nhưng các vị trí đó chưa có thuộc tính từ đơn vị cấp nước và chưa gắn loại hình giám sát | Khóa xong mới biết có cần hay không. Nếu muốn dự phòng thì xin thuộc tính cho các vị trí này cùng đợt hiện nay | Nhóm nghiên cứu |
| 17 | ⚠ `muc_dinh_vi` trống ở cả 462 điểm, trong khi đề cương chỉ nhận Mức 1 và Mức 2 | Xếp mức cho mọi điểm và loại Mức 3 **trước khi khóa** | Nhóm nghiên cứu, đơn vị cấp nước |
| 18 | Danh mục thông số nhóm A: chủ dự án gửi bảng và xác nhận 25/12/2026 | 10 thông số: coliform tổng số, E. coli, màu, mùi, pH, độ đục, asen, clo dư tự do, permanganat, amoni; lưu ở `research_datasets.thong_so_nhom_a` | Nhóm nghiên cứu |
| 12 | ⚠ XR09 thiếu ngưỡng và định nghĩa tháng mùa mưa, mùa khô | Chốt trong Delphi | Nhóm nghiên cứu |
| 13 | 3 điểm ngoài ranh giới (NK26-242, 389, 408) | **Đã xong 25/12/2026:** nhóm cung cấp tọa độ mới, đã cập nhật `water_reports` | Đã xong |
| 14 | ⚠ Mức định vị (Bảng 2.6): đối chiếu ngoại tuyến với bản đồ công khai chỉ xác nhận được một phần; 81 điểm có dấu hiệu lệch, còn 44 sau khi nhóm sửa trên trang tính (25/12/2026, đã ghi vào CSDL). Trang tính ghi "Mức 1" cho cả 462 điểm nhưng chưa có căn cứ từng điểm | Đơn vị cấp nước xác nhận trên trang `Data_2026`; chưa xác nhận thì không ghi Mức 1. `muc_dinh_vi` để `null` khi nạp cho tới khi có căn cứ | Nhóm nghiên cứu, đơn vị cấp nước |
| 10 | ⚠ 4 điểm `NCC, ON` cùng khu: hai cặp trùng tọa độ (NK26-005 và 010, NK26-006 và 009) | Đơn vị xác nhận ở cột xác nhận vị trí; chưa gộp | Nhóm nghiên cứu |
| 8 | Dữ liệu thuộc tính 2026 chưa có đủ | Đợt 2 chạy được với `null`; giao diện báo tỷ lệ có dữ liệu | Nhóm nghiên cứu |

## 10. Tiêu chí hoàn thành
- [ ] Spec (hoặc từng đợt) được duyệt trước khi viết mã
- [ ] Ba mục tiêu ở mục 1 đạt, có số đo
- [ ] Test lõi, giao diện, Python và SQL (`ROLLBACK`) đạt, ghi số đạt/lỗi
- [ ] RLS: kiểm admin / thường / anon
- [ ] Review chéo xong; từng phát hiện đã kiểm chứng
- [ ] `?v=` đã tăng; `README.md` đã cập nhật
- [ ] `specs/00`, `01`, `02` cập nhật cùng đợt
- [ ] Dữ liệu test trên DB thật đã dọn sạch (đếm dòng trước/sau)
- [ ] Mục 11 đã điền

## 11. Trạng thái triển khai

### Đợt 1 (25/12/2026) — xong mã, test; đã áp lên DB thật 25/12/2026
**Đã làm:** quy tắc Bảng 1.3, I-CVI, S-CVI/Ave, dự trữ, tối đa 7 tiêu chí/nhóm; tổng hợp AHP chỉ gồm chuyên gia hợp lệ, ngưỡng 8 người; RI(11); `save_criteria_weights`; đóng đọc công khai `delphi_experts`; `kha_nang_do` 1–3 ở SQL, CSV, `delphi.html`; 6 lỗi mục 4.5; nhãn "Hậu quả".

**Khác với thiết kế ban đầu:**
- Migration đợt 1 là `sql/delphi_ahp_de_cuong_20261225.sql` (phần khóa phiên bản để đợt 2, nên `save_criteria_weights` chưa kiểm bản khóa).
- RPC nhận thêm số phiếu và thời điểm phiếu mới nhất: từ chối lưu khi có phiếu AHP đổi sau lúc tổng hợp (Codex phát hiện).
- Lõi `ahp-core.js` trước đây cũng thiếu RI(11), không chỉ trigger SQL.
- Thêm nút **Xuất đối chiếu** và `tools/doi_chieu_2_nguoi.py` cho Delphi và AHP: sổ công thức Excel cho người 1, so với kết quả của người 2, xuất bảng và biên bản. Điểm nguy cơ, AUC thuộc đợt 2, 3.

**Kiểm thử:** 16 tệp test JS, `simulation_e2e.js`, `delphi_csv_test.py`, `delphi_real_headers_test.py`, `diff stats_core.py` đều đạt. `doi_chieu_2_nguoi_test.py`: Excel thật khớp công cụ web ở 187/187 chỉ số trên dữ liệu tổng hợp. SQL `ROLLBACK`: `run_delphi_ahp_de_cuong_test.sh` (áp hai lần), `delphi_round2_test.sql`, `run_csccn_active_test.sh` (24/24) đều đạt; DB thật không đổi sau test. Gỡ từng quy tắc (6 đột biến) đều làm `kamet_rules_test.js` fail.

**Toàn quy trình (25/12/2026):** `node test/sim/quy_trinh_db_rollback.js` áp 3 migration và đi từ CSV 10 phiếu giả đến kiểm chứng thống kê trên Supabase thật trong một giao dịch `ROLLBACK`: đạt; dấu vết 9 bảng, cột, ràng buộc, chính sách, hàm trước và sau giống hệt.

**Review chéo:** Codex 4 phát hiện, sửa 3 (phiếu đổi khi đang lưu, tập hội đồng, thứ tự xét dưới 6 câu trả lời); bỏ 1 (CR ở `pipeline-core.js`) vì `trg_validate_ahp` từ chối CR > 0,10 khi nộp. agy 5 phát hiện, sửa 1 (thoát HTML ở cảnh báo AHP); bỏ ma trận sai dạng (trigger đã chặn), 3 mục mức thấp không tái hiện được với dữ liệu qua RPC và `check` hiện có.

**Đã triển khai:** sao lưu rồi áp 3 tệp SQL; 8 trọng số cũ còn nguyên; Google Form vòng 1 đã sửa và đối chiếu đúng cấu trúc.

**Còn mở:** Chưa thử giao diện admin bằng trình duyệt với phiếu thật vì DB chưa có phiếu.

### Đợt 2 (25/12/2026) — xong mã, test; đã áp lên DB thật 25/12/2026
**Đã triển khai:** một giao dịch gồm cập nhật tọa độ 129 điểm trong `water_reports` (sao lưu giá trị cũ; mọi cột khác không đổi, so bằng mã băm), migration, nạp 462 điểm và 462 mẫu (449 định kỳ, 13 đột xuất). Chưa nạp khóa kênh, nên chưa có đồng bộ nào chạy.

**Đã làm:** `sql/research_protocol_20261225.sql` (bộ dữ liệu, điểm, mẫu, khóa, kênh đồng bộ, chặn ghi khi khóa); `scoring-core.js` (`chamBoDuLieu`: R, R_NC, tiêu chí bắt buộc theo 70%, Jenks, tertile, chồng lấn, ước lượng coi là thiếu; `max = min → 0`); khối "Bộ dữ liệu nghiên cứu 2026" trong Module 3; `tools/appscript_thuoc_tinh_2026.gs`; đề cương thêm định nghĩa kỳ xét, quy tắc 462 điểm và cách ghi nguồn trên bảng điện tử.

**Khác với thiết kế ban đầu:**
- Hàm khóa, hủy khóa, tính tiêu chí là `security definer` và bảng chỉ cấp quyền đọc: admin cũng không ghi thẳng được, mọi thay đổi đi qua hàm.
- `research_points` không có cột `muc_dinh_vi`: chưa có dữ liệu mức định vị, sẽ thêm khi đơn vị xác nhận.
- Luồng 2025 (tứ phân vị, `monitoring_points`) giữ nguyên, ghi rõ là thực trạng.
- `research_open_outcome` chuyển sang đợt 3 cùng Module 4.
- Hồ sơ vùng mù lưới 500 m chưa làm: chưa chọn vùng thử nghiệm và chưa có dữ liệu ô có dân cư.

**Kiểm thử:** `scoring_core_test.js` (tính tay, Jenks đối chiếu vét cạn 200 bộ), `appscript_thuoc_tinh_test.js`, `nghien_cuu_ui_smoke_test.js`, `test/sql/run_research_protocol_test.sh` (`ROLLBACK`). Nạp thử 462 điểm thật trong giao dịch `ROLLBACK`: đúng 462/449/13/462, tọa độ trùng gốc, tính tiêu chí 0,8 giây. Trọn chu trình trên 462 điểm với thuộc tính giả (đồng bộ, tính, chấm, khóa) và `quy_trinh_db_rollback.js` có kèm migration này đều đạt trong `ROLLBACK`. Sửa kèm: `sampling_plan_test.sql` dùng năm 2090 vì năm 2027 đã có định mức thật, và script chạy nay báo lỗi đúng mã thoát.

**Review chéo:** Codex 6, agy 2; sửa 7, sửa một phần 1; vòng 2 Codex 5: sửa 2, bỏ 3 (máy chủ kiểm tính nhất quán của kết quả chấm thay vì tính lại, để công thức chỉ ở một nơi theo INV-02).

**Mục 4.7 (25/12/2026):** bảng `research_toado_de_xuat`, ba hàm `research_toado_nhan`, `research_toado_cho`, `research_toado_duyet`, nút **Duyệt tọa độ**, script gửi tọa độ sau mỗi lần đồng bộ. Khác thiết kế:
- Thêm `research_toado_cho` để giao diện lấy địa chỉ mà không đọc `water_reports`.
- Thêm cột `can_tinh_lai`: điểm mới nạp hoặc vừa đổi tọa độ thì không chấm, không khóa được cho tới khi tính lại tiêu chí từ bản đồ.
- Xếp `muc_dinh_vi` cho điểm không đổi tọa độ: đã bổ sung ở mục 4.10.
- Tọa độ nhóm đã sửa trước khi nạp được ghi thẳng một đợt (có sao lưu), nên lần nạp đầu không tạo đề xuất.

Diễn tập trên 462 điểm thật (`ROLLBACK`): nhận 0,3 giây, duyệt cả 462 điểm 0,2 giây; cột khác của `water_reports` không đổi.

Review chéo mục 4.7: Codex 5, agy 2; sửa 4 (khóa dòng mẫu trước khi kiểm, phải đổi đủ mọi mẫu của điểm, xác nhận đổi thì thành đề xuất mới, thiếu lớp trường học thì báo lỗi thay vì HQ02 = 0). Bỏ 3: so mốc thời gian dạng chuỗi (PostgREST trả cùng định dạng nên thứ tự đúng), máy chủ không tính lại điểm (đã quyết, INV-02), khóa kênh trong thân yêu cầu (cùng thiết kế SPEC-019). Vòng 2 Codex 5: sửa 1 (không khóa bộ rỗng), bỏ 4 (ba góp ý cùng nhóm "máy chủ không tính lại"; sai số so khớp 0,00001 độ là chủ ý).

### Đợt 3
**Đã làm và đã áp DB thật (25/12/2026), 287 vùng ranh ở trạng thái chờ rà:** `sql/research_validation_20261225.sql`; `scoring-core.js` (`chuanBiDiem`, `phuongAnDoNhay`); `run_research_validation` ở hai bản `stats_core.py`; hai nút **Rà lớp ranh XR08**, **Mở kết quả và kiểm chứng**; đề cương đã sửa dòng XR08 Bảng 2.2.

**Lớp ranh:** lấy từ gói Việt Nam của Geofabrik vì máy chủ Overpass quá tải: 67 khu công nghiệp, 11 bãi chôn lấp, 209 nghĩa trang trong phạm vi TP.HCM cộng 1.000 m. Diễn tập trên 462 điểm (`ROLLBACK`): XR08 có 70, 95, 156 điểm ở 250, 500, 1.000 m, trùng với tính độc lập bằng Python; HQ02, BP01 không đổi (80, 12); tính lại 1,1 giây.

**Khác thiết kế:**
- Mở kết cục đòi mọi điểm đã xếp mức định vị và nhận mã bản khóa mà người dùng vừa xác nhận. Điểm Mức 3 bị loại khi phân tích nhưng vẫn góp vào giá trị nhỏ nhất, lớn nhất và ngưỡng Jenks đã khóa.
- Xếp mức định vị cho điểm giữ nguyên tọa độ: mục 4.10.
- Hàm trả thêm `khong_dat_nhom_a`: kết cục chỉ từ mẫu đủ nhóm A.
- Còn vùng chờ rà thì XR08 trống, không chỉ khi thiếu lớp khu công nghiệp.
- Hồi quy và phân tích phụ dùng tiêu chí của R_NC (KN, HQ).

**Review chéo:** vòng 1 Codex 9, agy 2; vòng 2 Codex 8, agy 1. Sửa toàn bộ của Codex và phần bọc ô CSV của agy. Bỏ góp ý ghi `analysis_runs` qua RPC: chính sách đã chỉ cho admin ghi, admin là người tin cậy (mục 6). Phát hiện kèm: `run_full_validation` (2025) dùng `Table` mặc định, tự cộng 0,5 vào bảng có ô 0 ở kiểm định xu hướng; chưa sửa vì làm đổi hàm nền, cần duyệt riêng.

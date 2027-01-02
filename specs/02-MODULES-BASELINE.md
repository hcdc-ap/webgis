# 02 — Đặc tả hiện trạng Module 1–5 (chuẩn chống hồi quy)

Trạng thái: **đặc tả hiện trạng**, lập ngày 2026-12-13 từ mã nguồn, `HUONG_DAN_NGHIEN_CUU.md` và số đo DB thật. Mô tả những gì hệ thống **đang làm**, không phải những gì nên làm. Mọi thay đổi hành vi ở các module này phải qua spec và cập nhật tài liệu này cùng đợt. Đề xuất phương pháp (ví dụ 2 vòng Delphi, công thức Qqi) nêu ở tài liệu đề cương chỉ được coi là hiện trạng khi **đã có trong mã**; mục nào ghi "theo mã" nghĩa là đã đọc mã.

Module 6 (đề xuất kế hoạch lấy mẫu) có spec riêng: `SPEC-006-de-xuat-lay-mau.md`.

## 0. Số liệu nền (mốc chống hồi quy)

| Đại lượng | Giá trị hiện tại | Nguồn kiểm |
|---|---|---|
| Mẫu ngoại kiểm 2025 đã duyệt (`water_reports`, `status='approved'`) | **2.515** (359 không đạt) | `module5_test.js`, truy vấn DB |
| Điểm giám sát 2025 (gộp theo tọa độ làm tròn 5 chữ số) | **1.330** (296 không đạt) | `monitoring_points`, `point_attributes` (1.330 `point_code` khác nhau) |
| `vi_tri_mang` của 1.330 điểm | Đầu 130 · Giữa 1.019 · Cuối 181 | `point_attributes` |
| Tiêu chí Delphi | 16 (KN01–KN11, HQ01–HQ03, DBP01–DBP02) | `delphi_criteria`; trạng thái hiện có `giu_lai`, `ung_vien` |
| Chuyên gia | 10 (CG01–CG10) | `delphi_experts` |
| `criteria_weights` | 8 tiêu chí (KN01, KN02, KN06, KN07, KN08, HQ01, HQ02, DBP01), tổng = 1,0000 | DB |
| `delphi_responses`, `ahp_submissions`, `analysis_runs` | 0 dòng (chưa thu phiếu thật, chưa chạy Module 3/4 chính thức) | DB |
| Phường/xã | 168 (`hcm_ward_stats`) | DB |
| Mẫu 2024 / 2026 | 594 đã duyệt / 4.713 đã duyệt (đếm ngày 2027-01-01) | DB |

Con số N = 1.297 trong đề cương khác 1.330 của dữ liệu và **chưa được thống nhất**; không sửa mã để khớp con số nào (INV-06). Nếu `module5_test.js` thất bại vì số liệu đổi có chủ đích, cập nhật test và bảng này trong cùng spec.

## 1. Module 1 — KAMET (duyệt tiêu chí bằng Delphi)

**Vị trí mã:** `app.js` (khối "MODULE 1", chỉ hiển thị), `ahp-core.js` (`phanTichDelphi`, `kametDecision`, `quyetDinhTieuChi`, `NGUONG`, `DU_TRU_KY_NAY`), `delphi-import-core.js`, `delphi.html/js`, `pipeline-core.js/pipeline.js`; SQL: `sql/kamet_rls.sql`, `sql/delphi_experts_cg06_cg10_20261212.sql`, `sql/delphi_round2_20261212.sql`.

**Đầu vào:** `delphi_responses` (`can_thiet` cho KAMET, `phu_hop` cho I-CVI, `kha_thi`, `kha_nang_do` 1–3; theo mã chuyên gia + tiêu chí + vòng); danh mục `delphi_criteria`.

**Phép tính (theo mã), từng tiêu chí:**
- Mdqi = trung vị; Mqi = trung bình; Qqi = (Q3 − Q1)/2 với tứ phân vị nội suy tuyến tính (`percentileLinear`); Vqi = **% chuyên gia đổi điểm** giữa vòng 1 và vòng 2 (ghép theo mã chuyên gia; chỉ tính được khi đã có vòng 2). Dùng vòng **mới nhất hiện có** để tính Mdqi/Mqi/Qqi.
- Quy tắc cố định theo Bảng 1.3 và mục 2.4.2 đề cương sau rà soát (SPEC-018), xét theo thứ tự; bảng đầy đủ ở `HUONG_DAN_NGHIEN_CUU.md` Bước 1:
  dưới 6 câu trả lời vòng 2 → `du_tru`; chưa có Vqi → `vong_sau` (vòng 1 luôn vào đây); Qqi > 0,5 → `khong_dong_thuan`; Mqi < 3,5 → `loai`; Vqi ≥ 15% và có từ 2 chuyên gia đổi từ 2 mức trở lên theo hướng rời xa trung vị vòng 2 (`so_roi_xa`) → `khong_dong_thuan`; I-CVI làm tròn 2 chữ số < 0,78 → `loai`; khả thi < 3,5 hoặc trên 50% "chưa có dữ liệu" → `du_tru`; còn lại `giu_lai`. `KN09` (XR09) sau vòng 2 luôn `du_tru` (SPEC-036). Giới hạn 7 tiêu chí mỗi nhóm không còn ở bước này, chuyển sang bước chốt danh sách AHP (SPEC-036 giai đoạn B).

**Đầu ra:** `delphi_criteria.{mqi, mdqi, qqi, vqi, doi_toi_da, icvi, mqi_kha_thi, ty_le_chua_co_dl, trang_thai}` ghi khi admin bấm **CHỐT KẾT QUẢ VÀO delphi_criteria** (có xác nhận), qua RPC `commit_kamet`: ghi đủ hoặc không ghi gì, từ chối nếu phiếu đã đổi (SPEC-025).

**Bất biến:**
- Mọi ngưỡng **không chỉnh tay**, chỉ ở `NGUONG` của `ahp-core.js`.
- Chỉ **2 vòng** Delphi. Sau vòng 2 còn `vong_sau` (không ghép được mã chuyên gia) thì bảng điều phối **dừng**, yêu cầu kiểm tra mã; hệ thống không tự đóng.
- Bảng điều phối chuyển vòng 2 sang chờ admin duyệt khi **mọi** tiêu chí vòng 2 có ít nhất 6 câu trả lời của hội đồng (`NGUONG.toiThieuTraLoi`) hoặc đã đủ phiếu; không tự chốt (SPEC-025).
- Phiếu vòng 2 **không chọn sẵn** ô nào; điểm vòng 1 của chuyên gia và thống kê nhóm (cả ba phương diện) chỉ hiện dạng chữ.
- Chỉ các tiêu chí `giu_lai` được đưa sang AHP, và AHP **chưa mở** (không gửi thư, `ahp_context`/`ahp_submit` từ chối) khi bộ dữ liệu `chinh` chưa chốt danh sách AHP, hoặc danh sách đã chốt khác các tiêu chí đang `giu_lai` (SPEC-036).
- **Chốt danh sách AHP** (`ScoringCore.chonTieuChi`, không nhận kết cục), thứ tự cố định: bỏ điểm Mức 3 và giếng khoan tự khai thác; bỏ tiêu chí cùng một giá trị; BB giữ khi ≥ 70% chung và ≥ 50% ở mỗi khu vực, không thì thành TC; TC < 50% vào dự trữ; chồng lấn |Spearman| ≥ 0,8 giữ tiêu chí hơn theo Mqi, I-CVI, tỷ lệ dữ liệu, mã; tối đa 7 mỗi nhóm.
- Nhóm cấp nước không quá 1/3 hội đồng: bảng link chuyên gia cảnh báo, không chặn.
- Thu vòng 1 tự động (SPEC-019): Google Form → Apps Script (cùng lõi `delphi-import-core.js`) → RPC `delphi_form_submit`; đóng khi chốt KAMET lần đầu. Mở bảng điều phối tự chạy chấm điểm và kiểm chứng, **không bao giờ tự chốt** KAMET hay trọng số.
- Dự phòng, nhập CSV vòng 1: kiểm toàn bộ trước, **có lỗi thì không ghi gì**; chỉ lưu mã chuyên gia và điểm (bỏ họ tên, đơn vị). Nhập lại CSV sau khi KAMET đã chốt có tác dụng phụ lên trạng thái tiêu chí (chi tiết ở `HUONG_DAN_NGHIEN_CUU.md`, Bước 1); đọc kỹ trước khi sửa luồng nhập.
- Link vòng 2 và AHP chỉ mở khi đúng mã bí mật **và** `active = true` (RPC `DEFINER`).

**Test chống hồi quy:** `node test/kamet_rules_test.js` (từng dòng Bảng 1.3), `node test/delphi_ui_smoke_test.js`, `node test/pipeline_core_test.js`, `node test/delphi_import_core_test.js`, `python test/delphi_csv_test.py`, SQL `bash test/sql/run_delphi_round2_test.sh`. (`test/kamet_test.js` đang hỏng, xem INV mục E.)

## 2. Module 2 — AHP (trọng số)

**Vị trí mã:** `ahp-core.js` (lõi), `ahp.html/ahp.js` (trang chuyên gia), `app.js` (khối "MODULE 2", hiển thị); lõi tổng hợp `tongHopAhp`; SQL: `sql/ahp_schema.sql`, `sql/ahp_server_validation_20261211.sql`, `sql/ahp_token_20261212.sql`, `sql/delphi_ahp_de_cuong_20261225.sql`.

**Đầu vào:** `ahp_submissions` (ma trận so sánh cặp của từng chuyên gia, **qua RPC `ahp_submit` kèm mã bí mật**); tiêu chí `giu_lai`.

**Phép tính (theo mã):**
- Thang Saaty 1–9 (giá trị âm trong giao diện nghĩa là vế sau lớn hơn); bảng **Random Index** một nơi (`ahp-core.js`, `getRI`; RI(1)=RI(2)=0, RI(3)=0,58, RI(4)=0,90, RI(5)=1,12... RI(11)=1,51); CI = (λmax − n)/(n − 1); **CR = CI/RI**.
- Bốn ma trận: **GROUP** (giữa nhóm KN/HQ/DBP), **KN**, **HQ**, **DBP** (trong nhóm). Chỉ một nhóm → bỏ ma trận GROUP; nhóm một tiêu chí → hệ số 1.
- Chỉ gộp chuyên gia hợp lệ: đã trả lời **đủ hai vòng** Delphi, đủ mọi ma trận đúng bộ tiêu chí hiện tại, **lần nộp cuối** của từng ma trận CR ≤ 0,10. Dưới 8 người hợp lệ thì gắn nhãn **sơ bộ**. Bảng tổng hợp kèm số chuyên gia phải xem lại, trọng số khi bỏ nhóm cấp nước và trọng số bằng nhau (chỉ để so sánh, không lưu).
- Tổng hợp nhiều chuyên gia: **trung bình nhân từng ô**, rồi tính lại trọng số và CR tổng hợp.
- Trọng số toàn cục = trọng số nhóm × trọng số cục bộ (`computeGlobalWeights`).

**Bất biến:**
- Chuyên gia nộp lần 1 dù CR thế nào; trang chỉ báo CR và cặp mâu thuẫn nhất **sau khi** nộp, không bao giờ hiện trọng số. Chỉ ma trận CR > 0,10 được nộp lại, **đúng một lần**. Admin kiểm lại **CR tổng hợp ≤ 0,10** ở mọi ma trận.
- Lần 2 là dòng riêng (`lan_nop = 2`), không ghi đè lần 1; máy chủ từ chối lần thứ ba.
- Kiểm phía server (trigger `trg_validate_ahp`): ma trận vuông, đường chéo = 1, a_ij·a_ji = 1, giá trị ∈ [1/9, 9].
- **Lưu trọng số qua RPC `save_criteria_weights`** (một giao dịch): xóa trọng số của tiêu chí không còn giữ rồi ghi bộ mới; từ chối nếu bộ khác `giu_lai`, tổng lệch quá 0,001, hoặc phiếu AHP đã đổi sau khi tổng hợp.
- Tên mã tiêu chí khớp `ScoringCore.CRITERIA_MAP`.

**Test chống hồi quy:** `node test/ahp_test.js` (khớp ví dụ Bảng 2.3–2.4 đề cương), `node test/kamet_rules_test.js`, `python test/doi_chieu_2_nguoi_test.py`, `bash test/sql/run_delphi_ahp_de_cuong_test.sh`, SQL `test/sql/ahp_token_test_body.sql`.

## 3. Module 3 — Gộp mẫu → điểm và chấm điểm nguy cơ R

**Vị trí mã:** `scoring-core.js` (lõi, **nguồn duy nhất** của công thức R), `app.js` (khối "MODULE 3", hằng `MIN_CRITERIA_COVERAGE`); SQL: `sql/scoring_schema.sql`, các tệp `sql/point_attributes_*_20261211.sql`, `sql/sync_*_20261211.sql`.

**Bước 1 — Gộp mẫu → điểm:**
- Đầu vào: mẫu `approved` năm nghiên cứu có tọa độ. Điểm = nhóm theo **tọa độ làm tròn 5 chữ số** (`point_code = "lat_lng"`, `ScoringCore.makePointCode`).
- Điểm `khong_dat = 1` nếu **có ít nhất một mẫu không đạt** (`hl_vs = 'K'`). Ghi `monitoring_points` (hiện 1.330 từ 2.515 mẫu). Ghi lại cả hai số.

**Bước 2 — Chấm R:**
- Đầu vào: `criteria_weights` (thiếu thì cảnh báo "hoàn tất Module 2 trước") và `point_attributes`.
- Chuẩn hóa về [0, 1] theo `CRITERIA_MAP`:
  - nhị phân → 0/1 (`binary`); KN08 = `gan_o_nhiem` **hoặc** `xam_nhap_man` (`binary_or`; thiếu một thành phần chưa biết và thành phần kia không phải true → thiếu);
  - thứ hạng: `vi_tri_mang` Đầu = 0, Giữa = 0,5, Cuối = 1 (KN01);
  - liên tục (KN03, KN04, HQ01, HQ03, DBP02): **min–max thuần** theo tập điểm (không winsorize); nếu max = min → 0 (đề cương mục 2.5.2).
- **R = Σ (trọng số chuẩn hóa lại × giá trị chuẩn hóa)**: trọng số của các tiêu chí **có dữ liệu** được chia lại cho tổng bằng 1; độ phủ = tổng trọng số gốc của tiêu chí có dữ liệu / tổng trọng số gốc. Thiếu dữ liệu giữ `null` (không gán 0).
- **Độ phủ tối thiểu 50% trọng số** (`MIN_CRITERIA_COVERAGE = 0,5`, đề cương): dưới mức này điểm bị loại khỏi xếp hạng, `diem_r/xep_hang/nhom_uu_tien = NULL`.
- Xếp hạng R giảm dần, bằng nhau thì `point_code` tăng dần (từ SPEC-025; checksum các lần chấm trước đó có thể khác do hạng của điểm bằng R); **4 nhóm ưu tiên theo tứ phân vị**: Ưu tiên cao (R ≥ Q3), Trung bình–cao, Trung bình, Thấp (R < Q1).
- **Bộ dữ liệu 2026 (SPEC-018 đợt 2, `ScoringCore.chamBoDuLieu`):** R trên ba nhóm, R_NC trên KN và HQ với trọng số chuẩn hóa lại; mỗi điểm số tự xét độ phủ ≥ 50% và tiêu chí bắt buộc trong phạm vi của nó. Tiêu chí bắt buộc chỉ giữ khi ≥ 70% điểm có dữ liệu; giá trị ước lượng coi là thiếu. R_NC chia 3 nhóm bằng Jenks, đối chiếu tertile. Kỳ xét là năm 2026; BP01, BP02 dùng vị trí ngoại kiểm 2025. XR08 tính khi mọi vùng ở `research_lop_nguon` đã rà; cả bộ không có dữ liệu mặn thì chỉ xét nguồn ô nhiễm (`xr08_khong_xet_man`). XR09 để trống tới khi có ngưỡng. Kiểm chứng 2026 (đợt 3): `run_research_validation`, tách khỏi `run_full_validation` để số nền 2025 không đổi. Điểm mới nạp hoặc vừa đổi tọa độ (`can_tinh_lai`) phải tính lại tiêu chí từ bản đồ mới chấm và khóa được. 4 nhóm tứ phân vị ở trên chỉ dùng cho thực trạng 2025. **SPEC-021:** ngưỡng ở `ScoringCore.NGUONG_DE_CUONG` (XR02 10 m, XR08 500 m, HQ02 300 m); XR07 dùng tỷ lệ hộ khi từ 70% số điểm có tỷ lệ, nếu không thì Có/Không cho mọi điểm; độ nhạy thêm XR02 20 m và phương án bỏ XR10, XR11, HQ03.
- **Bộ 2026 theo SPEC-036 C:** điểm Mức 3 và giếng khoan tự khai thác (`NGHD`) không tham gia min–max, Jenks, xếp hạng. Tiêu chí bắt buộc cần ≥ 70% điểm có dữ liệu chung **và** ≥ 50% ở từng khu vực (701, 711, 717). Tiêu chí cùng một giá trị ở mọi điểm bị bỏ cùng trọng số. Xuất thêm `r_thap`, `r_cao` (gán 0 hoặc 1 cho phần thiếu).
- Ghi `monitoring_points` (`diem_r`, `xep_hang`, `nhom_uu_tien`) và **một dòng bằng chứng `analysis_runs`** kèm checksum SHA-256 (điểm, trọng số, tham số chuẩn hóa, ngưỡng độ phủ); `ket_qua_kiem_dinh.normalization_params` lưu tham số chuẩn hóa.
- Điều kiện chuyển bước: **≥ 10 điểm có `diem_r`**.

**Quy ước dữ liệu thuộc tính (2025):** HQ01, HQ02, KN08 (một phần), DBP01, DBP02 do hệ thống tính bằng PostGIS (`sql/point_attributes_hq_dbp_20261211.sql`); `vi_tri_mang` do đơn vị cấp nước cung cấp; `do_tin_cay_toa_do` ghi mức tin cậy tọa độ: `goc` 1.207 · `cao` 20 · `trung_binh` 26 · `thap` 70 · `khong_tim_thay` 7. Thứ tự nạp lại: `sync_point_attributes_20261211.sql` (**xóa rồi nạp lại**) → `..._toa_do_tin_cay_...` → `..._hq_dbp_...`. DBP01 = chưa từng có mẫu **trước năm nghiên cứu** tại đúng `point_code` (nhị phân, không phải kết quả IDW). `water_age_gio` gần như NULL (1.327/1.330), không dùng để phân loại.

**Phụ trợ — dò vùng mù (IDW / Kriging):** `idw-core.js`, `kriging-core.js`, giao diện `idw-blind.js`. Chỉ đọc; **không tham gia R**, không ghi `monitoring_points`.
- IDW: mặc định p = 2, k = 12, ô lưới 1 km, ngưỡng mù D = 1.000 m, mật độ dân tối thiểu 1.000 người/km² (từ `hcm_ward_stats`), nhóm ưu tiên ô mù: R̂ ≥ Q3. Ô mù = cách điểm giám sát gần nhất > D **và** có dân.
- Kiểm chứng leave-one-out (RMSE, MAE, **skill = 1 − RMSE/RMSE_nền**); **skill ≤ 0,1 thì không xếp ô mù ưu tiên**, chỉ báo vùng mù theo khoảng cách.
- Kriging thường: gộp điểm trùng (~1 m), semivariogram thực nghiệm, khớp mô hình cầu/mũ (nugget, sill riêng, range; chọn SSE có trọng số nhỏ nhất), kriging cục bộ k = 16.
- "Lưu bằng chứng" ghi `analysis_runs` với `mo_ta` bắt đầu bằng "Phụ trợ - ".

**Test chống hồi quy:** `node test/review_fixes_test.js` (độ phủ, KN01/KN08, làm tròn tọa độ), `node test/idw_core_test.js`, `node test/kriging_core_test.js`; chạm DB: `node test/scoring_test.js` (xem CLAUDE.md mục 5, nhóm 2).

## 4. Module 4 — Kiểm chứng thống kê (Pyodide)

**Vị trí mã:** `stats-worker.js` (Web Worker nạp Pyodide, phiên bản ghim), `stats_core.py` (+ bản đối chiếu `stats_service/stats_core.py`, **phải giống hệt**, INV-10), `app.js` (khối "MODULE 4", `saveValidationAnalysisRun`), `stats_service/` (FastAPI, `verify.py`, `independent_check.py`, `verify_dataset.csv`, `VERIFICATION.md`).

**Chạy:** ngay trong trình duyệt (Python/WASM), lần đầu tải ~60 MB; cần **≥ 10 điểm** có R. Dữ liệu gửi vào lõi đã **ẩn danh**: đạt/không đạt, R, nhóm ưu tiên, giá trị tiêu chí, `n_mau`, mã phường/xã làm cụm (`cluster`), `do_tin_cay_toa_do`; **không** có định danh, tọa độ.

**Đầu ra (`run_full_validation`):**

| Nhóm | Nội dung |
|---|---|
| So sánh nhóm | χ² hoặc Fisher; xu hướng Cochran–Armitage theo nhóm ưu tiên |
| Logistic đơn biến | OR của R với `khong_dat`, KTC 95% |
| Logistic đa biến | OR từng tiêu chí, VIF (hằng số tường minh), cảnh báo separation; p hiệu chỉnh **Holm** |
| ROC–AUC | AUC (KTC bootstrap), điểm cắt **Youden**, độ nhạy/đặc hiệu, ma trận nhầm lẫn, Mann–Whitney |
| Độ nhạy | kiểm chứng chéo 5-fold Youden; loại điểm tọa độ ước lượng (`thap`, `khong_tim_thay`); bootstrap AUC theo cụm phường/xã (mặc định 2.000 lần); hồi quy R có kiểm soát |

**Kiểm chứng 2026 (`run_research_validation`, SPEC-026):** xu hướng Cochran–Armitage dùng phương sai chia N; Mann–Whitney không hiệu chỉnh liên tục, từ 200 điểm trở xuống dùng p chính xác (quy ước `nptrend`, `ranksum` của Stata). `run_full_validation` (2025) giữ công thức cũ. `stata-core.js` trình bày theo bố cục Stata, không tính thống kê; mọi hình phải có dòng "Nguồn: HCDC-Sentinel" vì số không do Stata chạy ra. SPEC-036 C: dưới 20 điểm không đạt dùng p chính xác cho xu hướng và Mann–Whitney; kết luận theo cả khoảng bootstrap cụm và khoảng Hanley–McNeil (`khong_ket_luan` khi dưới 10 điểm không đạt, `co_tin_hieu`, `nguoc_chieu`, `chua_xac_dinh`); dưới 5 điểm không đạt không tính khoảng tin cậy. `tools/kiem_chung_2026.do` là tệp tính lại bằng Stata, chưa chạy thử. Đối chiếu bằng Excel: `tools/doi_chieu_2_nguoi.py`, `tools/doi_chieu_2026.py`. Test: `test/stata_core_test.js`, `test/doi_chieu_2026_test.py`, `test/sim/nghien_cuu_2026_db_rollback.js`.

**Bất biến:**
- Kết quả đã được **đối chiếu độc lập**: bộ `verify_dataset.csv` (300 điểm, OR thật ≈ 54,6) phải còn khớp sau mọi thay đổi `stats_core.py` (`python stats_service/verify.py && python stats_service/independent_check.py`).
- Mỗi lần chạy **tự lưu bằng chứng** vào `analysis_runs` (N, checksum, thời gian, ngưỡng Youden ở `ket_qua_kiem_dinh.roc_auc.youden.threshold`).
- **Không** công bố con số AUC mẫu trong đề cương (ví dụ 0,83 của 10 điểm minh họa) như kết quả; chỉ kết quả chạy thật.
- Phiên bản Pyodide và gói (numpy, pandas, scipy, statsmodels, scikit-learn) được ghim; đổi phải kiểm lại (INV-10).

**Test chống hồi quy:** `diff stats_core.py stats_service/stats_core.py`; `python stats_service/verify.py`; `node test/sim/simulation_e2e.js` (giả lập KAMET → AHP → R → kiểm chứng, có kiểm tra đột biến mã; cần Python + sklearn/statsmodels); chạm DB: `node test/validation_test.js`.

## 5. Module 5 — Kết quả nghiên cứu (modal "KẾT QUẢ NGHIÊN CỨU")

**Vị trí mã:** `app.js` (khối "MODULE 5"), `index.html` (modal), `test/module5_test.js`, `test/tab1_fail_count_test.js`.

| Tab | Đơn vị phân tích | Nội dung | Xuất |
|---|---|---|---|
| Tab 1 — Thực trạng, Nghiên cứu 2026 (mở sẵn; SPEC-027) | **mẫu, điểm, phường/xã** (462 mẫu, trừ định vị Mức 3) | Bảng 3.1–3.5, Sơ đồ 3.1 từ `mota-core.js`; phần có kết quả chỉ gọi khi đã mở kết quả ở Chấm điểm nguy cơ | CSV |
| Tab 1 — Thực trạng, Bộ nền 2025 | **mẫu** (n = 2.515) | Thống kê **mô tả** (đếm, tỷ lệ theo nhóm thông số, khu vực, loại mẫu); không suy luận thống kê | CSV |
| Tab 2 — Bộ tiêu chí & trọng số | **tiêu chí** | KAMET và trọng số AHP đọc trực tiếp từ DB; CR và số chuyên gia hợp lệ từ `tongHopAhp` như Module 2; trọng số chưa đủ căn cứ mang nhãn "số tạm" (`lyDoTrongSoTam`, SPEC-028) | CSV |
| Tab 3 — Kiểm chứng & bản đồ ưu tiên | **điểm** (N = 1.330 trước khi loại điểm thiếu độ phủ) | Kết quả Module 4 + bản đồ nhóm ưu tiên | CSV, PDF |

**Bất biến:**
- **Không trộn đơn vị phân tích:** tỷ lệ không đạt ở Tab 1 (theo mẫu, 359/2.515) khác Tab 3 (theo điểm, 296/1.330), vì một điểm "không đạt" nếu có ≥ 1 mẫu không đạt.
- Nút Module 3/4/5 và các bảng nghiên cứu chỉ admin (RLS là lớp chặn thật).

**Test chống hồi quy:** `node test/tab1_fail_count_test.js`; chạm DB (chỉ đọc): `node test/module5_test.js` — kỳ vọng 2.515 mẫu, 1.330 điểm, 296 điểm không đạt, và yêu cầu DB ở trạng thái gốc (**chưa có `analysis_runs`/phiếu AHP**: sau khi chạy Module 3/4 thật, cập nhật test này trong cùng spec).

## 6. Bản đồ phụ thuộc giữa các module

```
Module 1 (KAMET) ──giu_lai──► Module 2 (AHP) ──criteria_weights──► Module 3 (R) ──monitoring_points──► Module 4 (kiểm chứng) ──► Module 5 (kết quả)
                                                         │                                      └─ analysis_runs (Module 3, 4, Phụ trợ)
                                                         └──► Module 6 (đề xuất kế hoạch): đọc criteria_weights + point_attributes, ghi chỉ vào sampling_plans
```
`pipeline.js` + `pipeline-core.js` ("QUY TRÌNH TỰ ĐỘNG", admin) điều phối chuỗi trên: tự chạy các bước không cần người duyệt, **dừng tại hai điểm duyệt** (chốt KAMET, lưu trọng số) và khi chờ chuyên gia nộp phiếu.

## 7. Cách dùng tài liệu này khi nâng cấp

1. Tìm module bị ảnh hưởng, đọc mục "Bất biến" và "Test chống hồi quy" của nó.
2. Spec mới phải nêu rõ **bất biến nào bị đụng** (nếu có) và vì sao.
3. Trước khi báo xong: chạy các test của module bị ảnh hưởng và các module phụ thuộc (mục 6); báo số đạt/lỗi thật.

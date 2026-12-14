# SPEC-006 — Đề xuất và đánh giá vị trí lấy mẫu theo Bộ tiêu chí (Module 6)

| Mục | Giá trị |
|---|---|
| Trạng thái | **Đã triển khai** (commit `a26a3d3`, ngày 2026-12-13); migration đã áp lên Supabase thật cùng ngày |
| Ngày lập / cập nhật | 2026-12-13 |
| Người duyệt | Chủ đề tài (các quyết định chốt ghi ở mục 2) |
| Liên quan | `00-INVARIANTS.md` (INV-03, 05, 06, 07, 08, 09), `01-DATA-MODEL-AND-RLS.md` mục 2.3, `02-MODULES-BASELINE.md` mục 3 |
| Cấu trúc tài liệu | Mục 1–8 là **đặc tả hiện hành** (thắng thế khi mâu thuẫn). **Phụ lục A** là thiết kế gốc trước khi viết mã, giữ để hiểu lý do; nhiều chi tiết trong đó (tên cột, nơi lưu bằng chứng) đã bị thay thế |

## 1. Mục tiêu và phạm vi

Sau khi bộ tiêu chí và trọng số chính thức được chốt, WebGIS (admin) có hai chế độ cho một **năm kế hoạch Y ≥ 2026**:

- **Chế độ A — Đề xuất:** từ tập ứng viên (điểm nền 2025 + điểm phát sinh năm Y−1), đề xuất **đúng N điểm** theo định mức từng đơn vị cấp nước và tối thiểu đầu/giữa/cuối.
- **Chế độ B — Đánh giá và hoán đổi:** người dùng nhập danh sách `lat,lng[,Đầu|Giữa|Cuối]`; hệ thống chấm R, kiểm tra ràng buộc, đề xuất hoán đổi một–đổi–một **giữ nguyên tổng số mẫu**.

Ngoài phạm vi: ghi điểm vào `point_attributes`/`monitoring_points`; thay thế chức năng "Tối ưu vị trí" cũ (legacy); chọn điểm cho đơn vị chưa có định mức; chọn địa chỉ mới từ ô mù IDW (chỉ gợi ý, không tự chọn).

## 2. Quyết định đã chốt (hiện hành)

| # | Quyết định |
|---|---|
| 1 | **Định mức** do admin nhập trong `sampling_quota_config` theo (năm, đơn vị): `tong_mau_dinh_muc`, `min_dau`, `min_giua`, `min_cuoi`, `cong_suat_m3_ngay`, `nguon_dieu_khoan`. Không có số mặc định trong mã. **Cập nhật SPEC-008:** nếu năm kế hoạch chưa có dòng nào, kế hoạch chạy bằng định mức đề xuất tự động tính từ `v_csccn` và bảng bậc `sampling_capacity_tiers` (số trong DB, không trong mã), kèm biểu ngữ và ghi nguồn vào `sampling_plans`. Điều khoản TT 52/2024/TT-BYT cụ thể (bậc công suất) **chưa được đối chiếu nguyên văn**; admin tự điền cột "điều khoản áp dụng". |
| 2 | **Vị trí mạng** ưu tiên: `vi_tri_mang` khai báo → **kế thừa** từ điểm nền → **tam phân theo khoảng cách** tới trạm nguồn cùng đơn vị (nhãn "Tạm phân loại", chỉ cho điểm thiếu vị trí, đơn vị có trạm) → "Chưa xác định vị trí mạng" (chọn tay). **Không** dùng `water_age_gio`. Đơn vị dưới 6 điểm tham chiếu không tam phân. |
| 3 | **Kế thừa thuộc tính** năm mới: điểm chỉ có lat/lng được khớp điểm nền trong **dung sai 30–50 m (mặc định 40 m)**; chỉ kế thừa trường ổn định `vi_tri_mang, ap_luc_yeu, qua_be_chua, nguon_gieng, diem_bat_loi, moi_dau_noi, vat_lieu_ong`. **Không** kế thừa `water_age_gio`, `co_khieu_nai`, `tuoi_ong_nam`, trường suy ra từ GIS. Giá trị người dùng nhập thắng; chọn điểm nền gần nhất, rồi bản có `valid_year` mới nhất ≤ Y, rồi `point_code` nhỏ nhất. Bỏ qua tọa độ `thap`/`khong_tim_thay`. Cập nhật hạ tầng sau 2025 ghi ở `point_attribute_versions(valid_year ≥ 2026)`. |
| 4 | **Ngưỡng "đáp ứng"** (chế độ B): mặc định **Youden** của lần chạy Module 4 (`ket_qua_kiem_dinh.roc_auc.youden.threshold`); nếu chưa có (hoặc `null`/vô hạn) thì **lùi về Q2** và báo rõ. Người dùng chọn Youden / Q2 / Q3. **Q2/Q3 tính trên chính tập điểm đã làm giàu của năm Y** (ghi số điểm trên màn hình). Chọn Youden mà cao hơn Q3 của năm Y thì hiện **cảnh báo lệch phân bố**. |
| 5 | **`DBP01` tính động theo năm Y** (không đóng băng theo 2025): "vùng mù" = chưa từng có mẫu trước 1/1/Y tại đúng `point_code`; `DBP02` = khoảng cách tới điểm có mẫu **năm Y−1** gần nhất (đã duyệt, khác mã). |
| 6 | **Khoảng cách tối thiểu** `d_min` mặc định **500 m** (giao diện 200–2.000). Bỏ ràng buộc khoảng cách (chỉ cảnh báo) với điểm tọa độ ước lượng cấp phường/xã. |
| 7 | **Số hoán đổi tối đa K** mặc định **20% × N làm tròn lên, tối thiểu 3, tối đa 10** (admin sửa được). |
| 8 | **λ** (ưu tiên điểm không đạt năm trước) mặc định **0**, trượt [0, 1]; chỉ dùng xếp thứ tự, không đổi R. |
| 9 | **Bằng chứng** lưu ở bảng riêng **`sampling_plans`** (bản chụp trọng số, tham số chuẩn hóa, ngưỡng, tham số, lựa chọn đổi vùng, checksum), **không** ghi `analysis_runs` để không ảnh hưởng Tab Kết quả và `module5_test.js`. |
| 10 | **Phường giáp ranh:** mặc định vùng cấp nước **chính**; hiện nhãn "Giáp ranh"; cột "Đơn vị" là **danh sách chọn** giữa vùng chính và vùng phối hợp; đổi vùng tính lại ngay bảng tổng hợp đầu/giữa/cuối và cảnh báo định mức mà không gọi lại DB (điểm "tạm phân loại" được phân loại lại theo trạm vùng mới và chấm lại R). Lựa chọn chỉ trong phiên, ghi vào `sampling_plans.tham_so.doi_don_vi` khi lưu. |
| 11 | Mã phường chuẩn hóa **8 chữ số**. R tính ở client bằng `ScoringCore` với `minCoverage` = 0,5 và trọng số từ `criteria_weights`. |
| 12 | **7 điểm nền thiếu `ma_xa`** chỉ dùng `ma_xa` tạm tính trong phiên (RPC `plan_assign_wards`), có thông báo; **không** ghi đè `point_attributes`. |

## 3. Dữ liệu và RLS

Migration `sql/sampling_plan_20261213.sql` + seed sinh tự động `sql/water_units_seed_20261213.sql` (từ `tools/gen_water_zones.mjs`; **không sửa tay**). Chi tiết bảng và ma trận quyền: `01-DATA-MODEL-AND-RLS.md` mục 2.3 và 3. Tóm tắt:

- 7 bảng mới, tất cả bật RLS, **chỉ admin đọc/ghi**: `water_units` (22), `ward_water_unit` (168 phường chính + 24 liên kết phối hợp), `sampling_quota_config`, `water_source_stations`, `plan_points` (hiện chưa dùng), `point_attribute_versions`, `sampling_plans`.
- RPC (`security invoker`, tự kiểm admin, ≤ 1.000 điểm, thu hồi `public`/`anon`):
  - `plan_assign_wards(in_lat[], in_lng[])` → (`idx`, `ma_xa`, `phuong_phap`): `ST_Contains` nếu `hcm_ward_stats.geom` là đa giác, ngược lại tâm gần nhất (hiện là POINT → tâm gần nhất, **gần đúng**).
  - `plan_enrich_points(in_lat[], in_lng[], in_year)` → `mat_do_dan_cu` (HQ01), `gan_co_so_nhay_cam` (HQ02), `gan_o_nhiem` (KN08), `vung_mu` (DBP01), `khoang_cach_diem` (DBP02). Bán kính 300 m, tính trên **UTM 48N**, bỏ tọa độ rác (lat 8–24, lng 102–110), năm 2026–2100.

## 4. Lõi `planner-core.js` (thuần JS, phụ thuộc `scoring-core.js`)

`isEligible`, `scorePoints`, `assignUnit`, `classifyPositions`, `buildBaselineVersions`, `inheritAttributes`, `resolveThreshold`, `defaultMaxSwaps`, `checkPlan`, `proposePlanA`, `evaluatePlanB`, `proposeSwapsB`, `parsePlanInput`, `csvSafe`, `haversineM`, `keyOf`.

- **Xác định:** sắp theo khóa giảm dần rồi `point_code` tăng dần; không `RANDOM`.
- **Chế độ A:** kiểm khả thi (không nới lỏng lặng lẽ) → chọn chỗ bắt buộc theo (đơn vị, vị trí) → lấp đủ N_i bằng R cao nhất → thỏa `d_min` ở mỗi bước. Điểm R = `null` hoặc tọa độ `khong_tim_thay` không được chọn. Tham lam, **không đảm bảo tối ưu toàn cục** (test đo chênh lệch so với vét cạn: 100% khi không có ràng buộc khoảng cách).
- **Chế độ B:** `checkPlan` trả `{hard, struct, shortage, dev, violations, warnings}`. `proposeSwapsB` chỉ đề xuất hoán đổi **không làm xấu** bất kỳ thiếu hụt (đơn vị, vị trí) hay độ lệch định mức đơn vị nào; khi không giảm được vi phạm cứng thì **bắt buộc R tăng thật sự**; không bỏ điểm đang giữ chỗ bắt buộc cuối cùng. Điểm có thể bỏ: liên quan vi phạm, dưới ngưỡng, hoặc chưa có đơn vị.
- `parsePlanInput`: tiêu đề chỉ nhận khi cột 1 ∈ {lat, latitude, vido, y} và cột 2 ∈ {lng, lon, long, longitude, kinhdo, x}; tối đa 1.000 dòng dữ liệu; khung lat 8–24, lng 102–110; loại trùng `point_code`.

## 5. Giao diện (`plan-ui.js`, modal trong `index.html`, nút `admin-only`)

- Tham số: năm, chế độ, `d_min`, dung sai kế thừa, ngưỡng, λ, K; bảng định mức (lưu theo năm của bảng — đổi năm thì phải tải lại); nhập trạm nguồn (`unit_code,tên,lat,lng`, kiểm tọa độ không rỗng).
- Kết quả: bảng điểm kèm nhãn (Giáp ranh, Tạm phân loại, Kế thừa vị trí, R từng phần, Chưa xác định vị trí mạng...), **bảng tổng hợp có/định mức theo đơn vị** (ô thiếu tô đỏ), cảnh báo, hoán đổi (Bỏ / Thêm / ΔR / số vi phạm giảm / khác đơn vị), bản đồ Leaflet, xuất Excel (`csvSafe`), lưu `sampling_plans`.
- **Hiệu năng:** RPC theo lô 450 điểm, tối đa 2 lô song song; đệm `localStorage` theo năm (`hcdcPlanCache2:<Y>`, hết hạn 6 giờ, nút "Xóa bộ nhớ đệm"). Đo trên DB thật (2.729 điểm): lần đầu ~44 giây, có đệm ~6 giây.
- Chống lỗi bất đồng bộ: lượt tải ngữ cảnh mới nhất thắng; đầu vào chụp lúc bấm chạy; lưu kế hoạch dùng bản chụp kết quả, trọng số, `normParams` và lựa chọn đổi vùng tại thời điểm chạy.
- Thiếu migration thì hiện hướng dẫn chạy `sql/sampling_plan_20261213.sql` thay vì treo.

## 6. Bảo mật

RLS admin-only; RPC tự kiểm admin; mọi chuỗi đưa vào HTML qua `escapeHtml`; xuất Excel qua `csvSafe`; kế hoạch không ghi vào bảng nghiên cứu nền. Địa chỉ giám sát công khai theo TT 52/2024/TT-BYT là chủ đích (INV-05); module này không đưa dữ liệu cá nhân vào.

## 7. Kiểm thử (đã chạy)

| Tầng | Tệp | Kết quả |
|---|---|---|
| Lõi JS | `test/planner_core_test.js` (dữ liệu tổng hợp + `test/fixtures/ward_zone.json`) | 54/54 |
| Giao diện (DOM + Supabase giả) | `test/plan_ui_smoke_test.js` | 19/19 |
| SQL + RLS (giao dịch `ROLLBACK` trên Supabase thật) | `test/sql/sampling_plan_test.sql` qua `test/sql/run_sampling_plan_test.sh` | 21/21 (gồm: tâm 168 phường gán đúng phường; người dùng thường và `anon` bị chặn; giới hạn đầu vào; `check`) |
| Giao diện thật (admin) | thử tay | Chế độ A, B, xuất Excel, lưu kế hoạch, đổi vùng; dữ liệu test đã dọn (3 bảng về 0 dòng) |

## 8. Trạng thái triển khai và việc còn mở

- **Đã làm:** migration + seed áp thật (22 vùng, 192 liên kết); lõi, giao diện, test; hiệu năng `plan_enrich_points` viết lại trên UTM 48N (400 điểm: 2,8 giây so với 18,8 giây; lệch ≤ 2,5 m so với `geography`); review chéo Codex/agy 2 vòng, đã kiểm chứng từng phát hiện (vòng sửa cuối chưa qua reviewer thứ ba, chỉ qua test).
- **Thứ tự chạy khi dựng môi trường mới:** `sql/sampling_plan_20261213.sql` → `node tools/gen_water_zones.mjs` → `sql/water_units_seed_20261213.sql` → admin nhập định mức và trạm nguồn.
- **Chưa làm / còn mở:**
  - Điều khoản TT 52/2024/TT-BYT (bậc công suất → N_i, đầu/giữa/cuối tính theo đơn vị hay hệ thống) chưa đối chiếu nguyên văn.
  - Chưa có lần chạy Module 3/4 trong `analysis_runs` → chuẩn hóa tính lại tại chỗ, ngưỡng Youden chưa dùng được.
  - Chưa thử bằng tài khoản không phải admin trên giao diện (mới kiểm ở mức SQL).
  - Đổi vùng ở phường giáp ranh chưa tính lại tập tham chiếu tam phân của vùng mới (chỉ phân loại lại theo trạm).
  - Truy vấn `water_reports` theo trang phụ thuộc thứ tự `id`; chưa có giao diện nhập điểm 2026 vào `plan_points` (điểm phát sinh năm trước được suy ra từ `water_reports`).
  - Dữ liệu gốc bẩn (14 dòng `water_reports`, 5 dòng `risk_locations`): hàm đã bỏ qua nhưng nên dọn.
  - Chức năng "Tối ưu vị trí" cũ vẫn tồn tại (legacy).

---

## Phụ lục A. Thiết kế gốc (lịch sử, trước khi viết mã)

> **Chỉ để tham khảo lý do thiết kế.** Khi mâu thuẫn với mục 1–8 ở trên thì mục 1–8 thắng. Các chỗ đã thay đổi: `unit_id` → `unit_code`; `n_mau` → `tong_mau_dinh_muc`; bảng nguồn nước thành `water_source_stations` (không phải `water_sources`); bằng chứng lưu ở `sampling_plans` (không phải `analysis_runs`); thêm `point_attribute_versions` và kế thừa thuộc tính; kiểm thử SQL chạy trên Supabase thật trong giao dịch `ROLLBACK` (không phải DB cục bộ); các mục ⚠ đã được chủ đề tài quyết định (mục 2).

### 0. Mục tiêu và phạm vi

Sau khi bộ tiêu chí và trọng số chính thức được chốt, WebGIS có hai chế độ:

- **Chế độ A – Đề xuất:** từ tập ứng viên (điểm 2025, 2026, địa chỉ mới), đề xuất đúng N vị trí cho năm kế hoạch.
- **Chế độ B – Đánh giá và hoán đổi:** người dùng nhập danh sách vị trí (lat, lng); hệ thống chấm R, kiểm tra ràng buộc, đề xuất đổi một số điểm nhưng **giữ nguyên tổng số mẫu**.

Ràng buộc chung cho cả hai chế độ: định mức mẫu N_i theo từng đơn vị cấp nước, và số mẫu tối thiểu ở ba vị trí đầu, giữa, cuối của từng đơn vị (TT 52/2024/TT-BYT). Định mức và số tối thiểu là **tham số cấu hình do admin nhập**, không viết cứng trong mã.

Nguyên tắc:
1. **Một nguồn sự thật cho điểm R:** dùng lại `ScoringCore` (`scoring-core.js`), không viết lại công thức.
2. **Không đổi dữ liệu nghiên cứu 2025** (`point_attributes`, `monitoring_points`).
3. **Kết quả tái lập được:** không dùng `RANDOM()`, mọi lần chạy lưu bằng chứng.
4. **Quyền:** chỉ admin dùng (các bảng nghiên cứu hiện chỉ admin đọc và ghi).

### 1. Đối chiếu hiện trạng (đã đọc mã)

| Nội dung | Thực tế trong repo | Ảnh hưởng thiết kế |
|---|---|---|
| Hàm tính R | `ScoringCore.computeRiskScoreForPoint(pointAttr, weightRows, normParams, {minCoverage})` | Dùng nguyên; `minCoverage` lấy từ hằng `MIN_CRITERIA_COVERAGE` của `app.js` (đề cương: 50%) |
| Nguồn trọng số | Bảng `criteria_weights` (`ma_tieu_chi`, `w_toan_cuc`) | **Trọng số lấy từ `criteria_weights`**, không phải `analysis_runs`; `analysis_runs` đang lưu bằng chứng kiểm chứng thống kê (checksum, `ket_qua_kiem_dinh`) |
| Chuẩn hóa liên tục | Min–max trên **tập điểm được truyền vào** (`computeNormalizationParams`), có chặn [0,1] | Với kế hoạch năm sau phải **cố định `normParams` từ lần chạy tham chiếu** rồi truyền vào, nếu không R không so sánh được giữa các năm |
| Phân loại đầu, giữa, cuối | `point_attributes.vi_tri_mang` ∈ {Đầu, Giữa, Cuối} (KN01), có đủ cho 1.330 điểm: Đầu 130, Giữa 1.019, Cuối 181 | Cột này là nguồn ưu tiên. Phân bố lệch mạnh về "Giữa" nên nhiều đơn vị có thể thiếu ứng viên Đầu hoặc Cuối |
| Gán phường | `ma_xa` = phường có **tâm gần nhất** (`hcm_ward_stats` chỉ có tâm, theo comment trong `point_attributes_hq_dbp_20261211.sql`) | Phường gán chỉ là gần đúng; kết hợp ánh xạ phường sang đơn vị cấp nước thì sai số cộng dồn. ⚠ `rpc_v6.sql` lại coi `geom` là đa giác, cần kiểm tra |
| Vùng mù DBP01 | Cờ nhị phân: điểm chưa từng có mẫu **trước 2025** tại đúng `point_code`; không phải kết quả IDW | Cho năm kế hoạch phải tham số hóa mốc thời gian ("trước năm kế hoạch"). IDW/Kriging (`idw-core.js`, `kriging-core.js`, `idw-blind.js`) là lớp bản đồ riêng, dùng để gợi ý khu cần khảo sát |
| Khoảng cách điểm DBP02 | Khoảng cách tới điểm giám sát gần nhất trong tập `point_attributes` | Phụ thuộc tập điểm tham chiếu, xem mục 5.1 |
| Thứ tự nạp thuộc tính | `sync_point_attributes` → `toa_do_tin_cay` → `hq_dbp` | Điểm 2026 và điểm mới phải chạy cùng thứ tự |
| `water_age_gio` | Script nạp ghi "chỉ giá trị thật (EPANET)", ngược với ghi chú 62% gán mặc định 24 giờ | ⚠ Cần kiểm tra DB thực; KN03 không dùng để phân loại đầu, giữa, cuối |
| Chức năng "Tối ưu vị trí" cũ | `get_optimized_sampling_points_v5` (app) và `rpc_v6.sql` (repo): điểm ngẫu nhiên, không dùng R | Giữ tạm, đánh dấu legacy, thay khi chế độ mới ổn định |

### 2. Lược đồ cơ sở dữ liệu (bảng mới, không sửa bảng nghiên cứu)

Tất cả bảng mới bật RLS, chỉ admin đọc và ghi (cùng mẫu với `monitoring_points`).

#### 2.1 `water_units` và `ward_water_unit` (ánh xạ vùng cấp nước)

Sinh bằng script từ `hcdc-public-health/src/data/water-supply-zones.ts` (không gõ tay):

```sql
create table water_units (
  unit_id     text primary key,          -- 'sawaco-ben-thanh', ...
  ten_don_vi  text not null,
  nha_cung_cap text not null             -- sawaco | biwase | bwaco ...
);
create table ward_water_unit (
  ma_xa    text not null,                -- cùng kiểu với point_attributes.ma_xa
  unit_id  text not null references water_units(unit_id),
  la_chinh boolean not null,             -- true: vùng chính; false: vùng phối hợp
  primary key (ma_xa, unit_id)
);
-- mỗi ma_xa có đúng 1 dòng la_chinh = true
create unique index on ward_water_unit (ma_xa) where la_chinh;
```

Kiểm tra bắt buộc trước khi nạp: tập `ma_xa` của file zone (168 phường) so với `hcm_ward_stats."maXa"` và `point_attributes.ma_xa`; báo cáo mã lệch, thừa, thiếu.

#### 2.2 `sampling_quota_config` (định mức, admin chỉnh)

```sql
create table sampling_quota_config (
  nam_ke_hoach  int  not null,
  unit_id       text not null references water_units(unit_id),
  n_mau         int  not null check (n_mau >= 0),     -- N_i
  min_dau       int  not null default 0 check (min_dau  >= 0),
  min_giua      int  not null default 0 check (min_giua >= 0),
  min_cuoi      int  not null default 0 check (min_cuoi >= 0),
  nguon_dieu_khoan text,                              -- điều, khoản, bậc công suất áp dụng
  primary key (nam_ke_hoach, unit_id),
  check (min_dau + min_giua + min_cuoi <= n_mau)
);
```

⚠ Con số N_i và các số tối thiểu do admin nhập theo bậc công suất của TT 52/2024/TT-BYT. Tôi **chưa đối chiếu nguyên văn Thông tư**, chỉ ghi nhận mô tả của chủ đề tài: lấy mẫu đại diện theo từng hệ thống hoặc đơn vị cấp nước tại ba vị trí (sau xử lý, trên mạng phân phối, cuối mạng hoặc nơi sử dụng). Cần xác nhận "theo từng đơn vị" hay "theo từng hệ thống".

#### 2.3 `plan_points` (ứng viên và điểm kế hoạch)

Cùng tên cột thuộc tính với `point_attributes` để `ScoringCore.CRITERIA_MAP` đọc trực tiếp, cộng các cột kế hoạch:

```sql
create table plan_points (
  nam_ke_hoach int  not null,
  point_code   text not null,            -- ScoringCore.makePointCode(lat, lng)
  lat numeric not null, lng numeric not null,
  nguon        text not null check (nguon in ('2025','2026','moi','nguoi_dung')),
  ma_xa        text,
  unit_id      text references water_units(unit_id),
  unit_nguon   text check (unit_nguon in ('chinh','phoi_hop','chinh_tay')),
  canh_bao_giap_ranh boolean not null default false,
  vi_tri_mang  text check (vi_tri_mang in ('Đầu','Giữa','Cuối')),
  vi_tri_nguon text check (vi_tri_nguon in ('khai_bao','tam_phan_loai_khoang_cach','chinh_tay')),
  do_tin_cay_toa_do text,
  -- các cột thuộc tính tiêu chí: giống point_attributes
  ap_luc_yeu boolean, qua_be_chua boolean, nguon_gieng boolean, tuoi_ong_nam numeric,
  diem_bat_loi boolean, water_age_gio numeric, co_khieu_nai boolean,
  gan_o_nhiem boolean, xam_nhap_man boolean, bien_dong_mua boolean, moi_dau_noi boolean,
  mat_do_dan_cu numeric, gan_co_so_nhay_cam boolean, ca_benh_tieu_hoa numeric,
  vung_mu boolean, khoang_cach_diem numeric,
  khong_dat_nam_truoc smallint,          -- kết quả năm trước (2026), dùng cho thành phần điều chỉnh
  primary key (nam_ke_hoach, point_code)
);
```

Thiếu dữ liệu giữ `null`, **không gán 0** (đúng quy ước `getRawValue`).

#### 2.4 Lưu bằng chứng mỗi lần chạy

Dùng lại `analysis_runs` (không thêm bảng): `mo_ta` = "Module 6 – Đề xuất vị trí lấy mẫu (chế độ A|B)", `ket_qua_kiem_dinh` (jsonb) chứa:

- snapshot `criteria_weights` và `normParams` đã dùng;
- tham số chạy (N, bảng định mức, `d_min`, ngưỡng, λ);
- danh sách chọn, danh sách hoán đổi, các ràng buộc vi phạm.

⚠ Cần xem các cột `analysis_runs` có cho phép `n_khong_dat` null không (chưa có file `CREATE TABLE`). Nếu không, ghi 0 hoặc tạo bảng `plan_runs` riêng.

### 3. Gán điểm vào đơn vị cấp nước

1. Chuẩn hóa tọa độ: `roundTo5`, `point_code`, loại trùng.
2. Phường: tìm tâm phường gần nhất (cùng cách của `ma_xa` hiện có). **Gắn nhãn là gần đúng.**
3. Đơn vị: tra `ward_water_unit` lấy vùng chính (`unit_nguon = 'chinh'`).
4. `canh_bao_giap_ranh = true` nếu phường có thêm vùng phối hợp, hoặc `do_tin_cay_toa_do` ở mức `thap` (tọa độ chỉ ở mức phường, xã).
5. UI cho phép chuyển điểm sang vùng phối hợp (`unit_nguon = 'phoi_hop'`) hoặc đổi tay (`chinh_tay`); mọi lần đổi tay ghi vào bằng chứng của lần chạy.
6. Điểm có `do_tin_cay_toa_do = 'khong_tim_thay'` không tham gia đề xuất tự động (chỉ hiển thị cảnh báo).

### 4. Phân loại đầu, giữa, cuối

Thứ tự ưu tiên:
1. **`vi_tri_mang` khai báo** (`vi_tri_nguon = 'khai_bao'`). Điểm mới ở chế độ B có cột này trong file nhập.
2. Nếu thiếu: **tam phân theo khoảng cách** tới nhà máy hoặc trạm nguồn gần nhất trong cùng đơn vị. Cắt ở P33 và P66 của tập điểm tham chiếu cùng đơn vị; nhãn "Tạm phân loại theo khoảng cách" (`tam_phan_loai_khoang_cach`).
3. Admin sửa tay (`chinh_tay`).
4. Đơn vị có dưới 6 điểm tham chiếu thì **không tam phân**, ghi "chưa phân loại" và báo cần khai báo.

⚠ Tọa độ nhà máy và trạm nguồn: tôi chưa thấy bảng nào có sẵn (`v_csccn` chỉ thấy dùng cột `capacity` và `ward_commune`). Nếu chưa có phải bổ sung bảng `water_sources(unit_id, lat, lng, loai)`. Khoảng cách đường chim bay không phải khoảng cách trên mạng, nên đây chỉ là phân loại tạm.

Trong R: giá trị tạm của KN01 được dùng, nhưng lần chạy ghi rõ số điểm dùng giá trị tạm. Có tùy chọn "không dùng giá trị tạm trong R" (KN01 coi như thiếu, độ phủ tự giảm theo `ScoringCore`).

### 5. Thuật toán

#### 5.1 Chuẩn bị chung

- Nạp `criteria_weights`, `normParams` tham chiếu (từ lần chạy 2025 đã lưu), bảng định mức.
- **Tập tham chiếu cho DBP01, DBP02:** tập điểm giám sát của năm trước năm kế hoạch (2026). Cố định trước khi chọn; không tính lại sau mỗi điểm được chọn, để tránh vòng lặp (chọn điểm làm vùng mù biến mất rồi R đổi).
- Tính R cho mọi điểm bằng `computeRiskScoreForPoint` với `minCoverage`. Điểm có R = null ("không đủ dữ liệu") không được tự động chọn.
- **Thành phần điều chỉnh từ kết quả 2026** (tùy chọn): R_xep_hang = R + λ·h, với h = 1 nếu điểm không đạt năm trước. **λ mặc định 0** để R giữ nguyên là điểm của bộ tiêu chí; nếu bật phải ghi λ vào bằng chứng.

#### 5.2 Chế độ A – Đề xuất N điểm

1. **Kiểm tra khả thi** (không lặng lẽ nới lỏng):
   - Σ N_i bằng tổng N yêu cầu (hoặc N tổng do người dùng nhập được chia theo N_i);
   - mỗi (đơn vị, vị trí) có đủ ứng viên cho số tối thiểu; nếu thiếu, báo chính xác thiếu bao nhiêu.
2. **Giai đoạn 1, chỗ bắt buộc:** với mỗi đơn vị i và vị trí s ∈ {Đầu, Giữa, Cuối}, chọn min_{i,s} điểm có R cao nhất.
3. **Giai đoạn 2, lấp đủ N_i:** lấy tiếp các ứng viên R cao nhất còn lại của đơn vị đó (mọi vị trí).
4. **Ràng buộc khoảng cách tối thiểu** `d_min` giữa mọi cặp điểm được chọn, kiểm tra ở mỗi bước chọn.
5. Thứ tự ưu tiên khi bằng nhau: R giảm dần, rồi `point_code` tăng dần. Kết quả không đổi khi xáo trộn thứ tự đầu vào.
6. Kết quả: danh sách N điểm, R, nhóm ưu tiên, đơn vị, vị trí, cờ cảnh báo (giáp ranh, giá trị tạm, tọa độ tin cậy thấp).
7. **Khu cần khảo sát địa chỉ mới:** các ô mù từ `idw-blind` (ô vượt ngưỡng D) hiển thị riêng như gợi ý khảo sát. Chúng không được tự chọn vì chưa có thuộc tính.

Greedy không đảm bảo tối ưu toàn cục. Kiểm thử so với vét cạn trên bài toán nhỏ (mục 8) để biết mức chênh.

#### 5.3 Chế độ B – Đánh giá và hoán đổi

1. **Nhập:** CSV hoặc dán danh sách `lat, lng[, vi_tri_mang]`. Giới hạn kích thước (ví dụ 1.000 dòng), kiểm tra tọa độ nằm trong vùng phục vụ.
2. **Làm giàu thuộc tính:**
   - điểm trùng `point_code` với dữ liệu có sẵn thì thừa hưởng thuộc tính;
   - điểm mới: tính các thuộc tính suy ra từ tọa độ (HQ01, HQ02, gan_o_nhiem, DBP01, DBP02) bằng một hàm SQL chỉ đọc; các tiêu chí còn lại để thiếu.
3. **Chấm R và độ phủ.** Điểm có độ phủ dưới ngưỡng gắn nhãn "R từng phần / không đủ dữ liệu", không so trực tiếp với điểm đủ dữ liệu.
4. **Đánh giá từng điểm:** "đáp ứng" nếu R ≥ ngưỡng tham chiếu. ⚠ Ngưỡng do nhóm nghiên cứu chọn trong hai phương án: Q2 của phân bố R năm tham chiếu, hoặc ngưỡng Youden của ROC (từ bước kiểm chứng). Mặc định đề xuất: Youden nếu AUC kiểm chứng đủ tốt, nếu không thì Q2; ngưỡng được ghi vào bằng chứng.
5. **Đánh giá cả kế hoạch:** tổng số điểm bằng N; từng đơn vị đủ N_i; đủ đầu, giữa, cuối; `d_min`; tỷ lệ điểm đáp ứng; điểm thiếu dữ liệu.
6. **Hoán đổi một-đổi-một (giữ nguyên N):**
   - Danh sách điểm **có thể bỏ**: vi phạm `d_min`, hoặc R dưới ngưỡng, xếp R tăng dần. Không bỏ điểm nếu điểm đó đang giữ chỗ bắt buộc cuối cùng của (đơn vị, vị trí), trừ khi thay bằng ứng viên cùng chỗ.
   - Với mỗi điểm có thể bỏ, tìm ứng viên **cùng đơn vị** có ΔR = R_mới − R_cũ lớn nhất sao cho sau khi đổi mọi ràng buộc vẫn thỏa; nếu ΔR không vượt ε thì không đề xuất.
   - Lặp đến khi hết cải thiện hoặc đạt số lần đổi tối đa K (admin chọn). Quy tắc phá thế bằng nhau cố định như 5.2.
   - Mỗi đề xuất hiển thị: bỏ điểm nào, thêm điểm nào, ΔR, lý do, các cờ cảnh báo. Người dùng chấp nhận hoặc từ chối từng cặp.
7. **Không khả thi:** nếu không có hoán đổi nào đạt ràng buộc (ví dụ đơn vị thiếu ứng viên Cuối), báo nguyên nhân cụ thể thay vì trả danh sách vi phạm.

### 6. Giao diện (mức phác thảo)

- Mục mới "Đề xuất kế hoạch lấy mẫu", chỉ hiện với admin. Bên trái: năm kế hoạch, chế độ A hoặc B, bảng định mức (sửa được), `d_min`, ngưỡng, λ. Bên phải: bản đồ ba lớp (kế hoạch hiện tại, đề xuất thêm, đề xuất bỏ) và bảng kết quả.
- Các cờ cảnh báo hiện bằng chữ kèm màu, không chỉ màu.
- Xuất Excel dùng lại hàm xuất có sẵn; **chống CSV/công thức injection** (ô bắt đầu bằng `=`, `+`, `-`, `@`).
- Escape mọi chuỗi đưa vào HTML (đã có `escapeHtml`).

### 7. Bảo mật và quyền

- Bảng mới: RLS bật, chỉ admin đọc, ghi; kiểm tra bằng test.
- Hàm SQL chỉ đọc, `security invoker`, kiểm tra kích thước đầu vào.
- Ứng dụng là file tĩnh trên GitHub Pages: toàn bộ logic chọn điểm chạy ở client, dữ liệu lấy qua Supabase theo quyền người dùng; không đưa khóa hay dữ liệu thật vào mã nguồn hoặc fixture.
- Điểm 2025 và 2026 là dữ liệu nghiên cứu; không đưa vào fixture kiểm thử.

### 8. Kế hoạch kiểm thử (không đụng DB thật)

#### 8.1 Module thuần JS: `planner-core.js` (UMD như `scoring-core.js`) và `test/planner_core_test.js`

Chạy bằng Node, dữ liệu **tổng hợp** trong `test/fixtures/`, không gọi Supabase.

- **Ánh xạ:** mọi `ma_xa` có đúng một vùng chính; vùng phối hợp khác vùng chính; tập mã khớp file zone (fixture sinh từ `water-supply-zones.ts`, chỉ chứa mã phường và id vùng).
- **Tương thích `ScoringCore`:** R từ `planner-core` khớp tuyệt đối với `ScoringCore` trên các ca đã có trong `test/scoring_test.js`; `normParams` cố định cho cùng R dù tập đầu vào đổi.
- **Khả thi:** báo thiếu ứng viên đúng (đơn vị, vị trí, số thiếu).
- **Chế độ A:** đúng N; đúng N_i; thỏa mọi số tối thiểu; thỏa `d_min`; xác định (xáo trộn đầu vào cho cùng kết quả); điểm R = null không được chọn; không có điểm `khong_tim_thay`.
- **Chế độ B:** tổng số điểm không đổi sau hoán đổi; mọi ràng buộc thỏa sau hoán đổi; ΣR không giảm; không bỏ điểm giữ chỗ bắt buộc cuối cùng; trường hợp không khả thi báo đúng.
- **Tam phân:** đơn vị dưới 6 điểm; nhiều giá trị bằng nhau tại ngưỡng cắt; nhãn nguồn đúng.
- **Giáp ranh:** cờ đúng cho phường có vùng phối hợp; chuyển sang vùng phối hợp làm đổi hạn mức đơn vị.
- **So với vét cạn:** trên bài toán nhỏ (≈ 12 ứng viên, N = 4), đo chênh lệch ΣR của greedy so với tối ưu; ghi mức chênh vào kết quả kiểm thử.
- **Đầu vào xấu:** tọa độ ngoài vùng, trùng, thiếu cột, dòng vượt giới hạn, ô CSV bắt đầu bằng `=`.

#### 8.2 SQL (nếu có): chạy trên **Postgres/PostGIS cục bộ dùng một lần** (ví dụ container), không phải Supabase thật

Mẫu `test/sql/` hiện có chạy trong giao dịch rồi `ROLLBACK`, nhưng vẫn kết nối tới DB đang trỏ tới; với tính năng này kiểm thử SQL chỉ chạy trên DB cục bộ dựng từ các file `sql/*.sql`.

- RLS: người không phải admin không đọc hoặc ghi được bảng mới.
- Ràng buộc: `check` của `sampling_quota_config`, chỉ mục duy nhất vùng chính cho `ward_water_unit`.
- Hàm làm giàu thuộc tính: kết quả khớp `point_attributes_hq_dbp_20261211.sql` trên bộ điểm tổng hợp.

### 9. Lộ trình

1. Bạn chốt các mục ⚠ ở mục 10.
2. Script sinh `water_units` và `ward_water_unit`, rồi báo cáo đối chiếu mã phường.
3. `planner-core.js` và test (chưa chạm giao diện).
4. SQL: bảng mới, RLS, hàm làm giàu thuộc tính (kèm test cục bộ).
5. Giao diện và xuất Excel.
6. Rà soát và review chéo, vì có liên quan truy vấn CSDL, phân quyền và tính điểm.
7. Chạy thử với dữ liệu 2026 (không ghi vào bảng nghiên cứu), so với kết quả 2026 như kiểm chứng tiến cứu.

### 10. Điểm cần quyết định hoặc xác nhận (⚠)

1. Điều khoản TT 52/2024/TT-BYT về số mẫu và ba vị trí: tính theo đơn vị cấp nước hay theo hệ thống; bảng bậc công suất.
2. Có bảng tọa độ nhà máy hoặc trạm nguồn không, hay phải bổ sung (cần cho tam phân tạm).
3. Ngưỡng "đáp ứng bộ tiêu chí" ở chế độ B: Youden hay Q2.
4. `d_min` mặc định (đề xuất tham chiếu: ngưỡng vùng mù D = 1.000 m trong `idw-blind`, nhưng khoảng cách tối thiểu giữa điểm lấy mẫu cần chọn riêng) và giới hạn K số lần đổi.
5. Có bật thành phần điều chỉnh từ kết quả 2026 (λ ≠ 0) không; nếu bật, ghi rõ trong đề cương.
6. `analysis_runs` có chứa được bằng chứng kế hoạch (cột nào bắt buộc) hay tạo bảng riêng.
7. Kiểm tra `rpc_v6.sql` và `hcm_ward_stats.geom` (tâm hay đa giác) vì ảnh hưởng độ chính xác của phường gán.
8. `water_age_gio`: dữ liệu thật trong DB có đúng như script nạp (chỉ giá trị EPANET) hay còn giá trị mặc định 24 giờ.


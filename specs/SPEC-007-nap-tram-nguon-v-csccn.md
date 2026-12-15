# SPEC-007 — Nạp trạm nguồn và công suất từ `v_csccn`, gợi ý số mẫu theo bậc công suất

| Mục | Giá trị |
|---|---|
| Trạng thái | **Đã triển khai** (migration đã áp DB thật 2026-12-13; lõi + giao diện + test xong; đã vào lịch sử git; việc còn mở ở mục 11) |
| Ngày lập / cập nhật | 2026-12-13 |
| Người đề xuất | Claude, theo yêu cầu của chủ đề tài |
| Người duyệt | Chủ đề tài, 2026-12-13. Chốt mục 9: (2) áp bậc theo từng cơ sở rồi cộng theo đơn vị, bảng định mức hiển thị thêm tổng công suất và số cơ sở đã nạp của từng đơn vị; (6) giữ cả 89 cơ sở ở xem trước, không lọc cứng, thêm nút bỏ chọn nhanh trạm < 1.000 m³/ngày; (4) 3 cơ sở Bình Cơ, Phú Gíáo, Dầu Tiếng thuộc Bình Dương (ngoài 168 phường): bỏ tick sẵn, admin chọn đơn vị hoặc bỏ qua |
| Liên quan | `SPEC-006` (Module 6), `00-INVARIANTS.md` (INV-03 Zero-Hardcode, INV-05 địa chỉ giám sát công khai), `01-DATA-MODEL-AND-RLS.md` mục 2.3 |

## 1. Bối cảnh và mục tiêu

Module 6 cần hai dữ liệu admin đang phải nhập tay: **trạm nguồn** (để tạm phân loại đầu–giữa–cuối) và **số mẫu theo đơn vị cấp nước**. Hiện `water_source_stations` và `sampling_quota_config` đều có 0 dòng. Bảng `v_csccn` đã có 89 cơ sở cấp nước kèm tọa độ và công suất, nên có thể nạp từ đó thay vì nhập tay.

Mục tiêu đo được: admin nạp được tối đa 89 cơ sở vào `water_source_stations` trong một lần xem trước và lưu, bấm nạp lại không tạo dòng trùng, và bảng định mức được điền sẵn công suất và số mẫu gợi ý (sửa được trước khi lưu).

## 2. Phạm vi

**Trong phạm vi:**
- Nút "Nạp từ v_csccn": đọc, ghép cơ sở với đơn vị cấp nước, xem trước, chọn dòng, lưu (upsert) vào `water_source_stations`.
- Tổng hợp công suất theo đơn vị cấp nước vào bảng định mức và gợi ý số mẫu theo bảng bậc công suất do admin khai.
- Hàm ghép và gợi ý trong `planner-core.js` kèm test.

**Ngoài phạm vi:**
- Sửa `v_csccn` hoặc bảng `units` (chỉ đọc).
- Tự quyết số mẫu đầu/giữa/cuối (`min_dau`, `min_giua`, `min_cuoi`): TT 52/2024/TT-BYT không cho công thức rõ trong nguồn tôi tra được, nên để admin nhập.
- Ghép bằng tọa độ (không dùng `plan_assign_wards`) cho các cơ sở không khớp tên phường: các dòng đó chọn tay.
- Tự đồng bộ định kỳ khi `v_csccn` thay đổi.

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên |
|---|---|---|
| INV-03 Zero-Hardcode | Bảng bậc công suất → số mẫu là con số pháp lý | Không viết số bậc vào mã. Bảng bậc nằm ở bảng mới `sampling_capacity_tiers`, admin nhập |
| INV-05 địa chỉ giám sát công khai | `v_csccn` đọc công khai (xem 4.1) | Chỉ đọc cột công khai đã có; không lưu `phone`, `address` vào bảng mới |
| `01` mục 2.3 (RLS Module 6) | Thêm 2 cột vào `water_source_stations`, thêm bảng `sampling_capacity_tiers` | Bảng mới bật RLS, chỉ admin; cập nhật `01` cùng đợt |
| SPEC-006 mục 2 quyết định 1 | Định mức vẫn do admin nhập, giá trị gợi ý chỉ điền sẵn | Không ghi `sampling_quota_config` khi chưa bấm "Lưu định mức" |

## 4. Thiết kế

### 4.1 Dữ liệu và RLS (kết quả đối chiếu DB thật, chỉ đọc, ngày 2026-12-13)

**Cấu trúc nguồn.** `v_csccn` là **view** (`security_invoker = true`) trên bảng `units` lọc `mode = 'noikiem'`: 89 dòng nội kiểm (170 dòng `ngoaikiem` không thuộc view). Cột: `id` (uuid), `maphuong`, `csccn_name`, `address`, `ward_commune`, `phone`, `capacity` (numeric), `total_households`, `raw_water_source`, `mode`, `geom`, `created_at`, `lat`, `lng`, `geog`.

**Quyền đọc.** `units` bật RLS với chính sách `Public read units` (`select`, điều kiện `true`, mọi vai trò). `anon` và `authenticated` đều có `SELECT` trên view. Vậy `admin` đọc được; **cả `anon` cũng đọc được** (dữ liệu cơ sở cấp nước công khai, theo INV-05). Tôi chưa thử bằng phiên đăng nhập admin thật trên giao diện, mới kiểm bằng danh mục quyền.

**Chất lượng.** 89/89 dòng có `lat`, `lng` và `capacity > 0`. Mọi `ward_commune` không rỗng (có khoảng trắng thừa, ví dụ `"Phường Linh Xuân "`).

**Phát hiện quan trọng: `maphuong` không phải mã phường.** Nó là chuỗi không dấu của tên cơ sở (ví dụ `nhamaynuocthuduc`), không khớp `ward_water_unit.ma_xa` (khớp 0/89). Ghép phải đi qua **tên phường**: `trim(ward_commune)` → `hcm_ward_stats."tenXa"` (168 tên, không trùng) → `"maXa"` (8 chữ số) → `ward_water_unit`.

**Thống kê độ phủ (ghép theo tên, bỏ khác biệt hoa/thường và khoảng trắng):**

| Trạng thái | Số cơ sở |
|---|---|
| Khớp 1 vùng cấp nước | **75** |
| Phường giáp ranh (2 vùng) | **11** |
| Không khớp tên phường nào trong 168 phường (ngoài danh mục) | **3** (`Xã Bình Cơ`, `Xã Phú Gíáo` (có thể sai chính tả), `Phường Dầu Tiếng`) |
| Tổng | 89 |

Số này là kết quả khớp tên, chưa phải khớp địa lý; tôi chưa kiểm 3 dòng đó có thực sự nằm ngoài 168 phường hay chỉ sai tên.

**Lược đồ mới** (`sql/station_source_20261214.sql`, idempotent):
- `water_source_stations`: thêm `csccn_id uuid` (khóa nguồn) và `cong_suat_m3_ngay numeric`; chỉ mục duy nhất `unique (csccn_id)` (không một phần: `ON CONFLICT` của PostgREST không suy ra được chỉ mục có điều kiện; NULL không xung đột nhau) để upsert. **Đổi so với bản duyệt: bỏ điều kiện `where`.** Dòng nhập tay cũ giữ `csccn_id = null`, không bị chạm. Bảng hiện 0 dòng.
- Bảng mới `sampling_capacity_tiers(nam_ke_hoach int, cong_suat_tu numeric, cong_suat_den numeric null, so_mau_goi_y int, nguon_dieu_khoan text, primary key (nam_ke_hoach, cong_suat_tu))`; `check` (`cong_suat_tu >= 0`, `cong_suat_den is null or cong_suat_den > cong_suat_tu`, `so_mau_goi_y >= 0`). RLS bật, chỉ admin đọc/ghi (cùng mẫu `sampling_quota_config`). Không có dòng seed.
- Không RPC mới: giao diện đọc `v_csccn`, `hcm_ward_stats` và `ward_water_unit` trực tiếp (đã có, chỉ đọc). ⚠ Cần xác nhận admin đọc được cột `tenXa`, `maXa` của `hcm_ward_stats` (mục 9).
- Dữ liệu có sẵn bị động chạm: **không** (không `DROP`/`DELETE`/`UPDATE` dòng cũ).

### 4.2 Logic thuần (`planner-core.js`, thêm test)
- `matchStationsToUnits(csccnRows, wardIndex, wardUnitRows)` → mỗi cơ sở: `{csccn_id, ten, lat, lng, cong_suat, ma_xa, trang_thai: 'mot_vung'|'giap_ranh'|'ngoai_danh_muc', unit_mac_dinh, unit_ung_vien[]}`. Chuẩn hóa tên: `trim`, gộp khoảng trắng, không phân biệt hoa/thường. Phường giáp ranh: mặc định vùng `la_chinh`, kèm ứng viên còn lại. Tên trùng nhiều phường: `ngoai_danh_muc` (không đoán).
- `aggregateCapacityByUnit(selectedStations)` → `{unit_code: tổng m³/ngày}`; bỏ `cong_suat` không hữu hạn hoặc ≤ 0; không đoán đơn vị cho dòng chưa gán.
- `suggestQuotaFromTiers(capacity, tiers)` → số mẫu gợi ý hoặc `null` nếu chưa khai bậc nào chứa công suất. Bậc tính khoảng nửa mở `[tu, den)`; `den = null` là không giới hạn trên. Báo lỗi nếu các bậc chồng lấn.
- Không DOM, không Supabase.

### 4.3 Giao diện (`plan-ui.js`, `index.html`)
- Nút "Nạp từ v_csccn" trong ô "Nhà máy / trạm nguồn". Bảng xem trước: checkbox, tên cơ sở, công suất (m³/ngày), tên phường, trạng thái (1 vùng / Giáp ranh / Ngoài danh mục), dropdown `water_unit` (đủ 22 đơn vị, chọn lại được).
- Dòng "Ngoài danh mục" bỏ chọn sẵn và bắt buộc chọn đơn vị mới được lưu. Dòng đã có trong `water_source_stations` (theo `csccn_id`) hiện "đã nạp" và giữ đơn vị đã lưu, không bị đề xuất tự động ghi đè.
- Nút "Lưu trạm đã chọn": upsert theo `csccn_id`, chỉ dòng được chọn.
- Bảng định mức: nút "Điền công suất từ trạm" gộp công suất theo đơn vị vào cột "Công suất (m³/ngày)"; ô "Tổng số mẫu" có thể điền gợi ý khi đã khai bảng bậc, hiển thị khác màu và chú thích "gợi ý, chưa lưu". Admin sửa tự do; chỉ ghi `sampling_quota_config` khi bấm "Lưu định mức" như cũ.
- Khung nhập bảng bậc công suất (mỗi dòng: từ, đến, số mẫu gợi ý, điều khoản) lưu vào `sampling_capacity_tiers` theo năm.
- Thông báo trạng thái rỗng/lỗi: chưa chạy migration thì hướng dẫn chạy `sql/station_source_20261214.sql`. Mọi chuỗi từ `v_csccn` qua `escapeHtml`.

### 4.4 Tệp tĩnh và triển khai
- Không thêm tệp tĩnh mới. Đổi `planner-core.js`, `plan-ui.js`, `index.html`: tăng `?v=` từng tệp. `README.md`: thêm `sql/station_source_20261214.sql` vào thứ tự chạy; **không cần** sửa whitelist `server.js`.

## 5. Thuật toán và quy tắc nghiệp vụ

- Khóa chống trùng: `csccn_id` (`units.id`). Nạp lại: dòng đã có thì cập nhật tên, tọa độ, công suất và đơn vị theo lựa chọn hiện tại; dòng chưa có thì thêm. Cơ sở biến mất khỏi `v_csccn` thì **không tự xóa** trạm đã lưu.
- Tọa độ ngoài khung lat 8–24, lng 102–110 bị loại khỏi xem trước kèm nhãn lý do (cùng khung `plan_enrich_points`).
- Gợi ý số mẫu: nếu áp theo **từng cơ sở rồi cộng theo đơn vị** hay **theo tổng công suất đơn vị** là câu hỏi mở (mục 9). Mặc định đề xuất: theo từng cơ sở rồi cộng, vì công suất thiết kế trong thông tư gắn với từng cơ sở cấp nước. Khi có gợi ý nhưng admin chưa duyệt thì không dùng cho chạy kế hoạch.
- Bậc công suất: không có số mặc định trong mã. Nguồn tôi tra (xem mục 9) chỉ cho biết một phần bậc, chưa đủ để seed.

## 6. Bảo mật và quyền riêng tư

- Nguồn dữ liệu công khai (`anon` đọc được). Lưu vào bảng mới chỉ: id cơ sở, tên, tọa độ, công suất, đơn vị. Không lưu `phone`, `address`, `total_households`.
- Ghi vào `water_source_stations` và `sampling_capacity_tiers` chỉ admin (RLS). Người dùng thường và `anon` bị chặn; nút ẩn với người không phải admin (đã dùng lớp `admin-only`).
- Không bề mặt tấn công mới ngoài chuỗi hiển thị (đã qua `escapeHtml`). Không thêm RPC.

## 7. Kế hoạch kiểm thử

| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi JS | `test/planner_core_test.js` (thêm ca) | ghép 1 vùng / giáp ranh / ngoài danh mục / tên trùng; chuẩn hóa khoảng trắng và hoa thường; gộp công suất, bỏ giá trị rác; bậc nửa mở, bậc chồng lấn, công suất ngoài mọi bậc; tái lập khi xáo trộn đầu vào | Không |
| Giao diện (Supabase giả) | `test/plan_ui_smoke_test.js` (thêm ca) | nạp, xem trước, bỏ chọn dòng, đổi dropdown, lưu, nạp lại không nhân đôi, dòng ngoài danh mục chặn lưu, XSS trong tên cơ sở | Không |
| SQL + RLS | `test/sql/station_source_test.sql` + `run_station_source_test.sh` | admin ghi được; thường và `anon` bị chặn; `check` bậc; unique `csccn_id` chặn trùng; dòng nhập tay (`csccn_id` null) không bị ảnh hưởng; **trong giao dịch `ROLLBACK`** | Có, không để lại gì |
| Hồi quy | các test Nhóm 1 ở `CLAUDE.md` mục 5 | không vỡ hành vi cũ | Không |
| Thử tay (admin) | nạp thật 89 cơ sở rồi dọn | ghi đếm dòng trước/sau của hai bảng | Có, dọn sạch |

Test hồi quy: kiểm tra test **fail** khi gỡ bản sửa. Review chéo: có `.sql`/RLS nên chạy cả hai reviewer.

## 8. Triển khai, đo đạc và quay lui

- Thứ tự: test `ROLLBACK` đạt → xin phép áp migration thật → viết lõi và giao diện → thử tay → dọn.
- Đo: thời gian đọc 89 dòng và ghép trong trình duyệt (kỳ vọng dưới 1 giây).
- Quay lui: `drop table sampling_capacity_tiers`; `drop index` rồi `alter table water_source_stations drop column csccn_id, drop column cong_suat_m3_ngay` (các bảng/cột mới, chưa dữ liệu quan trọng). Trạm đã nạp có thể xóa theo `csccn_id is not null`.

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 1 | Bậc công suất → số mẫu trong TT 52/2024/TT-BYT chưa đối chiếu nguyên văn. Tra nhanh (chỉ đoạn trích) thấy: dưới 1.000 m³/ngày đêm: 1 mẫu bể + 1 mẫu vòi cuối; 1.000 đến dưới 15.000: 1 mẫu bể + 2 mẫu vòi; từ 30.000 trở lên: nhiều mẫu hơn; bậc 15.000–30.000 chưa rõ. **Chưa đủ để seed.** | Bảng bậc để admin tự nhập theo văn bản gốc (Điều 5); không hard-code | Chủ đề tài |
| 2 | Áp bậc theo từng cơ sở rồi cộng, hay theo tổng công suất của đơn vị (22 đơn vị là công ty/chi nhánh, nhiều cơ sở) | Theo từng cơ sở rồi cộng, kèm hiển thị cách tính để admin sửa | Chủ đề tài |
| 3 | Số "tổng mẫu" trong thông tư có thể chia mẫu bể/vòi, không đồng nghĩa mẫu đầu/giữa/cuối của Module 6 | Chỉ gợi ý "tổng mẫu"; `min_dau/giữa/cuối` admin nhập | Chủ đề tài |
| 4 | 3 cơ sở không khớp tên phường (có thể do chính tả `Phú Gíáo`) | Chọn tay đơn vị trong xem trước; không sửa dữ liệu nguồn | Admin |
| 5 | 11 cơ sở ở phường giáp ranh: vùng chính có thể không phải vùng thực sự cấp nước | Mặc định vùng chính, dropdown đổi được | Admin |
| 6 | Mọi 89 cơ sở thành "trạm nguồn" kể cả trạm nhỏ có thể lệch phân loại đầu/giữa/cuối | Cho bỏ chọn từng dòng; có thể lọc theo công suất tối thiểu (tham số nhập, mặc định không lọc) | Chủ đề tài |
| 7 | `hcm_ward_stats` có cho admin đọc `tenXa`, `maXa` bằng RLS hiện tại không | Kiểm trong test SQL; nếu không, thêm chính sách chỉ đọc cho admin | Claude kiểm, báo lại |
| 8 | Chưa thử đăng nhập admin thật trên giao diện cho việc đọc `v_csccn` | Kiểm khi thử tay | Claude |

## 10. Tiêu chí hoàn thành
- [ ] Spec được duyệt trước khi viết mã
- [ ] Test lõi + giao diện + SQL (ROLLBACK) đạt, ghi số đạt/lỗi
- [ ] RLS: kiểm admin / thường / anon
- [ ] Review chéo xong (có `.sql`/RLS: cả hai reviewer); từng phát hiện đã kiểm chứng
- [ ] `?v=` đã tăng; `README.md` đã cập nhật
- [ ] `specs/00`, `01`, `02` cập nhật nếu bị ảnh hưởng (chắc chắn `01` mục 2.3)
- [ ] Dữ liệu test trên DB thật đã dọn sạch (đếm dòng trước/sau)
- [ ] Mục 11 đã điền

## 11. Trạng thái triển khai (điền sau khi làm)
- Bước 1 (2026-12-13): `sql/station_source_20261214.sql` + `test/sql/station_source_test.sql` + `run_station_source_test.sh`; chạy `ROLLBACK` trên Supabase thật: 21/21 đạt (gồm admin đọc `hcm_ward_stats` 168 dòng, `v_csccn` 89 dòng, `ward_water_unit` 192 dòng); chưa áp migration thật.
- Migration thật: `sql/station_source_20261214.sql` đã áp (2026-12-13): 2 cột mới, chỉ mục duy nhất `water_source_stations_csccn_uq`, bảng `sampling_capacity_tiers` (RLS bật, 2 chính sách); `water_source_stations` và `sampling_capacity_tiers` vẫn 0 dòng.
- Commit: đã vào lịch sử git cùng đợt Module 6 (xem `git log`).
- Kết quả kiểm thử: lõi `planner_core_test.js` 64/64 (thêm 10 ca); giao diện `plan_ui_smoke_test.js` 30/30 (thêm 11 ca); SQL `ROLLBACK` 21/21; toàn bộ nhóm 1 ở `CLAUDE.md` mục 5 exit 0. Kiểm chứng tắt thử bản sửa: lõi 14 biến đổi đều bị test bắt; giao diện 16 biến đổi đều bị bắt sau khi bổ sung ca.
- Review chéo: vòng 1 (Codex + agy): Codex 8 phát hiện, agy OK; sửa 6 (giữ ô định mức đang nhập, giữ bản nháp bảng bậc, không điền gợi ý khi thiếu bậc, không chặn cả Module 6 khi chưa áp migration, cho xóa hết bậc, script test SQL trả mã lỗi đúng) và test SQL cô lập theo năm 2090. Vòng 2 (Codex): sửa thêm 3 (không chép ô định mức sang năm khác, lỗi mạng khi đọc bảng bậc không bị coi là rỗng, không ghi đè chỉnh sửa trong lúc chờ lưu).
- Khác biệt so với spec: chỉ mục duy nhất không một phần (đã ghi ở 4.1); không có nút riêng "Điền công suất" mà gộp vào nút "Điền sẵn từ trạm đã nạp và bảng bậc"; ô điền sẵn chỉ điền ô đang trống.
- Việc còn mở / nợ kỹ thuật: (1) lưu bảng bậc là upsert rồi xóa, **không nguyên tử**: hai admin lưu cùng năm cùng lúc có thể làm rỗng bảng (thấy ngay khi tải lại); (2) chưa thử bằng tài khoản admin thật trên trình duyệt (mới kiểm bằng DB giả và SQL); (3) chưa nạp thử thật 89 cơ sở (chờ admin duyệt xem trước); (4) bảng bậc chưa có số: admin nhập theo Điều 5 TT 52/2024/TT-BYT; (5) `README.md` chỉ thêm 1 dòng migration.

## 12. Duyệt
Người dùng ghi "duyệt SPEC-007" (ngày, phạm vi được duyệt). Thay đổi phạm vi sau duyệt phải cập nhật spec và xin duyệt lại.

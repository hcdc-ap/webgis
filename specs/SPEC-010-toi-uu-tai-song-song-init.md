# SPEC-010 — Tối ưu tải song song khi khởi động ứng dụng và khi mở Module 6

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai |
| Ngày lập / cập nhật | 2026-12-14 |
| Người đề xuất | Claude (theo yêu cầu của người dùng sau đợt đo tốc độ ngày 2026-12-14) |
| Người duyệt | Người dùng, 2026-12-14: duyệt toàn bộ (Phần A và Phần B), mốc mục tiêu khởi động ≤ 4,5 giây và mở Module 6 lần đầu ≤ 2,0 giây |
| Liên quan | `INV-02`, `INV-03`, `INV-04`, `INV-07`, `INV-11`; SPEC-006 (Module 6), SPEC-008/009 (tải ngữ cảnh Module 6) |

## 1. Bối cảnh và mục tiêu

Đo bằng Chrome thật, tài khoản admin, mạng bàn làm việc, trang `hcdc-ap.github.io/webgis` ngày 2026-12-14:

- **Khởi động ứng dụng** (`initInternal`, `app.js:978`): dữ liệu sẵn sàng sau **8,8 giây**. Toàn bộ là chuỗi tuần tự: `profiles` (2,2 giây) → `threshold_configs` → 8 trang `view_report_results` nối đuôi (2,3 đến 7,8 giây, riêng phần này 5,6 giây) → `units` → `settings` và `risk_locations`. Luồng chính (main thread) gần như rảnh (4 tác vụ dài, tổng 0,87 giây): nút thắt là mạng, không phải JavaScript.
- **Mở Module 6**: **4,5 giây**, 15 lượt gọi. `loadContext` (`plan-ui.js:54`) đã gom 9 truy vấn bằng `Promise.all`, nhưng sau đó còn nối đuôi `point_attributes` (2 trang tuần tự), rồi `analysis_runs` Module 3, rồi `analysis_runs` Module 4.
- Thử riêng: 8 trang `view_report_results` bắn đồng thời mất 1,7 giây so với 7,95 giây tuần tự. `view_report_results` có 126 cột, 7.822 dòng, khoảng 18,6 MB JSON chưa nén, trong khi mã chỉ dùng khoảng 25 cột.

**Mục tiêu (đo lại bằng đúng cách đo ở mục 8):**
1. Dữ liệu sẵn sàng khi mở app: từ 8,8 giây xuống **không quá 4,5 giây** (ước tính 3 đến 4 giây; khó xuống thấp hơn vì `profiles` mất 2,2 giây trước khi bắt đầu tải).
2. Mở Module 6: từ 4,5 giây xuống **không quá 2 giây**. Mục tiêu 1,5 giây của người dùng **không đảm bảo được**: sau khi bỏ chuỗi tuần tự, thời gian bằng lượt gọi chậm nhất, mà các lượt gọi riêng lẻ đo được dao động 0,4 đến 2,2 giây (xem mục 9, câu 3).
3. Không đổi kết quả tính toán, không đổi dữ liệu hiển thị: sau thay đổi, `allData` có đúng cùng tập dòng và cùng giá trị các cột còn dùng.

## 2. Phạm vi

**Trong phạm vi:**
- A. `initInternal` (`app.js`): tải song song các trang `view_report_results`; chạy `units`, `settings` (ranh giới HCM), `risk_locations` song song với phần này; thay `select('*')` bằng danh sách cột tường minh.
- B. `loadContext` (`plan-ui.js`): đưa mọi truy vấn độc lập vào một đợt `Promise.all`; thu hẹp truy vấn `analysis_runs`; cache danh mục tĩnh trong phiên và xóa khi bấm "Xóa bộ nhớ đệm".
- Lõi thuần mới `init-core.js` (xây danh sách cột, lập kế hoạch trang, ghép trang và kiểm đủ) kèm test Node.

**Ngoài phạm vi (không làm trong spec này):**
- Không đổi lược đồ, RLS, migration, hàm SQL/RPC (không chạm DB thật ngoài việc đọc khi đo).
- Không đổi công thức tính điểm, IDW, thống kê.
- Không thêm phân trang phía giao diện, không dùng IndexedDB/cache bền giữa các lần mở trình duyệt, không tải tăng dần theo từng khoảng thời gian.
- Không chạm `profiles` (đợt kiểm quyền trước `initInternal`, 2,2 giây): để dành spec sau nếu cần.
- Không tối ưu các tab khác ngoài Module 6 (chưa đo từng tab).

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên |
|---|---|---|
| `INV-02` (lõi thuần tách giao diện) | Logic ghép trang/xây cột đặt ở `init-core.js` thuần, không `document`/`supabaseClient`/`fetch` | Giao diện chỉ gọi lõi; test Node không cần DB |
| `INV-03` (Zero-Hardcode) | Danh sách cột phụ thuộc `WATER_PARAMS` | Cột chỉ tiêu **sinh từ `WATER_PARAMS`**, không chép tay; cột cố định đặt một chỗ trong `init-core.js`; kích thước trang và số yêu cầu đồng thời là hằng số có tên, một chỗ |
| `INV-04` (tệp tĩnh mới) | Thêm `init-core.js` | Thẻ `<script>` có `?v=` trong `index.html` + dòng mục "Triển khai" của `README.md` + ghi chú thêm vào whitelist `STATIC_FILES` của `server.js` (local, không vào git) |
| `INV-07` (thiếu dữ liệu là `null`) | Bỏ cột có thể làm cột "không có" đọc ra `undefined` | Test đối chiếu (mục 7) bảo đảm mọi cột mã còn đọc đều có trong danh sách chọn |
| `INV-11` (dữ liệu cá nhân) | Giảm lượng cột tải về | Có lợi: không tải cột không dùng; không thêm cột mới |
| `specs/02` (Module 1–5) | Module 1–5 dùng `allData` sau khởi tạo | Hành vi không đổi; hồi quy bằng test hiện có + so sánh trước/sau (mục 7) |

## 4. Thiết kế

### 4.1 Dữ liệu và RLS
Không áp dụng: không đổi bảng, cột, RLS, RPC, migration. Chỉ đổi cách **đọc** (cột chọn, thứ tự gọi). Quyền đọc vẫn do RLS hiện có quyết định.

### 4.2 Logic thuần (`init-core.js`, UMD, chạy được bằng Node)

Hằng số có tên (một chỗ): `PAGE_SIZE = 1000` (giới hạn mặc định của PostgREST), `MAX_CONCURRENT_PAGES = 6` (giới hạn kết nối đồng thời mỗi máy chủ của trình duyệt).

- `buildReportSelect(waterParamKeys)` → chuỗi cột dùng cho `.select()`: nhóm cố định `FIXED_REPORT_COLUMNS` (`id`, `sample_code`, `sampling_date`, `lat`, `lng`, `csccn_name`, `maphuong_temp`, `maphuong`, `maquan`, `mode`, `danh_gia_tu_dong`, `vs`, `hl_xn`, `hl_mt`, `hl_vs`; danh sách chốt lại sau lần quét đầy đủ ở mục 7) cộng các khóa `WATER_PARAMS`, khử trùng, sắp xếp ổn định. Ném lỗi nếu khóa không phải tên cột hợp lệ (`^[a-z_][a-z0-9_]*$`).
- `planPages(total, pageSize)` → danh sách `{index, from, to}`; `total = 0` → mảng rỗng; `total` không phải số nguyên không âm → ném lỗi.
- `mergePages(pages)` → ghép **theo chỉ số trang** (không theo thứ tự các lời hứa hoàn thành). Mỗi phần tử của `pages` là mảng dòng hoặc `{error}`. Nếu có trang lỗi, hoặc thiếu trang, ném lỗi nêu số trang; **không bao giờ trả kết quả một phần**.
- `dedupeById(rows)` → bỏ dòng trùng `id`, giữ dòng xuất hiện đầu, trả `{rows, duplicates}`.
- `verifyComplete(rows, expectedTotal)` → `{ok, missing, extra}`: so số dòng khác nhau theo `id` với tổng đã đếm.

### 4.3 Giao diện (`app.js`, `plan-ui.js`)

**A. Chuỗi khởi động `initInternal`** (xử lý đủ 5 điều kiện Codex yêu cầu):

1. Bắt đầu ngay đồng thời: `thresholdsReady` (như hiện nay), `units`, `settings` (HCM_Boundaries), `risk_locations`, và **trang 0** của `view_report_results` kèm `count: 'exact'`. Trang 0 trả về tổng số dòng trong cùng một lượt gọi (không cần lượt đếm riêng, tiết kiệm một vòng mạng).
2. Từ tổng số dòng, `planPages` lập các trang còn lại; tải đồng thời, tối đa `MAX_CONCURRENT_PAGES` yêu cầu cùng lúc.
3. **Thứ tự và khóa phân xử:** mọi trang dùng cùng `order(sampling_date desc).order(sample_code asc).order(id asc)`; thêm `id` (khóa chính, duy nhất, không null: đã kiểm 7.822/7.822) làm khóa phân xử cuối nên thứ tự toàn cục xác định. Bước sắp xếp tăng dần theo ngày sau khi ghép giữ nguyên, thêm `id` làm khóa phụ ổn định.
4. **Ghép đúng chỉ số trang** bằng `mergePages`; sau đó `dedupeById` và `verifyComplete` với tổng đã đếm. Nếu số dòng không khớp (dữ liệu đổi giữa các trang), **thử lại toàn bộ đúng một lần**; lần hai vẫn lệch thì báo lỗi khởi tạo rõ ràng, không dùng dữ liệu thiếu.
5. **Chỉ gán biến toàn cục khi tất cả thành công:** `allData`, `allUnits` được gán **sau** khi mọi trang và `units` đã thành công và đã kiểm đủ. Bất kỳ trang nào lỗi → `showToast('error', ...)` nêu rõ ("Không tải đủ dữ liệu mẫu: trang N lỗi"), không nạp dữ liệu thiếu, các yêu cầu còn đang chạy bị bỏ qua kết quả.
6. **Đợi cả `units` và dữ liệu mẫu rồi mới tính `_mode`** và dựng danh sách đơn vị `f-ward` (giữ nguyên thứ tự hiện nay: gán `_mode`/`csccn_name` → danh sách phường → ranh giới/rủi ro → ngưỡng → thanh trượt → `applyFilters` → realtime).
7. `loadHCMBoundary()` và `loadRiskLocations()` hiện tự nuốt lỗi (chỉ `console.error`); giữ nguyên hành vi đó (lỗi bản đồ phụ không làm hỏng khởi tạo), chỉ đổi thời điểm bắt đầu gọi sớm hơn. Trước khi làm, kiểm tra `loadRiskLocations` (gọi `renderRiskMarkers()` ngay khi tải, `app.js:806`) và `loadHCMBoundary` không đọc `allData`/`allUnits` lúc tải (chỉ `updateRiskPanel`, `app.js:831`, đọc `allData` và là bộ xử lý theo thao tác người dùng); nếu có phụ thuộc thì giữ phần vẽ sau bước gán `allData`, chỉ để phần **tải dữ liệu** chạy sớm.
8. `select('*')` → `select(buildReportSelect(WATER_PARAMS.map(p => p.key)))`. Nếu máy chủ trả "column does not exist" (lược đồ view đổi), báo lỗi khởi tạo rõ tên cột, không rơi về `*` im lặng.

**B. Mở Module 6 (`loadContext`):**

1. Đưa vào **một đợt `Promise.all`**: `criteria_weights`, `water_units`, `ward_water_unit`, `sampling_quota_config` (theo năm), `water_source_stations`, `point_attribute_versions`, `sampling_capacity_tiers`, `v_csccn`, `hcm_ward_stats`, `water_wholesale_links`, `water_facility_adjustments` (đang có), cộng thêm `point_attributes` và hai lượt `analysis_runs` (Module 3, Module 4) đang chạy sau đó. Giữ nguyên cách xử lý lỗi từng nhánh hiện có (nhánh SPEC-008/009 trả `{err}` không làm hỏng cả module; nhánh bắt buộc ném lỗi).
2. **Thu hẹp truy vấn:**
   - `v_csccn`: đã chỉ chọn `id,csccn_name,capacity,ward_commune,lat,lng` (không có `geom`/`geog`); `hcm_ward_stats`: đã chỉ chọn `tenXa,maXa,danSo`. **Giữ nguyên, không cần đổi** (xem mục 9, câu 1).
   - `analysis_runs`: không còn `select ket_qua_kiem_dinh` nguyên khối; chỉ lấy hai nhánh cần dùng bằng đường dẫn JSON của PostgREST (`ket_qua_kiem_dinh->normalization_params` và `ket_qua_kiem_dinh->roc_auc->youden->threshold`), vẫn lấy `limit 1` mới nhất theo từng tiền tố; hai lượt chạy song song. Bảng hiện **0 dòng** (xem `INV` mục E), nên chưa kiểm được trên dữ liệu thật; có test giả cho cả ba trạng thái (không có lần chạy, có đủ, thiếu một nhánh), và nếu cú pháp đường dẫn bị từ chối thì rơi về cách cũ kèm cảnh báo.
   - `point_attributes`: tải trang đầu kèm đếm, các trang còn lại song song (1.330 dòng: 2 trang).
3. **Cache danh mục trong phiên:** các bảng ít đổi (`criteria_weights`, `water_units`, `ward_water_unit`, `hcm_ward_stats`, `v_csccn`, `point_attributes`, `point_attribute_versions`, `water_source_stations`, `water_wholesale_links`, `water_facility_adjustments`, `sampling_capacity_tiers`) được giữ trong bộ nhớ trang (biến trong `plan-ui.js`, **không** `localStorage`), hết hạn sau 30 phút. Không cache: `sampling_quota_config` (theo năm, admin sửa trong chính modal) và `analysis_runs`. Mọi thao tác lưu trong modal (lưu định mức, lưu bảng bậc) **vô hiệu hóa cache bảng liên quan**. Nút **"Xóa bộ nhớ đệm"** (`clearPlanCache`) xóa thêm cache danh mục này (ngoài việc hiện có: xóa kết quả gán phường/làm giàu trong `localStorage`). Trạng thái hiển thị thêm giờ tải danh mục ("danh mục tải lúc HH:MM") để người dùng biết mình đang xem dữ liệu đệm.
4. **Không dùng lại `risk_locations`** cho Module 6 (xem mục 9, câu 2).

### 4.4 Tệp tĩnh và triển khai
- Tệp mới: `init-core.js` (thẻ `<script defer src="init-core.js?v=...">` trước `app.js` trong `index.html`).
- Tệp sửa: `app.js`, `plan-ui.js`, `index.html`: tăng `?v=` của từng tệp.
- `README.md`, mục "Triển khai": thêm `init-core.js`; ghi chú: tệp mới cần thêm vào whitelist `STATIC_FILES` của `server.js` trên máy chạy local (tệp này nằm trong `.gitignore`, không vào git).

## 5. Thuật toán và quy tắc nghiệp vụ

- Thứ tự toàn cục: `sampling_date` giảm dần, `sample_code` tăng dần, `id` tăng dần; xác định ngay cả khi hai dòng trùng ngày và mã mẫu. Sau ghép, danh sách được sắp tăng dần theo ngày như hiện nay (`app.js:1010`), bổ sung `id` làm khóa phụ.
- Tính đủ: số dòng khác nhau theo `id` phải bằng tổng đếm ở trang 0; lệch → thử lại một lần → báo lỗi.
- Dữ liệu đổi giữa các trang (admin nhập thêm lúc đang tải): có thể gặp ở cả cách tuần tự lẫn song song; cách mới phát hiện được (so khớp tổng) thay vì im lặng như hiện nay. Dòng mới sau lúc tải được bổ sung bởi kênh Realtime sẵn có (`setupRealtime`).
- Số yêu cầu đồng thời tối đa `MAX_CONCURRENT_PAGES`; không dùng `Promise.all` vô hạn khi số trang tăng.
- Hiện có 8 trang: nếu dữ liệu lớn lên gấp nhiều lần, giới hạn đồng thời giữ số kết nối ổn định.

## 6. Bảo mật và quyền riêng tư

- Không thêm bảng/cột được đọc, không nới quyền: truy vấn vẫn đi qua RLS với phiên đăng nhập hiện có. Chọn cột giảm bề mặt: không tải về trình duyệt các cột không dùng. Theo review của `agy`, các cột mã dùng sau khi tải không chứa tên người, số điện thoại hay địa chỉ cá nhân (`diachi` chỉ dùng ở bước xem trước nhập Excel, `app.js:2076`, vốn không qua `initInternal`); sẽ kiểm lại bằng quét mã trước khi chốt danh sách.
- Cache danh mục chỉ ở bộ nhớ trang, không ghi `localStorage`, không chứa bí mật.
- Thông báo lỗi đưa ra giao diện qua `showToast`/`escapeHtml` hiện có, không chèn chuỗi thô vào HTML (`INV-12`).

## 7. Kế hoạch kiểm thử

| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi JS | `test/init_core_test.js` | `buildReportSelect`: có đủ khóa `WATER_PARAMS` (đọc từ `app.js` bằng biểu thức chính quy, không chép tay), có đủ cột cố định, khử trùng, từ chối tên cột không hợp lệ; `planPages`: 0, 1, 999, 1000, 1001, 7822; `mergePages`: ghép đúng chỉ số khi trang hoàn thành đảo thứ tự, trang lỗi hay thiếu thì ném lỗi và **không** trả kết quả một phần; `dedupeById`; `verifyComplete`; kết quả không đổi khi xáo trộn thứ tự hoàn thành | Không |
| Đối chiếu cột (chống sót) | `test/init_core_test.js` + tệp mẫu `test/fixtures/view_report_results_columns.json` (chỉ **tên cột**, lập một lần bằng truy vấn đọc `information_schema`, không có dữ liệu) | Mọi cột của view **không** nằm trong danh sách chọn bị liệt vào danh sách "loại có chủ đích"; test quét `app.js`, `pipeline.js`, `ahp.js`, `idw-blind.js`, `delphi.js`, `plan-ui.js` tìm các cột bị loại xuất hiện dạng truy cập thuộc tính (`.cot`, `['cot']`, `"cot"`) và **thất bại** nếu thấy. Khi view đổi cột, cập nhật tệp mẫu và đọc lại danh sách | Không |
| Giao diện (Supabase giả) | `test/init_ui_smoke_test.js` hoặc mở rộng `plan_ui_smoke_test.js` | Module 6: các truy vấn bắt đầu cùng đợt (đếm thứ tự gọi), lỗi từng nhánh (bắt buộc: ném; SPEC-008/009: chỉ cảnh báo), cache: lần mở thứ hai không gọi lại bảng danh mục, hết hạn sau 30 phút (đồng hồ giả), lưu định mức/bảng bậc vô hiệu hóa đúng bảng, "Xóa bộ nhớ đệm" xóa cache, `analysis_runs` ba trạng thái | Không |
| Khởi động giả | `test/init_flow_test.js` (nếu tách được hàm điều phối thuần; nếu không, kiểm qua giao diện giả) | Một trang lỗi → báo lỗi, `allData` **không** được gán; lệch tổng → thử lại một lần rồi báo lỗi; `_mode` chỉ tính sau khi cả `units` và dữ liệu mẫu có mặt | Không |
| Hồi quy | Nhóm 1 của `CLAUDE.md` mục 5 | Không vỡ hành vi cũ | Không |
| Giao diện thật | Thử tay với admin + đo bằng Chrome DevTools | (a) `allData.length` = 7.822 và băm (hash) tập `id` trước/sau thay đổi trùng nhau; (b) số liệu KPI tab tổng quan và biểu đồ không đổi; (c) đo lại thời gian mở app và mở Module 6 | Đọc (không ghi) |

Mỗi lỗi sửa kèm test hồi quy; kiểm tra test **fail** khi gỡ bản sửa (mutation: bỏ khóa `id`, ghép theo thứ tự hoàn thành, gán biến toàn cục trước khi đủ trang, bỏ kiểm tổng).

## 8. Triển khai, đo đạc và quay lui

- **Thứ tự:** viết `init-core.js` và test → sửa `app.js` (A) → đo → sửa `plan-ui.js` (B) → đo; hai phần có thể commit riêng. Không migration, không đụng DB.
- **Cách đo (lặp 3 lần, lấy trung vị; cùng mạng, cùng tài khoản admin, tải lại cứng):**
  - Thời điểm `allData` được gán (từ lúc bắt đầu điều hướng) và thời điểm kết thúc lượt gọi Supabase cuối trong chuỗi khởi động, từ `performance.getEntriesByType('resource')`.
  - Thời gian `await openPlanModal()` lần đầu (nguội) và lần hai (đệm) cùng số lượt gọi mạng.
  - Số đo gốc để so: khởi động 8,8 giây; Module 6 4,5 giây với 15 lượt gọi; 7.822 dòng; 126 cột; khoảng 18,6 MB JSON chưa nén.
- **Quay lui:** hoàn tác commit (`git revert`); không có dữ liệu hay lược đồ nào bị đổi nên không cần bước SQL.

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 1 | Yêu cầu có đề cập bỏ cột hình học `geom`, `geog` của `v_csccn` và `hcm_ward_stats`. Kiểm mã: truy vấn hiện tại đã chọn đúng `id,csccn_name,capacity,ward_commune,lat,lng` và `tenXa,maXa,danSo`, **không** có cột hình học (`geom` chỉ nằm ở `risk_locations`). Cột `maphuong` được nhắc đến trong yêu cầu không có trong truy vấn hiện nay và Module 6 không dùng. | Giữ nguyên hai truy vấn này; lợi ích đến từ việc chạy song song, không phải thu hẹp cột. | Người dùng xác nhận |
| 2 | Yêu cầu tái sử dụng `risk_locations` đã nạp ở `initInternal` cho điểm nền của Module 6. Kiểm: Module 6 **không** đọc `risk_locations`; điểm nền của nó là bảng **`point_attributes`** (1.330 dòng, 27 cột, khác `risk_locations` 750 dòng, 8 cột). Hai bảng không thay thế được cho nhau. | Không tái sử dụng `risk_locations`; thay bằng cache phiên cho `point_attributes` (mục 4.3.B.3) và tải song song hai trang. | Người dùng xác nhận |
| 3 | Mục tiêu "dưới 1,5 giây" cho Module 6: lượt gọi riêng lẻ đo được 0,3 đến 2,2 giây (một lượt `analysis_runs` mất 2,2 giây dù bảng **trống**, nghĩa là do độ trễ chứ không do dung lượng). Sau khi song song, thời gian ≈ lượt chậm nhất. | Đặt cam kết "không quá 2 giây", đo lại sau khi làm; nếu `analysis_runs` vẫn chậm, xét lược đồ/chỉ mục hoặc chuyển thành đọc lười (chỉ khi cần Youden) trong spec riêng. Lần mở thứ hai nhờ cache sẽ nhanh hơn rõ rệt. | Người dùng chốt mức cam kết |
| 4 | Đường dẫn JSON trong `select` của PostgREST (`ket_qua_kiem_dinh->...`) chưa kiểm được trên dữ liệu thật vì `analysis_runs` chưa có dòng nào. | Test giả + cơ chế rơi về cách cũ có cảnh báo; kiểm lại ngay khi có lần chạy Module 3/4 đầu tiên. | Claude |
| 5 | Cache danh mục 30 phút: admin sửa danh mục ngoài modal (trực tiếp trên Supabase) rồi mở lại Module 6 trong phiên có thể thấy bản cũ. | Hiển thị giờ tải danh mục; nút "Xóa bộ nhớ đệm" xóa cache; lưu trong modal tự vô hiệu hóa. Hạn 30 phút có đổi được không? | Người dùng |
| 6 | Dữ liệu `water_reports` đổi giữa các trang khi đang tải. | Phát hiện bằng so khớp tổng, thử lại một lần, rồi báo lỗi (mục 5). Không đảm bảo ảnh chụp nhất quán tuyệt đối (cần giao dịch phía server, ngoài phạm vi). | Ghi nhận |
| 7 | Danh sách cột loại bỏ có thể vô tình bỏ cột được dùng gián tiếp (truy cập động theo chuỗi). | Test quét mã (mục 7) + `agy` rà lại danh sách trước khi chốt; kiểm tay so sánh KPI/biểu đồ/xuất Excel trước và sau. | Claude |
| 8 | `profiles` (2,2 giây) vẫn chặn khởi động. | Ngoài phạm vi; đề xuất đo riêng ở spec sau. | Người dùng |

## 10. Tiêu chí hoàn thành
- [ ] Spec được duyệt trước khi viết mã
- [ ] Test lõi + đối chiếu cột + giao diện đạt, ghi số đạt/lỗi
- [ ] Mutation: gỡ từng bản sửa thì test tương ứng thất bại
- [ ] RLS: không đổi (kiểm tay: vẫn chỉ đọc được những gì RLS cho phép với admin / thường / anon)
- [ ] Review chéo xong (Codex: đúng đắn, điều kiện đua/lỗi từng trang; `agy`: danh sách cột và dữ liệu cá nhân); từng phát hiện đã kiểm chứng
- [ ] `?v=` đã tăng; `README.md` (Triển khai + ghi chú whitelist `server.js`) đã cập nhật
- [ ] `specs/00`, `01`, `02` cập nhật nếu bị ảnh hưởng (dự kiến: không)
- [ ] Số đo trước/sau đã ghi (mục 11); tập `id` và KPI trước/sau trùng khớp
- [ ] Mục 11 đã điền

## 11. Trạng thái triển khai
- Commit: `7e98fb1` (triển khai) và bản vá ngay sau đó (cột ngưỡng, xem "Sai sót phát hiện sau triển khai"), đã push `origin/main`.
- Tệp: mới `init-core.js`, `test/init_core_test.js`, `test/fixtures/view_report_results_columns.json` (chỉ tên cột); sửa `app.js` (`fetchReportRows`, `initInternal`), `plan-ui.js` (`loadContext`, cache, `clearPlanCache`), `index.html` (`init-core.js?v=20261214a`, `app.js?v=20261214e`, `plan-ui.js?v=20261214p`), `README.md`, `CLAUDE.md` (thêm test vào nhóm 1; số spec tiếp theo là SPEC-011), `test/plan_ui_smoke_test.js`.
- Kết quả kiểm thử: `init_core_test.js` 18/18; `plan_ui_smoke_test.js` 54/54; toàn bộ nhóm 1 thoát 0; `diff stats_core.py` sạch. Kiểm tra đột biến (gỡ từng bản sửa): đều bị test bắt, trừ việc `clone` kết quả cache (biện pháp phòng thủ, chưa có test quan sát được).
- Review chéo (Codex logic, agy bảo mật): agy "OK" (không phát hiện). Codex 5 phát hiện, đã kiểm chứng từng cái: (1) `units` chỉ gửi khi được await (builder Supabase lười): ĐÚNG, đã sửa bằng `Promise.resolve(...)` và có test; (2) đối chiếu số lượng không phát hiện được chèn-và-đẩy dòng: ĐÚNG nhưng là giới hạn đã nêu ở mục 5/9 (không có snapshot phía server); giữ nguyên, Realtime bù các dòng mới; (3) lượt tải cũ ghi đè cache sau khi vô hiệu hóa: ĐÚNG, đã sửa kèm test; (4) "Xóa bộ nhớ đệm" vẫn để `ctx` cũ: ĐÚNG, nay tải lại ngữ cảnh ngay (giữ ô định mức đang nhập) kèm test; (5) `point_attributes` còn tải tuần tự 2 trang: ĐÚNG, giữ nguyên có chủ đích (xem "Khác biệt").
- Số đo (Chrome thật, tài khoản admin, mạng bàn làm việc, trang đã tải; đo riêng bước tải mẫu, đọc DB, không ghi): tuần tự cũ `select *` 4,8 đến 5,2 giây (một lần ngoại lệ 11,7 giây); song song mới 2,0 đến 3,6 giây (trung vị khoảng 3,0 giây), cùng tập 7.822 `id`, 0 ô khác giá trị ở các cột đã chọn; một trang 1.000 dòng: 480 ms (`*`) so với 300 ms (ít cột). Dung lượng JSON 18,6 MB (126 cột) xuống 13,9 MB (102 cột). Chưa đo toàn bộ chuỗi khởi động và mở Module 6 trên bản đã triển khai (cần đưa lên GitHub Pages). Ước tính: `profiles` xong ở khoảng 2,2 giây + 2,0 đến 3,6 giây tải mẫu = 4,2 đến 5,8 giây, **có thể chưa đạt mốc 4,5 giây**; phải đo lại sau khi triển khai.
- Khác biệt so với spec:
  1. Danh sách cột là 102 cột, không phải khoảng 25: `WATER_PARAMS` có 98 khóa chỉ tiêu và mã đọc hầu hết (IDW, xuất file, cảnh báo), nên dung lượng chỉ giảm khoảng 25%, lợi ích chính đến từ song song.
  2. 9 khóa `WATER_PARAMS` bắt đầu bằng chữ số (`1_1_1_tricloroetan`, `1_2_dicloroetan`, `1_2_dicloroeten`, `1_2_diclorobenzen`, `1_2_dibromo_3_cloropropan`, `1_2_dicloropropan`, `1_3_dichloropropen`, `2_4_d`, `2_4_db`) không trùng cột của view (view dùng tiền tố `t_`, ví dụ `t_2_4_d`) và `threshold_configs.param_code` cũng dùng tên `t_...`. Trước SPEC-010 các khóa này đã đọc ra `undefined` (9 chỉ tiêu hóa chất không bao giờ được chấm). SPEC-010 **giữ nguyên hành vi** (bỏ qua, có `console.warn`) và không sửa vì sửa sẽ đổi kết quả đánh giá hiển thị: cần spec riêng.
  3. `point_attributes` giữ `fetchAllRows` (2 trang tuần tự) thay vì tải trang đầu kèm đếm: không còn nằm trên đường găng vì chạy cùng đợt với các truy vấn khác (đường găng là lượt gọi chậm nhất); đổi sẽ phải thêm đường đi mới vào `fetchAllRows` dùng chung.
  4. `analysis_runs`: đường dẫn JSON `ket_qua_kiem_dinh->normalization_params` và `->roc_auc->youden->threshold` khớp với nơi Module 3/4 ghi (`app.js:4247`, `app.js:5494`), tên cột `ket_qua_kiem_dinh`, `run_time`, `mo_ta` đã đối chiếu `information_schema`; bảng 0 dòng nên chưa chạy thật được, có nhánh rơi về cách cũ nếu máy chủ từ chối cú pháp.
  5. "Xóa bộ nhớ đệm" nay còn tải lại ngữ cảnh Module 6 ngay (kết quả review).
  6. Thêm `window.planCatalogCache` (để test/chẩn đoán).
- **Sai sót phát hiện sau triển khai (đã vá):** `renderSummaryTable` (`app.js:2634`) duyệt `Object.keys(hàng)` rồi đối chiếu `thresholdMap.has(key)`, nghĩa là nó đọc cả các cột có mã ngưỡng nhưng không có trong `WATER_PARAMS` (10 cột `t_...`). Bản `7e98fb1` không chọn các cột này nên vi phạm ngưỡng của chúng sẽ không được đếm trong bảng tổng hợp (dữ liệu hiện tại không có mẫu nào vượt các ngưỡng đó nên chưa lệch số, nhưng là lỗi tiềm ẩn). Test quét mã của tôi chỉ bắt truy cập theo tên cột nên không thấy việc duyệt khóa động. Bản vá: thêm 10 cột vào `FIXED_REPORT_COLUMNS`, thêm tệp mẫu `test/fixtures/threshold_param_codes.json` (99 mã, chỉ tên) và test "mọi mã ngưỡng đều được chọn" (đã thử gỡ một cột thì test fail). Số cột chọn: 112.
- **Số đo trên GitHub Pages sau triển khai (Chrome thật, admin, đọc, bản `7e98fb1`):**
  - Dữ liệu sẵn sàng (đo bằng bộ hẹn giờ trong trang, từ lúc bắt đầu điều hướng): 3,4 và 3,5 giây (có Service Worker, 2 lần) → đạt ≤ 4,5 giây; từ lúc `profiles` xong đến khi dữ liệu sẵn sàng: 2,5 và 2,8 giây (trước đây 6,5 giây). Lần chạy nguội (xóa cache, tải lại cứng): khoảng 7,2 giây vì chính các tệp tĩnh tải chậm (`profiles` chỉ bắt đầu ở giây 3,0), không phải do bước tải dữ liệu.
  - Mở Module 6: lần đầu 0,59 giây với 15 lượt gọi (trước 4,5 giây), lần hai (cache) 0,41 giây với 3 lượt gọi (`sampling_quota_config`, hai `analysis_runs`), lần ba 0,23 giây → đạt ≤ 2,0 giây. Lưu ý: độ trễ mỗi lượt gọi lúc đo thấp hơn lần đo gốc (0,15–0,4 giây so với 0,3–2,2 giây), nên một phần cải thiện là do mạng; phần còn lại do bỏ chuỗi tuần tự.
- Việc còn mở / nợ kỹ thuật: (a) đo lại trên bản đã triển khai; (b) quyết định có sửa 9 khóa lệch `t_` (xem 2); (c) không có snapshot nhất quán phía server khi dữ liệu đổi giữa các trang (giới hạn đã chấp nhận); (d) `profiles` 2,2 giây vẫn chặn khởi động (ngoài phạm vi). Đã xử lý: (b) bởi SPEC-011. Bổ sung 2026-12-15: lỗi mạng thoáng qua (`TypeError`/`Failed to fetch`/`ERR_NETWORK_CHANGED`) khi tải Module 6 tự thử lại 1 lần sau 500 ms (`retryNet` trong `plan-ui.js`; không thử lại lỗi 400/401/403 hay lỗi có mã PostgREST; lỗi không bao giờ vào cache 30 phút); test hồi quy trong `plan_ui_smoke_test.js`.

## 12. Duyệt
Đã duyệt 2026-12-14: toàn bộ SPEC-010 (Phần A và Phần B) với mốc `≤ 4,5 giây` khi khởi động và `≤ 2,0 giây` khi mở Module 6 lần đầu. Thay đổi phạm vi sau duyệt phải cập nhật spec và xin duyệt lại.

# 00 — Các nguyên tắc bất biến của hệ thống

Trạng thái: **hiệu lực**. Cập nhật lần cuối: 2027-01-01 (SPEC-032).

Đây là các ràng buộc mà **mọi thay đổi phải giữ nguyên**. Muốn đổi một bất biến: lập spec riêng (`specs/TEMPLATE.md`), nêu lý do, được duyệt, rồi sửa tài liệu này **trong cùng đợt**. Mỗi bất biến có mã `INV-xx`, cách kiểm và nguồn để agent đối chiếu nhanh.

## A. Kiến trúc

### INV-01. Ứng dụng là tệp tĩnh trên GitHub Pages
- Giao diện chạy hoàn toàn ở trình duyệt, gọi thẳng Supabase bằng khóa **publishable** (khóa công khai; an toàn nhờ RLS). Không có máy chủ ứng dụng ở bản triển khai.
- `server.js` (Express) **chỉ để chạy local** (giữ khóa thật trong `.env`). Tệp này nằm trong `.gitignore`: thay đổi ở đó không vào git (xem INV-04).
- Chi phí vận hành mục tiêu là 0đ: kiểm chứng thống kê chạy bằng Pyodide trong trình duyệt, không thêm máy chủ Python. `stats_service/` (FastAPI) chỉ để kiểm định đối chiếu.
- Nguồn: `README.md` (mục Kiến trúc, Triển khai).

### INV-02. Tách lõi thuần (`*-core.js`) khỏi giao diện
- Mọi logic tính toán/quyết định nằm trong tệp lõi **UMD thuần JS**, không dùng `document`, `window`, `supabaseClient`, `fetch`; chạy được bằng Node.
- Lõi hiện có: `ahp-core.js`, `scoring-core.js`, `planner-core.js`, `idw-core.js`, `kriging-core.js`, `pipeline-core.js`, `delphi-import-core.js`, `report-core.js`. Phía Python: `stats_core.py` (không phụ thuộc FastAPI).
- Giao diện (`app.js`, `plan-ui.js`, `pipeline.js`, `ahp.js`, `delphi.js`, `idw-blind.js`) chỉ gọi lõi và truy cập dữ liệu; **không viết lại công thức**. Công thức R có **một** nguồn: `ScoringCore`; `planner-core.js` phụ thuộc vào nó, không nhân bản.
- Cách kiểm: `grep -nE "document\.|window\.|supabaseClient|fetch\(" *-core.js` chỉ được trả về dòng chú thích (hiện chỉ có `ahp-core.js:9`); mỗi lõi có test Node trong `test/`.

### INV-03. Zero-Hardcode đa năm
- **Không hard-code** năm kế hoạch, định mức mẫu, ngưỡng, danh sách đơn vị, trọng số trong mã. Chúng đến từ cấu hình/dữ liệu: `criteria_weights` (trọng số), `sampling_quota_config` (định mức theo năm và đơn vị), `water_units`/`ward_water_unit` (vùng cấp nước), `water_source_stations` (trạm nguồn), `point_attribute_versions` (thuộc tính hạ tầng theo `valid_year`), `normalization_params` và ngưỡng Youden lưu cùng lần chạy tham chiếu.
- **Hằng số khoa học** (độ phủ tối thiểu 50%, ngưỡng KAMET, bảng RI của Saaty, mốc CR 0,10) được đặt **một chỗ duy nhất** và dùng chung, không rải nhiều nơi.
- Năm cơ sở 2025 chỉ là **tham chiếu** (chuẩn hóa, kiểm chứng). Mã mới phải chạy cho năm kế hoạch bất kỳ ≥ 2026 mà không sửa mã. Giá trị `vung_mu`/`khoang_cach_diem` được **tính động theo năm kế hoạch** (không đóng băng theo 2025).
- Tham số chuẩn hóa (`normParams`) cố định từ lần chạy tham chiếu để điểm R so sánh được giữa các năm; mỗi kế hoạch lưu **bản chụp** trọng số và `normParams` đã dùng.

### INV-04. Tệp tĩnh mới và cache phiên bản
- Mỗi tệp JS/CSS nạp từ `index.html` mang `?v=`; **sửa tệp thì tăng `?v=`** (Service Worker và GitHub Pages cache tệp tĩnh).
- Thêm tệp tĩnh mới: thẻ trong `index.html` + dòng trong mục "Triển khai" của `README.md` + (máy local) bảng `STATIC_FILES` của `server.js`. Vì `server.js` không vào git, `README.md` phải ghi chú việc thêm whitelist này.

## B. Dữ liệu và quyền

### INV-05. RLS là lớp chặn thật; kiểm tra phía server
- **Mọi bảng `public` do ứng dụng tạo đều bật RLS** (ngoại lệ duy nhất hiện có: `spatial_ref_sys` của PostGIS, chặn ghi từ `anon`/`authenticated` bằng trigger `trg_chan_ghi`; sự kiện `rls_auto_enable` tự bật RLS cho bảng mới). Dữ liệu nghiên cứu (`monitoring_points`, `point_attributes`, `analysis_runs`, `delphi_responses`, `criteria_weights` ghi, các bảng kế hoạch Module 6...) chỉ **admin** đọc/ghi. Mẫu chính sách: `(select role from public.profiles where id = (select auth.uid()))::text = 'admin'`; mỗi bảng chỉ một chính sách *permissive* cho mỗi vai và lệnh (SPEC-029); chính sách *restrictive* là lớp chặn cộng thêm, không được gộp vào (SPEC-030, 031, 032). Dữ liệu người bệnh (`epidemic_diarrhea`) chỉ admin đọc.
- Kiểm tra quyền ở giao diện (ẩn nút `admin-only`) chỉ là tiện ích; **không được dựa vào nó để bảo vệ dữ liệu**.
- Dữ liệu từ chuyên gia ngoài hệ thống đăng nhập (AHP, Delphi vòng 2) đi qua RPC kiểm **mã bí mật theo từng chuyên gia** (thân `SECURITY DEFINER` ở lược đồ `private`, hàm trung gian cùng tên ở `public`, SPEC-030); ràng buộc nghiệp vụ được kiểm phía server (trigger `trg_validate_ahp`: ma trận vuông, đường chéo 1, nghịch đảo, giá trị trong [1/9, 9]).
- RPC chỉ đọc dùng `security invoker`, tự kiểm `role = 'admin'` bên trong, giới hạn kích thước đầu vào (ví dụ ≤ 1000 điểm), và thu hồi quyền `public`/`anon` (`revoke ... from public, anon`).
- **Chủ đích công khai (đã xác nhận):** địa chỉ và tọa độ điểm giám sát (`water_reports` cho `anon` đọc các mẫu **đã duyệt**, SPEC-032) được công khai theo yêu cầu của TT 52/2024/TT-BYT (xác nhận của chủ đề tài; chưa đối chiếu nguyên văn Thông tư). Đây **không** phải lỗ hổng; đừng "siết" mà không có spec. Dữ liệu cá nhân hộ dân (tên người) thì **không** được đưa vào các bảng này.
- Cách kiểm: mọi migration có test SQL trong giao dịch `ROLLBACK` (xem `test/sql/`).

### INV-06. Không sửa dữ liệu nghiên cứu nền 2025
- Tính năng mới **không ghi** vào `point_attributes`, `monitoring_points`, `analysis_runs` (bằng chứng kiểm chứng). Kết quả mới có bảng riêng (ví dụ `sampling_plans`). Ngoại lệ SPEC-018 đợt 3: kiểm chứng 2026 chỉ **thêm** dòng `analysis_runs` có `mo_ta` bắt đầu bằng "Nghiên cứu 2026".
- Bộ nền 2025: **1.330 điểm** (296 không đạt) từ 2.515 mẫu ngoại kiểm đã duyệt (359 mẫu không đạt). Đây là mốc chống hồi quy (xem `02`). Con số 1.297 trong đề cương là chênh lệch **chưa giải quyết**, không "sửa cho khớp" trong mã.
- Điểm thiếu `ma_xa` (7 điểm) chỉ được gán **tạm trong phiên làm việc** (RPC); không ghi đè DB.

### INV-07. Thiếu dữ liệu là `null`, không phải 0
- Thuộc tính thiếu giữ `null`. Điểm R chỉ tính khi độ phủ trọng số các tiêu chí có dữ liệu ≥ **50%**; dưới mức đó R = `null` ("không đủ dữ liệu") và điểm **không được tự động chọn** làm điểm đề xuất. R luôn nằm trong [0, 1].
- Điểm có R từng phần phải được gắn nhãn rõ khi hiển thị.

### INV-08. Kết quả tái lập được, không ngẫu nhiên
- Không dùng `RANDOM()`/`Math.random()` trong quyết định chọn điểm. Quy tắc phá thế bằng nhau cố định: R giảm dần, rồi `point_code` tăng dần.
- Mỗi lần chạy lưu bằng chứng (tham số, bản chụp trọng số, `normParams`, checksum đầu vào, phiên bản lõi).

## C. Không gian và thống kê

### INV-09. Tính toán không gian cho lô lớn dùng UTM 48N
- Khoảng cách/bán kính cho nhiều điểm tính trên hệ **phẳng UTM 48N (EPSG:32648)** (`ST_Transform(geom, 32648)` rồi `ST_DWithin`/`ST_Distance`), **không** ép `::geography` từng cặp (chậm ~7 lần, làm `authenticated` vượt giới hạn thời gian ~8 giây). Sai khác so với geography ≤ vài mét ở cự ly này.
- Hàm SQL lô lớn: lọc tọa độ rác (khung lat 8–24, lng 102–110) **trước** khi biến đổi; dữ liệu thật có dòng tọa độ vô lý và `ST_Transform` sẽ báo lỗi.
- Gọi RPC theo lô (≤ 450 điểm, tối đa 2 lô song song). Phường gán bằng tâm gần nhất khi `hcm_ward_stats.geom` là POINT; dùng `ST_Contains` nếu sau này là đa giác. Mã phường chuẩn hóa 8 chữ số (`padStart(8,'0')`).
- Tọa độ chỉ ở mức phường/xã (`do_tin_cay_toa_do = 'thap'`) và `khong_tim_thay` không được dùng để ép ràng buộc khoảng cách hay làm giàu thuộc tính không gian.

### INV-10. `stats_core.py` giữ đồng bộ hai bản
- `stats_core.py` (gốc, nạp vào Pyodide bởi `stats-worker.js`) và `stats_service/stats_core.py` (đối chiếu/FastAPI) **phải giống hệt nhau byte-by-byte**. Sửa một bản thì sửa bản kia trong cùng thay đổi.
- Cách kiểm: `diff stats_core.py stats_service/stats_core.py` không có đầu ra. Thay đổi `stats_core.py` phải chạy lại `stats_service/verify.py` và `independent_check.py`.
- Phiên bản Pyodide được **ghim** trong `stats-worker.js`; đổi phiên bản phải kiểm lại kết quả (VIF, logistic, ROC) và ghi vào `stats_service/VERIFICATION.md`.

## D. An toàn vận hành và chất lượng

### INV-11. Bí mật và dữ liệu cá nhân
- Không bao giờ đưa vào repo/prompt/fixture: `.env*`, khóa `service_role`, token `sbp_...`, khóa Gemini, tên hộ dân, dữ liệu bệnh nhân thật. Fixture kiểm thử chỉ chứa dữ liệu **tổng hợp** hoặc mã (ví dụ `test/fixtures/ward_zone.json` chỉ có mã phường và id vùng).
- Tệp trong `docs/` chứa dữ liệu gốc không đưa lên git.

### INV-12. Chống chèn mã
- Mọi chuỗi từ dữ liệu/người dùng đưa vào HTML đều qua `escapeHtml`; không nối chuỗi vào `innerHTML` mà không escape.
- Mọi ô xuất Excel/CSV bắt đầu bằng `=`, `+`, `-`, `@`, tab hoặc CR phải được vô hiệu hóa (`PlannerCore.csvSafe`).
- Tham số URL (`?expert=`) được kiểm trước khi dùng.

### INV-13. Migration an toàn và có thể kiểm
- Tệp `sql/<ten>_YYYYMMDD.sql`, **idempotent**, bảng mới bật RLS ngay trong tệp. Không có `DROP`/`DELETE`/`TRUNCATE` trên dữ liệu có sẵn nếu chưa có spec duyệt riêng.
- Tệp sinh tự động (ví dụ `water_units_seed_*.sql` từ `tools/gen_water_zones.mjs`) **không sửa tay**: sửa script sinh rồi chạy lại.
- Kiểm thử SQL: áp migration + test trong một giao dịch rồi `ROLLBACK`; chỉ commit lên DB thật khi người dùng cho phép đợt đó.

### INV-14. Quy trình thay đổi
- Spec trước, mã sau; chờ duyệt (xem `CLAUDE.md` mục 1).
- Thay đổi logic/phân quyền/DB: review chéo; kiểm chứng từng phát hiện bằng cách mở mã.
- Không commit/push khi chưa được yêu cầu; khi commit thì `git add` từng tệp, không `git add .`.

## E. Nợ kỹ thuật và ngoại lệ đã biết (không phải bất biến, đừng "tiện tay" sửa ngoài spec)

| Mục | Hiện trạng | Ghi chú |
|---|---|---|
| `app.js` | Tệp đơn khối ~330 KB chứa Module 1–5 | Tách dần theo từng spec; không refactor lớn ngoài spec |
| `get_optimized_sampling_points_v5`, `rpc_v6.sql` | Chức năng "Tối ưu vị trí" cũ: điểm ngẫu nhiên, không dùng R | Legacy; thay bằng Module 6 khi ổn định |
| Nộp mẫu qua web của tài khoản thường | Web không gửi `unit_id` nên tài khoản thường chưa nhập được Excel; quyền xem đã theo mã đơn vị (SPEC-031) | Cần spec riêng nếu muốn mở |
| Cảnh báo Supabase Advisor giữ lại | 8 mục PostGIS, 1 mục mật khẩu lộ | Lý do ở SPEC-029 mục 4.3 |
| Edge Function `hcdc-chatbot` | Dùng `service_role` mà chưa kiểm JWT người gọi | README, mục Bảo mật |
| `test/kamet_test.js` | Thoát lỗi vì thiếu `_kamet_test_data_utf8.json` (không còn trong repo) | Đã hỏng từ trước; `kamet_rules_test.js` là test thay thế đang chạy |
| N = 1.297 (đề cương) so với 1.330 (dữ liệu) | Chưa thống nhất | Chủ đề tài quyết định |
| Chưa có lần chạy Module 3/4 trong `analysis_runs` | `normParams` tính lại tại chỗ; ngưỡng Youden chưa dùng được | Module 6 lùi về Q2 và báo rõ trên giao diện |
| Dữ liệu bẩn | 14 dòng `water_reports` tọa độ vô lý; 5 dòng `risk_locations` thiếu/lệch tọa độ | Hàm SQL bỏ qua; nên dọn dữ liệu gốc |

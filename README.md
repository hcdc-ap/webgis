# HCDC-Sentinel WebGIS

Hệ thống WebGIS giám sát chất lượng nước sạch của HCDC (TP. Hồ Chí Minh): bản đồ mẫu nước đạt/không đạt, cảnh báo rủi ro bằng AI, nhập liệu kết quả xét nghiệm, và bộ công cụ nghiên cứu khoa học (Delphi/AHP, chấm điểm nguy cơ, kiểm chứng thống kê).

Trang chạy: https://hcdc-ap.github.io/webgis/

## Tài liệu

| Tài liệu | Dành cho |
|---|---|
| [HUONG_DAN_SU_DUNG.md](HUONG_DAN_SU_DUNG.md) | Cán bộ giám sát: đăng nhập, bộ lọc, bản đồ, nhập Excel, chatbot, xử lý sự cố |
| [HUONG_DAN_NGHIEN_CUU.md](HUONG_DAN_NGHIEN_CUU.md) | Nghiên cứu viên (admin): quy trình KAMET → AHP → chấm điểm → kiểm chứng thống kê → báo cáo |
| [stats_service/VERIFICATION.md](stats_service/VERIFICATION.md) | Bằng chứng kiểm định công cụ thống kê |

## Kiến trúc

```
Trình duyệt (GitHub Pages, file tĩnh, chi phí 0đ)
 ├─ index.html + app.js        giao diện bản đồ, nhập liệu, nghiên cứu
 ├─ ahp.html + ahp.js          trang chuyên gia nộp ma trận AHP (link riêng, không cần đăng nhập)
 ├─ ahp-core.js        lõi AHP (trung bình nhân, trọng số, CR) và quy tắc KAMET (Bảng 1.3 đề cương)
 ├─ scoring-core.js    lõi gộp mẫu → điểm, chuẩn hóa, điểm R, tứ phân vị (độ phủ tiêu chí tối thiểu 50%)
 ├─ stats-worker.js + stats_core.py   kiểm chứng thống kê + phân tích độ nhạy, chạy NGAY TRONG TRÌNH DUYỆT (Pyodide)
 └─ gọi trực tiếp ──► Supabase (project HCDC_Water_GIS)
                       ├─ Postgres + RLS    dữ liệu và phân quyền
                       ├─ Auth              đăng nhập
                       ├─ Edge Functions    hcdc-chatbot, generate-embeddings, gemini-proxy
                       └─ Realtime          cập nhật dữ liệu

GitHub Actions (repo hcdc-ap/EBS, workflow daily_ai_analysis.yml)
 └─ predict_ai.py hằng ngày → ghi nhận định vào ai_daily_insights
```

- **Trên GitHub Pages** ứng dụng gọi thẳng Supabase bằng khóa **publishable** (khóa công khai, an toàn nhờ RLS).
- **Khi chạy ở `localhost`**, ứng dụng đi qua `server.js` (Express) để khóa thật nằm trong `.env`, không lộ ra trình duyệt. `server.js` chỉ phục vụ danh sách file được phép (kể cả `stats-worker.js`, `stats_core.py`, `huong-dan.html`) và hai thư mục `icons/`, `vendor/`; `.env`, `server.js`, `package.json` trả 404. `server.js` nằm trong `.gitignore` (chỉ dùng chạy local).
- **Gemini AI** đi qua Edge Function `gemini-proxy`: chỉ người **đã đăng nhập** mới gọi được; khóa `GEMINI_API_KEY` nằm trong secret của Supabase.
- **Kiểm chứng thống kê** dùng Pyodide (Python/WASM) trong trình duyệt nên không cần server Python; `stats_service/` (FastAPI) vẫn giữ để chạy kiểm định công cụ (`stats_service/stats_core.py` là bản sao của `stats_core.py` ở gốc, phải giữ giống nhau). Chính sách CSP trong `index.html` phải cho phép worker tải Pyodide từ `cdn.jsdelivr.net` (`worker-src`).

## Chạy cục bộ

```bash
npm install
cp .env.example .env      # điền SUPABASE_URL, SUPABASE_ANON_KEY, GEMINI_API_KEY
npm start                 # http://localhost:3000
```

Kiểm thử không ghi vào cơ sở dữ liệu:

```bash
node test/ahp_test.js                 # AHP khớp Bảng 2.2/2.3 của đề cương
node test/kamet_rules_test.js         # quy tắc KAMET từng dòng Bảng 1.3
node test/review_fixes_test.js        # chấm điểm: độ phủ, KN01/KN08, làm tròn tọa độ...
node test/module5_test.js             # đối chiếu số liệu Tab 1/Tab 2 với DB (đọc, không ghi)
node test/tab1_fail_count_test.js
node test/sim/simulation_e2e.js       # giả lập end-to-end: KAMET → AHP → R → kiểm chứng (cần Python + sklearn/statsmodels)
cd stats_service && python verify.py && python independent_check.py
```

`module5_test.js` đang kỳ vọng 2.515 mẫu, 1.330 điểm, 296 điểm không đạt (cập nhật khi dữ liệu đổi). Các test `scoring_test.js`, `validation_test.js`, `kamet_test.js` cần nạp dữ liệu giả (`sql/*_seed_test.sql`): **không chạy trên cơ sở dữ liệu thật**; giả lập end-to-end ở trên bao phủ cùng logic mà không động vào DB.

## Dữ liệu nghiên cứu 2025 (trạng thái 12/12/2026)

- `water_reports`: 2.515 mẫu ngoại kiểm 2025 đã duyệt (359 mẫu không đạt), gộp thành **1.330 điểm** (296 không đạt); đề cương đang ghi 1.297 và sẽ được chỉnh sau khi hội đồng duyệt.
- Tọa độ đã được chuẩn hóa lại bằng geocoding; mức độ tin cậy lưu ở `point_attributes.do_tin_cay_toa_do`. Một phần tọa độ chỉ ở mức phường/xã nên được gắn cờ và có phân tích độ nhạy riêng.
- `point_attributes` (1.330 dòng): thuộc tính do đơn vị cấp nước cung cấp đang được **rà soát, xác nhận**; HQ01, HQ02, KN08, DBP01, DBP02 do hệ thống tính bằng PostGIS (bán kính 300 m). Chạy chính thức sau khi các đơn vị xác nhận xong.
- **Thứ tự chạy khi nạp lại thuộc tính:** `sync_point_attributes_20261211.sql` (**xóa toàn bộ rồi nạp lại** `point_attributes`) → `point_attributes_toa_do_tin_cay_20261211.sql` → `point_attributes_hq_dbp_20261211.sql`. Bỏ sót hai bước sau thì cờ tin cậy và HQ/DBP/KN08 sẽ trống.
- Các script SQL liên quan (chạy bằng `supabase db query --linked -f <file>`): `sync_toado_water_reports_20261211.sql`, `sync_point_attributes_20261211.sql`, `point_attributes_unknown_flags_20261211.sql`, `point_attributes_toa_do_tin_cay_20261211.sql`, `point_attributes_hq_dbp_20261211.sql`, `ahp_server_validation_20261211.sql`.
- Thư mục `docs/` (file Excel gốc có tên hộ dân, đề cương, phiếu Delphi) **không đưa lên git**.

## Triển khai

Chỉ các file giao diện được đẩy lên GitHub Pages (nhánh `main`):

`index.html`, `app.js`, `ahp.html`, `ahp.js`, `ahp-core.js`, `scoring-core.js`, `style.css`, `stats-worker.js`, `stats_core.py`, `sw.js`, `manifest.json`, thư mục `vendor/` và `icons/`, `README.md` và các file hướng dẫn.

**Không đẩy lên GitHub:** `.env`, mọi file chứa token/khóa (ví dụ `FIX.txt`), `server.js`, `node_modules`.

Sau khi đổi `app.js`/`style.css`, tăng số phiên bản `?v=` trong `index.html` để trình duyệt tải bản mới (GitHub Pages cache tệp tĩnh khoảng 10 phút).

Edge Function:

```bash
supabase functions deploy gemini-proxy --project-ref <ref> --use-api
```

## Bảo mật cơ sở dữ liệu

- Mọi bảng bật RLS. Dữ liệu nghiên cứu (`monitoring_points`, `point_attributes`, `analysis_runs`, `delphi_responses`...) chỉ admin đọc/ghi.
- Quyền ghi công khai đã được gỡ khỏi `units`, `settings`, `threshold_configs`, `hcdc_knowledge`, `epidemic_diarrhea` (xem `sql/security_hardening_20261112.sql`).
- `ai_daily_insights` vẫn cho ghi (INSERT/UPDATE) vì pipeline AI hằng ngày ghi bằng khóa ngoài. **Việc cần làm:** chuyển pipeline sang `service_role` rồi khóa nốt hai quyền này.
- `ahp_submissions`: trigger `trg_validate_ahp` (`sql/ahp_server_validation_20261211.sql`) kiểm phía server: ma trận vuông, đường chéo = 1, nghịch đảo, giá trị trong [1/9, 9], tự tính lại trọng số/CR và **từ chối CR > 0,10**; không tin kết quả do trình duyệt gửi.
- `water_reports`: bỏ chính sách cho mọi tài khoản đăng nhập chèn dữ liệu của đơn vị bất kỳ; người dùng thường chỉ ghi dữ liệu đơn vị mình.
- Chưa xử lý: Edge Function `hcdc-chatbot` dùng `service_role` mà chưa kiểm JWT người gọi; quyền admin ở giao diện kiểm phía trình duyệt (RLS mới là lớp chặn thật); Pyodide tải từ CDN chưa có SRI.
- Mật khẩu cố định cũ trong `app.js` đã được gỡ (nay kiểm `role = admin`), nhưng **vẫn còn trong lịch sử git**: nếu từng dùng lại ở nơi khác thì đổi mật khẩu.
- Không bao giờ đặt token quản trị Supabase (`sbp_...`), `service_role` hay khóa Gemini vào mã nguồn hoặc repo public.

## Lịch sử thay đổi gần đây

### 11–12/12/2026
- KAMET theo đúng Bảng 1.3 đề cương (loại chỉ khi Qqi ≤ 0,5 và Vqi ≤ 15%; vòng 1 bỏ điều kiện Vqi; vòng 2 không ghép được chuyên gia thì chuyển vòng sau).
- Chấm điểm R: độ phủ tối thiểu 50% trọng số, KN01 ra số cho hồi quy, KN08 (`gan_o_nhiem` hoặc `xam_nhap_man`), làm tròn tọa độ chống sai số nhị phân, checksum SHA-256 đầy đủ.
- Kiểm chứng thống kê: thêm hiệu chỉnh Holm, phân tích độ nhạy (kiểm chứng chéo Youden, loại tọa độ ước lượng, bootstrap theo cụm phường/xã, kiểm soát số mẫu mỗi điểm, complete-case, so ngưỡng Q3), xử lý khi chỉ có một kết cục.
- Dữ liệu 2025: chuẩn hóa tọa độ, đồng bộ `point_attributes`, tính HQ/DBP/KN08 bằng PostGIS, cờ độ tin cậy tọa độ.
- Bảo mật: gỡ mật khẩu cố định, chống XSS ở `?expert=`, trigger kiểm AHP phía server.
- `server.js` phục vụ đủ file cho Module 4; CSP cho phép worker tải Pyodide.
- Thêm bộ giả lập end-to-end `test/sim/simulation_e2e.js` (kiểm tra cả bằng đột biến mã).

### 12/11/2026

- Sửa lỗi mất kết nối dữ liệu: `leaflet.heat` tự nâng lên bản 1.0 dạng ES module nên lỗi `import`/`L.heatLayer`; đã ghim `leaflet.heat@0.2.0`.
- Bản chạy được trên GitHub Pages (gọi thẳng Supabase), Gemini qua Edge Function, kiểm chứng thống kê chạy bằng Pyodide.
- Sửa `stats_core.py`: tính VIF có hằng số tường minh để kết quả giống nhau giữa các phiên bản statsmodels.
- Sửa nhập Excel: `sample_code` là khóa duy nhất thật của bảng `water_reports`; xem trước và ghi đè đối soát theo mã mẫu.
- Service Worker không còn chặn request (hết lỗi `Failed to fetch`).
- Nút **Cảnh báo**: khi nhận định AI của ngày không có địa bàn nào, hiện thông báo rõ thay vì báo "không khớp ranh giới".
- Siết RLS; thêm bộ hướng dẫn sử dụng và nghiên cứu.

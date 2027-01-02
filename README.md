# HCDC-Sentinel WebGIS

Hệ thống WebGIS giám sát chất lượng nước sạch của HCDC (TP. Hồ Chí Minh): bản đồ mẫu nước đạt/không đạt, cảnh báo rủi ro bằng AI, nhập liệu kết quả xét nghiệm, và bộ công cụ nghiên cứu khoa học (Delphi/AHP, chấm điểm nguy cơ, kiểm chứng thống kê).

Trang chạy: https://hcdc-ap.github.io/webgis/

## Tài liệu

| Tài liệu | Dành cho |
|---|---|
| [HUONG_DAN_SU_DUNG.md](HUONG_DAN_SU_DUNG.md) | Cán bộ giám sát: đăng nhập, bộ lọc, bản đồ, nhập Excel, chatbot, xử lý sự cố |
| [HUONG_DAN_NGHIEN_CUU.md](HUONG_DAN_NGHIEN_CUU.md) | Nghiên cứu viên (admin): quy trình KAMET → AHP → chấm điểm → kiểm chứng thống kê → báo cáo |
| [stats_service/VERIFICATION.md](stats_service/VERIFICATION.md) | Bằng chứng kiểm định công cụ thống kê |
| [CLAUDE.md](CLAUDE.md) | AI Agent và người phát triển: quy tắc vận hành bắt buộc (spec trước, mã sau; tách lõi/giao diện; RLS có test `ROLLBACK`; `?v=` và whitelist) |
| [specs/00-INVARIANTS.md](specs/00-INVARIANTS.md) | Các nguyên tắc bất biến của hệ thống (đọc **trước** khi nâng cấp) |
| [specs/01-DATA-MODEL-AND-RLS.md](specs/01-DATA-MODEL-AND-RLS.md) | Lược đồ bảng, quan hệ khóa, ma trận quyền RLS (anon / thường / admin), hàm RPC |
| [specs/02-MODULES-BASELINE.md](specs/02-MODULES-BASELINE.md) | Đặc tả hiện trạng Module 1–5 và số liệu nền làm chuẩn chống hồi quy |
| [specs/SPEC-006-de-xuat-lay-mau.md](specs/SPEC-006-de-xuat-lay-mau.md) | Module 6: đề xuất và đánh giá kế hoạch lấy mẫu (đã triển khai) |
| [specs/TEMPLATE.md](specs/TEMPLATE.md) | Mẫu spec cho các nâng cấp từ `SPEC-007` trở đi |

## Kiến trúc

```
Trình duyệt (GitHub Pages, file tĩnh, chi phí 0đ)
 ├─ index.html + app.js        giao diện bản đồ, nhập liệu, nghiên cứu
 ├─ ahp.html + ahp.js          trang chuyên gia nộp ma trận AHP (link riêng + mã bí mật, qua RPC ahp_context/ahp_submit)
 ├─ delphi.html + delphi.js    trang chuyên gia chấm điểm Delphi vòng 2 (link riêng + mã bí mật)
 ├─ pipeline.js + pipeline-core.js   bảng "QUY TRÌNH TỰ ĐỘNG" (admin): điều phối nhập Delphi → KAMET → AHP → trọng số → gộp mẫu/chấm R → kiểm chứng; dừng chờ admin ở các cổng duyệt
 ├─ delphi-import-core.js      nhập CSV Google Form vòng 1
 ├─ idw-core.js, kriging-core.js, idw-blind.js   dò vùng mù giám sát bằng IDW / Kriging thường (phụ trợ, chỉ đọc; vẽ trên bản đồ ưu tiên, không đụng nội suy của bản đồ chính)
 ├─ ahp-core.js        lõi AHP (trung bình nhân, trọng số, CR) và quy tắc KAMET (Bảng 1.3 đề cương)
 ├─ scoring-core.js    lõi gộp mẫu → điểm, chuẩn hóa, điểm R, tứ phân vị (độ phủ tiêu chí tối thiểu 50%)
 ├─ stata-core.js      trình bày kết quả kiểm chứng 2026 theo bố cục Stata (không tính thống kê)
 ├─ mota-core.js       Bảng 3.1–3.5 và Sơ đồ 3.1: mô tả thực trạng ngoại kiểm 2026 (SPEC-027)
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

## Quy trình phát triển (Spec-Driven Development)

Mọi nâng cấp đi theo thứ tự **spec → duyệt → mã → kiểm thử → cập nhật spec nền**:

1. Đọc `specs/00-INVARIANTS.md` (và `01`, `02` nếu chạm dữ liệu/phân quyền/Module 1–5).
2. Sao chép `specs/TEMPLATE.md` thành `specs/SPEC-007-<ten>.md` (số tiếp theo), điền đủ và **chờ duyệt** trước khi viết mã.
3. Tách logic thuần (`*-core.js`, có test Node) khỏi giao diện (`*-ui.js`/`app.js`); bảng mới bật RLS và có test SQL chạy trong giao dịch `ROLLBACK`.
4. Tăng `?v=` trong `index.html`; thêm tệp mới vào mục "Triển khai" và whitelist `server.js`.
5. Chạy kiểm thử, ghi "Trạng thái triển khai" vào spec; cập nhật `specs/00`–`02` nếu bất biến, lược đồ hoặc đặc tả nền đổi.

Quy tắc đầy đủ cho AI Agent: [`CLAUDE.md`](CLAUDE.md).

## Chạy cục bộ

```bash
npm install
cp .env.example .env      # điền SUPABASE_URL, SUPABASE_ANON_KEY, GEMINI_API_KEY
npm start                 # http://localhost:3000
```

Kiểm thử không ghi vào cơ sở dữ liệu:

```bash
node test/ahp_test.js                 # AHP khớp Bảng 2.2/2.3 của đề cương
node test/kamet_rules_test.js         # quy tắc KAMET, I-CVI từng dòng Bảng 1.3 và mọi biên
python test/doi_chieu_2_nguoi_test.py  # sổ Excel người 1 khớp công cụ web (cần Excel trên Windows)
python test/doi_chieu_2026_test.py     # sổ Excel cho R, R_NC, kiểm chứng 2026 (cần Excel trên Windows)
node test/stata_core_test.js           # khối kết quả theo bố cục Stata
node test/review_fixes_test.js        # chấm điểm: độ phủ, KN01/KN08, làm tròn tọa độ...
node test/module5_test.js             # đối chiếu số liệu Tab 1/Tab 2 với DB (đọc, không ghi)
node test/tab1_fail_count_test.js
node test/sim/simulation_e2e.js       # giả lập end-to-end: KAMET → AHP → R → kiểm chứng (cần Python + sklearn/statsmodels)
cd stats_service && python verify.py && python independent_check.py
```

Các test không cần DB: `node test/idw_core_test.js`, `kriging_core_test.js`, `appscript_convert_test.js`, `pipeline_core_test.js`, `delphi_import_core_test.js`, `ahp_test.js`, `kamet_rules_test.js`, `review_fixes_test.js`, `tab1_fail_count_test.js`, `test/sim/simulation_e2e.js`; Python: `test/delphi_csv_test.py`.

`module5_test.js` (đọc DB thật, cần DB ở trạng thái gốc: chưa có `analysis_runs`/phiếu AHP) đang kỳ vọng 2.515 mẫu, 1.330 điểm, 296 điểm không đạt (cập nhật khi dữ liệu đổi). Các test `scoring_test.js`, `validation_test.js`, `kamet_test.js` cần nạp dữ liệu giả (`sql/*_seed_test.sql`): **không chạy trên cơ sở dữ liệu thật**; giả lập end-to-end ở trên bao phủ cùng logic mà không động vào DB.

## Dữ liệu nghiên cứu 2025 (trạng thái 12/12/2026)

- `water_reports`: 2.515 mẫu ngoại kiểm 2025 đã duyệt (359 mẫu không đạt), gộp thành **1.330 điểm** (296 không đạt); đề cương đang ghi 1.297 và sẽ được chỉnh sau khi hội đồng duyệt.
- Tọa độ đã được chuẩn hóa lại bằng geocoding; mức độ tin cậy lưu ở `point_attributes.do_tin_cay_toa_do`. Một phần tọa độ chỉ ở mức phường/xã nên được gắn cờ và có phân tích độ nhạy riêng.
- `point_attributes` (1.330 dòng): thuộc tính do đơn vị cấp nước cung cấp đang được **rà soát, xác nhận**; HQ01, HQ02, KN08, DBP01, DBP02 do hệ thống tính bằng PostGIS (bán kính 300 m). Chạy chính thức sau khi các đơn vị xác nhận xong.
- **Thứ tự chạy khi nạp lại thuộc tính:** `sync_point_attributes_20261211.sql` (**xóa toàn bộ rồi nạp lại** `point_attributes`) → `point_attributes_toa_do_tin_cay_20261211.sql` → `point_attributes_hq_dbp_20261211.sql`. Bỏ sót hai bước sau thì cờ tin cậy và HQ/DBP/KN08 sẽ trống.
- Các script SQL liên quan (chạy bằng `supabase db query --linked -f <file>`): `sync_toado_water_reports_20261211.sql`, `sync_point_attributes_20261211.sql`, `point_attributes_unknown_flags_20261211.sql`, `point_attributes_toa_do_tin_cay_20261211.sql`, `point_attributes_hq_dbp_20261211.sql`, `ahp_server_validation_20261211.sql`.
- **Đẩy thuộc tính từ Google Sheet:** `tools/appscript_point_attributes.gs` (Apps Script, cấu hình `SHEET_ID`/`SUPABASE_URL`/`SUPABASE_KEY` trong Script Properties) upsert theo `point_code`, bỏ qua ô trống để không ghi đè cột hệ thống tự tính (`gan_o_nhiem`/KN08 do PostGIS, `ma_xa`, độ tin cậy, HQ/DBP). Sau khi có điểm mới, chạy lại các SQL tính HQ/DBP.
- **Lưu ý chất lượng dữ liệu (kiểm tra 12/12/2026):** DBP01 đang đúng cho ~99,5% điểm và KN02/KN08 chỉ có vài điểm "có" nên gần như không phân biệt; `xam_nhap_man` trống hoàn toàn; `water_age_gio` trong file 2025 có 62% giá trị 24 giờ (nghi giá trị mặc định). Chạy thử trọn quy trình trên dữ liệu 2025 (trọng số giả) cho AUC ≈ 0,53, chỉ KN06 (bể chứa) có tín hiệu rõ: cần rà soát tiêu chí trước khi kết luận nghiên cứu.
- **Cơ sở cấp nước hoạt động (SPEC-012 → SPEC-015):** (**từ 29/12/2026 không chạy lại `csccn_update_2027_20261216.sql` trước khi xuất xong báo cáo năm 2026**, xem dòng SPEC-017 bên dưới) áp `sql/csccn_active_20261216.sql` (thêm `is_active`, `operational_status`, `capacity_note`, `capacity_schedule` vào `units`; `v_csccn` chỉ còn cơ sở hoạt động: 87 cơ sở) rồi `sql/csccn_update_2027_20261216.sql` (sinh bằng `tools/gen_csccn_update.py` từ `docs/dvcn2026_chuan_hoa_supabase_v2.xlsx`, không sửa tay; **ghi đè 9 trường của 89 dòng `noikiem`, sao lưu trước** vào `docs/backup_units_*.json`, tệp này không vào git). Test: `bash test/sql/run_csccn_active_test.sh` (giao dịch `ROLLBACK`). Giao diện: `csccn-core.js` (SPEC-013) lọc danh mục theo `is_active` và gắn nhãn "Dự phòng"/"Đã sáp nhập (đường ống)" nhưng vẫn tra được mẫu lịch sử; Module 6 bỏ trạm nguồn của cơ sở đã loại khi chia Đầu/Giữa/Cuối (SPEC-014, dữ liệu `water_source_stations` giữ nguyên); tổng định mức tự cập nhật theo ô đang nhập, kèm "— chưa lưu" (SPEC-015). Sau khi áp, admin cần bấm "Điền theo gợi ý" rồi "Lưu định mức" để định mức đã lưu khớp 87 cơ sở.
- **Module 6 – trạm nguồn từ `v_csccn` (SPEC-007):** áp `sql/station_source_20261214.sql` (thêm `csccn_id`, `cong_suat_m3_ngay` vào `water_source_stations` và bảng `sampling_capacity_tiers`; test: `bash test/sql/run_station_source_test.sh`, giao dịch `ROLLBACK`), rồi `sql/capacity_tiers_seed_20261214.sql` (SPEC-008: mở rộng bảng bậc và seed TT 52/2024/TT-BYT; test: `bash test/sql/run_capacity_tiers_seed_test.sh`). Thiếu bước thứ hai thì không có đề xuất định mức tự động. Sau đó áp `sql/wholesale_links_20261214.sql` (SPEC-009: bảng `water_wholesale_links`, `water_facility_adjustments`, nạp mạng lưới cấp sỉ và ngoại lệ xà lan; test: `bash test/sql/run_wholesale_links_test.sh`); thiếu bước này, mẫu mạng của nhà máy cấp sỉ nằm hết ở khu vực đặt nhà máy và 4 vùng phân phối phải nhập tay. Không thêm tệp tĩnh mới nên không cần sửa whitelist `server.js`. Bảng bậc công suất do admin nhập theo TT 52/2024/TT-BYT, hệ thống không có số sẵn.
- **Công suất 15 cơ sở (SPEC-017):** **Từ 29/12/2026 không chạy lại tệp này trước khi xuất xong báo cáo năm 2026:** nó ghi đè công suất 2026 đang dùng (SPEC-017, mục 7). Khi cài mới: áp `sql/csccn_capacity_cnat_20261224.sql` **sau** `station_source_20261214.sql` và sau khi đã nạp trạm nguồn (tệp cập nhật cả `units` lẫn `water_source_stations`, dừng nếu không đủ 15 + 15 dòng). Tổng `v_csccn` ngay sau khi áp là 3.813.756 m³/ngđ; số hiện hành đã đổi ngày 29/12/2026, xem SPEC-017 mục 7. Sao lưu ở `docs/HoidongNCKH/_workspace_5TV/_private_backups/`, không vào git. **Chạy lại `csccn_update_2027_20261216.sql` sẽ ghi đè các công suất này: phải chạy tiếp `csccn_capacity_cnat_20261224.sql`.** Công suất đổi làm số mẫu gợi ý đổi. **Hiện chưa bấm "Điền theo gợi ý" cho năm 2027:** gợi ý lấy công suất từ `v_csccn`, đang là số 2026. Khi công suất 2027 đã được xác minh và cập nhật thì bấm "Điền theo gợi ý" rồi "Lưu định mức" lại.
- **Kênh Google Form tự động (SPEC-019):** `sql/delphi_tu_dong_20261225.sql`, sau SPEC-018 đợt 1; phần Google ở `tools/appscript_delphi_tu_dong.gs` (cách cài: `HUONG_DAN_NGHIEN_CUU.md`, mục Quy trình tự động). Không có tệp tĩnh mới.
- **Bộ dữ liệu nghiên cứu 2026 (SPEC-018 đợt 2):** `sql/research_protocol_20261225.sql`, sau SPEC-019, rồi tệp nạp 462 điểm (riêng tư, không ở repo). **Áp SQL trước khi đưa web lên.** Phần Google ở `tools/appscript_thuoc_tinh_2026.gs`: tạo dự án Apps Script riêng, không gắn với trang tính.
- **XR08 và kiểm chứng 2026 (SPEC-018 đợt 3):** `sql/research_validation_20261225.sql`, sau `research_protocol_20261225.sql` (chạy lại tệp đó thì phải chạy lại tệp này), rồi tệp nạp lớp ranh (tạo bằng script ngoại tuyến). **Áp SQL trước khi đưa web lên.** Không có tệp tĩnh mới. Ranh từ OpenStreetMap: © OpenStreetMap contributors, ODbL.
- **Công cụ bám đề cương (SPEC-021):** `sql/research_bam_de_cuong_20261226.sql`, sau hai tệp `research_protocol_20261225.sql` và `research_validation_20261225.sql` (chạy lại một trong hai thì phải chạy lại tệp này). **Áp SQL trước khi đưa web lên và trước khi dán hai Apps Script mới:** CSDL từ chối script `Data_2026` bản cũ. `delphi.html` nạp thêm `delphi-import-core.js` (tệp đã có).
- **Delphi – AHP theo đề cương (SPEC-018 đợt 1):** chạy lại `sql/delphi_round2_20261212.sql` và `sql/ahp_server_validation_20261211.sql` (đã sửa), rồi `sql/delphi_ahp_de_cuong_20261225.sql`. **Áp SQL trước, đưa tệp tĩnh lên sau** (giao diện mới gọi `save_criteria_weights` và ghi các cột mới). Test: `bash test/sql/run_delphi_ahp_de_cuong_test.sh` (giao dịch `ROLLBACK`). Đối chiếu hai người: nút **Xuất đối chiếu** rồi `python tools/doi_chieu_2_nguoi.py` (xem đầu tệp). Không thêm tệp tĩnh nên không cần sửa whitelist `server.js`.
- **Chốt KAMET trong một giao dịch (SPEC-025):** `sql/kamet_commit_20261230.sql`, sau SPEC-018 đợt 1. **Áp SQL trước khi đưa web lên** (nút chốt KAMET gọi `commit_kamet`). Không có tệp tĩnh mới. Test: `bash test/sql/run_kamet_commit_test.sh`.
- **Delphi theo đề cương 01/2027 (SPEC-036 giai đoạn A):** `sql/de_cuong_a_20270102.sql`, **rồi chạy lại `sql/boc_ham_definer_20261231.sql`**. **Áp SQL trước khi đưa web lên** (bảng điều phối đọc hai cột mới). AHP đóng cho tới khi chốt danh sách tiêu chí (giai đoạn B). Dán lại hai Apps Script của form, chạy `suaForm`. Quay lui: `sql/de_cuong_a_20270102_quay_lui.sql`, rồi chạy lại `boc_ham_definer`. Không có tệp tĩnh mới.
- **Chốt danh sách AHP, AHP nộp tối đa hai lần (SPEC-036 giai đoạn B):** `sql/de_cuong_b_20270102.sql`, sau giai đoạn A, **rồi chạy lại `sql/boc_ham_definer_20261231.sql`**. **Áp SQL trước khi đưa web lên** (web đọc cột `lan_nop`). Dán lại Apps Script kênh tự động (chữ trong thư đổi). Test: `bash test/sql/run_de_cuong_b_test.sh`. Quay lui: `sql/de_cuong_b_20270102_quay_lui.sql` rồi `boc_ham_definer`; tệp này từ chối khi đã có phiếu AHP lần 2. Không có tệp tĩnh mới.
- **Chấm điểm, khóa, kiểm chứng theo đề cương 01/2027 (SPEC-036 giai đoạn C):** `sql/de_cuong_c_20270102.sql`, sau giai đoạn B, **rồi chạy lại `sql/boc_ham_definer_20261231.sql`**. **Áp SQL trước khi đưa web lên** (web ghi `research_nhat_ky_cham`, đọc `research_ra_ket_luan`). Test: `bash test/sql/run_de_cuong_c_test.sh`. Quay lui: `sql/de_cuong_c_20270102_quay_lui.sql` rồi `boc_ham_definer`; tệp này từ chối khi đã có kết luận được rà. Không có tệp tĩnh mới.
- **Phân quyền (SPEC-029 đến 032):** sau mọi migration ở trên, chạy đúng thứ tự `sql/advisor_20261231.sql` → `sql/boc_ham_definer_20261231.sql` → `sql/xem_mau_theo_don_vi_20261231.sql` → `sql/mau_cho_duyet_20270101.sql`. Chạy lại tệp đầu thì chạy lại các tệp sau; chạy lại migration tạo hàm `ahp_*`, `delphi_*`, `research_*` thì chạy lại `boc_ham_definer`. **Đưa web lên trước `mau_cho_duyet`.** Quay lui theo thứ tự ngược lại. Test: bốn tệp `test/sql/run_*_test.sh` cùng tên.
- Thư mục `docs/` (file Excel gốc có tên hộ dân, đề cương, phiếu Delphi) **không đưa lên git**.

## Triển khai

Chỉ các file giao diện được đẩy lên GitHub Pages (nhánh `main`):

`index.html`, `app.js`, `style.css`, `sw.js`, `manifest.json`, `huong-dan.html`; Module 1–2: `ahp.html`, `ahp.js`, `ahp-core.js`, `delphi.html`, `delphi.js`, `delphi-import-core.js`, `pipeline.js`, `pipeline-core.js`; Module 3: `water-value-core.js` (SPEC-016), `scoring-core.js`, `idw-core.js`, `kriging-core.js`, `idw-blind.js`; Module 4: `stats-worker.js`, `stats_core.py`, **`stata-core.js`** (SPEC-026: khối kết quả theo bố cục Stata; máy chạy local phải thêm `'/stata-core.js': 'stata-core.js'` vào `STATIC_FILES` của `server.js`); **Module 5: `mota-core.js`** (SPEC-027; máy chạy local phải thêm `'/mota-core.js': 'mota-core.js'` vào `STATIC_FILES` của `server.js`); **Module 6: `init-core.js`, `planner-core.js`, `plan-ui.js`**; **SPEC-022: `report-core.js`** (báo cáo Mẫu số 03; máy chạy local phải thêm `'/report-core.js': 'report-core.js'` vào `STATIC_FILES` của `server.js`); **SPEC-013: `csccn-core.js`** (lọc/gắn nhãn cơ sở cấp nước hoạt động; máy chạy local phải thêm `'/csccn-core.js': 'csccn-core.js'` vào `STATIC_FILES` của `server.js`, tệp này không vào git); thư mục `vendor/` và `icons/`, `README.md` và các file hướng dẫn, `CLAUDE.md`, thư mục `specs/`.

> **SPEC-016:** `water-value-core.js` là tệp tĩnh mới; thêm `'/water-value-core.js': 'water-value-core.js'` vào `STATIC_FILES` của `server.js` trên máy chạy local. Migration `sql/view_danh_gia_20261224.sql` đã áp lên DB ngày 24/12/2026 (view `view_report_results` thêm nhãn `Chưa đánh giá`).

> **Quy tắc khi thêm tệp tĩnh mới:** (1) thêm thẻ `<script>`/`<link>` kèm `?v=` trong `index.html`; (2) thêm vào danh sách trên; (3) thêm vào bảng **`STATIC_FILES` của `server.js`** nếu chạy local. `server.js` nằm trong `.gitignore` (không vào git), nên bước (3) **phải làm tay trên từng máy chạy local**: quên bước này thì trang chạy được trên GitHub Pages nhưng lỗi 404 khi chạy `npm start`. Hiện `server.js` cần có `/planner-core.js` và `/plan-ui.js` cho Module 6.

**Không đẩy lên GitHub:** `.env`, mọi file chứa token/khóa (ví dụ `FIX.txt`), `server.js`, `node_modules`.

Sau khi đổi `app.js`/`style.css`, tăng số phiên bản `?v=` trong `index.html` để trình duyệt tải bản mới (GitHub Pages cache tệp tĩnh khoảng 10 phút).

Edge Function:

```bash
supabase functions deploy gemini-proxy --project-ref <ref> --use-api
```

## Bảo mật cơ sở dữ liệu

- Mọi bảng bật RLS. Dữ liệu nghiên cứu (`monitoring_points`, `point_attributes`, `analysis_runs`, `delphi_responses`...) chỉ admin đọc/ghi.
- Quyền ghi công khai đã được gỡ khỏi `units`, `settings`, `threshold_configs`, `hcdc_knowledge`, `epidemic_diarrhea` (xem `sql/security_hardening_20261112.sql`).
- `ai_daily_insights` chỉ `service_role` ghi được; pipeline AI hằng ngày dùng khóa này.
- `epidemic_diarrhea` (dữ liệu người bệnh) chỉ admin và `service_role` đọc được (`sql/advisor_20261231.sql`, SPEC-029).
- `ahp_submissions`: trigger `trg_validate_ahp` (`sql/ahp_server_validation_20261211.sql`) kiểm phía server: ma trận vuông, đường chéo = 1, nghịch đảo, giá trị trong [1/9, 9], tự tính lại trọng số/CR; từ SPEC-036 ghi cả CR > 0,10 để đếm số chuyên gia phải xem lại, bước tổng hợp mới loại; không tin kết quả do trình duyệt gửi.
- `water_reports`: bỏ chính sách cho mọi tài khoản đăng nhập chèn dữ liệu của đơn vị bất kỳ; người dùng thường chỉ ghi dữ liệu đơn vị mình.
- Edge Function `hcdc-chatbot` chạy bằng `service_role` nên tự kiểm người gọi: chỉ admin và tài khoản đã gán đơn vị (SPEC-033). Nên tắt tự đăng ký trong Supabase (Authentication → Sign In / Providers).
- Edge Function `generate-embeddings` chỉ chạy với khóa `service_role` (SPEC-034). Khi thêm mục vào `hcdc_knowledge`: chạy hàm trong Supabase Dashboard với vai trò `service role`, lặp lại đến khi báo đã nạp xong.
- Chưa xử lý: quyền admin ở giao diện kiểm phía trình duyệt (RLS mới là lớp chặn thật); Pyodide tải từ CDN chưa có SRI.
- Mật khẩu cố định cũ trong `app.js` đã được gỡ (nay kiểm `role = admin`), nhưng **vẫn còn trong lịch sử git**: nếu từng dùng lại ở nơi khác thì đổi mật khẩu.
- Không bao giờ đặt token quản trị Supabase (`sbp_...`), `service_role` hay khóa Gemini vào mã nguồn hoặc repo public.

## Lịch sử thay đổi gần đây

### 12/12/2026
- Quy trình tự động Delphi → AHP → chấm điểm (bảng điều phối, trang Delphi vòng 2, AHP qua RPC có mã bí mật, nhập CSV vòng 1); tự thử lại 1 lần khi lỗi mạng tạm thời ở các bước ghi.
- Thêm dò vùng mù giám sát bằng IDW và Kriging thường (kiểm chứng chéo, ô mù ưu tiên, xuất CSV, lưu bằng chứng vào `analysis_runs` với mô tả "Phụ trợ - …"); Tab Kết quả chỉ lấy run Module 3/4.
- Script Apps Script đẩy thuộc tính điểm theo upsert.

### 11–12/12/2026
- KAMET theo Bảng 1.3 đề cương sau rà soát (SPEC-018): vòng 1 chỉ để phản hồi, kết luận sau vòng 2 (giữ, loại, không đồng thuận, dự trữ), kèm I-CVI, S-CVI/Ave, tính khả thi và khả năng đo lường.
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

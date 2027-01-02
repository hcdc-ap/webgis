# CLAUDE.md — Quy tắc vận hành cho AI Agent (HCDC-Sentinel WebGIS)

Tài liệu này **bắt buộc** với mọi AI Agent làm việc trong kho mã này. Nó bổ sung (không thay thế) các quy tắc chung ở `~/.claude/CLAUDE.md`. Khi mâu thuẫn, quy tắc **chặt hơn** thắng.

## 0. Bắt đầu mỗi phiên làm việc

1. **Đọc `specs/00-INVARIANTS.md` trước khi làm bất cứ việc gì** (đọc, không tóm tắt theo trí nhớ). Mọi thay đổi không được vi phạm bất biến ở đó.
2. Nếu việc chạm tới dữ liệu hoặc phân quyền: đọc thêm `specs/01-DATA-MODEL-AND-RLS.md`.
3. Nếu việc chạm tới Module 1–5 (Delphi/KAMET, AHP, chấm điểm R, kiểm chứng thống kê, kết quả nghiên cứu, IDW/Kriging): đọc `specs/02-MODULES-BASELINE.md`. Nếu chạm Module 6 (đề xuất lấy mẫu): đọc `specs/SPEC-006-de-xuat-lay-mau.md`.
4. Chỉ đọc thêm mã nguồn sau khi đã đọc các tài liệu trên.

## 1. Quy trình bắt buộc: Spec trước, mã sau (SDD)

Với **mọi thay đổi hành vi, lược đồ CSDL, RLS/phân quyền, công thức tính điểm, hoặc thêm tệp tĩnh**:

1. Lập `specs/SPEC-XXX-<ten-ngan>.md` từ `specs/TEMPLATE.md` (số `XXX` tăng dần; hiện tại tiếp theo là `SPEC-037`).
2. **Dừng lại và chờ người dùng duyệt spec.** Không viết mã, không chạy migration, không sửa DB trước khi có chữ "duyệt" (hoặc tương đương) cho đúng spec đó. Duyệt spec này không có nghĩa là duyệt spec khác.
3. Viết mã **đúng phạm vi spec**. Phát sinh ngoài phạm vi thì cập nhật spec và xin duyệt lại, không tự mở rộng.
4. Khi xong: ghi vào spec mục "Trạng thái triển khai" (commit, kết quả test, việc còn mở) và, nếu bất biến hoặc đặc tả nền thay đổi, cập nhật `00`/`01`/`02` **trong cùng đợt**.

**Ngoại lệ hẹp (không cần spec):** sửa chính tả/câu chữ, CSS thuần, tài liệu, và lỗi hiển thị nhỏ không đổi dữ liệu hay công thức. Nếu nghi ngờ, coi như cần spec.

**Điều kiện chặn (ưu tiên hơn ngoại lệ):** nếu trong lúc sửa phát hiện phải đụng tới **công thức tính toán, truy vấn DB/RLS, hoặc luồng xử lý dữ liệu**, thì **dừng ngay, không sửa tiếp**, báo cho người dùng và lập `SPEC-XXX` (chờ duyệt) trước. Phần đã lỡ sửa trong cùng thay đổi phải hoàn tác hoặc đưa vào spec.

## 2. Kiến trúc: tách logic thuần khỏi giao diện

- Logic tính toán/quyết định nằm trong tệp **`*-core.js`** thuần JS (UMD, chạy được bằng Node): **không** dùng `document`, `window`, `supabaseClient`, `fetch`. Ví dụ: `ahp-core.js`, `scoring-core.js`, `planner-core.js`, `idw-core.js`, `kriging-core.js`, `pipeline-core.js`, `delphi-import-core.js`.
- Giao diện và truy cập dữ liệu nằm trong `*-ui.js`, `app.js`, `pipeline.js`, `ahp.js`, `delphi.js`. Giao diện **gọi** lõi, không viết lại công thức.
- Mỗi lõi có test Node không cần DB (`test/*_test.js`). Thêm logic vào lõi thì thêm test cùng lúc; sửa lỗi thì thêm test hồi quy bắt được lỗi đó (kiểm tra test thật sự fail khi bỏ bản sửa).
- Tính nhiều điểm hoặc tính theo năm: không hard-code năm, định mức, ngưỡng (xem INV về Zero-Hardcode).

## 3. Cơ sở dữ liệu, RLS và kiểm thử SQL

- Migration đặt ở `sql/<ten>_YYYYMMDD.sql`, viết **idempotent** (`if not exists`, `drop policy if exists`...). Bảng mới **bật RLS** và có chính sách rõ ràng; mặc định chỉ admin đọc/ghi cho dữ liệu nghiên cứu.
- Mọi migration/RLS/RPC mới **phải có test SQL** trong `test/sql/` theo mẫu `run_sampling_plan_test.sh` + `sampling_plan_test.sql`: áp migration và test trong **một giao dịch rồi `ROLLBACK`** (`supabase db query --linked -f ...`). Test phải kiểm: admin được, người dùng thường bị chặn, `anon` bị chặn, giới hạn đầu vào, ràng buộc `check`.
- **Chỉ áp migration thật (commit) lên Supabase khi người dùng cho phép rõ cho đợt đó**, sau khi test `ROLLBACK` đạt. Không `DROP`/`DELETE`/`TRUNCATE` dữ liệu có sẵn khi chưa được duyệt riêng.
- Test thủ công trên DB thật chỉ ghi vào bảng mới của tính năng, và **phải dọn sạch ngay sau khi test**; kiểm tra số dòng trước/sau.
- Migration có `create or replace` một trong 23 hàm `ahp_*`, `delphi_*`, `research_*` ở `public`: chạy lại `sql/boc_ham_definer_20261231.sql` ngay sau đó (SPEC-030).
- Hàm SQL xử lý lô lớn: dùng UTM 48N (EPSG:32648) cho khoảng cách, lọc tọa độ rác, đo thời gian trên dữ liệu thật (role `authenticated` có giới hạn thời gian ~8 giây).

## 4. Tệp tĩnh, phiên bản cache và triển khai

- Ứng dụng là **tệp tĩnh trên GitHub Pages**; Service Worker (`sw.js`) cache theo `?v=`. **Mỗi lần sửa một tệp JS/CSS được nạp từ `index.html`, tăng `?v=` của đúng tệp đó trong `index.html`** (kể cả khi chỉ đổi một dòng).
- **Thêm tệp tĩnh mới** thì: (a) thêm thẻ `<script>`/`<link>` có `?v=` trong `index.html`; (b) thêm vào danh sách tệp triển khai trong mục "Triển khai" của `README.md`; (c) thêm vào bảng `STATIC_FILES` của `server.js`. **`server.js` nằm trong `.gitignore` (chỉ chạy local)**, nên thay đổi ở đó **không vào git**: bắt buộc ghi chú trong `README.md` rằng tệp mới cần được thêm vào whitelist `server.js` trên máy chạy local.
- Không đưa vào repo: `.env*`, khóa/token (`sbp_...`, `service_role`, khóa Gemini), `*.xlsx`, dữ liệu thật có thông tin hộ dân, thư mục `docs/` chứa dữ liệu gốc.

## 5. Kiểm thử trước khi báo "xong"

Chạy và báo kết quả thật (số đạt/lỗi), không suy đoán:

**Nhóm 1 — không cần DB, chạy mặc định:**

```bash
node test/ahp_test.js && node test/kamet_rules_test.js && node test/review_fixes_test.js
node test/idw_core_test.js && node test/kriging_core_test.js && node test/pipeline_core_test.js
node test/delphi_import_core_test.js && node test/appscript_convert_test.js && node test/tab1_fail_count_test.js
node test/planner_core_test.js && node test/plan_ui_smoke_test.js      # Supabase giả, không gọi mạng
node test/init_core_test.js                                                # SPEC-010: tải song song, cột select, cache (không cần DB)
node test/water_params_test.js                                             # SPEC-011: WATER_PARAMS khớp 99 mã ngưỡng, huy hiệu tỷ lệ đạt
node test/appscript_delphi_form_test.js                                   # SPEC-018: script sửa Google Form vòng 1 (FormApp giả)
node test/appscript_delphi_tu_dong_test.js && node test/pipeline_ui_smoke_test.js   # SPEC-019: kênh form tự động (Google giả), mở bảng không tự chốt
node test/scoring_core_test.js && node test/appscript_thuoc_tinh_test.js && node test/nghien_cuu_ui_smoke_test.js   # SPEC-018 đợt 2: R, R_NC, khóa, trang Data_2026
node test/sql_where_test.js                                               # hàm research_*: UPDATE/DELETE phải có WHERE (kênh API từ chối, test SQL không bắt được)
node test/report_core_test.js                                             # SPEC-022: báo cáo Mẫu số 03 (TT 67/2026), đủ thẻ của mẫu Google Docs
node test/csccn_core_test.js && node test/csccn_history_test.js           # SPEC-013: lọc/gắn nhãn cơ sở hoạt động, hồi quy tra cứu mẫu lịch sử
node test/chatbot_quyen_test.js                                            # SPEC-033, 034, 035: chatbot chỉ cho tài khoản được cấp, đếm đủ mẫu không đạt và ca tiêu chảy (Supabase, Gemini giả)
node test/delphi_ui_smoke_test.js                                         # SPEC-036: phiếu vòng 2 không chọn sẵn điểm vòng 1
node test/ahp_ui_smoke_test.js                                            # SPEC-025: phiếu AHP cũ khôi phục theo mã tiêu chí
python test/stats_research_test.py                                        # SPEC-018 đợt 3: kiểm chứng 2026 trên kết cục giả (cần scipy, statsmodels, sklearn)
node test/stata_core_test.js                                              # SPEC-026: khối kết quả theo bố cục Stata, khớp ví dụ trong tài liệu Stata (cần Python)
node test/mota_core_test.js                                               # SPEC-027: Bảng 3.1–3.5 mô tả thực trạng 2026 trên dữ liệu giả
python test/doi_chieu_2026_test.py                                        # SPEC-026: sổ Excel tự động khớp webapp (cần Excel trên Windows, khoảng 1 phút)
diff stats_core.py stats_service/stats_core.py                          # phải không có khác biệt
```

**Nhóm 2 — chạm DB thật, chỉ chạy khi người dùng cho phép đợt đó:**

```bash
bash test/sql/run_sampling_plan_test.sh   # migration + test trong giao dịch ROLLBACK, không để lại gì
bash test/sql/run_delphi_tu_dong_test.sh  # SPEC-019: khóa kênh, phiếu form, trạng thái gửi thư (ROLLBACK)
bash test/sql/run_research_protocol_test.sh   # SPEC-018 đợt 2, 3: bộ dữ liệu, đồng bộ, khóa, lớp ranh, mở kết cục (ROLLBACK)
bash test/sql/run_research_mo_ta_test.sh  # SPEC-027: mô tả 2026, phần có kết quả chỉ ra sau khi đã mở (ROLLBACK)
bash test/sql/run_de_cuong_a_test.sh      # SPEC-036 A: cổng AHP, nhóm chuyên gia, quay lui (ROLLBACK)
bash test/sql/run_de_cuong_b_test.sh      # SPEC-036 B: BP chỉ ngoại kiểm, chốt danh sách AHP, nộp AHP tối đa hai lần, quay lui (ROLLBACK)
bash test/sql/run_de_cuong_c_test.sh      # SPEC-036 C: nhật ký chấm, điều kiện khóa, mã băm khi mở, rà kết luận, quay lui (ROLLBACK)
bash test/sql/run_kamet_commit_test.sh    # SPEC-025: chốt KAMET một giao dịch (ROLLBACK)
bash test/sql/run_boc_ham_definer_test.sh # SPEC-030: 23 hàm bọc qua private cho kết quả y hệt, chặn tự duyệt mẫu (ROLLBACK)
bash test/sql/run_xem_mau_theo_don_vi_test.sh # SPEC-031: mọi tài khoản thấy đúng mẫu đơn vị mình (ROLLBACK)
bash test/sql/run_mau_cho_duyet_test.sh   # SPEC-032: anon chỉ đọc mẫu đã duyệt (ROLLBACK)
bash test/sql/run_advisor_test.sh         # SPEC-029: ma trận quyền ba vai, quay lui (ROLLBACK)
node test/sim/quy_trinh_db_rollback.js    # toàn quy trình Delphi -> kiểm chứng, giao dịch ROLLBACK, so dấu vết DB trước/sau
node test/sim/nghien_cuu_2026_db_rollback.js   # bộ 2026 giả 462 điểm: khóa -> mở kết cục -> kiểm chứng, tính lại độc lập (ROLLBACK)
node test/module5_test.js                 # chỉ đọc; kỳ vọng số liệu nền 2025 (xem 02)
node test/scoring_test.js                 # dùng dữ liệu mô phỏng và có bước dọn; đọc kỹ trước khi chạy
node test/validation_test.js              # tương tự, có dữ liệu mô phỏng
```

Nếu số liệu nền 2025 đổi có chủ đích thì cập nhật cả `test/module5_test.js` lẫn `02` trong cùng spec.

## 6. Review chéo, commit và an toàn

- Thay đổi logic, phân quyền, truy vấn DB, migration: review chéo theo `~/.claude/CLAUDE.md` (`xreview.mjs`; đường dẫn `.sql`/RLS/auth thì cả hai reviewer). Tự kiểm chứng từng phát hiện bằng cách mở mã; không sửa theo gợi ý mù.
- **Không commit/push trừ khi người dùng yêu cầu.** Khi được yêu cầu, **chỉ `git add` từng tệp thuộc thay đổi** (không `git add .` / `-A`) vì cây làm việc thường có tệp clip, `.docx` và `README.md` đang sửa dở không liên quan.
- Không đọc/sao chép `.env*`. Không đưa khóa, dữ liệu cá nhân hoặc dữ liệu thật vào prompt gửi dịch vụ ngoài, fixture kiểm thử hay tài liệu.
- Báo cáo trung thực: nêu rõ bước nào chưa kiểm tra, rủi ro còn lại, và số liệu đo được (không làm tròn thành "đã ổn").

## 7. Ngôn ngữ và trình bày

Tài liệu, thông báo giao diện và commit viết **tiếng Việt có dấu**; tên cột/biến giữ nguyên theo lược đồ. Không thêm emoji vào tài liệu trừ khi tệp đó đã dùng.

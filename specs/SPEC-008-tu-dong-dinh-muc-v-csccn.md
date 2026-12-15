# SPEC-008 — Tự động đề xuất định mức theo TT 52/2024/TT-BYT từ `v_csccn`

| Mục | Giá trị |
|---|---|
| Trạng thái | **Đã triển khai (mã, test, review)**; chuyển giao: migration seed `sql/capacity_tiers_seed_20261214.sql` **chưa áp DB thật**, chờ chủ đề tài cho phép |
| Ngày lập / cập nhật | 2026-12-14 |
| Người đề xuất | Claude, theo yêu cầu của chủ đề tài |
| Người duyệt | Chủ đề tài, 2026-12-14. Chốt: (1) giữ `floor` cho bậc ≥ 30.000, không ép số khớp 449 (chênh 12 mẫu do cơ cấu cơ sở trong `v_csccn` khác Phụ lục II); (2) bảng định mức luôn hiện đủ 22 khu vực, 4 khu vực không có cơ sở hiện "0 trạm nguồn (vùng phân phối)" để admin tự nhập mẫu mạng; cột gợi ý tách số mẫu bể (Đầu) và hộ dân (mạng); (3) triển khai tuần tự migration → lõi → giao diện + review chéo |
| Liên quan | `SPEC-006` (đổi quyết định 1), `SPEC-007` (mở rộng bảng bậc), `00-INVARIANTS.md` (INV-03 Zero-Hardcode), `01-DATA-MODEL-AND-RLS.md` mục 2.3 |

## 1. Bối cảnh và mục tiêu

Sau `SPEC-007`, admin vẫn phải bấm nạp trạm, lưu, nhập bảng bậc rồi bấm "Điền sẵn". Chủ đề tài yêu cầu **tự động hoàn toàn**: mở Module 6 là có sẵn công suất và số mẫu đề xuất theo Phụ lục II – Tiêu chí chọn mẫu thử nghiệm (áp dụng Điều 4, Điều 5 TT 52/2024/TT-BYT); admin chỉ sửa khi cần.

Mục tiêu đo được: mở Module 6 năm kế hoạch bất kỳ chưa có định mức lưu thì sau một lần tải (dưới 5 giây) bảng định mức đã điền đủ cho mọi khu vực có cơ sở, kế hoạch chạy được ngay, và tổng số mẫu đề xuất được đối chiếu với Phụ lục II.

## 2. Phạm vi

**Trong phạm vi:**
- Seed bảng bậc công suất theo Phụ lục II (dữ liệu trong DB, có nguồn trích dẫn, admin sửa được).
- Mở rộng lược đồ bảng bậc để biểu diễn "mẫu bể" và "mỗi 15.000 m³ tăng thêm".
- Khi mở Module 6: tự đọc `v_csccn`, ghép phường sang khu vực cấp nước, điền sẵn đề xuất.
- Cho kế hoạch chạy bằng định mức đề xuất khi năm đó chưa có bản ghi trong `sampling_quota_config`, kèm biểu ngữ cảnh báo.
- Đổi nhãn "Đơn vị cấp nước" thành "Khu vực cấp nước" trên giao diện Module 6.

**Ngoài phạm vi:**
- Mục 5 (đơn vị sử dụng nước) và mục 6 (hộ tự khai thác) của Phụ lục II: tách riêng, không gộp vào định mức tự động của `v_csccn`.
- Mô hình hóa hệ số riêng từng cơ sở (xem 5.4): chỉ cho admin chỉnh tay theo khu vực.
- Ghi tự động vào `sampling_quota_config` (đề xuất chỉ nằm trong bộ nhớ trình duyệt cho đến khi admin bấm lưu).
- Sửa `v_csccn`, `units`, `hcm_ward_stats`.

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên / đề xuất đổi |
|---|---|---|
| `SPEC-006` mục 2, quyết định 1 ("không có số mặc định trong mã") | **Đề xuất đổi.** Kế hoạch được chạy bằng định mức đề xuất khi chưa có định mức lưu | Con số vẫn nằm trong DB (bảng bậc), không nằm trong mã. Nội dung mới: "Nếu năm Y chưa có dòng nào trong `sampling_quota_config`, dùng định mức đề xuất tự động, ghi rõ nguồn trong `sampling_plans`" |
| INV-03 Zero-Hardcode | Con số pháp lý (bậc công suất) | Seed bằng migration có điều khoản trích dẫn; mã chỉ đọc bảng, không có hằng số bậc |
| `SPEC-007` mục 4.1 (bảng `sampling_capacity_tiers`) | Thêm cột; đổi cách tra bảng theo năm | Xem 4.1 |
| INV-05 | `v_csccn` công khai | Không đổi; chỉ đọc cột công khai |

## 4. Thiết kế

### 4.1 Dữ liệu và RLS
Migration `sql/capacity_tiers_seed_20261214.sql` (idempotent; **chỉ thêm cột và dòng seed, không sửa dòng có sẵn**; bảng hiện 0 dòng):
- `sampling_capacity_tiers` thêm: `so_mau_be integer not null default 1 check (>= 0)` (mẫu tại bể, vào nhóm Đầu; ràng buộc `so_mau_be <= so_mau_goi_y`, bậc cũ có tổng 0 được hạ mẫu bể về 0), `moi_buoc_m3 numeric null check (> 0)` và `them_moi_buoc integer not null default 0 check (>= 0)` (thêm bao nhiêu mẫu mạng cho mỗi bước công suất tăng thêm, tính từ `cong_suat_tu`; có `check` phải có bước khi `them_moi_buoc > 0`), `lam_tron text not null default 'xuong' check (in ('xuong','len'))`, **`mang_vao_cuoi boolean not null default false`** (bổ sung khi triển khai: đánh dấu bậc có mẫu mạng tính vào tối thiểu "Cuối", để không hard-code ngưỡng 1.000 trong mã).
- Ý nghĩa `nam_ke_hoach`: **năm bắt đầu hiệu lực**; năm kế hoạch Y dùng bộ bậc của năm lớn nhất ≤ Y (cùng mẫu `point_attribute_versions`). Giúp không phải nhập lại mỗi năm.
- Seed **chỉ khi năm 2026 chưa có bậc nào** (tránh làm bộ bậc admin đã nhập bị chồng lấn); seed năm hiệu lực 2026 theo Phụ lục II (nguồn ghi ở `nguon_dieu_khoan`: `Phụ lục II – Tiêu chí chọn mẫu thử nghiệm, TT 52/2024/TT-BYT (áp dụng Điều 4, Điều 5)`):

| `cong_suat_tu` | `cong_suat_den` | `so_mau_goi_y` (tổng) | `so_mau_be` | Mẫu mạng |
|---|---|---|---|---|
| 0 | 1.000 | 2 | 1 | 1 (hộ cuối mạng) |
| 1.000 | 15.000 | 3 | 1 | 2 |
| 15.000 | 30.000 | 4 | 1 | 3 |
| 30.000 | không giới hạn | 4 | 1 | 3, cộng `them_moi_buoc = 1` mỗi `moi_buoc_m3 = 15.000` (làm tròn xuống) |

- RLS và quyền: không đổi (chỉ admin). Không RPC mới.
- Test SQL `ROLLBACK` mới: cột mới và `check`; seed đủ 4 dòng; tra bậc theo năm hiệu lực; người dùng thường và `anon` bị chặn; không động dòng sẵn có.

### 4.2 Logic thuần (`planner-core.js`, thêm test)
- `selectTiersForYear(allTierRows, Y)` → bộ bậc của năm hiệu lực lớn nhất ≤ Y, hoặc rỗng.
- Mở rộng `suggestQuotaFromTiers` / `aggregateByUnit`: trả thêm `so_mau_be` và `so_mau_mang` cho từng cơ sở; bậc trên cùng cộng `floor((c − cong_suat_tu) / moi_buoc_m3) × them_moi_buoc` (hoặc `ceil` nếu `lam_tron = 'len'`).
- `buildSuggestedQuota(units, stations, tiers)` → mảng giống `sampling_quota_config`: `tong_mau_dinh_muc` = tổng mẫu các cơ sở trong khu vực; `min_dau` = tổng mẫu bể; `min_cuoi` = số mẫu mạng của các cơ sở dưới 1.000 m³/ngày; `min_giua = 0`; phần mạng còn lại không ràng buộc Giữa/Cuối (xem 9, câu 3). Khu vực không có cơ sở: không sinh dòng (xem 9, câu 2). Đầu vào xấu (công suất rác, bảng bậc lỗi): bỏ cơ sở đó và đếm vào `thieu_bac`; không đoán.
- Không DOM, không Supabase.

### 4.3 Giao diện (`plan-ui.js`, `index.html`)
- Mở Module 6 (và đổi năm): tự gọi nạp `v_csccn` + `hcm_ward_stats` (đã có đường dẫn từ SPEC-007), ghép, tổng hợp theo khu vực, **không ghi DB**. Trạm đã lưu (`water_source_stations`) vẫn dùng như cũ; đề xuất tự động tính từ `v_csccn` trực tiếp, không cần admin nạp trước.
- Bảng định mức: ô đề xuất tô màu (lớp `plan-suggested` đã có); dòng đã lưu thắng đề xuất. Bỏ nút "Điền sẵn" (thay bằng tự điền), giữ nút "Lưu định mức". **Chỉ tô sẵn đề xuất khi năm chưa lưu định mức nào** (đã lưu một phần thì kế hoạch chỉ dùng phần đã lưu; bảng vẫn hiện cột "Gợi ý số mẫu" cho khu vực chưa lưu). Khu vực có cơ sở thiếu bậc/thiếu công suất không được tô sẵn (admin tự nhập). Nguồn điều khoản của dòng đề xuất lấy từ bộ bậc đang áp dụng.
- Biểu ngữ trên bảng và trên kết quả khi chạy bằng đề xuất: `Đang dùng định mức đề xuất tự động theo Phụ lục II / TT 52/2024/TT-BYT (chưa lưu cấu hình riêng)`.
- Cơ sở không khớp phường (ngoài danh mục) hiện danh sách riêng "Chưa tính vào định mức" kèm số mẫu bị bỏ; admin gán tay đơn vị rồi mới tính.
- Đổi nhãn "Đơn vị cấp nước" → "Khu vực cấp nước" ở Module 6 (cột `ten_don_vi` giữ nguyên).
- Tải lỗi (mạng, thiếu migration): hiện lỗi, **không** chạy bằng đề xuất rỗng.
- Mọi chuỗi qua `escapeHtml`.

### 4.4 Tệp tĩnh và triển khai
- Đổi `planner-core.js`, `plan-ui.js`, `index.html`, `style.css` nếu cần: tăng `?v=` từng tệp. Không thêm tệp tĩnh nên không đổi whitelist `server.js`. `README.md`: thêm migration vào thứ tự chạy.

## 5. Thuật toán và quy tắc nghiệp vụ

1. **Áp bậc theo từng cơ sở** trong `v_csccn`, rồi cộng dồn về khu vực cấp nước theo vùng chính của phường (`la_chinh`) (đã chốt).
2. Số mẫu của một cơ sở công suất `c` (m³/ngày): bậc 1 (`c < 1.000`): 2; bậc 2: 3; bậc 3: 4; bậc 4 (`c ≥ 30.000`): `4 + floor((c − 30.000) / 15.000)`. Biên "từ" tính cả mốc, "đến" không tính mốc.
3. **Tách Đầu/Giữa/Cuối** (gợi ý, admin sửa được): mẫu bể (1 mỗi cơ sở) vào `min_dau`; cơ sở dưới 1.000 m³/ngày có 1 mẫu mạng vào `min_cuoi`; các mẫu mạng còn lại để chọn theo R.
4. **Ngoại lệ Phụ lục II** không có trong dữ liệu `v_csccn` (1 trạm 1.000–15.000 m³ dùng 2 nguồn lấy gấp đôi; 1 đơn vị ≥ 30.000 m³ không lấy mẫu bể; 2 xà lan trung chuyển dưới 1.000 m³ chỉ 1 mẫu bể, không mẫu hộ dân): v1 **không mô hình hóa**; admin chỉnh tay số mẫu theo khu vực và ghi vào cột điều khoản. Hệ số theo từng cơ sở để sau nếu cần.
5. Phụ lục II mục 5, 6 (100 mẫu/năm mỗi nhóm khi có yêu cầu) ngoài phạm vi.
6. Thứ tự ưu tiên khi bằng nhau và tái lập: khóa sắp xếp theo `unit_code` rồi `csccn_id`; không dùng `RANDOM`.

**Kết quả thử tính nhanh trên `v_csccn` (chỉ đọc, 2026-12-14):**

| Bậc | Số cơ sở | Tổng mẫu | Trong đó mẫu mạng |
|---|---|---|---|
| dưới 1.000 | 21 | 42 | 21 |
| 1.000 đến dưới 15.000 | 46 | 138 | 92 |
| 15.000 đến dưới 30.000 | 5 | 20 | 15 |
| từ 30.000 | 17 | 237 | 220 |
| **Cộng 89 cơ sở** | **89** | **437** | **348** |

- Phụ lục II (theo chủ đề tài): 88 mẫu bể + 361 mẫu hộ = **449**, hoặc **451** tính cả 2 xà lan. Công thức cho **437** (89 bể + 348 mẫu mạng): **thấp hơn 12 mẫu** (mẫu bể 89 so với 88; mẫu mạng 348 so với 361).
- Nguyên nhân chưa giải thích hết. Thử `lam_tron = 'len'` (làm tròn lên cho bậc ≥ 30.000): mẫu mạng 355, tổng 444, vẫn thiếu 5 so với 449. 7/17 cơ sở ≥ 30.000 m³ không chia hết cho 15.000 nên cách làm tròn có ảnh hưởng. Ba ngoại lệ ở mục 4 cũng làm lệch (trạm 2 nguồn +3; 1 đơn vị không mẫu bể −1), nhưng cộng lại vẫn chưa khớp. **Cần chủ đề tài đối chiếu lại cách tính "mỗi 15.000 m³ tăng thêm" với Phụ lục II trước khi duyệt** (xem 9, câu 1).
- Ghép sang khu vực: 86/89 cơ sở khớp (429 mẫu); **3 cơ sở không khớp phường** (8 mẫu), thuộc khu vực ngoài 168 phường TP.HCM (chủ đề tài xác nhận là địa bàn Bình Dương).
- **4 khu vực không có cơ sở nào** trong `v_csccn`: `sawaco-ben-thanh`, `sawaco-gia-dinh`, `sawaco-phu-hoa-tan`, `bwaco-long-dien` (tổng 24 phường chính). Xem 9, câu 2.

## 6. Bảo mật và quyền riêng tư

Nguồn dữ liệu công khai (`anon` đọc được `v_csccn`); không lưu `phone`, `address`. Ghi chỉ admin và chỉ khi bấm lưu. Bảng bậc chỉ admin đọc/ghi (RLS). Đề xuất tự động không ghi DB. Không RPC mới, không bề mặt tấn công mới ngoài chuỗi hiển thị (đã `escapeHtml`).

## 7. Kế hoạch kiểm thử

| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi JS | `test/planner_core_test.js` (thêm ca) | bậc biên (999,99; 1.000; 14.999; 15.000; 29.999; 30.000; 44.999; 45.000); làm tròn xuống/lên; tách bể/mạng/Cuối; khu vực không có cơ sở; công suất rác; bảng bậc lỗi; tái lập khi xáo trộn; `selectTiersForYear` | Không |
| Giao diện (Supabase giả) | `test/plan_ui_smoke_test.js` (thêm ca) | tự điền khi mở; dòng đã lưu thắng đề xuất; biểu ngữ khi chạy bằng đề xuất; tải lỗi thì không chạy; cơ sở ngoài danh mục không tính; XSS | Không |
| SQL + RLS | `test/sql/capacity_tiers_seed_test.sql` + `run_capacity_tiers_seed_test.sh` | cột và `check` mới; seed đúng 4 dòng; tra theo năm hiệu lực; thường và `anon` bị chặn; **trong giao dịch `ROLLBACK`** | Có, không để lại gì |
| Đối chiếu số liệu | truy vấn chỉ đọc trên `v_csccn` | tổng đề xuất so với Phụ lục II (mục 5), ghi chênh lệch vào mục 11 | Có, chỉ đọc |
| Hồi quy | Nhóm 1 ở `CLAUDE.md` mục 5 | không vỡ hành vi cũ | Không |
| Thử tay (admin) | trình duyệt thật | mở Module 6, chạy bằng đề xuất, lưu định mức; dọn dữ liệu test, đếm dòng trước/sau | Có, dọn sạch |

Mỗi lỗi sửa kèm test hồi quy và kiểm chứng "tắt bản sửa thì test fail". Review chéo: có `.sql`/RLS nên chạy cả hai reviewer.

## 8. Triển khai, đo đạc và quay lui

- Thứ tự: test `ROLLBACK` đạt → xin phép áp migration thật → lõi + giao diện → thử tay.
- Đo: thời gian từ lúc mở Module 6 đến khi bảng đề xuất hiện (đã cache: dưới 5 giây).
- Quay lui: `delete` các dòng seed (năm hiệu lực 2026 theo nguồn) và `alter table ... drop column` năm cột mới (`so_mau_be`, `moi_buoc_m3`, `them_moi_buoc`, `lam_tron`, `mang_vao_cuoi`); mã giao diện quay về commit `a1aa6d9`. Không dữ liệu nghiên cứu bị đổi.

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 1 | **Tổng đề xuất 437 ≠ Phụ lục II 449** (xem 5). Cần xác nhận cách tính "thêm 1 mẫu cho mỗi 15.000 m³ tăng thêm": làm tròn xuống hay lên, tính từ mốc 30.000 hay khác; số dòng của Phụ lục II ứng với cơ sở nào | Chủ đề tài đối chiếu với Phụ lục II; chọn `lam_tron`; spec cập nhật bảng đối chiếu trước khi viết mã | Chủ đề tài |
| 2 | **Cơ sở nằm ở khu vực này nhưng cấp nước cho khu vực khác.** Nhà máy Thủ Đức (700.000 m³/ngày, Linh Xuân) phục vụ cả nội thành; cộng theo vị trí cơ sở khiến riêng 3 nhà máy ở Linh Xuân (Thủ Đức 48 + Thủ Đức 3 22 + BOO Thủ Đức 22 = 92 mẫu) dồn vào `sawaco-thu-duc`, trong khi `sawaco-ben-thanh`, `sawaco-gia-dinh`, `sawaco-phu-hoa-tan`, `bwaco-long-dien` nhận 0 và không có điểm nào | (a) chỉ dùng tổng số mẫu để biết **tổng** toàn thành, rồi admin chia cho khu vực; hoặc (b) giữ cộng theo vị trí nhưng bắt buộc admin xác nhận các khu vực nhận 0 trước khi chạy (đề xuất mặc định: b kèm cảnh báo đỏ) | Chủ đề tài |
| 3 | Phần mạng "Giữa/Cuối" không có tỷ lệ trong Phụ lục II. Đề xuất chỉ ép `min_dau` (bể) và `min_cuoi` cho cơ sở dưới 1.000 m³; còn lại chọn theo R | Giữ như vậy; hoặc chia 50/50 nếu chủ đề tài muốn | Chủ đề tài |
| 4 | Bộ bậc seed năm hiệu lực 2026; đổi quy định phải thêm bộ năm mới | Giao diện bảng bậc có nút "sao chép từ năm hiệu lực trước" | Claude |
| 5 | Chạy kế hoạch bằng đề xuất khi chưa lưu có thể bị hiểu nhầm là định mức chính thức | Biểu ngữ cố định + ghi `dinh_muc_nguon` và bộ bậc vào `sampling_plans.tham_so` | Claude |
| 6 | 3 cơ sở Bình Dương ngoài 168 phường (8 mẫu) không tính vào định mức | Hiện riêng, không tính; ghi rõ trong biểu ngữ | Chủ đề tài |
| 7 | 1 trạm dùng 2 nguồn nước: một bản ghi trong `v_csccn` nhưng gấp đôi mẫu | Admin chỉnh tay (mục 5.4) | Admin |
| 8 | Chưa đối chiếu nguyên văn Phụ lục II bởi Claude; số liệu bậc theo mô tả của chủ đề tài và đoạn trích Điều 4 khoản 1 điểm c trên caselaw.vn (chỉ đọc được 35% trang) | Chủ đề tài là người xác nhận nguồn; điều khoản ghi trong seed | Chủ đề tài |

## 10. Tiêu chí hoàn thành
- [ ] Spec được duyệt trước khi viết mã (kèm trả lời câu 1, 2, 3 ở mục 9)
- [ ] Test lõi + giao diện + SQL (ROLLBACK) đạt, ghi số đạt/lỗi
- [ ] RLS: kiểm admin / thường / anon
- [ ] Review chéo xong (có `.sql`: cả hai reviewer); từng phát hiện đã kiểm chứng
- [ ] `?v=` đã tăng; `README.md` đã cập nhật
- [ ] `specs/00`, `01`, `02`, `SPEC-006` (quyết định 1) cập nhật
- [ ] Đối chiếu tổng đề xuất với Phụ lục II đã ghi ở mục 11
- [ ] Dữ liệu test trên DB thật đã dọn sạch
- [ ] Mục 11 đã điền

## 11. Trạng thái triển khai (điền sau khi làm)
- Migration thật: **chưa áp** (`sql/capacity_tiers_seed_20261214.sql`); chờ chủ đề tài cho phép.
- Commit: đã vào lịch sử git (xem `git log`).
- Kết quả kiểm thử (2026-12-14): lõi `planner_core_test.js` 74/74; giao diện `plan_ui_smoke_test.js` 38/38; SQL `ROLLBACK` seed 15/15 và SPEC-007 21/21; nhóm 1 ở `CLAUDE.md` mục 5 đều exit 0. Kiểm chứng tắt thử bản sửa: các biến đổi chủ chốt của lõi và giao diện đều bị test bắt (sau khi bổ sung các ca bị lọt); test SQL bắt được lỗi bỏ điều kiện seed.
- Review chéo: vòng 1 (Codex + agy): Codex 8 điểm, agy OK, sửa cả 8 (migration vỡ với bậc tổng 0, seed làm bộ bậc chồng lấn, giữ ô đề xuất cũ khi đổi bậc, đề xuất tô cho khu vực không được chạy, tổng mẫu thiếu vẫn điền, chạy đề xuất trên bậc cũ khi chưa áp migration, bằng chứng thiếu cờ, danh sách cơ sở chưa tính). Vòng 2 (Codex): 6 điểm, sửa 5 (ô trống cũ ghi đè đề xuất, chụp định mức và bộ bậc cùng lúc, nguồn điều khoản lấy từ bộ bậc, README, mục quay lui đủ 5 cột); 1 điểm lưu bảng bậc không nguyên tử giữ như giới hạn đã biết.
- Lỗi thật tìm thấy khi viết test: bộ bậc đã lưu có bậc cuối `cong_suat_den = null` làm "Lưu bảng bậc" báo lỗi (giá trị `null` bị đọc thành chữ "null"); đã sửa và có test hồi quy.
- Đối chiếu số liệu: công thức ra 437 mẫu trên 89 cơ sở so với Phụ lục II 449 (chênh 12, chủ đề tài xác nhận không ép khớp). Ghép khu vực: 86/89 cơ sở khớp (429 mẫu), 3 cơ sở ngoài 168 phường (8 mẫu), 4 khu vực không có cơ sở.
- Khác biệt so với spec: thêm cột `mang_vao_cuoi`; tô sẵn đề xuất chỉ khi chưa lưu định mức nào; khu vực thiếu bậc không tự điền; seed có điều kiện.
- Việc còn mở / nợ kỹ thuật: (1) áp migration thật; (2) lưu bảng bậc không nguyên tử (hai admin cùng lúc); (3) chưa thử bằng admin thật trên trình duyệt; (4) chạy kế hoạch bằng đề xuất có thể báo thiếu điểm Đầu ở khu vực ít điểm nền vì `min_dau` = số mẫu bể (ví dụ khu vực có 5 nhà máy cần 5 điểm Đầu); (5) chưa mô hình hóa ngoại lệ Phụ lục II (trạm 2 nguồn, xà lan, đơn vị không mẫu bể).

## 12. Duyệt
Người dùng ghi "duyệt SPEC-008" (ngày, phạm vi được duyệt). Thay đổi phạm vi sau duyệt phải cập nhật spec và xin duyệt lại.

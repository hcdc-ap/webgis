# SPEC-009 — Phân bổ mẫu của nhà máy cấp sỉ theo dân số và ngoại lệ xà lan (Module 6)

| Mục | Giá trị |
|---|---|
| Trạng thái | **Đã triển khai (2026-12-14)** (migration đã áp DB thật; chưa kiểm bằng admin thật trên trình duyệt: chuyển giao) |
| Ngày lập / cập nhật | 2026-12-14 |
| Người đề xuất | Chủ đề tài (yêu cầu), AI Agent (soạn) |
| Người duyệt | Chủ đề tài, 2026-12-14. Chốt: (1) seed đúng 23 dòng liên kết kèm ghi chú nguồn; (2) xà lan tính theo từng xà lan (+1 `min_cuoi` mỗi xà lan, Cần Giờ giữ tổng 18, `min_cuoi` +2); (3) chỉ `authenticated` đọc, chỉ admin ghi, `anon` không có quyền |
| Liên quan | SPEC-006 (quyết định 1), SPEC-007 (trạm nguồn từ `v_csccn`), SPEC-008 (định mức tự động theo bậc); INV về Zero-Hardcode |

## 1. Bối cảnh và mục tiêu

Sau SPEC-008, định mức đề xuất của mỗi khu vực cấp nước được cộng từ các cơ sở **đặt trong khu vực đó**. Cách này sai với nhà máy cấp sỉ: nhà máy đặt ở một khu vực nhưng nước đi vào mạng của nhiều khu vực. Hậu quả đo được trên DB thật (chỉ đọc):

- Khu vực Thủ Đức chứa ba nhà máy cấp sỉ (700.000 + 300.000 + 300.000 m³/ngày): toàn bộ 47 + 21 + 21 mẫu hộ dân nằm ở Thủ Đức, trong khi nước đi vào mạng của Bến Thành, Gia Định, Phú Hòa Tân.
- Bốn khu vực không có cơ sở (`sawaco-ben-thanh`, `sawaco-gia-dinh`, `sawaco-phu-hoa-tan`, `bwaco-long-dien`) hiện phải nhập tay, trái nguyên tắc "tự động hoàn toàn".

**Mục tiêu (đo được):** mở Module 6 là 22/22 khu vực đều có định mức đề xuất (không khu vực nào "tự nhập"), tổng số mẫu của các cơ sở được bảo toàn đúng (tổng trước phân bổ = tổng sau phân bổ, trừ phần ngoại lệ xà lan), bấm "Chạy đề xuất" ngay không cần sửa tay; không có số công suất, số mẫu, tên nhà máy hay danh sách khu vực nhận nước nằm trong mã.

## 2. Phạm vi

**Trong phạm vi:**
- Bảng cấu hình `water_wholesale_links` (cơ sở cấp sỉ → khu vực nhận nước, trọng số) kèm seed mạng lưới thực tế do chủ đề tài cung cấp.
- Bảng cấu hình ngoại lệ theo cơ sở `water_facility_adjustments` (cộng thêm vào "Tối thiểu cuối") kèm seed hai xà lan Cần Giờ.
- Hàm thuần trong `planner-core.js`: dân số khu vực, chia mẫu theo phương pháp số dư lớn nhất, áp liên kết cấp sỉ và ngoại lệ vào định mức đề xuất; test đầy đủ.
- `plan-ui.js`: đọc thêm `danSo`, hai bảng mới; hiện cách chia trong bảng định mức.

**Ngoài phạm vi (không làm trong spec này):**
- Giao diện để admin sửa liên kết cấp sỉ hoặc ngoại lệ (sửa bằng SQL/Supabase Studio; spec sau nếu cần).
- Dùng `dienTich` hoặc số hộ dân làm trọng số (chỉ dùng `danSo`).
- Đổi công thức bậc công suất (SPEC-008), đổi thuật toán chọn điểm (SPEC-006).
- Tự suy ra mạng lưới cấp nước từ dữ liệu GIS (liên kết là dữ liệu cấu hình do chuyên môn xác nhận).

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên / đề xuất đổi |
|---|---|---|
| Zero-Hardcode (INV) | Tên nhà máy, khu vực nhận, ngoại lệ phải ở DB, không ở mã | Hai bảng cấu hình; mã chỉ đọc bảng |
| RLS mặc định (CLAUDE.md §3) | Hai bảng mới | Bật RLS; ghi chỉ admin; xem mục 4.1 |
| SPEC-006 quyết định 1 / SPEC-008 | Định mức đề xuất thêm bước phân bổ cấp sỉ và ngoại lệ | Định mức đã lưu (`sampling_quota_config`) vẫn thắng đề xuất; không đổi bảng bậc |
| `specs/01-DATA-MODEL-AND-RLS.md` | Thêm 2 bảng | Cập nhật cùng đợt |

## 4. Thiết kế

### 4.1 Dữ liệu và RLS

Kiểm tra cấu trúc thực tế (chỉ đọc, 2026-12-14): `hcm_ward_stats` có `danSo` (integer) và `dienTich` (double); **168/168 dòng đều có `danSo` > 0** (tổng 14.665.767, nhỏ nhất 4.268, lớn nhất 227.817), tên tỉnh duy nhất "Thành phố Hồ Chí Minh" (168 phường/xã sau sáp nhập, đã gồm các phường thuộc Bà Rịa–Vũng Tàu cũ và Bình Dương cũ nên Khu vực 2–3 **không cần cột dự phòng**); cả 168 mã khớp `ward_water_unit` (192 dòng; 1 phường có hơn 2 dòng).

```sql
create table if not exists public.water_wholesale_links (
  csccn_id  uuid    not null,                         -- v_csccn.id (cơ sở cấp sỉ)
  unit_code text    not null references public.water_units(unit_code),
  trong_so  numeric not null default 1.0 check (trong_so > 0),
  ghi_chu   text,
  primary key (csccn_id, unit_code)
);

create table if not exists public.water_facility_adjustments (
  csccn_id       uuid primary key,
  them_min_cuoi  integer not null default 0 check (them_min_cuoi >= 0 and them_min_cuoi <= 5),
  ghi_chu        text not null
);
```

- Không dùng khóa ngoại tới `units` (view `v_csccn` đọc từ `units`; `csccn_id` đã dùng cùng cách ở `water_source_stations`, SPEC-007). Mã kiểm `csccn_id` còn tồn tại do lõi cảnh báo khi không thấy cơ sở trong `v_csccn`.
- **Ma trận quyền:** admin: đọc/ghi cả hai bảng; người dùng đăng nhập thường: **đọc** (để tính đề xuất, không có dữ liệu nhạy cảm); `anon`: không đọc, không ghi. (⚠ mục 9 câu 3.)
- Migration `sql/wholesale_links_20261214.sql`, idempotent (`create table if not exists`, `drop policy if exists`, seed `on conflict do nothing`), không đụng dữ liệu có sẵn.
- **Seed** (tên cơ sở dò trong `v_csccn` theo `csccn_name` và công suất để lấy `csccn_id`; thiếu thì seed bỏ qua và báo `raise notice`, không lỗi):

| Cơ sở (công suất m³/ngày) | Khu vực nhận (trọng số 1,0) |
|---|---|
| Nhà máy nước Thủ Đức (700.000) | `sawaco-thu-duc`, `sawaco-ben-thanh`, `sawaco-gia-dinh`, `sawaco-phu-hoa-tan` |
| Nhà máy nước BOO Thủ Đức (300.000), Nhà máy nước Thủ Đức 3 (300.000) | `sawaco-thu-duc`, `sawaco-phu-hoa-tan` |
| Nhà máy nước Tân Hiệp (300.000), Tân Hiệp 2 (300.000) | `sawaco-nuoc-ngam` (vùng đặt nhà máy theo ghép phường Hóc Môn), `sawaco-gia-dinh`, `sawaco-tan-hoa`, `sawaco-trung-an`, `sawaco-cho-lon` |
| Nhà máy nước Kênh Đông (150.000) | `saigon-water-cu-chi`, `sawaco-gia-dinh`, `sawaco-tan-hoa` |
| NMN Hồ Đá Đen (225.000) | `bwaco-ba-ria`, `bwaco-long-dien` |

  Ngoại lệ seed: `SG 8806` (460 m³/ngày) và `SG 1710` (490 m³/ngày), cùng ghi chú "xà lan trung chuyển Cần Giờ: tăng giám sát cuối mạng" (⚠ giá trị `them_min_cuoi`, mục 9 câu 2).
- Cột `ghi_chu` bắt buộc nêu nguồn xác nhận mạng lưới.

### 4.2 Logic thuần (`planner-core.js`, thêm test)

- `unitPopulation(wardRows, wardUnitRows)` → `{unit_code: dân_số}`: mỗi phường chia đều dân số cho **tất cả** dòng `ward_water_unit` của phường đó (1 dòng → 1,0; chính + phối hợp → 0,5 mỗi bên; tổng quát 1/số dòng). Phường thiếu `danSo` hoặc ≤ 0: bỏ qua và đưa vào danh sách cảnh báo.
- `largestRemainder(total, weights)` → số nguyên mỗi khóa, tổng đúng bằng `total`; phần dư chia cho khóa có phần thập phân lớn nhất, **hòa thì theo `unit_code` tăng dần** (tái lập). Trọng số tổng 0 hoặc `total` không phải số nguyên ≥ 0 → ném lỗi rõ ràng.
- `applyWholesale(facilities, links, pop, adjustments)`: với mỗi cơ sở có liên kết, **mẫu bể giữ ở khu vực đặt** (theo kết quả ghép SPEC-007/008, kể cả đổi tay), còn **mẫu mạng** (`facilityQuota().mang`) chia cho các khu vực nhận theo `trong_so × dân_số` bằng số dư lớn nhất. Cơ sở không có liên kết giữ nguyên cách của SPEC-008. Ngoại lệ: `them_min_cuoi` cộng vào `min_cuoi` của khu vực đặt cơ sở (không đổi `tong_mau_dinh_muc`).
- `buildSuggestedQuota` nhận thêm kết quả phân bổ; khu vực chỉ nhận mẫu (không có cơ sở) vẫn sinh dòng (`min_dau = 0`); không còn khu vực nào ở danh sách `zero` khi mọi khu vực có ít nhất một liên kết. Dòng `nguon_dieu_khoan` ghi thêm "phân bổ theo dân số từ <cơ sở>".
- Đầu vào xấu: liên kết trỏ khu vực không có trong danh mục, trọng số ≤ 0, khu vực nhận dân số 0 → bỏ khu vực đó khỏi chia và cảnh báo; nếu không còn khu vực nhận hợp lệ thì **giữ nguyên mẫu mạng ở khu vực đặt** (không làm mất mẫu) và cảnh báo.

### 4.3 Giao diện (`plan-ui.js`, `index.html`) — chỉ admin (như hiện nay)
- `loadContext` đọc thêm `hcm_ward_stats.danSo`, `ward_water_unit` (đã đọc), `water_wholesale_links`, `water_facility_adjustments`. Lỗi đọc hai bảng mới (chưa chạy migration): thông báo "Chưa chạy migration sql/wholesale_links_20261214.sql (SPEC-009)" và **chạy tiếp theo cách SPEC-008** (không phân bổ), kèm cảnh báo rõ, không chặn.
- Bảng định mức: cột "Gợi ý số mẫu" tách thêm phần "nhận từ nhà máy cấp sỉ" (ví dụ `Bể 0 + mạng tự có 0 + nhận 6 (Thủ Đức) = 6`); bốn khu vực không cơ sở không còn hiện "tự nhập số mẫu"; ô được tô sẵn như SPEC-008.
- Biểu ngữ SPEC-008 giữ nguyên, thêm dòng "Đã phân bổ mẫu của N nhà máy cấp sỉ theo dân số".
- `params` của kế hoạch lưu thêm bản chụp `lien_ket_cap_si` và `dieu_chinh_co_so` đã dùng (bằng chứng tái lập).
- Mọi chuỗi từ DB đi qua `esc()`.

### 4.4 Tệp tĩnh và triển khai
- Không thêm tệp tĩnh mới (sửa `plan-ui.js`, `planner-core.js`); nâng `?v=` của hai tệp này trong `index.html`. Không đổi `server.js`/whitelist.
- `README.md` (mục SQL): thêm `sql/wholesale_links_20261214.sql` sau `capacity_tiers_seed_20261214.sql`.

## 5. Thuật toán và quy tắc nghiệp vụ

1. Dân số khu vực `P(u) = Σ danSo(phường) / số dòng ward_water_unit của phường`, cộng trên các phường có dòng thuộc `u`.
2. Với cơ sở `f` có liên kết tới tập `L(f)`: `mạng(f)` do bậc công suất quyết định (SPEC-008); chia `mạng(f)` cho `u ∈ L(f)` theo trọng số `trong_so(f,u) × P(u)` bằng số dư lớn nhất.
3. Định mức khu vực `u` = Σ mẫu bể các cơ sở đặt trong `u` + Σ mẫu mạng của cơ sở **không** cấp sỉ đặt trong `u` + Σ phần nhận được từ các cơ sở cấp sỉ.
4. `min_dau(u)` = mẫu bể các cơ sở đặt trong `u`; `min_cuoi(u)` = (như SPEC-008) + Σ `them_min_cuoi` của cơ sở đặt trong `u`; `min_giua = 0`.
5. **Bảo toàn:** Σ mẫu sau phân bổ (22 khu vực) = Σ mẫu SPEC-008 của các cơ sở đã ghép; phần `them_min_cuoi` không đổi tổng.
6. Ví dụ tính thật bằng dân số hiện có trong DB (đã kiểm bằng phép tính, sẽ thành test): mạng của Nhà máy nước Thủ Đức = 4 + ⌊(700.000 − 30.000)/15.000⌋ − 1 bể = 47 mẫu → Thủ Đức 22, Bến Thành 6, Gia Định 11, Phú Hòa Tân 8; BOO Thủ Đức và Thủ Đức 3 mỗi nhà máy 21 mẫu → Thủ Đức 15, Phú Hòa Tân 6; Tân Hiệp mỗi nhà máy 21 → Nước ngầm 2, Gia Định 3, Tân Hòa 4, Trung An 5, Chợ Lớn 7; Kênh Đông 11 → Củ Chi 2, Gia Định 4, Tân Hòa 5; Hồ Đá Đen 16 → Bà Rịa 8, Long Điền 8.
7. Cần Giờ: tổng hiện tại 18 mẫu (7 cơ sở theo SPEC-008); ngoại lệ xà lan **không đổi tổng 18**, chỉ cộng vào `min_cuoi`.

## 6. Bảo mật và quyền riêng tư
- Hai bảng chỉ chứa tên/mã cơ sở cấp nước công khai và trọng số; không có dữ liệu cá nhân.
- Ghi chỉ admin (RLS kiểm `profiles.role = 'admin'` theo mẫu của `sampling_capacity_tiers`); `anon` không đọc/ghi.
- Chuỗi hiển thị qua `esc()`; không CSV/Excel mới.
- Bề mặt tấn công mới: người dùng thường chỉ đọc cấu hình; không RPC mới.

## 7. Kế hoạch kiểm thử

| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi JS | `test/planner_core_test.js` | `unitPopulation` (1 dòng, 2 dòng 0,5, phường 3 dòng, thiếu `danSo`); `largestRemainder` (bảo toàn tổng, hòa theo mã, xáo trộn đầu vào cho cùng kết quả, trọng số 0, tổng âm/không nguyên); `applyWholesale` (ví dụ Thủ Đức 47 mẫu = 22/6/11/8; bể giữ ở khu vực đặt; cơ sở không liên kết giữ nguyên; liên kết hỏng thì giữ mẫu ở khu vực đặt; bảo toàn tổng); ngoại lệ xà lan chỉ đổi `min_cuoi`; 4 khu vực không cơ sở có dòng đề xuất | Không |
| Giao diện (Supabase giả) | `test/plan_ui_smoke_test.js` | mở Module 6 điền đủ 22 khu vực; chạy kế hoạch bằng đề xuất; thiếu migration vẫn chạy kiểu SPEC-008 kèm cảnh báo; bản chụp `lien_ket_cap_si` trong `params` | Không |
| SQL + RLS | `test/sql/wholesale_links_test.sql` + `run_wholesale_links_test.sh` | admin đọc/ghi; thường chỉ đọc, ghi bị chặn; `anon` bị chặn; `trong_so > 0`, `them_min_cuoi` 0–5; khóa trùng; seed đúng số dòng, idempotent, không đè dòng admin đã sửa; **trong giao dịch `ROLLBACK`** | Có (không để lại gì) |
| Hồi quy | nhóm 1 ở `CLAUDE.md` mục 5 | không vỡ SPEC-006/007/008 | Không |
| Đối chiếu số | script chỉ đọc trên `v_csccn` + `hcm_ward_stats` | 22/22 khu vực có đề xuất; Σ mẫu bảo toàn; in bảng 22 dòng để chủ đề tài soát | Chỉ đọc |

Mỗi lỗi sửa kèm test hồi quy; kiểm tra test **fail** khi gỡ bản sửa.

## 8. Triển khai, đo đạc và quay lui
- Thứ tự: migration `wholesale_links_20261214.sql` (sau `capacity_tiers_seed_20261214.sql`); chỉ áp lên DB thật khi chủ đề tài cho phép và test `ROLLBACK` đạt; xác minh sau áp: số dòng seed (liên kết: 4 + 2×2 + 2×5 + 3 + 2 = 23 dòng; ngoại lệ: 2 dòng).
- Hiệu năng: tính ở trình duyệt, 168 phường + 89 cơ sở; không RPC mới. Báo thời gian đo được khi mở Module 6.
- **Quay lui:** `drop table public.water_facility_adjustments, public.water_wholesale_links;` (chỉ chứa dữ liệu seed và chỉnh tay của admin, không đụng bảng khác); mã cũ (SPEC-008) vẫn chạy khi hai bảng thiếu.

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 1 | Danh sách khu vực nhận nước của từng nhà máy là dữ liệu chuyên môn do chủ đề tài cung cấp; tôi **không kiểm chứng được** mạng lưới thực tế (không có trong DB). Ví dụ Nhà máy nước Thủ Đức không cấp Chợ Lớn/Tân Hòa theo danh sách; ba phường giáp ranh có thể nhận từ hai nhà máy. | Seed đúng danh sách đã cung cấp, ghi `ghi_chu` "theo chủ đề tài, chưa đối chiếu SAWACO"; sửa được bằng SQL | Chủ đề tài |
| 2 | Ngoại lệ xà lan: "cộng thêm 1 điểm vào Tối thiểu cuối" tính **mỗi xà lan** (Cần Giờ `min_cuoi` +2, khớp 451 so với 449 trong Phụ lục II khi có 2 xà lan) hay **mỗi khu vực** (+1)? | Mỗi xà lan: seed `them_min_cuoi = 1` cho cả `SG 8806` và `SG 1710` | Chủ đề tài |
| 3 | "Mọi người dùng đọc" hiểu là người đăng nhập hay cả `anon`? | Chỉ `authenticated` đọc; `anon` bị chặn (mặc định an toàn) | Chủ đề tài |
| 4 | Dân số chia 0,5 cho phường giáp ranh; phường có 3 dòng chia 1/3 (1 phường hiện có). Dân số chỉ tính `danSo` (không phải dân số dùng nước thực). | Giữ như mô tả; dân số là xấp xỉ, hiển thị rõ trong ghi chú đề xuất | Chủ đề tài |
| 5 | Khu vực nhận mẫu chia theo dân số, không theo công suất cấp thực tế từ nhà máy đó; khu vực lớn (Trung An, Chợ Lớn) nhận nhiều mẫu hơn. | Chấp nhận (yêu cầu); `trong_so` cho phép chỉnh tay sau | Chủ đề tài |
| 6 | Khu vực nhận mẫu mạng nhưng ít điểm nền sẽ báo thiếu điểm (như đã nêu ở SPEC-008) | Giữ cảnh báo hiện có; cán bộ chỉnh trên bảng định mức | Chủ đề tài |
| 7 | Cơ sở cấp sỉ có tọa độ/phường lỗi nên không ghép được khu vực đặt (mẫu bể không có chỗ). | Bỏ cả cơ sở khỏi đề xuất, liệt kê trong danh sách "Chưa tính" như SPEC-008 | AI Agent |
| 8 | Liên kết lưu theo `csccn_id`; nếu bảng `units` nạp lại làm đổi `id`, liên kết mất. | Lõi cảnh báo cơ sở không còn trong `v_csccn`; seed dò lại theo tên/công suất khi chạy lại | AI Agent |
| 9 | Không có giao diện sửa liên kết: đổi mạng lưới phải sửa SQL. | Chấp nhận ở spec này; spec riêng nếu cần | Chủ đề tài |

## 10. Tiêu chí hoàn thành
- [ ] Spec được duyệt trước khi viết mã
- [ ] Test lõi + giao diện + SQL (ROLLBACK) đạt, ghi số đạt/lỗi
- [ ] RLS: kiểm admin / thường / anon
- [ ] Review chéo xong (có `.sql`/RLS: cả hai reviewer); từng phát hiện đã kiểm chứng
- [ ] `?v=` đã tăng; `README.md` đã cập nhật
- [ ] `specs/01` (2 bảng mới), `SPEC-008` (ghi chú phân bổ) cập nhật
- [ ] Bảng đối chiếu 22 khu vực đã gửi chủ đề tài soát trước khi áp migration thật
- [ ] Mục 11 đã điền

## 11. Trạng thái triển khai (điền sau khi làm)
- Commit: đã vào lịch sử git (xem `git log`).
- Kết quả kiểm thử: —
- Số đo hiệu năng: —
- Tiến độ 2026-12-14: đã viết `sql/wholesale_links_20261214.sql`, `test/sql/wholesale_links_test.sql`, `test/sql/run_wholesale_links_test.sh`; test `ROLLBACK` 42/42 (seed 23 + 2 dòng, 7 cơ sở đúng số khu vực nhận, bảo toàn tổng mẫu 158 và đúng 23 giá trị phân bổ kỳ vọng, `anon`/thường/admin, ràng buộc NaN/Infinity/ghi chú trống, áp migration hai lần không ghi đè dòng admin đã sửa); phá thử 7 chỗ đều bị bắt. **Chưa áp DB thật.** Lõi `planner-core.js` và `plan-ui.js` chưa làm.
- Review chéo (Codex + agy, vòng 1 và 2 trên phần SQL): sửa chặn `NaN`/`Infinity` của `trong_so`, `ghi_chu` bắt buộc không rỗng, test đối chiếu đúng hai `csccn_id` xà lan, test áp migration hai lần, `RAISE NOTICE` khi không dò thấy cơ sở. Giữ làm giới hạn đã biết: (a) chạy lại migration sẽ chèn lại dòng seed mà admin đã chủ động xóa; (b) test seed so với cấu hình đang có nên sẽ báo lỗi nếu sau này admin đổi trọng số rồi chạy lại test.
- Migration thật (đã được phép): đã áp `sql/wholesale_links_20261214.sql`; kiểm lại: 2 bảng có RLS bật, 23 liên kết + 2 ngoại lệ, `anon` không có quyền `select`, không dòng nào thiếu ghi chú.
- Lõi: `unitPopulation`, `largestRemainder`, `applyWholesale` trong `planner-core.js`; `test/planner_core_test.js` 90/90, phá thử các biến đổi chính đều bị bắt (hai biến đổi tương đương/không quan sát được đã loại, riêng lỗi làm tròn dấu phẩy động do Codex nêu là lỗi thật và đã có test hồi quy). Giao diện `plan-ui.js`: `test/plan_ui_smoke_test.js` 43/43. Nhóm 1 ở `CLAUDE.md` mục 5 đều exit 0; test SQL `ROLLBACK` 42/42.
- Review chéo JS (Codex, 2 vòng): sửa 6 điểm thật (tối thiểu vượt tổng do ngoại lệ nay được báo, đọc đủ dòng bằng `fetchAllRows`, cảnh báo cơ sở đã mất khỏi `v_csccn`, cảnh báo hiện cả khi không phân bổ được, ghi phần nhận vào `nguon_dieu_khoan`, sai số dấu phẩy động khi hòa phần dư); không sửa: khu vực đặt có 0 mẫu sau phân bổ kèm ngoại lệ (không xảy ra với dữ liệu hiện có).
- Khác biệt so với spec: `buildSuggestedQuota` trả thêm `xung_dot`; tham số kế hoạch lưu thêm `phan_bo_cap_si` (liên kết, ngoại lệ, kết quả chia). Chưa có giao diện sửa liên kết (đúng phạm vi).
- Việc còn mở / nợ kỹ thuật: kiểm bằng admin thật trên trình duyệt; xác nhận mạng lưới cấp sỉ với đơn vị cấp nước; hai giới hạn đã biết của migration/test ở trên.

## 12. Duyệt
Người dùng ghi "duyệt SPEC-009" (ngày, phạm vi được duyệt, kèm quyết định cho các câu ⚠ 1–3). Thay đổi phạm vi sau duyệt phải cập nhật spec và xin duyệt lại.

# SPEC-032 — Tách mẫu chờ duyệt, báo cáo chỉ cho admin, vá test và tài liệu SPEC-029 đến 031

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai web, CSDL và chatbot 2027-01-01 |
| Ngày lập / cập nhật | 2027-01-01 |
| Người đề xuất | Rà soát commit `34b8e3d`; chủ đề tài đồng ý cho lập spec ngày 2027-01-01 |
| Người duyệt | Chủ đề tài, 2027-01-01 (cả ba đề xuất ở mục 9 câu 1–3) |
| Liên quan | SPEC-010, 022, 029, 030, 031; INV-02, 04, 05, 13 |

## 1. Bối cảnh và mục tiêu

Rà soát commit `34b8e3d` không thấy lỗi nghiêm trọng nhưng còn bốn điểm:

1. **Mẫu chờ duyệt được tính như mẫu đã duyệt.** `view_report_results` không lọc `status`; web, `predict_ai.py` và `hcdc-chatbot` cũng không lọc. Tài khoản thường nộp mẫu qua API thì mẫu vào ngay bản đồ và thống kê của người đăng nhập có quyền xem, và vào nhận định AI. Người chưa đăng nhập đọc được mẫu đó qua API (web chỉ tải bản đồ sau khi đăng nhập).
2. **Tài khoản thường xuất được báo cáo toàn thành phố bằng số liệu một phần.** Nút "Báo cáo" không giới hạn cho admin. Từ SPEC-031 các tài khoản này thấy mẫu, nên nút xuất mở ra. Báo cáo mang tên Sở Y tế – HCDC và dùng danh mục mọi đơn vị.
3. **Test không kiểm đường nộp thành công qua hàm bọc.** Các bộ test nạp lại migration cũ nên ghi đè hàm bọc trước khi kiểm.
4. **Dựng lại CSDL từ repo thiếu lớp bảo vệ.** README không có thứ tự chạy SPEC-029 đến 031; `security_hardening_20261112.sql` vẫn mở quyền ghi `ai_daily_insights`.

Mục tiêu: mẫu chưa duyệt không làm đổi con số nào ngoài báo cáo Mẫu 03 (đã có cảnh báo); chỉ admin lập được báo cáo; test thất bại khi hàm bọc hỏng; repo dựng lại đúng trạng thái bảo mật đã mô tả.

SPEC-030 ghi nhận cả 7.822 mẫu đều đã duyệt. Nếu vẫn đúng, áp spec này **không làm đổi số liệu đang hiển thị**.

## 2. Phạm vi

**Trong phạm vi:** các mục ở phần 4.

**Ngoài phạm vi:**
- Giao diện duyệt từng mẫu. Hiện không có mẫu chờ duyệt và tài khoản thường chưa nộp được qua web; cách duyệt tạm thời ở mục 5.
- Mở nộp mẫu qua web cho tài khoản thường.
- Kiểm JWT ở `hcdc-chatbot` (nợ đã ghi trong `00` mục E).
- Nội dung 22 hàm, công thức điểm R, AHP, Delphi, kiểm chứng.

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên / đề xuất đổi |
|---|---|---|
| INV-02 | Quy tắc tách mẫu theo trạng thái | Đặt trong `init-core.js`, có test Node |
| INV-04 | Sửa `app.js`, `init-core.js` | Tăng `?v=` của hai tệp; không có tệp tĩnh mới |
| INV-05 | `anon` đọc toàn bộ `water_reports` | **Đổi:** `anon` chỉ đọc mẫu đã duyệt. Địa chỉ, tọa độ và kết quả đã duyệt vẫn công khai |
| INV-05 | Câu "mỗi bảng chỉ một chính sách cho mỗi vai và lệnh" | **Sửa chữ:** "một chính sách *permissive*"; chính sách *restrictive* là lớp chặn cộng thêm, không được gộp |
| INV-06 | Dữ liệu nền 2025 | Không chạm |
| INV-13 | Migration | Chạy lại được, có quay lui, không đổi dữ liệu |

## 4. Thiết kế

### 4.1 CSDL: `sql/mau_cho_duyet_20270101.sql`

```sql
begin;
set local lock_timeout = '5s';
-- RESTRICTIVE: cộng thêm vào chính sách đọc công khai sẵn có, không thay chính sách nào
drop policy if exists "Cong khai chi xem mau da duyet" on public.water_reports;
create policy "Cong khai chi xem mau da duyet" on public.water_reports as restrictive for select to anon
  using (status = 'approved');
-- Hai chính sách ghi công khai còn trong security_hardening_20261112.sql
drop policy if exists "Pipeline insert ai_daily_insights" on public.ai_daily_insights;
drop policy if exists "Pipeline update ai_daily_insights" on public.ai_daily_insights;
commit;
```

- Quay lui `sql/mau_cho_duyet_20270101_quay_lui.sql`: chỉ gỡ chính sách thứ nhất. Không mở lại quyền ghi `ai_daily_insights`.
- Quyền đọc của tài khoản đăng nhập giữ nguyên: admin thấy tất cả, tài khoản thường thấy theo SPEC-031.
- Không sửa `view_report_results`, vì báo cáo Mẫu 03 cần đếm mẫu chờ duyệt.

| Đọc `water_reports` | anon | thường | admin |
|---|---|---|---|
| Đã duyệt | Tất cả | Theo SPEC-031 | Tất cả |
| Chờ duyệt | **Không** (trước: có) | Theo SPEC-031 (API); web không tải | Tất cả |

### 4.2 Lõi: `init-core.js`

`tachTheoDuyet(rows)` trả `{ daDuyet, choDuyet }`. Chỉ `status = 'approved'` là đã duyệt (bỏ khoảng trắng, không phân biệt hoa thường); `null` hoặc giá trị lạ vào `choDuyet`.

### 4.3 Giao diện: `app.js`, `index.html`

**Mẫu chờ duyệt**
- Sau khi tải và tiền xử lý, `allData` chỉ giữ mẫu đã duyệt; mẫu chờ duyệt vào biến riêng `pendingData`. Mọi nơi đang dùng `allData` (bản đồ, bảng, thống kê, tiến độ, trạm lân cận) tự loại mẫu chờ duyệt mà không phải sửa từng chỗ.
- Tài khoản thường: truy vấn thêm `.eq('status', 'approved')`.
- Admin: khi có mẫu chờ duyệt, bộ lọc hiện ô "Chỉ xem mẫu chờ duyệt (N)". Chọn thì bản đồ và bảng chỉ hiện các mẫu đó kèm nhãn "Chờ duyệt"; hai loại không bao giờ trộn. Đang chọn thì không mở "Thống kê & phân tích" mà báo lý do. Không có mẫu chờ duyệt thì ô này ẩn.
- Truy vấn dự phòng trong phần phân tích (`app.js:2307`, đọc thẳng `water_reports`) thêm cùng điều kiện.
- Báo cáo Mẫu 03 nhận `allData` cộng `pendingData`, nên quy tắc và cảnh báo của SPEC-022 giữ nguyên.

**Nhập Excel**
- Admin nhập thì mỗi dòng gửi kèm `status: 'approved'`. Hiện web không gửi, nên mẫu mới nhận giá trị mặc định của CSDL (`pending`, suy từ `boc_ham_definer_test.sql:16`) và sẽ biến khỏi bản đồ nếu không có thay đổi này.

**Báo cáo**
- Nút "Báo cáo" thêm lớp `admin-only`. `handleExport` và `executeExport` kiểm `window.userRole === 'admin'`, không phải thì báo và dừng.
- Đây là chặn ở giao diện để tránh báo cáo sai, không phải lớp bảo mật (INV-05).

### 4.4 AI

- `predict_ai.py`: truy vấn `view_report_results` thêm `.eq("status", "approved")`.
- `supabase/functions/hcdc-chatbot/index.ts`: thêm `.eq('status', 'approved')`. Cần triển khai lại Edge Function.

### 4.5 Test và tệp SPEC-029 đến 031

- Năm runner `run_delphi_round2_test.sh`, `run_delphi_ahp_de_cuong_test.sh`, `run_delphi_tu_dong_test.sh`, `run_research_protocol_test.sh`, `run_research_mo_ta_test.sh` và mô phỏng `test/sim/quy_trinh_db_rollback.js`: nạp `sql/boc_ham_definer_20261231.sql` (bỏ `begin`/`commit`) sau các migration cũ, trước phần test.
- `boc_ham_definer_20261231.sql`: xóa bản sao trong `private` của 22 hàm khi `public` không còn hàm cùng chữ ký, để quay lui không đưa bản cũ trở lại.
- `boc_ham_definer_20261231_quay_lui.sql`: chỉ thu quyền trên `private` khi lược đồ còn tồn tại.
- Đầu ba tệp quay lui ghi thứ tự 031, 030, 029. Đầu `run_advisor_test.sh`, `run_boc_ham_definer_test.sh` ghi giới hạn: trạng thái "trước" do chính tệp quay lui tạo ra.
- `security_hardening_20261112.sql`: bỏ hai lệnh tạo quyền ghi `ai_daily_insights`.

Các tệp này không cần áp lại lên CSDL thật.

### 4.6 Tài liệu

- `README.md`: thứ tự chạy 029, 030, 031, 032 và yêu cầu chạy lại tệp bọc hàm.
- `00`, `01`: sửa theo mục 3; cập nhật ma trận quyền và số mẫu theo lần đếm thật. `02`: sửa số mẫu 2026.
- `HUONG_DAN_SU_DUNG.md`: tài khoản thường chưa nhập được qua web; trạm y tế xem thêm mẫu nội kiểm trên địa bàn; chỉ admin lập báo cáo; cách xem và duyệt mẫu chờ duyệt.
- SPEC-029, 030, 031: thay "chưa commit" bằng `34b8e3d`; SPEC-030 mục 10 ghi rõ runner khi đó chưa nạp hàm bọc.
- `CLAUDE.md`: số spec tiếp theo là `SPEC-033`; thêm lệnh test mới.

## 5. Quy tắc nghiệp vụ

- Mẫu do admin nhập là mẫu đã duyệt.
- Admin ghi đè một mã mẫu đang chờ duyệt bằng Excel thì mẫu đó thành đã duyệt. Đây là cách duyệt tạm thời khi chưa có giao diện duyệt.
- Mẫu không có trạng thái coi như chờ duyệt.

## 6. Bảo mật và quyền riêng tư

Chỉ thu hẹp quyền, không mở thêm. Nhãn và số đếm mới là chữ cố định và số; dữ liệu mẫu vẫn qua `escapeHtml` như hiện tại.

## 7. Kế hoạch kiểm thử

| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi JS | `test/init_core_test.js` | Tách đúng `approved`, `pending`, `null`, giá trị lạ, hoa thường, khoảng trắng; không mất dòng | Không |
| Báo cáo | `test/report_core_test.js` | Mẫu chờ duyệt vẫn được tính và cảnh báo (hồi quy) | Không |
| Giao diện | Trình duyệt, Supabase giả | Vai thường không có nút Báo cáo, gọi thẳng `handleExport()` bị dừng; ô chờ duyệt; nhập Excel có gửi `status` | Không |
| SQL + RLS | `test/sql/run_mau_cho_duyet_test.sh` | `anon` không thấy mẫu `pending` hoặc `null`, vẫn thấy đủ mẫu đã duyệt; admin thấy cả hai; quyền tài khoản thường không đổi; `anon` không ghi được `ai_daily_insights`; chạy hai lần; quay lui | Có, `ROLLBACK` |
| Hàm bọc | Năm runner và mô phỏng ở 4.5 | Đạt khi đi qua hàm bọc; cố ý làm hỏng hàm bọc `ahp_submit` trong giao dịch thì **phải thất bại** | Có, `ROLLBACK` |
| Hồi quy | Nhóm 1 trong `CLAUDE.md`; ba runner SPEC-029 đến 031 | Không vỡ hành vi cũ | Nhóm 1 không; ba runner `ROLLBACK` |

## 8. Triển khai và quay lui

1. Đếm `water_reports` theo `status` và đọc giá trị mặc định của cột (chỉ đọc). Nếu có mẫu chưa duyệt, báo số lượng và **dừng chờ quyết định**, vì các mẫu đó sẽ rời khỏi bản đồ.
2. Viết mã, chạy test không cần DB, rồi test `ROLLBACK`.
3. Review chéo bằng `xreview.mjs`, cả hai reviewer.
4. Đưa web lên **trước**, để mẫu admin nhập có trạng thái đã duyệt; sau đó áp migration và triển khai chatbot.

Bước 4 và commit/push cần cho phép riêng. Quay lui: tệp SQL quay lui, hoàn tác commit web, triển khai lại bản chatbot trước. Mẫu admin nhập trong thời gian này vẫn giữ trạng thái đã duyệt.

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 1 | ⚠ Mẫu admin nhập Excel có coi là đã duyệt ngay không? | Có. Nếu cần người thứ hai duyệt thì phải làm giao diện duyệt ở spec khác | Chủ đề tài |
| 2 | ⚠ Người chưa đăng nhập chỉ đọc được mẫu đã duyệt qua API? | Có. Kết quả đã duyệt vẫn công khai như cũ | Chủ đề tài |
| 3 | ⚠ Báo cáo Mẫu 03 vẫn tính mẫu chờ duyệt kèm cảnh báo? | Giữ như SPEC-022 | Chủ đề tài |
| 4 | Nút "Gợi ý" của tài khoản thường có thể mất yếu tố dịch tễ từ SPEC-029 | Khi triển khai, đọc thân `get_optimized_sampling_points_v5` trên CSDL (chỉ đọc) và báo lại; cần sửa thì lập spec riêng | Agent kiểm, chủ đề tài quyết |
| 5 | `SUPABASE_KEY` của GitHub Actions có phải khóa `service_role` không | Chủ đề tài kiểm trong phần cài đặt; không gửi khóa cho agent | Chủ đề tài |

## 10. Tiêu chí hoàn thành

- [ ] Spec được duyệt trước khi viết mã
- [ ] Test lõi, giao diện, SQL (`ROLLBACK`) đạt, ghi số đạt/lỗi
- [ ] Test hàm bọc thất bại khi cố ý làm hỏng hàm bọc
- [ ] RLS: kiểm admin, thường, `anon`
- [ ] Review chéo xong, từng phát hiện đã kiểm chứng
- [ ] `?v=` của `app.js`, `init-core.js` đã tăng
- [ ] `00`, `01`, `02`, `README.md`, `HUONG_DAN_SU_DUNG.md`, `CLAUDE.md` đã cập nhật
- [ ] Mục 11 đã điền

## 11. Trạng thái triển khai

**Ngày 2027-01-01: đã viết mã và kiểm thử. Chủ đề tài cho phép commit, áp migration và triển khai chatbot.** Web: commit `8ae14cc`, đã lên GitHub Pages. Sau đó áp `sql/mau_cho_duyet_20270101.sql` lên CSDL thật; kiểm sau khi áp: 7.822 mẫu, khóa công khai vẫn đọc đủ 7.822 mẫu đã duyệt, ba runner SPEC-029, 031, 032 đạt.

Kết quả kiểm thử:
- Đếm trước khi viết mã: 7.822/7.822 mẫu đã duyệt (594, 2.515, 4.713), nên số liệu hiển thị không đổi.
- Test không cần migration: 27/27 tệp đạt, `doi_chieu_2026_test.py` đạt.
- SQL (`ROLLBACK`): `run_mau_cho_duyet_test.sh` 11/11, `run_advisor_test.sh` 23/23, `run_boc_ham_definer_test.sh` 16/16, `run_xem_mau_theo_don_vi_test.sh` 16/16; năm runner ở 4.5 và hai mô phỏng đạt khi đi qua hàm bọc.
- Cố ý làm hỏng hàm bọc: `delphi_r2_submit` làm `run_delphi_ahp_de_cuong_test.sh` thất bại; `ahp_submit` chỉ bị bắt bởi `quy_trinh_db_rollback.js`, vì không runner SQL nào gọi hàm này thành công.
- Trình duyệt, Supabase giả: vai admin, `tyt`, và admin khi không có mẫu chờ duyệt đều đúng; nhập Excel gửi `approved`.

Review chéo (hai vòng):
- Đã sửa: cột chữ `muivi` chèn thẳng vào HTML ở popup, bảng và bảng chi tiết (XSS, có từ trước; agy); lớp nội suy và vùng đệm còn lại khi đổi chế độ xem (Codex); Mẫu 03 không cảnh báo mẫu thiếu trạng thái (Codex).
- Bỏ: áp bộ lọc cho ô chờ duyệt (ô cố ý hiện đủ N mẫu); chặn tài khoản thường đọc mẫu chờ duyệt phía server và kiểm quyền báo cáo phía server (đã nêu rõ ở 4.1, 4.3); xóa `status` trong Excel của tài khoản thường (RLS đã chặn).

Khác biệt so với spec: sửa thêm `report-core.js` và phần escape `muivi`; xuất bảng CSV cũng bị chặn khi đang xem mẫu chờ duyệt.

Câu 4 mục 9: `get_optimized_sampling_points_v5` không đọc dữ liệu ca bệnh, không cần sửa.

Việc còn mở:
- `predict_ai.py` đã sửa trên máy nhưng nằm trong `.git/info/exclude`, và repo GitHub không có workflow `daily_ai_analysis.yml`: phải chép bản sửa tới nơi pipeline thật sự chạy.
- Chatbot: bản đang chạy (phiên bản 69) khác bản trong repo nên đã đưa nguyên trạng vào repo ở một commit riêng, rồi thêm điều kiện `status = 'approved'` ở hai truy vấn và triển khai phiên bản 70. Hỏi thử số mẫu tháng 6/2026: trả lời 550 mẫu, 1 không đạt, khớp CSDL. Quay lui: triển khai lại tệp ở commit "Chatbot: đưa bản đang chạy".
- Chatbot gọi được bằng khóa công khai, không cần đăng nhập, và trả lời được số ca tiêu chảy gộp theo phường/xã, trong khi SPEC-029 đã đóng bảng này với người chưa đăng nhập. Cần chủ đề tài quyết định; chưa sửa.
- `tab1_fail_count_test.js` chập chờn vì phân trang không có `order`; thêm `order=id` thì 6/6 lượt đạt. Chưa sửa.
- Chưa kiểm: lớp nội suy trong trình duyệt; đăng nhập thật bằng tài khoản `tyt`, `csccn`.

## 12. Duyệt

Chờ chủ đề tài ghi "duyệt SPEC-032". Duyệt spec cho phép viết mã, đọc CSDL ở mục 8 bước 1 và mục 9 câu 4, và chạy test `ROLLBACK`. Áp migration thật, triển khai chatbot và commit/push cần cho phép riêng.

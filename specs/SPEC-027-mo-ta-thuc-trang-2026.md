# SPEC-027 — Mô tả thực trạng ngoại kiểm 2026 (Mục tiêu 1)

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai 2026-12-30 |
| Ngày lập / cập nhật | 2026-12-30 |
| Người đề xuất | Chủ đề tài |
| Người duyệt | Chủ đề tài, 2026-12-30 (kèm trả lời 9.2, 9.3, 9.4; xem mục 9) |
| Liên quan | SPEC-018 (khóa, mở kết cục), SPEC-025 (PDF); INV-02, 03, 05, 06, 07; đề cương mục 2.3.1, 2.6.1, 2.8.3, Bảng 2.6, 3.1–3.5, Sơ đồ 3.1 |

## 1. Bối cảnh và mục tiêu
Mục tiêu 1 của đề cương là mô tả 462 mẫu ngoại kiểm 2026. Webapp chỉ có Tab 1 "Thực trạng 2025" (bộ nền), nên nhóm phải tính ngoài. Mục tiêu: Tab 1 ra đủ Bảng 3.1–3.5, số liệu Sơ đồ 3.1 và bản đồ của bộ 2026, tải được để đưa vào báo cáo, **mà người chấm điểm không thấy kết quả đạt/không đạt trước khi khóa** (đề cương 2.8.3).

## 2. Phạm vi
**Trong phạm vi:** Tab 1 của cửa sổ Kết quả nghiên cứu có hai bộ: **Nghiên cứu 2026** (mở sẵn) và **Bộ nền 2025** (giữ nguyên như hiện nay); hai hàm đọc dữ liệu; xuất CSV; PDF tổng lấy bộ đang hiện.

**Ngoài phạm vi:** sửa đề cương; sửa kết quả xét nghiệm; tập mở rộng từ 01/7/2025; kiểm định so sánh khu vực (đề cương chỉ yêu cầu mô tả); đổi quyền công khai của `water_reports`; Tab 3 và các bước 2025.

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên / đề xuất đổi |
|---|---|---|
| INV-02 | Có phép tính mới | Đặt trong lõi mới `mota-core.js`, giao diện chỉ gọi |
| INV-03 | Ba khu vực, danh mục loại mẫu | Danh mục khu vực và loại mẫu khai báo một chỗ ở đầu `mota-core.js`, không rải trong mã |
| INV-05 | Hai hàm mới | Kiểm admin trong hàm, thu hồi quyền `public`, `anon` |
| INV-06 | Không ghi bộ nền | Chỉ đọc; không thêm dòng `analysis_runs` |
| INV-07 | Thiếu số liệu | Mẫu thiếu kết luận vào dòng "chưa xác định", không tính là đạt |
| `01`: kết cục 2026 chỉ ra qua `research_open_outcome` | Thêm một đường ra | Hàm mới chỉ trả kết quả **sau khi** kết cục đã mở qua `research_open_outcome`; ghi bổ sung vào `01` |

## 4. Thiết kế

### 4.1. Hai phần, hai thời điểm

| Phần | Nội dung | Khi nào xem được |
|---|---|---|
| **A. Không chứa kết quả** | Bảng 3.1, 3.3, 3.4, 3.5; Sơ đồ 3.1; bản đồ số điểm theo phường/xã | Bất cứ lúc nào |
| **B. Có kết quả** | Bảng 3.2; tỷ lệ mẫu, tỷ lệ điểm không đạt; tỷ lệ theo loại mẫu; bản đồ mẫu không đạt | Khi bản khóa đang hiệu lực đã được mở kết quả ở **Chấm điểm nguy cơ** |

Chưa mở thì phần B hiện: "Phần này có kết quả đạt/không đạt. Xem được sau khi khóa tiêu chí và mở kết quả ở Chấm điểm nguy cơ." Tab 1 **không có nút mở**, để không ai mở nhầm khi chỉ muốn xem mô tả.

Hủy khóa rồi khóa lại: phần B ẩn cho tới khi bản khóa mới được mở; sau đó mang nhãn "phân tích bổ sung" như SPEC-018.

### 4.2. Dữ liệu và RLS
Migration `sql/research_mo_ta_<ngày>.sql`, idempotent, không đổi dữ liệu có sẵn.

- **Không thêm bảng** (bản đầu dự kiến `ward_khu_vuc_cu`): CSDL đã có sẵn. Khu vực của mẫu là `water_reports.donvilaymau` (`KHUVUC1/2/3`, ra đúng 247/137/78). Khu vực của phường/xã là 3 số đầu của mã (701, 711, 717; đủ 168).
- **`research_mo_ta_a(p_dataset text)`**: `security definer`, chỉ admin. Mỗi mẫu một dòng: số thứ tự, `diem_id`, định kỳ/đột xuất, loại mẫu, vị trí mạng, mã phường/xã, khu vực, đơn vị cấp nước, mức định vị; kèm 168 phường/xã (mã, tên, tâm) và cờ đã mở kết quả. **Không** trả cột kết luận hay giá trị xét nghiệm, mã mẫu, địa chỉ, tọa độ.
- **`research_mo_ta_b(p_dataset text)`**: `security definer`, chỉ admin; báo lỗi nếu không có bản khóa hiệu lực đã có `outcome_opened_at`. Trả số thứ tự (để ghép với phần A), kết luận chung (`hl_vs`), vi sinh (`vs`), hóa lý (`hl_xn`, `hl_mt`), giá trị 99 thông số và ngưỡng. Hàm **không** tự ghi thời điểm mở.
- Quyền: `execute` cho `authenticated`; thu hồi `public`, `anon`. 462 dòng, kỳ vọng dưới 2 giây.

| Đối tượng | anon | Người dùng thường | Admin |
|---|---|---|---|
| `research_mo_ta_a` | Không | Không | Được |
| `research_mo_ta_b` | Không | Không | Được, sau khi đã mở kết cục |

### 4.3. Lõi `mota-core.js`
- `moTaA(mau, xa)` → số liệu Sơ đồ 3.1, Bảng 3.1, 3.3, 3.4, 3.5.
- `moTaB(mau, ketQua, nguong, nhomA)` → Bảng 3.2 và các tỷ lệ kèm KTC 95%.
- `wilson(k, n)` chuyển từ `app.js` vào lõi; Tab 1 2025 dùng chung, số 2025 không đổi.
- Xét từng thông số bằng `WaterValueCore.evaluateValue`; danh sách nhóm A lấy từ `research_datasets.thong_so_nhom_a`. Không viết lại quy tắc.

### 4.4. Giao diện
- Tab 1 có hai lựa chọn: **Nghiên cứu 2026** | **Bộ nền 2025**. Tên tab đổi thành "Tab 1: Thực trạng".
- Mỗi bảng có số bảng của đề cương, cột **Tổng**, **Định kỳ**, **Đột xuất** và nút CSV. Chữ từ CSDL được escape; ô CSV bắt đầu bằng `= + - @` được vô hiệu hóa.
- Bản đồ chỉ tới **mức phường/xã** (vòng tròn tại tâm phường, cỡ theo số điểm), không hiện địa chỉ hay từng hộ, để dùng được trong báo cáo.
- PDF tổng ghi bộ dữ liệu đang hiện ở Tab 1. Phần B chưa mở thì PDF in nguyên câu thông báo.

### 4.5. Tệp tĩnh và triển khai
Tệp mới `mota-core.js`: thẻ trong `index.html`, danh sách "Triển khai" và ghi chú whitelist `server.js` trong `README.md`; tăng `?v=` của `app.js`, `style.css` nếu sửa.

## 5. Thuật toán và quy tắc nghiệp vụ

| Bảng | Đơn vị | Cách tính |
|---|---|---|
| Sơ đồ 3.1 | Mẫu | 462 → loại Mức 3 → mẫu hợp lệ → điểm duy nhất. Còn điểm chưa xếp mức thì ghi "số tạm, còn n điểm chưa xếp mức" |
| 3.1 | Điểm | n, % theo loại mẫu, khu vực, đơn vị cấp nước |
| 3.2 | Mẫu | N, số không đạt, %, KTC 95% Wilson: nhóm A, nhóm B, vi sinh, hóa lý, từng khu vực, chung |
| 3.3 | Mẫu, điểm | Số mẫu, số điểm, cơ cấu loại mẫu n (%) theo khu vực |
| 3.4 | Điểm | Số điểm có 1, 2, từ 3 lần lấy mẫu |
| 3.5 | Phường/xã | Số xã có ít nhất 1 điểm / tổng số xã của khu vực; thêm theo từng loại mẫu |

- **Kết luận của mẫu** theo `hl_vs`, giống kết cục của phần kiểm chứng: `K` không đạt, `Đ` đạt, còn lại là chưa xác định và không vào mẫu số.
- **Nhóm A, nhóm B:** mẫu không đạt nhóm nào khi có ít nhất 1 thông số của nhóm đó ngoài ngưỡng; mẫu số là mẫu có ít nhất 1 thông số của nhóm được đo. Mẫu `K` mà không thông số nào ngoài ngưỡng, hoặc ngược lại, được đếm riêng và cảnh báo, không tự sửa.
- **Tỷ lệ điểm không đạt:** điểm có ít nhất 1 mẫu không đạt, đúng định nghĩa ở Bảng chỉ số của đề cương.
- **Loại mẫu** (chủ đề tài phân nhóm): sau xử lý: NMN, TCN < 1000 m3, TCN > 1000 m3; mạng: NTM, NNON, NMQKC, NMQB-VT; cuối mạng: NTM; bể chứa: NCC, "NCC, HD", "NCC, ON", NTH; giếng khoan: NGHD. NTM có ở hai nhóm nên tách theo vị trí mạng của điểm: "Cuối" vào cuối mạng, còn lại vào mạng; NTM chưa có vị trí mạng được đếm và cảnh báo.
- **Đơn vị cấp nước** quy về vùng SAWACO, BIWASE, BWACO theo **cơ sở phụ trách cấp nước** của mẫu (`water_reports.maquan` → `units` → `water_source_stations` → `water_units`), không theo phường/xã: chủ đề tài xác nhận một cơ sở có thể cấp nước sang khu vực khác, ví dụ NK26-292 ở xã Bình Mỹ do Chi nhánh cấp nước Thủ Dầu Một phụ trách. **Khu vực của mẫu theo nhóm đi lấy và xử lý mẫu**, độc lập với đơn vị cấp nước (chủ đề tài xác nhận 30/12/2026): NK26-292 do nhóm Khu vực 2 lấy nên thuộc Bình Dương (cũ); 7 mẫu đột xuất NK26-026 đến NK26-032 cũng ở xã Bình Mỹ, cũng do Thủ Dầu Một cấp nước, nhưng nhóm xử lý ở TP.HCM nên thuộc Khu vực 1. Bảng 3.5 tính độ phủ theo nơi đặt điểm. Không xác định được thì ghi "chưa xác định", không đoán.
- Mẫu số bằng 0 thì ghi "—".
- **Số kiểm tra:** ba khu vực phải ra 247, 137 và 78 mẫu; loại hình 449 và 13, đúng đề cương. Lệch thì hiện cảnh báo.

## 6. Bảo mật và quyền riêng tư
- **Giới hạn phải nói rõ:** `water_reports` công khai theo chủ đích (INV-05), nên ai chủ ý tra cứu ngoài Tab 1 vẫn xem được kết quả 2026. Spec này ngăn **nhìn thấy trong lúc làm nghiên cứu**, không phải che tuyệt đối. Báo cáo không nên viết là kết quả đã được che hoàn toàn.
- Hàm A không trả gì suy ra được kết quả. Test SQL kiểm danh sách khóa trả về.
- Không trả địa chỉ, tọa độ, mã mẫu.

## 7. Kế hoạch kiểm thử

| Tầng | Tệp / lệnh | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi | `test/mota_core_test.js` | Từng bảng trên dữ liệu giả tính tay được; tổng các dòng bằng tổng chung; thiếu kết luận, mẫu số 0, điểm nhiều mẫu, xáo trộn đầu vào | Không |
| Giao diện | `test/nghien_cuu_ui_smoke_test.js` | Chưa mở thì **không gọi** hàm B và không có số nào của phần B; mở rồi thì đủ bảng; lỗi mạng; XSS; CSV; PDF không xuất khi tải lỗi; Tab 1 2025 cho số như cũ | Không |
| SQL + RLS | `test/sql/run_research_mo_ta_test.sh` | Admin được, thường và `anon` bị chặn; hàm B từ chối khi chưa khóa, khóa chưa mở, đã hủy khóa; hàm A không có khóa kết quả; đủ 168 phường/xã; số mẫu `nk2026` khớp đề cương. **`ROLLBACK`** | Có, không để lại gì |
| Hồi quy | Nhóm 1; `test/module5_test.js` | Số nền 2025 không đổi | Chỉ đọc |
| Giao diện thật | Admin, phần A | Số khớp 462, 449/13, 247/137/78 | Chỉ đọc |

Phần B chỉ thử trên dữ liệu giả. **Không mở kết quả thật của `nk2026`.** Hàm B in lỗi ra thì không kèm số liệu.

## 8. Triển khai, đo đạc và quay lui
1. Test SQL `ROLLBACK` đạt → xin phép áp migration → đưa web lên.
2. Đo thời gian hai hàm bằng role `authenticated`.
3. Quay lui: trả lại bản web trước rồi `drop function` ba hàm. Không mất dữ liệu nào.
4. Cập nhật `01`, `02`, `CLAUDE.md`, `README.md`, `HUONG_DAN_NGHIEN_CUU.md` (bỏ câu "Webapp chưa có màn hình này").

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 9.1 (theo phương án đề xuất) | Đề cương xếp mô tả thực trạng ở T1–2/2027 nhưng mở kết quả ở T6–7/2027, và bước mô tả do người không chấm điểm làm. Webapp chỉ có một tài khoản admin, cũng là người chấm điểm | **Phần B chỉ mở sau khi mở kết quả.** Muốn có Bảng 3.2 từ T1–2 thì thành viên nhóm mô tả tự tính và giữ riêng, sau này so với webapp. Không chọn cách cho xem sớm vì trái mục 2.8.3 (iii) | Chủ đề tài |
| 9.2 (đã trả lời, xem mục 5) | Mã loại mẫu trong hệ thống (NMN, NCC, NTM…) chưa có bảng quy về 5 nhóm của đề cương; "trên mạng" và "cuối mạng" có thể phải dựa vào cột vị trí mạng của đơn vị cấp nước | Chủ đề tài điền: mỗi mã thuộc nhóm nào. Chưa điền thì bảng hiện theo mã gốc | Chủ đề tài |
| 9.3 (đã trả lời: dùng phân khu vực có sẵn trong CSDL) | Danh sách phường/xã theo ba khu vực cũ; vài đơn vị mới có thể gộp từ hai tỉnh | Tôi soạn danh sách 168 dòng từ văn bản sắp xếp, chủ đề tài rà trước khi áp | Chủ đề tài |
| 9.4 (đã trả lời: loại Mức 3 và ghi rõ số đã loại) | Mẫu định vị Mức 3 có tính trong mô tả không: mục 2.6.1 ghi n = 462, Sơ đồ 3.1 lại loại Mức 3 | Bảng chính dùng mẫu hợp lệ sau khi loại Mức 3; dòng đầu ghi rõ số loại và tổng 462 | Chủ đề tài |
| 9.5 | Bảng 3.5 trong đề cương có hai cột trùng tên "Số đơn vị có ≥ 1 điểm" | Webapp dùng một cột. Không sửa đề cương | Ghi nhận |
| 9.6 | Bộ 2026 có 462 mẫu ứng với 462 điểm nên Bảng 3.4 dự kiến toàn bộ là "1 lần" | Vẫn hiện, vì đề cương có bảng này | Ghi nhận |

## 10. Tiêu chí hoàn thành
- [x] Spec được duyệt trước khi viết mã
- [x] Chủ đề tài trả lời 9.2, 9.3, 9.4
- [x] Test lõi, giao diện, SQL (`ROLLBACK`) đạt, ghi số đạt/lỗi
- [x] Chưa mở kết quả thì giao diện và hàm đều không trả số nào của phần B
- [x] Review chéo hai reviewer (có SQL); từng phát hiện đã kiểm chứng
- [x] `?v=`, `README.md`, `01`, `02`, hướng dẫn nghiên cứu đã cập nhật
- [x] Mục 11 đã điền

## 11. Trạng thái triển khai
**2026-12-30, đã áp migration lên Supabase (chủ đề tài duyệt) và đưa web lên cùng ngày.** `anon` không gọi được cả ba hàm; `nk2026` chưa mở kết quả.

- Test lõi `mota_core_test.js`, giao diện `nghien_cuu_ui_smoke_test.js` đạt. Test SQL `ROLLBACK` đạt; hàm A trên `nk2026` trả đúng 462, 449/13, 247/137/78, cả 462 mẫu xác định được đơn vị cấp nước; toàn bộ khối kiểm tra `nk2026` mất 0,03 giây.
- Giao diện thật: phần A bằng số liệu thật (lấy trong giao dịch `ROLLBACK`), phần B bằng kết quả giả. Kết quả thật của `nk2026` chưa bị mở hay đọc.
- Review chéo, Codex: 4 phát hiện. Đã sửa 3: phần B lỗi thì vẫn giữ phần A và chặn xuất PDF; PDF không cắt cột của bảng rộng; đếm điểm (không phải mẫu) chưa xếp mức. Bỏ 1: mẫu có giá trị không đọc được không được tính là đạt nhóm A/B (INV-07), giữ là chưa xác định và cảnh báo.
- Codex xem lại lần 2: 4 phát hiện. Đã sửa 3: hai phần được đối chiếu theo mã điểm trước khi ghép; thiếu danh mục nhóm A thì báo lỗi; mỗi dòng Bảng 3.2 ghi số mẫu chưa xác định. Bỏ 1: mã điểm trùng tên thuộc tính JavaScript, không có trong bộ NK26.
- Review bảo mật (agy), chạy sau khi đưa web lên: không thấy lỗ hổng phân quyền. 7 phát hiện, sửa 3: ô CSV dạng `-1+...` chưa được chặn công thức; lỗi phần B không có nội dung bị hiện nhầm là chưa mở kết quả; bản đồ cũ không được gỡ khi đổi bộ (lỗi Leaflet, tái hiện được trên trang thật, hết sau khi tắt hiệu ứng phóng to). Bỏ 4 vì đã kiểm trên CSDL là không xảy ra: PostGIS chạy được với `search_path` hiện tại; mỗi điểm đúng 1 mẫu; không điểm nào thiếu phường/xã; không đơn vị nào thiếu nhà cung cấp.
- Trang thật bằng admin: Tab 1 bộ 2026 đúng số; bộ nền 2025 vẫn 2.515 mẫu (359 không đạt), 1.330 điểm (296 không đạt); không có thao tác ghi.

Số sẽ còn đổi khi điểm được xếp mức định vị (hiện 462 điểm chưa xếp) và khi có vị trí mạng của 220 mẫu NTM.

## 12. Duyệt
Người dùng ghi "duyệt SPEC-027", kèm trả lời 9.1, 9.4 nếu khác phương án đề xuất. Việc áp migration lên Supabase xin phép riêng.

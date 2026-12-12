# Hướng dẫn thực hiện nghiên cứu khoa học trên HCDC-Sentinel WebGIS

Tài liệu dành cho **nghiên cứu viên có tài khoản admin**. Quy trình xây dựng và kiểm chứng bộ tiêu chí đánh giá nguy cơ chất lượng nước gồm 5 bước, phải làm **đúng thứ tự** vì kết quả bước trước là đầu vào của bước sau.

```
Bước 0  Chuẩn bị dữ liệu và tài khoản
   ↓
Bước 1  KAMET (Delphi)      → chọn tiêu chí         → bảng delphi_criteria
   ↓
Bước 2  AHP                 → trọng số tiêu chí     → bảng criteria_weights
   ↓
Bước 3  Chấm điểm nguy cơ   → điểm R từng điểm      → bảng monitoring_points
   ↓
Bước 4  Kiểm chứng thống kê → R có phân biệt đạt/không đạt không?
   ↓
Bước 5  Xuất kết quả và báo cáo
```

Các nút của bước 1–3 nằm ở thanh bên trái (chỉ admin thấy): **KAMET - DUYỆT TIÊU CHÍ**, **TỔNG HỢP TRỌNG SỐ AHP**, **CHẤM ĐIỂM NGUY CƠ**, và nút mở **KẾT QUẢ NGHIÊN CỨU**.

## Nguyên tắc để kết quả đáng tin

1. **Không dùng dữ liệu test.** Các file `sql/*_seed_test.sql` chỉ để kiểm thử phần mềm. Chạy chúng trên cơ sở dữ liệu thật sẽ trộn dữ liệu giả vào nghiên cứu.
2. **Chốt dữ liệu trước khi chạy** (mẫu 2025 đã duyệt, chuyên gia đã nộp đủ). Nếu dữ liệu đổi sau đó, phải chạy lại từ bước bị ảnh hưởng.
3. **Ghi lại mỗi lần chạy.** Bước 3 và bước 4 tự lưu một dòng bất biến vào `analysis_runs` (kèm checksum dữ liệu, N, trọng số đã dùng). Ghi mã lần chạy vào sổ nghiên cứu.
4. **Giữ nguyên tham số kiểm định**: α = 0,05; bootstrap = 2.000 lần; hạt giống ngẫu nhiên = 42. Giữ cố định thì chạy lại sẽ ra cùng kết quả.
5. **Phần diễn giải do AI soạn chỉ là bản nháp**; nghiên cứu viên phải kiểm chứng trước khi đưa vào báo cáo.

---

## Bước 0. Chuẩn bị

### 0.1. Tài khoản
- Đăng nhập bằng tài khoản có `role = admin`. Nếu không thấy các nút nghiên cứu, tài khoản chưa phải admin.

### 0.2. Dữ liệu mẫu nước (đầu vào bước 3)
Bước 3 chỉ lấy từ `water_reports` các mẫu thỏa **cả ba điều kiện**:
- ngày lấy mẫu từ **01/01/2025 đến 31/12/2025**;
- trạng thái `status = 'approved'` (đã duyệt);
- có tọa độ `lat`, `lng`.

Kiểm tra trước: tổng số mẫu 2025 đã duyệt khớp với số liệu Tab 1 trong *Kết quả nghiên cứu* (ví dụ n = 2.515).

### 0.3. Dữ liệu chuyên gia
- `delphi_responses`: điểm Likert 1–5 của từng chuyên gia cho từng tiêu chí. Phiếu có bốn phương diện (cần thiết, phù hợp, khả thi, khả năng đo lường); **KAMET chỉ tính trên phương diện `can_thiet`**.
- `delphi_experts`: danh mục chuyên gia (`ma_chuyen_gia`, `active`). Mã dạng `CG01…` được cấp **trước** khi gửi phiếu và dùng chung cho cả hai vòng Delphi và ma trận AHP. Hiện có 5 mã `CG01`–`CG05` đang **khóa** (`active = false`); chỉ mở khi cần gửi link AHP.
- `delphi_criteria`: danh mục tiêu chí (KN01–KN11, HQ01–HQ03, DBP01–DBP02).
- Hiện **chưa có giao diện nhập** `delphi_responses`. Vòng 1 thu bằng Google Form (mã chuyên gia + điểm Likert); sau khi thu xong, nạp **chỉ mã chuyên gia và điểm** vào `delphi_responses` (`vong = 1`) bằng Supabase (Table Editor > Import CSV hoặc SQL Editor). Không đưa họ tên, đơn vị vào cơ sở dữ liệu để giữ ẩn danh. Bảng này hiện đang trống.

### 0.4. Thuộc tính điểm giám sát (đầu vào bước 3, chấm điểm)
- Bảng `point_attributes` có **1.330 dòng** (mỗi điểm một dòng, khóa `point_code`), ứng với mã tiêu chí KN01…KN11, HQ01…HQ03, DBP01…DBP02.
- **Hai nguồn dữ liệu:**
  - *Do đơn vị cấp nước cung cấp* (vị trí mạng, áp lực, bể chứa, nguồn nước, tuổi ống…): đang được các đơn vị rà soát và xác nhận trên Google Sheet. Sau khi họ xác nhận, tạo lại file nạp tương tự `sql/sync_point_attributes_20261211.sql` (khóa `point_code`). **Lưu ý: script này XÓA toàn bộ `point_attributes` rồi nạp lại**, nên sau đó phải chạy lại theo thứ tự `point_attributes_toa_do_tin_cay_20261211.sql` rồi `point_attributes_hq_dbp_20261211.sql`, nếu không các cột HQ/DBP/KN08, `ma_xa` và `do_tin_cay_toa_do` sẽ trống. Nếu tọa độ trong `water_reports` đổi thì phải tạo lại cả file cờ tin cậy.
  - *Hệ thống tự tính bằng PostGIS* (`sql/point_attributes_hq_dbp_20261211.sql`): **HQ01** mật độ dân cư (dân số/diện tích phường/xã có tâm gần điểm nhất); **HQ02** có trường học/bệnh viện/phòng khám/bác sĩ trong **300 m**; **KN08** có bãi rác/trạm trung chuyển/lò mổ trong 300 m; **DBP01 (vùng mù)** điểm chưa từng có mẫu giám sát trước 2025 tại đúng vị trí; **DBP02** khoảng cách tới điểm giám sát gần nhất (m).
- **Độ tin cậy tọa độ** (cột `do_tin_cay_toa_do`: `goc`, `cao`, `trung_binh`, `thap`, `khong_tim_thay`; SQL `sql/point_attributes_toa_do_tin_cay_20261211.sql`). Tiêu chí gần/khoảng cách/vùng mù chỉ tính cho điểm có tọa độ `goc`, `cao`, `trung_binh`; điểm còn lại để trống. Cột `ma_xa` là mã phường/xã dùng làm cụm khi kiểm chứng (để trống nếu không xác định được vị trí).
- Giá trị chưa biết để **trống (NULL)**, không điền 0 hay "Không". Ví dụ `xam_nhap_man` chưa có dữ liệu nên KN08 chỉ khẳng định "có" khi `gan_o_nhiem` đúng.
- Điểm thiếu một số tiêu chí vẫn được chấm: hệ thống chia lại trọng số cho các tiêu chí còn dữ liệu, **nhưng điểm có tổng trọng số có dữ liệu dưới 50% thì không có điểm R** (xem Bước 3).
- **Độ phủ hiện tại** (đo ngày 12/12/2026 bằng `scoring-core.js` trên dữ liệu thật, với bộ trọng số đang có trong `criteria_weights`: DBP01, HQ01, HQ02, KN01, KN02, KN06, KN07, KN08): độ phủ trung vị 0,95; **1.323/1.330 điểm đạt ngưỡng 50%** và có R; 7 điểm bị loại, đều là điểm `khong_tim_thay` (chưa xác định được tọa độ). 70 điểm tọa độ mức `thap` có độ phủ 0,5–0,7 vì chưa tính được HQ02/DBP01/DBP02. KN08 chỉ có dữ liệu ở 5 điểm (những điểm gần nguồn ô nhiễm), vì `xam_nhap_man` chưa có dữ liệu nên "không gần" chưa được khẳng định.
- **Cần đo lại sau khi AHP chốt bộ tiêu chí:** bộ trọng số hiện tại là bản tạm; nếu bộ tiêu chí được giữ lại có thêm tiêu chí chưa có dữ liệu (ví dụ KN03 thời gian lưu nước, KN10 khiếu nại, HQ03) thì độ phủ giảm và số điểm có R sẽ thay đổi. Ghi lại số điểm có R và số điểm bị loại của lần chạy chính thức.

---

## Bước 1. KAMET: duyệt bộ tiêu chí bằng Delphi

**Mục đích:** loại các tiêu chí chuyên gia cho là không cần thiết, giữ tiêu chí đạt đồng thuận.

1. Bấm **KAMET - DUYỆT TIÊU CHÍ**.
2. Hệ thống tính từ `delphi_responses` (phương diện `can_thiet`) cho **từng tiêu chí**: Mdqi (trung vị), Mqi (trung bình), Qqi (độ lệch tứ phân vị = (Q3 − Q1)/2), Vqi (**% chuyên gia đổi điểm** giữa vòng 1 và vòng 2, ghép theo mã chuyên gia; chỉ tính được khi đã có vòng 2).
3. Quy tắc phân loại theo **Bảng 1.3 của đề cương** (cố định, không chỉnh tay; logic dùng chung trong `ahp-core.js`, hàm `kametDecision`):

| Điều kiện | Kết luận |
|---|---|
| Mqi ≥ 3,5 **và** Qqi ≤ 0,5 **và** Vqi < 15% | **Giữ lại** |
| Mqi < 3,5 **và** Qqi ≤ 0,5 **và** Vqi ≤ 15% | **Loại** |
| Còn lại (điểm cao nhưng đổi ý nhiều, hoặc chuyên gia chia rẽ Qqi > 0,5) | **Chuyển vòng sau** |

   - **Mới có vòng 1** (chưa có Vqi): bỏ điều kiện Vqi, tiêu chí đủ đồng thuận được giữ lại hoặc loại ngay.
   - **Đã có vòng 2 nhưng không ghép được chuyên gia giữa hai vòng** (mã chuyên gia không khớp): không tính được Vqi nên tiêu chí luôn chuyển vòng sau kèm cảnh báo; kiểm tra lại mã chuyên gia.
4. Xem các chip tổng hợp (số tiêu chí giữ/loại/vòng sau) và bảng chi tiết. Bấm **TÍNH LẠI** nếu vừa nạp thêm dữ liệu.
5. Khi hội đồng đồng ý, bấm **CHỐT KẾT QUẢ VÀO delphi_criteria** và xác nhận. Việc này ghi `trang_thai` (`giu_lai` / `loai` / `vong_sau`) vào từng tiêu chí.
6. Còn tiêu chí `vong_sau`: tổ chức vòng Delphi tiếp theo, nạp thêm dữ liệu, lặp lại bước 1–5 cho đến khi không còn tiêu chí chờ.

**Điều kiện chuyển bước:** chỉ các tiêu chí `giu_lai` được đưa sang AHP (bước 2).

---

## Bước 2. AHP: xác định trọng số

### 2A. Chuyên gia nộp ma trận so sánh cặp

1. Với mỗi chuyên gia đã có trong `delphi_experts` (`active = true`), gửi **đường link riêng**:

   `https://hcdc-ap.github.io/webgis/ahp.html?expert=<MÃ_CHUYÊN_GIA>`

   Ví dụ `?expert=CG01`. Mã không phân biệt chữ hoa/thường. Mã không có trong danh mục hoặc đã khóa thì trang báo lỗi và không cho nộp.
2. Chuyên gia mở link, **không cần đăng nhập**, so sánh từng cặp tiêu chí trong bốn ma trận: **GROUP** (giữa các nhóm), **KN**, **HQ**, **DBP** (trong từng nhóm). Nếu chỉ còn một nhóm tiêu chí thì bỏ ma trận GROUP.
3. Trang tự tính **CR (tỷ số nhất quán)** từng ma trận. **CR phải ≤ 0,10**; nếu cao hơn, chuyên gia cần xem lại các so sánh mâu thuẫn. Nút gửi chỉ mở khi mọi ma trận đạt.
4. Chuyên gia bấm gửi. Nếu sửa và gửi lại, bản mới **ghi đè** bản cũ của chính chuyên gia đó (theo cặp chuyên gia + ma trận).

### 2B. Admin tổng hợp

1. Bấm **TỔNG HỢP TRỌNG SỐ AHP**.
2. Hệ thống gộp các ma trận đã nộp bằng **trung bình nhân từng ô**, tính lại trọng số và CR tổng hợp cho từng ma trận (bảng hiển thị số chuyên gia, λmax, CI, CR).
3. Kiểm tra: **CR tổng hợp ≤ 0,10** ở mọi ma trận, và số chuyên gia đủ theo kế hoạch nghiên cứu.
4. Bấm **TÍNH LẠI** nếu có chuyên gia nộp thêm. Hệ thống tính trọng số toàn cục = trọng số nhóm × trọng số cục bộ (tổng luôn = 1).
5. Bấm **LƯU TRỌNG SỐ TOÀN CỤC** và xác nhận. Việc này **ghi đè** bảng `criteria_weights`. Nếu tổng trọng số lệch 1 quá 0,001 thì hệ thống từ chối lưu.

**Điều kiện chuyển bước:** `criteria_weights` có đầy đủ trọng số cho các tiêu chí đã giữ lại.

---

## Bước 3. Chấm điểm nguy cơ

Bấm **CHẤM ĐIỂM NGUY CƠ**. Làm lần lượt hai bước trong cửa sổ.

### 3.1. BƯỚC 1: GỘP MẪU → ĐIỂM
1. Bấm **BƯỚC 1: GỘP MẪU → ĐIỂM**.
2. Hệ thống tải các mẫu 2025 đã duyệt có tọa độ (điều kiện ở mục 0.2), gộp thành **điểm giám sát duy nhất** theo tọa độ làm tròn 5 chữ số thập phân.
3. Một điểm được tính **không đạt (`khong_dat = 1`) nếu có ít nhất một mẫu không đạt** (`hl_vs = 'K'`) tại điểm đó.
4. Kết quả lưu vào `monitoring_points` (hiện 1.330 điểm từ 2.515 mẫu). Số điểm sau gộp phải hợp lý so với số mẫu đã tải; ghi lại cả hai số.

### 3.2. BƯỚC 2: CHẤM ĐIỂM NGUY CƠ
1. Bấm **BƯỚC 2: CHẤM ĐIỂM NGUY CƠ**. Cần có `criteria_weights` (bước 2) và `point_attributes` (mục 0.4); thiếu trọng số thì hệ thống cảnh báo "hoàn tất Module 2 trước".
2. Với mỗi điểm, hệ thống chuẩn hóa từng tiêu chí về thang 0–1 (min–max thuần theo đề cương cho biến liên tục, 0/1 cho biến nhị phân, quy đổi cho biến thứ hạng), rồi tính **R = Σ (trọng số × giá trị chuẩn hóa)**. Tiêu chí thiếu dữ liệu bị bỏ và trọng số được chia lại; **nếu tổng trọng số có dữ liệu của điểm < 50% thì điểm đó không có R** (không xếp hạng, không đưa vào kiểm chứng). Ngưỡng này (`MIN_CRITERIA_COVERAGE = 0,5`) và độ phủ trung bình được lưu trong bằng chứng của lần chạy.
3. Hệ thống xếp hạng R giảm dần và chia **4 nhóm ưu tiên theo tứ phân vị**: *Ưu tiên cao* (R ≥ Q3), *Trung bình-cao*, *Trung bình*, *Thấp* (R < Q1).
4. Kết quả lưu vào `monitoring_points` (`diem_r`, `xep_hang`, `nhom_uu_tien`) và một dòng bằng chứng vào `analysis_runs` (kèm checksum SHA-256 của điểm, trọng số, tham số chuẩn hóa và ngưỡng độ phủ). Điểm bị loại do độ phủ có `diem_r`, `xep_hang`, `nhom_uu_tien` = NULL.
5. Bấm **MỞ BẢN ĐỒ ƯU TIÊN** để xem bản đồ các điểm theo nhóm ưu tiên.

**Điều kiện chuyển bước:** phải có ít nhất **10 điểm có `diem_r`**.

---

## Bước 4. Kiểm chứng thống kê

**Câu hỏi nghiên cứu:** điểm nguy cơ R có thật sự phân biệt được điểm đạt và điểm không đạt QCVN hay không?

1. Mở modal **KẾT QUẢ NGHIÊN CỨU**, chọn **Tab 3: Kiểm chứng & bản đồ ưu tiên**.
2. Bấm **CHẠY KIỂM CHỨNG THỐNG KÊ**.
   - Phép tính chạy **ngay trong trình duyệt** (Python/Pyodide), không cần server.
   - **Lần chạy đầu cần tải khoảng 60MB nên mất 1–2 phút** (cần mạng ổn định). Các lần sau nhanh hơn nhờ bộ nhớ đệm của trình duyệt.
   - Không đóng tab hoặc tải lại trang khi đang chạy.
3. Hệ thống gửi cho bộ kiểm định chỉ số liệu **đã ẩn danh** (không định danh, không tọa độ): trạng thái đạt/không đạt, R, nhóm ưu tiên, các giá trị tiêu chí, số mẫu của điểm (`n_mau`), mã phường/xã làm cụm (`cluster`) và mức độ tin cậy tọa độ (`coord_conf`).
4. Kết quả gồm:

| Nhóm phân tích | Nội dung | Cách đọc |
|---|---|---|
| So sánh nhóm | χ² hoặc Fisher; kiểm định xu hướng Cochran-Armitage theo nhóm ưu tiên | p < 0,05: tỷ lệ không đạt khác nhau giữa các nhóm; xu hướng tăng theo nhóm ưu tiên là kết quả mong đợi. |
| Logistic đơn biến | OR của R với khong_dat | OR > 1 và khoảng tin cậy 95% không chứa 1: R càng cao, nguy cơ không đạt càng lớn. |
| Logistic đa biến | OR từng tiêu chí, VIF, cảnh báo | VIF > 5 (lưu ý) hoặc > 10 (đa cộng tuyến nghiêm trọng) cần cân nhắc loại biến; đọc kỹ cảnh báo separation. |
| ROC-AUC | AUC (khoảng tin cậy bootstrap), điểm cắt Youden, độ nhạy/đặc hiệu, ma trận nhầm lẫn, Mann-Whitney | AUC 0,5 = không phân biệt; càng gần 1 càng tốt. Báo cáo cả khoảng tin cậy, không chỉ giá trị điểm. |
| Hiệu chỉnh nhiều phép thử | p đã hiệu chỉnh Holm cho các hệ số hồi quy đa biến | Đọc cột p Holm khi kết luận từng tiêu chí. |
| Phân tích độ nhạy | (1) kiểm chứng chéo 5-fold cho ngưỡng Youden (độ nhạy/đặc hiệu ngoài mẫu); (2) loại điểm có tọa độ ước lượng (`thap`, `khong_tim_thay`); (3) bootstrap AUC theo cụm phường/xã (các điểm gần nhau không độc lập); (4) hồi quy R có kiểm soát số mẫu mỗi điểm; (5) AUC trên tập đủ dữ liệu mọi tiêu chí; (6) so ngưỡng Youden với nhóm Q3 | Kết luận chỉ vững khi AUC và OR ít đổi qua các phân tích này. Báo cáo cùng kết quả chính. |

5. Hệ thống **tự lưu bằng chứng** vào `analysis_runs` (N, checksum dữ liệu, thời gian chạy). Ghi lại mã lần chạy.
6. Cần tối thiểu 10 điểm; nếu ít hơn hệ thống báo thiếu dữ liệu và không chạy.

### Kiểm định công cụ (làm một lần khi cài đặt hoặc nâng cấp)
Kiểm thử không ghi vào cơ sở dữ liệu: `node test/ahp_test.js` (khớp Bảng 2.2/2.3 đề cương), `node test/kamet_rules_test.js` (từng dòng Bảng 1.3), `node test/review_fixes_test.js`, và **giả lập end-to-end** `node test/sim/simulation_e2e.js` (sinh dữ liệu có đáp án biết trước, chạy qua mã thật KAMET → AHP → R → kiểm chứng; kiểm tra phục hồi đúng đáp án, dương tính giả ≈ 5% khi không có tín hiệu, tái lập).

Bộ kiểm định thống kê đã được đối chiếu với kết quả chuẩn của bộ dữ liệu cố định `stats_service/verify_dataset.csv` (300 điểm, OR thật ≈ 54,6). Nhóm kỹ thuật có thể chạy lại bằng `python verify.py` và `python independent_check.py` trong thư mục `stats_service`; bằng chứng nằm trong `stats_service/VERIFICATION.md`. Phiên bản chạy trên trình duyệt đã được so khớp với phiên bản native (404 giá trị so sánh, đã thống nhất cách tính VIF).

---

## Bước 5. Xuất kết quả và báo cáo

Trong modal **KẾT QUẢ NGHIÊN CỨU**:

| Tab | Nội dung | Xuất |
|---|---|---|
| Tab 1: Thực trạng 2025 | Thống kê **mô tả** trên mẫu (đơn vị = mẫu): đếm, tỷ lệ theo nhóm thông số, khu vực, loại mẫu. Không suy luận thống kê. | CSV theo nhóm thông số / khu vực / loại mẫu |
| Tab 2: Bộ tiêu chí & trọng số | Kết quả KAMET và trọng số AHP (đơn vị = tiêu chí), đọc trực tiếp từ DB | CSV bảng KAMET / bảng trọng số AHP |
| Tab 3: Kiểm chứng & bản đồ ưu tiên | Kết quả bước 4 (đơn vị = điểm) | Export CSV, Export PDF |

- **XUẤT BÁO CÁO TỔNG (PDF)**: gom toàn bộ kết quả thành một báo cáo.
- **Tạo diễn giải (AI hỗ trợ)**: AI nhận **các con số đã tính sẵn** và viết đoạn diễn giải 3–5 câu. Nội dung hiển thị kèm nhắc "cần nghiên cứu viên kiểm chứng". Chỉ dùng làm bản nháp. Chức năng này yêu cầu đã đăng nhập.

### Lưu ý về đơn vị phân tích (tránh nhầm khi viết báo cáo)
- Tab 1: đơn vị là **mẫu** (n = 2.515 theo dữ liệu hiện tại).
- Tab 2: đơn vị là **tiêu chí**.
- Tab 3 và bước 3–4: đơn vị là **điểm giám sát** (N = 1.330 trước khi loại điểm thiếu độ phủ). Một điểm "không đạt" nếu có ≥ 1 mẫu không đạt, nên tỷ lệ ở Tab 3 khác Tab 1.

---

## Danh mục kiểm tra trước khi công bố kết quả

- [ ] Dữ liệu mẫu 2025 đã chốt, không còn mẫu chờ duyệt.
- [ ] Tab 1: tổng mẫu khớp sổ sách.
- [ ] Bước 1: đã chốt vào `delphi_criteria`, không còn tiêu chí `vong_sau` ngoài kế hoạch.
- [ ] Bước 2: CR tổng hợp ≤ 0,10 ở mọi ma trận, số chuyên gia đủ, đã lưu trọng số (tổng = 1).
- [ ] Bước 3: `point_attributes` đã được đơn vị cấp nước rà soát và nạp; đã chạy các SQL tính HQ/DBP/KN08 và cờ tọa độ; số điểm sau gộp và số điểm bị loại do độ phủ được ghi lại; chạy lại sau mỗi lần đổi trọng số.
- [ ] Đã đọc kết quả phân tích độ nhạy (mục Bước 4) và nêu hạn chế: dữ liệu một năm, các điểm không độc lập về không gian, tọa độ một phần ở mức phường/xã.
- [ ] Bước 4: chạy trên đúng bộ trọng số vừa chốt; đã ghi mã lần chạy (analysis_runs), N và checksum; tham số α = 0,05, bootstrap = 2.000, seed = 42.
- [ ] Đọc cả cảnh báo (VIF, separation) trước khi diễn giải OR.
- [ ] Diễn giải AI đã được nghiên cứu viên kiểm chứng.
- [ ] Đã xuất CSV/PDF và lưu cùng với mã lần chạy.

## Xử lý sự cố

| Hiện tượng | Nguyên nhân | Cách xử lý |
|---|---|---|
| Không thấy nút KAMET/AHP/Chấm điểm | Không phải admin | Cấp `role = admin` trong bảng `profiles`. |
| KAMET không có số liệu | `delphi_responses` trống | Nạp dữ liệu chuyên gia (mục 0.3). |
| Link AHP báo chuyên gia không hợp lệ | Mã sai hoặc `active = false` | Kiểm tra `delphi_experts`. |
| Tổng hợp AHP báo "chưa có tiêu chí giữ lại" | Chưa chốt KAMET | Làm bước 1. |
| Chấm điểm báo "chưa có trọng số" | Chưa lưu `criteria_weights` | Làm bước 2B. |
| Không có điểm R sau bước 3.2 | `point_attributes` trống hoặc độ phủ < 50% | Nạp thuộc tính điểm (mục 0.4). |
| Kiểm chứng báo "Cần tối thiểu 10 điểm đã có điểm R" | Chưa chấm điểm | Làm bước 3. |
| Kiểm chứng đứng lâu ở trạng thái tải | Lần đầu tải ~60MB hoặc mạng chậm | Đợi 1–2 phút; nếu quá 5 phút, tải lại trang (Ctrl+F5) và chạy lại. |
| Kiểm chứng báo lỗi sau khi đổi mạng | Không tải được thư viện Python từ CDN | Kiểm tra mạng/tường lửa cho phép `cdn.jsdelivr.net`. |
| Kiểm chứng lỗi "worker error" ngay khi bấm | Chính sách CSP trong `index.html` chặn worker tải Pyodide, hoặc chạy qua `server.js` cũ không phục vụ `stats-worker.js`/`stats_core.py` | Dùng bản `index.html` có `cdn.jsdelivr.net` trong `worker-src`; dùng `server.js` bản mới. |
| Không có điểm R dù đã nạp `point_attributes` | Độ phủ trọng số của mọi điểm < 50% | Nạp thêm dữ liệu cho các tiêu chí có trọng số hoặc xem lại bộ tiêu chí đã giữ lại. |
| KAMET báo "không ghép được chuyên gia giữa 2 vòng" | Mã chuyên gia ở vòng 2 khác vòng 1 | Dùng cùng một mã (`CG01`…) cho cả hai vòng. |

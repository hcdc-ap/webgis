# Hướng dẫn thực hiện nghiên cứu khoa học trên HCDC-Sentinel WebGIS

Tài liệu dành cho **nghiên cứu viên có tài khoản admin**. Quy trình xây dựng và kiểm chứng bộ tiêu chí đánh giá nguy cơ chất lượng nước gồm 5 bước (Bước 1–4 tương ứng Module 1–4, Bước 5 là Module 5), phải làm **đúng thứ tự** vì kết quả bước trước là đầu vào của bước sau. **Bước 6 (Module 6)** là ứng dụng sau khi bộ tiêu chí đã chốt: đề xuất vị trí lấy mẫu cho năm kế hoạch; không phải bằng chứng kiểm chứng.

**Dữ liệu của đề tài là bộ ngoại kiểm năm 2026: 462 mẫu, 462 điểm** (449 mẫu định kỳ, 13 mẫu đột xuất). Mọi kết quả đưa vào báo cáo nghiên cứu lấy từ khối **Bộ dữ liệu nghiên cứu 2026**. Webapp còn giữ bộ nền 2025 với vai trò khác:

| Dữ liệu | Dùng để làm gì | Nơi xem |
|---|---|---|
| **2026** (462 mẫu) | Chấm R, R_NC, khóa, mở kết quả, kiểm chứng: **kết quả của đề tài** | **Chấm điểm nguy cơ** > khối "Bộ dữ liệu nghiên cứu 2026" (mục 3.0, Bước 4) |
| Vị trí ngoại kiểm 2025 | Chỉ để tính BP01, BP02 của bộ 2026 (12 tháng trước kỳ xét) | Hệ thống tự tính |
| Bộ nền 2025 (2.515 mẫu, 1.330 điểm) | Thử công cụ, bản đồ ưu tiên và đề xuất lấy mẫu (Bước 6). **Không đưa vào kết quả đề tài** | Mục 3.1–3.3, 4.2; cửa sổ **Kết quả nghiên cứu** Tab 1, Tab 3 |

```
Bước 0  Chuẩn bị dữ liệu và tài khoản
   ↓
Bước 1  KAMET (Delphi)      → chọn tiêu chí         → bảng delphi_criteria
   ↓
Bước 2  AHP                 → trọng số tiêu chí     → bảng criteria_weights
   ↓
Bước 3  Chấm điểm bộ 2026   → R, R_NC từng điểm     → khóa vào research_locks
   ↓
Bước 4  Mở kết quả, kiểm chứng → R_NC có phân biệt đạt/không đạt không?
   ↓
Bước 5  Xuất kết quả và báo cáo
   ↓
Bước 6  Đề xuất kế hoạch lấy mẫu năm Y ≥ 2026 → bảng sampling_plans (ứng dụng, sau khi chốt bộ tiêu chí)
```

Các nút của bước 1–3 nằm ở thanh bên trái (chỉ admin thấy): **KAMET - duyệt tiêu chí**, **Tổng hợp trọng số AHP**, **Chấm điểm nguy cơ**, **Kết quả nghiên cứu** và **Đề xuất kế hoạch lấy mẫu** (Module 6). Bảng **Quy trình tự động** dùng cho Delphi, KAMET và AHP; hai bước chấm điểm và kiểm chứng trong bảng đó chạy trên bộ nền 2025, không phải bộ 2026.

## Thao tác theo thứ tự (Apps Script và web)

Làm từ trên xuống. "Web" là webapp, đăng nhập tài khoản admin; các nút nghiên cứu nằm ở **thanh bên trái, kéo xuống dưới bộ lọc**. Vừa cập nhật web mà chưa thấy nút mới thì bấm **Ctrl + F5**.

**Có hai dự án Apps Script riêng, không trộn mã:**

| Dự án | Mở ở đâu | Mã nguồn | Lịch tự chạy |
|---|---|---|---|
| A. Phiếu Delphi và thư mời | Google Form > dấu ba chấm > Apps Script | `tools/appscript_delphi_tu_dong.gs` + `delphi-import-core.js` | Khoảng 8–9 giờ sáng |
| B. Dữ liệu `Data_2026` | script.google.com > Dự án mới (**không** mở từ trang tính) | `tools/appscript_thuoc_tinh_2026.gs` | Khoảng 6–7 giờ sáng |

Chạy một hàm: mở dự án, chọn tên hàm ở thanh trên, bấm **Run**, xem kết quả ở **Execution log**.

| Hàm | Dự án | Khi nào chạy | Kết quả đúng |
|---|---|---|---|
| `caiDat` | A, B | **Một lần** khi cài. Chạy lại sẽ đổi khóa và kênh ngừng cho tới khi nạp mã băm mới | Dòng "BĂM KHÓA KÊNH", gửi cho người quản trị CSDL |
| `chinhForm` | A | Một lần, trước khi mời chuyên gia | Mỗi người một phiếu, được sửa phiếu |
| `suaForm` | A (thêm tệp `tools/appscript_delphi_form.gs`) | Một lần, sau khi áp SQL của SPEC-021 và trước khi mở vòng 1. Form đã có phiếu thì hàm từ chối | "Đã sửa 16 tiêu chí"; form hiện định nghĩa, mốc thang 1–5, câu đơn vị cung cấp và ý kiến |
| `doiCauHoi` | B | Một lần, sau khi dán mã mới và trước khi gửi trang cho đơn vị cấp nước | "Xong: 4 câu hỏi XR05, XR07" |
| `thuNghiem` | A | Trước khi mời chuyên gia và sau mỗi lần thay mã | "ĐẠT"; nhận ba thư mẫu |
| `hangNgay` | A | Khi muốn gửi thư ngay, không chờ sáng hôm sau | Thư đi cho người đang bật |
| `napLai` | A | Khi nhận thư báo phiếu không vào CSDL, sau khi đã sửa nguyên nhân | Phiếu vào CSDL |
| `chayThu` | B | Sau khi mã băm đã nạp và sau mỗi lần thay mã | "ĐẠT (chạy thử, không lưu): 462 điểm" |
| `dongBo` | B | Khi muốn đưa dữ liệu vào ngay | "Đã đồng bộ: 462 điểm" |
| `dongBoChoPhepGiam` | B | Chỉ khi cố ý xóa nhiều ô (giảm quá 10%) | Như `dongBo` |

**Trình tự cả nghiên cứu:**

| # | Việc | Nơi làm | Xong khi |
|---|---|---|---|
| 1 | Cài dự án A, B; nạp hai mã băm | Apps Script | `thuNghiem` và `chayThu` đều báo ĐẠT |
| 2 | Gửi trang `Data_2026` cho đơn vị cấp nước | Google Sheet | Đơn vị điền xong, trang `Loi_dong_bo` không còn ô lỗi |
| 3 | Điền Danh bạ, rồi **Quy trình tự động** > **Hiện danh sách** > **Đang bật** | Google Sheet, Web | Chuyên gia nhận thư mời |
| 4 | Chốt vòng 1, chốt bộ tiêu chí sau vòng 2 | Web: **KAMET - duyệt tiêu chí** | Có danh sách tiêu chí giữ lại |
| 5 | Lưu trọng số khi đủ ít nhất 8 chuyên gia nộp AHP | Web: **Tổng hợp trọng số AHP** | Trọng số khớp các tiêu chí giữ lại |
| 6 | **Duyệt tọa độ** nếu có đề xuất, **Rà lớp ranh XR08**, rồi **Tính tiêu chí từ bản đồ** (ngưỡng điền sẵn theo đề cương) | Web: **Chấm điểm nguy cơ** | Báo "Đã tính … cho 462 điểm" |
| 7 | **Chấm thử R và R_NC**, **Xuất số liệu đối chiếu** cho người tính thứ hai | Như trên | Hai người lệch không quá 0,001 |
| 8 | **Khóa tiêu chí và trọng số** | Như trên | Hiện "Đang khóa" và mã băm |
| 9 | **Mở kết quả và kiểm chứng** (không quay lại được) | Như trên | Có bảng AUC; xuất tệp cho người tính thứ hai |

Chưa xong bước 5 mà bấm **Chấm thử** thì web báo "bộ trọng số chưa khớp các tiêu chí được giữ sau Delphi". Đó là đúng thiết kế, không phải lỗi. Bước 6 chạy trước được để xem thử, nhưng phải chạy lại khi có ngưỡng áp lực hoặc tọa độ mới.

## Nguyên tắc để kết quả đáng tin

1. **Không dùng dữ liệu test.** Các file `sql/*_seed_test.sql` chỉ để kiểm thử phần mềm. Chạy chúng trên cơ sở dữ liệu thật sẽ trộn dữ liệu giả vào nghiên cứu.
2. **Chốt dữ liệu trước khi chạy** (462 điểm trên trang `Data_2026` đã điền và rà xong, chuyên gia đã nộp đủ). Nếu dữ liệu đổi sau đó, phải chạy lại từ bước bị ảnh hưởng.
3. **Ghi lại mỗi lần chạy.** Bước 3 và bước 4 tự lưu một dòng bất biến vào `analysis_runs` (kèm checksum dữ liệu, N, trọng số đã dùng). Ghi mã lần chạy vào sổ nghiên cứu.
4. **Giữ nguyên tham số kiểm định**: α = 0,05; bootstrap = 2.000 lần; hạt giống ngẫu nhiên = 42. Giữ cố định thì chạy lại sẽ ra cùng kết quả.

---

## Bước 0. Chuẩn bị

### 0.1. Tài khoản
- Đăng nhập bằng tài khoản có `role = admin`. Nếu không thấy các nút nghiên cứu, tài khoản chưa phải admin.

### 0.2. Dữ liệu mẫu nước
**Bộ 2026 (dùng cho đề tài):** 462 mẫu đã nạp sẵn, mã NK26-001 đến NK26-462, không phải nhập lại. Các mẫu 2026 khác trong hệ thống không thuộc bộ này. Không xem kết quả đạt/không đạt của bộ 2026 trước khi khóa (Bước 3). Dòng báo "462 điểm" khi đồng bộ hoặc tính tiêu chí là đủ.

**Bộ nền 2025 (chỉ cho mục 3.1–3.3 và Bước 6):** hệ thống chỉ lấy từ `water_reports` các mẫu thỏa **cả ba điều kiện**:
- ngày lấy mẫu từ **01/01/2025 đến 31/12/2025**;
- trạng thái `status = 'approved'` (đã duyệt);
- có tọa độ `lat`, `lng`.

Kiểm tra trước: tổng số mẫu 2025 đã duyệt khớp với số liệu Tab 1 trong *Kết quả nghiên cứu* (ví dụ n = 2.515).

### 0.3. Dữ liệu chuyên gia
- `delphi_responses`: điểm của từng chuyên gia cho từng tiêu chí. Ba phương diện chấm Likert 1–5 (cần thiết, phù hợp, khả thi); riêng `kha_nang_do` có ba lựa chọn: 3 = Có sẵn ngay, 2 = Có thể thu thập trong kỳ, 1 = Chưa có dữ liệu. KAMET tính trên `can_thiet`, I-CVI tính trên `phu_hop`. **Google Form phải sửa trước khi gửi** (tự động bằng `tools/appscript_delphi_form.gs`, chủ form chạy hàm `suaForm` một lần; sau đó dùng trang trả lời mới trong Sheet)**:** lưới Likert của mỗi tiêu chí chỉ còn ba hàng; "Khả năng đo lường" tách thành một câu trắc nghiệm riêng cho từng tiêu chí, tiêu đề chép **y hệt** tiêu đề câu lưới (kể cả dòng "Nhóm …") rồi thêm ` [Khả năng đo lường]`, có đúng ba nhãn trên. Nhãn khác thì toàn bộ tệp bị từ chối.
- `delphi_experts`: danh mục chuyên gia (`ma_chuyen_gia`, `active`). Mã dạng `CG01…` được cấp **trước** khi gửi phiếu và dùng chung cho cả hai vòng Delphi và ma trận AHP. Hiện có 10 mã `CG01`–`CG10` đang **khóa** (`active = false`); chỉ mở khi cần gửi link AHP.
- `delphi_criteria`: danh mục tiêu chí (KN01–KN11, HQ01–HQ03, DBP01–DBP02).
- Giao diện nhập `delphi_responses` nằm trong bảng "QUY TRÌNH TỰ ĐỘNG" (xem Bước 1). Vòng 1 thu bằng Google Form (mã chuyên gia + điểm Likert); sau khi thu xong, nạp **chỉ mã chuyên gia và điểm** vào `delphi_responses` (`vong = 1`) bằng Supabase (Table Editor > Import CSV hoặc SQL Editor). Không đưa họ tên, đơn vị vào cơ sở dữ liệu để giữ ẩn danh. Bảng này hiện đang trống.

### 0.4. Thuộc tính điểm giám sát
**Bộ 2026:** đơn vị cấp nước điền trên trang `Data_2026`, hệ thống tính phần còn lại từ bản đồ; cách làm ở mục 3.0. Phần dưới đây **chỉ nói về bộ nền 2025**.

- Bảng `point_attributes` có **1.330 dòng** (mỗi điểm một dòng, khóa `point_code`), ứng với mã tiêu chí KN01…KN11, HQ01…HQ03, DBP01…DBP02.
- **Hai nguồn dữ liệu:**
  - *Do đơn vị cấp nước cung cấp* (vị trí mạng, áp lực, bể chứa, nguồn nước, tuổi ống…): đang được các đơn vị rà soát và xác nhận trên Google Sheet. Sau khi họ xác nhận, tạo lại file nạp tương tự `sql/sync_point_attributes_20261211.sql` (khóa `point_code`). **Lưu ý: script này XÓA toàn bộ `point_attributes` rồi nạp lại**, nên sau đó phải chạy lại theo thứ tự `point_attributes_toa_do_tin_cay_20261211.sql` rồi `point_attributes_hq_dbp_20261211.sql`, nếu không các cột HQ/DBP/KN08, `ma_xa` và `do_tin_cay_toa_do` sẽ trống. Nếu tọa độ trong `water_reports` đổi thì phải tạo lại cả file cờ tin cậy.
  - *Hệ thống tự tính bằng PostGIS* (`sql/point_attributes_hq_dbp_20261211.sql`): **HQ01** mật độ dân cư (dân số/diện tích phường/xã có tâm gần điểm nhất); **HQ02** có trường học/bệnh viện/phòng khám/bác sĩ trong **300 m**; **KN08** có bãi rác/trạm trung chuyển/lò mổ trong 300 m; **DBP01 (vùng mù)** điểm chưa từng có mẫu giám sát trước 2025 tại đúng vị trí; **DBP02** khoảng cách tới điểm giám sát gần nhất (m).
- **Độ tin cậy tọa độ** (cột `do_tin_cay_toa_do`: `goc`, `cao`, `trung_binh`, `thap`, `khong_tim_thay`; SQL `sql/point_attributes_toa_do_tin_cay_20261211.sql`). Tiêu chí gần/khoảng cách/vùng mù chỉ tính cho điểm có tọa độ `goc`, `cao`, `trung_binh`; điểm còn lại để trống. Cột `ma_xa` là mã phường/xã dùng làm cụm khi kiểm chứng (để trống nếu không xác định được vị trí).
- Phạm vi: các SQL trên tính DBP01/DBP02 cho **năm nền 2025** (mục 3.1–3.3, 4.2), không dùng cho bộ nghiên cứu 2026. Với năm kế hoạch ≥ 2026, Module 6 **tính lại động** theo năm (Bước 6) và không ghi vào `point_attributes`.
- Giá trị chưa biết để **trống (NULL)**, không điền 0 hay "Không". Ví dụ `xam_nhap_man` chưa có dữ liệu nên KN08 chỉ khẳng định "có" khi `gan_o_nhiem` đúng.
- Điểm thiếu một số tiêu chí vẫn được chấm: hệ thống chia lại trọng số cho các tiêu chí còn dữ liệu, **nhưng điểm có tổng trọng số có dữ liệu dưới 50% thì không có điểm R** (xem Bước 3).
- **Độ phủ hiện tại** (đo ngày 12/12/2026 bằng `scoring-core.js` trên dữ liệu thật, với bộ trọng số đang có trong `criteria_weights`: DBP01, HQ01, HQ02, KN01, KN02, KN06, KN07, KN08): độ phủ trung vị 0,95; **1.323/1.330 điểm đạt ngưỡng 50%** và có R; 7 điểm bị loại, đều là điểm `khong_tim_thay` (chưa xác định được tọa độ). 70 điểm tọa độ mức `thap` có độ phủ 0,5–0,7 vì chưa tính được HQ02/DBP01/DBP02. KN08 chỉ có dữ liệu ở 5 điểm (những điểm gần nguồn ô nhiễm), vì `xam_nhap_man` chưa có dữ liệu nên "không gần" chưa được khẳng định.
- **Cần đo lại sau khi AHP chốt bộ tiêu chí:** bộ trọng số hiện tại là bản tạm; nếu bộ tiêu chí được giữ lại có thêm tiêu chí chưa có dữ liệu (ví dụ KN03 thời gian lưu nước, KN10 khiếu nại, HQ03) thì độ phủ giảm và số điểm có R sẽ thay đổi. Ghi lại số điểm có R và số điểm bị loại của lần chạy chính thức.

---

## Bước 1. KAMET: duyệt bộ tiêu chí bằng Delphi

**Mục đích:** loại các tiêu chí chuyên gia cho là không cần thiết, giữ tiêu chí đạt đồng thuận.

1. Bấm **KAMET - DUYỆT TIÊU CHÍ**.
2. Hệ thống tính từ `delphi_responses` (phương diện `can_thiet`) cho **từng tiêu chí**: Mdqi (trung vị), Mqi (trung bình), Qqi (độ lệch tứ phân vị = (Q3 − Q1)/2), Vqi (**% chuyên gia đổi điểm** giữa vòng 1 và vòng 2, ghép theo mã chuyên gia; chỉ tính được khi đã có vòng 2).
3. Quy tắc theo **Bảng 1.3 và mục 2.4.2 của đề cương** (cố định, không chỉnh tay; mọi ngưỡng ở `NGUONG` trong `ahp-core.js`). **Vòng 1 chỉ để phản hồi:** mọi tiêu chí chuyển `vong_sau` và được hỏi lại ở vòng 2. Sau vòng 2, xét theo thứ tự:

| Thứ tự | Điều kiện | Kết luận |
|---|---|---|
| 1 | Dưới 6 câu trả lời hợp lệ ở vòng 2 | `du_tru` (dự trữ) |
| 2 | Không ghép được mã chuyên gia giữa hai vòng (không có Vqi) | `vong_sau` kèm cảnh báo: kiểm tra lại mã |
| 3 | Qqi > 0,5 | `khong_dong_thuan` |
| 4 | Mqi < 3,5 và Qqi ≤ 0,5 | `loai` |
| 5 | Vqi ≥ 15% và có từ 2 chuyên gia đổi từ 2 mức trở lên theo hướng rời xa trung vị vòng 2 | `khong_dong_thuan` |
| 6 | I-CVI < 0,78 (tỷ lệ chấm 4–5 ở "phù hợp") | `loai` |
| 7 | Trung bình "khả thi" < 3,5 hoặc trên 50% chọn "Chưa có dữ liệu" | `du_tru` |
| 8 | Còn lại | `giu_lai` |

I-CVI làm tròn 2 chữ số khi so với 0,78 (7/9 là đạt). Riêng `KN09` (XR09, biến động theo mùa) sau vòng 2 luôn là `du_tru` trong kỳ này. Giới hạn 7 tiêu chí mỗi nhóm được xét ở bước chốt danh sách AHP, không ở bước này.

4. Xem các chip tổng hợp (có S-CVI/Ave, yêu cầu ≥ 0,90) và bảng chi tiết. Bấm **TÍNH LẠI** nếu vừa nạp thêm dữ liệu.
5. Khi hội đồng đồng ý, bấm **CHỐT KẾT QUẢ VÀO delphi_criteria** và xác nhận.
6. Chỉ có 2 vòng. Sau vòng 2 mà còn `vong_sau` thì nguyên nhân là mã chuyên gia không khớp: sửa mã rồi tính lại.

### Đối chiếu hai người (đề cương mục 2.5.3 đ)
Hai người khác nhau tính độc lập, chênh lệch tuyệt đối tối đa 0,001.
1. Người 2 bấm **Xuất đối chiếu** (cửa sổ KAMET hoặc AHP) để tải `doi_chieu_<ngày>.json`. Tệp chỉ có mã chuyên gia.
2. Tạo sổ cho người 1: `python tools/doi_chieu_2_nguoi.py tao-excel doi_chieu_<ngày>.json nguoi1.xlsx`. Sổ chỉ có dữ liệu thô và công thức, **không** có kết quả của người 2. Người 1 mở bằng Excel, kiểm công thức, bấm Lưu.
3. So sánh: `python tools/doi_chieu_2_nguoi.py so-sanh nguoi1.xlsx doi_chieu_<ngày>.json --nguoi-1 "..." --nguoi-2 "..."`. Lệnh ghi `bang_doi_chieu.csv` và `bien_ban_doi_chieu.md` (có mã băm, chỗ ký); có chỉ số lệch thì báo CHƯA ĐẠT.

Xuất lại sau khi đã chốt KAMET và thu xong AHP để đối chiếu cả trọng số.
**Tự động hoàn toàn (cần Excel trên Windows):** một lệnh tạo sổ công thức, cho Excel tính, so sánh và ghi biên bản.

`python tools/doi_chieu_2_nguoi.py tu-dong <tệp> --nguoi-2 "Người chạy webapp" --ra <thư mục mới>`

| Nội dung | Tệp lấy từ webapp | Khi nào |
|---|---|---|
| Delphi, AHP | `doi_chieu_<ngày>.json` (nút **Xuất đối chiếu**) | Sau khi chốt và thu xong AHP |
| R, R_NC, thứ hạng, nhóm | `doi_chieu_diem_nguy_co_<ngày>.csv` (nút **Xuất số liệu đối chiếu**) | Trước khi khóa |
| χ²/Fisher, xu hướng, Mann–Whitney, AUC, Youden, tỷ lệ phát hiện 20% | `kiem_chung_2026_<ngày>.csv` (nút **Xuất kết quả để người thứ hai tính lại**) | Sau khi mở kết quả |

Chưa có người thứ hai thì biên bản ghi **CHỜ NGƯỜI THỨ HAI KIỂM CHỨNG**. Thành viên kiểm chứng tự mở sổ Excel, xem công thức, bấm Lưu, rồi chạy lệnh `so-sanh` với `--nguoi-1` là tên mình; biên bản mới có đủ hai người để ký. Chỉ ghi tên người thật sự đã làm. Phần Excel không tính lại được (bootstrap, p chính xác, DeLong, hồi quy, vị trí ngưỡng Jenks, độ nhạy) được liệt kê trong biên bản. Có Stata 17 trở lên thì người kiểm chứng chạy thêm `tools/kiem_chung_2026.do` với tệp `kiem_chung_2026_<ngày>.csv`; tệp `.do` này chưa được chạy trên Stata, nên phải thử trước với `test/fixtures/kiem_chung_gia_12.csv` và `kiem_chung_gia_60.csv` (dữ liệu giả), dòng cuối phải báo lệch: 0.

### Quy trình tự động (nút "QUY TRÌNH TỰ ĐỘNG", chỉ admin)

Nút này mở một bảng điều phối cho cả nghiên cứu. Hệ thống tự xác định bước kế tiếp từ dữ liệu trong Supabase và tự chạy các bước không cần người duyệt. Phương pháp có **3 lần gửi link** cho cùng 10 chuyên gia:

| Lần | Nội dung | Kênh | Gửi khi |
|---|---|---|---|
| 1 | Delphi vòng 1, 16 tiêu chí | Google Form (link điền sẵn mã) | Bật ô **Đang bật** của chuyên gia |
| 2 | Delphi vòng 2, hỏi lại toàn bộ tiêu chí | `delphi.html` (link có mã bí mật) | Đã đủ phiếu vòng 1 và đã chốt KAMET vòng 1 (mọi tiêu chí chuyển `vong_sau`) |
| 3 | AHP so sánh cặp các tiêu chí giữ lại | `ahp.html` (link có mã bí mật) | Đã chốt KAMET |

**Cài kênh tự động (một lần, tài khoản chủ form, SPEC-019):**
1. Form > Cài đặt > Câu trả lời: thu email ở chế độ **Đã xác minh**.
2. Form > dấu ba chấm > Apps Script: thay toàn bộ mã cũ bằng `tools/appscript_delphi_tu_dong.gs` và nội dung `delphi-import-core.js` (dán nối tiếp hoặc tạo tệp thứ hai).
3. Chạy `caiDat`, cấp quyền. Chép dòng **BĂM KHÓA KÊNH** cho người quản trị CSDL nạp vào `delphi_kenh_khoa`.
4. Điền mã và email vào trang **Danh bạ** của Sheet trả lời.
5. Chạy `thuNghiem`: phiếu giả đi trọn đường, CSDL tự hoàn tác, bạn nhận ba thư mẫu.
6. Chạy `chinhForm`: mỗi người một phiếu, được sửa phiếu đã nộp, không xem được tổng hợp câu trả lời của người khác. Khi đã chốt vòng 1 thì tắt nhận câu trả lời trên form.

**Danh bạ chuyên gia:** trang **Danh bạ** trong Google Sheet thu câu trả lời, mỗi người một dòng. Chỉ điền hai cột đầu (Mã chuyên gia, Email); ba cột Giai đoạn, Số lần gửi, Gửi gần nhất do hệ thống ghi. Email phải là tài khoản Google mà chuyên gia dùng để nộp phiếu vòng 1; nếu khác, phiếu không vào CSDL và chủ form nhận thư báo. CSDL hiện có mã CG01–CG10; mời thêm người thì phải thêm mã trước.

**Bắt đầu gửi vòng 1 (ngày nào cũng được):**
1. Đã chạy `chinhForm`, `thuNghiem` báo "ĐẠT", và đã điền Danh bạ.
2. Webapp > QUY TRÌNH TỰ ĐỘNG > **Hiện danh sách** > chọn **Đang bật** cho từng chuyên gia. Chưa bật thì không gửi thư nào.
3. Thư mời đi trong khoảng 8–9 giờ sáng kế tiếp (theo múi giờ của dự án Apps Script). Muốn gửi ngay: chạy `hangNgay` trong Apps Script.

Thư có mã chuyên gia và nút mở phiếu; form vòng 1 được điền sẵn mã đó.

**Lịch nhắc tính theo từng người, không theo ngày cố định trên lịch.** Ngày gửi thư mời là mốc 0 của người đó; nếu chưa nộp thì nhắc sau 3, 6 và 9 ngày, rồi ngừng. Ví dụ:

| Chuyên gia | Thư mời | Nhắc 1 | Nhắc 2 | Nhắc 3 |
|---|---|---|---|---|
| CG01, bật để gửi ngày 05/01 | 05/01 | 08/01 | 11/01 | 14/01 |
| CG02, bật muộn hơn, gửi ngày 10/01 | 10/01 | 13/01 | 16/01 | 19/01 |

- **Đã nộp** thì không nhắc nữa ở vòng đó (AHP: phải nộp đủ các ma trận; ma trận có CR > 0,10 phải được xem lại và gửi lần hai).
- **Sang vòng mới** thì gửi thư mời mới và đếm lại từ đầu.
- **Ngừng nhắc một người:** bỏ chọn Đang bật; khi đó họ cũng không nộp được phiếu.
- **Nhắc thêm sau 4 thư:** xóa ô "Số lần gửi" của người đó, hệ thống gửi lại từ thư mời.
- **Hết lịch nhắc không có nghĩa là đóng vòng.** Vòng chỉ đóng khi bạn bấm chốt.
- Đổi khoảng cách hoặc số thư: sửa `CACH_NGAY` (3) và `TOI_DA_GUI` (4, gồm cả thư mời) ở đầu tệp Apps Script.

**Chuyển vòng do bạn bấm:** đủ phiếu vòng 1 thì chốt để đóng vòng 1, thư vòng 2 đi vào sáng hôm sau, chỉ cho người đã nộp vòng 1. Đủ phiếu vòng 2 thì chốt bộ tiêu chí, rồi **chốt danh sách AHP** (Bước 2, mục 2.0); thư AHP chỉ đi sau khi chốt danh sách này, vào sáng hôm sau, cho người đã trả lời đủ hai vòng. Có ít nhất 8 chuyên gia nộp đủ AHP thì lưu trọng số, hệ thống ngừng gửi thư. Nếu có người bỏ dở vòng 2, bảng điều phối vẫn cho bạn duyệt khi mỗi tiêu chí đã có ít nhất 6 câu trả lời, và ghi rõ còn thiếu bao nhiêu phiếu.

Phiếu không vào được CSDL thì chủ form nhận email; sửa nguyên nhân rồi chạy `napLai`.

Trình tự trong bảng điều phối:

1. **Thu phiếu vòng 1:** phiếu nộp trên form tự vào CSDL; nộp lại thì thay phiếu cũ, cho tới khi bạn chốt KAMET lần đầu (đóng vòng 1). Dự phòng khi kênh tự động hỏng: chọn file CSV tải từ Google Sheet (Tệp → Tải xuống → .csv). Hệ thống kiểm tra, hỏi xác nhận rồi ghi một lần. CSV có lỗi thì không ghi gì. Chỉ lưu mã chuyên gia và điểm. Nếu KAMET đã chốt trước đó, nhập lại sẽ đặt các tiêu chí về "ứng viên" (phiếu vòng 2 cũ vẫn còn, cần kiểm tra lại).
2. **Tạo link chuyên gia:** nút "Hiện danh sách" cho link vòng 2 và AHP của từng người, kèm công tắc **Đang bật** (`active`). Link dạng `...#expert=CGxx&k=<mã bí mật>`; mã bí mật chỉ gửi riêng cho đúng người, không đăng công khai. Chỉ bật khi bắt đầu thu phiếu, tắt khi đóng.
3. **Chạy tự động các bước tiếp theo:** hệ thống dừng ở **3 điểm cần bạn duyệt** (chốt KAMET, chốt danh sách AHP, lưu trọng số) và khi **chờ chuyên gia nộp phiếu**. Vòng 2 chỉ chuyển sang chờ duyệt khi mỗi tiêu chí có ít nhất 6 câu trả lời. Nếu có phiếu mới hoặc phiếu sửa sau khi tính, hệ thống từ chối chốt: bấm Tính lại rồi chốt. Hệ thống chỉ chuyển sang bước lưu trọng số khi có ít nhất 8 chuyên gia nộp đủ ma trận hợp lệ (hội đồng dưới 8 người thì cần đủ cả hội đồng, kết quả ghi "sơ bộ").
4. Các bước còn lại (gộp mẫu, chấm điểm R, kiểm chứng thống kê) tự chạy ngay khi bạn mở bảng điều phối; bước cuối hướng dẫn mở tab Kết quả để xuất báo cáo.

Lưu ý:
- Chỉ có **2 vòng Delphi**. Nếu sau vòng 2 vẫn còn `vong_sau`, bảng điều phối dừng: kiểm tra mã chuyên gia ở hai vòng rồi tính lại KAMET.
- Bảng điều phối không tự sửa dữ liệu chuyên gia: link vòng 2 và AHP chỉ mở được khi đúng mã bí mật và `active = true`. Migration: `sql/delphi_experts_cg06_cg10_20261212.sql`, `sql/delphi_round2_20261212.sql`, `sql/ahp_token_20261212.sql`, `sql/delphi_ahp_de_cuong_20261225.sql` (chạy theo thứ tự này, chạy lại an toàn).
- Kiểm thử SQL (chạy trong giao dịch rồi hủy, không để lại dữ liệu): `bash test/sql/run_delphi_round2_test.sh`; AHP: `bash test/sql/run_de_cuong_b_test.sh`. Kiểm thử JS: `node test/pipeline_core_test.js`, `node test/delphi_import_core_test.js`.
- Đã thử trọn 7 bước trên Supabase thật với 10 chuyên gia giả (12/2026), sau đó khôi phục dữ liệu như cũ. Dữ liệu thử không có giá trị nghiên cứu.

**Cách thủ công (dự phòng, không dùng bảng điều phối)** — nạp kết quả Google Form vào `delphi_responses` bằng công cụ dòng lệnh:

1. Tải CSV từ Google Form (Responses → Download). Form phải có ô **Mã chuyên gia** (CG01–CG10, dùng chung hai vòng để ghép Vqi).
2. Kiểm tra và tạo SQL: `python tools/delphi_csv_to_sql.py form.csv --vong 1 --out sql/delphi_v1_import.sql` (vòng 2: `--vong 2`). Công cụ chỉ lấy mã + điểm (họ tên, đơn vị bị bỏ qua), đổi "Rất không đồng ý…Rất đồng ý" thành 1–5 và ba nhãn khả năng đo lường thành 1–3, và **không tạo file nếu có bất kỳ lỗi nào** (mã lạ/trùng, ô trống, nhãn lạ, thiếu tiêu chí). Nếu tên tiêu chí trên form khác danh mục, thêm `--by-order`.
3. Đọc lại file SQL rồi chạy: `supabase db query --linked -f sql/delphi_v1_import.sql`. Chạy lại an toàn (cập nhật điểm). Đừng commit file SQL kết quả thật lên repo công khai.
4. Bấm **TÍNH LẠI** ở bước 1 của KAMET. Kiểm thử công cụ: `python test/delphi_csv_test.py`.

**Điều kiện chuyển bước:** chỉ các tiêu chí `giu_lai` được đưa sang AHP (bước 2).

---

## Bước 2. AHP: xác định trọng số

### 2.0. Chốt danh sách tiêu chí vào AHP

Cần có trước: đã chốt Delphi vòng 2, đủ dữ liệu thuộc tính, mọi điểm đã xếp mức định vị, đã bấm **Tính tiêu chí từ bản đồ**.

1. Mở **CHẤM ĐIỂM NGUY CƠ**, bấm **Chốt danh sách AHP**. Màn hình liệt kê từng tiêu chí: tỷ lệ điểm có dữ liệu (chung và theo ba khu vực), loại bắt buộc/tùy chọn sau rà soát, vào AHP hay chuyển dự trữ kèm lý do. Bước này không dùng kết quả xét nghiệm.
2. Kiểm tra rồi bấm **Chốt danh sách này**. Hệ thống lưu thời điểm, người chốt và toàn bộ bảng trên.
3. Chưa có phiếu AHP nào thì chốt lại được. Có phiếu rồi thì không đổi danh sách. Nếu chốt lại KAMET làm tiêu chí thay đổi, AHP tự đóng cho tới khi chốt lại danh sách.

### 2A. Chuyên gia nộp ma trận so sánh cặp

1. Với mỗi chuyên gia đã có trong `delphi_experts` (`active = true`), gửi **đường link riêng kèm mã bí mật** (lấy ở bảng "QUY TRÌNH TỰ ĐỘNG" → "Hiện danh sách", nút Sao chép cột AHP):

   `https://hcdc-ap.github.io/webgis/ahp.html#expert=<MÃ_CHUYÊN_GIA>&k=<MÃ_BÍ_MẬT>`

   Ví dụ `#expert=CG01&k=...`. Mã chuyên gia không phân biệt chữ hoa/thường. **Link chỉ có `?expert=CG01` mà thiếu mã bí mật `k` sẽ bị từ chối** (máy chủ kiểm mã theo từng chuyên gia). Mã sai, không có trong danh mục hoặc đã khóa thì trang báo lỗi và không cho nộp. Mã bí mật chỉ gửi riêng cho đúng người.
2. Chuyên gia mở link, **không cần đăng nhập**, so sánh từng cặp tiêu chí trong bốn ma trận: **GROUP** (giữa các nhóm), **KN**, **HQ**, **DBP** (trong từng nhóm). Nếu chỉ còn một nhóm tiêu chí thì bỏ ma trận GROUP.
3. Chuyên gia điền đủ thì gửi được, dù **CR (tỷ số nhất quán)** cao hay thấp. Trang không hiện CR trước khi gửi và không bao giờ hiện trọng số.
4. Sau khi gửi, ma trận nào có **CR > 0,10** thì trang báo CR và cặp mâu thuẫn nhất; chuyên gia sửa và gửi lại **một lần**. Ma trận đã đạt thì khóa. Sau lần hai mà CR vẫn > 0,10 thì chuyên gia đó không được tính vào trọng số.
5. Mở lại phiếu cũ sau khi bộ tiêu chí đã đổi: hệ thống khôi phục theo **mã tiêu chí**, không theo vị trí. Ma trận nào có tiêu chí thêm hoặc bớt thì không khôi phục: chuyên gia phải so sánh lại cả ma trận đó rồi mới gửi được.

### 2B. Admin tổng hợp

1. Bấm **TỔNG HỢP TRỌNG SỐ AHP**.
2. Hệ thống gộp các ma trận đã nộp bằng **trung bình nhân từng ô**, tính lại trọng số và CR tổng hợp cho từng ma trận (bảng hiển thị số chuyên gia, λmax, CI, CR). Chỉ tính chuyên gia đã trả lời đủ hai vòng Delphi. Trên bảng có số chuyên gia phải xem lại phiếu (cần báo cáo), trọng số khi bỏ nhóm cấp nước và trọng số bằng nhau để so sánh.
3. Kiểm tra: **CR tổng hợp ≤ 0,10** ở mọi ma trận, và số chuyên gia đủ theo kế hoạch nghiên cứu.
4. Bấm **TÍNH LẠI** nếu có chuyên gia nộp thêm. Hệ thống tính trọng số toàn cục = trọng số nhóm × trọng số cục bộ (tổng luôn = 1).
5. Bấm **LƯU TRỌNG SỐ TOÀN CỤC** và xác nhận. Việc này **ghi đè** bảng `criteria_weights`. Nếu tổng trọng số lệch 1 quá 0,001 thì hệ thống từ chối lưu.

Tab 2 của **KẾT QUẢ NGHIÊN CỨU** dùng cùng phép tổng hợp này nên CR và số chuyên gia hợp lệ ở hai nơi phải giống nhau.

**Điều kiện chuyển bước:** `criteria_weights` có đầy đủ trọng số cho các tiêu chí đã giữ lại.

---

## Bước 3. Chấm điểm nguy cơ

Bấm **CHẤM ĐIỂM NGUY CƠ**. **Đề tài chỉ cần làm mục 3.0.** Mục 3.1 đến 3.3 chạy trên bộ nền 2025, phục vụ bản đồ ưu tiên và Bước 6.

### 3.0. Bộ dữ liệu nghiên cứu 2026 (kết quả của đề tài)

462 mẫu ngoại kiểm ứng với 462 điểm, mã NK26-001 đến NK26-462. Bể chứa và căn hộ trong cùng chung cư trùng tọa độ vẫn là hai điểm riêng.

**Thu thuộc tính (tự động hằng ngày):**
1. Trang `Data_2026` trong Google Sheet: đơn vị cấp nước điền XR01–XR07, XR10, XR11. Tiêu đề và hướng dẫn bằng tiếng Việt; script đọc theo đúng tiêu đề nên không sửa dòng này. Thiếu thì chọn "Chưa có số liệu", không ghi 0 và không phỏng đoán. Giá trị ước lượng phải ghi mã ở cột "Mục nào chỉ là ước lượng?". **XR05** do đơn vị cấp nước đánh giá theo hồ sơ mạng; chọn "Có" thì phải ghi điều kiện và căn cứ, thiếu thì ô đó coi là chưa có. **XR07** đo theo phường/xã: ghi tỷ lệ hộ còn dùng nước giếng ở nơi đã có mạng (hỏi UBND, trạm y tế), chưa có tỷ lệ thì trả lời cột Có/Không; các điểm cùng phường/xã phải giống nhau. Từ 70% số điểm có tỷ lệ thì hệ thống dùng tỷ lệ, dưới mức đó thì dùng Có/Không cho mọi điểm. **XR10** đếm theo phường/xã: các điểm cùng phường/xã phải ghi cùng một số, lệch thì bị báo ở `Loi_dong_bo` và coi là thiếu.
2. Chủ trang tạo dự án riêng tại script.google.com, dán `tools/appscript_thuoc_tinh_2026.gs`, điền `ID_TRANG_TINH`, chạy `caiDat` rồi gửi dòng BĂM KHÓA KÊNH cho người quản trị CSDL. Sau khi khóa được nạp thì chạy `chayThu`.
3. Từ đó khoảng 6–7 giờ sáng mỗi ngày dữ liệu tự vào CSDL. Ô sai được liệt kê ở trang `Loi_dong_bo`; lỗi cả lần đồng bộ thì chủ trang nhận email và CSDL giữ dữ liệu cũ.

**Ngưỡng:** quy định trước ở Bảng 2.2 của đề cương: XR02 dưới 10 m cột nước, XR08 trong 500 m, HQ02 trong 300 m. Phiếu Delphi không hỏi ngưỡng.

**Khi có tọa độ mới:** đơn vị ghi vào **cả hai** cột "Vĩ độ đúng" và "Kinh độ đúng" trên trang `Data_2026`; hai cột "hiện có" do HCDC khóa. Chỉ ghi một cột thì bị báo lỗi ở `Loi_dong_bo`. Sáng hôm sau script tạo đề xuất và gửi thư cho chủ trang. CSDL chưa đổi cho tới khi admin mở **Chấm điểm nguy cơ**, bấm **Duyệt tọa độ**, chọn điểm rồi duyệt hoặc từ chối. Xếp mức định vị phải ghi căn cứ. Duyệt xong thì tính lại tiêu chí từ bản đồ. Khi bộ dữ liệu đã khóa thì không nhận tọa độ mới.

**Chấm và khóa (admin, nút **Chấm điểm nguy cơ**, khối "Bộ dữ liệu nghiên cứu 2026"):**
1. **Rà lớp ranh XR08:** đối chiếu các khu công nghiệp, bãi chôn lấp, nghĩa trang lấy từ OpenStreetMap với danh mục chính thức, chọn **Dùng** hoặc **Bỏ**. Còn vùng chờ rà thì XR08 để trống.
2. **Tính tiêu chí từ bản đồ:** HQ01, HQ02, XR08, BP01, BP02 (12 tháng trước kỳ xét là năm 2025). Ngưỡng XR02 (10 m) và bán kính XR08 (500 m) điền sẵn theo đề cương; chỉ đổi khi có căn cứ, thay đổi được ghi vào biên bản khóa. XR08 chưa xét xâm nhập mặn khi chưa có dữ liệu.
3. **Chấm thử R và R_NC:** xem tỷ lệ có dữ liệu; tiêu chí bắt buộc có dữ liệu ở dưới 70% số điểm, hoặc dưới 50% ở một trong ba khu vực, tự chuyển sang tùy chọn. Điểm Mức 3 và điểm giếng khoan tự khai thác không được chấm. Tiêu chí mà mọi điểm cùng một giá trị bị bỏ cùng trọng số. Mỗi lần chấm thử phải ghi lý do; hệ thống lưu người chấm, thời điểm và lý do, không lưu điểm số.
4. **Xuất số liệu đối chiếu** cho người tính thứ hai làm lại bằng Excel; lệch quá 0,001 phải giải thích trước khi khóa.
5. **Khóa tiêu chí và trọng số:** mọi điểm phải được xếp mức định vị trước: phần lớn tự nhận từ cột "Tọa độ hiện có đúng vị trí lấy mẫu không?" mà đơn vị cấp nước trả lời trên trang `Data_2026`. Bấm **Mức định vị** để xem số còn thiếu, nhận Mức 2 cho điểm khớp bản đồ và xử lý điểm cần xem; chỉ dùng tệp Excel cho điểm phải xếp riêng. Ghi người tham dự, hệ thống lưu mã băm. Sau đó không sửa được phiếu, tiêu chí, trọng số, thuộc tính. Hủy khóa phải ghi lý do và bản khóa cũ vẫn được giữ.
6. **Mở kết quả và kiểm chứng:** chỉ chạy được khi đang khóa. Hệ thống tính lại điểm và so với bản khóa **trước khi hỏi mở**; lệch thì dừng và kết quả vẫn chưa bị mở. Lần đầu phải gõ xác nhận; thời điểm mở được ghi vĩnh viễn. Nếu sau đó hủy khóa và khóa lại, mọi kết quả mới mang nhãn "phân tích bổ sung".

**Hình kiểu Stata:** kết quả hiện thành từng khối theo bố cục Stata (`tabulate`, `ci`, `nptrend`, `ranksum`, `roctab`, `bootstrap`, `logistic`) và đồ thị ROC. Bấm **Tải hình** để lấy PNG chèn vào Word, hoặc **Sao chép tất cả**, **Tải tệp .txt**. Số do webapp tính theo công thức của lệnh Stata tương ứng, không phải do phần mềm Stata chạy, nên hình có dòng "Nguồn: HCDC-Sentinel"; phần phương pháp của báo cáo phải ghi đúng như vậy.

**Đọc kết quả kiểm chứng:** phân tích chính là AUC của R_NC trên mẫu định kỳ. Dưới 10 điểm không đạt thì không kết luận; từ 10 điểm thì có tín hiệu phân biệt chỉ khi cả hai khoảng tin cậy 95% (bootstrap theo phường/xã và Hanley–McNeil) nằm trên 0,5. Dưới 5 điểm không đạt thì chỉ nêu AUC và vị trí các điểm đó. Định vị Mức 3 và mẫu chưa có kết luận đạt/không đạt bị loại, không tính là đạt. Mỗi điểm chỉ có một mẫu nên phân tích "chỉ mẫu đầu tiên" trùng với phân tích chính. Nút xuất cuối trang cho người thứ hai đủ số liệu để tính lại.

**Chưa có:** bản đồ xâm nhập mặn cho XR08; XR09 (tính khi tiêu chí được giữ lại sau Delphi).

**Rà kết luận đạt/không đạt:** sau khi mở, hệ thống đối chiếu kết luận của từng mẫu với bảng ngưỡng đã khóa. Mẫu lệch phải có người xem phiếu gốc, chọn kết luận đúng, ghi tên và căn cứ, rồi mới chạy được kiểm chứng. Kết luận cũ trong phiếu mẫu không bị sửa. Ghi nhầm thì bấm **Sửa kết luận đã rà**: dòng cũ vẫn được giữ, kết luận mới nhất có hiệu lực, và phải chạy lại kiểm chứng.

**Vùng mù của vùng thử nghiệm 2026:** mở bản đồ ưu tiên, mục dò vùng mù, chọn bộ 2026 (cần bản khóa đang có hiệu lực).

### 3.1. Bộ nền 2025, BƯỚC 1: GỘP MẪU → ĐIỂM
1. Bấm **BƯỚC 1: GỘP MẪU → ĐIỂM**.
2. Hệ thống tải các mẫu 2025 đã duyệt có tọa độ (điều kiện ở mục 0.2), gộp thành **điểm giám sát duy nhất** theo tọa độ làm tròn 5 chữ số thập phân.
3. Một điểm được tính **không đạt (`khong_dat = 1`) nếu có ít nhất một mẫu không đạt** (`hl_vs = 'K'`) tại điểm đó.
4. Kết quả lưu vào `monitoring_points` (hiện 1.330 điểm từ 2.515 mẫu). Số điểm sau gộp phải hợp lý so với số mẫu đã tải; ghi lại cả hai số.

### 3.2. Bộ nền 2025, BƯỚC 2: CHẤM ĐIỂM NGUY CƠ
1. Bấm **BƯỚC 2: CHẤM ĐIỂM NGUY CƠ**. Cần có `criteria_weights` (bước 2) và `point_attributes` (mục 0.4); thiếu trọng số thì hệ thống cảnh báo "hoàn tất Module 2 trước".
2. Với mỗi điểm, hệ thống chuẩn hóa từng tiêu chí về thang 0–1 (min–max thuần theo đề cương cho biến liên tục, 0/1 cho biến nhị phân, quy đổi cho biến thứ hạng), rồi tính **R = Σ (trọng số × giá trị chuẩn hóa)**. Tiêu chí thiếu dữ liệu bị bỏ và trọng số được chia lại; **nếu tổng trọng số có dữ liệu của điểm < 50% thì điểm đó không có R** (không xếp hạng, không đưa vào kiểm chứng). Ngưỡng này (`MIN_CRITERIA_COVERAGE = 0,5`) và độ phủ trung bình được lưu trong bằng chứng của lần chạy.
3. Hệ thống xếp hạng R giảm dần và chia **4 nhóm ưu tiên theo tứ phân vị**: *Ưu tiên cao* (R ≥ Q3), *Trung bình-cao*, *Trung bình*, *Thấp* (R < Q1). Điểm bằng R được xếp theo `point_code` để lần chấm nào cũng cho cùng thứ hạng.
4. Kết quả lưu vào `monitoring_points` (`diem_r`, `xep_hang`, `nhom_uu_tien`) và một dòng bằng chứng vào `analysis_runs` (kèm checksum SHA-256 của điểm, trọng số, tham số chuẩn hóa và ngưỡng độ phủ). Điểm bị loại do độ phủ có `diem_r`, `xep_hang`, `nhom_uu_tien` = NULL. Nếu báo chưa ghi được bằng chứng thì lần chấm **chưa hoàn tất**: chấm lại.
5. Bấm **MỞ BẢN ĐỒ ƯU TIÊN** để xem bản đồ các điểm theo nhóm ưu tiên.

**Điều kiện để chạy mục 4.2:** phải có ít nhất **10 điểm có `diem_r`**.

---

### 3.3. Dò vùng mù giám sát bằng nội suy IDW và Kriging (phụ trợ, trên bộ nền 2025)

Webapp có **hai chức năng nội suy độc lập**, đều **không tham gia điểm R**:

| Chức năng | Vị trí | Dữ liệu nội suy | Mục đích | Mã |
|---|---|---|---|---|
| Bản đồ chỉ tiêu hiện trường (IDW) | Bộ lọc bản đồ chính, ô "Nội suy theo thông số" | Clo dư, pH, độ đục, độ màu… đo tại mỗi lần lấy mẫu | Xem khu nào yếu clo, lệch pH; gợi ý nơi nên lấy mẫu (khớp mục 8 của `phuong_phap_nghien_cuu_muc7_moi.docx`) | `updateIDW` trong `app.js` |
| Dò vùng mù (IDW/Kriging) | Bản đồ ưu tiên (mô tả bên dưới) | R̂ nội suy từ điểm R đã chấm | Công cụ phụ trợ phát hiện ô chưa được giám sát | `idw-blind.js` |

Tiêu chí **vùng mù DBP01 và khoảng cách điểm DBP02 trong R chỉ tính từ vị trí điểm bằng SQL** (không dùng kết quả đạt/không đạt hay kết quả nội suy), nên kiểm chứng ở Bước 4 vẫn độc lập. Phần dưới mô tả chức năng thứ hai; `phuong_phap_nghien_cuu_muc7_moi.docx` hiện chưa nhắc tới nó (xem `docs/BAN_THAO_CAP_NHAT_PHUONG_PHAP_MODULE6.md`, mục A).

Theo đề cương, IDW giữ vai trò **phụ trợ** để phát hiện "vùng mù giám sát"; kết quả này **không tham gia điểm R** và không ghi vào `monitoring_points`. Tiêu chí DBP01/DBP02 vẫn tính bằng SQL như cũ (xem Bước 0.4).

Vào **MỞ BẢN ĐỒ ƯU TIÊN** → mục "Dò vùng mù giám sát bằng nội suy IDW" (cần đã chấm điểm R ở bước 3.2):

1. Tham số mặc định: lũy thừa p = 2, k = 12 điểm gần nhất, ô lưới 1 km, ngưỡng mù D = 1.000 m (khoảng P90 của khoảng cách giữa các điểm hiện có: trung vị 236 m, P90 1.360 m), mật độ dân cư tối thiểu 1.000 người/km² (lấy từ `hcm_ward_stats`, ghép với phường/xã có tâm gần nhất như HQ01). Nên chạy thêm với D = 500 và 2.000 m để trình bày độ nhạy.
2. Với mỗi ô lưới nằm trong ranh giới TP.HCM, hệ thống nội suy **R̂** = Σ wᵢRᵢ / Σ wᵢ (wᵢ = 1/dᵢᵖ) và tính khoảng cách tới điểm giám sát gần nhất.
3. **Ô mù** = cách điểm giám sát gần nhất > D và có dân cư. **Ô mù ưu tiên** = ô mù có R̂ ≥ tứ phân vị 3 của R các điểm.
4. **Kiểm chứng:** leave-one-out (bỏ từng điểm, dự đoán từ các điểm còn lại): RMSE, MAE và skill = 1 − RMSE/RMSE_nền. Nếu skill ≤ 0,1 thì R̂ không tốt hơn lấy trung bình, hệ thống **không xếp ô mù ưu tiên** và chỉ báo vùng mù theo khoảng cách.
5. Xuất CSV các ô mù, và bấm "Lưu bằng chứng" để ghi 1 dòng vào `analysis_runs` (tham số, số ô, kết quả leave-one-out, mã băm dữ liệu đầu vào).

**Kriging thường (chọn ở ô "Phương pháp"):** gộp điểm trùng vị trí (≈1 m), tính semivariogram thực nghiệm, khớp mô hình cầu hoặc mũ (nugget, sill riêng, range; chọn mô hình có sai số nhỏ hơn), rồi kriging cục bộ với k = 16 điểm gần nhất. Kriging cho cả ước lượng R̂ lẫn **phương sai kriging σ²** (sai số dự báo). Ô mù được xác định bằng chỉ số **"chưa giải thích" = (σ² − nugget) / sill riêng**, kẹp trong [0, 1]: nugget là nhiễu không giảm được kể cả khi có điểm giám sát sát bên nên được loại ra, chỉ số chỉ phản ánh việc *thiếu điểm lấy mẫu*. Ngưỡng mặc định 0,5. Kiểm chứng bằng chéo 5-fold, **khớp lại variogram trong từng fold**, kèm kiểm tra z = (Ẑ − Z)/σ có trung bình ≈ 0 và phương sai ≈ 1 (nếu lệch xa, sai số σ² không đáng tin). Hệ thống chỉ xếp ô mù ưu tiên khi cả 5 fold khớp được variogram và skill > 0,1.

Chọn phương pháp nào: IDW cho kết quả ổn định, dễ giải thích (khoảng cách); Kriging cho sai số dự báo có cơ sở thống kê. Nên chạy cả hai và so sánh số ô mù; báo cáo chính nên dùng một phương pháp, phương pháp còn lại làm đối chiếu.

Hạn chế cần nêu trong báo cáo: R của các điểm có cấu trúc không gian yếu khi nugget lớn hơn sill riêng, nên R̂ nội suy chỉ cải thiện vừa phải so với lấy trung bình (xem skill); mật độ dân cư lấy theo tâm phường/xã nên phường rộng (vùng ven) có thể sai lệch; ranh giới gồm toàn bộ địa phận TP.HCM mới nên vùng thưa dân bị mặt nạ mật độ loại.

Mã: `idw-core.js`, `kriging-core.js` (tính toán, test `node test/idw_core_test.js`, `node test/kriging_core_test.js`), `idw-blind.js` (giao diện). Chức năng này độc lập với lớp nội suy theo thông số của bản đồ chính (`updateIDW`, `idwLayer`).

---

## Bước 4. Kiểm chứng thống kê

**Câu hỏi nghiên cứu:** điểm nguy cơ có thật sự phân biệt được điểm đạt và điểm không đạt QCVN hay không?

### 4.1. Bộ nghiên cứu 2026 (kết quả của đề tài)

1. Mở **Chấm điểm nguy cơ** > khối **Bộ dữ liệu nghiên cứu 2026**. Bộ dữ liệu phải đang khóa (mục 3.0, bước 5).
2. Bấm **Mở kết quả và kiểm chứng**, gõ câu xác nhận. Không quay lại được.
3. Đọc AUC của R_NC trên mẫu định kỳ trước (phân tích chính), rồi tới các phân tích phụ và độ nhạy. Cách đọc và cách kết luận theo số điểm không đạt ở mục 3.0.
4. Tải hình, tệp `.txt` và tệp CSV cho người thứ hai tính lại. Hệ thống tự ghi một dòng vào `analysis_runs`.

### 4.2. Bộ nền 2025 (thử công cụ, không phải kết quả đề tài)

Module 6 lấy ngưỡng đáp ứng từ lần chạy này. Bộ nền chia 4 nhóm theo tứ phân vị và dùng R; bộ 2026 chia 3 nhóm và dùng R_NC, nên **không so trực tiếp** hai kết quả.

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

**Chạy thử toàn quy trình bằng dữ liệu giả** (cần `supabase` đã link; mọi thứ nằm trong giao dịch `ROLLBACK`, cuối lần chạy tự so số dòng và mã băm của các bảng trước và sau):
- `node test/sim/quy_trinh_db_rollback.js`: 10 phiếu Delphi và AHP giả, từ nộp phiếu tới trọng số và điểm R.
- `node test/sim/nghien_cuu_2026_db_rollback.js`: 462 điểm giả, từ đồng bộ thuộc tính, khóa, mở kết cục tới kiểm chứng; `doc_lap_2026.py` tính lại độc lập. Không đọc kết cục thật của bộ `nk2026`.

Bộ kiểm định thống kê đã được đối chiếu với kết quả chuẩn của bộ dữ liệu cố định `stats_service/verify_dataset.csv` (300 điểm, OR thật ≈ 54,6). Nhóm kỹ thuật có thể chạy lại bằng `python verify.py` và `python independent_check.py` trong thư mục `stats_service`; bằng chứng nằm trong `stats_service/VERIFICATION.md`. Phiên bản chạy trên trình duyệt đã được so khớp với phiên bản native (404 giá trị so sánh, đã thống nhất cách tính VIF).

---

## Bước 5. Xuất kết quả và báo cáo

**Kết quả của đề tài (2026):**

| Mục tiêu | Lấy ở đâu |
|---|---|
| Mô tả thực trạng 462 mẫu | **Kết quả nghiên cứu** > Tab 1 > **Nghiên cứu 2026**: Sơ đồ 3.1, Bảng 3.1, 3.3, 3.4, 3.5 và bản đồ theo phường/xã xem được ngay. Bảng 3.2 và mọi tỷ lệ không đạt chỉ hiện sau khi khóa tiêu chí và mở kết quả ở **Chấm điểm nguy cơ** |
| Bộ tiêu chí và trọng số | **Kết quả nghiên cứu** > Tab 2 (dùng chung, không theo năm) |
| Điểm R, R_NC và kiểm chứng | **Chấm điểm nguy cơ** > khối 2026: hình, `.txt`, CSV đối chiếu (mục 4.1) |

**Cửa sổ KẾT QUẢ NGHIÊN CỨU** có Tab 1 xem được cả hai bộ, còn Tab 3 thuộc bộ nền 2025:

| Tab | Nội dung | Xuất |
|---|---|---|
| Tab 1: Thực trạng, bộ **Nghiên cứu 2026** (mở sẵn) | Bảng 3.1–3.5, Sơ đồ 3.1, tách Tổng / Định kỳ / Đột xuất, đã loại mẫu định vị Mức 3 và ghi rõ số đã loại. Khung cảnh báo ở đầu trang ghi những chỗ số còn tạm, ví dụ điểm chưa xếp mức định vị. Khu vực xếp theo nhóm đi lấy mẫu; đơn vị cấp nước xếp theo cơ sở phụ trách cấp nước của mẫu, không theo phường/xã; Bảng 3.5 xếp theo nơi đặt điểm. | CSV từng bảng |
| Tab 1: Thực trạng, bộ nền 2025 | Thống kê **mô tả** trên mẫu (đơn vị = mẫu): đếm, tỷ lệ theo nhóm thông số, khu vực, loại mẫu. Không suy luận thống kê. | CSV theo nhóm thông số / khu vực / loại mẫu |
| Tab 2: Bộ tiêu chí & trọng số | Kết quả KAMET và trọng số AHP (đơn vị = tiêu chí), đọc trực tiếp từ DB. Bảng trọng số ghi **SỐ TẠM** thì chưa được đưa vào báo cáo; lý do ghi ngay trên bảng | CSV bảng KAMET / bảng trọng số AHP |
| Tab 3: Kiểm chứng & bản đồ ưu tiên | Kết quả mục 4.2, bộ nền 2025 (đơn vị = điểm) | Export CSV, Export PDF |

- **XUẤT BÁO CÁO TỔNG (PDF)**: gom toàn bộ kết quả thành một báo cáo nhiều trang. Tab 1 trong báo cáo là bộ đang chọn (2026 hoặc 2025); Tab 3 luôn là số liệu nền 2025, không đưa vào kết quả đề tài. Mất khoảng 20–30 giây; chờ xong rồi mới đóng cửa sổ. Thời điểm ghi ở chân trang là lần kiểm chứng đang hiện ở Tab 3. Một tab chưa tải được thì hệ thống báo lỗi và không xuất: đóng rồi mở lại cửa sổ. Chữ trong PDF là ảnh nên không chọn hay tìm được; cần số liệu thì dùng CSV.

### Lưu ý về đơn vị phân tích (tránh nhầm khi viết báo cáo)
- Bộ nghiên cứu 2026: 462 mẫu ứng với 462 điểm; phân tích chính dùng điểm có mẫu định kỳ.
- Tab 1, bộ 2026: mỗi bảng ghi đơn vị ngay dưới tên bảng (điểm, mẫu hoặc phường/xã). Tab 1, bộ nền 2025: đơn vị là **mẫu** (n = 2.515).
- Tab 2: đơn vị là **tiêu chí**.
- Tab 3 và mục 3.1–3.3, 4.2: đơn vị là **điểm giám sát** (N = 1.330, bộ nền 2025, trước khi loại điểm thiếu độ phủ). Một điểm "không đạt" nếu có ≥ 1 mẫu không đạt, nên tỷ lệ ở Tab 3 khác Tab 1 (bộ nền 2025).

---

## Bước 6. Đề xuất kế hoạch lấy mẫu năm kế hoạch (Module 6)

**Mục đích:** sau khi bộ tiêu chí và trọng số đã chốt (Bước 1–2), dùng điểm R để đề xuất hoặc đánh giá vị trí lấy mẫu cho một **năm kế hoạch Y ≥ 2026**. Đây là sản phẩm công cụ, **không dùng để chỉnh tiêu chí hay trọng số** và không phải bằng chứng kiểm chứng (Bước 4). Đặc tả: `specs/SPEC-006` đến `SPEC-011`.

**Điều kiện:** tài khoản admin; `criteria_weights` đã lưu; đã áp các migration của Module 6 theo `README.md` (mục SQL); `point_attributes` đã nạp. Bấm **Đề xuất kế hoạch lấy mẫu**.

### 6.1. Thiết lập
1. **Năm kế hoạch** (≥ 2026). Đổi năm thì bảng định mức tải lại theo năm đó.
2. **Số mẫu từng khu vực cấp nước:** hệ thống **tự đề xuất** từ danh mục cơ sở `v_csccn` theo bảng bậc công suất (cấu hình tham chiếu Phụ lục II TT 52/2024/TT-BYT, **chưa đối chiếu nguyên văn Thông tư**) và phân bổ mẫu mạng của nhà máy cấp sỉ theo dân số (bảng `water_wholesale_links`, `water_facility_adjustments`). Ô nền vàng là đề xuất chưa lưu; sửa được rồi bấm **Lưu định mức**. Đã lưu định mức cho năm đó thì kế hoạch dùng định mức đã lưu. Bảng bậc ở mục "Bậc công suất → số mẫu" sửa và lưu được; thiếu bảng bậc hoặc chưa áp migration thì không có đề xuất tự động (hệ thống báo rõ, không chạy bằng số rỗng). Cơ sở nằm ngoài danh mục phường được liệt kê riêng "chưa tính vào định mức".
3. **Trạm nguồn** (không bắt buộc): nhập tay hoặc **Nạp từ v_csccn** (xem trước rồi mới lưu); dùng để tạm phân loại vị trí đầu/giữa/cuối cho điểm thiếu thông tin.
4. **Tham số:** khoảng cách tối thiểu (mặc định 500 m, 200–2.000), dung sai khớp điểm nền (40 m, 30–50), ngưỡng đáp ứng (Youden; chưa có lần chạy Module 4 trong `analysis_runs` thì tự lùi về Q2 và có thông báo), λ ưu tiên điểm không đạt năm trước (mặc định 0, chỉ xếp thứ tự, không đổi R).

### 6.2. Hai chế độ
- **A – Đề xuất danh sách điểm:** chọn đúng N điểm theo định mức từng khu vực và tối thiểu đầu/giữa/cuối, ưu tiên R cao, thỏa khoảng cách tối thiểu. Thuật toán tham lam, kết quả xác định (R giảm dần rồi `point_code` tăng dần), không ngẫu nhiên. Nếu định mức không thực hiện được, hệ thống báo thiếu chứ không nới lỏng ngầm.
- **B – Đánh giá danh sách nhập + hoán đổi:** nhập mỗi dòng `lat,lng[,Đầu|Giữa|Cuối]` (tối đa 1.000 dòng). Hệ thống chấm R, kiểm tra ràng buộc và đề xuất hoán đổi một–đổi–một giữ nguyên tổng số mẫu (tối đa K = 20% × N, kẹp 3–10).

Điểm có R rỗng (độ phủ trọng số < 50%) hoặc tọa độ `khong_tim_thay` **không được chọn**. Điểm có tọa độ chỉ mức phường/xã không bị ràng buộc khoảng cách (chỉ cảnh báo).

### 6.3. Chạy, lưu, xuất
1. Bấm **Chạy đề xuất**. Lần đầu làm giàu thuộc tính của nhiều điểm có thể mất vài chục giây; kết quả được nhớ trong trình duyệt (6 giờ theo năm). **Xóa bộ nhớ đệm** để buộc tính lại.
2. Đọc bảng điểm (nhãn *Giáp ranh*, *Tạm phân loại*, *Kế thừa vị trí*, *R từng phần*, *Chưa xác định vị trí mạng*), bảng tổng hợp có/định mức theo khu vực (ô thiếu tô đỏ), cảnh báo và bản đồ.
3. Phường giáp ranh mặc định tính vào vùng cấp nước chính; đổi vùng trong cột "Đơn vị" sẽ tính lại ngay bảng tổng hợp.
4. **Lưu kế hoạch (sampling_plans)** ghi bằng chứng tái lập (bản chụp trọng số, tham số chuẩn hóa, ngưỡng, tham số, checksum). **Xuất Excel**. Module 6 **không ghi** vào `point_attributes`, `monitoring_points` hay `analysis_runs`.

### 6.4. Hạn chế cần nêu trong báo cáo
- Bảng bậc công suất và mạng lưới cấp sỉ là cấu hình tham chiếu; mạng lưới cấp sỉ **chưa có xác nhận bằng văn bản** của đơn vị cấp nước; công thức cho 437 mẫu trên 89 cơ sở so với 449 mẫu của Phụ lục II (chủ đề tài xác nhận không ép khớp).
- Gán điểm vào phường theo tâm phường gần nhất (gần đúng ở vùng giáp ranh); khoảng cách là khoảng cách thẳng, không theo đường ống.
- Ngưỡng Youden chỉ dùng được sau khi có lần chạy kiểm chứng (Bước 4) được lưu; chưa chạy thì dùng Q2.
- Chưa mô hình hóa ngoại lệ Phụ lục II (trạm hai nguồn, đơn vị không có mẫu bể); riêng hai xà lan Cần Giờ có bảng ngoại lệ.
- Kiểm thử: `node test/planner_core_test.js`, `node test/plan_ui_smoke_test.js`, `node test/init_core_test.js`; SQL `bash test/sql/run_sampling_plan_test.sh` (giao dịch `ROLLBACK`).

---

## Danh mục kiểm tra trước khi công bố kết quả

- [ ] Mọi số liệu trong báo cáo lấy từ bộ 2026 (462 mẫu, 462 điểm), không lẫn số của bộ nền 2025 (Tab 1 khi chọn **Bộ nền 2025**, và Tab 3).
- [ ] Trang `Data_2026` đã được đơn vị cấp nước điền và rà; `Loi_dong_bo` không còn ô lỗi.
- [ ] Bước 1: đã chốt vào `delphi_criteria`, không còn tiêu chí `vong_sau` ngoài kế hoạch.
- [ ] Bước 2: CR tổng hợp ≤ 0,10 ở mọi ma trận, số chuyên gia đủ, đã lưu trọng số (tổng = 1).
- [ ] Bước 3: đã rà lớp ranh XR08, xếp mức định vị cho đủ 462 điểm, đối chiếu R và R_NC bằng Excel (lệch không quá 0,001) rồi mới khóa; đã ghi mã băm bản khóa và số điểm không có R_NC.
- [ ] Đã đọc kết quả phân tích độ nhạy (mục Bước 4) và nêu hạn chế: dữ liệu một năm và tập trung ở tháng 10/2026, các điểm không độc lập về không gian, tọa độ một phần ở mức phường/xã.
- [ ] Bước 4 (mục 4.1): kết quả thuộc đúng bản khóa; nếu có nhãn "phân tích bổ sung" thì báo cáo cũng ghi như vậy; đã ghi mã lần chạy (analysis_runs) và N; tham số α = 0,05, bootstrap = 2.000, seed = 42.
- [ ] Người thứ hai đã tính lại và ký biên bản đối chiếu.
- [ ] Nếu có hồi quy: đọc cảnh báo (VIF, separation) trước khi diễn giải OR.
- [ ] Đã tải hình, `.txt`, CSV của bộ 2026 và lưu cùng với mã lần chạy.
- [ ] Bước 6 (nếu lập kế hoạch): đã đối chiếu bảng bậc công suất với nguyên văn TT 52/2024/TT-BYT, ghi rõ năm kế hoạch, ngưỡng đáp ứng đã dùng (Youden hay Q2) và mã kế hoạch trong `sampling_plans`.

## Xử lý sự cố

| Hiện tượng | Nguyên nhân | Cách xử lý |
|---|---|---|
| Không thấy nút KAMET/AHP/Chấm điểm | Không phải admin | Cấp `role = admin` trong bảng `profiles`. |
| KAMET không có số liệu | `delphi_responses` trống | Nạp dữ liệu chuyên gia (mục 0.3). |
| Link AHP / vòng 2 báo "liên kết không hợp lệ" | Mã hoặc mã bí mật sai, hoặc `active = false` | Lấy lại link từ bảng "QUY TRÌNH TỰ ĐỘNG" (nút Tạo link chuyên gia) và bật `active`. Link dạng `...#expert=CGxx&k=<mã bí mật>` dùng chung mã bí mật cho vòng 2 và AHP (`sql/delphi_round2_20261212.sql`, `sql/ahp_token_20261212.sql`). |
| Tổng hợp AHP báo "chưa có tiêu chí giữ lại" | Chưa chốt KAMET | Làm bước 1. |
| Chấm điểm báo "chưa có trọng số" | Chưa lưu `criteria_weights` | Làm bước 2B. |
| Không có điểm R sau bước 3.2 | `point_attributes` trống hoặc độ phủ < 50% | Nạp thuộc tính điểm (mục 0.4). |
| Kiểm chứng báo "Cần tối thiểu 10 điểm đã có điểm R" | Chưa chấm điểm | Làm bước 3. |
| Kiểm chứng đứng lâu ở trạng thái tải | Lần đầu tải ~60MB hoặc mạng chậm | Đợi 1–2 phút; nếu quá 5 phút, tải lại trang (Ctrl+F5) và chạy lại. |
| Kiểm chứng báo lỗi sau khi đổi mạng | Không tải được thư viện Python từ CDN | Kiểm tra mạng/tường lửa cho phép `cdn.jsdelivr.net`. |
| Kiểm chứng lỗi "worker error" ngay khi bấm | Chính sách CSP trong `index.html` chặn worker tải Pyodide, hoặc chạy qua `server.js` cũ không phục vụ `stats-worker.js`/`stats_core.py` | Dùng bản `index.html` có `cdn.jsdelivr.net` trong `worker-src`; dùng `server.js` bản mới. |
| Không có điểm R dù đã nạp `point_attributes` | Độ phủ trọng số của mọi điểm < 50% | Nạp thêm dữ liệu cho các tiêu chí có trọng số hoặc xem lại bộ tiêu chí đã giữ lại. |
| Module 6 báo "Chưa chạy migration sql/..." | Chưa áp migration của Module 6 | Áp theo thứ tự ở mục SQL của `README.md` (kế hoạch, trạm nguồn, bậc công suất, liên kết cấp sỉ). |
| Module 6: khu vực không có đề xuất / "chưa tính vào định mức" | Thiếu bảng bậc, cơ sở thiếu công suất hoặc ngoài danh mục phường | Nhập bảng bậc; gán tay đơn vị cho cơ sở ngoài danh mục. |
| Module 6 báo lỗi mạng khi mở | Mất kết nối thoáng qua (hệ thống tự thử lại 1 lần) | Mở lại; nếu vẫn lỗi bấm Xóa bộ nhớ đệm rồi tải lại trang. |
| KAMET báo "không ghép được chuyên gia giữa 2 vòng" | Mã chuyên gia ở vòng 2 khác vòng 1 | Dùng cùng một mã (`CG01`…) cho cả hai vòng. |

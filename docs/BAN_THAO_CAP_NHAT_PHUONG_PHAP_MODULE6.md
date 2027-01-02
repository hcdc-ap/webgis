# Bản thảo cập nhật tài liệu "Phương pháp nghiên cứu" (đối chiếu SPEC-006 đến SPEC-011)

> **Ngừng dùng (02/01/2027):** tài liệu nền `phuong_phap_nghien_cuu_muc7_moi.docx` đã xóa (còn trong lịch sử git). Phương pháp hiện hành theo đề cương 01/2027; bản thảo này chỉ giữ để tra cứu.

Trạng thái: **bản thảo đã theo 4 quyết định biên tập của chủ đề tài (2026-12-15)**, chưa đưa vào tệp `.docx`. Soạn từ `phuong_phap_nghien_cuu.docx` (bản cũ, chỉ còn trong lịch sử git) và `phuong_phap_nghien_cuu_muc7_moi.docx` (chỉ đọc, không sửa) và `specs/SPEC-006` đến `SPEC-011`. Tệp này đang ở trạng thái chưa theo dõi (untracked) trong `docs/`; không commit khi chưa được yêu cầu.

Quy ước: đoạn trong khung trích dẫn là văn bản đề xuất đưa nguyên vào tài liệu; số liệu lấy từ phần "Trạng thái triển khai" của spec tương ứng.

**Bố cục sau biên tập** (nền: `phuong_phap_nghien_cuu_muc7_moi.docx`):

| Mục | Nội dung | Thay đổi |
|---|---|---|
| 1–9 | Tóm tắt, thiết kế, dữ liệu, Delphi/KAMET, AHP, điểm R, WLC, IDW/Kriging, kiểm chứng độc lập | Bổ sung nhỏ ở mục 1, 2, 3, 6 (phần B) |
| **10** | **Đề xuất vị trí lấy mẫu cho năm kế hoạch (mới)** | Phần C |
| 11 | Việc cần chốt trước khi bảo vệ (trước là mục 10) | Thêm 4 hàng |
| 12 | Giới hạn nên chủ động nêu (trước là mục 11) | Thêm 5 gạch đầu dòng |
| Phụ lục A | Cấu hình mạng lưới cấp sỉ tham chiếu | Mới |
| Phụ lục B | Số đo hiệu năng hệ thống | Mới |

Khi đưa vào `.docx`, các tham chiếu chéo trong tài liệu gốc "mục 10" (việc cần chốt) và "mục 11" (giới hạn) phải đổi thành mục 11 và mục 12.

---

## A. Kết quả đối chiếu: tài liệu hiện có thiếu gì

Cả hai tệp `.docx` mô tả tới bước kiểm chứng độc lập (mục 1–11). **Chưa có nội dung nào** về chức năng đề xuất vị trí lấy mẫu cho năm kế hoạch (Module 6), dù mục 2 đã nêu "công cụ xếp hạng các vị trí theo R và đề xuất N vị trí ưu tiên".

Mục 8 của bản `muc7_moi` khớp mã cho **bản đồ IDW chỉ tiêu hiện trường** (clo dư, pH… không vào R) và cho tiêu chí vùng mù trong R (chỉ dùng vị trí điểm). Mã còn một công cụ phụ trợ mà tài liệu chưa nhắc: **dò vùng mù bằng IDW/Kriging nội suy R̂** (`idw-blind.js`), không vào R và không ghi `monitoring_points`. Chủ đề tài quyết định **giữ công cụ này** và bổ sung một câu làm rõ vào mục 8 (không cần lập spec mới vì không đổi tính năng).

> **Câu đề xuất chèn vào cuối mục 8 (sau đoạn "Hạn chế cần nêu"):**
> Ngoài việc tính điểm tiêu chí vùng mù (DBP01, DBP02) trực tiếp từ tọa độ trạm bằng SQL, hệ thống cung cấp thêm lớp nội suy bề mặt R̂ (IDW/Kriging) trên bản đồ ưu tiên nhằm hỗ trợ quan sát trực quan vùng trống không gian; lớp hiển thị này chỉ sử dụng điểm R đã tính sẵn, không ghi ngược vào dữ liệu chấm điểm và giữ nguyên tính độc lập của bước kiểm chứng ROC–AUC.

Nên thêm một dòng tương ứng vào bảng "IDW và vùng mù là hai việc khác nhau" của mục 8 (hàng thứ ba: *Lớp nội suy R̂ trên bản đồ ưu tiên; dữ liệu: điểm R đã tính; có tính vào R: không; dùng để: quan sát vùng trống không gian*).

Hai chỗ khác trong tài liệu hiện có **cần sửa cho khớp triển khai**:

1. Mục 7 (bản `muc7_moi`) ghi thời gian lưu nước lấy từ EPANET. Mã Module 6 **không dùng `water_age_gio`** để phân loại đầu/giữa/cuối (SPEC-006, quyết định 2). Nên ghi: "thời gian lưu nước là tiêu chí của R khi có dữ liệu, nhưng không dùng để suy ra vị trí trên mạng khi đề xuất".
2. Mục 3 ghi "Chuẩn hóa tọa độ về VN-2000/WGS84". Tính khoảng cách hàng loạt trong hệ thống thực hiện trên **UTM múi 48N (EPSG:32648)**; nên thêm một câu để người đọc không hiểu nhầm hệ quy chiếu tính khoảng cách.

---

## B. Văn bản đề xuất chèn vào các mục hiện có

### B.1. Mục 1 – sơ đồ và bảng 7 bước

> **Chèn vào sơ đồ (dòng cuối):**
> `R theo năm kế hoạch + định mức theo khu vực cấp nước → Đề xuất N vị trí lấy mẫu (chế độ A) hoặc đánh giá, hoán đổi danh sách có sẵn (chế độ B)`

> **Chèn vào bảng 7 bước (hàng 8):**
>
> | Bước | Công cụ | Vai trò | Câu hỏi nó trả lời |
> |---|---|---|---|
> | 8 | Đề xuất vị trí năm kế hoạch (mục 10) | Ứng dụng | Với N mẫu được duyệt, nên lấy ở những điểm nào? |

### B.2. Mục 2 – thêm Phần D

> **Chèn sau gạch đầu dòng "Phần C":**
> Phần D – Ứng dụng: dùng bộ tiêu chí và trọng số đã chốt để đề xuất vị trí lấy mẫu cho một năm kế hoạch bất kỳ từ 2026 trở đi (Mục tiêu 3). Phần D là sản phẩm công cụ, không phải bằng chứng kiểm chứng: kết quả của phần D không được dùng để điều chỉnh tiêu chí hay trọng số.

### B.3. Mục 3 – thêm bốn gạch đầu dòng

> - Độ tin cậy tọa độ. Mỗi điểm mang nhãn độ tin cậy tọa độ. Điểm chỉ có tọa độ ở mức phường/xã hoặc không định vị được không dùng để áp ràng buộc khoảng cách hay làm giàu thuộc tính không gian; hệ thống chỉ cảnh báo thay vì loại.
> - Tọa độ bất thường. Dữ liệu nguồn có 14 bản ghi `water_reports` và 5 bản ghi `risk_locations` có tọa độ ngoài khung hợp lệ (vĩ độ 8–24, kinh độ 102–110) hoặc thiếu; các hàm không gian bỏ qua những bản ghi này. Việc làm sạch dữ liệu gốc chưa thực hiện.
> - Điểm thiếu mã phường. 7 điểm nền thiếu mã phường được gán mã **tạm trong phiên làm việc** theo tâm phường gần nhất; mã này không ghi đè cơ sở dữ liệu nghiên cứu.
> - Ánh xạ chỉ tiêu chất lượng. Mỗi chỉ tiêu trong báo cáo kết quả phải khớp một mã ngưỡng trong bảng cấu hình ngưỡng (99 mã). Trước đợt rà soát SPEC-011, 9 chỉ tiêu hóa chất có tên cột bắt đầu bằng chữ số (ví dụ `2_4_d`) lệch với tên cột thật (`t_2_4_d`) nên không được đọc và không được chấm; sau khi thống nhất khóa, 10 chỉ tiêu (gồm 2,4,6-Triclorophenol) được đọc đúng. Số mẫu đo của 10 chỉ tiêu này là 1.297–1.307 và không có mẫu vượt ngưỡng nên kết quả mô tả thực trạng 2025 không thay đổi. *Phạm vi kiểm tra: số liệu được xác nhận bằng truy vấn chỉ đọc trên dữ liệu thật; chưa kiểm tra thủ công qua từng thẻ giao diện.*

### B.4. Mục 6 – thêm một đoạn

> Khi áp dụng cho năm kế hoạch Y ≥ 2026, điểm R được tính lại bằng cùng công thức, cùng trọng số AHP và cùng tham số chuẩn hóa min–max của lần chạy tham chiếu (cố định để điểm R so sánh được giữa các năm). Hai tiêu chí thuộc nhóm Độ bao phủ được tính động theo năm Y: "vùng mù" là điểm chưa từng có mẫu trước ngày 1/1/Y tại đúng mã điểm, và "khoảng cách tới điểm gần nhất" là khoảng cách tới điểm có mẫu đã duyệt của năm Y−1 (khác mã). Mỗi lần chạy lưu bản chụp trọng số và tham số chuẩn hóa đã dùng để có thể tái lập.

### B.5. Mục 11 (trước là mục 10) – thêm hàng

| # | Vấn đề | Đề xuất |
|---|---|---|
| 8 | Bảng bậc công suất → số mẫu là cấu hình tham chiếu Phụ lục II TT 52/2024/TT-BYT, chưa đối chiếu nguyên văn | Đối chiếu nguyên văn trước khi dùng số mẫu đề xuất làm căn cứ chính thức |
| 9 | Tổng số mẫu theo công thức (437 trên 89 cơ sở) so với Phụ lục II (449) chênh 12 | Đã được chủ đề tài xác nhận không ép khớp; nêu nguyên nhân là cơ cấu cơ sở trong danh mục khác Phụ lục II |
| 10 | Cấu hình mạng lưới cấp sỉ (23 liên kết, 2 ngoại lệ xà lan) chưa có xác nhận bằng văn bản của đơn vị cấp nước | Xin xác nhận và ghi nguồn xác nhận (Phụ lục A) |
| 11 | Chưa có lần chạy kiểm chứng (Module 3, 4) lưu trong cơ sở dữ liệu nên ngưỡng Youden chưa dùng được | Khi chưa có, hệ thống lùi về tứ phân vị thứ hai (Q2) và báo rõ trên giao diện |

### B.6. Mục 12 (trước là mục 11) – thêm gạch đầu dòng

> - Đề xuất vị trí dùng thuật toán tham lam nên không bảo đảm tối ưu toàn cục; chênh lệch so với vét cạn chỉ được đo trên dữ liệu thử.
> - Phép gán điểm vào phường dùng tâm phường gần nhất (do dữ liệu ranh giới hiện là điểm, chưa phải đa giác), nên là gần đúng ở vùng giáp ranh.
> - Định mức số mẫu theo công thức chưa mô hình hóa các ngoại lệ của Phụ lục II (trạm hai nguồn, đơn vị không có mẫu bể); riêng hai xà lan Cần Giờ được xử lý bằng bảng ngoại lệ.
> - Việc chia mẫu của nhà máy cấp sỉ cho các khu vực nhận nước dựa trên dân số phường (chia đều cho các khu vực của phường giáp ranh) và cấu hình mạng lưới tham chiếu chưa có xác nhận bằng văn bản của đơn vị cấp nước; chưa dùng số hộ hay lưu lượng thực.
> - Khoảng cách tính là khoảng cách thẳng, không theo đường ống (cùng hạn chế với IDW ở mục 8).

---

## C. Mục mới: "10. Đề xuất vị trí lấy mẫu cho năm kế hoạch"

(Đặt ngay sau mục 9.)

### 10.1. Mục đích và phạm vi

Sau khi bộ tiêu chí và trọng số được chốt, hệ thống hỗ trợ lập kế hoạch ngoại kiểm cho một năm kế hoạch Y (Y ≥ 2026) theo hai chế độ:

- **Chế độ A – Đề xuất.** Từ tập ứng viên gồm điểm nền 2025 và điểm phát sinh năm Y−1, chọn đúng N điểm theo định mức của từng khu vực cấp nước và số mẫu tối thiểu ở đầu, giữa, cuối mạng.
- **Chế độ B – Đánh giá và hoán đổi.** Người dùng nhập danh sách vị trí (vĩ độ, kinh độ, có thể kèm vị trí trên mạng); hệ thống chấm R, kiểm tra các ràng buộc và đề xuất các phép hoán đổi một–đổi–một, **giữ nguyên tổng số mẫu**.

Chức năng chỉ dành cho quản trị viên và không ghi vào dữ liệu nghiên cứu nền 2025 (điểm giám sát, thuộc tính điểm, kết quả kiểm chứng); kết quả được lưu ở bảng riêng cùng bằng chứng tái lập.

### 10.2. Định mức số mẫu theo công suất

Số mẫu của từng khu vực cấp nước là tổng số mẫu của các cơ sở cấp nước đặt trong khu vực đó. Số mẫu của một cơ sở được tra theo công suất thiết kế (m³/ngày) từ bảng bậc lưu trong cơ sở dữ liệu, không nằm trong mã nguồn (nguyên tắc không mã hóa cứng).

**Bảng 10.1. Bảng bậc công suất (cấu hình tham số mặc định tham chiếu Phụ lục II Thông tư 52/2024/TT-BYT; quản trị viên có thể cập nhật động trên cơ sở dữ liệu)**

| Công suất c (m³/ngày) | Tổng mẫu/cơ sở | Trong đó mẫu bể (nhóm Đầu) | Mẫu mạng |
|---|---|---|---|
| c < 1.000 | 2 | 1 | 1 (hộ cuối mạng, tính vào tối thiểu Cuối) |
| 1.000 ≤ c < 15.000 | 3 | 1 | 2 |
| 15.000 ≤ c < 30.000 | 4 | 1 | 3 |
| c ≥ 30.000 | 4 + ⌊(c − 30.000)/15.000⌋ | 1 | 3 + ⌊(c − 30.000)/15.000⌋ |

*Phạm vi và giới hạn của bảng bậc.* Các giá trị trong Bảng 10.1 là cấu hình tham chiếu; **chưa được đối chiếu nguyên văn với văn bản Thông tư** và cần được đối chiếu trước khi dùng số mẫu đề xuất làm căn cứ chính thức. Phép làm tròn xuống ở bậc trên cùng là quy định đã được chủ đề tài chốt; hệ thống cho phép đổi sang làm tròn lên bằng cấu hình. Mỗi bậc có "năm bắt đầu hiệu lực"; năm kế hoạch Y dùng bộ bậc có năm hiệu lực lớn nhất không vượt quá Y, nên không phải nhập lại mỗi năm. Tại thời điểm soạn bản thảo, bộ bậc này đã được kiểm thử trong giao dịch hoàn tác nhưng **chưa được áp lên cơ sở dữ liệu vận hành** (SPEC-008), nên số liệu ở mục này phản ánh cấu hình đề xuất.

*Kết quả đối chiếu.* Áp công thức cho 89 cơ sở trong danh mục cho **437 mẫu**, so với **449 mẫu** của Phụ lục II; chênh 12 mẫu do cơ cấu cơ sở trong danh mục khác Phụ lục II, và chủ đề tài quyết định không ép số khớp. Có 86/89 cơ sở được ghép vào 168 phường/xã (429 mẫu); 3 cơ sở nằm ngoài danh mục phường (8 mẫu) được liệt kê riêng để gán tay.

### 10.3. Phân bổ mẫu của nhà máy cấp sỉ

Một nhà máy cấp sỉ đặt ở một khu vực nhưng cấp nước cho mạng của nhiều khu vực. Nếu cộng toàn bộ mẫu vào khu vực đặt nhà máy thì khu vực này dư mẫu còn các khu vực nhận nước thiếu mẫu. Trên dữ liệu thật, ba nhà máy cấp sỉ đặt ở Thủ Đức (700.000 + 300.000 + 300.000 m³/ngày) kéo theo 47 + 21 + 21 mẫu mạng nằm hết ở Thủ Đức, và bốn khu vực không có cơ sở nào phải nhập tay.

Quy mô cấu hình: **7 nhà máy cấp sỉ, 23 liên kết (tới 11 khu vực nhận nước khác nhau trong tổng số 22 khu vực cấp nước), và 2 ngoại lệ xà lan Cần Giờ**. Quy tắc phân bổ:

1. Mẫu bể giữ ở khu vực đặt nhà máy.
2. Mẫu mạng chia cho các khu vực nhận nước theo trọng số `trọng số liên kết × dân số khu vực`.
3. Dân số khu vực P(u) = Σ (dân số phường / số khu vực mà phường thuộc về), cộng trên các phường của khu vực u; dữ liệu dân số của **168 phường/xã** (đều có dân số > 0; tổng 14.665.767 người).
4. Chia theo **phương pháp số dư lớn nhất**: mỗi khu vực nhận phần nguyên, phần dư chia cho khu vực có phần thập phân lớn nhất; hòa thì theo mã khu vực tăng dần để kết quả tái lập.
5. Tổng số mẫu được bảo toàn (tổng sau phân bổ bằng tổng trước phân bổ). Ngoại lệ xà lan chỉ cộng vào tối thiểu Cuối chứ không đổi tổng.

Ví dụ: mẫu mạng của Nhà máy nước Thủ Đức là 4 + ⌊(700.000 − 30.000)/15.000⌋ − 1 mẫu bể = 47, chia cho bốn khu vực nhận: Thủ Đức 22, Bến Thành 6, Gia Định 11, Phú Hòa Tân 8. Sau phân bổ, 22/22 khu vực đều có định mức đề xuất (trước đó 4 khu vực phải nhập tay); tổng mẫu của Cần Giờ giữ nguyên 18, riêng tối thiểu Cuối tăng thêm 2 do hai xà lan trung chuyển.

*Phạm vi và giới hạn.* Danh sách chi tiết các liên kết nằm ở Phụ lục A. Đây là cấu hình mạng lưới truyền tải tham chiếu phục vụ nghiên cứu, **chưa có xác nhận bằng văn bản của đơn vị cấp nước**; dân số là trọng số duy nhất (chưa dùng số hộ hay lưu lượng thực).

### 10.4. Thuộc tính điểm cho năm kế hoạch

- **Kế thừa thuộc tính.** Điểm của năm Y chỉ có vĩ độ, kinh độ được khớp với điểm nền gần nhất trong dung sai (mặc định 40 m, điều chỉnh 30–50 m) và chỉ kế thừa nhóm thuộc tính ổn định theo thời gian (vị trí trên mạng, áp lực yếu, bể chứa, nguồn giếng, điểm bất lợi, mối đấu nối, vật liệu ống). Các thuộc tính biến động (thời gian lưu nước, khiếu nại, tuổi ống) và thuộc tính suy ra từ GIS **không** kế thừa mà tính lại. Giá trị người dùng nhập luôn thắng; khi có nhiều điểm nền ứng viên thì chọn điểm gần nhất, rồi bản có năm hiệu lực mới nhất không vượt Y, rồi mã điểm nhỏ nhất.
- **Vị trí trên mạng.** Ưu tiên giá trị khai báo; kế đến giá trị kế thừa; nếu thiếu thì chia ba theo khoảng cách tới trạm nguồn cùng khu vực (nhãn "tạm phân loại"), chỉ áp dụng khi khu vực có ít nhất 6 điểm tham chiếu; còn lại gắn nhãn "chưa xác định vị trí mạng" để người dùng chọn tay.
- **Làm giàu thuộc tính không gian** (mật độ dân cư, gần cơ sở nhạy cảm, gần nguồn ô nhiễm, vùng mù, khoảng cách điểm): tính ở cơ sở dữ liệu bằng hàm chỉ đọc, bán kính 300 m, trên hệ UTM múi 48N, bỏ các tọa độ ngoài khung hợp lệ. Cách này nhanh hơn khoảng 7 lần so với tính trắc địa từng cặp điểm, với sai khác không quá vài mét ở cự ly sử dụng (đo thực tế lệch ≤ 2,5 m).

### 10.5. Thuật toán chọn điểm

**Chế độ A.** (1) Kiểm tra khả thi: nếu định mức không thực hiện được thì báo lỗi chứ không nới lỏng ngầm; (2) chọn trước các chỗ bắt buộc theo từng cặp (khu vực, vị trí đầu/giữa/cuối); (3) lấp đủ N_i của từng khu vực bằng các điểm có R cao nhất; (4) ở mỗi bước kiểm tra khoảng cách tối thiểu giữa các điểm đã chọn. Điểm có R rỗng (độ phủ trọng số dưới 50%) hoặc tọa độ không tìm thấy không được chọn. Thuật toán tham lam, kết quả xác định (sắp theo R giảm dần, rồi mã điểm tăng dần; không dùng số ngẫu nhiên).

**Chế độ B.** Với danh sách đầu vào, hệ thống tính các ràng buộc cứng, thiếu hụt theo (khu vực, vị trí), độ lệch so với định mức và cảnh báo. Hoán đổi chỉ được đề xuất nếu **không làm xấu** bất kỳ thiếu hụt hay độ lệch định mức nào; khi nhằm giảm vi phạm cứng thì R phải tăng thật sự; không bỏ điểm đang giữ chỗ bắt buộc cuối cùng. Số hoán đổi tối đa K = 20% × N làm tròn lên, tối thiểu 3, tối đa 10.

**Ngưỡng "đáp ứng" của điểm.** Mặc định dùng ngưỡng Youden của lần chạy kiểm chứng; nếu chưa có thì lùi về tứ phân vị thứ hai (Q2) của chính tập điểm năm Y và hiển thị rõ. Nếu ngưỡng Youden cao hơn tứ phân vị thứ ba của năm Y thì hiện cảnh báo lệch phân bố.

### 10.6. Bảng tóm tắt thông số thuật toán

**Bảng 10.2. Thông số của quy trình đề xuất vị trí**

| Thông số | Giá trị mặc định / quy tắc | Phạm vi điều chỉnh | Nơi lưu | Nguồn |
|---|---|---|---|---|
| Năm kế hoạch Y | do người dùng chọn | ≥ 2026 | tham số kế hoạch | SPEC-006 |
| Khoảng cách tối thiểu giữa hai điểm d_min | 500 m | 200–2.000 m | tham số kế hoạch | SPEC-006 |
| Dung sai kế thừa thuộc tính | 40 m | 30–50 m | tham số kế hoạch | SPEC-006 |
| Số hoán đổi tối đa K | ⌈20% × N⌉, tối thiểu 3, tối đa 10 | quản trị viên sửa được | tham số kế hoạch | SPEC-006 |
| Hệ số ưu tiên điểm không đạt năm trước λ | 0 (chỉ dùng xếp thứ tự, không đổi R) | 0–1 | tham số kế hoạch | SPEC-006 |
| Độ phủ trọng số tối thiểu để tính R | 50% | hằng số khoa học dùng chung | mã lõi chấm điểm | INV-07 |
| Ngưỡng đáp ứng | Youden, lùi về Q2 | Youden / Q2 / Q3 | bản chụp kế hoạch | SPEC-006 |
| Bán kính làm giàu không gian | 300 m | — | hàm cơ sở dữ liệu | SPEC-006 |
| Hệ tọa độ tính khoảng cách | UTM 48N (EPSG:32648) | — | hàm cơ sở dữ liệu | INV-09 |
| Khung tọa độ hợp lệ | vĩ độ 8–24, kinh độ 102–110 | — | hàm cơ sở dữ liệu | INV-09 |
| Số điểm tối đa mỗi lần gọi hàm / mỗi lô | 1.000 / 450 điểm, tối đa 2 lô song song | — | mã giao diện | SPEC-006 |
| Số điểm tham chiếu tối thiểu để chia ba theo khoảng cách | 6 | — | mã lõi | SPEC-006 |
| Bộ bậc công suất | 4 bậc (Bảng 10.1), năm hiệu lực 2026 | quản trị viên sửa được | bảng bậc | SPEC-008 |
| Làm tròn bậc trên cùng | xuống (⌊ ⌋) | xuống / lên | bảng bậc | SPEC-008 |
| Phân bổ cấp sỉ | trọng số × dân số khu vực, số dư lớn nhất | trọng số liên kết (> 0) | bảng liên kết | SPEC-009 |
| Ngoại lệ xà lan Cần Giờ | +1 tối thiểu Cuối mỗi xà lan (+2 tổng) | 0–5 mỗi cơ sở | bảng ngoại lệ | SPEC-009 |

### 10.7. Tính tái lập và bằng chứng

Mỗi kế hoạch được lưu cùng: bản chụp trọng số tại thời điểm chạy, tham số chuẩn hóa, ngưỡng, tham số kế hoạch, lựa chọn đổi khu vực của phường giáp ranh, bản chụp liên kết cấp sỉ và ngoại lệ đã dùng, và mã kiểm (checksum) đầu vào. Không dùng số ngẫu nhiên ở bất kỳ bước chọn điểm nào, nên cùng đầu vào cho cùng kết quả.

### 10.8. Triển khai hệ thống: truy xuất song song và bộ nhớ đệm

Các bảng danh mục ít thay đổi (trọng số, đơn vị cấp nước, liên kết phường–khu vực, dân số, trạm nguồn, bảng bậc, liên kết cấp sỉ) và dữ liệu thuộc tính điểm được tải **song song** trong một đợt thay vì tuần tự; truy vấn chỉ chọn các cột cần dùng thay vì toàn bộ cột. Các bảng danh mục được giữ trong **bộ nhớ đệm của trang** tối đa 30 phút (không lưu vào bộ nhớ lâu dài của trình duyệt); riêng định mức theo năm và kết quả của các lần chạy kiểm chứng luôn đọc mới. Mọi thao tác lưu cấu hình làm mất hiệu lực đúng phần đệm liên quan. Lỗi mạng thoáng qua được thử lại một lần sau 500 ms; lỗi có mã trạng thái 400, 401, 403 hoặc mã lỗi của máy chủ dữ liệu thì không thử lại, và dữ liệu lỗi không bao giờ được ghi vào bộ nhớ đệm. Số đo hiệu năng tham khảo ở Phụ lục B.

### 10.9. Kiểm thử

**Bảng 10.3. Kết quả kiểm thử tự động (trạng thái gần nhất ghi trong từng spec)**

| Tầng | Số kiểm thử đạt | Ghi chú |
|---|---|---|
| Lõi tính toán (không cần cơ sở dữ liệu) | 90 | gồm số dư lớn nhất, phân bổ cấp sỉ, bậc công suất; đã thử phá từng chỗ chính |
| Giao diện với máy chủ dữ liệu giả | 55 | gồm tải song song, bộ nhớ đệm, thử lại lỗi mạng |
| SQL và phân quyền (giao dịch hoàn tác) | 21 (kế hoạch), 21 (trạm nguồn), 15 (seed bậc), 42 (liên kết cấp sỉ) | người dùng thường và ẩn danh bị chặn; ràng buộc đầu vào |
| Ánh xạ chỉ tiêu chất lượng | 6 | khớp 99 mã ngưỡng; huy hiệu tỷ lệ đạt |

*Phạm vi kiểm tra.* Số liệu lấy từ phần ghi trạng thái từng spec tại các thời điểm khác nhau; con số mới nhất của lõi và giao diện là 90 và 55, các nhóm SQL chưa chạy lại sau 2026-12-14. Chức năng chưa được thử bằng tài khoản quản trị thật qua toàn bộ giao diện trong các spec 007–009; việc kiểm tra này còn mở.

---

## D. Phần mục 11–12 và phụ lục

Mục 11 (Việc cần chốt) và mục 12 (Giới hạn) giữ nguyên văn bản gốc, thêm các hàng và gạch đầu dòng ở B.5 và B.6.

### Phụ lục A. Cấu hình mạng lưới cấp sỉ tham chiếu

*Ghi chú phạm vi:* bảng dưới đây là cấu hình mạng lưới truyền tải tham chiếu phục vụ nghiên cứu, **chưa có xác nhận bằng văn bản của đơn vị cấp nước**. Mỗi liên kết có trọng số 1,0 (nhân với dân số khu vực nhận khi phân bổ). Cấu hình lưu trong cơ sở dữ liệu, quản trị viên cập nhật được; tên khu vực nhận nước là tên đơn vị trong bảng `water_units` (đối chiếu ngày 2026-12-15); tên nhà máy cấp sỉ và công suất lấy từ `csccn_name` và `capacity` của view `v_csccn` (đối chiếu ngày 2026-12-15; số liên kết mỗi nhà máy khớp bảng liên kết).

| Nhà máy cấp sỉ (công suất, m³/ngày) | Khu vực nhận nước |
|---|---|
| Nhà máy nước Thủ Đức (700.000) | CP Cấp nước Thủ Đức; CP Cấp nước Bến Thành; CP Cấp nước Gia Định; CP Cấp nước Phú Hòa Tân |
| Nhà máy nước BOO Thủ Đức (300.000) | CP Cấp nước Thủ Đức; CP Cấp nước Phú Hòa Tân |
| Nhà máy nước Thủ Đức 3 (300.000) | CP Cấp nước Thủ Đức; CP Cấp nước Phú Hòa Tân |
| Nhà máy nước Tân Hiệp (300.000) | TNHH MTV Nước ngầm Sài Gòn; CP Cấp nước Gia Định; CP Cấp nước Tân Hòa; CP Cấp nước Trung An; CP Cấp nước Chợ Lớn |
| Nhà máy nước Tân Hiệp 2 (300.000) | TNHH MTV Nước ngầm Sài Gòn; CP Cấp nước Gia Định; CP Cấp nước Tân Hòa; CP Cấp nước Trung An; CP Cấp nước Chợ Lớn |
| Nhà máy nước Kênh Đông (150.000) | CP Hạ tầng Nước Sài Gòn (Saigon Water) — Củ Chi; CP Cấp nước Gia Định; CP Cấp nước Tân Hòa |
| NMN Hồ Đá Đen (225.000) | BWACO — Xí nghiệp Cấp nước Bà Rịa; BWACO — Xí nghiệp Cấp nước Long Điền |
| **Tổng** | **7 nhà máy, 23 liên kết, 11 khu vực nhận khác nhau** |

Ngoại lệ xà lan trung chuyển Cần Giờ (460 và 490 m³/ngày): mỗi xà lan cộng 1 vào tối thiểu Cuối của khu vực đặt cơ sở, ghi chú "tăng giám sát cuối mạng"; giá trị 1 mỗi xà lan là lựa chọn đã được chủ đề tài chốt.

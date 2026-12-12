# Ví dụ minh họa phương pháp nghiên cứu và xử lý dữ liệu

Đề tài: Xây dựng bộ tiêu chí xác định vị trí điểm lấy mẫu giám sát ngoại kiểm chất lượng nước sạch tại TP.HCM.
Tài liệu dành cho hội đồng: mỗi bước có một ví dụ nhỏ, số liệu tính bằng chính công cụ của đề tài (`ahp-core.js`, `scoring-core.js`). Các ví dụ nhỏ là số minh họa; số liệu thật của đề tài ghi riêng ở mục 1.

## Bức tranh chung (1 phút)

```
Dữ liệu ngoại kiểm 2025          Chuyên gia (Delphi + AHP)
 2.515 mẫu → 1.330 điểm            chọn tiêu chí + gán trọng số
        │                                   │
        └────── Chấm điểm nguy cơ R ◄───────┘
                      │
        So sánh R với kết quả thật (đạt / không đạt)
                      │
            Bản đồ ưu tiên vị trí lấy mẫu
```

Ý tưởng: vị trí nào có nhiều yếu tố làm nước dễ mất an toàn (cuối mạng, áp lực yếu, bể chứa…) thì điểm nguy cơ R cao, nên ưu tiên lấy mẫu. Sau đó dùng kết quả xét nghiệm năm 2025 để kiểm tra xem R có thật sự dự báo tốt hay không.

## 1. Dữ liệu thật của đề tài (năm 2025)

| Chỉ số | Giá trị |
|---|---|
| Số mẫu ngoại kiểm có tọa độ | 2.515 |
| Số điểm giám sát duy nhất (gộp theo tọa độ) | 1.330 |
| Số điểm không đạt (≥ 1 mẫu không đạt) | 296 (22,3%) |

Lưu ý khi trình hội đồng: đề cương đang ghi 1.297 điểm. Sau khi chuẩn hóa lại tọa độ, con số trong cơ sở dữ liệu là 1.330. Cần thống nhất con số này trong đề cương.

## 2. Bước 1 – Gộp mẫu thành điểm (vì sao cần?)

Một vị trí có thể được lấy mẫu nhiều lần trong năm. Các mẫu cùng chỗ không độc lập với nhau, nên phải gộp về cấp điểm trước khi phân tích.

Ví dụ: 6 mẫu ở 3 vị trí.

| Vị trí (tọa độ làm tròn 5 chữ số) | Số mẫu | Số mẫu không đạt | Kết luận điểm |
|---|---|---|---|
| Điểm A | 3 | 1 | **Không đạt** (có ≥ 1 mẫu không đạt) |
| Điểm B | 2 | 0 | Đạt |
| Điểm C | 1 | 1 | **Không đạt** |

Quy tắc: chỉ cần một mẫu không đạt trong năm thì điểm đó là "không đạt". Tỷ lệ mẫu không đạt của điểm (A: 1/3 = 33%) được giữ lại cho phân tích độ nhạy.

## 3. Bước 2 – Chuyên gia gán trọng số bằng AHP

Hỏi chuyên gia theo từng cặp: "tiêu chí nào quan trọng hơn, và hơn mấy lần?" (thang 1–9).

Ví dụ với 3 nhóm A (Khả năng xảy ra), B (Hậu quả), C (Độ bao phủ):

| | A | B | C |
|---|---|---|---|
| A | 1 | 3 | 5 |
| B | 1/3 | 1 | 3 |
| C | 1/5 | 1/3 | 1 |

Đọc ma trận: "A quan trọng hơn B gấp 3 lần, hơn C gấp 5 lần".

Kết quả tính bằng công cụ:

| Nhóm | Trọng số |
|---|---|
| A – Khả năng xảy ra | **0,633** |
| B – Hậu quả | **0,261** |
| C – Độ bao phủ | **0,106** |

Kiểm tra mâu thuẫn trong đánh giá: λmax = 3,039; CI = 0,019; **CR = 0,033**. Quy ước CR ≤ 0,10 là chấp nhận được, nên bộ trọng số này đạt. Nếu CR > 0,10 thì chuyên gia phải đánh giá lại.

Khi có nhiều chuyên gia, mỗi cặp được gộp bằng **trung bình nhân**. Ví dụ ba chuyên gia chấm cặp A/B lần lượt 3, 2, 4 → ∛(3×2×4) = **2,884**.

## 4. Bước 3 – Chấm điểm nguy cơ R cho từng điểm

Mỗi tiêu chí được quy về thang 0–1 (càng gần 1 càng nguy cơ), rồi nhân với trọng số và cộng lại:

> R = Σ (trọng số × giá trị chuẩn hóa)

Ví dụ với 3 tiêu chí: vị trí mạng (Đầu = 0, Giữa = 0,5, Cuối = 1), áp lực yếu (Có = 1), qua bể chứa (Có = 1), trọng số lấy từ ví dụ trên (0,633 / 0,261 / 0,106).

| Điểm | Vị trí mạng | Áp lực yếu | Bể chứa | Cách tính | **R** |
|---|---|---|---|---|---|
| P1 | Cuối (1) | Có (1) | Có (1) | 0,633 + 0,261 + 0,106 | **1,000** |
| P2 | Giữa (0,5) | Không (0) | Có (1) | 0,317 + 0 + 0,106 | **0,422** |
| P3 | Đầu (0) | Không (0) | Không (0) | 0 | **0,000** |

P1 có mọi yếu tố bất lợi nên được ưu tiên lấy mẫu nhất; P3 thì thấp nhất.

## 5. Điểm thiếu dữ liệu xử lý thế nào?

Điểm P4 chỉ biết vị trí mạng là "Cuối", chưa biết áp lực và bể chứa. Công cụ chia lại trọng số trên tiêu chí còn có dữ liệu, nên R(P4) = 1,000. Cách làm này tránh phạt điểm chỉ vì thiếu dữ liệu, nhưng có hạn chế: điểm chỉ có một tiêu chí bất lợi cũng đạt R cao như điểm có đủ ba tiêu chí.

Cách đề tài xử lý hạn chế này:
- Báo cáo song song tỷ lệ dữ liệu có thật của từng tiêu chí.
- Chạy phân tích độ nhạy (có và không có các điểm thiếu dữ liệu).
- Giá trị suy luận chỉ dùng để lọc/phân tầng khi chưa được đơn vị cấp nước xác nhận.

## 6. Bước 4 – Kiểm chứng: R có dự báo đúng không?

Dùng kết quả xét nghiệm 2025 làm "đáp án". Quan trọng: kết quả "không đạt 2025" **chỉ dùng để kiểm chứng**, không dùng làm tiêu chí tính R, để tránh vòng lặp tự khẳng định.

Ví dụ 10 điểm (số minh họa), xếp theo R giảm dần:

| R | 0,92 | 0,85 | 0,78 | 0,71 | 0,64 | 0,55 | 0,42 | 0,33 | 0,21 | 0,10 |
|---|---|---|---|---|---|---|---|---|---|---|
| Kết quả thật | KĐ | KĐ | Đạt | KĐ | Đạt | Đạt | KĐ | Đạt | Đạt | Đạt |

(KĐ = không đạt.)

Với ngưỡng R ≥ 0,6 coi là "nguy cơ cao":

| | Không đạt thật | Đạt thật |
|---|---|---|
| R ≥ 0,6 | 3 | 2 |
| R < 0,6 | 1 | 4 |

Các chỉ số:
- **AUC = 0,83**: lấy ngẫu nhiên 1 điểm không đạt và 1 điểm đạt, có 83% khả năng điểm không đạt có R cao hơn (0,5 = đoán bừa, 1 = hoàn hảo).
- **Độ nhạy = 75%** (3/4 điểm không đạt được bắt đúng), **độ đặc hiệu = 67%** (4/6 điểm đạt được xếp đúng).
- **Tỷ số chênh (OR) = 6**: tỷ lệ cược "không đạt / đạt" ở nhóm R cao gấp 6 lần nhóm R thấp (3×4)/(1×2). Lưu ý: OR không phải "nguy cơ gấp 6 lần"; khi kết cục không hiếm (như 22,3%) OR lớn hơn tỷ số nguy cơ thật. Khi dùng số thật phải kèm khoảng tin cậy.

Ví dụ này chỉ có 10 điểm nên chưa kết luận được gì; với dữ liệu thật (1.330 điểm, 296 không đạt) công cụ tính thêm khoảng tin cậy 95% và kiểm định thống kê để loại trừ may rủi.

## 7. Điều cần nói thẳng với hội đồng

1. **Dữ liệu thuộc tính còn đang được hoàn thiện:** một phần tọa độ ban đầu là tọa độ ước lượng theo phường/xã; các thuộc tính (vị trí mạng, bể chứa, nguồn nước…) đang được đơn vị cấp nước rà soát lại.
2. **Biến tùy chọn:** thời gian lưu nước phải lấy từ mô hình thủy lực EPANET của đơn vị, hiện chưa có, nên không đưa vào kiểm chứng.
3. **Kiểm soát sai lệch:** kết quả "không đạt 2025" chỉ dùng để kiểm chứng; công cụ chạy cùng một dữ liệu sẽ cho cùng một kết quả (mỗi lần chạy được lưu lại để đối chiếu).

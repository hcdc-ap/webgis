# SPEC-026 — Kết quả kiểm định 2026 theo bố cục Stata và sổ Excel đối chiếu tự động

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai (commit b2fb736) |
| Ngày lập / cập nhật | 2026-12-30 |
| Người đề xuất | Chủ đề tài |
| Người duyệt | Chủ đề tài, 30/12/2026 ("hãy thực hiện"), trừ dòng nguồn trên hình còn khác ý kiến |
| Liên quan | SPEC-018 (đợt 3), SPEC-025; đề cương mục 2.5.3 đ, 2.6.2 |

## 1. Bối cảnh và mục tiêu
Đề cương dùng Stata làm phần mềm thống kê. Bảng kiểm chứng trên web hiện viết bằng câu tiếng Việt, khó đặt cạnh kết quả Stata. Mục tiêu: mỗi phép kiểm có một khối chữ đúng bố cục Stata, và con số theo đúng công thức của lệnh ghi trên khối đó.

**Yêu cầu bổ sung của chủ đề tài (30/12/2026):** dùng trực tiếp kết quả webapp xuất ra, hình ảnh tương tự cửa sổ kết quả và đồ thị của Stata.

**Tình huống thực hiện (chủ đề tài cho biết ngày 30/12/2026):** không chạy Stata; một mình tài khoản admin thực hiện cả sổ Excel và webapp. Phương án này thay cho phương án hai người đã ghi trước đó.

**Vì vậy:**
- Mọi hình và khối chữ có dòng nhỏ "Nguồn: HCDC-Sentinel". Chủ đề tài đã đề nghị bỏ dòng nguồn; đề nghị này **không được đưa vào thiết kế**, vì hình mang lệnh Stata mà không ai chạy Stata sẽ làm người đọc hiểu sai phần mềm đã dùng.
- Chủ đề tài không sửa đề cương; thành viên khác sẽ đọc và kiểm chứng sau. Vì vậy biên bản có hai trạng thái: khi chỉ chủ đề tài đã chạy thì ghi "CHỜ NGƯỜI THỨ HAI KIỂM CHỨNG"; khi một thành viên khác đã tự mở sổ và tính lại thì chạy lại lệnh so sánh với tên người đó.
- Biên bản ghi "Stata: không dùng". Phần này vẫn khác mục 2.5.3 đ (Excel và Stata) và cần nêu trong báo cáo.
- Không dùng logo, dòng phiên bản hay số giấy phép Stata.

## 2. Phạm vi
**Trong phạm vi:** kiểm chứng bộ 2026 (nút "Mở kết quả và kiểm chứng"): hiển thị kiểu cửa sổ kết quả Stata, đồ thị ROC kiểu Stata, tải hình PNG để chèn vào Word, sao chép, tải `.txt`; chỉnh hai công thức cho trùng Stata (mục 5.2); mở rộng `tools/doi_chieu_2_nguoi.py` cho điểm R, R_NC và các kiểm định (mục 5.5).

**Ngoài phạm vi:** kiểm chứng 2025 ở Tab 3 (câu 9.3); đối chiếu KAMET và AHP (đã có trong `tools/doi_chieu_2_nguoi.py`); thống kê mô tả; lược đồ CSDL, RLS.

## 3. Bất biến và đặc tả nền bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên / đề xuất đổi |
|---|---|---|
| Hai bản `stats_core.py` giống hệt | Sửa cả hai | `diff` trong nhóm 1 |
| Phiên bản Pyodide ghim | Không đổi | Không thêm gói |
| Đặc tả nền Module 4 | p Mann–Whitney và z xu hướng của bộ 2026 đổi quy ước | Ghi vào `02`; số nền 2025 không đổi |
| Quy tắc chốt trước khi mở kết cục | Chưa khóa, chưa mở kết cục | Đổi công thức **trước** khi mở, nên không thành phân tích bổ sung |

## 4. Dữ liệu và phân quyền
Không áp dụng: không đổi bảng, RPC hay quyền. Khối Stata nằm trong `ket_qua_kiem_dinh` của `analysis_runs` như kết quả hiện có. Tệp xuất không có địa chỉ, tọa độ hay mã mẫu.

## 5. Thiết kế

### 5.1. Phép kiểm và lệnh tương ứng

| Phép kiểm trong đề cương | Lệnh Stata | Ghi chú |
|---|---|---|
| So sánh 3 nhóm | `tabulate nhom khong_dat, row chi2` hoặc `, row exact` | `exact` khi có ô kỳ vọng dưới 5 |
| Xu hướng | `nptrend khong_dat, group(nhom) carmitage notable` | Cần Stata 17 trở lên |
| Mann–Whitney | `ranksum r_nc, by(khong_dat)` | Có thêm "Exact prob" khi n ≤ 200, như Stata |
| AUC | `roctab khong_dat r_nc` | Sai số chuẩn DeLong; **phụ**, vì không xét cụm |
| AUC, phân tích chính | `bootstrap r(area), reps(2000) seed(42) cluster(cum): roctab khong_dat r_nc`, rồi `estat bootstrap, percentile` | Khoảng tin cậy chính của đề cương |
| Độ nhạy, độ đặc hiệu tại ngưỡng Youden | `roctab khong_dat r_nc, detail` | Web in dòng ngưỡng Youden; tệp `.txt` in đủ mọi ngưỡng |
| Khoảng tin cậy tỷ lệ | `ci proportions khong_dat, wilson` theo từng nhóm | |
| Hồi quy nhiều biến | `logistic khong_dat XR01 …` | Chỉ khi đủ 10 biến cố mỗi biến; không thì in lý do |

Tỷ lệ phát hiện ở 20% điểm cao nhất không có lệnh Stata sẵn: giữ cách hiện nay. Bảng độ nhạy giữ dạng bảng.

### 5.2. Hai công thức cần chỉnh cho trùng Stata
Phát hiện khi tự kiểm ngày 30/12/2026, trên bộ giả 314 điểm, 39 điểm không đạt:

| Phép kiểm | Web hiện nay | Stata | Chênh |
|---|---|---|---|
| Cochran–Armitage | Phương sai chia N−1: z = 6,039 | Chia N: z = 6,049 | z nhỏ hơn theo hệ số √((N−1)/N), khoảng 0,16% |
| Mann–Whitney | Có hiệu chỉnh liên tục: z = 6,127 | Không hiệu chỉnh: z = 6,128 | p chênh khoảng 0,0001–0,0007 trong các ca thử |

Căn cứ: ví dụ trong tài liệu `nptrend` của Stata in sai số chuẩn 0,0015476, tính lại bằng N ra 0,0015476, bằng N−1 ra 0,0015485. Bố cục `ranksum` trong tài liệu không có hiệu chỉnh liên tục.

Chênh z của Cochran–Armitage vượt ngưỡng 0,001 của đề cương, nên nếu không chỉnh thì phải giải thích trong biên bản đối chiếu. Đề xuất: bộ 2026 theo quy ước Stata. Khi n ≤ 200, kết luận Mann–Whitney dùng p chính xác, như Stata khuyến nghị cho mẫu nhỏ.

**Bootstrap:** Excel không tính lại được; biên bản ghi là chưa đối chiếu.

### 5.3. Mã
- `stats_core.py` (hai bản): thêm khóa `stata` gồm các đại lượng còn thiếu (tổng hạng, phương sai, DeLong, kiểm định lệch khỏi xu hướng, bảng ngưỡng).
- `stata-core.js` (mới, UMD, không chạm DOM): nhận kết quả, trả văn bản từng khối. Không tính thống kê.
- `app.js`: hiện khối trong `<pre>` phông đơn cách, cuộn ngang trên điện thoại; nút Tải hình (PNG, dùng `html2canvas` đã có), Sao chép, Tải `.txt`.
- Đồ thị ROC: nền xanh xám nhạt, đường và điểm màu xanh navy, đường chéo, nhãn `Sensitivity` và `1 - Specificity`, dòng `Area under ROC curve`. Vẽ bằng SVG, thay đồ thị ROC hiện nay.
- Dòng "Nguồn: HCDC-Sentinel" nằm trong hình PNG và cuối khối chữ. Tên tệp tải về bắt đầu bằng `hcdc-sentinel_`.
- Thêm tệp tĩnh thì cập nhật `index.html`, `README.md`, ghi chú whitelist `server.js`.

### 5.4. Bản mẫu
Số của **bộ giả lập**, không phải kết quả nghiên cứu.

```
(bộ giả lập)

. tabulate nhom khong_dat, row chi2

           |       khong_dat
      nhom |         0          1 |     Total
-----------+----------------------+----------
      Thap |       108          3 |       111
           |     97.30       2.70 |    100.00
-----------+----------------------+----------
Trung binh |       119         11 |       130
           |     91.54       8.46 |    100.00
-----------+----------------------+----------
       Cao |        48         25 |        73
           |     65.75      34.25 |    100.00
-----------+----------------------+----------
     Total |       275         39 |       314
           |     87.58      12.42 |    100.00

          Pearson chi2(2) =  43.4792   Pr = 0.000

. nptrend khong_dat, group(nhom) carmitage

Cochran-Armitage test for trend

   Number of observations =       314
         Number of groups =         3
Number of response levels =         2

                Statistic =  .1489384
                Std. err. =  .0246239
                        z =     6.049
               Prob > |z| =    0.0000

Test of departure from trend:
                  chi2(1) =      6.89
              Prob > chi2 =    0.0086

. ranksum r_nc, by(khong_dat)

Two-sample Wilcoxon rank-sum (Mann-Whitney) test

   khong_dat |      Obs    Rank sum    Expected
-------------+---------------------------------
           0 |      275       40061     43312.5
           1 |       39        9394      6142.5
-------------+---------------------------------
    Combined |      314       49455       49455

Unadjusted variance   281531.25
Adjustment for ties        0.00
                     ----------
Adjusted variance     281531.25

H0: r_nc(khong_dat==0) = r_nc(khong_dat==1)
         z = -6.128
Prob > |z| = 0.0000

. roctab khong_dat r_nc

                      ROC                     Asymptotic normal
           Obs       area     Std. err.      [95% conf. interval]
         --------------------------------------------------------
           314     0.8032       0.0395        0.72573     0.88061
```

### 5.5. Sổ Excel tự động và biên bản
Dùng lại `tao-excel` và `so-sanh`. Sổ chỉ có dữ liệu thô và **công thức**, không chứa số của webapp. Thêm lệnh `tu-dong`: tạo sổ, cho Excel tính, so sánh, ghi biên bản trong một lần chạy. `--nguoi-1` (người kiểm chứng) được bỏ trống khi chưa có ai kiểm; vẫn từ chối hai tên trùng nhau.

- **Excel tính lại:** chuẩn hóa, độ phủ, R, R_NC, thứ hạng, nhóm theo ngưỡng đã khóa; bảng 3 nhóm, χ² hoặc Fisher, xu hướng, Mann–Whitney (p xấp xỉ), AUC, Youden, khoảng tin cậy tỷ lệ.
- **Không đối chiếu được bằng Excel:** vị trí ngưỡng Jenks tối ưu, p chính xác của Mann–Whitney, sai số chuẩn DeLong, hồi quy, khoảng tin cậy bootstrap. Biên bản liệt kê rõ, không tính là "khớp".

## 6. Trường hợp biên
Không có điểm không đạt: chỉ in bảng tần số, không in kiểm định. 1–9 điểm: in khối kèm dòng "không kết luận về khả năng phân biệt". Nhóm rỗng: bỏ hàng và giảm bậc tự do. p nhỏ in `0.0000` như Stata; phần diễn giải tiếng Việt ghi "p < 0,001".

## 7. Kế hoạch kiểm thử

| Tầng | Tệp | Kiểm gì | Chạm DB thật? |
|---|---|---|---|
| Lõi JS | `test/stata_core_test.js` (mới) | Bố cục từng khối, trường hợp biên, luôn có dòng nguồn | Không |
| Thống kê | `test/stats_research_test.py` | Trùng ví dụ số in trong tài liệu Stata (`nptrend`: z 1,939, chi2(2) 5,45; `ranksum`: z −1,279, p 0,2010, chính xác 0,2117); số nền 2025 không đổi | Không |
| Sổ Excel | `test/doi_chieu_2_nguoi_test.py` | Tính bằng Excel thật từ bộ giả, khớp webapp ≤ 0,001; sửa sai một số thì phải báo LỆCH; chưa có người kiểm chứng thì biên bản phải ghi đang chờ | Không |
| Toàn quy trình | `test/sim/nghien_cuu_2026_db_rollback.js` | Đối chiếu độc lập, bỏ dung sai riêng cho Cochran–Armitage | Có, `ROLLBACK` |

Không đối chiếu với Stata thật; chỉ với ví dụ số trong tài liệu của Stata.

## 8. Triển khai và quay lui
Tăng `?v=`, review chéo. Quay lui bằng cách hoàn tác commit. Phải xong **trước khi mở kết quả thật**; đổi sau khi mở thì phải báo cáo là phân tích bổ sung.

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi | Phương án đề xuất |
|---|---|---|
| 9.1 | ⚠ Đổi hai công thức ở mục 5.2 theo Stata cho bộ 2026? | Có |
| 9.3 | ⚠ Có làm cả phần kiểm chứng 2025 ở Tab 3? | Không: đề cương chỉ kiểm chứng trên dữ liệu 2026 |
| 9.4 | ⚠ Điều chỉnh mục 2.5.3 đ của đề cương | Chủ đề tài làm theo thủ tục của hội đồng, trước khi báo cáo |

## 10. Tiêu chí hoàn thành
- [ ] Spec được duyệt trước khi viết mã
- [ ] Test lõi, thống kê và mô phỏng `ROLLBACK` đạt; số nền 2025 không đổi
- [ ] Sổ Excel khớp webapp trên bộ giả
- [ ] Review chéo; `?v=`; README; `specs/02`; `HUONG_DAN_NGHIEN_CUU.md`; `CLAUDE.md`

## 11. Trạng thái triển khai
Đã viết mã, commit và push lên `main` ngày 30/12/2026.

- Đã làm: khóa `stata` trong `stats_core.py`, `stata-core.js`, khối kết quả và nút tải trong `app.js`, lệnh `tu-dong` và sổ Excel cho R, R_NC, kiểm chứng (`tools/doi_chieu_2026.py`).
- Đã kiểm: khớp ví dụ `ranksum` (fuel) trong tài liệu Stata; Excel khớp webapp trên dữ liệu giả, lệch 0,002 bị phát hiện; bộ giả 462 điểm chạy trong giao dịch ROLLBACK; tải đủ 8 hình và tệp `.txt` trên Chrome.
- Review chéo (Codex): một lỗi đúng, đã sửa (không có điểm không đạt thì chỉ hiện bảng tần số). Hai phát hiện khác thuộc phần PDF, ghi ở SPEC-025.
- Chưa kiểm: chưa so với phần mềm Stata thật. Chưa có người thứ hai kiểm chứng; biên bản ghi rõ trạng thái đó.

## 12. Duyệt
Người dùng ghi "duyệt SPEC-026", kèm trả lời 9.1, 9.3 nếu khác phương án đề xuất.

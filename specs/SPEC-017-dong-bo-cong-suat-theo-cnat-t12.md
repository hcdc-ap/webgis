# SPEC-017 — Đồng bộ công suất cơ sở cấp nước theo dự thảo CNAT đô thị (bản cập nhật tháng 12)

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã áp DB thật ngày 2026-12-24 và đạt test (`csccn_active_test.sql` 0 lỗi dưới ROLLBACK; sau áp: 87 cơ sở, tổng 3.813.756) |
| Ngày lập | 2026-12-24 |
| Người đề xuất | Claude, từ `docs/HoidongNCKH/_workspace_5TV/CNAT_T12_VS_DB_AUDIT.md` |
| Người duyệt | Chủ đề tài, 2026-12-24 (duyệt phương án Nhịp 2: đồng bộ theo công suất thiết kế CNAT, giữ 87 cơ sở) |
| Liên quan | SPEC-012 (87 cơ sở, 3.790.956), SPEC-008 (bảng bậc Phụ lục II TT 52/2024), INV-13 |

## 1. Bối cảnh
`units.capacity` (Tân Hiệp 450.000, sửa tay sau 16/12), `water_source_stations` (630.000) và Excel/SPEC-012 (630.000) lệch nhau; Tân Hiệp 630.000 + Tân Hiệp 2 300.000 nghi cộng trùng cụm. Dự thảo CNAT tháng 12 ghi công suất thiết kế theo nhà máy (Tân Hiệp I 300.000, Tân Hiệp II 300.000).

## 2. Phạm vi
- Đặt `units.capacity` và `water_source_stations.cong_suat_m3_ngay` theo cột "Thiết kế" của Bảng 1 CNAT cho 15 cơ sở đang hoạt động (danh sách mục 4). Giữ 87 cơ sở, không thêm Bình An (chưa vận hành), không tạo dòng Tóc Tiên II (chưa có tọa độ), không đụng 62 cơ sở không có trong CNAT, không `DELETE`.
- **Hai ngoại lệ giữ nguyên** (đơn vị đã xác nhận và cũng là chỗ CNAT tự mâu thuẫn): Uyên Hưng 26.000 (lộ trình `capacity_schedule` 2027; CNAT ghi 20.000/37.000/40.000); Phước Vĩnh 3.500 (giấy phép mới, `capacity_note`; CNAT ghi 2.000).
- Khu Liên Hợp: CNAT ghi 300.000 (Bảng 1, dòng "Tân Hiệp" ở khu Bình Dương, nghi là Khu Liên Hợp), 305.000 (Bảng chi nhánh), 270.000 (mô tả); chọn 300.000 theo Bảng 1. Cả ba cùng bậc 22 mẫu.

## 3. Ngoài phạm vi
Sửa Excel gốc; xác minh giấy phép Tân Hiệp với SAWACO (còn mở); `scoring_test`/`validation_test`.

## 4. Thay đổi (cũ → mới, bậc mẫu Phụ lục II: cũ → mới)
Thủ Đức 700.000→750.000 (48→52); Tân Hiệp 450.000 (stations 630.000)→300.000 (32|44→22); Kênh Đông 150.000→200.000 (12→15); ngầm Sài Gòn 55.000→50.000 (5→5); ngầm Bình Hưng 8.000→15.000 (3→4); Thủ Dầu Một 31.000→35.000 (4→4); Dĩ An 200.000→350.000 (15→25); Khu Liên Hợp 219.500→300.000 (16→22); Nam Tân Uyên 60.000→50.000 (6→5); Dầu Tiếng 2.800→3.000; ngầm Phú Mỹ 18.400→20.000; Tóc Tiên 20.000→40.000 (4→4); Phước Bửu 7.500→9.500; Ngãi Giao 7.500→9.500; Bình Châu 2.500→3.000 (cùng bậc 3).
Tổng `v_csccn`: 3.610.956 → **3.813.756** (87 cơ sở). Theo khu vực (34/36/17): TP.HCM cũ 2.374.850; Bình Dương cũ 863.616; BR-VT cũ 575.290.

## 5. Kiểm thử
`test/sql/csccn_active_test.sql` (cập nhật hằng số 3.813.756; thêm kiểm từng id, đồng bộ units/stations, Tân Hiệp = Tân Hiệp 2 = 300.000, 2 ngoại lệ). Chạy bằng `run_csccn_active_test.sh` (áp 2 migration SPEC-012 + migration này 2 lần rồi `ROLLBACK`): 0 lỗi.

## 6. Sao lưu và hoàn tác
Bản sao 15+15 dòng trước khi sửa: `docs/HoidongNCKH/_workspace_5TV/_private_backups/cnat_capacity_before_20261224.json` (ngoài git; chủ đề tài cho xóa ngày 30/12/2026; file gồm cả Uyên Hưng, Phước Vĩnh để tham chiếu). Hoàn tác = `update` lại từ tệp này.

## 7. Trạng thái triển khai
Chủ đề tài chốt 2026-12-24: giữ nguyên Uyên Hưng 26.000 (lộ trình 2027 đã được đơn vị xác nhận; CNAT tự mâu thuẫn 20.000/37.000/40.000) và Phước Vĩnh 3.500 (giấy phép mới, công suất KH 2027 = 3.500; CNAT ghi 2.000). Review chéo: Codex (sửa `pg_temp`, thêm kiểm từng id; ghi chú Phước Vĩnh dẫn tới ngoại lệ), agy: không có phát hiện. Áp DB thật 2026-12-24: `v_csccn` 87 cơ sở, tổng 3.813.756; 0 dòng lệch units/stations; Tân Hiệp = Tân Hiệp 2 = 300.000. Việc còn mở: xác minh giấy phép Tân Hiệp với SAWACO; hỏi lại đơn vị về Dĩ An, Khu Liên Hợp, Kênh Đông, Thủ Đức, Tóc Tiên II (dòng riêng chưa có).

**Điều chỉnh 2026-12-29 (chủ đề tài yêu cầu):** để báo cáo ngoại kiểm kỳ 2026 dùng đúng công suất khi lập Kế hoạch 3278/KH-TTKSBT, `units.capacity` của 5 cơ sở trở về giá trị trước SPEC-012 (cột `capacity_old` của tệp rà soát): Thủ Đức 700.000; Dĩ An 150.000; Khu Liên Hợp 219.500; Bình Hưng 3.000; Sông Ray 10.000. Tổng `v_csccn` 3.813.756 → 3.466.256 (87 cơ sở). `water_source_stations` không đổi (vẫn theo số SPEC-012/017). **Đính chính 2026-12-30:** định mức gợi ý của Module 6 (`computeSuggestion` trong `plan-ui.js`) lấy công suất từ `v_csccn`, tức `units.capacity`, không lấy từ `water_source_stations`; vì vậy không bấm "Điền theo gợi ý" cho năm 2027 cho đến khi công suất 2027 được cập nhật. Số năm 2027 sẽ được xác nhận qua bảng của chuyên viên rồi cập nhật sau. **Không chạy lại** `sql/csccn_update_2027_20261216.sql` và `sql/csccn_capacity_cnat_20261224.sql` trước khi xuất xong báo cáo 2026: hai tệp này ghi đè các số trên.

**Điều chỉnh lần 2, 2026-12-29 (người dùng duyệt, theo file rà soát 2026):** Định Thành 648; NMN Long Tân 1.080; Dĩ An 69.610; Thuận An 90.000 và bật lại hoạt động (`v_csccn` từ 87 lên 88). Ghi `maquan` (mã đơn vị cấp nước) cho 462 mẫu ngoại kiểm 2026. Các số này dùng cho năm 2026; công suất 2027 người dùng cập nhật sau khi chuyên viên xác minh. Tệp khôi phục lưu ngoài kho mã.

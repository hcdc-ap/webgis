# Dự án Clip "Mười và Giọt" — Giới thiệu Đề tài NCKH Ngoại kiểm Nước sạch 2026

Thư mục `D:\ProjectHCDC\webgis\docs\clip\` chứa kịch bản, giọng đọc, tài nguyên 3D và script dựng video cho đề tài **"Xây dựng bộ tiêu chí xác định vị trí điểm lấy mẫu giám sát ngoại kiểm chất lượng nước sạch sử dụng cho mục đích sinh hoạt tại Thành phố Hồ Chí Minh"**.

---

## 1. Tiến độ tạo clip Gemini (Veo) — Cập nhật tối 12/12/2026

Mục tiêu hiện tại: hoàn thiện **bộ gọn 8 đoạn 16:9 (`1280×720`)** lưu trong `docs/clip/gemini/` theo [PROMPT_GEMINI.md](PROMPT_GEMINI.md), dùng ảnh tham chiếu [gemini/THAM_CHIEU_Muoi_Giot.png](gemini/THAM_CHIEU_Muoi_Giot.png).

| Đoạn | Cảnh | Trạng thái | File hiện có | Thời lượng thực tế | Ghi chú kỹ thuật |
|---|---|---|---|---|---|
| `s1b` | Cảnh 1 – Đặt vấn đề & chào mở đầu | ✅ Xong | `gemini/s1b.mp4` | `10,03 s` (`1280×720`) | Mặt kính sạch, nhân vật chuẩn |
| `s2b` | Cảnh 2 – Tổng quan 3 bước | ✅ Xong | `gemini/s2b.mp4` | `20,03 s` (`1280×720`) | Được Extend từ `s1b` (phần `s2b` nằm ở `10–20 s`) |
| `s3b` | Cảnh 3 – 10 chuyên gia Delphi ẩn danh (KAMET) | ✅ Xong | `gemini/s3b.mp4` | `30,04 s` (`1280×720`) | Được Extend từ `s2b` (phần `s3b` nằm ở `20–30 s`) |
| `s4b` | Cảnh 4 – So sánh cặp AHP & CR ≤ 0,10 | ✅ Xong | `gemini/s4b.mp4` | `40,04 s` (`1280×720`) | Được Extend từ `s3b` (phần `s4b` nằm ở `30–40 s`) |
| `s5b` | Cảnh 5 – GIS (WLC) & nội suy IDW tìm vùng mù | ⏳ Ngày mai | — | — | Cần tạo mới từ `PROMPT_GEMINI.md` |
| `s6b` | Cảnh 6 – Dữ liệu mẫu 2025 (2.515 mẫu → 1.330 điểm) chỉ dùng kiểm định | ⏳ Ngày mai | — | — | Cần tạo mới từ `PROMPT_GEMINI.md` |
| `s7b` | Cảnh 7 – Kiểm định độc lập & đường cong ROC–AUC (không bịa 83%) | ⏳ Ngày mai | — | — | Cần tạo mới từ `PROMPT_GEMINI.md` |
| `s8b` | Cảnh 8 – Bản đồ WebGIS chọn vị trí tối ưu nhất & chào kết | ⏳ Ngày mai | — | — | Cần tạo mới từ `PROMPT_GEMINI.md` |

> **Lưu ý khi làm tiếp ngày mai (quan trọng):**
> 1. Các clip `s2b`, `s3b`, `s4b` hôm nay đang được tạo theo kiểu nối tiếp (**Extend**) nên độ dài tăng thành 20s / 30s / 40s (10 giây cuối của mỗi file là cảnh mới).
> 2. Ngày mai khi tạo `s5b` → `s8b`: **nên mở phiên tạo mới (New)**, tải lại ảnh `gemini/THAM_CHIEU_Muoi_Giot.png`, dán `KHỐI NHÂN VẬT` + nội dung đoạn trong [PROMPT_GEMINI.md](PROMPT_GEMINI.md) để mỗi file chỉ dài ~8–10 giây độc lập (tránh file quá dài).
> 3. **Trước khi chạy ghép cuối cùng**: cần chỉnh nhẹ `load_veo_clip()` trong [build_clip_veo.py](build_clip_veo.py) để tự cắt lấy **10 giây cuối** đối với các file đã lỡ Extend (`s2b.mp4`, `s3b.mp4`, `s4b.mp4`), đảm bảo mỗi cảnh chỉ lấy đúng phần diễn xuất của cảnh đó.

---

## 2. Nguyên tắc nội dung đã khóa (khớp Đề cương 12/09/2026)

1. **Mục tiêu cốt lõi**: Xây dựng **bộ tiêu chí** (10 chuyên gia đa ngành chấm ẩn danh 2 vòng **Delphi–KAMET**, gán trọng số **AHP** với **CR ≤ 0,10**) và **bản đồ ưu tiên GIS/WebGIS** (chồng lớp **WLC** + **nội suy IDW** phát hiện **vùng mù**) để **lựa chọn vị trí giám sát tối ưu nhất**.
2. **Vai trò dữ liệu mẫu năm 2025 (`2.515 mẫu → 1.330 điểm duy nhất`)**: chỉ dùng để mô tả thực trạng ban đầu và **kiểm định độc lập** bộ tiêu chí mới (qua χ²/Fisher, hồi quy logistic OR, đường cong ROC–AUC); **không** dùng kết quả xét nghiệm 2025 để chấm điểm.
3. **Không đưa con số 83%**: đề tài đang ở giai đoạn đề cương (bảng kết quả còn là bảng câm), chưa có kết quả kiểm định thực tế.

---

## 3. Các file trong thư mục `docs/clip/`

- [PROMPT_GEMINI.md](PROMPT_GEMINI.md) — Bộ prompt 16:9 chuẩn đề cương (gồm `KHỐI NHÂN VẬT` và bảng 16 đoạn `s1a`–`s8b`).
- [build_audio3.py](build_audio3.py) — Tạo giọng đọc `vi-VN-HoaiMyNeural` (+20%) + nhạc nền (`audio3/final.wav`, `audio3/voice.wav`) và mốc thời gian [timeline3.json](timeline3.json) (`102,2 giây`, `23 câu`). **Đã hoàn tất, không cần chạy lại.**
- [build_clip_veo.py](build_clip_veo.py) — Script ghép các clip Veo (`gemini/s1b.mp4… s8b.mp4`) + đồ họa hologram tiếng Việt + giọng đọc + phụ đề thành `MUOI_VA_GIOT_3D_FINAL.mp4`.
- [build_clip_3d.py](build_clip_3d.py) — Bản dựng 3D hologram độc lập không cần Veo (đã xuất [MUOI_VA_GIOT_3D_HOLO.mp4](MUOI_VA_GIOT_3D_HOLO.mp4), dùng làm cảnh dự phòng nếu thiếu đoạn Veo).
- [build_clip3.py](build_clip3.py) — Bản dựng 9:16 TikTok nhân vật vẽ 2D (đã xuất [MUOI_VA_GIOT_TIKTOK.mp4](MUOI_VA_GIOT_TIKTOK.mp4)).

---

## 4. Việc cần làm tiếp vào ngày mai

1. Dùng Gemini (Veo) tạo nốt 4 đoạn còn lại: **`s5b.mp4`**, **`s6b.mp4`**, **`s7b.mp4`**, **`s8b.mp4`** (theo bảng trong [PROMPT_GEMINI.md](PROMPT_GEMINI.md)) và lưu vào `D:\ProjectHCDC\webgis\docs\clip\gemini\`.
2. Cập nhật [build_clip_veo.py](build_clip_veo.py) để lấy 10 giây cuối của `s2b.mp4`, `s3b.mp4`, `s4b.mp4` (do 3 file này bị Extend từ đoạn trước).
3. Chạy kiểm tra khung hình xem trước rồi kết xuất video hoàn chỉnh:
   ```powershell
   & "C:\Users\PHAMANH\AppData\Local\Programs\Python\Python312\python.exe" "D:\ProjectHCDC\webgis\docs\clip\build_clip_veo.py" preview
   & "C:\Users\PHAMANH\AppData\Local\Programs\Python\Python312\python.exe" "D:\ProjectHCDC\webgis\docs\clip\build_clip_veo.py"
   ```
4. Kiểm tra kết quả xuất ra tại `D:\ProjectHCDC\webgis\docs\clip\MUOI_VA_GIOT_3D_FINAL.mp4`.

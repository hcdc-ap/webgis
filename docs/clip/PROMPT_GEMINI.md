# Bộ prompt Gemini (Veo) cho clip "Mười và Giọt" — 8 cảnh, 14 đoạn

Mục tiêu: người xem lướt TikTok thấy hấp dẫn rồi tìm đọc đề tài. Hình do Gemini tạo; **số liệu, chữ, biểu đồ, giọng đọc, phụ đề do Claude chèn bằng code** (AI vẽ chữ/số không chính xác).

## Cách làm
1. Mở Gemini → tạo video (Veo). **Tải ảnh `gemini/THAM_CHIEU_Muoi_Giot.png` làm ảnh tham chiếu** cho MỌI đoạn để giữ cùng nhân vật.
2. Chọn tỉ lệ **9:16 (dọc)**. Nếu chỉ có 16:9 vẫn dùng được (Claude sẽ đặt giữa khung dọc, nền mờ).
3. Dán **KHỐI NHÂN VẬT** (bên dưới) + **nội dung đoạn** vào mỗi lần tạo.
4. Lưu file đúng tên (ví dụ `s1a.mp4`) vào thư mục `docs/clip/gemini/`. Không cần đủ cả 14 đoạn; thiếu đoạn nào, Claude dùng cảnh vẽ cũ thay thế.
5. Tạo lại đoạn nào mặt/nhân vật bị lệch; ưu tiên giữ nhân vật giống ảnh tham chiếu hơn là giữ đúng từng chi tiết.

## KHỐI NHÂN VẬT (dán đầu mọi prompt)
Stylized 3D animated feature-film look (Pixar-like), soft cinematic lighting, shallow depth of field. Characters: "Mười", a young Vietnamese woman engineer in a chibi-like proportion, big expressive brown eyes, black hair in a low ponytail, yellow safety helmet with a small shield badge, green work jacket with a white collar. "Giọt", a cute translucent glowing blue water-droplet mascot with a smiling face, blush cheeks and small flexible arms, floating beside her. Setting: a clean futuristic water-quality control room with holographic screens, soft blue-teal glow, white-teal palette. IMPORTANT: no readable text, no letters, no numbers anywhere in the frame (holographic screens show only abstract glowing shapes). No dialogue, no speech, no lip-sync, no music, no sound effects. Characters keep the exact same look as the reference image. Vertical 9:16, 8 seconds, smooth camera.

## Các đoạn (thời lượng cần phủ lấy theo lời đọc)
| File | Cảnh (lời đọc) | Nội dung đoạn, dán sau khối nhân vật |
|---|---|---|
| s1a | 1 – "Hơn một nghìn ba trăm điểm cần kiểm tra nước" (~5 s) | Slow push-in on a big holographic city map made of hundreds of tiny glowing teal dots. Mười stands beside it, looking at the map with wide eyes; Giọt floats near, curious. |
| s1b | 1 – "Mà chỉ có hai bàn tay. Đi đâu trước? Mình là Mười…" (~5 s) | Mười holds up both open hands in front of her, worried and unsure, a few red question-mark-shaped glows blink on the map (no real text). Then she smiles and waves to the camera; Giọt waves too. |
| s2a | 2 – "Bí quyết: chấm điểm nguy cơ" (~4 s) | A single glowing red map pin rises from the holographic map and a small glowing bubble appears next to it; Mười points at it, confident; Giọt bounces happily. |
| s2b | 2 – "Ba bước…" (~5 s) | Three empty holographic panels slide in one after another: first shows silhouettes of three people, second a glass flask, third colorful bars. Mười counts on her fingers, Giọt nods. |
| s3a | 3 – "2.515 mẫu… gộp theo vị trí" (~6 s) | Many small water-sample vials float in the air and gather together into fewer glowing orbs, like merging clusters. Giọt claps small hands, Mười watches. |
| s3b | 3 – "Chỉ cần một mẫu không đạt, điểm đó là không đạt" (~6 s) | Three glowing orbs in a row: first has two green vials and one red vial inside and turns red; second all green stays green; third a single red vial turns red. Mười raises one finger meaningfully. |
| s4a | 4 – "Yếu tố nào làm nước dễ gặp chuyện?" (~4 s) | Mười tilts her head, puzzled; above a holographic water-pipe network a large glowing question-mark shape pulses (shape only, no text). Giọt scratches its head. |
| s4b | 4 – "Chuyên gia chấm hai vòng, ẩn danh" (~6 s) | Four faceless silhouettes of experts sit around a round holographic table, each with a floating ballot card; the ballots are collected twice (two glowing waves). Mười gives a thumbs up. |
| s5a | 5 – "Yếu tố nào nặng hơn… như cái cân" (~6 s) | A big glowing balance scale. Giọt sits proudly on one side and weights pile on the other; Mười adds a weight, the scale tilts. Playful. |
| s5b | 5 – "Trọng số ra…" (~5 s) | Three glowing vertical bars rise of different heights (tallest, medium, short), colors orange, teal, grey, no numbers. Giọt jumps beside the tallest bar. |
| s5c | 5 – "Chỉ số mâu thuẫn… đạt" (~5 s) | A holographic gauge with a needle swinging then settling in the green zone; green sparkle. Mười gives a proud thumbs up. |
| s6a | 6 – "Mỗi yếu tố bất lợi đổ thêm nước vào bình" (~4 s) | A large glass beaker; three glowing streams of water (orange, teal, grey) pour into it and the water level rises to full. Giọt looks amazed. |
| s6b | 6 – "Nhà một đầy bình… Nhà ba sạch" (~7 s) | Three small cute houses in a row, each with a transparent water tank above: full, half, and empty. Mười points at each in order. |
| s7a | 7 – "Điểm có đúng thực tế không? Mở phong bì" (~5 s) | A glowing sealed envelope floats in front of Mười; she opens it and golden light comes out. Giọt peeks with big eyes. |
| s7b | 7 – "Bốc ngẫu nhiên… 83%" (~6 s) | A row of ten glowing bars (high to low); they flash red/green one by one as the envelope's light reveals them. Mười and Giọt cheer. |
| s8 | 8 – chốt (~6 s) | Mười and Giọt face the camera, smiling and waving; behind them the city map with a few glowing red dots; warm confident ending, slow zoom out. |

Tổng 16 đoạn (s1a… s8). Nếu muốn ít hơn: tạo s1b, s2b, s3b, s4b, s5a, s6b, s7b, s8 (8 đoạn, mỗi cảnh một đoạn); Claude sẽ giãn/ghép phần còn lại bằng cảnh vẽ.

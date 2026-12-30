# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Hai nhóm chính, **ngang nhau**; giao diện phải tách rõ hai luồng việc:

- **Cán bộ giám sát của HCDC:** xem bản đồ mẫu nước, lọc dữ liệu, nhập kết quả xét nghiệm từ Excel, xem cảnh báo, lập báo cáo năm.
- **Nghiên cứu viên (tài khoản admin):** chạy quy trình KAMET (Delphi) → AHP → chấm điểm nguy cơ → kiểm chứng thống kê, rồi đề xuất kế hoạch lấy mẫu.

Nhóm khác:

- **Trạm Y tế, đơn vị ngoài:** tài khoản thường, xem dữ liệu và chỉ ghi dữ liệu của đơn vị mình.
- **Chuyên gia ngoài hệ thống:** nộp phiếu AHP và Delphi vòng 2 qua link riêng kèm mã bí mật, không đăng nhập.
- **Người xem khi họp:** xem bản đồ và dashboard qua trình chiếu.

## Product Purpose

WebGIS giám sát chất lượng nước sạch tại TP. Hồ Chí Minh: cho biết mẫu nước nào đạt/không đạt, ở đâu, khi nào; cảnh báo sớm địa bàn nguy cơ; hỗ trợ báo cáo theo quy định. Hệ thống đồng thời là công cụ nghiên cứu để xây dựng, kiểm chứng bộ tiêu chí đánh giá nguy cơ và ứng dụng vào kế hoạch lấy mẫu.

Chưa có chỉ số thành công cụ thể (xem "Chưa quyết định").

## Positioning

Dữ liệu giám sát hằng ngày và quy trình nghiên cứu nằm trên cùng một hệ thống: ý kiến chuyên gia thành trọng số, trọng số thành điểm nguy cơ của từng điểm, điểm nguy cơ được kiểm chứng rồi dùng để đề xuất vị trí lấy mẫu.

## Operating Context

- **Máy tính tại văn phòng:** nhập Excel, lập báo cáo, chạy quy trình nghiên cứu.
- **Điện thoại tại thực địa:** xem bản đồ và điểm lấy mẫu.
- **Trình chiếu khi họp:** bản đồ và dashboard.
- **Trạm Y tế và đơn vị ngoài:** dùng tại đơn vị của mình.
- Báo cáo năm theo Mẫu số 03 (Thông tư 67/2026/TT-BYT), kỳ từ 15/12 năm trước đến 14/12, xuất ra Google Docs để rà và trình ký.
- Tài liệu đi kèm: `HUONG_DAN_SU_DUNG.md` (giám sát), `HUONG_DAN_NGHIEN_CUU.md` (nghiên cứu).

## Capabilities and Constraints

Chức năng hiện có: bản đồ mẫu và các lớp (ranh giới, heatmap, nội suy), bộ lọc, Time Series, dashboard, thống kê và phân tích, nhập kết quả xét nghiệm, xuất dữ liệu, in bản đồ, báo cáo Mẫu số 03, chatbot AI, bộ công cụ nghiên cứu và Module 6 (đề xuất lấy mẫu).

- **Cảnh báo sớm là chức năng bắt buộc phải giữ** trong mọi thay đổi giao diện. Hiện có: bảng cảnh báo vi phạm theo quy tắc, nhận định AI theo ngày và lớp cảnh báo địa bàn rủi ro trên bản đồ.
- Ứng dụng là tệp tĩnh trên GitHub Pages, gọi thẳng Supabase; mục tiêu chi phí vận hành 0đ. Không có bước build.
- Quyền do RLS ở cơ sở dữ liệu quyết định; ẩn nút theo vai trò chỉ là tiện ích.
- Thay đổi hành vi, dữ liệu, phân quyền hoặc công thức phải có spec được duyệt trước (`CLAUDE.md`, `specs/00-INVARIANTS.md`). CSS thuần và câu chữ là ngoại lệ hẹp.
- Thiếu dữ liệu hiển thị là thiếu, không phải 0. Điểm R tính từng phần phải được gắn nhãn.
- Nội dung do AI soạn phải được đối chiếu với số liệu gốc trước khi dùng chính thức.
- Thuật ngữ giữ nguyên: Đạt / Không đạt / Chưa đánh giá, KQXN, CSCCN, nội kiểm, ngoại kiểm, KAMET, AHP, điểm R.

**Chưa quyết định:**

- Chỉ số đo thành công của sản phẩm.
- Tiêu chí cụ thể của "cảnh báo sớm": báo trước bao lâu, gửi cho ai, qua kênh nào.
- Mức hỗ trợ khi mất mạng ở thực địa (hiện chưa có cam kết).

## Brand Commitments

- Giữ logo HCDC (`icons/hcdclogo-96.png`, `-192.png`, `-512.png`) và tên **HCDC-Sentinel WebGIS**.
- Giữ màu nhận diện hiện có: xanh mòng két và cam. Cam chỉ dành cho "không đạt" hoặc cảnh báo mức cao (quy ước trong `style.css`).
- Giao diện, thông báo và tài liệu viết tiếng Việt có dấu.

## Evidence on Hand

- Trang đang chạy: https://hcdc-ap.github.io/webgis/
- Số liệu nền 2025 và đặc tả hiện trạng: `specs/02-MODULES-BASELINE.md`.
- Kiểm định công cụ thống kê: `stats_service/VERIFICATION.md`.
- Chưa có kết quả khảo sát người dùng, lời chứng thực hay số liệu hiệu quả sử dụng. Không tự tạo.
- Không đưa tên hộ dân hoặc dữ liệu gốc trong `docs/` vào giao diện, ảnh minh họa hay dữ liệu mẫu.

## Product Principles

1. Giám sát và nghiên cứu quan trọng ngang nhau: tách rõ hai luồng, không để luồng này che luồng kia.
2. Cảnh báo sớm luôn dễ thấy và dẫn được về dữ liệu làm căn cứ.
3. Nói đúng mức chắc chắn: phân biệt số đo, ước tính, kết quả AI và dữ liệu thiếu.
4. Việc chính phải làm được trong đúng hoàn cảnh của nó: văn phòng, thực địa, phòng họp, đơn vị ngoài.
5. Người ít được tập huấn vẫn tự hoàn thành được phần việc của mình.

## Accessibility & Inclusion

- Bắt buộc đạt **WCAG 2.1 AA** với mọi thay đổi giao diện. Đây là yêu cầu, chưa phải kết quả đã kiểm định cho toàn ứng dụng.
- **Không chỉ dựa vào màu:** đạt/không đạt và mức cảnh báo phải có thêm chữ, biểu tượng hoặc hình dạng, để người mù màu và bản in đen trắng vẫn đọc được.
- Giữ các hỗ trợ đã có: viền focus rõ và chế độ giảm chuyển động.

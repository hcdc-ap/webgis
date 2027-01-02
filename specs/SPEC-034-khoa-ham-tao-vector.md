# SPEC-034 — Khóa hàm `generate-embeddings`

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai 2027-01-02 |
| Ngày lập / cập nhật | 2027-01-02 |
| Người đề xuất | Việc còn lại của SPEC-033 (câu 4 mục 9); chủ đề tài yêu cầu sửa ngày 2027-01-02 |
| Người duyệt | Chủ đề tài, 2027-01-02 |
| Liên quan | SPEC-033; INV-05 |

## 1. Bối cảnh và mục tiêu
`generate-embeddings` tạo vector cho các mục của `hcdc_knowledge` chưa có vector, chạy bằng `service_role` và không kiểm người gọi. Hàm không trả dữ liệu, nhưng khi có mục mới, người ngoài có thể kích hoạt ghi CSDL và dùng hạn mức Gemini (tối đa 50 lượt gọi mỗi lần).

Hiện trạng ngày 2027-01-02: bản đang chạy giống repo; web, trigger, hàm CSDL và lịch chạy trong CSDL không gọi hàm này; 341/341 mục đã có vector.

Mục tiêu: chỉ người giữ khóa `service_role` (quản trị dự án Supabase) chạy được.

## 2. Phạm vi
**Trong phạm vi:** `supabase/functions/generate-embeddings/index.ts`, test, tài liệu. **Ngoài phạm vi:** cách tạo vector, nội dung kho tri thức, web, CSDL.

## 3. Bất biến bị ảnh hưởng
INV-05: củng cố kiểm quyền phía máy chủ. Không đổi bất biến nào.

## 4. Thiết kế
Sau khi đọc `supabaseServiceKey`, trước mọi truy vấn:

```ts
const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
if (!supabaseServiceKey || token !== supabaseServiceKey) {
  return new Response(JSON.stringify({ error: 'Chỉ quản trị dự án chạy được hàm này.' }), { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } })
}
```

Không dùng vai trò admin của web vì web không có nút gọi hàm này. 4.1 Dữ liệu, 4.2 Lõi, 4.3 Giao diện, 4.4 Tệp tĩnh: không áp dụng.

## 5. Quy tắc nghiệp vụ
Khi thêm mục tri thức mới: mở hàm trong Supabase Dashboard, chạy thử với vai trò `service role`, lặp lại đến khi báo đã nạp xong.

## 6. Bảo mật
Khóa `service_role` chỉ dùng trong Dashboard, không đưa vào web, repo hay gửi cho agent.

## 7. Kế hoạch kiểm thử
| Tầng | Kiểm gì | Chạm hệ thống thật? |
|---|---|---|
| `test/chatbot_quyen_test.js` (thêm ca) | Không token, khóa công khai, token người dùng, thiếu khóa máy chủ: 401, không truy vấn, không gọi Gemini. Đúng khóa: chạy được. Bỏ đoạn kiểm thì test thất bại | Không |
| Hồi quy | Nhóm 1 | Không |
| Sau triển khai | Gọi bằng khóa công khai nhận 401 | Có; hàm dừng trước khi ghi |

## 8. Triển khai và quay lui
So bản đang chạy với repo, triển khai, gọi thử, commit và push. Quay lui: triển khai lại tệp ở commit `5b010df`.

## 9. Rủi ro và câu hỏi mở
| # | Rủi ro | Phương án | Người quyết |
|---|---|---|---|
| 1 | Một công cụ ngoài repo đang gọi bằng khóa công khai sẽ nhận 401 | Chấp nhận; chưa thấy nơi nào gọi | Chủ đề tài |
| 2 | Xóa hẳn hàm thay vì khóa | Không đề xuất: vẫn cần khi bổ sung kho tri thức | Chủ đề tài |

## 10. Tiêu chí hoàn thành
- [x] Spec được duyệt trước khi viết mã
- [x] Test đạt, và thất bại khi bỏ đoạn kiểm
- [x] Review chéo xong
- [x] Gọi thật bằng khóa công khai nhận 401
- [x] `README.md`, `CLAUDE.md` đã cập nhật

## 11. Trạng thái triển khai
**Ngày 2027-01-02: đã triển khai phiên bản 17.**

- `test/chatbot_quyen_test.js` 12 nhóm ca đạt; thất bại khi bỏ từng điều kiện kiểm khóa. Nhóm 1: 28/28 tệp đạt.
- Review chéo: agy không nêu lỗi; Codex chỉ ra ca "thiếu khóa máy chủ" trong test chưa bắt được lỗi, đã sửa.
- Gọi thật bằng khóa công khai và không token: 401.
- Chưa kiểm: chạy thật với khóa `service_role` (agent không dùng khóa này). Kiểm khi lần tới bổ sung kho tri thức.

## 12. Duyệt
Chờ chủ đề tài ghi "duyệt SPEC-034".

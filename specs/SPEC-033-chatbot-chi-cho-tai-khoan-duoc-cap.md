# SPEC-033 — Chatbot chỉ trả lời tài khoản được cấp

| Mục | Giá trị |
|---|---|
| Trạng thái | Hoàn thành 2027-01-02 |
| Ngày lập / cập nhật | 2027-01-02 |
| Người đề xuất | Phát hiện khi triển khai SPEC-032; chủ đề tài đồng ý cho lập spec ngày 2027-01-02 |
| Người duyệt | Chủ đề tài, 2027-01-02 (tài khoản thường vẫn hỏi được số ca gộp) |
| Liên quan | SPEC-029, SPEC-032; INV-04, INV-05; `00` mục E (nợ kỹ thuật chatbot) |

## 1. Bối cảnh và mục tiêu

- `hcdc-chatbot` chạy bằng `service_role` và không kiểm người gọi. Ngày 2027-01-01, gọi chỉ bằng khóa công khai vẫn nhận được câu trả lời. `verify_jwt = true` trong cấu hình không chặn được trường hợp này.
- Chatbot đọc `epidemic_diarrhea` và đưa số ca gộp theo phường/xã, kèm phân loại bệnh, cho AI. SPEC-029 đã đóng bảng này với người chưa đăng nhập. Mã nguồn không đưa tên hay địa chỉ người bệnh vào câu hỏi gửi AI.
- Mỗi lượt gọi dùng hạn mức Gemini (ba yêu cầu).
- **Supabase đang mở tự đăng ký bằng email** (`disable_signup = false`, có bước xác nhận email). Web không có chức năng đăng ký. Tài khoản mới tự có hồ sơ vai trò `tyt` (`test/sql/advisor_test.sql:35`). Vì vậy chỉ kiểm "đã đăng nhập" là chưa đủ.
- Lỗi số liệu cùng tệp: số mẫu không đạt và tỷ lệ tính từ danh sách đã giới hạn 50 dòng (`index.ts:86, 209`). Kỳ có trên 50 mẫu không đạt thì chatbot báo thiếu; năm 2025 có 359 mẫu.

Mục tiêu: chỉ admin và tài khoản đã được gán đơn vị dùng được chatbot; người khác nhận mã 401 hoặc 403 trước khi có truy vấn dữ liệu hay lượt gọi Gemini nào; số mẫu không đạt đúng với mọi kỳ.

## 2. Phạm vi

**Trong phạm vi:** `supabase/functions/hcdc-chatbot/index.ts`; thông báo lỗi chatbot trong `app.js`; test; tài liệu.

**Ngoài phạm vi:**
- `gemini-proxy`: đã kiểm đăng nhập.
- `generate-embeddings`: theo mã trong repo cũng không kiểm người gọi, nhưng chỉ tạo vector còn thiếu cho kho tri thức và không trả dữ liệu. Xem câu 4 mục 9.
- Giới hạn số câu hỏi mỗi người, nội dung câu lệnh cho AI, mô hình AI.
- RLS và bảng dữ liệu.

## 3. Bất biến bị ảnh hưởng

| Mục | Ảnh hưởng | Cách giữ nguyên / đề xuất đổi |
|---|---|---|
| INV-04 | Sửa `app.js` | Tăng `?v=` |
| INV-05 | Kiểm quyền phía server | Củng cố: chặn trong Edge Function, không dựa vào giao diện |
| `00` mục E | Dòng nợ "chatbot chưa kiểm JWT" | Xóa dòng này; cập nhật README mục Bảo mật |

## 4. Thiết kế

### 4.1 Dữ liệu và RLS
Không đổi.

### 4.2 Edge Function

Ngay sau bước `OPTIONS`, trước khi đọc câu hỏi, theo cách `gemini-proxy` đang làm:

```ts
const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
const { data: { user }, error: authErr } = await supabase.auth.getUser(token);
if (authErr || !user) return tuChoi(401, 'Cần đăng nhập để dùng chatbot.');
const { data: hoSo } = await supabase.from('profiles').select('role, unit_id').eq('id', user.id).maybeSingle();
if (!hoSo || (hoSo.role !== 'admin' && !hoSo.unit_id)) return tuChoi(403, 'Tài khoản chưa được gán đơn vị. Liên hệ quản trị.');
```

- `tuChoi` trả JSON `{ answer, suggestions: [] }` với mã lỗi và tiêu đề CORS.
- Lỗi khi đọc hồ sơ thì từ chối, không cho qua.
- Số mẫu không đạt: thêm `count: 'exact'` vào truy vấn mẫu không đạt và dùng `count` cho số lượng, tỷ lệ. Chi tiết vẫn lấy tối đa 50 mẫu; quá 50 thì câu lệnh cho AI ghi rõ "chi tiết 50/N mẫu".

### 4.3 Giao diện
`app.js`: khi chatbot trả 401 hoặc 403 thì hiện câu thông báo của máy chủ thay cho "Edge Function returned a non-2xx status code". Web đã tự gửi phiên đăng nhập khi gọi, không phải sửa phần gọi.

### 4.4 Triển khai
Không có tệp tĩnh mới.

## 5. Quy tắc nghiệp vụ

| Người gọi | Kết quả |
|---|---|
| Chưa đăng nhập, khóa công khai, phiên hết hạn | 401 |
| Đã đăng nhập, không có hồ sơ hoặc chưa gán đơn vị | 403 |
| Trạm y tế, cơ sở cấp nước đã gán đơn vị | Dùng được, như hiện nay |
| Admin | Dùng được |

Theo SPEC-031, cả 258 tài khoản thường hiện có đều đã gán đơn vị nên không ai đang dùng bị mất quyền. Sẽ đếm lại trước khi viết mã.

## 6. Bảo mật và quyền riêng tư

- Tài khoản thường vẫn hỏi được số ca tiêu chảy gộp, tương tự mức SPEC-029 đã chấp nhận cho `mv_risk_hexagons` (câu 1 mục 9).
- Chatbot trả lời theo số liệu toàn thành phố cho mọi tài khoản, không theo đơn vị. Mẫu nước đã duyệt vốn công khai (INV-05).
- Không ghi nội dung câu hỏi hay token vào nhật ký mới.

## 7. Kế hoạch kiểm thử

| Tầng | Kiểm gì | Chạm hệ thống thật? |
|---|---|---|
| `test/chatbot_quyen_test.js` (Node, Supabase và Gemini giả, chạy mã thật của hàm) | Sáu ca: không token, khóa công khai, không hồ sơ, chưa gán đơn vị, tài khoản có đơn vị, admin. Ca bị từ chối: **không** có truy vấn dữ liệu hay lượt gọi Gemini. Lỗi đọc hồ sơ thì từ chối. Kỳ có 359 mẫu không đạt thì báo 359 | Không |
| Hồi quy | Nhóm 1 trong `CLAUDE.md` | Không |
| Sau triển khai | Gọi bằng khóa công khai nhận 401 | Có, không ghi dữ liệu |
| Sau triển khai | Chủ đề tài đăng nhập và hỏi một câu (agent không có mật khẩu) | Có |

Kiểm tra test **thất bại** khi bỏ đoạn kiểm quyền.

## 8. Triển khai và quay lui

1. Chỉ đọc CSDL: đếm tài khoản thường chưa gán đơn vị, và xem thân hàm `handle_new_user`. Nếu hàm lấy `role` hoặc `unit_id` từ thông tin người đăng ký tự khai, **dừng và báo ngay**, vì khi đó người ngoài có thể tự nhận đơn vị hoặc vai trò.
2. So bản chatbot đang chạy với repo; khác thì dừng.
3. Viết mã, test, review chéo.
4. Triển khai hàm trước, web sau. Triển khai và commit/push cần cho phép riêng.

Quay lui: triển khai lại tệp ở commit `c686f6e` (phiên bản 70).

## 9. Rủi ro và câu hỏi mở (⚠)

| # | Câu hỏi / rủi ro | Phương án đề xuất | Người quyết |
|---|---|---|---|
| 1 | ⚠ Tài khoản thường có được hỏi số ca tiêu chảy gộp theo phường/xã không? | Có, giữ như hiện nay. Nếu không, hàm bỏ phần dịch tễ khi người hỏi không phải admin | Chủ đề tài |
| 2 | ⚠ Tắt tự đăng ký trên Supabase | Nên tắt: Authentication → Sign In / Providers → tắt "Allow new users to sign up". Web không dùng chức năng này; quản trị vẫn tạo tài khoản được trong Dashboard. Chủ đề tài tự thao tác | Chủ đề tài |
| 3 | Mỗi câu hỏi thêm hai lượt kiểm tra nhỏ | Chấp nhận; đo thời gian trước và sau | — |
| 4 | `generate-embeddings` không kiểm người gọi | Để ngoài đợt này; nếu không còn dùng thì xóa, ở spec riêng | Chủ đề tài |

## 10. Tiêu chí hoàn thành

- [ ] Spec được duyệt trước khi viết mã
- [ ] Test đạt, và thất bại khi bỏ đoạn kiểm quyền
- [ ] Review chéo xong, từng phát hiện đã kiểm chứng
- [ ] Gọi thật bằng khóa công khai nhận 401
- [ ] Đăng nhập thật hỏi được chatbot
- [ ] `?v=` của `app.js` đã tăng; `00` mục E, `README.md`, `CLAUDE.md` đã cập nhật
- [ ] Mục 11 đã điền

## 11. Trạng thái triển khai

**Ngày 2027-01-02: đã viết mã và kiểm thử.**

- Kiểm trước khi viết mã: 258/258 tài khoản thường đã gán đơn vị, không tài khoản nào thiếu hồ sơ; `handle_new_user` luôn gán `tyt`, không đơn vị, không lấy thông tin tự khai. Chatbot đang chạy (phiên bản 70) giống repo.
- `test/chatbot_quyen_test.js`: 11 nhóm ca đạt; thất bại khi bỏ kiểm đăng nhập, bỏ kiểm đơn vị, bỏ kiểm lỗi hồ sơ, bỏ đếm chính xác, bỏ kiểm lỗi truy vấn. Nhóm 1: 28/28 tệp đạt.
- Review chéo: sửa hai điểm của Codex (truy vấn lỗi bị báo thành 0 mẫu; bản giả trong test không kiểm `count`). Bỏ điểm của agy (lọc theo đơn vị): trái mục 6 và câu 1 mục 9 đã duyệt.
- Triển khai: phiên bản 71. Gọi thật bằng khóa công khai, token sai và không token đều nhận 401.
- Web: commit `5b010df`. Gọi chatbot trên trang thật khi chưa đăng nhập: hiện đúng "Cần đăng nhập để dùng chatbot."
- Chủ đề tài đăng nhập hỏi thử: 550 mẫu, 1 không đạt, khớp CSDL; đã thử xong các tài khoản. Tự đăng ký đã tắt (`disable_signup = true`, kiểm lại ngày 2027-01-02).
- Phát hiện khi hỏi thử: số ca theo phường bị tính từ 50 dòng đầu, xem SPEC-035.
- Bổ sung so với spec: truy vấn số liệu lỗi thì chatbot báo lỗi, không trả lời "0 mẫu".

## 12. Duyệt

Chờ chủ đề tài ghi "duyệt SPEC-033". Duyệt spec cho phép viết mã, chạy test và đọc CSDL ở mục 8 bước 1. Triển khai và commit/push cần cho phép riêng.

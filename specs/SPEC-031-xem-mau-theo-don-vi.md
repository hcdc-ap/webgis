# SPEC-031 — Mỗi tài khoản xem mẫu của đơn vị mình

| Mục | Giá trị |
|---|---|
| Trạng thái | Đã triển khai trên CSDL 2026-12-31; commit `34b8e3d` |
| Ngày lập | 2026-12-31 |
| Người đề xuất | Chủ đề tài: "xem mẫu theo từng người" |
| Liên quan | INV-05; SPEC-029, SPEC-030 |

## 1. Bối cảnh và mục tiêu
258 tài khoản không phải admin đăng nhập đều thấy 0 mẫu. Chính sách đọc so `water_reports.unit_id` với đơn vị của tài khoản, nhưng 6.790 mẫu không có `unit_id` và 1.032 mẫu có `unit_id` không tồn tại trong `units`. Trong khi đó cả 7.822 mẫu đều khớp một đơn vị qua `maphuong_temp` = `units.maphuong`, đúng cách `view_report_results` đang nối.

Mục tiêu: tài khoản thường thấy đúng và đủ mẫu mang mã đơn vị mình.

## 2. Phạm vi
**Trong phạm vi:** chính sách đọc và chính sách nộp trên `water_reports`; cập nhật test SPEC-029, SPEC-030 theo mã đơn vị. **Ngoài phạm vi:** mở nộp mẫu qua web cho tài khoản thường, dữ liệu, mã web, quyền của `anon` và admin.

## 3. Quy tắc
| Vai | Thấy gì | Số tài khoản có mẫu |
|---|---|---|
| Trạm y tế (`tyt`, 167) | Mẫu ngoại kiểm mang mã phường/xã mình, và mẫu nội kiểm của cơ sở cấp nước cùng phường/xã (54 trạm có cơ sở trên địa bàn) | 120 |
| Cơ sở cấp nước (`csccn`, 89) | Mẫu nội kiểm mang mã cơ sở mình | 72 |
| `user` (2) | Mẫu của đơn vị được gán | 2 |
| Admin | Tất cả | — |

64 tài khoản còn lại vẫn thấy 0 mẫu vì đơn vị của họ chưa có mẫu nào. 1.309 mẫu thuộc đơn vị chưa có tài khoản: chỉ admin và trang công khai thấy.

## 4. Thiết kế
Không đổi dữ liệu. Mẫu nhập sau này tự hiện đúng đơn vị vì web luôn ghi `maphuong_temp`.

```sql
begin;
set local lock_timeout = '5s';
drop policy if exists "Admin or own unit read" on public.water_reports;
-- array(select ...) không phụ thuộc dòng nên chỉ tính một lần cho mỗi truy vấn
create policy "Admin or own unit read" on public.water_reports for select to authenticated
  using ((select role from public.profiles where id = (select auth.uid()))::text = 'admin'
      or lower(btrim(maphuong_temp)) = any (array(
           select nullif(lower(btrim(x.maphuong)), '') from public.profiles p
           join public.units u on u.id = p.unit_id
           join public.units x on x.id = u.id
             or (p.role::text = 'tyt' and x.mode = 'noikiem' and lower(btrim(x.ward_commune)) = nullif(lower(btrim(u.ward_commune)), ''))
           where p.id = (select auth.uid()))));

-- Nộp mẫu: cộng thêm vào điều kiện unit_id sẵn có, để đơn vị A không nộp được mẫu mang mã đơn vị B
drop policy if exists "Nguoi thuong chi nop ma don vi minh" on public.water_reports;
create policy "Nguoi thuong chi nop ma don vi minh" on public.water_reports as restrictive for insert to authenticated
  with check ((select role from public.profiles where id = (select auth.uid()))::text = 'admin'
      or lower(btrim(maphuong_temp)) = (select nullif(lower(btrim(u.maphuong)), '') from public.profiles p join public.units u on u.id = p.unit_id
                                        where p.id = (select auth.uid())));
commit;
```
Tệp: `sql/xem_mau_theo_don_vi_20261231.sql` và tệp quay lui riêng.
Chạy lại `sql/advisor_20261231.sql` sẽ đưa chính sách đọc về `unit_id`; đầu tệp đó sẽ có ghi chú phải chạy lại tệp này ngay sau.

## 5. Bảo mật
Đây là lọc hiển thị theo đơn vị, không phải bảo mật: mẫu nước vẫn công khai cho người chưa đăng nhập theo chủ ý (INV-05).

## 6. Kiểm thử (giao dịch `ROLLBACK`)
- Với **mọi** tài khoản thường: số mẫu thấy được bằng đúng số mẫu mang mã đơn vị, không thấy mẫu nào của đơn vị khác.
- Tài khoản thường nộp mẫu mang mã đơn vị khác, hoặc không có mã, thì bị chặn; mang mã đơn vị mình thì được, ở trạng thái chờ duyệt.
- Admin thấy đủ 7.822; `anon` không đổi; tài khoản không có đơn vị thấy 0.
- `view_report_results` với vai `authenticated` chạy dưới giới hạn 8 giây.
- Chạy lại `run_advisor_test.sh`, `run_boc_ham_definer_test.sh`.

## 7. Câu hỏi mở
Đã quyết: trạm y tế xem thêm mẫu nội kiểm của cơ sở cấp nước trên địa bàn, xác định theo `units.ward_commune`. Hai cơ sở ở Xã Thanh An chưa có trạm y tế nào xem, vì xã này chưa có tài khoản.

## 8. Trạng thái triển khai
**Đã áp thật ngày 2026-12-31, commit `34b8e3d`.**

- `run_xem_mau_theo_don_vi_test.sh` 16/16: cả 258 tài khoản thường thấy đúng tập mẫu tính độc lập; truy vấn chậm nhất 26 ms. `run_advisor_test.sh` 23/23, `run_boc_ham_definer_test.sh` 16/16.
- 46 trạm y tế thấy thêm mẫu nội kiểm (5.918 mẫu).
- Review mã: thêm chặn mã và tên xã để trống. Bỏ: `anon` đọc hết mẫu (chủ ý, INV-05); hai test cũ theo `unit_id` (runner đã gỡ SPEC-031 trong giao dịch trước khi kiểm).
- Chưa kiểm: đăng nhập trên trình duyệt bằng tài khoản trạm y tế, cơ sở cấp nước.

Review chéo bản spec: Codex và agy cùng nêu lỗ hổng nộp mẫu mang mã đơn vị khác (đã thêm chính sách thứ hai); Codex nêu test cũ còn theo `unit_id` và cách quay lui tự tham chiếu (đã sửa phạm vi và tách tệp quay lui).

## 9. Duyệt
Chủ đề tài duyệt ngày 2026-12-31, kèm yêu cầu ở mục 7; cho phép áp thật nếu mọi kiểm tra đạt.

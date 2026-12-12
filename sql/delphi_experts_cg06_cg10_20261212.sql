-- Thêm mã chuyên gia CG06–CG10 (đủ 10 chuyên gia Delphi/AHP cùng CG01–CG05).
-- active=false: chỉ bật (active=true) khi bắt đầu thu AHP qua link ahp.html?expert=<mã>.
-- Họ tên/đơn vị KHÔNG lưu ở đây (ẩn danh); chạy lại an toàn (on conflict do nothing).
insert into public.delphi_experts (ma_chuyen_gia, ho_ten, don_vi, active)
values
  ('CG06', 'Chuyên gia 06', null, false),
  ('CG07', 'Chuyên gia 07', null, false),
  ('CG08', 'Chuyên gia 08', null, false),
  ('CG09', 'Chuyên gia 09', null, false),
  ('CG10', 'Chuyên gia 10', null, false)
on conflict (ma_chuyen_gia) do nothing;

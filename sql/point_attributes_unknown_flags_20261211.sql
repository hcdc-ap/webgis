-- gan_o_nhiem / co_khieu_nai = false trước đây chỉ do ô Ghi chú được điền "không có" (không phải khảo sát thật).
-- Đưa về NULL (chưa biết) để KN08/khiếu nại không bị tính là "không có nguy cơ"; giữ nguyên các giá trị true.
update public.point_attributes set gan_o_nhiem = null where gan_o_nhiem is false;
update public.point_attributes set co_khieu_nai = null where co_khieu_nai is false;

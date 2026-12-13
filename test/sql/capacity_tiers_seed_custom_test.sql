-- Admin đã nhập bộ bậc riêng cho năm 2026 TRƯỚC khi chạy seed: seed KHÔNG được chèn thêm dòng làm bộ bậc chồng lấn.
-- Runner chèn lại nội dung capacity_tiers_seed_20261214.sql đúng chỗ dòng đánh dấu bên dưới.
create temp table _t(ok boolean, name text);
delete from public.sampling_capacity_tiers where nam_ke_hoach = 2026;
insert into public.sampling_capacity_tiers (nam_ke_hoach, cong_suat_tu, cong_suat_den, so_mau_goi_y, so_mau_be) values (2026, 0, null, 7, 1);
-- @@SEED@@
insert into _t select count(*) = 1 and bool_and(so_mau_goi_y = 7), 'seed khong chen them khi nam 2026 da co bac cua admin' from public.sampling_capacity_tiers where nam_ke_hoach = 2026;
insert into _t values ((select count(*) from public.sampling_capacity_tiers where nam_ke_hoach = 2026 and cong_suat_tu = 1000) = 0, 'seed khong tao bac chong lan voi bo cua admin');
select ok, name from _t order by ok, name;

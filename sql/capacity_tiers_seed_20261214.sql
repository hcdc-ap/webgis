-- SPEC-008: mở rộng bảng bậc công suất và seed theo Phụ lục II – Tiêu chí chọn mẫu thử nghiệm (TT 52/2024/TT-BYT).
-- Idempotent. Chỉ thêm cột và thêm dòng seed (on conflict do nothing: không ghi đè bậc admin đã sửa). Không đụng dòng sẵn có.
-- Ý nghĩa nam_ke_hoach của bảng này: NĂM BẮT ĐẦU HIỆU LỰC; năm kế hoạch Y dùng bộ bậc của năm lớn nhất <= Y.
begin;

alter table public.sampling_capacity_tiers add column if not exists so_mau_be integer not null default 1 check (so_mau_be >= 0);
-- bậc cũ có tổng mẫu 0 thì mẫu bể không được vượt tổng (để ràng buộc bên dưới không làm hỏng migration)
update public.sampling_capacity_tiers set so_mau_be = so_mau_goi_y where so_mau_be > so_mau_goi_y;
alter table public.sampling_capacity_tiers add column if not exists moi_buoc_m3 numeric check (moi_buoc_m3 > 0);
alter table public.sampling_capacity_tiers add column if not exists them_moi_buoc integer not null default 0 check (them_moi_buoc >= 0);
alter table public.sampling_capacity_tiers add column if not exists lam_tron text not null default 'xuong' check (lam_tron in ('xuong', 'len'));
alter table public.sampling_capacity_tiers add column if not exists mang_vao_cuoi boolean not null default false;

do $$ begin
  if not exists (select 1 from pg_constraint where conname = 'sampling_capacity_tiers_be_check') then
    alter table public.sampling_capacity_tiers add constraint sampling_capacity_tiers_be_check check (so_mau_be <= so_mau_goi_y);
  end if;
  if not exists (select 1 from pg_constraint where conname = 'sampling_capacity_tiers_buoc_check') then
    alter table public.sampling_capacity_tiers add constraint sampling_capacity_tiers_buoc_check check (them_moi_buoc = 0 or moi_buoc_m3 is not null);
  end if;
end $$;

-- Seed năm hiệu lực 2026 (TT 52/2024/TT-BYT có hiệu lực 01/07/2025): mỗi cơ sở 1 mẫu bể + mẫu hộ dân trên mạng lưới theo bậc công suất.
-- Chỉ seed khi năm 2026 CHƯA có bậc nào (admin đã nhập bộ riêng thì không chèn thêm dòng làm bộ bậc chồng lấn).
insert into public.sampling_capacity_tiers
  (nam_ke_hoach, cong_suat_tu, cong_suat_den, so_mau_goi_y, so_mau_be, moi_buoc_m3, them_moi_buoc, lam_tron, mang_vao_cuoi, nguon_dieu_khoan)
select * from (values
  (2026,     0,  1000, 2, 1, null,  0, 'xuong', true,  'Phụ lục II – Tiêu chí chọn mẫu thử nghiệm, TT 52/2024/TT-BYT (Điều 4, Điều 5): dưới 1.000 m3/ngày: 1 mẫu bể + 1 mẫu hộ dân cuối mạng'),
  (2026,  1000, 15000, 3, 1, null,  0, 'xuong', false, 'Phụ lục II – Tiêu chí chọn mẫu thử nghiệm, TT 52/2024/TT-BYT (Điều 4, Điều 5): 1 mẫu bể + 2 mẫu hộ dân trên mạng lưới'),
  (2026, 15000, 30000, 4, 1, null,  0, 'xuong', false, 'Phụ lục II – Tiêu chí chọn mẫu thử nghiệm, TT 52/2024/TT-BYT (Điều 4, Điều 5): 1 mẫu bể + 3 mẫu hộ dân trên mạng lưới'),
  (2026, 30000,  null, 4, 1, 15000, 1, 'xuong', false, 'Phụ lục II – Tiêu chí chọn mẫu thử nghiệm, TT 52/2024/TT-BYT (Điều 4, Điều 5): 1 mẫu bể + 3 mẫu hộ dân, thêm 1 mẫu mạng cho mỗi 15.000 m3 tăng thêm')
) as v(nam_ke_hoach, cong_suat_tu, cong_suat_den, so_mau_goi_y, so_mau_be, moi_buoc_m3, them_moi_buoc, lam_tron, mang_vao_cuoi, nguon_dieu_khoan)
where not exists (select 1 from public.sampling_capacity_tiers where nam_ke_hoach = 2026)
on conflict (nam_ke_hoach, cong_suat_tu) do nothing;

commit;

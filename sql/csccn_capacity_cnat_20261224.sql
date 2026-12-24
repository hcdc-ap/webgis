-- SPEC-017: đồng bộ công suất thiết kế theo dự thảo CNAT đô thị (bản cập nhật tháng 12) cho 15 cơ sở hoạt động (trừ Uyên Hưng 26.000 theo lộ trình và Phước Vĩnh 3.500 theo giấy phép mới: đã được đơn vị xác nhận).
-- Idempotent: mỗi lần chạy đặt lại công suất của cả 15 dòng theo id (kể cả dòng đã đúng, ghi đè nếu ai đã sửa tay); kiểm đúng 15+15 dòng. Không DELETE.
do $$
declare n_u int; n_s int;
begin
  drop table if exists pg_temp._cnat_cap;
  create temp table _cnat_cap(id uuid primary key, cap numeric) on commit drop;
  insert into _cnat_cap values
    ('216df3f5-cf3f-4e76-a9b7-af7147d2a1aa',750000),
    ('4c4d60f9-4be8-43b9-aae6-e8b116f3618c',300000),
    ('74edab0b-1ea6-47aa-b550-0e8a200d7ce5',200000),
    ('fcc16c05-8887-41f9-974f-225ff214dd02',50000),
    ('294156cd-e304-466b-84f8-296c7ea41208',15000),
    ('9f6856db-6b71-4535-9d29-e3ae60f130fc',35000),
    ('870c01ca-c5c7-40ba-911e-cc7cb02cc654',350000),
    ('2f015ef5-729b-4e14-badc-3d14d8bd1942',300000),
    ('fdfc97da-e19e-4d1a-982f-a2e52443cd32',50000),
    ('33f04699-a19a-4f40-8c13-af65b18f8a11',3000),
    ('3336b909-4ed8-494f-ae43-04a317bd07dc',20000),
    ('97e827b1-087f-4a2c-b27e-74ebc224a361',40000),
    ('ca92b55d-c6a9-452d-9666-976928697a7a',9500),
    ('95fdbfcb-e3bd-4a23-90b5-63f053fc3189',9500),
    ('7d6302aa-092e-41de-9667-f9ee776091b5',3000);
  update public.units u set capacity = c.cap from _cnat_cap c where u.id = c.id and u.mode='noikiem' and u.is_active;
  get diagnostics n_u = row_count;
  update public.water_source_stations s set cong_suat_m3_ngay = c.cap from _cnat_cap c where s.csccn_id = c.id;
  get diagnostics n_s = row_count;
  if n_u <> 15 or n_s <> 15 then raise exception 'SPEC-017: so dong cap nhat khong dung (units %, stations %)', n_u, n_s; end if;
end $$;

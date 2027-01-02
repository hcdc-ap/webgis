# 01 — Mô hình dữ liệu và ma trận phân quyền RLS

Trạng thái: **đặc tả hiện trạng**, lấy từ DB thật (`pg_policies`, `information_schema`, `pg_proc`) ngày 2026-12-13, cập nhật theo SPEC-029 ngày 2026-12-31. Khi migration đổi lược đồ hoặc chính sách, cập nhật tài liệu này trong cùng spec.

## 1. Vai trò và nhận diện

- `profiles(id uuid = auth.users.id, username, full_name, role user_role, unit_id uuid, updated_at)`.
- `user_role` = `admin | user | tyt | csccn`. Người dùng mới (trigger `handle_new_user`) mặc định **`tyt`**.
- Quy ước nhóm quyền dùng trong tài liệu: **anon** (chưa đăng nhập, khóa publishable), **thường** (đã đăng nhập, `role <> 'admin'`: `user`/`tyt`/`csccn`), **admin** (`role = 'admin'`).
- Điều kiện admin trong chính sách: `(select role from public.profiles where id = (select auth.uid()))::text = 'admin'`.

## 2. Các bảng theo nhóm

Cột chỉ nêu khóa và cột quan trọng. `RLS` = đã bật cho mọi bảng dưới đây.

### 2.1 Dữ liệu vận hành (WebGIS)
| Bảng | Khóa / cột chính | Ghi chú |
|---|---|---|
| `water_reports` | `id uuid`, `sample_code` (duy nhất thật), `unit_id`, `sampling_date`, `lat`, `lng`, `maphuong_temp`, `donvilaymau`, `diachi`, `status` (`approved`/`pending`), `hl_vs` (kết quả đánh giá), nhiều cột chỉ tiêu (`coli_tong`, `ecoli`, `ph`, `clo_du`...) | Dữ liệu mẫu nước; 2024: 594 đã duyệt; 2025: 2.515; 2026: 4.713 đã duyệt; không có mẫu chờ duyệt (đếm ngày 2027-01-01). Mặc định của `status` là `pending`; web admin nhập Excel gửi `approved` (SPEC-032) |
| `units` | `id`, `maphuong`, `csccn_name`, `address`, `ward_commune`, `capacity`, `total_households`, `raw_water_source`, `mode`, `geom`, `lat`, `lng` | Cơ sở cấp nước (CSCCN). SPEC-012: thêm `is_active`, `operational_status` (`active`/`standby`/`merged_pipeline`, khớp `is_active` bằng `check`), `capacity_note`, `capacity_schedule` (jsonb). `v_csccn` = `units` có `mode='noikiem'` và `is_active`: 87 cơ sở, 3.790.956 m³/ngđ (bảng gốc giữ 89 `noikiem`) |
| `risk_locations` | `id`, `name`, `type`, `lat`, `lng`, `geom`, `maphuong` | Cơ sở nhạy cảm/ô nhiễm; `type` ∈ trường, bệnh viện... (HQ02, KN08) |
| `hcm_ward_stats` | `maXa` (int8, PK), `tenXa`, `danSo`, `dienTich`, `geom` (**POINT**, tâm phường), `X`, `Y`; 168 dòng | Mã phường chuẩn hóa 8 chữ số khi so khớp |
| `epidemic_diarrhea`, `hcdc_knowledge`, `ai_daily_insights`, `settings`, `threshold_configs`, `notifications` | — | Dịch tễ, tri thức chatbot (vector), nhận định AI, cấu hình, thông báo |
| `profiles` | xem mục 1 | |

### 2.2 Dữ liệu nghiên cứu (Module 1–5)
| Bảng | Khóa / cột chính | Ghi chú |
|---|---|---|
| `delphi_criteria` | `ma_tieu_chi`, `ten_tieu_chi`, `nhom`, `bat_buoc`, `trang_thai` (`ung_vien`/`vong_sau`/`giu_lai`/`loai`/`khong_dong_thuan`/`du_tru`), `mqi`, `mdqi`, `qqi`, `vqi`, `doi_toi_da`, `icvi`, `mqi_kha_thi`, `ty_le_chua_co_dl` (SPEC-018), `thu_tu` | 16 tiêu chí (KN01–KN11, HQ01–HQ03, DBP01–DBP02) |
| `delphi_experts`, `delphi_expert_tokens` | `ma_chuyen_gia`, `active`, `nhom_chuyen_gia` (`cap_nuoc`/`y_te`/`doc_lap`, trống = chưa ghi; SPEC-036); token riêng | 10 chuyên gia. Bảng token **không có chính sách nào**: chỉ RPC `SECURITY DEFINER` truy cập |
| `delphi_kenh_khoa` | `khoa_bam` (SHA-256) | Một dòng: băm khóa kênh Google Form (SPEC-019). **Không có chính sách nào** |
| `research_datasets`, `research_points`, `research_dataset_samples`, `research_locks` | `dataset_id`, `diem_id` | Bộ dữ liệu nghiên cứu 2026 (SPEC-018 đợt 2). **Chỉ admin đọc; không ai ghi thẳng**, mọi thay đổi qua `research_points_sync` (khóa kênh), `research_tinh_tieu_chi`, `research_lock`, `research_unlock`. `research_datasets.danh_sach_ahp`, `chot_ahp_luc`, `chot_ahp_boi` là danh sách tiêu chí đã chốt cho AHP (SPEC-036), chỉ ghi qua `research_chot_danh_sach_ahp`. **Không có cột kết cục.** Đang khóa thì trigger chặn ghi `delphi_criteria`, `delphi_responses`, `ahp_submissions`, `criteria_weights` SPEC-021: `ty_le_gieng` (%, 0–100, null = chưa biết) và `nguon_gieng` là hai cách đo XR07 theo phường/xã, `can_cu_bat_loi` là căn cứ XR05; `research_lock` từ chối khi biên bản thiếu ngưỡng XR02, XR08, HQ02 hoặc ngưỡng không khớp dữ liệu. |
| `research_toado_de_xuat` | `dataset_id`, `diem_id`, `trang_thai` | Đề xuất tọa độ từ trang `Data_2026` và nhật ký duyệt (SPEC-018 mục 4.7). Chỉ admin đọc. Script tạo đề xuất qua `research_toado_nhan` (khóa kênh); chỉ admin duyệt qua `research_toado_duyet`, hàm này đổi `lat`, `lng` ở `research_points` và ở `water_reports` của đúng mẫu trong bộ dữ liệu |
| `research_lop_nguon` | `id` (mã OSM), `loai`, `trang_thai` | Đa giác khu công nghiệp, bãi chôn lấp, nghĩa trang cho XR08 (SPEC-018 mục 4.8). Chỉ admin đọc; đổi trạng thái qua `research_lop_duyet`. Kết cục 2026 chỉ ra khỏi CSDL qua `research_open_outcome` khi đang khóa, và qua `research_mo_ta_b` (SPEC-027) **sau khi** bản khóa đang hiệu lực đã được mở; `research_mo_ta_a` không trả kết quả. Mức định vị ghi qua `research_toado_nhan` (câu trả lời của đơn vị), `research_dinh_vi_ban_do`, `research_dinh_vi_nap` hoặc khi duyệt tọa độ |
| `research_doi_chieu_ban_do` | `dataset_id`, `diem_id` | Kết quả đối chiếu tọa độ với bản đồ công khai (SPEC-018 mục 4.11). Không có chính sách nào: chỉ hàm `DEFINER` đọc |
| `research_kenh_khoa` | `khoa_bam` (SHA-256) | Băm khóa kênh trang `Data_2026`. Không có chính sách nào: chỉ hàm `DEFINER` đọc |
| `delphi_responses` | điểm từng chuyên gia theo tiêu chí và vòng; `kha_nang_do` 1–3, ba cột còn lại 1–5 | Hiện 0 dòng |
| `ahp_submissions` | ma trận so sánh cặp từng chuyên gia | Hiện 0 dòng; khóa (`ma_chuyen_gia`, `ma_tran_key`, `lan_nop`), `lan_nop` là 1 hoặc 2; trigger `trg_validate_ahp` kiểm phía server và tính lại CR, **ghi cả CR > 0,10** (SPEC-036) |
| `criteria_weights` | `ma_tieu_chi`, `nhom`, `w_nhom`, `w_cuc_bo`, `w_toan_cuc`, `updated_at` | Hiện **8 tiêu chí**, tổng `w_toan_cuc` = 1,0000: KN01, KN02, KN06, KN07, KN08, HQ01, HQ02, DBP01 |
| `point_attributes` | `point_code` (PK), `lat`, `lng`, `vi_tri_mang`, `ap_luc_yeu`, `water_age_gio`, `tuoi_ong_nam`, `vat_lieu_ong`, `diem_bat_loi`, `qua_be_chua`, `nguon_gieng`, `gan_o_nhiem`, `xam_nhap_man`, `bien_dong_mua`, `co_khieu_nai`, `moi_dau_noi`, `mat_do_dan_cu`, `gan_co_so_nhay_cam`, `ca_benh_tieu_hoa`, `vung_mu`, `khoang_cach_diem`, `do_tin_cay_toa_do`, `ma_xa`... | **1.330 dòng, 1.330 `point_code` khác nhau**; 7 dòng thiếu `ma_xa` |
| `monitoring_points` | `point_code`, `lat`, `lng`, `n_mau`, `khong_dat`, `ty_le_khong_dat`, `diem_r`, `xep_hang`, `nhom_uu_tien`, `weights_version` | Kết quả gộp mẫu → điểm và chấm R; hiện 1.330 dòng |
| `analysis_runs` | `id`, `run_time`, `nguoi_thuc_hien`, `mo_ta`, `data_checksum`, `n_diem`, `n_khong_dat`, `trong_so`, `nguong_kamet`, `ket_qua_kiem_dinh` (jsonb), `phien_ban_thu_vien`, `ghi_chu` | Bằng chứng kiểm chứng. **Hiện 0 dòng**; `mo_ta` bắt đầu bằng "Module 3"/"Module 4"/"Phụ trợ - …" |

### 2.3 Module 6 — Đề xuất kế hoạch lấy mẫu (migration `sql/sampling_plan_20261213.sql`)
| Bảng | Khóa | Ghi chú |
|---|---|---|
| `water_units` | `unit_code` (PK), `ten_don_vi`, `nha_cung_cap` | 22 vùng cấp nước (sinh từ script) |
| `ward_water_unit` | (`ma_xa` `^[0-9]{8}$`, `unit_code`); `la_chinh`; **duy nhất một dòng `la_chinh` cho mỗi `ma_xa`** | 168 phường chính + 24 liên kết phối hợp = 192 dòng |
| `sampling_quota_config` | (`nam_ke_hoach`, `unit_code`); `tong_mau_dinh_muc`, `min_dau`, `min_giua`, `min_cuoi`, `cong_suat_m3_ngay`, `nguon_dieu_khoan`; `check` tổng tối thiểu ≤ tổng | Admin nhập; không có giá trị mặc định cứng |
| `water_source_stations` | `id`, `unit_code`, `station_name`, `lat`, `lng`; từ SPEC-007 (`sql/station_source_20261214.sql`): `csccn_id uuid` (**duy nhất**, = `units.id` của `v_csccn`; NULL cho dòng nhập tay), `cong_suat_m3_ngay` (≥ 0) | Dùng tam phân tạm đầu/giữa/cuối; nạp từ `v_csccn` bằng upsert theo `csccn_id` |
| `sampling_capacity_tiers` (SPEC-007, mở rộng SPEC-008) | (`nam_ke_hoach` = **năm bắt đầu hiệu lực** 2026–2100, `cong_suat_tu` ≥ 0); `cong_suat_den` (null hoặc > từ), `so_mau_goi_y` ≥ 0, `nguon_dieu_khoan`; SPEC-008: `so_mau_be` (≤ tổng), `moi_buoc_m3`, `them_moi_buoc`, `lam_tron` (`xuong`/`len`), `mang_vao_cuoi` | Bậc công suất → số mẫu mỗi cơ sở; năm kế hoạch Y dùng bộ bậc của năm lớn nhất ≤ Y; seed TT 52/2024/TT-BYT (`sql/capacity_tiers_seed_20261214.sql`, chỉ khi năm 2026 chưa có bậc), admin sửa được; RLS chỉ admin |
| `water_wholesale_links` (SPEC-009) | (`csccn_id` uuid, `unit_code` → `water_units`); `trong_so` > 0 và < 1.000.000 (mặc định 1,0); `ghi_chu` bắt buộc không rỗng | Cơ sở cấp sỉ → khu vực nhận nước; mẫu mạng của cơ sở chia theo `trong_so` × dân số khu vực (số dư lớn nhất); seed 23 dòng (`sql/wholesale_links_20261214.sql`); `authenticated` đọc, chỉ admin ghi, `anon` không có quyền |
| `water_facility_adjustments` (SPEC-009) | `csccn_id` uuid (PK); `them_min_cuoi` 0–5; `ghi_chu` bắt buộc | Ngoại lệ theo cơ sở: cộng vào "Tối thiểu cuối" của khu vực đặt cơ sở, không đổi tổng mẫu (seed 2 xà lan Cần Giờ, +1 mỗi xà lan); quyền như `water_wholesale_links` |
| `plan_points` | (`nam_ke_hoach`, `point_code`) | Cùng cột thuộc tính với `point_attributes` + cột kế hoạch (`nguon`, `unit_code`, `vi_tri_nguon`, `ke_thua_*`...). Hiện chưa dùng (0 dòng) |
| `point_attribute_versions` | (`point_code`, `valid_year ≥ 2026`) | Cập nhật thuộc tính hạ tầng ổn định theo năm hiệu lực |
| `sampling_plans` | `id uuid`, `nam_ke_hoach`, `che_do` (`A`/`B`), `tham_so`, `trong_so`, `norm_params`, `input_checksum`, `ket_qua`, `phien_ban`, `nguoi_tao` | Bằng chứng mỗi kế hoạch (bản chụp trọng số, chuẩn hóa) |

### 2.4 Quan hệ khóa quan trọng
```
profiles.unit_id ──► units.id ◄── water_reports.unit_id
point_attributes.point_code  ≡  monitoring_points.point_code  ≡  ScoringCore.makePointCode(lat, lng)   (lat/lng làm tròn 5 chữ số, "lat_lng")
point_attributes.ma_xa  ~  hcm_ward_stats."maXa" (padStart 8)  ~  ward_water_unit.ma_xa
ward_water_unit.unit_code ─► water_units.unit_code ◄─ sampling_quota_config / water_source_stations / plan_points
criteria_weights.ma_tieu_chi ≡ delphi_criteria.ma_tieu_chi ≡ ScoringCore.CRITERIA_MAP (khóa)
```
Không có khóa ngoại cứng giữa `water_reports` và `point_attributes`: liên kết qua `point_code` suy ra từ tọa độ làm tròn.

## 3. Ma trận quyền RLS (đo từ `pg_policies`)

Ký hiệu: **R** đọc, **W** ghi (insert/update/delete tùy chính sách), **—** không có quyền. "own" = chỉ dữ liệu đơn vị của mình (`unit_id = profiles.unit_id`; riêng đọc `water_reports` so theo mã, SPEC-031).

| Bảng | anon | thường | admin |
|---|---|---|---|
| `water_reports` | R mẫu đã duyệt (SPEC-032; **chủ đích công khai**, xem INV-05) | R theo mã đơn vị (`maphuong_temp` = `units.maphuong`); `tyt` thêm mẫu nội kiểm của cơ sở cùng `ward_commune` (SPEC-031). W insert own (đúng `unit_id` và đúng mã) với `status = 'pending'`, không tự ghi `nguoi_duyet`, `ghi_chu_admin` (SPEC-030) | R/W tất cả |
| `units`, `risk_locations`, `hcm_ward_stats` | R | R | R (ghi qua khóa quản trị, không có chính sách ghi công khai) |
| `epidemic_diarrhea` (dữ liệu người bệnh) | — (SPEC-029) | — | R |
| `mv_risk_hexagons` (view trên `private.mv_risk_hexagons`) | — | R | R |
| `mv_report_results` | — | — | — (chỉ service role) |
| `settings`, `threshold_configs`, `hcdc_knowledge`, `ai_daily_insights` | R | R | R |
| `criteria_weights` | R (công khai) | R | R/W |
| `delphi_criteria` | R (công khai) | R | R + UPDATE |
| `delphi_experts` | — (SPEC-018) | — | R + UPDATE |
| `delphi_responses` | — | — | R / INSERT / UPDATE |
| `delphi_expert_tokens`, `delphi_kenh_khoa`, `notifications`, `research_kenh_khoa`, `research_doi_chieu_ban_do` | — (chính sách từ chối `Khong truy cap truc tiep`) | — | — (chỉ RPC DEFINER / service role) |
| `ahp_submissions` | — | — | R (ghi chỉ qua RPC `ahp_submit`) |
| `analysis_runs` | — | — | R / INSERT |
| `monitoring_points`, `point_attributes` | — | — | R/W |
| `water_units`, `ward_water_unit`, `sampling_quota_config`, `water_source_stations`, `plan_points`, `point_attribute_versions`, `sampling_plans` | — | — | R/W |
| `profiles` | — | R chính mình | R chính mình (chính sách chỉ cho xem hồ sơ của chính người dùng) |

Lưu ý đã quan sát (chưa kết luận lỗi, cần spec mới nếu muốn đổi): `ai_daily_insights` chỉ `service_role` ghi; `criteria_weights`, `delphi_criteria` đọc công khai theo thiết kế hiện tại. `delphi_experts` đóng đọc công khai từ SPEC-018 (hiệu lực trên DB khi áp `sql/delphi_ahp_de_cuong_20261225.sql`).
| `research_nhat_ky_cham`, `research_ra_ket_luan` | `dataset_id` | SPEC-036 C. Chỉ admin đọc và **chỉ thêm**, không ai sửa hay xóa; người nhập và thời điểm do máy chủ ghi. Nhật ký chấm: mã băm trọng số, số điểm có R, lý do. Rà kết luận: chỉ sau khi mở kết quả, cột `truoc` do trigger lấy từ phiếu mẫu, lần rà mới nhất có hiệu lực, `water_reports` giữ nguyên. |

## 4. Hàm RPC chính và quyền thực thi

`research_lock` (SPEC-036 C) từ chối thêm khi còn điểm chưa xếp mức định vị, điểm Mức 3 hoặc giếng khoan có R, phân loại tiêu chí khác danh sách đã chốt trước AHP, hoặc thiếu bộ trọng số bỏ nhóm cấp nước mà không ghi lý do; lưu `bam_mau`, `bam_nguong` vào `research_locks`. `research_open_outcome` tính lại hai mã này và từ chối mở khi danh sách mẫu hoặc bảng ngưỡng đã đổi.

`research_chot_danh_sach_ahp(p_dataset, p_ket_qua, p_cap_nhat)` (SPEC-036, chỉ admin): ghi danh sách do `ScoringCore.chonTieuChi` tính, từ chối khi danh sách không khớp tiêu chí được giữ sau Delphi, thiếu mức định vị, dữ liệu điểm đã đổi, quá 7 tiêu chí một nhóm, hoặc đổi danh sách khi đã có phiếu AHP.

Từ SPEC-030, 23 hàm ghi "DEFINER" của `ahp_*`, `delphi_*`, `research_*` có thân nằm ở lược đồ `private`; `public` chỉ giữ hàm trung gian `INVOKER` cùng tên, tham số và quyền. Migration tạo lại một hàm này ở `public` thì chạy lại `sql/boc_ham_definer_20261231.sql`.

| Hàm | Loại | anon | authenticated | Mục đích / kiểm soát |
|---|---|---|---|---|
| `ahp_context(p_expert, p_token)` | DEFINER | có | có | Trả ngữ cảnh khảo sát AHP; **kiểm mã bí mật** trong hàm; từ chối khi chưa chốt danh sách AHP (SPEC-036, `ahp_submit` cũng vậy) |
| `ahp_submit(p_expert, p_token, p_rows jsonb)` | DEFINER | có | có | Ghi ma trận AHP; kiểm mã bí mật; trigger kiểm ma trận |
| `delphi_r2_context(p_expert, p_token)` / `delphi_r2_submit(..., p_answers jsonb)` | DEFINER | có | có | Delphi vòng 2 qua link riêng + mã bí mật |
| `commit_kamet(p_rows, p_phieu)` | INVOKER | — | có | Admin chốt KAMET trong một giao dịch: đủ đúng bộ tiêu chí, từ chối nếu phiếu Delphi khác phiếu đã dùng để tính (SPEC-025) |
| `save_criteria_weights(p_rows, p_so_phieu, p_phieu_moi_nhat)` | INVOKER | — | có | Admin lưu trọng số trong một giao dịch: đúng bộ `giu_lai`, tổng 1 ± 0,001, từ chối nếu phiếu AHP đã đổi; xóa trọng số của tiêu chí không còn giữ |
| `delphi_form_submit(p_khoa, p_rows, p_thu)` | DEFINER | có (cần khóa kênh) | có (cần khóa kênh) | Một phiếu vòng 1 đủ tiêu chí của một chuyên gia đang bật; từ chối khi vòng 1 đã đóng; `p_thu` thì ghi rồi hoàn tác |
| `delphi_kenh_trang_thai(p_khoa)` | DEFINER | có (cần khóa kênh) | có (cần khóa kênh) | Giai đoạn, danh mục tiêu chí, chuyên gia đang bật (mã, mã bí mật, đã nộp); không trả họ tên hay điểm |
| `delphi_admin_links()` | DEFINER | — | có | Admin lấy link/token; **tự kiểm `role = 'admin'`**, nếu không thì lỗi "Chỉ admin" |
| `get_reports_hcdc(start_date, end_date)` | INVOKER (SPEC-029) | có | có | Trả `view_report_results` theo khoảng ngày; RLS áp dụng nên người dùng thường chỉ thấy đơn vị mình |
| `plan_assign_wards(in_lat[], in_lng[])` | INVOKER | — | có | Module 6: gán phường; **tự kiểm admin**; ≤ 1000 điểm; trả `ma_xa` 8 chữ số + phương pháp |
| `plan_enrich_points(in_lat[], in_lng[], in_year)` | INVOKER | — | có | Module 6: làm giàu HQ01, HQ02, KN08, DBP01, DBP02; **tự kiểm admin**; ≤ 1000 điểm; năm 2026–2100; UTM 48N |
| `get_optimized_sampling_points_v5(in_wards, in_quota, in_epi_weight)`, `get_optimized_sampling_points()` | INVOKER | có | có | **Legacy** "Tối ưu vị trí" (điểm ngẫu nhiên, không dùng R) |
| `refresh_risk_views()` | INVOKER | — | — | Làm mới `private.mv_risk_hexagons`; chỉ `service_role` (SPEC-029) |
| `get_deep_epidemic_correlation`, `create_hcm_hex_grid`, `sync_epi_geom`, `find_candidate_labs`, `match_knowledge` | INVOKER | có | có | Phân tích dịch tễ, lưới, làm mới view, chatbot (tìm vector) |
| `handle_new_user()` | DEFINER, trigger | — | — | Tạo `profiles` mặc định `tyt` khi có người dùng mới |
| `rls_auto_enable()` | DEFINER, event trigger | — | — | Tự bật RLS cho bảng `public` mới (an toàn mặc định) |

Ghi chú: danh sách chỉ nêu hàm nghiệp vụ; các hàm PostGIS cũng nằm trong `public` và không được liệt kê; `vector`, `unaccent` nằm trong `extensions` (SPEC-029). Các hàm `INVOKER` gọi được bởi `anon`/`authenticated` vẫn **bị RLS** chi phối ở tầng bảng. Cột "anon/authenticated" là quyền `EXECUTE` đo bằng `has_function_privilege`.

## 5. Quy tắc khi thay đổi lược đồ/RLS

1. Spec trước (`specs/TEMPLATE.md`), mục "Dữ liệu và RLS" phải liệt kê bảng/chính sách thêm/sửa/xóa và ma trận quyền mới.
2. Migration idempotent, bảng mới bật RLS; test SQL trong giao dịch `ROLLBACK` kiểm 3 nhóm (anon, thường, admin) và giới hạn đầu vào.
3. Sau khi áp, cập nhật chính tài liệu này (bảng, ma trận, RPC) trong cùng đợt và chạy lại các truy vấn đo ở mục 7.

## 6. Quan sát an toàn (không phải bất biến)

- `anon` có `SELECT` trên mọi cột `water_reports` (gồm `diachi`, tọa độ): **chủ đích công khai** theo TT 52/2024/TT-BYT (xác nhận của chủ đề tài), không đề xuất thay đổi.
- Hàm `DEFINER` mà `anon` gọi được (`ahp_*`, `delphi_*`, `research_points_sync`, `research_toado_nhan`) bỏ qua RLS; đúng vai trò của chúng chỉ khi **kiểm mã bí mật/giới hạn đầu ra bên trong hàm**. Thêm hàm `DEFINER` mới cho `anon` cần spec riêng và test truy cập trái phép.
- Role `authenticated` bị giới hạn thời gian truy vấn khoảng 8 giây (role quản trị CLI thì không): đo thời gian hàm lô lớn bằng đúng role `authenticated`.

## 7. Truy vấn đo lại (chỉ đọc)

```sql
-- bảng chưa bật RLS (chỉ nên còn spatial_ref_sys)
select c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relkind in ('r','p') and not c.relrowsecurity;
-- chính sách hiện có
select tablename, policyname, cmd, roles from pg_policies where schemaname='public' order by 1,2;
-- quyền thực thi RPC nghiệp vụ
select p.proname, p.prosecdef,
       has_function_privilege('anon', p.oid, 'execute') as anon_exec,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_exec
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.proname ~ '^(ahp_|delphi_|plan_|get_|handle_|rls_)';
```
Chạy bằng `supabase db query --linked -f <tệp>`.

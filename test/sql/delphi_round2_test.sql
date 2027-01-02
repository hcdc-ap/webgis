-- Kiểm thử đầu-cuối delphi_round2 bằng dữ liệu TỔNG HỢP trong 1 giao dịch rồi ROLLBACK (không để lại gì).
-- Chạy:  bash test/sql/run_delphi_round2_test.sh
create temp table _t(name text, ok boolean);
create or replace function pg_temp.expect_err(sql_text text, must_contain text) returns boolean language plpgsql as $f$
begin
  begin execute sql_text; exception when others then return position(must_contain in sqlerrm) > 0 or must_contain = ''; end;
  return false;
end $f$;

-- dữ liệu: CG01, CG02 active; CG03 inactive; CG04 active nhưng chưa có vòng 1. Tiêu chí KN03, KN04 ở 'vong_sau'.
update delphi_experts set active = (ma_chuyen_gia in ('CG01','CG02','CG04'));
insert into delphi_expert_tokens (ma_chuyen_gia, token) values
  ('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'),('CG02','bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'),
  ('CG03','cccccccccccccccccccccccccccccccc'),('CG04','dddddddddddddddddddddddddddddddd')
  on conflict (ma_chuyen_gia) do update set token = excluded.token;
delete from delphi_responses;
insert into delphi_responses (ma_chuyen_gia, vong, ma_tieu_chi, ten_tieu_chi, nhom, can_thiet, phu_hop, kha_thi, kha_nang_do)
  select v.e, 1, c.ma_tieu_chi, c.ten_tieu_chi, c.nhom, v.s, 3, 3, 3
  from delphi_criteria c, (values ('CG01', 2), ('CG02', 4), ('CG03', 5)) v(e, s);
update delphi_criteria set trang_thai = case when ma_tieu_chi in ('KN03','KN04') then 'vong_sau' else 'giu_lai' end;

do $$
declare ctx jsonb; r jsonb; n int;
  ans_ok jsonb := '[{"ma_tieu_chi":"KN03","can_thiet":4.0,"phu_hop":3,"kha_thi":3,"kha_nang_do":3},{"ma_tieu_chi":"KN04","can_thiet":5,"phu_hop":1,"kha_thi":2,"kha_nang_do":3}]';
begin
  -- 1. xác thực: sai bí mật / sai mã / inactive / thiếu bí mật đều cùng 1 thông báo
  assert pg_temp.expect_err($q$select delphi_r2_context('CG01','xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx')$q$, 'Liên kết không hợp lệ'), 'sai bí mật';
  assert pg_temp.expect_err($q$select delphi_r2_context('CG99','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')$q$, 'Liên kết không hợp lệ'), 'mã lạ';
  assert pg_temp.expect_err($q$select delphi_r2_context('CG03','cccccccccccccccccccccccccccccccc')$q$, 'Liên kết không hợp lệ'), 'inactive';
  assert pg_temp.expect_err($q$select delphi_r2_context('CG01', null)$q$, 'Liên kết không hợp lệ'), 'null';
  assert pg_temp.expect_err($q$select delphi_r2_context('CG01','CG01')$q$, 'Liên kết không hợp lệ'), 'dùng mã làm bí mật';
  -- 2. context đúng: 2 tiêu chí, thống kê vòng 1 từ 3 chuyên gia (2,4,5): mqi=3.667, mdqi=4, qqi=(4.5-3)/2=0.75; v1 là của CHÍNH CG01 (2)
  ctx := delphi_r2_context(' cg01 ', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
  assert jsonb_array_length(ctx->'criteria') = 2, 'số tiêu chí vòng 2';
  assert (ctx->'criteria'->0->'stats1'->>'n')::int = 3, 'n';
  assert abs((ctx->'criteria'->0->'stats1'->>'mqi')::numeric - 3.667) < 0.001, 'mqi';
  assert (ctx->'criteria'->0->'stats1'->>'mdqi')::numeric = 4, 'mdqi';
  assert abs((ctx->'criteria'->0->'stats1'->>'qqi')::numeric - 0.75) < 0.001, 'qqi';
  assert ctx->'criteria'->0->'stats1'->'phu_hop' ?& array['mqi', 'mdqi', 'qqi'] and ctx->'criteria'->0->'stats1'->'kha_thi' ?& array['mqi', 'mdqi', 'qqi'], 'SPEC-036: đủ ba phương diện';
  assert (ctx->'criteria'->0->'stats1'->'phu_hop'->>'mqi')::numeric = (select round(avg(phu_hop), 3) from delphi_responses where vong = 1 and ma_tieu_chi = ctx->'criteria'->0->>'ma_tieu_chi'), 'mqi phù hợp';
  assert (ctx->'criteria'->0->'v1'->>'can_thiet')::int = 2, 'v1 của chính CG01';
  assert ctx->'criteria'->0->'v2' = 'null'::jsonb, 'chưa nộp vòng 2';
  assert position('CG02' in ctx::text) = 0, 'không lộ mã chuyên gia khác';
  -- 3. nộp sai
  assert pg_temp.expect_err($q$select delphi_r2_submit('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','[{"ma_tieu_chi":"KN03","can_thiet":4,"phu_hop":3,"kha_thi":3,"kha_nang_do":3}]')$q$, 'đúng 2 tiêu chí'), 'thiếu tiêu chí';
  assert pg_temp.expect_err($q$select delphi_r2_submit('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','[{"ma_tieu_chi":"KN03","can_thiet":4,"phu_hop":3,"kha_thi":3,"kha_nang_do":3},{"ma_tieu_chi":"KN03","can_thiet":4,"phu_hop":3,"kha_thi":3,"kha_nang_do":3}]')$q$, 'đúng 2 tiêu chí'), 'trùng tiêu chí';
  assert pg_temp.expect_err($q$select delphi_r2_submit('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','[{"ma_tieu_chi":"KN03","can_thiet":4,"phu_hop":3,"kha_thi":3,"kha_nang_do":3},{"ma_tieu_chi":"KN01","can_thiet":4,"phu_hop":3,"kha_thi":3,"kha_nang_do":3}]')$q$, 'đúng 2 tiêu chí'), 'tiêu chí không thuộc vòng 2';
  assert pg_temp.expect_err($q$select delphi_r2_submit('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','[{"ma_tieu_chi":"KN03","can_thiet":6,"phu_hop":3,"kha_thi":3,"kha_nang_do":3},{"ma_tieu_chi":"KN04","can_thiet":4,"phu_hop":3,"kha_thi":3,"kha_nang_do":3}]')$q$, 'số nguyên 1-5'), 'điểm 6';
  assert pg_temp.expect_err($q$select delphi_r2_submit('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','[{"ma_tieu_chi":"KN03","can_thiet":3.5,"phu_hop":3,"kha_thi":3,"kha_nang_do":3},{"ma_tieu_chi":"KN04","can_thiet":4,"phu_hop":3,"kha_thi":3,"kha_nang_do":3}]')$q$, 'số nguyên 1-5'), 'điểm lẻ';
  assert pg_temp.expect_err($q$select delphi_r2_submit('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','[{"ma_tieu_chi":"KN03","can_thiet":"4","phu_hop":3,"kha_thi":3,"kha_nang_do":3},{"ma_tieu_chi":"KN04","can_thiet":4,"phu_hop":3,"kha_thi":3,"kha_nang_do":3}]')$q$, 'không hợp lệ'), 'điểm dạng chuỗi';
  assert pg_temp.expect_err($q$select delphi_r2_submit('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','[{"ma_tieu_chi":"KN03","can_thiet":4,"kha_thi":3,"kha_nang_do":3},{"ma_tieu_chi":"KN04","can_thiet":4,"phu_hop":3,"kha_thi":3,"kha_nang_do":3}]')$q$, 'không hợp lệ'), 'thiếu hẳn khóa phu_hop';
  assert pg_temp.expect_err($q$select delphi_r2_submit('CG04','dddddddddddddddddddddddddddddddd','[{"ma_tieu_chi":"KN03","can_thiet":4,"phu_hop":3,"kha_thi":3,"kha_nang_do":3},{"ma_tieu_chi":"KN04","can_thiet":4,"phu_hop":3,"kha_thi":3,"kha_nang_do":3}]')$q$, 'Thiếu điểm vòng 1'), 'chưa có vòng 1';
  assert pg_temp.expect_err($q$select delphi_r2_submit('CG01','zzzzzzzzzzzzzzzzzzzzzzzzzzzzzzzz','[]')$q$, 'Liên kết không hợp lệ'), 'nộp sai bí mật';
  assert (select count(*) from delphi_responses where vong = 2) = 0, 'nộp lỗi không ghi gì';
  -- 4. nộp đúng (4.0 được chấp nhận) rồi nộp lại = ghi đè, không nhân đôi
  r := delphi_r2_submit('CG01', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', ans_ok);
  assert (r->>'n')::int = 2, 'ghi 2 dòng';
  r := delphi_r2_submit('CG01', 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', '[{"ma_tieu_chi":"KN03","can_thiet":4,"phu_hop":3,"kha_thi":3,"kha_nang_do":3},{"ma_tieu_chi":"KN04","can_thiet":3,"phu_hop":1,"kha_thi":2,"kha_nang_do":3}]'::jsonb);
  assert (select count(*) from delphi_responses where vong = 2 and ma_chuyen_gia = 'CG01') = 2, 'ghi đè không nhân đôi';
  assert (select can_thiet from delphi_responses where vong = 2 and ma_chuyen_gia = 'CG01' and ma_tieu_chi = 'KN04') = 3, 'đã ghi đè';
  assert (select can_thiet from delphi_responses where vong = 1 and ma_chuyen_gia = 'CG01' and ma_tieu_chi = 'KN04') = 2, 'vòng 1 không bị đổi';
  -- 5. sau khi admin chốt KN04 -> không còn nộp được tập cũ
  update delphi_criteria set trang_thai = 'giu_lai' where ma_tieu_chi = 'KN04';
  assert pg_temp.expect_err(format($q$select delphi_r2_submit('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','%s')$q$, ans_ok), 'đúng 1 tiêu chí'), 'tập tiêu chí đã đổi';
  update delphi_criteria set trang_thai = 'giu_lai';
  assert pg_temp.expect_err(format($q$select delphi_r2_submit('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa','%s')$q$, ans_ok), 'không có tiêu chí nào'), 'hết vòng 2';
end $$;

-- 6. quyền theo vai trò
set local role anon;
do $$ begin
  assert (select jsonb_array_length(delphi_r2_context('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')->'criteria')) = 0, 'anon gọi được context';
  assert pg_temp.expect_err($q$select * from delphi_expert_tokens$q$, 'permission denied'), 'anon KHÔNG đọc được bảng token';
  assert pg_temp.expect_err($q$select * from delphi_admin_links()$q$, 'permission denied'), 'anon KHÔNG gọi được delphi_admin_links';
  assert pg_temp.expect_err($q$select _delphi_auth('CG01','aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa')$q$, 'permission denied'), 'anon KHÔNG gọi được hàm nội bộ';
  assert (select count(*) from delphi_responses) = 0, 'anon thấy 0 dòng delphi_responses (RLS)';
  assert pg_temp.expect_err($q$insert into delphi_responses (ma_chuyen_gia, vong, ma_tieu_chi, nhom, can_thiet) values ('CG01', 2, 'KN03', 'KN', 3)$q$, ''), 'anon KHÔNG ghi trực tiếp delphi_responses';
end $$;
reset role;
set local role authenticated;
do $$ begin
  assert pg_temp.expect_err($q$select * from delphi_admin_links()$q$, 'Chỉ admin'), 'người không phải admin bị chặn';
  assert pg_temp.expect_err($q$select * from delphi_expert_tokens$q$, 'permission denied'), 'authenticated KHÔNG đọc được token';
  declare n int;
  begin
    update delphi_experts set active = true where ma_chuyen_gia = 'CG03'; get diagnostics n = row_count;
    assert n = 0, 'người không phải admin KHÔNG bật được chuyên gia (RLS)';
  end;
end $$;
reset role;
select 'DELPHI_ROUND2_TEST_ALL_OK' as ket_qua;

// Kiểm thử phần chuyển đổi thuần của tools/appscript_point_attributes.gs với tiêu đề thật của sheet VITRILAYMAU2025
const assert = require('assert'); const A = require('../tools/appscript_point_attributes.gs');
const H = ['TT','Mã điểm HCDC','Vĩ độ (lat)','Kinh độ (lng)','Khu vực ','CSCCN/ Phường/ Xã','Địa chỉ lấy mẫu','Loại mẫu','Vị trí mạng lưới \n(Đầu / Giữa / Cuối)','Áp lực nước yếu (Không/Có)','Lấy qua bể chứa trung gian (Không/ Có)','Nguồn nước cấp \n(Nước mặt / Nước giếng)','Tuổi ống (Năm)','Vật liệu ống','Thời gian lưu nước \n(Water age - Giờ)','Ghi chú \n(Gần nguồn ô nhiễm/Khiếu nại)'];
const row = (o) => [1,'X',o.lat,o.lng,'KHUVUC1','nmnsongray','địa chỉ','Nước máy',o.vt??'Giữa',o.ap??'Không',o.be??'Không',o.ng??'Nước mặt',o.tuoi??13,'HDPE',o.w??'',o.note??''];
const rows = [H,
  row({ lat: 10.65344, lng: 107.03788 }),
  row({ lat: '10,82310', lng: '106,62966', vt: 'Cuối', ap: 'Có', be: 'Có', ng: 'Nước giếng', note: 'Gần nguồn ô nhiễm', w: '12,5' }),
  row({ lat: 10.8, lng: 106.7, note: 'Khiếu nại' }),
  row({ lat: 10.8, lng: 106.7 }),                       // trùng điểm
  row({ lat: 10.9, lng: 106.8, note: 'Không có ô nhiễm' }), // phủ định -> null
  row({ lat: 10.91, lng: 106.81, vt: 'Đầu', ap: 'Yếu' }),   // giá trị lạ -> cảnh báo
  row({ lat: 106.8, lng: 10.9 }),                       // nhầm lat/lng -> cảnh báo vùng
  row({ lat: '', lng: '' , vt: 'x'}),                    // thiếu tọa độ -> bỏ qua
  [], ];
const { records: R, warnings: W } = A.convertRows(rows);
const by = (c) => R.find((r) => r.point_code === c);
assert.strictEqual(R.length, 6, 'số điểm: 6 (bỏ trùng, bỏ thiếu tọa độ, bỏ dòng trống)');
const a = by('10.65344_107.03788'); assert.strictEqual(a.vi_tri_mang, 'Giữa'); assert.strictEqual(a.ap_luc_yeu, false); assert.strictEqual(a.nguon_gieng, false);
assert.ok(!('gan_o_nhiem' in a), 'KN08 do PostGIS tính, không lấy từ sheet'); assert.strictEqual(a.co_khieu_nai, null); assert.strictEqual(a.water_age_gio, null);
const b = by('10.82310_106.62966'); assert.strictEqual(b.vi_tri_mang, 'Cuối'); assert.strictEqual(b.ap_luc_yeu, true); assert.strictEqual(b.qua_be_chua, true); assert.strictEqual(b.nguon_gieng, true);
assert.strictEqual(b.co_khieu_nai, null); assert.strictEqual(b.water_age_gio, 12.5, 'dấu phẩy thập phân');
assert.strictEqual(by('10.80000_106.70000').co_khieu_nai, true);
assert.strictEqual(by('10.90000_106.80000').co_khieu_nai, null);
assert.strictEqual(by('10.91000_106.81000').vi_tri_mang, 'Đầu'); assert.strictEqual(by('10.91000_106.81000').ap_luc_yeu, null);
assert.deepStrictEqual(Object.keys(a), A.PUSH_COLS, 'chỉ các cột được phép ghi (không có ma_xa/HQ/DBP)');
['ma_xa','do_tin_cay_toa_do','mat_do_dan_cu','vung_mu','khoang_cach_diem','diem_bat_loi'].forEach((c) => assert.ok(!(c in a), c));
const has = (re) => W.some((w) => re.test(w));
assert.ok(has(/trùng điểm 10\.80000_106\.70000/)); assert.ok(has(/Áp lực yếu lạ "Yếu"/)); assert.ok(has(/ngoài vùng nghiên cứu/)); assert.ok(has(/thiếu\/sai tọa độ/));
assert.ok(!W.some((w) => /THIẾU CỘT/.test(w)), 'đủ cột với tiêu đề thật');
assert.strictEqual(A._num('1.234,5'), 1234.5); assert.strictEqual(A._num(7), 7); assert.strictEqual(A._num('x'), null);
// payload: ô null không được gửi (không ghi đè KN08/water age đã có); gom theo bộ khóa
const G = A.buildPushGroups(R, '2026-12-12T00:00:00.000Z');
assert.ok(G.every((g) => g.rows.every((r) => r.updated_at === '2026-12-12T00:00:00.000Z')), 'mọi dòng có updated_at');
assert.ok(G.every((g) => g.rows.every((r) => Object.keys(r).join('|') === g.keys.join('|'))), 'cùng bộ khóa trong 1 nhóm');
assert.ok(G.every((g) => g.keys.includes('point_code')));
const sent = G.flatMap((g) => g.rows.map((r) => r)).find((r) => r.point_code === '10.65344_107.03788');
assert.ok(!('water_age_gio' in sent) && !('co_khieu_nai' in sent), 'null không được gửi');
assert.strictEqual(G.reduce((n, g) => n + g.rows.length, 0), R.length);
console.log('appscript_convert_test OK:', R.length, 'điểm,', W.length, 'cảnh báo');

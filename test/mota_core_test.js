// SPEC-027: bảng mô tả thực trạng 2026 trên dữ liệu giả. Chạy: node test/mota_core_test.js
const assert = require('assert');
const C = require('../mota-core.js');
const xa = [{ ma: '70101001', ten: 'A' }, { ma: '70101002', ten: 'B' }, { ma: '71101001', ten: 'C' }, { ma: '71701001', ten: 'D' }];
const m = (stt, diem_id, o) => ({ stt, diem_id, loai_hinh: 'dinh_ky', khu_vuc: 'KHUVUC1', loai_mau: 'NMN', vi_tri_mang: null, ma_xa: '70101001', muc: 1, vung_cap_nuoc: 'sawaco', ...o });
const mau = [
  m(1, 'P1'), m(2, 'P1'), m(3, 'P1', { loai_hinh: 'dot_xuat' }),
  // cơ sở Bình Dương cấp nước cho một xã thuộc TP.HCM cũ: hợp lệ, không cảnh báo
  m(4, 'P2', { khu_vuc: 'KHUVUC2', ma_xa: '70101002', loai_mau: 'NTM', vung_cap_nuoc: 'biwase' }),
  m(5, 'P3', { khu_vuc: 'KHUVUC3', ma_xa: '71701001', loai_mau: 'NTM', vi_tri_mang: 'Cuối', vung_cap_nuoc: null, muc: 2 }),
  m(6, 'P4', { ma_xa: '71101001', muc: 3 }),
];
const A = C.moTaA(mau, xa), dong = (b, nhom, ten) => b.find((g) => g.ten.startsWith(nhom)).dong.find((d) => d.ten === ten);
assert.deepStrictEqual(A.so_do, { tong: 6, loai_muc3: 1, chua_xep: 0, hop_le: 5, diem: 3 });
assert.deepStrictEqual(A.so_diem, { tong: 3, dinh_ky: 3, dot_xuat: 1 });
assert.strictEqual(dong(A.b31, 'Loại mẫu', 'Mạng').tong, 1); assert.strictEqual(dong(A.b31, 'Loại mẫu', 'Cuối mạng').tong, 1);
assert.strictEqual(dong(A.b31, 'Đơn vị', 'Vùng BIWASE').tong, 1); assert.strictEqual(dong(A.b31, 'Đơn vị', 'Chưa xác định').tong, 1);
assert(!dong(A.b31, 'Khu vực', 'Chưa xác định'), 'không hiện dòng chưa xác định khi không có');
assert.deepStrictEqual(A.b34.map((d) => [d.tong, d.dinh_ky, d.dot_xuat]), [[2, 2, 1], [0, 1, 0], [1, 0, 0]]);
assert.deepStrictEqual(A.b33.map((d) => d.so_mau), [3, 1, 1, 5]);
assert.deepStrictEqual(A.b35[0].dong.map((d) => [d.so_xa, d.co_diem]), [[2, 2], [1, 0], [1, 1], [4, 3]]);
assert(A.canh_bao.some((c) => /tổng số mẫu là 6, đề cương ghi 462/.test(c)) && !A.canh_bao.some((c) => /P2|Tọa độ/.test(c)));
assert(A.canh_bao.some((c) => /^1 mẫu NTM chưa có vị trí mạng/.test(c)));
assert(C.moTaA([m(1, 'P', { muc: null })], xa).canh_bao.some((c) => /Số tạm: còn 1 điểm/.test(c)));
// Danh mục chủ đề tài giao
const L = { NMN: 'Sau xử lý', 'TCN < 1000 m3': 'Sau xử lý', 'TCN > 1000 m3': 'Sau xử lý', NTM: 'Mạng', NNON: 'Mạng', NMQKC: 'Mạng', 'NMQB-VT': 'Mạng', NCC: 'Bể chứa', 'NCC, HD': 'Bể chứa', 'NCC, ON': 'Bể chứa', NTH: 'Bể chứa', NGHD: 'Giếng khoan', XYZ: 'Chưa xác định' };
Object.keys(L).forEach((k) => assert.strictEqual(C.nhomLoaiMau({ loai_mau: k }), L[k], k));
assert.strictEqual(C.nhomLoaiMau({ loai_mau: 'NNON', vi_tri_mang: 'Cuối' }), 'Mạng', 'chỉ NTM mới tách cuối mạng');
// Phần B
const ng = [{ param_code: 'ecoli', limit_min: null, limit_max: 0 }, { param_code: 'ph', limit_min: 6, limit_max: 8.5 }];
const kq = [
  { stt: 1, hl: 'K', vs: 'K', xn: 'Đ', mt: 'Đ', gt: { ecoli: 5, ph: 7 } }, { stt: 2, hl: 'Đ', vs: 'Đ', xn: 'Đ', mt: null, gt: { ecoli: 0 } },
  { stt: 3, hl: null, vs: null, xn: null, mt: null, gt: {} }, { stt: 4, hl: 'K', vs: 'Đ', xn: null, mt: null, gt: { ecoli: 0, ph: 7 } },
  { stt: 5, hl: 'Đ', vs: 'Đ', xn: 'Đ', mt: 'K', gt: { ph: 9 } }, { stt: 6, hl: 'K', vs: 'K', xn: 'K', mt: 'K', gt: { ecoli: 9 } },
];
kq.forEach((k, i) => { k.diem_id = mau[i].diem_id; });
const B = C.moTaB(mau, kq, ng, ['ecoli']), b = (n, t) => { const r = dong(B.b32, n, t).tong; return [r.k, r.n]; };
assert.deepStrictEqual(b('Chung', 'Tất cả mẫu'), [2, 4], 'loại Mức 3 và mẫu chưa kết luận');
assert.deepStrictEqual([b('Nhóm', 'Nhóm A'), b('Nhóm', 'Nhóm B'), b('Nhóm', 'Vi sinh'), b('Nhóm', 'Hóa lý')], [[1, 3], [1, 3], [1, 4], [1, 3]]);
assert.strictEqual(dong(B.b32, 'Chung', 'Tất cả mẫu').tong.chua, 1);
assert.deepStrictEqual([B.diem.tong.k, B.diem.tong.n], [2, 3]);
assert.deepStrictEqual(B.khong_dat_theo_xa, { 70101001: 1, 70101002: 1 });
assert(B.canh_bao.some((c) => /^1 mẫu kết luận không đạt nhưng/.test(c)) && B.canh_bao.some((c) => /^1 mẫu kết luận đạt nhưng/.test(c)));
assert.strictEqual(dong(B.b32, 'Khu vực', 'Bà Rịa – Vũng Tàu (cũ)').dot_xuat.ty_le, null, 'mẫu số 0');
assert.throws(() => C.moTaB(mau, kq.slice(1), ng, ['ecoli']), /vừa thay đổi/);
assert.throws(() => C.moTaB(mau, kq.map((k, i) => (i === 3 ? { ...k, diem_id: 'P9' } : k)), ng, ['ecoli']), /vừa thay đổi/, 'lệch số thứ tự');
assert.throws(() => C.moTaB(mau, kq, ng, null), /nhóm A/);
// giá trị không đọc được: chưa xác định, không coi là đạt (INV-07)
const B2 = C.moTaB([mau[0]], [{ stt: 1, diem_id: 'P1', hl: 'Đ', gt: { ecoli: 0, ph: 'mờ' } }], ng, ['ecoli', 'ph']);
assert.strictEqual(dong(B2.b32, 'Nhóm', 'Nhóm A').tong.n, 0); assert(B2.canh_bao.some((c) => /^1 giá trị/.test(c)));
// Wilson: ví dụ 15/50 -> 0,1910 đến 0,4375
assert.deepStrictEqual(C.wilson(15, 50).map((v) => +v.toFixed(4)), [0.191, 0.4375]); assert.deepStrictEqual(C.wilson(0, 0), [null, null]);
// SPEC-036 (5.3): mẫu K/Đ lệch với từng thông số
{
  const ng = [{ param_code: 'ecoli', limit_min: null, limit_max: 0 }, { param_code: 'ph', limit_min: 6, limit_max: 8.5 }], m = (stt, hl_goc, gt, x) => ({ stt, diem_id: 'P' + stt, hl_goc, hl: hl_goc, da_ra: false, gt, ...x });
  const ds = C.doiChieuKetLuan([m(1, 'K', { ecoli: '0', ph: '7' }), m(2, 'Đ', { ecoli: '3', ph: '9' }), m(3, null, { ph: '5' }), m(4, 'Đ', { ecoli: 'KPH', ph: '7,1' }), m(5, 'K', { ecoli: '<1', ph: '9' }), m(6, null, { ph: '7' }), m(7, 'Đ', { ecoli: '2' }, { hl: 'K', da_ra: true })], ng);
  assert.deepStrictEqual(ds.map((x) => [x.stt, x.theo_thong_so, x.ngoai.map((t) => t.ma).join(), x.da_ra]), [[1, 'Đ', '', false], [2, 'K', 'ecoli,ph', false], [3, 'K', 'ph', false], [7, 'K', 'ecoli', true]]);
}
console.log('mota_core_test: đạt');

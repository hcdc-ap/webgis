// =====================================================================
// KIỂM THỬ planner-core.js — MODULE 6 (dữ liệu TỔNG HỢP, KHÔNG gọi DB/Supabase)
// Chạy: node test/planner_core_test.js
// =====================================================================
const assert = require('node:assert');
const ScoringCore = require('../scoring-core.js');
const P = require('../planner-core.js');
const zones = require('./fixtures/ward_zone.json');

let pass = 0, fail = 0;
function t(name, fn) {
  try { fn(); pass++; console.log('  ✓ ' + name); }
  catch (e) { fail++; console.log('  ✗ ' + name + '\n      ' + String(e.message).split('\n')[0]); }
}

// ---------- dữ liệu tổng hợp ----------
function pt(code, lat, lng, unit, pos, R, extra) {
  return Object.assign({ point_code: code, lat, lng, unit_code: unit, vi_tri_mang: pos, R,
    do_tin_cay_toa_do: 'goc', khong_dat_nam_truoc: 0 }, extra || {});
}
// lưới ô ~1.1 km (0.01°): đủ xa nhau với d_min 500 m
function grid(unit, n0, rows, cols, rFn, posFn, step) {
  step = step || 0.01;
  const out = [];
  for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
    const k = out.length;
    out.push(pt(unit + '_' + String(k).padStart(3, '0'), 10.7 + i * step + n0 * 0.1, 106.6 + j * step, unit, posFn(k), rFn(k)));
  }
  return out;
}
const POS = ['Đầu', 'Giữa', 'Cuối'];
const QUOTA = [
  { unit_code: 'U1', tong_mau_dinh_muc: 6, min_dau: 1, min_giua: 1, min_cuoi: 1 },
  { unit_code: 'U2', tong_mau_dinh_muc: 4, min_dau: 1, min_giua: 0, min_cuoi: 1 },
];
function pool() {
  return grid('U1', 0, 4, 5, (k) => 0.05 + ((k * 37) % 20) / 25, (k) => POS[k % 3])
    .concat(grid('U2', 1, 3, 4, (k) => 0.1 + ((k * 53) % 12) / 15, (k) => POS[k % 3]));
}
function shuffled(arr, seed) {
  const a = arr.slice(); let s = seed;
  for (let i = a.length - 1; i > 0; i--) { s = (s * 1103515245 + 12345) & 0x7fffffff; const j = s % (i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}
const sumR = (arr) => arr.reduce((s, p) => s + p.R, 0);

// ---------- 1. Ánh xạ vùng cấp nước ----------
console.log('1. Ánh xạ vùng cấp nước (fixture sinh từ water-supply-zones.ts)');
t('168 phường, 22 vùng, mã 8 chữ số', () => {
  assert.strictEqual(Object.keys(zones.primary).length, 168);
  assert.strictEqual(zones.units.length, 22);
  Object.keys(zones.primary).forEach((w) => assert.match(w, /^\d{8}$/));
});
t('mọi vùng chính/phối hợp thuộc danh sách vùng; phối hợp khác chính', () => {
  const known = new Set(zones.units);
  Object.entries(zones.primary).forEach(([w, u]) => assert.ok(known.has(u), w));
  Object.entries(zones.secondary).forEach(([w, us]) => us.forEach((u) => {
    assert.ok(known.has(u), w); assert.notStrictEqual(u, zones.primary[w], w);
  }));
});
t('mỗi vùng có ít nhất 1 phường chính', () => {
  const used = new Set(Object.values(zones.primary));
  zones.units.forEach((u) => assert.ok(used.has(u), u));
});
t('phối hợp chỉ ở phường có vùng chính', () => {
  Object.keys(zones.secondary).forEach((w) => assert.ok(zones.primary[w], w));
});

// ---------- 2. assignUnit ----------
console.log('2. Gán đơn vị');
const wMap = { primary: { '70101063': 'A', '70105069': 'B' }, secondary: { '70105069': ['A'] } };
t('vùng chính + chuẩn hóa mã thiếu số 0', () => {
  assert.deepStrictEqual(P.assignUnit('70101063', wMap).unit_code, 'A');
  assert.strictEqual(P.assignUnit('1', { primary: { '00000001': 'Z' } }).unit_code, 'Z');
  assert.strictEqual(P.assignUnit(1, { primary: { '00000001': 'Z' } }).unit_code, 'Z');
});
t('giáp ranh có cờ; chuyển sang vùng phối hợp; vùng lạ bị bỏ qua', () => {
  const a = P.assignUnit('70105069', wMap);
  assert.strictEqual(a.unit_code, 'B'); assert.ok(a.canh_bao.includes('giap_ranh'));
  const b = P.assignUnit('70105069', wMap, { usePhoiHop: 'A' });
  assert.strictEqual(b.unit_code, 'A'); assert.strictEqual(b.unit_nguon, 'phoi_hop');
  assert.strictEqual(P.assignUnit('70105069', wMap, { usePhoiHop: 'X' }).unit_code, 'B');
});
t('tọa độ cấp phường/xã cảnh báo; thiếu phường => không đơn vị', () => {
  assert.ok(P.assignUnit('70101063', wMap, { doTinCay: 'thap' }).canh_bao.includes('toa_do_phuong_xa'));
  assert.strictEqual(P.assignUnit(null, wMap).unit_code, null);
});

// ---------- 3. Chấm R dùng ScoringCore, normParams cố định ----------
console.log('3. Tương thích ScoringCore');
const W = [{ ma_tieu_chi: 'KN02', w_toan_cuc: 0.6 }, { ma_tieu_chi: 'KN03', w_toan_cuc: 0.4 }];
const NP = { KN03: { min: 0, max: 48, n: 100 } };
t('R khớp ScoringCore và không đổi theo tập điểm', () => {
  const a = { point_code: 'a', ap_luc_yeu: true, water_age_gio: 24 };
  const direct = ScoringCore.computeRiskScoreForPoint(a, W, NP, { minCoverage: 0.5 }).R;
  const s1 = P.scorePoints([a], W, NP, 0.5)[0].R;
  const s2 = P.scorePoints([a, { point_code: 'b', ap_luc_yeu: false, water_age_gio: 400 }], W, NP, 0.5)[0].R;
  assert.strictEqual(s1, direct); assert.strictEqual(s2, direct);
  assert.ok(Math.abs(direct - (0.6 * 1 + 0.4 * 0.5)) < 1e-12);
});
t('độ phủ dưới ngưỡng => R null; giá trị ngoài min-max bị chặn [0,1]', () => {
  assert.strictEqual(P.scorePoints([{ point_code: 'c', ap_luc_yeu: null, water_age_gio: 10 }], W, NP, 0.7)[0].R, null);
  const hi = P.scorePoints([{ point_code: 'd', ap_luc_yeu: false, water_age_gio: 999 }], W, NP, 0.5)[0].R;
  assert.ok(Math.abs(hi - 0.4) < 1e-12);
});

// ---------- 4. Phân loại đầu/giữa/cuối ----------
console.log('4. Phân loại vị trí mạng');
const ST = { U1: [{ lat: 10.7, lng: 106.6 }] };
function ring(unit, n) { return Array.from({ length: n }, (_, k) => pt(unit + k, 10.7 + k * 0.01, 106.6, unit, null, 0.5)); }
t('tam phân theo khoảng cách; nhãn nguồn', () => {
  const out = P.classifyPositions(ring('U1', 9), ST);
  assert.deepStrictEqual(out.map((p) => p.vi_tri_mang).slice(0, 3), ['Đầu', 'Đầu', 'Đầu']);
  assert.strictEqual(out[8].vi_tri_mang, 'Cuối');
  out.forEach((p) => assert.strictEqual(p.vi_tri_nguon, 'tam_phan_loai_khoang_cach'));
  assert.ok(out.some((p) => p.vi_tri_mang === 'Giữa'));
});
t('đã khai báo thì giữ nguyên; dưới 6 điểm hoặc không có trạm => null', () => {
  const d = [pt('x', 10.9, 106.6, 'U1', 'Đầu', 0.5)].concat(ring('U1', 8));
  assert.strictEqual(P.classifyPositions(d, ST)[0].vi_tri_mang, 'Đầu');
  assert.strictEqual(P.classifyPositions(d, ST)[0].vi_tri_nguon, 'khai_bao');
  assert.strictEqual(P.classifyPositions(ring('U1', 5), ST)[0].vi_tri_mang, null);
  assert.strictEqual(P.classifyPositions(ring('U2', 9), ST)[0].vi_tri_mang, null);
});
t('nhiều điểm cùng khoảng cách vẫn phân loại xác định', () => {
  const same = Array.from({ length: 8 }, (_, k) => pt('s' + k, 10.8, 106.6 + k * 1e-9, 'U1', null, 0.5));
  const a = P.classifyPositions(same, ST).map((p) => p.vi_tri_mang);
  const b = P.classifyPositions(same.slice().reverse(), ST).reverse().map((p) => p.vi_tri_mang);
  assert.deepStrictEqual(a, b);
});

// ---------- 4b. Kế thừa thuộc tính từ bộ nền ----------
console.log('4b. Kế thừa thuộc tính bộ nền (dung sai, valid_year)');
const M = 1 / 111320; // ~1 m theo vĩ độ
const BASE = [
  { point_code: 'B1', lat: 10.7, lng: 106.6, vi_tri_mang: 'Cuối', qua_be_chua: true, ap_luc_yeu: false, water_age_gio: 30, co_khieu_nai: true, tuoi_ong_nam: 10 },
  { point_code: 'B2', lat: 10.8, lng: 106.6, vi_tri_mang: 'Giữa', qua_be_chua: false },
];
const newPt = (code, dLatM, extra) => Object.assign({ point_code: code, lat: 10.7 + dLatM * M, lng: 106.6, do_tin_cay_toa_do: 'goc' }, extra || {});
t('trong dung sai: kế thừa trường ổn định, ghi nguồn; ngoài dung sai: không', () => {
  const v = P.buildBaselineVersions(BASE, []);
  const [a, b] = P.inheritAttributes([newPt('n1', 25), newPt('n2', 80)], v, 2027);
  assert.strictEqual(a.vi_tri_mang, 'Cuối'); assert.strictEqual(a.qua_be_chua, true);
  assert.strictEqual(a.vi_tri_nguon, 'ke_thua');
  assert.strictEqual(a.ke_thua.tu, 'B1'); assert.ok(a.ke_thua.cach_m > 24 && a.ke_thua.cach_m < 26);
  assert.strictEqual(b.ke_thua, null); assert.strictEqual(b.vi_tri_mang, undefined);
});
t('không kế thừa trường đổi theo thời gian (water_age, khiếu nại, tuổi ống)', () => {
  const a = P.inheritAttributes([newPt('n1', 5)], P.buildBaselineVersions(BASE, []), 2027)[0];
  ['water_age_gio', 'co_khieu_nai', 'tuoi_ong_nam'].forEach((f) => assert.strictEqual(a[f], undefined, f));
});
t('giá trị người dùng đã nhập luôn thắng, kể cả false', () => {
  const a = P.inheritAttributes([newPt('n1', 5, { vi_tri_mang: 'Đầu', qua_be_chua: false })], P.buildBaselineVersions(BASE, []), 2027)[0];
  assert.strictEqual(a.vi_tri_mang, 'Đầu'); assert.strictEqual(a.qua_be_chua, false);
  assert.ok(!a.ke_thua.truong.includes('vi_tri_mang') && !a.ke_thua.truong.includes('qua_be_chua'));
});
t('dung sai bị chặn trong [30, 50] m', () => {
  const v = P.buildBaselineVersions(BASE, []);
  assert.ok(P.inheritAttributes([newPt('n', 45)], v, 2027, { toleranceM: 10 })[0].ke_thua === null);   // 10 -> 30
  assert.ok(P.inheritAttributes([newPt('n', 45)], v, 2027, { toleranceM: 500 })[0].ke_thua !== null);  // 500 -> 50
  assert.ok(P.inheritAttributes([newPt('n', 55)], v, 2027, { toleranceM: 500 })[0].ke_thua === null);
});
t('valid_year: dùng bản mới nhất có hiệu lực <= năm kế hoạch; bản cập nhật chỉ ghi đè trường không null', () => {
  const v = P.buildBaselineVersions(BASE, [
    { point_code: 'B1', valid_year: 2027, vi_tri_mang: 'Giữa', qua_be_chua: null },
    { point_code: 'B1', valid_year: 2029, vi_tri_mang: 'Đầu' },
  ]);
  const at = (y) => P.inheritAttributes([newPt('n', 5)], v, y)[0];
  assert.strictEqual(at(2026).vi_tri_mang, 'Cuối'); assert.strictEqual(at(2026).ke_thua.valid_year, 2025);
  assert.strictEqual(at(2027).vi_tri_mang, 'Giữa'); assert.strictEqual(at(2027).qua_be_chua, true); // trường null giữ bản nền
  assert.strictEqual(at(2028).ke_thua.valid_year, 2027);
  assert.strictEqual(at(2029).vi_tri_mang, 'Đầu');
});
t('nhiều điểm nền trong dung sai: chọn gần nhất, xác định, có cảnh báo', () => {
  const b = BASE.concat([{ point_code: 'B0', lat: 10.7 + 30 * M, lng: 106.6, vi_tri_mang: 'Đầu' }]);
  const v = P.buildBaselineVersions(b, []);
  const a = P.inheritAttributes([newPt('n', 10)], v, 2027)[0]; // cách B1 10 m, cách B0 20 m
  assert.strictEqual(a.ke_thua.tu, 'B1'); assert.ok(a.ke_thua.canh_bao.includes('nhieu_diem_nen_trong_dung_sai'));
  const a2 = P.inheritAttributes([newPt('n', 10)], v.slice().reverse(), 2027)[0];
  assert.strictEqual(a2.ke_thua.tu, a.ke_thua.tu);
  const eq = P.inheritAttributes([newPt('m', 15)], P.buildBaselineVersions([
    { point_code: 'Z', lat: 10.7 + 30 * M, lng: 106.6, vi_tri_mang: 'Đầu' }, { point_code: 'A', lat: 10.7, lng: 106.6, vi_tri_mang: 'Cuối' }], []), 2027)[0];
  assert.strictEqual(eq.ke_thua.tu, 'A'); // cách đều => point_code nhỏ hơn
});
t('tọa độ cấp phường/xã hoặc không tìm thấy: không kế thừa', () => {
  const v = P.buildBaselineVersions(BASE, []);
  assert.strictEqual(P.inheritAttributes([newPt('a', 1, { do_tin_cay_toa_do: 'thap' })], v, 2027)[0].ke_thua, null);
  assert.strictEqual(P.inheritAttributes([newPt('a', 1, { do_tin_cay_toa_do: 'khong_tim_thay' })], v, 2027)[0].ke_thua, null);
});
t('bản cập nhật không có điểm nền thì bỏ qua; bản nền không bị sửa', () => {
  const v = P.buildBaselineVersions(BASE, [{ point_code: 'KHONG_CO', valid_year: 2027, vi_tri_mang: 'Đầu' }]);
  assert.strictEqual(v.length, 2); assert.strictEqual(BASE[0].valid_year, undefined);
});
t('kế thừa xong thì phân loại tạm không ghi đè vi_tri_mang đã kế thừa', () => {
  const v = P.buildBaselineVersions(BASE, []);
  const inh = P.inheritAttributes([newPt('n', 5, { unit_code: 'U1' })], v, 2027);
  const out = P.classifyPositions(inh, { U1: [{ lat: 10.7, lng: 106.6 }] }, inh);
  assert.strictEqual(out[0].vi_tri_mang, 'Cuối'); assert.strictEqual(out[0].vi_tri_nguon, 'ke_thua');
});

// ---------- 5. Ngưỡng ----------
console.log('5. Ngưỡng đáp ứng');
t('Youden / Q2 / Q3 và fallback', () => {
  const rs = [0.1, 0.2, 0.3, 0.4, 0.5];
  assert.deepStrictEqual(P.resolveThreshold('youden', rs, 0.37), { value: 0.37, source: 'youden', fallback: false });
  const f = P.resolveThreshold('youden', rs, null);
  assert.strictEqual(f.source, 'q2'); assert.strictEqual(f.fallback, true); assert.ok(Math.abs(f.value - 0.3) < 1e-12);
  assert.ok(Math.abs(P.resolveThreshold('q3', rs, 0.37).value - 0.4) < 1e-12);
  assert.strictEqual(P.resolveThreshold('q2', [], null), null);
});
t('số hoán đổi tối đa mặc định', () => {
  assert.strictEqual(P.defaultMaxSwaps(2), 2); assert.strictEqual(P.defaultMaxSwaps(5), 3);
  assert.strictEqual(P.defaultMaxSwaps(20), 4); assert.strictEqual(P.defaultMaxSwaps(168), 10);
});

// ---------- 6. Chế độ A ----------
console.log('6. Chế độ A – đề xuất');
const D_MIN = 500;
t('đúng N, đúng N_i, đủ đầu-giữa-cuối, thỏa d_min', () => {
  const r = P.proposePlanA(pool(), QUOTA, { dMinM: D_MIN });
  assert.ok(r.ok, JSON.stringify(r.shortfalls));
  assert.strictEqual(r.selected.length, 10);
  assert.strictEqual(r.selected.filter((p) => p.unit_code === 'U1').length, 6);
  const chk = P.checkPlan(r.selected, QUOTA, { dMinM: D_MIN });
  assert.strictEqual(chk.hard, 0, JSON.stringify(chk.violations));
});
t('xác định: xáo trộn đầu vào cho cùng kết quả', () => {
  const base = P.proposePlanA(pool(), QUOTA, { dMinM: D_MIN }).selected.map((p) => p.point_code);
  [1, 2, 3, 4].forEach((s) => {
    const o = P.proposePlanA(shuffled(pool(), s), shuffled(QUOTA, s), { dMinM: D_MIN }).selected.map((p) => p.point_code);
    assert.deepStrictEqual(o, base);
  });
});
t('điểm R null và toạ độ không tìm thấy không bao giờ được chọn', () => {
  const p = pool();
  p[0].R = null; p[1].do_tin_cay_toa_do = 'khong_tim_thay'; p[2].unit_code = null;
  const ids = new Set(P.proposePlanA(p, QUOTA, { dMinM: D_MIN }).selected.map((x) => x.point_code));
  [p[0], p[1], p[2]].forEach((x) => assert.ok(!ids.has(x.point_code)));
});
t('báo thiếu: không có ứng viên Cuối ở U2', () => {
  const p = pool().filter((x) => !(x.unit_code === 'U2' && x.vi_tri_mang === 'Cuối'));
  const r = P.proposePlanA(p, QUOTA, { dMinM: D_MIN });
  assert.ok(!r.ok);
  const s = r.shortfalls.find((x) => x.unit_code === 'U2' && x.vi_tri === 'Cuối');
  assert.ok(s && s.ly_do === 'khong_co_ung_vien' && s.co === 0 && s.can === 1);
});
t('báo thiếu do khoảng cách: ứng viên Cuối quá gần điểm đã chọn', () => {
  const p = [pt('a', 10.7, 106.6, 'U', 'Đầu', 0.9), pt('b', 10.7001, 106.6, 'U', 'Cuối', 0.8)];
  const r = P.proposePlanA(p, [{ unit_code: 'U', tong_mau_dinh_muc: 2, min_dau: 1, min_giua: 0, min_cuoi: 1 }], { dMinM: D_MIN });
  const s = r.shortfalls.find((x) => x.type === 'thieu_vi_tri');
  assert.ok(!r.ok && s && s.ly_do === 'bi_loai_boi_khoang_cach' && s.vi_tri === 'Cuối');
});
t('tọa độ ước lượng cấp phường/xã không bị ép d_min (chỉ cảnh báo)', () => {
  const p = [pt('a', 10.7, 106.6, 'U', 'Đầu', 0.9, { do_tin_cay_toa_do: 'thap' }), pt('b', 10.7001, 106.6, 'U', 'Cuối', 0.8)];
  const q = [{ unit_code: 'U', tong_mau_dinh_muc: 2, min_dau: 0, min_giua: 0, min_cuoi: 0 }];
  assert.ok(P.proposePlanA(p, q, { dMinM: D_MIN }).ok);
  assert.ok(P.checkPlan(p, q, { dMinM: D_MIN }).warnings.some((w) => w.type === 'toa_do_uoc_luong_khong_ep_khoang_cach'));
});
t('λ=0 xếp theo R; λ>0 ưu tiên điểm không đạt năm trước', () => {
  const p = [pt('hi', 10.7, 106.6, 'U', 'Giữa', 0.8), pt('lo', 10.8, 106.6, 'U', 'Giữa', 0.5, { khong_dat_nam_truoc: 1 })];
  const q = [{ unit_code: 'U', tong_mau_dinh_muc: 1, min_dau: 0, min_giua: 0, min_cuoi: 0 }];
  assert.strictEqual(P.proposePlanA(p, q, { dMinM: 0, lambda: 0 }).selected[0].point_code, 'hi');
  assert.strictEqual(P.proposePlanA(p, q, { dMinM: 0, lambda: 0.5 }).selected[0].point_code, 'lo');
});
t('không bắt buộc d_min khi để 0', () => {
  const p = [pt('a', 10.7, 106.6, 'U', 'Giữa', 0.9), pt('b', 10.70001, 106.6, 'U', 'Giữa', 0.8)];
  const q = [{ unit_code: 'U', tong_mau_dinh_muc: 2, min_dau: 0, min_giua: 0, min_cuoi: 0 }];
  assert.strictEqual(P.proposePlanA(p, q, { dMinM: 0 }).selected.length, 2);
});

// ---------- 7. So với vét cạn ----------
console.log('7. Greedy so với tối ưu (bài toán nhỏ)');
function bestExhaustive(cands, n, dMin) {
  let best = -Infinity;
  (function rec(i, chosen) {
    if (chosen.length === n) { best = Math.max(best, sumR(chosen)); return; }
    if (i >= cands.length) return;
    const c = cands[i];
    const ok = chosen.every((q) => P.haversineM(c.lat, c.lng, q.lat, q.lng) >= dMin);
    if (ok) rec(i + 1, chosen.concat([c]));
    rec(i + 1, chosen);
  })(0, []);
  return best;
}
t('không có ràng buộc khoảng cách: greedy = tối ưu', () => {
  const c = grid('U', 0, 3, 4, (k) => ((k * 7) % 11) / 11, () => 'Giữa');
  const q = [{ unit_code: 'U', tong_mau_dinh_muc: 4, min_dau: 0, min_giua: 0, min_cuoi: 0 }];
  assert.ok(Math.abs(sumR(P.proposePlanA(c, q, { dMinM: 0 }).selected) - bestExhaustive(c, 4, 0)) < 1e-12);
});
t('có ràng buộc khoảng cách: không vượt tối ưu, ghi mức chênh', () => {
  const c = grid('U', 0, 3, 4, (k) => ((k * 7) % 11) / 11, () => 'Giữa', 0.0035); // ~390 m giữa ô
  const q = [{ unit_code: 'U', tong_mau_dinh_muc: 3, min_dau: 0, min_giua: 0, min_cuoi: 0 }];
  const g = sumR(P.proposePlanA(c, q, { dMinM: D_MIN }).selected), o = bestExhaustive(c, 3, D_MIN);
  assert.ok(g <= o + 1e-12);
  console.log('      (greedy ' + g.toFixed(3) + ' / tối ưu ' + o.toFixed(3) + ' = ' + (100 * g / o).toFixed(1) + '%)');
});

// ---------- 8. Chế độ B ----------
console.log('8. Chế độ B – đánh giá + hoán đổi');
function planWithViolations() {
  const p = pool();
  const ok = P.proposePlanA(p, QUOTA, { dMinM: D_MIN }).selected;
  // thay 1 điểm U1 bằng điểm U1 gần điểm khác (vi phạm d_min) và 1 điểm U2 bằng điểm R thấp
  const bad = ok.slice();
  const u1 = bad.findIndex((x) => x.unit_code === 'U1' && x.vi_tri_mang === 'Giữa');
  const other = bad.find((x) => x.unit_code === 'U1' && x.point_code !== bad[u1].point_code);
  bad[u1] = pt('near', other.lat + 0.0005, other.lng, 'U1', 'Giữa', 0.2);
  return { ok, bad, p };
}
t('đánh giá: phát hiện vi phạm khoảng cách và điểm dưới ngưỡng', () => {
  const { bad } = planWithViolations();
  const e = P.evaluatePlanB(bad, QUOTA, { dMinM: D_MIN, threshold: 0.5 });
  assert.ok(e.violations.some((v) => v.type === 'khoang_cach'));
  assert.ok(e.warnings.some((w) => w.type === 'duoi_nguong'));
  assert.ok(e.hard > 0 && e.ty_le_dap_ung < 1);
});
t('hoán đổi: giữ nguyên N, không tăng vi phạm cứng, tôn trọng K', () => {
  const { bad, p } = planWithViolations();
  const r = P.proposeSwapsB(bad, p, QUOTA, { dMinM: D_MIN, threshold: 0.5, maxSwaps: 3 });
  assert.strictEqual(r.final.length, bad.length);
  assert.ok(r.swaps.length <= 3);
  assert.ok(r.after.hard <= r.before.hard);
  assert.strictEqual(new Set(r.final.map((x) => x.point_code)).size, r.final.length);
  r.swaps.forEach((s) => assert.ok(s.giam_vi_pham_cung >= 0));
});
t('hoán đổi: sửa được vi phạm khoảng cách khi có ứng viên', () => {
  const { bad, p } = planWithViolations();
  const r = P.proposeSwapsB(bad, p, QUOTA, { dMinM: D_MIN, threshold: 0.5, maxSwaps: 10 });
  assert.ok(r.after.hard < r.before.hard);
  assert.ok(!r.after.violations.some((v) => v.type === 'khoang_cach'));
});
t('kế hoạch đã đạt: không đề xuất đổi', () => {
  const { ok, p } = planWithViolations();
  const r = P.proposeSwapsB(ok, p, QUOTA, { dMinM: D_MIN, threshold: 0, maxSwaps: 5 });
  assert.strictEqual(r.swaps.length, 0);
});
t('không bỏ điểm giữ chỗ bắt buộc cuối cùng nếu không có người thay', () => {
  const plan = [pt('a', 10.7, 106.6, 'U', 'Đầu', 0.1), pt('b', 10.8, 106.6, 'U', 'Giữa', 0.9)];
  const q = [{ unit_code: 'U', tong_mau_dinh_muc: 2, min_dau: 1, min_giua: 0, min_cuoi: 0 }];
  const poolx = [pt('c', 10.9, 106.6, 'U', 'Giữa', 0.99)]; // không có ứng viên Đầu
  const r = P.proposeSwapsB(plan, poolx, q, { dMinM: 0, threshold: 0.5, maxSwaps: 5 });
  assert.ok(r.final.some((x) => x.point_code === 'a'));
  assert.strictEqual(r.after.hard, 0);
});
t('cân bằng định mức giữa đơn vị bằng hoán đổi khác đơn vị', () => {
  const q = [{ unit_code: 'A', tong_mau_dinh_muc: 1, min_dau: 0, min_giua: 0, min_cuoi: 0 },
    { unit_code: 'B', tong_mau_dinh_muc: 1, min_dau: 0, min_giua: 0, min_cuoi: 0 }];
  const plan = [pt('a1', 10.7, 106.6, 'A', 'Giữa', 0.9), pt('a2', 10.8, 106.6, 'A', 'Giữa', 0.8)];
  const poolx = [pt('b1', 10.9, 106.6, 'B', 'Giữa', 0.5)];
  const r = P.proposeSwapsB(plan, poolx, q, { dMinM: 0, threshold: 0.3, maxSwaps: 2 });
  assert.strictEqual(r.after.hard, 0);
  assert.strictEqual(r.swaps[0].cung_don_vi, false);
  assert.strictEqual(r.swaps[0].bo, 'a2');
});
t('báo không khả thi khi hết ứng viên (vi phạm còn lại được liệt kê)', () => {
  const plan = [pt('a', 10.7, 106.6, 'U', 'Giữa', 0.9), pt('b', 10.7001, 106.6, 'U', 'Giữa', 0.8)];
  const q = [{ unit_code: 'U', tong_mau_dinh_muc: 2, min_dau: 0, min_giua: 0, min_cuoi: 0 }];
  const r = P.proposeSwapsB(plan, [], q, { dMinM: D_MIN, threshold: 0.5, maxSwaps: 3 });
  assert.strictEqual(r.swaps.length, 0);
  assert.ok(r.after.violations.some((v) => v.type === 'khoang_cach'));
});
t('xác định: xáo trộn đầu vào cho cùng danh sách hoán đổi', () => {
  const { bad, p } = planWithViolations();
  const a = P.proposeSwapsB(bad, p, QUOTA, { dMinM: D_MIN, threshold: 0.5 }).swaps;
  const b = P.proposeSwapsB(shuffled(bad, 9), shuffled(p, 7), QUOTA, { dMinM: D_MIN, threshold: 0.5 }).swaps;
  assert.deepStrictEqual(a, b);
});
t('đơn vị chưa có định mức: chỉ cảnh báo, không tính vi phạm cứng', () => {
  const c = P.checkPlan([pt('a', 10.7, 106.6, 'ZZ', 'Giữa', 0.5)], [], {});
  assert.strictEqual(c.hard, 0);
  assert.ok(c.warnings.some((w) => w.type === 'chua_cau_hinh_dinh_muc'));
});
t('điểm chưa xác định vị trí mạng: cảnh báo', () => {
  const c = P.checkPlan([pt('a', 10.7, 106.6, 'U', null, 0.5)], [{ unit_code: 'U', tong_mau_dinh_muc: 1, min_dau: 0, min_giua: 0, min_cuoi: 0 }], {});
  assert.ok(c.warnings.some((w) => w.type === 'chua_xac_dinh_vi_tri'));
});

// ---------- 8b. Hồi quy từ review chéo ----------
console.log('8b. Hồi quy (review chéo)');
const MM = 1 / 111320;
t('không bỏ điểm Đầu duy nhất chỉ để hết vi phạm khoảng cách', () => {
  const q = [{ unit_code: 'U', tong_mau_dinh_muc: 3, min_dau: 1, min_giua: 0, min_cuoi: 0 }];
  const plan = [pt('g1', 10.7 - 60 * MM, 106.6, 'U', 'Giữa', 0.9), pt('d', 10.7, 106.6, 'U', 'Đầu', 0.8), pt('g2', 10.7 + 60 * MM, 106.6, 'U', 'Giữa', 0.9)];
  const r = P.proposeSwapsB(plan, [pt('far', 10.9, 106.6, 'U', 'Giữa', 0.7)], q, { dMinM: 100, threshold: 0.5, maxSwaps: 3 });
  assert.ok(r.final.some((x) => x.vi_tri_mang === 'Đầu'));
  assert.ok(r.after.struct <= r.before.struct);
});
t('đổi điểm Giữa đạt ngưỡng lấy ứng viên Cuối khi đơn vị thiếu Cuối', () => {
  const q = [{ unit_code: 'U', tong_mau_dinh_muc: 1, min_dau: 0, min_giua: 0, min_cuoi: 1 }];
  const r = P.proposeSwapsB([pt('a', 10.7, 106.6, 'U', 'Giữa', 0.8)], [pt('c', 10.8, 106.6, 'U', 'Cuối', 0.9)], q, { dMinM: 0, threshold: 0.5, maxSwaps: 3 });
  assert.strictEqual(r.swaps.length, 1); assert.strictEqual(r.after.hard, 0);
});
t('hai điểm cùng thiếu R: phân xử theo point_code, không theo thứ tự nhập', () => {
  const q = [{ unit_code: 'U', tong_mau_dinh_muc: 2, min_dau: 0, min_giua: 0, min_cuoi: 0 }];
  const a = pt('a', 10.8, 106.6, 'U', 'Giữa', null), b = pt('b', 10.7, 106.6, 'U', 'Giữa', null), c = pt('c', 10.9, 106.6, 'U', 'Giữa', 0.9);
  const o = { dMinM: 0, threshold: 0.5, maxSwaps: 1 };
  assert.deepStrictEqual(P.proposeSwapsB([b, a], [c], q, o).swaps.map((s) => s.bo), ['a']);
  assert.deepStrictEqual(P.proposeSwapsB([a, b], [c], q, o).swaps.map((s) => s.bo), ['a']);
});
t('nhập: dòng đầu lỗi không bị coi là tiêu đề; giới hạn tính trên dòng dữ liệu', () => {
  const r = P.parsePlanInput('abc,106.7\n10.7,106.7');
  assert.strictEqual(r.rows.length, 1); assert.strictEqual(r.errors.length, 1); assert.strictEqual(r.errors[0].dong, 1);
  const body = (n) => Array.from({ length: n }, (_, i) => '10.7,' + (106 + i / 1e4)).join('\n');
  assert.strictEqual(P.parsePlanInput(body(1001)).rows.length, 0);              // không tiêu đề: 1001 dòng dữ liệu
  assert.strictEqual(P.parsePlanInput('lat,lng\n' + body(1000)).rows.length, 1000); // có tiêu đề: đủ 1000
  assert.strictEqual(P.parsePlanInput('Vĩ độ,Kinh độ\n10.7,106.7').rows.length, 1);
});

t('không chuyển thiếu hụt từ vị trí này sang vị trí khác (Đầu/Cuối)', () => {
  const q = [{ unit_code: 'U', tong_mau_dinh_muc: 2, min_dau: 1, min_giua: 0, min_cuoi: 1 }];
  const plan = [pt('d', 10.7, 106.6, 'U', 'Đầu', 0.8), pt('g', 10.7 + 30 * MM, 106.6, 'U', 'Giữa', 0.8)];
  const cuoi = pt('c', 10.7 + 30 * MM + 120 * MM, 106.6, 'U', 'Cuối', 0.9); // cách g 120 m, cách d 150 m -> chỉnh: gần d
  cuoi.lat = 10.7 - 90 * MM; // cách d 90 m, cách g 120 m
  const r = P.proposeSwapsB(plan, [cuoi], q, { dMinM: 100, threshold: 0.5, maxSwaps: 3 });
  assert.ok(r.final.some((x) => x.vi_tri_mang === 'Đầu'), 'phải còn điểm Đầu');
  assert.ok(r.after.shortage['U|Đầu'] === undefined);
});
t('điểm chưa gán đơn vị được phép bị thay để sửa định mức', () => {
  const q = [{ unit_code: 'U', tong_mau_dinh_muc: 1, min_dau: 0, min_giua: 0, min_cuoi: 0 }];
  const r = P.proposeSwapsB([pt('x', 10.7, 106.6, null, 'Giữa', 0.8)], [pt('c', 10.8, 106.6, 'U', 'Giữa', 0.6)], q, { dMinM: 0, threshold: 0.5, maxSwaps: 2 });
  assert.strictEqual(r.after.hard, 0); assert.strictEqual(r.swaps.length, 1);
});
t('không có vi phạm cứng thì không đổi sang điểm R thấp hơn dù λ>0', () => {
  const q = [{ unit_code: 'U', tong_mau_dinh_muc: 1, min_dau: 0, min_giua: 0, min_cuoi: 0 }];
  const r = P.proposeSwapsB([pt('p', 10.7, 106.6, 'U', 'Giữa', 0.4)], [pt('c', 10.8, 106.6, 'U', 'Giữa', 0.2, { khong_dat_nam_truoc: 1 })], q, { dMinM: 0, threshold: 0.5, lambda: 0.3, maxSwaps: 2 });
  assert.strictEqual(r.swaps.length, 0);
});
t('nhập: tiêu đề phải khớp chính xác tên cột; "xyz,106.7" ở dòng đầu là lỗi', () => {
  const r = P.parsePlanInput('xyz,106.7\n10.7,106.8');
  assert.strictEqual(r.rows.length, 1); assert.strictEqual(r.errors.length, 1);
  assert.strictEqual(P.parsePlanInput('lat;lng\n10.7;106.8').rows.length, 1);
  assert.strictEqual(P.parsePlanInput('Vĩ độ\tKinh độ\n10.7\t106.8').rows.length, 1);
});

// ---------- 9. Nhập / xuất ----------
console.log('9. Nhập/xuất');
t('parse CSV: tiêu đề, dấu phân cách, vị trí không dấu, làm tròn 5 chữ số', () => {
  const r = P.parsePlanInput('lat,lng,vi_tri_mang\n10.7769,106.7009,dau\n10.78;106.71;Giữa\n10.79\t106.72', null);
  assert.strictEqual(r.errors.length, 0);
  assert.deepStrictEqual(r.rows.map((x) => x.vi_tri_mang), ['Đầu', 'Giữa', null]);
  assert.strictEqual(r.rows[0].point_code, '10.77690_106.70090');
});
t('parse CSV: từ chối tọa độ xấu, ngoài vùng, trùng, vị trí lạ, quá lớn', () => {
  const r = P.parsePlanInput('10.7,106.7\nabc,106\n50,106\n10.7,106.7\n10.8,106.8,xyz');
  assert.strictEqual(r.rows.length, 1);
  assert.strictEqual(r.errors.length, 4);
  const big = Array.from({ length: 1002 }, (_, i) => '10.7,' + (106 + i / 1e4)).join('\n');
  assert.strictEqual(P.parsePlanInput(big).rows.length, 0);
});
t('chống CSV injection', () => {
  ['=1+1', '+cmd', '-2', '@x'].forEach((s) => assert.strictEqual(P.csvSafe(s), "'" + s));
  assert.strictEqual(P.csvSafe('bình thường'), 'bình thường');
  assert.strictEqual(P.csvSafe(null), '');
});

// ---------- SPEC-007: ghép cơ sở v_csccn, bậc công suất ----------
const WARDS = [{ tenXa: 'Phường Linh Xuân', maXa: 70101001 }, { tenXa: 'Phường Giáp Ranh', maXa: 70101002 }, { tenXa: 'Phường Mồ Côi', maXa: 70101003 }, { tenXa: 'Xã Trùng', maXa: 70101004 }, { tenXa: 'xã  trùng', maXa: 70101005 }];
const WMAP = { primary: { '70101001': 'u1', '70101002': 'u1', '70101004': 'u1', '70101005': 'u1' }, secondary: { '70101002': ['u2'] } };
const IDX = P.buildWardNameIndex(WARDS);
const CS = (id, ward, cap, lat, lng) => ({ id, csccn_name: 'Cơ sở ' + id, ward_commune: ward, capacity: cap, lat: lat === undefined ? 10.8 : lat, lng: lng === undefined ? 106.7 : lng });
t('ghép tên: khớp 1 vùng, bỏ khoảng trắng thừa và hoa/thường', () => {
  const r = P.matchStationsToUnits([CS('a', 'Phường Linh Xuân ', 100), CS('b', '  phường   LINH xuân', 100)], IDX, WMAP);
  r.forEach((x) => { assert.strictEqual(x.trang_thai, 'mot_vung'); assert.strictEqual(x.unit_mac_dinh, 'u1'); assert.strictEqual(x.ma_xa, '70101001'); });
});
t('ghép tên: giáp ranh mặc định vùng chính, kèm ứng viên', () => {
  const x = P.matchStationsToUnits([CS('a', 'Phường Giáp Ranh', 100)], IDX, WMAP)[0];
  assert.strictEqual(x.trang_thai, 'giap_ranh'); assert.strictEqual(x.unit_mac_dinh, 'u1'); assert.deepStrictEqual(x.unit_ung_vien, ['u1', 'u2']);
});
t('ghép tên: không khớp / phường không có vùng / tên trùng nhiều phường => ngoài danh mục, không đoán', () => {
  const r = P.matchStationsToUnits([CS('a', 'Xã Bình Cơ', 1), CS('b', 'Phường Mồ Côi', 1), CS('c', 'Xã Trùng', 1), CS('d', null, 1)], IDX, WMAP);
  r.forEach((x) => { assert.strictEqual(x.trang_thai, 'ngoai_danh_muc'); assert.strictEqual(x.unit_mac_dinh, null); assert.deepStrictEqual(x.unit_ung_vien, []); });
});
t('ghép tên: tọa độ rác hoặc thiếu => hop_le=false (ly_do toa_do); công suất rác => null', () => {
  const r = P.matchStationsToUnits([CS('a', 'Phường Linh Xuân', 5, 0, 0), CS('b', 'Phường Linh Xuân', 5, null, 106.7), CS('e', 'Phường Linh Xuân', 5, 5, 106.7), CS('f', 'Phường Linh Xuân', 5, 30, 106.7), CS('g', 'Phường Linh Xuân', 5, 10.8, 120), CS('c', 'Phường Linh Xuân', -3), CS('d', 'Phường Linh Xuân', 'abc')], IDX, WMAP);
  assert.ok(!r[0].hop_le && r[0].ly_do === 'toa_do'); assert.ok(!r[1].hop_le); [2, 3, 4].forEach((i) => assert.ok(!r[i].hop_le, 'biên ' + i));
  assert.ok(r[5].hop_le && r[5].cong_suat === null && r[6].cong_suat === null);
});
t('ghép tên: mã phường 8 chữ số dù đầu vào số hoặc chuỗi ngắn; kết quả tái lập khi xáo trộn', () => {
  const idx = P.buildWardNameIndex([{ tenXa: 'P', maXa: 123 }]);
  assert.deepStrictEqual(idx, { p: ['00000123'] });
  const rows = [CS('a', 'Phường Linh Xuân', 1), CS('b', 'Phường Giáp Ranh', 2), CS('c', 'Xã Bình Cơ', 3)];
  const k = (arr) => JSON.stringify(arr.slice().sort((x, y) => x.csccn_id < y.csccn_id ? -1 : 1));
  assert.strictEqual(k(P.matchStationsToUnits(rows, IDX, WMAP)), k(P.matchStationsToUnits(rows.slice().reverse(), IDX, WMAP)));
});
const TIERS = [{ cong_suat_tu: 1000, cong_suat_den: 15000, so_mau_goi_y: 3 }, { cong_suat_tu: 0, cong_suat_den: 1000, so_mau_goi_y: 2 }, { cong_suat_tu: 15000, cong_suat_den: null, so_mau_goi_y: 6 }];
t('bậc công suất: nửa mở [từ, đến), bậc cuối không giới hạn, không phụ thuộc thứ tự nhập', () => {
  assert.strictEqual(P.suggestQuotaFromTiers(999.9, TIERS), 2);
  assert.strictEqual(P.suggestQuotaFromTiers(1000, TIERS), 3);
  assert.strictEqual(P.suggestQuotaFromTiers(14999, TIERS), 3);
  assert.strictEqual(P.suggestQuotaFromTiers(15000, TIERS), 6);
  assert.strictEqual(P.suggestQuotaFromTiers(9e9, TIERS), 6);
});
t('bậc công suất: null khi công suất rác, bảng rỗng, bảng lỗi hoặc không rơi vào bậc nào', () => {
  [null, undefined, '', 0, -5, NaN, 'x'].forEach((c) => assert.strictEqual(P.suggestQuotaFromTiers(c, TIERS), null));
  assert.strictEqual(P.suggestQuotaFromTiers(500, []), null);
  assert.strictEqual(P.suggestQuotaFromTiers(500, null), null);
  assert.strictEqual(P.suggestQuotaFromTiers(50, [{ cong_suat_tu: 100, cong_suat_den: null, so_mau_goi_y: 1 }]), null);
  assert.strictEqual(P.suggestQuotaFromTiers(500, [{ cong_suat_tu: 0, cong_suat_den: 1000, so_mau_goi_y: 1 }, { cong_suat_tu: 500, cong_suat_den: null, so_mau_goi_y: 2 }]), null, 'bậc chồng lấn không được đoán');
});
t('validateTiers: bắt chồng lấn, đến<=từ, từ âm, số mẫu âm/thập phân', () => {
  assert.deepStrictEqual(P.validateTiers(TIERS), []);
  assert.ok(P.validateTiers([{ cong_suat_tu: 0, cong_suat_den: 1000, so_mau_goi_y: 1 }, { cong_suat_tu: 999, cong_suat_den: null, so_mau_goi_y: 1 }]).length === 1);
  assert.ok(P.validateTiers([{ cong_suat_tu: 5, cong_suat_den: 5, so_mau_goi_y: 1 }]).length === 1);
  assert.ok(P.validateTiers([{ cong_suat_tu: -1, cong_suat_den: null, so_mau_goi_y: 1 }]).length === 1);
  assert.ok(P.validateTiers([{ cong_suat_tu: 0, cong_suat_den: null, so_mau_goi_y: -1 }]).length >= 1);
  assert.ok(P.validateTiers([{ cong_suat_tu: 0, cong_suat_den: null, so_mau_goi_y: 1.5 }]).length === 1);
});
t('gộp theo đơn vị: áp bậc từng cơ sở rồi cộng (không áp trên tổng công suất)', () => {
  const st = [{ unit_code: 'u1', cong_suat: 500 }, { unit_code: 'u1', cong_suat: 500 }, { unit_code: 'u1', cong_suat: 20000 }, { unit_code: 'u2', cong_suat: 1000 }, { unit_code: null, cong_suat: 9 }];
  const g = P.aggregateByUnit(st, TIERS);
  assert.deepStrictEqual(g.u1, { so_co_so: 3, tong_cong_suat: 21000, goi_y: 2 + 2 + 6, be: 3, mang: 7, cuoi: 0, thieu_bac: 0 });
  assert.deepStrictEqual(g.u2, { so_co_so: 1, tong_cong_suat: 1000, goi_y: 3, be: 1, mang: 2, cuoi: 0, thieu_bac: 0 });
  assert.strictEqual(Object.keys(g).length, 2);
});
t('gộp theo đơn vị: chưa có bảng bậc => goi_y null; cơ sở công suất rác đếm thiếu bậc, không làm hỏng tổng', () => {
  const st = [{ unit_code: 'u1', cong_suat: 500 }, { unit_code: 'u1', cong_suat: 'x' }];
  assert.strictEqual(P.aggregateByUnit(st, []).u1.goi_y, null);
  assert.strictEqual(P.aggregateByUnit(st, [{ cong_suat_tu: 0, cong_suat_den: 100, so_mau_goi_y: 1 }, { cong_suat_tu: 50, cong_suat_den: null, so_mau_goi_y: 1 }]).u1.goi_y, null, 'bảng lỗi => không gợi ý');
  const g = P.aggregateByUnit(st, TIERS).u1;
  assert.deepStrictEqual(g, { so_co_so: 2, tong_cong_suat: 500, goi_y: 2, be: 1, mang: 1, cuoi: 0, thieu_bac: 1 });
});

// ---------- SPEC-008: TT 52/2024/TT-BYT, bể/mạng/Cuối, định mức đề xuất ----------
const PL2 = [
  { nam_ke_hoach: 2026, cong_suat_tu: 0, cong_suat_den: 1000, so_mau_goi_y: 2, so_mau_be: 1, moi_buoc_m3: null, them_moi_buoc: 0, lam_tron: 'xuong', mang_vao_cuoi: true },
  { nam_ke_hoach: 2026, cong_suat_tu: 1000, cong_suat_den: 15000, so_mau_goi_y: 3, so_mau_be: 1, moi_buoc_m3: null, them_moi_buoc: 0, lam_tron: 'xuong', mang_vao_cuoi: false },
  { nam_ke_hoach: 2026, cong_suat_tu: 15000, cong_suat_den: 30000, so_mau_goi_y: 4, so_mau_be: 1, moi_buoc_m3: null, them_moi_buoc: 0, lam_tron: 'xuong', mang_vao_cuoi: false },
  { nam_ke_hoach: 2026, cong_suat_tu: 30000, cong_suat_den: null, so_mau_goi_y: 4, so_mau_be: 1, moi_buoc_m3: 15000, them_moi_buoc: 1, lam_tron: 'xuong', mang_vao_cuoi: false },
];
t('Phụ lục II: tổng mẫu tại các mốc biên (đúng công thức 4 + floor((c-30000)/15000))', () => {
  const exp = [[0.5, 2], [999.99, 2], [1000, 3], [14999, 3], [15000, 4], [29999, 4], [30000, 4], [44999, 4], [45000, 5], [59999, 5], [60000, 6], [300000, 22], [700000, 48]];
  exp.forEach(([c, n]) => assert.strictEqual(P.suggestQuotaFromTiers(c, PL2), n, 'công suất ' + c));
});
t('Phụ lục II: làm tròn lên chỉ đổi khi không chia hết bước', () => {
  const up = PL2.map((r) => Object.assign({}, r, { lam_tron: 'len' }));
  assert.strictEqual(P.suggestQuotaFromTiers(30000, up), 4);
  assert.strictEqual(P.suggestQuotaFromTiers(44999, up), 5);
  assert.strictEqual(P.suggestQuotaFromTiers(45000, up), 5);
  assert.strictEqual(P.suggestQuotaFromTiers(45001, up), 6);
});
t('tách bể / mạng / Cuối: bể mỗi cơ sở 1, mạng còn lại; chỉ bậc đánh dấu mang_vao_cuoi vào Cuối', () => {
  assert.deepStrictEqual(P.facilityQuota(500, PL2), { tong: 2, be: 1, mang: 1, cuoi: 1 });
  assert.deepStrictEqual(P.facilityQuota(5000, PL2), { tong: 3, be: 1, mang: 2, cuoi: 0 });
  assert.deepStrictEqual(P.facilityQuota(60000, PL2), { tong: 6, be: 1, mang: 5, cuoi: 0 });
  assert.strictEqual(P.facilityQuota(null, PL2), null);
  assert.strictEqual(P.facilityQuota(500, []), null);
});
t('validateTiers: cột mới (bể > tổng, thêm mẫu thiếu bước, bước ≤ 0, làm tròn lạ) bị chặn; bộ Phụ lục II hợp lệ', () => {
  assert.deepStrictEqual(P.validateTiers(PL2), []);
  const bad = (o) => P.validateTiers([Object.assign({ cong_suat_tu: 0, cong_suat_den: null, so_mau_goi_y: 4, so_mau_be: 1 }, o)]).length >= 1;
  assert.ok(bad({ so_mau_be: 5 })); assert.ok(bad({ so_mau_be: -1 })); assert.ok(bad({ them_moi_buoc: 1 }));
  assert.ok(bad({ them_moi_buoc: 1, moi_buoc_m3: 0 })); assert.ok(bad({ them_moi_buoc: 1.5, moi_buoc_m3: 100 })); assert.ok(bad({ lam_tron: 'xyz' }));
});
t('selectTiersForYear: năm hiệu lực lớn nhất <= năm kế hoạch; trước mọi bộ thì rỗng', () => {
  const rows = [{ nam_ke_hoach: 2026, cong_suat_tu: 0 }, { nam_ke_hoach: 2026, cong_suat_tu: 1000 }, { nam_ke_hoach: 2029, cong_suat_tu: 0 }];
  assert.strictEqual(P.selectTiersForYear(rows, 2027).length, 2);
  assert.strictEqual(P.selectTiersForYear(rows, 2029).length, 1);
  assert.strictEqual(P.selectTiersForYear(rows, 2035).length, 1);
  assert.deepStrictEqual(P.selectTiersForYear(rows, 2025), []);
  assert.deepStrictEqual(P.selectTiersForYear(null, 2027), []);
});
t('định mức đề xuất: dòng cho đơn vị có cơ sở (min_dau = số bể, min_cuoi = mạng bậc nhỏ), đơn vị 0 cơ sở nằm ở zero', () => {
  const units = [{ unit_code: 'a' }, { unit_code: 'b' }, { unit_code: 'c' }];
  const agg = P.aggregateByUnit([{ unit_code: 'a', cong_suat: 500 }, { unit_code: 'a', cong_suat: 5000 }, { unit_code: 'a', cong_suat: 700000 }, { unit_code: 'b', cong_suat: 'x' }], PL2);
  const r = P.buildSuggestedQuota(units, agg, 'Phụ lục II');
  assert.deepStrictEqual(r.zero, ['c']);
  assert.deepStrictEqual(r.thieu_bac, ['b']);
  assert.strictEqual(r.rows.length, 1);
  assert.deepStrictEqual(r.rows[0], { unit_code: 'a', tong_mau_dinh_muc: 2 + 3 + 48, min_dau: 3, min_giua: 0, min_cuoi: 1, cong_suat_m3_ngay: 705500, nguon_dieu_khoan: 'Phụ lục II' });
  assert.ok(r.rows[0].min_dau + r.rows[0].min_giua + r.rows[0].min_cuoi <= r.rows[0].tong_mau_dinh_muc);
});
t('định mức đề xuất: min_dau là TỔNG mẫu bể (không phải số cơ sở) khi bậc có nhiều mẫu bể', () => {
  const tiers = [{ cong_suat_tu: 0, cong_suat_den: null, so_mau_goi_y: 5, so_mau_be: 2, mang_vao_cuoi: false }];
  const r = P.buildSuggestedQuota([{ unit_code: 'a' }], P.aggregateByUnit([{ unit_code: 'a', cong_suat: 10 }, { unit_code: 'a', cong_suat: 20 }], tiers), 'x');
  assert.strictEqual(r.rows[0].tong_mau_dinh_muc, 10); assert.strictEqual(r.rows[0].min_dau, 4);
});
t('định mức đề xuất: khu vực có một cơ sở thiếu bậc/thiếu công suất thì KHÔNG sinh dòng (admin tự nhập)', () => {
  const agg = P.aggregateByUnit([{ unit_code: 'a', cong_suat: 5000 }, { unit_code: 'a', cong_suat: null }], PL2);
  assert.strictEqual(agg.a.goi_y, 3); assert.strictEqual(agg.a.thieu_bac, 1);
  const r = P.buildSuggestedQuota([{ unit_code: 'a' }], agg, 'x');
  assert.deepStrictEqual(r.rows, []); assert.deepStrictEqual(r.thieu_bac, ['a']);
});
t('bậc cũ có tổng mẫu 0: mặc định mẫu bể không vượt tổng (hợp lệ), không báo lỗi oan', () => {
  assert.deepStrictEqual(P.validateTiers([{ cong_suat_tu: 0, cong_suat_den: null, so_mau_goi_y: 0 }]), []);
  assert.deepStrictEqual(P.facilityQuota(10, [{ cong_suat_tu: 0, cong_suat_den: null, so_mau_goi_y: 0 }]), { tong: 0, be: 0, mang: 0, cuoi: 0 });
});
t('định mức đề xuất: chưa có bảng bậc thì không sinh dòng nào', () => {
  const r = P.buildSuggestedQuota([{ unit_code: 'a' }], P.aggregateByUnit([{ unit_code: 'a', cong_suat: 500 }], []), 'x');
  assert.deepStrictEqual(r.rows, []);
});

// ---------- SPEC-009: dân số khu vực, chia số dư lớn nhất, phân bổ cấp sỉ ----------
console.log('SPEC-009');
const POP9 = { 'sawaco-thu-duc': 1685240, 'sawaco-ben-thanh': 406190, 'sawaco-gia-dinh': 844629, 'sawaco-phu-hoa-tan': 624655, 'sawaco-nuoc-ngam': 591655,
  'sawaco-tan-hoa': 1055958, 'sawaco-trung-an': 1437855, 'sawaco-cho-lon': 1832208, 'saigon-water-cu-chi': 541441, 'bwaco-ba-ria': 142619, 'bwaco-long-dien': 157197 };
const lk = (id, units) => units.map((u) => ({ csccn_id: id, unit_code: u, trong_so: 1 }));
const LINKS9 = [].concat(
  lk('td', ['sawaco-thu-duc', 'sawaco-ben-thanh', 'sawaco-gia-dinh', 'sawaco-phu-hoa-tan']), lk('boo', ['sawaco-thu-duc', 'sawaco-phu-hoa-tan']), lk('td3', ['sawaco-thu-duc', 'sawaco-phu-hoa-tan']),
  lk('th', ['sawaco-nuoc-ngam', 'sawaco-gia-dinh', 'sawaco-tan-hoa', 'sawaco-trung-an', 'sawaco-cho-lon']), lk('th2', ['sawaco-nuoc-ngam', 'sawaco-gia-dinh', 'sawaco-tan-hoa', 'sawaco-trung-an', 'sawaco-cho-lon']),
  lk('kd', ['saigon-water-cu-chi', 'sawaco-gia-dinh', 'sawaco-tan-hoa']), lk('hdd', ['bwaco-ba-ria', 'bwaco-long-dien']));
const ST9 = [
  { csccn_id: 'td', unit_code: 'sawaco-thu-duc', cong_suat: 700000 }, { csccn_id: 'boo', unit_code: 'sawaco-thu-duc', cong_suat: 300000 }, { csccn_id: 'td3', unit_code: 'sawaco-thu-duc', cong_suat: 300000 },
  { csccn_id: 'th', unit_code: 'sawaco-nuoc-ngam', cong_suat: 300000 }, { csccn_id: 'th2', unit_code: 'sawaco-nuoc-ngam', cong_suat: 300000 },
  { csccn_id: 'kd', unit_code: 'saigon-water-cu-chi', cong_suat: 150000 }, { csccn_id: 'hdd', unit_code: 'bwaco-ba-ria', cong_suat: 225000 },
  { csccn_id: 'x1', unit_code: 'sawaco-can-gio', cong_suat: 24500 }, { csccn_id: 'x2', unit_code: 'sawaco-can-gio', cong_suat: 21500 }, { csccn_id: 'x3', unit_code: 'sawaco-can-gio', cong_suat: 950 },
  { csccn_id: 'sg1', unit_code: 'sawaco-can-gio', cong_suat: 490 }, { csccn_id: 'sg2', unit_code: 'sawaco-can-gio', cong_suat: 460 }, { csccn_id: 'x4', unit_code: 'sawaco-can-gio', cong_suat: 300 }, { csccn_id: 'x5', unit_code: 'sawaco-can-gio', cong_suat: 200 }];
const ADJ9 = [{ csccn_id: 'sg1', them_min_cuoi: 1 }, { csccn_id: 'sg2', them_min_cuoi: 1 }];
const CFG9 = { links: LINKS9, pop: POP9, adjustments: ADJ9 };
const totalOf = (agg) => Object.keys(agg).reduce((a, k) => a + agg[k].goi_y, 0);

t('unitPopulation: 1 khu vực trọn vẹn, 2 khu vực chia 0,5, 3 khu vực chia 1/3', () => {
  const r = P.unitPopulation([{ maXa: 1, danSo: 1000 }, { maXa: '00000002', danSo: 600 }, { maXa: 3, danSo: 90 }],
    [{ ma_xa: '00000001', unit_code: 'a' }, { ma_xa: '00000002', unit_code: 'a' }, { ma_xa: '00000002', unit_code: 'b' }, { ma_xa: '00000003', unit_code: 'a' }, { ma_xa: '00000003', unit_code: 'b' }, { ma_xa: '00000003', unit_code: 'c' }]);
  assert.strictEqual(r.pop.a, 1000 + 300 + 30); assert.strictEqual(r.pop.b, 300 + 30); assert.strictEqual(r.pop.c, 30); assert.deepStrictEqual(r.thieu, []);
});
t('unitPopulation: phường thiếu/không hợp lệ danSo bị bỏ qua và báo; dòng trùng không đếm hai lần; đầu vào rỗng/sai định dạng không ném lỗi', () => {
  const r = P.unitPopulation([{ maXa: 1, danSo: 100 }, { maXa: 2, danSo: null }, { maXa: 3, danSo: 0 }, { maXa: 4, danSo: 'abc' }, null, { maXa: '', danSo: 5 }],
    [{ ma_xa: '00000001', unit_code: 'a' }, { ma_xa: '00000001', unit_code: 'a' }, { ma_xa: '00000002', unit_code: 'a' }, { ma_xa: '00000003', unit_code: 'a' }, { ma_xa: '00000004', unit_code: 'a' }, { ma_xa: '00000009', unit_code: 'a' }, { ma_xa: '00000001' }, null]);
  assert.deepStrictEqual(r.pop, { a: 100 }); assert.deepStrictEqual(r.thieu, ['00000002', '00000003', '00000004', '00000009']);
  const d = P.unitPopulation([{ maXa: 1, danSo: 100 }], [{ ma_xa: '00000001', unit_code: 'a' }, { ma_xa: '00000001', unit_code: 'a' }, { ma_xa: '00000001', unit_code: 'b' }]);
  assert.deepStrictEqual(d.pop, { a: 50, b: 50 }, 'dòng trùng không làm lệch tỉ lệ');
  assert.deepStrictEqual(P.unitPopulation(null, undefined), { pop: {}, thieu: [] }); assert.deepStrictEqual(P.unitPopulation([], []), { pop: {}, thieu: [] });
});
t('largestRemainder: luôn bảo toàn tổng, kể cả với nhiều bộ trọng số ngẫu nhiên', () => {
  let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
  for (let i = 0; i < 300; i++) {
    const total = Math.floor(rnd() * 80), w = {}; for (let j = 0; j < 1 + Math.floor(rnd() * 7); j++) w['k' + j] = 1 + Math.floor(rnd() * 1e6);
    const r = P.largestRemainder(total, w);
    assert.strictEqual(Object.values(r).reduce((a, b) => a + b, 0), total); Object.values(r).forEach((v) => assert.ok(Number.isInteger(v) && v >= 0));
  }
});
t('largestRemainder: hòa phần dư thì khóa nhỏ hơn được trước và không phụ thuộc thứ tự khóa', () => {
  assert.deepStrictEqual(P.largestRemainder(1, { b: 1, a: 1 }), { a: 1, b: 0 });
  assert.deepStrictEqual(P.largestRemainder(2, { c: 1, b: 1, a: 1 }), { a: 1, b: 1, c: 0 });
  const x = P.largestRemainder(7, { z: 3, a: 5, m: 2 }), y = P.largestRemainder(7, { m: 2, z: 3, a: 5 });
  assert.deepStrictEqual(Object.entries(x).sort(), Object.entries(y).sort());
  assert.deepStrictEqual(P.largestRemainder(0, { a: 1, b: 2 }), { a: 0, b: 0 });
  assert.deepStrictEqual(P.largestRemainder(2, { a: 3, b: 10, c: 1 }), { a: 1, b: 1, c: 0 }, 'phần dư bằng nhau 3/7: sai số dấu phẩy động không được phá thế hòa');
});
t('largestRemainder: bỏ trọng số không hợp lệ; ném lỗi khi total sai hoặc không có trọng số hợp lệ', () => {
  assert.deepStrictEqual(P.largestRemainder(5, { a: 1, b: 0, c: -1, d: NaN, e: Infinity, f: '3' }), { a: 5 });
  [-1, 1.5, NaN, Infinity, '3', null, undefined].forEach((v) => assert.throws(() => P.largestRemainder(v, { a: 1 })));
  assert.throws(() => P.largestRemainder(3, {})); assert.throws(() => P.largestRemainder(3, null)); assert.throws(() => P.largestRemainder(3, { a: 0, b: NaN }));
});
t('applyWholesale: ví dụ dân số thật — NMN Thủ Đức 47 mẫu mạng chia 22/6/11/8 và bể giữ ở Thủ Đức', () => {
  const r = P.applyWholesale([ST9[0]], PL2, CFG9);
  assert.deepStrictEqual(r.chia[0].chia, { 'sawaco-thu-duc': 22, 'sawaco-ben-thanh': 6, 'sawaco-gia-dinh': 11, 'sawaco-phu-hoa-tan': 8 });
  assert.strictEqual(r.chia[0].mang, 47);
  assert.deepStrictEqual([r.agg['sawaco-thu-duc'].be, r.agg['sawaco-thu-duc'].so_co_so, r.agg['sawaco-thu-duc'].goi_y], [1, 1, 1 + 22]);
  assert.deepStrictEqual([r.agg['sawaco-ben-thanh'].be, r.agg['sawaco-ben-thanh'].so_co_so, r.agg['sawaco-ben-thanh'].goi_y, r.agg['sawaco-ben-thanh'].nhan], [0, 0, 6, 6]);
});
t('applyWholesale: đủ 7 cơ sở cấp sỉ đúng 23 giá trị đã đối chiếu với test SQL, tổng mẫu mạng 158', () => {
  const r = P.applyWholesale(ST9.slice(0, 7), PL2, CFG9), got = {};
  r.chia.forEach((c) => Object.keys(c.chia).forEach((u) => { got[c.csccn_id + '|' + u] = c.chia[u]; }));
  const exp = { 'boo|sawaco-thu-duc': 15, 'boo|sawaco-phu-hoa-tan': 6, 'td3|sawaco-thu-duc': 15, 'td3|sawaco-phu-hoa-tan': 6,
    'th|sawaco-nuoc-ngam': 2, 'th|sawaco-gia-dinh': 3, 'th|sawaco-tan-hoa': 4, 'th|sawaco-trung-an': 5, 'th|sawaco-cho-lon': 7,
    'th2|sawaco-nuoc-ngam': 2, 'th2|sawaco-gia-dinh': 3, 'th2|sawaco-tan-hoa': 4, 'th2|sawaco-trung-an': 5, 'th2|sawaco-cho-lon': 7,
    'kd|saigon-water-cu-chi': 2, 'kd|sawaco-gia-dinh': 4, 'kd|sawaco-tan-hoa': 5, 'hdd|bwaco-ba-ria': 8, 'hdd|bwaco-long-dien': 8,
    'td|sawaco-thu-duc': 22, 'td|sawaco-ben-thanh': 6, 'td|sawaco-gia-dinh': 11, 'td|sawaco-phu-hoa-tan': 8 };
  assert.deepStrictEqual(got, exp); assert.strictEqual(r.chia.reduce((a, c) => a + c.mang, 0), 158);
});
t('applyWholesale: trọng số điều tiết nhân vào dân số (trong_so 2 gấp đôi phần của khu vực đó)', () => {
  const r = P.applyWholesale([{ csccn_id: 'h', unit_code: 'a', cong_suat: 225000 }], PL2, { links: [{ csccn_id: 'h', unit_code: 'a', trong_so: 1 }, { csccn_id: 'h', unit_code: 'b', trong_so: 2 }], pop: { a: 100, b: 100 } });
  assert.deepStrictEqual(r.chia[0].chia, { a: 5, b: 11 }); // mạng 16 chia 1:2 -> 5,33 / 10,67
});
t('applyWholesale: bảo toàn tổng mẫu so với cách cộng từng cơ sở của SPEC-008 (22 khu vực nhận đủ)', () => {
  const before = P.aggregateByUnit(ST9, PL2), r = P.applyWholesale(ST9, PL2, { links: LINKS9, pop: POP9 });
  assert.strictEqual(totalOf(r.agg), totalOf(before)); assert.deepStrictEqual(r.canh_bao, []);
});
t('applyWholesale: kết quả bất biến khi xáo trộn thứ tự cơ sở và liên kết', () => {
  const a = P.applyWholesale(ST9, PL2, CFG9);
  const b = P.applyWholesale(ST9.slice().reverse(), PL2, { links: LINKS9.slice().reverse(), pop: POP9, adjustments: ADJ9.slice().reverse() });
  assert.deepStrictEqual(a, b);
});
t('applyWholesale: xà lan Cần Giờ cộng +1 Tối thiểu cuối mỗi xà lan, tổng giữ 18', () => {
  const r = P.applyWholesale(ST9, PL2, CFG9), base = P.aggregateByUnit(ST9, PL2)['sawaco-can-gio'], g = r.agg['sawaco-can-gio'];
  assert.strictEqual(base.goi_y, 18); assert.strictEqual(g.goi_y, 18); assert.strictEqual(g.cuoi, base.cuoi + 2); assert.strictEqual(g.so_co_so, 7);
  assert.strictEqual(P.applyWholesale(ST9, PL2, { links: LINKS9, pop: POP9, adjustments: [] }).agg['sawaco-can-gio'].cuoi, base.cuoi);
});
t('applyWholesale: cơ sở không có liên kết giữ nguyên như SPEC-008; không có bảng bậc thì giống aggregateByUnit', () => {
  const only = [ST9[7], ST9[8]];
  assert.deepStrictEqual(P.applyWholesale(only, PL2, { links: LINKS9, pop: POP9 }).agg['sawaco-can-gio'], Object.assign({ nhan: 0 }, P.aggregateByUnit(only, PL2)['sawaco-can-gio']));
  assert.deepStrictEqual(P.applyWholesale(ST9, [], CFG9).agg, P.aggregateByUnit(ST9, []));
  assert.deepStrictEqual(P.applyWholesale(ST9, null, CFG9).agg, P.aggregateByUnit(ST9, null));
});
t('applyWholesale: khu vực nhận thiếu dân số/trọng số hỏng bị bỏ và cảnh báo; không còn nơi nhận thì giữ mẫu mạng ở khu vực đặt', () => {
  const pop = Object.assign({}, POP9); delete pop['sawaco-ben-thanh'];
  const r = P.applyWholesale([ST9[0]], PL2, { links: LINKS9, pop });
  assert.deepStrictEqual(Object.keys(r.chia[0].chia).sort(), ['sawaco-gia-dinh', 'sawaco-phu-hoa-tan', 'sawaco-thu-duc']);
  assert.strictEqual(Object.values(r.chia[0].chia).reduce((a, b) => a + b, 0), 47); assert.ok(r.canh_bao.some((w) => w.includes('sawaco-ben-thanh')));
  const none = P.applyWholesale([ST9[0]], PL2, { links: [{ csccn_id: 'td', unit_code: 'sawaco-ben-thanh', trong_so: 0 }, { csccn_id: 'td', unit_code: 'zzz', trong_so: 1 }], pop: POP9 });
  assert.strictEqual(none.agg['sawaco-thu-duc'].goi_y, 48); assert.deepStrictEqual(none.chia, []); assert.ok(none.canh_bao.some((w) => w.includes('giữ mẫu mạng')));
  assert.strictEqual(totalOf(none.agg), 48);
});
t('applyWholesale: đầu vào rỗng/sai định dạng không ném lỗi; cơ sở thiếu bậc không phân bổ', () => {
  assert.deepStrictEqual(P.applyWholesale([], PL2, null).agg, {}); assert.deepStrictEqual(P.applyWholesale(null, PL2, {}).agg, {});
  const r = P.applyWholesale([null, { csccn_id: 'a' }, { csccn_id: 'td', unit_code: 'sawaco-thu-duc', cong_suat: null }], PL2, { links: LINKS9, pop: POP9, adjustments: [null, { csccn_id: 'td', them_min_cuoi: 'x' }, { them_min_cuoi: 2 }] });
  assert.strictEqual(r.agg['sawaco-thu-duc'].thieu_bac, 1); assert.strictEqual(r.agg['sawaco-thu-duc'].goi_y, 0); assert.deepStrictEqual(r.chia, []); assert.strictEqual(Object.keys(r.agg).length, 1);
});
t('buildSuggestedQuota: ngoại lệ làm min_dau + min_cuoi vượt tổng thì báo xung_dot (không đổi tổng)', () => {
  const agg = P.applyWholesale([{ csccn_id: 'sg', unit_code: 'a', cong_suat: 500 }], PL2, { adjustments: [{ csccn_id: 'sg', them_min_cuoi: 1 }] }).agg;
  const b = P.buildSuggestedQuota([{ unit_code: 'a' }], agg, 'x');
  assert.deepStrictEqual(b.xung_dot, ['a']); assert.deepStrictEqual([b.rows[0].tong_mau_dinh_muc, b.rows[0].min_dau, b.rows[0].min_cuoi], [2, 1, 2]);
  assert.deepStrictEqual(P.buildSuggestedQuota([{ unit_code: 'a' }], P.applyWholesale([{ csccn_id: 'sg', unit_code: 'a', cong_suat: 500 }], PL2, {}).agg, 'x').xung_dot, [], 'đúng bằng tổng (1 bể + 1 cuối = 2) chưa phải xung đột');
  assert.deepStrictEqual(P.buildSuggestedQuota([{ unit_code: 'sawaco-can-gio' }], P.applyWholesale(ST9.slice(7), PL2, CFG9).agg, 'x').rows.length, 1); assert.deepStrictEqual(P.buildSuggestedQuota([{ unit_code: 'sawaco-can-gio' }], P.applyWholesale(ST9.slice(7), PL2, CFG9).agg, 'x').xung_dot, [], 'Cần Giờ thật không xung đột');
});
t('buildSuggestedQuota: khu vực chỉ nhận mẫu cấp sỉ vẫn có dòng đề xuất (min_dau 0), không còn khu vực "tự nhập"', () => {
  const units = Object.keys(POP9).concat(['sawaco-can-gio']).map((u) => ({ unit_code: u })), agg = P.applyWholesale(ST9, PL2, CFG9).agg;
  const b = P.buildSuggestedQuota(units, agg, 'x'), bt = b.rows.find((r) => r.unit_code === 'sawaco-ben-thanh'), cg = b.rows.find((r) => r.unit_code === 'sawaco-can-gio');
  assert.deepStrictEqual(b.zero, []); assert.strictEqual(b.rows.length, units.length);
  assert.deepStrictEqual([bt.tong_mau_dinh_muc, bt.min_dau, bt.min_cuoi, bt.cong_suat_m3_ngay], [6, 0, 0, null]);
  assert.deepStrictEqual([cg.tong_mau_dinh_muc, cg.min_dau, cg.min_cuoi], [18, 7, 2 + 5]);
});

// ---------- SPEC-014: lọc trạm nguồn theo cơ sở đang hoạt động ----------
const stRows = [
  { id: 1, csccn_id: 'a', unit_code: 'U1', lat: 10.0, lng: 106.0 }, { id: 2, csccn_id: 'x', unit_code: 'U1', lat: 10.0, lng: 106.5 },
  { id: 3, csccn_id: null, unit_code: 'U1', lat: 10.0, lng: 106.1 }, { id: 4, csccn_id: '', unit_code: 'U1', lat: 10.0, lng: 106.2 },
];
t('SPEC-014 filterActiveStations: giữ trạm thuộc tập và trạm nhập tay (null và rỗng), bỏ trạm ngoài tập', () => {
  const r = P.filterActiveStations(stRows, new Set(['a']));
  assert.deepStrictEqual(r.kept.map((x) => x.id), [1, 3, 4]); assert.deepStrictEqual(r.ignored.map((x) => x.id), [2]); assert.strictEqual(r.unknown, false);
});
t('SPEC-014 filterActiveStations: mảng và Set cho cùng kết quả; không đổi đầu vào; giữ thứ tự', () => {
  const copy = JSON.stringify(stRows);
  assert.deepStrictEqual(P.filterActiveStations(stRows, ['a']), P.filterActiveStations(stRows, new Set(['a'])));
  assert.strictEqual(JSON.stringify(stRows), copy);
});
t('SPEC-014 filterActiveStations: không biết tập hoạt động (null/undefined) => giữ tất cả, unknown = true', () => {
  [null, undefined].forEach((v) => { const r = P.filterActiveStations(stRows, v); assert.strictEqual(r.kept.length, 4); assert.strictEqual(r.ignored.length, 0); assert.strictEqual(r.unknown, true); });
});
t('SPEC-014 filterActiveStations: tập rỗng bỏ mọi trạm có csccn_id nhưng giữ trạm nhập tay; đầu vào xấu không ném lỗi', () => {
  assert.deepStrictEqual(P.filterActiveStations(stRows, new Set()).kept.map((x) => x.id), [3, 4]);
  assert.deepStrictEqual(P.filterActiveStations(null, new Set(['a'])).kept, []);
  assert.deepStrictEqual(P.filterActiveStations([null, 5, stRows[0]], new Set(['a'])).kept, [stRows[0]]);
});
t('SPEC-014: bỏ trạm của cơ sở đã loại làm đổi phân loại Đầu/Giữa/Cuối (trạm đã loại nằm sát một nhóm điểm)', () => {
  const rows = [{ csccn_id: 'a', lat: 10.0, lng: 106.0 }, { csccn_id: 'a2', lat: 10.0, lng: 106.04 }, { csccn_id: 'x', lat: 10.0, lng: 106.08 }];
  const pts = []; for (let i = 0; i < 9; i++) pts.push({ point_code: 'Q' + i, unit_code: 'U1', lat: 10.0, lng: 106.0 + i * 0.01 });
  const by = (rs) => ({ U1: rs.map((x) => ({ lat: x.lat, lng: x.lng })) });
  const a = P.classifyPositions(pts, by(rows)).map((x) => x.vi_tri_mang);
  const b = P.classifyPositions(pts, by(P.filterActiveStations(rows, new Set(['a', 'a2'])).kept)).map((x) => x.vi_tri_mang);
  assert.notStrictEqual(a.join(), b.join());
});

// ---------- SPEC-025 (5.5): hoán đổi tính tăng dần phải giống hệt cách kiểm lại toàn bộ ----------
function hoanDoiCu(plan, pool, Q, opt) { // cách tính trước SPEC-025, chỉ dùng để đối chiếu
  const EPS = 1e-9, la = opt.lambda || 0, th = opt.threshold, o = { dMinM: opt.dMinM, threshold: th };
  const key = (p) => (p.R === null ? -Infinity : p.R + la * (p.khong_dat_nam_truoc === 1 ? 1 : 0)), cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
  const xau = (a, b) => ['shortage', 'dev'].some((t) => Object.keys(b[t]).some((k) => b[t][k] > (a[t][k] || 0))), duoi = (p) => p.R === null || p.R < th - EPS;
  let cur = plan.slice(); const swaps = [];
  let cand = pool.filter((c) => c.R !== null && c.unit_code && c.do_tin_cay_toa_do !== 'khong_tim_thay' && !plan.some((p) => p.point_code === c.point_code))
    .sort((a, b) => { const d = key(b) - key(a); return Math.abs(d) > EPS ? d : cmp(a.point_code, b.point_code); });
  for (let s = 0; s < opt.maxSwaps; s++) {
    const base = P.checkPlan(cur, Q, o), inv = {}; let best = null;
    base.violations.forEach((v) => { if (v.type === 'khoang_cach') { inv[v.a] = inv[v.b] = true; }
      if ((v.type === 'lech_dinh_muc' && v.co > v.can) || v.type === 'thieu_vi_tri') cur.forEach((p) => { if (p.unit_code === v.unit_code) inv[p.point_code] = true; }); });
    cur.filter((p) => inv[p.point_code] || duoi(p) || !p.unit_code).forEach((p) => cand.forEach((c) => {
      const n = P.checkPlan(cur.filter((x) => x.point_code !== p.point_code).concat([c]), Q, o); if (xau(base, n)) return;
      const dh = base.hard - n.hard, dk = key(c) - key(p);
      if (!(dh > 0 || (dh === 0 && dk > EPS)) || (dh === 0 && !duoi(p) && p.unit_code) || (dh === 0 && !(c.R - (p.R || 0) > EPS || p.R === null))) return;
      const hoa = best && (dk === best.dk || Math.abs(dk - best.dk) <= EPS);
      if (!best || dh > best.dh || (dh === best.dh && ((!hoa && dk > best.dk) || (hoa && cmp(p.point_code + '|' + c.point_code, best.p.point_code + '|' + best.c.point_code) < 0)))) best = { p, c, dh, dk };
    }));
    if (!best) break;
    cur = cur.filter((x) => x.point_code !== best.p.point_code).concat([best.c]); cand = cand.filter((c) => c !== best.c);
    swaps.push([best.p.point_code, best.c.point_code, best.dh]);
  }
  return { swaps, final: cur.map((x) => x.point_code) };
}
t('SPEC-025: hoán đổi giống hệt cách kiểm lại toàn bộ trên 150 bộ ngẫu nhiên', () => {
  let s = 20261230, tong = 0, cung = 0; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, chon = (a) => a[Math.floor(r() * a.length)];
  const tao = (k) => pt(k, 10.7 + r() * 0.02, 106.6 + r() * 0.02, chon(['A', 'B', 'C', 'D', null]), chon(['Đầu', 'Giữa', 'Cuối', 'Cuối', null]), r() < 0.1 ? null : Math.round(r() * 10) / 10,
    { do_tin_cay_toa_do: chon(['goc', 'goc', 'goc', 'thap', 'khong_tim_thay']), khong_dat_nam_truoc: r() < 0.3 ? 1 : 0 });
  for (let i = 0; i < 150; i++) {
    const plan = Array.from({ length: 10 }, (_, k) => tao('p' + k)), px = Array.from({ length: 22 }, (_, k) => tao('c' + k));
    if (i % 5 === 0) plan.push(Object.assign({}, plan[0], { unit_code: 'B' })); // mã bị lặp
    const Q = ['A', 'B', 'C'].map((u) => ({ unit_code: u, tong_mau_dinh_muc: Math.floor(r() * 6), min_dau: Math.floor(r() * 2), min_giua: Math.floor(r() * 2), min_cuoi: Math.floor(r() * 3) }));
    const opt = { dMinM: chon([0, 300, 700]), threshold: chon([0.3, 0.6]), lambda: chon([0, 0.3]), maxSwaps: 5 }, moi = P.proposeSwapsB(plan, px, Q, opt);
    const cu = hoanDoiCu(plan, px, Q, opt); assert.deepStrictEqual({ swaps: moi.swaps.map((x) => [x.bo, x.them, x.giam_vi_pham_cung]), final: moi.final.map((x) => x.point_code) }, cu, 'bộ ' + i);
    tong += cu.swaps.length; cung += cu.swaps.filter((x) => x[2] > 0).length;
  }
  assert.ok(tong > 200 && cung > 100, 'dữ liệu thử phải sinh đủ hoán đổi: ' + tong + '/' + cung);
});

console.log('\n' + (fail === 0 ? '✅ TẤT CẢ ĐẠT' : '❌ CÓ LỖI') + ` — ${pass} đạt, ${fail} lỗi`);
process.exit(fail === 0 ? 0 : 1);

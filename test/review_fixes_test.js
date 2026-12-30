// Kiểm thử các sửa lỗi sau review chéo 11/12/2026 (không cần DB): node test/review_fixes_test.js
const S = require('../scoring-core.js');
const assert = require('assert');
const C = S.CRITERIA_MAP;

// Mục 1: KN01 (vị trí mạng) phải ra SỐ cho bộ hồi quy, không phải chuỗi
assert.strictEqual(S.getFeatureValue({ vi_tri_mang: 'Cuối' }, C.KN01), 1);
assert.strictEqual(S.getFeatureValue({ vi_tri_mang: 'Giữa' }, C.KN01), 0.5);
assert.strictEqual(S.getFeatureValue({ vi_tri_mang: 'Đầu' }, C.KN01), 0);
assert.strictEqual(S.getFeatureValue({ vi_tri_mang: 'Đầu nguồn' }, C.KN01), null);
assert.strictEqual(S.getFeatureValue({ ap_luc_yeu: true }, C.KN02), 1);
assert.strictEqual(S.getFeatureValue({ ap_luc_yeu: null }, C.KN02), null);
assert.strictEqual(S.getFeatureValue({ tuoi_ong_nam: '12' }, C.KN04), 12);

// Mục 2: độ phủ và ngưỡng tối thiểu
const W = [{ ma_tieu_chi: 'KN01', w_toan_cuc: 0.633 }, { ma_tieu_chi: 'KN02', w_toan_cuc: 0.261 }, { ma_tieu_chi: 'KN06', w_toan_cuc: 0.106 }];
const np = {};
const full = S.computeRiskScoreForPoint({ vi_tri_mang: 'Cuối', ap_luc_yeu: true, qua_be_chua: true }, W, np);
assert.ok(Math.abs(full.R - 1) < 1e-9 && Math.abs(full.coverage - 1) < 1e-9);
const thin = { vi_tri_mang: 'Cuối', ap_luc_yeu: null, qua_be_chua: null };
const t0 = S.computeRiskScoreForPoint(thin, W, np); // mặc định: hành vi cũ
assert.ok(t0.R === 1 && Math.abs(t0.coverage - 0.633) < 1e-9);
const t1 = S.computeRiskScoreForPoint(thin, W, np, { minCoverage: 0.7 }); // 0,633 < 0,7 -> loại
assert.strictEqual(t1.R, null);
const t2 = S.computeRiskScoreForPoint(thin, W, np, { minCoverage: 0.5 }); // đủ phủ
assert.strictEqual(t2.R, 1);
assert.strictEqual(S.computeRiskScoreForPoint(null, W, np).coverage, 0);
// đúng ngưỡng 50% với sai số số thực: không bị loại
const W4 = [0.03, 0.29, 0.18, 0.5].map((w, i) => ({ ma_tieu_chi: ['KN01', 'KN02', 'KN06', 'KN07'][i], w_toan_cuc: w }));
const half = S.computeRiskScoreForPoint({ vi_tri_mang: 'Cuối', ap_luc_yeu: true, qua_be_chua: true }, W4, np, { minCoverage: 0.5 });
assert.ok(half.R !== null, 'độ phủ đúng 50% phải được giữ');
// KN08: thành phần chưa biết không được coi là 0
assert.strictEqual(S.getRawValue({ gan_o_nhiem: false, xam_nhap_man: null }, C.KN08), null);
assert.strictEqual(S.getRawValue({ gan_o_nhiem: true, xam_nhap_man: null }, C.KN08), true);
assert.strictEqual(S.getRawValue({ gan_o_nhiem: false, xam_nhap_man: false }, C.KN08), false);
// làm tròn biên: 10.000065 và 10.00007 phải cùng một điểm
assert.strictEqual(S.makePointCode(10.000065, 106.1), S.makePointCode(10.00007, 106.1));
// SPEC-025 (5.9): R bằng nhau thì phá thế theo point_code; mọi lệnh tải theo trang phải có thứ tự cố định
const hang = (ds) => S.rankAndGroupByQuartile(ds.map((c) => ({ point_code: c, R: c === 'C' ? 0.9 : 0.5 }))).map((p) => p.point_code + p.xep_hang).sort().join();
assert.strictEqual(hang(['B', 'A', 'C']), 'A2,B3,C1'); assert.strictEqual(hang(['C', 'A', 'B']), 'A2,B3,C1');
const app = require('fs').readFileSync(__dirname + '/../app.js', 'utf8'), goi = app.split(/fetchAllRows\(\s*'/).slice(1).map((x) => x.slice(0, 400).split(/\n\s*\);|\)\),|\)\);/)[0]);
assert.ok(goi.length >= 8); goi.forEach((x) => assert.ok(/\.order\(/.test(x), 'thiếu order: ' + x));
assert.match(app, /'lat, lng, hl_vs, maphuong_temp, sampling_date, status'[\s\S]{0,400}\.order\('id'\)\s*\.range\(/, 'gộp mẫu thiếu order');
console.log('✅ review_fixes_test: tất cả khớp');

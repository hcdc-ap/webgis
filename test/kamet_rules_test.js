// SPEC-018 đợt 1: quy tắc Delphi/KAMET/I-CVI (Bảng 1.3 và mục 2.4.2 đề cương), tổng hợp AHP. Chạy: node test/kamet_rules_test.js
const assert = require('assert'); const A = require('../ahp-core.js');
const d = A.kametDecision;
[ // [mqi, qqi, vqi, đổi tối đa, kỳ vọng]
  [4.2, 0.5, 14.9, 3, 'giu_lai'], [3.5, 0.5, 0, 0, 'giu_lai'],                 // trường hợp 1 + biên 3,5 và 0,5
  [4.2, 0.5, 15, 1, 'giu_lai'], [4.2, 0.5, 15, 2, 'khong_dong_thuan'],         // trường hợp 2, biên 15%
  [4.2, 0.51, 0, 0, 'khong_dong_thuan'], [2, 1, 50, 3, 'khong_dong_thuan'],    // trường hợp 3
  [3.49, 0.5, 0, 0, 'loai'], [3.49, 0.5, 60, 2, 'loai'],                       // trường hợp 4, mọi Vqi
  [4.9, 0, null, null, 'vong_sau'], [1, 0, null, null, 'vong_sau'], [null, null, null, null, 'vong_sau'], // vòng 1 không giữ/loại
].forEach(([m, q, v, t, exp]) => assert.strictEqual(d(m, q, v, t), exp, [m, q, v, t].join('/')));

assert.strictEqual(A.icvi([5, 5, 5, 5, 5]), null, '5 câu trả lời: chưa tính');
assert.strictEqual(A.icvi([4, 5, 4, 5, 4, 3]), 5 / 6);
const q = (o) => A.quyetDinhTieuChi(Object.assign({ kamet: 'giu_lai', n: 10, vqi: 0, icvi: 0.9, mqiKhaThi: 4, tyLeChuaCoDL: 0 }, o)).ket_luan;
assert.strictEqual(q({}), 'giu_lai'); assert.strictEqual(q({ icvi: 0.78 }), 'giu_lai'); assert.strictEqual(q({ icvi: 0.77 }), 'loai');
assert.strictEqual(q({ n: 5, kamet: 'loai' }), 'du_tru', 'dưới 6 câu trả lời xét trước'); assert.strictEqual(q({ n: 6 }), 'giu_lai');
assert.strictEqual(q({ mqiKhaThi: 3.49 }), 'du_tru'); assert.strictEqual(q({ mqiKhaThi: 3.5 }), 'giu_lai');
assert.strictEqual(q({ tyLeChuaCoDL: 0.5 }), 'giu_lai'); assert.strictEqual(q({ tyLeChuaCoDL: 0.51 }), 'du_tru');
assert.strictEqual(q({ kamet: 'khong_dong_thuan', icvi: 0.1 }), 'khong_dong_thuan', 'KAMET xét trước I-CVI');

// phiếu thô -> chỉ số, tính tay: vòng 2 = 4,4,4,5,5,5 (vòng 1 người cuối 3 -> đổi 2 mức)
const phieu = (ma, v1, v2, ph = 5, kt = 4, kn = 3) => v1.flatMap((x, i) => [1, 2].map((v) => ({ ma_tieu_chi: ma, ma_chuyen_gia: 'CG0' + (i + 1), vong: v, can_thiet: v === 1 ? x : v2[i], phu_hop: ph, kha_thi: kt, kha_nang_do: kn })));
const c = (ma) => ({ ma_tieu_chi: ma, nhom: ma.replace(/\d+/, ''), trang_thai: 'ung_vien' });
let r = A.phanTichDelphi([c('KN01')], phieu('KN01', [4, 4, 4, 5, 5, 3], [4, 4, 4, 5, 5, 5]))[0];
assert.deepStrictEqual([r.mqi, r.mdqi, r.qqi, r.doi_toi_da, r.n_chuyen_gia, r.icvi], [4.5, 4.5, 0.5, 2, 6, 1]);
assert.ok(Math.abs(r.vqi - 100 / 6) < 1e-9); assert.strictEqual(r.de_xuat, 'khong_dong_thuan', 'Vqi 16,7% và có người đổi 2 mức');
assert.strictEqual(A.phanTichDelphi([c('KN01')], phieu('KN01', [4, 4, 4, 5, 5, 5], [4, 4, 4, 5, 5, 5]).filter((x) => x.vong === 1))[0].de_xuat, 'vong_sau');
r = A.phanTichDelphi([c('X01')], phieu('X01', [4, 4, 4, 4, 4, 4], [4, 4, 4, 4, 4, 4]).map((x) => (x.vong === 1 ? { ...x, ma_chuyen_gia: 'Z' + x.ma_chuyen_gia } : x)))[0];
assert.strictEqual(r.de_xuat, 'vong_sau', 'không ghép được chuyên gia -> không kết luận');
assert.strictEqual(A.phanTichDelphi([c('KN01')], [])[0].de_xuat, 'vong_sau');

r = A.phanTichDelphi([c('X01')], [1, 2, 3, 4, 5].map((i) => ({ ma_tieu_chi: 'X01', ma_chuyen_gia: 'CG' + i, vong: 2, can_thiet: 5, phu_hop: 5, kha_thi: 5, kha_nang_do: 3 })))[0];
assert.strictEqual(r.de_xuat, 'du_tru', 'vòng 2 dưới 6 câu trả lời: dự trữ kể cả khi chưa ghép được Vqi');

// quá 7 tiêu chí/nhóm: giữ 7 theo Mqi, I-CVI, mã; nhóm khác không bị ảnh hưởng
const ds = Array.from({ length: 9 }, (_, i) => 'KN0' + (i + 1));
const nhieu = ds.flatMap((m, i) => phieu(m, Array(6).fill(i === 0 ? 4 : 5), Array(6).fill(i === 0 ? 4 : 5))).concat(phieu('HQ01', Array(6).fill(4), Array(6).fill(4)));
const kq = A.phanTichDelphi(ds.concat('HQ01').map(c), nhieu); const giu = kq.filter((x) => x.de_xuat === 'giu_lai').map((x) => x.ma_tieu_chi);
assert.deepStrictEqual(giu, ['KN02', 'KN03', 'KN04', 'KN05', 'KN06', 'KN07', 'KN08', 'HQ01']);
assert.strictEqual(A.scviAve(kq), 1); assert.strictEqual(A.scviAve([]), null);

// AHP: chỉ gộp chuyên gia đủ mọi ma trận, đúng tập tiêu chí, CR <= 0,10
const H = A.buildAhpHierarchy(['KN01', 'KN02', 'KN03', 'HQ01'].map(c)), it = (a) => a.map((m) => ({ ma_tieu_chi: m }));
const tot = A.buildFullMatrix(3, (i, j) => [[0, 3, 5], [0, 0, 3]][i][j]), hai = A.buildFullMatrix(2, () => 3);
const bo = (e, m = tot) => [{ ma_chuyen_gia: e, ma_tran_key: 'KN', items: it(['KN01', 'KN02', 'KN03']), matrix: m }, { ma_chuyen_gia: e, ma_tran_key: 'GROUP', items: it(['KN', 'HQ']), matrix: hai }];
const HD = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8', 'B1', 'B2'];
const maus = A.buildFullMatrix(3, (i, j) => [[0, 9, 1 / 9], [0, 0, 9]][i][j]);
let g = A.tongHopAhp(H, ['A1', 'A2', 'A3', 'A4', 'A5', 'A6', 'A7', 'A8'].flatMap((e) => bo(e)).concat(bo('B1', maus), bo('B2').slice(0, 1), bo('Z9')), HD); // Z9 không thuộc hội đồng Delphi
assert.strictEqual(g.hop_le.length, 8); assert.strictEqual(g.so_bo, false); assert.ok(Math.abs(g.sumGlobal - 1) < 1e-12); assert.ok(/B1, B2, Z9/.test(g.warnings[0]));
assert.ok(Math.abs(g.globalWeights[0].w_toan_cuc - 0.75 * A.computeWeights(tot).weights[0]) < 1e-12);
// bài nộp khác thứ tự tiêu chí cho cùng kết quả
const dao = bo('A1').map((s) => (s.ma_tran_key === 'KN' ? { ...s, items: it(['KN03', 'KN01', 'KN02']), matrix: [[1, 1 / 5, 1 / 3], [5, 1, 3], [3, 1 / 3, 1]] } : s));
g = A.tongHopAhp(H, dao, HD); assert.ok(Math.abs(g.globalWeights[0].w_cuc_bo - A.computeWeights(tot).weights[0]) < 1e-12); assert.strictEqual(g.so_bo, true, 'dưới 8 người là sơ bộ');
assert.strictEqual(A.tongHopAhp(H, [], HD).sumGlobal, 0, 'chưa có phiếu: tổng 0 nên không lưu được');
assert.strictEqual(A.getRI(11), 1.51);
console.log('✅ kamet_rules_test: Bảng 1.3, I-CVI, dự trữ, tối đa 7 tiêu chí, tổng hợp AHP');

// SPEC-018 đợt 1: quy tắc Delphi/KAMET/I-CVI (Bảng 1.3 và mục 2.4.2 đề cương), tổng hợp AHP. Chạy: node test/kamet_rules_test.js
const assert = require('assert'); const A = require('../ahp-core.js');
const d = A.kametDecision;
[ // [mqi, qqi, vqi, số người rời xa trung vị, kỳ vọng]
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
assert.strictEqual(q({ icvi: 7 / 9 }), 'giu_lai', '7/9 = 0,778 làm tròn 0,78: đạt'); assert.strictEqual(q({ icvi: 0.7749 }), 'loai');
assert.strictEqual(q({ n: 5, kamet: 'loai' }), 'du_tru', 'dưới 6 câu trả lời xét trước'); assert.strictEqual(q({ n: 6 }), 'giu_lai');
assert.strictEqual(q({ mqiKhaThi: 3.49 }), 'du_tru'); assert.strictEqual(q({ mqiKhaThi: 3.5 }), 'giu_lai');
assert.strictEqual(q({ tyLeChuaCoDL: 0.5 }), 'giu_lai'); assert.strictEqual(q({ tyLeChuaCoDL: 0.51 }), 'du_tru');
assert.strictEqual(q({ kamet: 'khong_dong_thuan', icvi: 0.1 }), 'khong_dong_thuan', 'KAMET xét trước I-CVI');

// phiếu thô -> chỉ số, tính tay: vòng 2 = 4,4,4,5,5,5 (vòng 1 người cuối 3 -> đổi 2 mức)
const phieu = (ma, v1, v2, ph = 5, kt = 4, kn = 3) => v1.flatMap((x, i) => [1, 2].map((v) => ({ ma_tieu_chi: ma, ma_chuyen_gia: 'CG0' + (i + 1), vong: v, can_thiet: v === 1 ? x : v2[i], phu_hop: ph, kha_thi: kt, kha_nang_do: kn })));
const c = (ma) => ({ ma_tieu_chi: ma, nhom: ma.replace(/\d+/, ''), trang_thai: 'ung_vien' });
let r = A.phanTichDelphi([c('KN01')], phieu('KN01', [4, 4, 4, 5, 5, 3], [4, 4, 4, 5, 5, 5]))[0];
assert.deepStrictEqual([r.mqi, r.mdqi, r.qqi, r.doi_toi_da, r.n_chuyen_gia, r.icvi], [4.5, 4.5, 0.5, 2, 6, 1]);
assert.ok(Math.abs(r.vqi - 100 / 6) < 1e-9); assert.strictEqual(r.so_roi_xa, 0); assert.strictEqual(r.de_xuat, 'giu_lai', 'Vqi 16,7%, người đổi 2 mức tiến về trung vị (SPEC-036)');
// 12 người, trung vị vòng 2 = 5: hai người 5 -> 3 là rời xa; một người thì vẫn giữ; đổi 1 mức hoặc lùi về phía trung vị không tính
const m12 = (doi) => A.phanTichDelphi([c('KN01')], Array.from({ length: 12 }, (_, i) => i).flatMap((i) => [1, 2].map((v) => ({ ma_tieu_chi: 'KN01', ma_chuyen_gia: 'CG' + i, vong: v, can_thiet: doi[i] ? doi[i][v - 1] : 5, phu_hop: 5, kha_thi: 4, kha_nang_do: 3 }))))[0];
r = m12([[5, 3], [5, 3]]); assert.deepStrictEqual([r.so_roi_xa, r.qqi <= 0.5, r.de_xuat], [2, true, 'khong_dong_thuan']); assert.ok(/rời xa trung vị/.test(r.canh_bao));
r = m12([[5, 3], [5, 4]]); assert.ok(r.vqi >= 15); assert.deepStrictEqual([r.so_roi_xa, r.de_xuat, r.canh_bao], [1, 'giu_lai', null]);
r = m12([[3, 5], [2, 4], [5, 4]]); assert.deepStrictEqual([r.so_roi_xa, r.doi_toi_da, r.de_xuat], [0, 2, 'giu_lai']);
assert.strictEqual(A.phanTichDelphi([c('KN01')], phieu('KN01', [4, 4, 4, 5, 5, 5], [4, 4, 4, 5, 5, 5]).filter((x) => x.vong === 1))[0].de_xuat, 'vong_sau');
r = A.phanTichDelphi([c('X01')], phieu('X01', [4, 4, 4, 4, 4, 4], [4, 4, 4, 4, 4, 4]).map((x) => (x.vong === 1 ? { ...x, ma_chuyen_gia: 'Z' + x.ma_chuyen_gia } : x)))[0];
assert.strictEqual(r.de_xuat, 'vong_sau', 'không ghép được chuyên gia -> không kết luận');
assert.strictEqual(A.phanTichDelphi([c('KN01')], [])[0].de_xuat, 'vong_sau');

r = A.phanTichDelphi([c('X01')], [1, 2, 3, 4, 5].map((i) => ({ ma_tieu_chi: 'X01', ma_chuyen_gia: 'CG' + i, vong: 2, can_thiet: 5, phu_hop: 5, kha_thi: 5, kha_nang_do: 3 })))[0];
assert.strictEqual(r.de_xuat, 'du_tru', 'vòng 2 dưới 6 câu trả lời: dự trữ kể cả khi chưa ghép được Vqi');

// KAMET không cắt số tiêu chí mỗi nhóm (chuyển sang bước chốt danh sách AHP); XR09 (KN09) luôn dự trữ sau vòng 2
const ds = Array.from({ length: 9 }, (_, i) => 'KN0' + (i + 1));
const nhieu = ds.flatMap((m, i) => phieu(m, Array(6).fill(i === 0 ? 4 : 5), Array(6).fill(i === 0 ? 4 : 5))).concat(phieu('HQ01', Array(6).fill(4), Array(6).fill(4)));
const kq = A.phanTichDelphi(ds.concat('HQ01').map(c), nhieu); const giu = kq.filter((x) => x.de_xuat === 'giu_lai').map((x) => x.ma_tieu_chi);
assert.deepStrictEqual(giu, ['KN01', 'KN02', 'KN03', 'KN04', 'KN05', 'KN06', 'KN07', 'KN08', 'HQ01']);
assert.deepStrictEqual([kq[8].de_xuat, /hai mùa/.test(kq[8].canh_bao)], ['du_tru', true]); assert.strictEqual(A.phanTichDelphi([c('KN09')], phieu('KN09', Array(6).fill(5), Array(6).fill(5)).filter((x) => x.vong === 1))[0].de_xuat, 'vong_sau', 'vòng 1 vẫn hỏi tiếp');
r = A.phanTichDelphi([c('KN09')], phieu('KN09', Array(6).fill(5), Array(6).fill(5)).filter((x) => x.vong === 2))[0]; assert.ok(r.vqi === null && r.de_xuat === 'du_tru' && /hai mùa/.test(r.canh_bao), 'không ghép được mã vẫn nêu đúng lý do dự trữ');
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
// SPEC-036: hội đồng trả lời đủ hai vòng; gộp lần nộp cuối; đếm người phải xem lại; cặp mâu thuẫn nhất
assert.deepStrictEqual(A.hoiDongAhp([['B', 1], ['A', 1], ['A', 2], ['C', 2]].map(([m, v]) => ({ ma_chuyen_gia: m, vong: v }))), ['A']);
const lan = (ds, n) => ds.map((s) => ({ ...s, lan_nop: n })), kn = (e, m, n) => lan(bo(e, m).slice(0, 1), n);
g = A.tongHopAhp(H, [...kn('A1', tot, 2), ...lan(bo('A1', maus), 1), ...lan(bo('A2', maus), 1), ...kn('A2', maus, 2), ...lan(bo('A3'), 1), ...lan(bo('Z9', maus), 1)], HD);
assert.deepStrictEqual([g.hop_le, g.phai_xem_lai], [['A1', 'A3'], ['A1', 'A2']]); assert.ok(/A2, Z9/.test(g.warnings[0]));
g = A.tongHopAhp(H, [...lan(bo('A1'), 1), ...kn('A1', maus, 2)], HD); assert.deepStrictEqual(g.hop_le, [], 'lần 2 không đạt thì không quay về lần 1');
{ const m = A.buildFullMatrix(4, (i, j) => [[0, 2, 4, 8], [0, 0, 2, 1 / 4], [0, 0, 0, 2]][i][j]); assert.deepStrictEqual(A.capMauThuanNhat(m, A.computeWeights(m).weights), [1, 3], 'ô 1/4 đáng ra là 4'); }
assert.strictEqual(A.getRI(11), 1.51);
// SPEC-036 C: bộ trọng số bỏ nhóm cấp nước, hoặc lý do không có
{ const ph = HD.flatMap((e) => bo(e)), nhom = (f) => HD.map((m, i) => ({ ma_chuyen_gia: m, nhom_chuyen_gia: f(i) })), x = (p, f) => A.boNhomCapNuoc(H, p, HD, nhom(f));
  const t = (r, l) => { assert.match(r.ly_do, l); }; t(x([], () => 'y_te'), /chưa có chuyên gia AHP/); t(x(ph, (i) => (i ? 'y_te' : null)), /còn 1 chuyên gia chưa ghi nhóm/); t(x(ph, () => 'y_te'), /không có chuyên gia nào thuộc/); t(x(ph, () => 'cap_nuoc'), /mọi chuyên gia/);
  const r = x(ph, (i) => (i < 2 ? 'cap_nuoc' : 'doc_lap')); assert.strictEqual(r.ly_do, null); assert.strictEqual(r.kq.hop_le.length, 8); assert.ok(!r.kq.hop_le.includes('A1') && !r.kq.hop_le.includes('A2')); assert.ok(Math.abs(r.kq.globalWeights.reduce((a, w) => a + w.w_toan_cuc, 0) - 1) < 1e-9); }
console.log('✅ kamet_rules_test: Bảng 1.3, I-CVI, dự trữ, ổn định, tổng hợp AHP');

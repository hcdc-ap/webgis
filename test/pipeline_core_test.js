const assert = require('assert'); const { assess } = require('../pipeline-core.js');
const { requiredAhp, ahpComplete } = require('../pipeline-core.js');
const E = Array.from({ length: 10 }, (_, i) => ({ ma: 'CG' + String(i + 1).padStart(2, '0'), active: true }));
const codes = E.map((e) => e.ma), crit = (st, extra) => [{ ma: 'KN01', nhom: 'KN', trang_thai: st }, { ma: 'KN02', nhom: 'KN', trang_thai: 'giu_lai' }].concat(extra || []);
const cells = (cs, ks) => cs.flatMap((c) => ks.map((k) => c + '|' + k));
const subs = (cs, items) => cs.map((c) => ({ ma: c, key: 'KN', items }));
const id = (s) => (assess(s).next || {}).id, st = (s, i) => assess(s).steps.find((x) => x.id === i).status;
let S = { experts: E, r1: [], r2: [], criteria: crit('ung_vien'), chotAhpAt: 1, ahp: [], weightsCount: 0, pointsWithR: 0 };
assert.strictEqual(id(S), 'import1'); assert.strictEqual(st(S, 'kamet'), 'blocked');
S = { ...S, r1: codes }; assert.strictEqual(id(S), 'kamet'); assert.strictEqual(st(S, 'kamet'), 'gate');
// sau chốt: có tiêu chí vòng sau -> chờ vòng 2
S = { ...S, criteria: crit('vong_sau') }; assert.strictEqual(st(S, 'kamet'), 'waiting'); assert.strictEqual(st(S, 'ahp'), 'blocked');
// SPEC-025 (5.10): dưới 6 câu trả lời thì chờ; từ 6 thì chờ admin duyệt và nói rõ còn thiếu
const v2 = (n) => ({ ...S, r2: codes.slice(0, n), r2cells: cells(codes.slice(0, n), ['KN01']) });
assert.strictEqual(st(v2(5), 'kamet'), 'waiting'); [6, 9].forEach((n) => { assert.strictEqual(st(v2(n), 'kamet'), 'gate'); assert.ok(assess(v2(n)).next.detail.includes(n + '/10 phiếu') && /ĐÓNG vòng 2/.test(assess(v2(n)).next.detail)); });
const haiTC = crit('vong_sau', [{ ma: 'HQ02', nhom: 'HQ', trang_thai: 'vong_sau' }]);
assert.strictEqual(st({ ...S, criteria: haiTC, r2: codes, r2cells: cells(codes, ['KN01']).concat(cells(codes.slice(0, 5), ['HQ02'])) }, 'kamet'), 'waiting', 'một tiêu chí mới có 5 câu trả lời');
assert.strictEqual(st({ ...S, r2: ['X1', 'X2', 'X3'], r2cells: cells(codes.slice(0, 5).concat(['X1', 'X2', 'X3']), ['KN01']) }, 'kamet'), 'waiting', 'người ngoài hội đồng không tính');
assert.strictEqual(st({ ...S, r1: codes.slice(0, 5), r2: codes.slice(0, 5), r2cells: cells(codes.slice(0, 5), ['KN01']) }, 'kamet'), 'gate', 'hội đồng dưới 6 người nộp đủ');
// đủ phiếu -> gate
S = { ...S, r2: codes, r2cells: cells(codes, ['KN01']) }; assert.strictEqual(st(S, 'kamet'), 'gate');
// thêm tiêu chí vòng sau thứ 2 mà chưa ai chấm -> KHÔNG được coi là đủ phiếu (đủ mã chuyên gia nhưng thiếu ô)
assert.strictEqual(st({ ...S, criteria: crit('vong_sau', [{ ma: 'HQ02', nhom: 'HQ', trang_thai: 'vong_sau' }]) }, 'kamet'), 'waiting');
// đã chốt vòng 2 mà vẫn vong_sau (vqi đã có) -> blocked, cần quyết định của hội đồng
S = { ...S, criteria: [{ ma: 'KN01', nhom: 'KN', trang_thai: 'vong_sau', vqi: 20 }, { ma: 'KN02', nhom: 'KN', trang_thai: 'giu_lai' }] }; assert.strictEqual(st(S, 'kamet'), 'blocked');
// KAMET xong -> chờ AHP
S = { ...S, criteria: crit('giu_lai') }; assert.strictEqual(st(S, 'kamet'), 'done'); assert.strictEqual(id(S), 'ahp'); assert.strictEqual(st(S, 'ahp'), 'waiting');
assert.strictEqual(st({ ...S, chotAhpAt: null }, 'ahp'), 'blocked', 'SPEC-036: chưa chốt danh sách thì chưa mở AHP'); assert.strictEqual(st({ ...S, chotAhpAt: undefined, ahpSubs: subs(codes, ['KN01', 'KN02']) }, 'ahp'), 'blocked');
const ITEMS = ['KN01', 'KN02'];
S = { ...S, ahpSubs: subs(codes.slice(0, 7), ITEMS) }; assert.strictEqual(st(S, 'ahp'), 'waiting');
// người ngoài hội đồng nộp thì không tính; ma trận có tập mục cũ (KN01,KN03) không tính
assert.strictEqual(st({ ...S, ahpSubs: subs(['CG98', 'CG99'].concat(codes.slice(0, 7)), ITEMS) }, 'ahp'), 'waiting');
assert.strictEqual(st({ ...S, ahpSubs: subs(codes, ['KN01', 'KN03']) }, 'ahp'), 'waiting');
// đủ 8 người hợp lệ: admin được đóng dù hội đồng có 10; hội đồng dưới 8 người nộp đủ thì xong nhưng gắn nhãn sơ bộ
assert.strictEqual(st({ ...S, ahpSubs: subs(codes.slice(0, 8), ITEMS) }, 'ahp'), 'done');
assert.ok(/SƠ BỘ/.test(assess({ ...S, r1: codes.slice(0, 7) }).steps.find((x) => x.id === 'ahp').detail));
// hai trạng thái mới là đã kết luận: không chặn AHP
assert.strictEqual(st({ ...S, criteria: crit('giu_lai', [{ ma: 'HQ02', nhom: 'HQ', trang_thai: 'du_tru' }, { ma: 'HQ03', nhom: 'HQ', trang_thai: 'khong_dong_thuan' }]) }, 'kamet'), 'done');
S = { ...S, ahpSubs: subs(codes, ITEMS), lastAhpAt: 100 }; assert.strictEqual(st(S, 'ahp'), 'done'); assert.strictEqual(st(S, 'weights'), 'gate');
// trọng số cũ hơn phiếu AHP cuối -> vẫn phải lưu lại
S = { ...S, weightsCount: 8, weightsAt: 50 }; assert.strictEqual(st(S, 'weights'), 'gate');
S = { ...S, weightsAt: 150 }; assert.strictEqual(st(S, 'weights'), 'done'); assert.strictEqual(id(S), 'scoring'); assert.strictEqual(st(S, 'scoring'), 'ready');
// chấm điểm cũ hơn trọng số -> chạy lại
S = { ...S, pointsWithR: 1323, lastScoringAt: 120 }; assert.strictEqual(st(S, 'scoring'), 'ready');
S = { ...S, lastScoringAt: 200 }; assert.strictEqual(st(S, 'scoring'), 'done'); assert.strictEqual(id(S), 'validation');
S = { ...S, lastValidationAt: 150 }; assert.strictEqual(st(S, 'validation'), 'ready');
S = { ...S, lastValidationAt: 250 }; assert.strictEqual(st(S, 'validation'), 'done'); assert.strictEqual(id(S), 'report');
// ít hơn 2 tiêu chí giữ lại -> chặn AHP
assert.strictEqual(st({ ...S, criteria: [{ ma: 'KN01', nhom: 'KN', trang_thai: 'giu_lai' }, { ma: 'KN02', nhom: 'KN', trang_thai: 'loai' }] }, 'ahp'), 'blocked');
// 2 nhóm: cần ma trận GROUP + từng nhóm >=2 tiêu chí
const two = [{ ma: 'KN01', nhom: 'KN', trang_thai: 'giu_lai' }, { ma: 'KN02', nhom: 'KN', trang_thai: 'giu_lai' }, { ma: 'HQ01', nhom: 'HQ', trang_thai: 'giu_lai' }];
assert.deepStrictEqual(requiredAhp(two), { GROUP: ['HQ', 'KN'], KN: ['KN01', 'KN02'] });
assert.deepStrictEqual(ahpComplete(['CG01'], [{ ma: 'CG01', key: 'KN', items: ['KN02', 'KN01'] }], requiredAhp(two)), [], 'thiếu GROUP');
assert.deepStrictEqual(ahpComplete(['CG01'], [{ ma: 'CG01', key: 'KN', items: ['KN02', 'KN01'] }, { ma: 'CG01', key: 'GROUP', items: ['KN', 'HQ'] }], requiredAhp(two)), ['CG01']);
// SPEC-019: mở bảng chỉ tự chạy bước tính toán, không bao giờ tự chốt
const { tuChay } = require('../pipeline-core.js');
['import1', 'kamet', 'ahp', 'weights', 'report'].forEach((i) => ['done', 'ready', 'gate', 'waiting', 'blocked'].forEach((t) => assert.strictEqual(tuChay({ id: i, status: t }), false)));
['scoring', 'validation'].forEach((i) => { assert.ok(tuChay({ id: i, status: 'ready' })); assert.ok(!tuChay({ id: i, status: 'blocked' })); }); assert.ok(!tuChay(null));
// SPEC-036: cơ cấu hội đồng, cấp nước không quá 1/3
const { coCauNhom } = require('../pipeline-core.js'), nh = (a) => coCauNhom(a.map((g) => ({ nhom: g })));
assert.deepStrictEqual(nh(['cap_nuoc', 'y_te', 'doc_lap']), { n: 3, capNuoc: 1, chuaGhi: 0, vuot: false }); assert.strictEqual(nh(['cap_nuoc', 'cap_nuoc', 'y_te', 'y_te', 'doc_lap']).vuot, true);
assert.deepStrictEqual(nh([null, undefined]), { n: 2, capNuoc: 0, chuaGhi: 2, vuot: false }); assert.strictEqual(nh([]).vuot, false);
// SPEC-036 B: hội đồng AHP đủ hai vòng; CR cao chưa tính là xong; hết lượt thì không chờ nữa; danh sách chốt hết hiệu lực khi tiêu chí đổi
const { chotAhp } = require('../pipeline-core.js');
{
  const T = { experts: E, r1: codes, r2: codes, criteria: crit('giu_lai'), chotAhpAt: 1 }, sb = (cs, cr, lan) => cs.map((c) => ({ ma: c, key: 'KN', items: ITEMS, cr, lan })), b = (x) => assess({ ...T, ...x }).steps.find((o) => o.id === 'ahp');
  assert.strictEqual(b({ ahpSubs: sb(codes.slice(0, 8), 0.05, 1), r2: codes.slice(1) }).status, 'waiting', 'chỉ 7 người đủ hai vòng'); assert.match(b({ r2: codes.slice(1) }).detail, /0\/9/);
  assert.strictEqual(b({ ahpSubs: sb(codes, 0.3, 1) }).status, 'waiting');
  const x = b({ ahpSubs: sb(codes.slice(0, 7), 0.1, 1).concat(sb(codes.slice(7), 0.3, 1)) }); assert.strictEqual(x.status, 'waiting', 'còn 3 người được xem lại');
  const y = b({ ahpSubs: sb(codes.slice(0, 7), 0.1, 1).concat(sb(codes.slice(7), 0.3, 1), sb(codes.slice(7), 0.2, 2)) }); assert.strictEqual(y.status, 'done'); assert.match(y.detail, /SƠ BỘ/);
  const z = b({ ahpSubs: sb(codes, 0.3, 1).concat(sb(codes, 0.2, 2)) }); assert.strictEqual(z.status, 'blocked', 'không ai hợp lệ và hết lượt'); assert.match(z.detail, /Cả 10 chuyên gia đã dùng lần xem lại/);
  assert.match(b({ ahpSubs: sb(codes, 0.3, 1).concat(sb(codes.slice(0, 2), 0.2, 2)) }).detail, /2 người đã xem lại mà chưa đạt/);
  const L = (giu, luc = '2027-03-01T00:00:00Z') => [{ chot_ahp_luc: luc, danh_sach_ahp: { tieu_chi: giu.map((ma) => ({ ma, giu: true })).concat({ ma: 'KN05', giu: false }) } }];
  assert.strictEqual(chotAhp(L(['KN02', 'KN01']), crit('giu_lai')), Date.parse('2027-03-01')); assert.strictEqual(chotAhp(L(['KN01']), crit('giu_lai')), null); assert.strictEqual(chotAhp(L(['KN01', 'KN02'], null), crit('giu_lai')), null);
  assert.strictEqual(chotAhp([{ chot_ahp_luc: 'x', danh_sach_ahp: null }], crit('giu_lai')), null); assert.strictEqual(chotAhp(L([]), []), null);
}
console.log('✅ pipeline-core: tất cả đạt');

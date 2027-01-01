// SPEC-022: lõi báo cáo Mẫu số 03 (TT 67/2026/TT-BYT). Không cần DB.
const assert = require('assert'), fs = require('fs'), path = require('path');
const C = require('../report-core.js');
const TAGS = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'mau03_tags.json'), 'utf8')); // thẻ có trong mẫu Google Docs
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ' + name); } catch (e) { fail++; console.log('  LỖI ' + name + '\n      ' + e.message); } };

const thresholds = new Map([['coli_tong', 0], ['ecoli', 0], ['mau', 15], ['muivi', 0], ['do_duc', 2], ['asen', 0.01], ['pec', 2], ['amoni', 1], ['fe', 0.3]].map(([k, m]) => [k, { limit_min: null, limit_max: m }]));
thresholds.set('ph', { limit_min: 6, limit_max: 8.5 }); thresholds.set('clo_du', { limit_min: 0.2, limit_max: 1 });
const params = C.NHOM_A.map((a) => ({ key: a[1], name: a[2] })).concat([{ key: 'fe', name: 'Sắt (Fe)' }]);
const u = (ma, cap, x) => Object.assign({ maphuong: ma, csccn_name: 'CS ' + ma, mode: 'noikiem', capacity: cap, total_households: 100, is_active: true, operational_status: 'active' }, x);
const units = [u('a', 999), u('b', 1000), u('c', 15000, { total_households: null }), u('d', 30000), u('cu', 50000, { is_active: false, operational_status: 'merged_pipeline' }), { maphuong: 'PhuongX', csccn_name: 'Phường X', mode: 'ngoaikiem' }];
const SACH = { coli_tong: 0, ecoli: 0, mau: 1, muivi: '0', ph: 7, do_duc: 0.5, asen: 0.001, clo_du: 0.5, pec: 1, amoni: 0.1 };
const m = (ma, ngay, x) => Object.assign({ maphuong_temp: ma, sampling_date: ngay, danh_gia_tu_dong: 'Đạt', status: 'approved' }, SACH, x);
const run = (reports, x) => C.buildMau03(Object.assign({ reports, units, thresholds, params, danSoTinh: 10000, nam: 2026, homNay: new Date(2026, 11, 28) }, x));

t('đủ đúng tập thẻ của mẫu, mọi giá trị là chuỗi, không có undefined/NaN', () => {
  [run([]), run([m('a', '2026-01-05'), m('PhuongX', '2026-02-01')])].forEach(({ tags }) => {
    assert.deepStrictEqual(Object.keys(tags).sort(), TAGS);
    Object.entries(tags).forEach(([k, v]) => assert.ok(typeof v === 'string' && !/undefined|NaN|null/.test(v), k + ' = ' + v));
  });
});
t('biên kỳ: 15/12 năm trước và 14/12 thuộc kỳ; 14/12 năm trước và 15/12 không thuộc; nhận Date UTC', () => {
  assert.strictEqual(run([m('a', '2025-12-14'), m('a', '2025-12-15'), m('a', new Date('2026-12-14')), m('a', new Date('2026-12-15'))]).tags.NOK_MAU, '2');
});
t('defaultYear: kỳ đã kết thúc gần nhất', () => {
  assert.strictEqual(C.defaultYear(new Date(2026, 11, 14)), 2025);
  assert.strictEqual(C.defaultYear(new Date(2026, 11, 15)), 2026);
  assert.strictEqual(C.defaultYear(new Date(2027, 0, 5)), 2026);
});
t('biên bậc công suất 999 / 1.000 / 15.000 / 30.000; thiếu công suất không rơi vào bậc 1', () => {
  assert.deepStrictEqual([999, 1000, 14999, 15000, 29999, 30000, null, 0].map((c) => C.bacCongSuat({ capacity: c })), [1, 2, 2, 3, 3, 4, 0, 0]);
});
t('số mẫu tối thiểu theo Điều 4', () => assert.deepStrictEqual([999, 1000, 15000, 30000, 44999, 45000, 300000].map(C.soMauToiThieu), [2, 3, 4, 4, 4, 5, 22]));
t('tháng của kỳ: 15/12 → 0, 14/01 → 0, 15/01 → 1, 14/12 → 11', () => assert.deepStrictEqual(['2025-12-15', '2026-01-14', '2026-01-15', '2026-12-14'].map(C.thangTrongKy), [0, 0, 1, 11]));
t('danh mục chỉ đếm cơ sở hoạt động; mẫu cũ của cơ sở đã sáp nhập vẫn vào đúng bậc (SPEC-013)', () => {
  const { tags } = run([m('cu', '2026-03-01')]);
  assert.strictEqual(tags.PT_DV, '4'); assert.strictEqual(tags.CONG_SUAT_TK, '46.999');
  assert.strictEqual(tags.NOK_MAU_4, '1'); assert.strictEqual(tags.NOK_DV_4, '1');
});
t('thiếu số hộ: để trống bậc, có ghi chú, không ghi 0', () => {
  const { tags } = run([]);
  assert.strictEqual(tags.PT_HO, '300'); assert.strictEqual(tags.PT_HO_3, ''); assert.ok(/thiếu ở 1\/4/.test(tags.PT_HO_GHICHU));
});
t('thiếu toàn bộ công suất: tổng để trống, không ghi 0', () => {
  const x = run([], { units: [u('a', null), u('b', null)] }).tags;
  assert.ok(!/\d/.test(x.CONG_SUAT_TK)); assert.ok(/chưa gồm 2 đơn vị/.test(x.LUU_Y_CONG_SUAT));
});
t('số dân: không có hệ số thì in số hộ, không in tỷ lệ; có hệ số thì ước tính và nói rõ', () => {
  const a = run([]).tags; assert.strictEqual(a.SO_DAN, '300 hộ'); assert.ok(!/\d/.test(a.TYLE_DAN));
  const b = run([], { nguoiMoiHo: 3.5 }).tags; assert.strictEqual(b.SO_DAN, '1.050'); assert.strictEqual(b.TYLE_DAN, '10,5'); assert.ok(/^Ước tính/.test(b.LUU_Y_DAN));
});
t('mẫu chưa đánh giá không tính là đạt hay không đạt', () => {
  const { tags } = run([m('b', '2026-01-05'), m('b', '2026-01-06', { danh_gia_tu_dong: 'Chưa đánh giá' })]);
  assert.strictEqual(tags.NOK_MAU_2, '2'); assert.strictEqual(tags.NOK_DAT_2, '1 (50%)'); assert.strictEqual(tags.NOK_KDAT_2, '0'); assert.ok(/1 mẫu chưa đánh giá/.test(tags.LUU_Y_NOI_KIEM));
});
t('thông số không đạt: tỷ lệ chia cho số mẫu có xét nghiệm; ngoài nhóm A vào dòng khác', () => {
  const { tags } = run([m('d', '2026-01-05', { danh_gia_tu_dong: 'Không đạt', clo_du: 0.1, fe: 0.5 }), m('d', '2026-01-06'), m('d', '2026-01-07', { clo_du: null })]);
  assert.strictEqual(tags.NOK_CLO_4, '1 (50%)'); assert.strictEqual(tags.NOK_KHAC_4, 'Sắt (Fe): 1 (100%)'); assert.strictEqual(tags.NOK_COLI_4, '0');
  assert.strictEqual(tags.NOK_THONGSO, 'Clo dư tự do: 1 (50%); Sắt (Fe): 1 (100%)');
});
t('mẫu ĐẠT có một thông số lệch ngưỡng không bị đếm vào thông số không đạt; mẫu không đạt không rõ thông số được nêu', () => {
  const { tags } = run([m('a', '2026-01-05', { ph: 9 }), m('a', '2026-01-06', { danh_gia_tu_dong: 'Không đạt' })]);
  assert.strictEqual(tags.NOK_PH_1, '0'); assert.strictEqual(tags.NOK_KHAC_1, 'Không rõ thông số: 1 (50%)');
});
t('ngoại kiểm: mode theo units; có maquan thì vào bậc, không có thì vào Ghi chú; bậc trống không ghi 0', () => {
  const chua = run([m('phuongx', '2026-01-05'), m('phuongx', '2026-01-06', { danh_gia_tu_dong: 'Không đạt', ph: 9 })]).tags;
  assert.strictEqual(chua.NGK_MAU, '2'); assert.strictEqual(chua.NGK_MAU_1, ''); assert.ok(/^2 mẫu \(đạt 1, không đạt 1\)/.test(chua.NGK_GHICHU));
  assert.ok(!/\d/.test(chua.GS_DV)); assert.ok(/pH: 1/.test(chua.LUU_Y_NGOAI_KIEM));
  const co = run([m('phuongx', '2026-01-05', { maquan: 'B' }), m('phuongx', '2026-01-06')]).tags;
  assert.strictEqual(co.NGK_MAU_2, '1'); assert.strictEqual(co.NGK_MAU_1, ''); assert.strictEqual(co.GS_DV, '1'); assert.ok(/^1 mẫu/.test(co.NGK_GHICHU));
});
t('tổng các cột cộng phần chưa xếp bậc bằng tổng mẫu; mẫu lạ đơn vị được báo', () => {
  const { tags, tongMau } = run([m('a', '2026-01-05'), m('b', '2026-01-05'), m('d', '2026-01-05'), m('la', '2026-01-05')]);
  assert.strictEqual(tongMau, 4); assert.strictEqual([1, 2, 3, 4].reduce((s, b) => s + Number(tags['NOK_MAU_' + b]), 0), 3);
  assert.ok(/1 mẫu trong kỳ có đơn vị lấy mẫu không thuộc danh mục/.test(tags.LUU_Y_NOI_KIEM));
});
t('tần suất nhóm A: đủ 12 tháng, đủ số mẫu tối thiểu, đủ thông số', () => {
  const ds = [];
  for (let i = 0; i < 12; i++) { const d = new Date(Date.UTC(2025, 11 + i, 20)); ds.push(m('a', d), m('a', d)); if (i) ds.push(m('b', d)); }
  let { tags } = run(ds);
  assert.strictEqual(tags.TSA_DV_1, '1'); assert.strictEqual(tags.TSA_DUNG_1, '24 (100%)');
  assert.strictEqual(tags.TSA_DV_2, '0', 'thiếu 1 tháng'); assert.strictEqual(tags.TSA_KDUNG_2, '11 (100%)', 'bậc 2 cần 3 mẫu/tháng');
  ds[0] = m('a', '2025-12-20', { asen: null }); tags = run(ds).tags;
  assert.strictEqual(tags.TSA_KDUNG_1, '2 (8,33%)', 'thiếu Asen làm cả 2 mẫu tháng đó không đúng quy định'); assert.ok(/Asen: 1/.test(tags.LUU_Y_TAN_SUAT));
});
t('SPEC-023 mục Đ: câu và số đổi theo dữ liệu, nêu đơn vị, hướng xử lý theo thông số', () => {
  const X = { danh_gia_tu_dong: 'Không đạt' }, ds = [m('PhuongX', '2026-01-05', { maquan: 'b' }), m('PhuongX', '2026-01-06', { maquan: 'd', do_duc: 5, ...X }), m('PhuongX', '2026-01-07', { maquan: 'd', do_duc: 5, ...X })];
  const { NHAN_XET: n, KIEN_NGHI: k } = run(ds).tags;
  assert.ok(n.includes('2/4 đơn vị cấp nước với 3 mẫu nước: đạt quy chuẩn 1 (33,33%), không đạt 2 (66,67%)'), n);
  assert.ok(n.includes('Độ đục 2 mẫu') && n.includes('CS d (2 mẫu)') && n.includes('4 đơn vị chưa có kết quả nội kiểm') && !n.includes('có kết quả nội kiểm trên hệ thống với') && k.includes('bổ sung kết quả nội kiểm'), n + k);
  assert.ok(/công đoạn lọc/.test(k) && !/khử trùng|pH/.test(k), k);
  const s = run(ds.concat(m('PhuongX', '2026-01-08', { maquan: 'a', clo_du: 0, ph: 9, ...X }))).tags;
  assert.ok(s.NHAN_XET.includes('3/4 đơn vị') && /khử trùng/.test(s.KIEN_NGHI) && /điều chỉnh pH/.test(s.KIEN_NGHI));
  assert.ok(/nguồn nước và công nghệ/.test(run([m('PhuongX', '2026-01-08', { maquan: 'a', asen: 1, ...X })]).tags.KIEN_NGHI));
});
t('SPEC-023: mẫu chưa đánh giá không thành "đạt 0"; đơn vị trùng tên không bị gộp; đơn vị ngừng hoạt động không làm tỷ số vượt danh mục', () => {
  const ng = (ma, x) => m('PhuongX', '2026-01-05', Object.assign({ maquan: ma }, x)), X = { danh_gia_tu_dong: 'Không đạt', do_duc: 5 };
  const c = run([ng('a', { danh_gia_tu_dong: 'Chưa đánh giá' })]).tags.NHAN_XET; assert.ok(c.includes('1 mẫu nước: chưa đánh giá 1.') && !/đạt quy chuẩn/.test(c), c);
  const trung = run([ng('a', X), ng('b', X)], { units: units.map((x) => (['a', 'b'].includes(x.maphuong) ? { ...x, csccn_name: 'Trùng' } : x)) }).tags.NHAN_XET;
  assert.ok(trung.includes('Trùng (1 mẫu), Trùng (1 mẫu)'), trung);
  const cu = run([ng('cu'), ng('a'), ng('b'), ng('c'), ng('d')]).tags; assert.ok(!/5\/4/.test(cu.NHAN_XET) && cu.NHAN_XET.includes('ngoại kiểm ' + cu.GS_DV), cu.NHAN_XET);
});
t('SPEC-023: không có mẫu thì để rỗng; mọi mẫu đạt thì không có câu không đạt, không kiến nghị khắc phục', () => {
  const r = run([]).tags; assert.strictEqual(r.NHAN_XET + r.KIEN_NGHI, '');
  const s = run([m('PhuongX', '2026-01-05', { maquan: 'b' }), m('a', '2026-01-05')]).tags;
  assert.ok(!/có mẫu không đạt|Thông số không đạt/.test(s.NHAN_XET) && !/khắc phục/.test(s.KIEN_NGHI), s.NHAN_XET + s.KIEN_NGHI);
});
t('SPEC-023: tháng thiếu là dưới một nửa tháng nhiều nhất, gộp tháng liền nhau, năm lấy từ kỳ', () => {
  const ds = []; // a, b nộp cả 12 tháng; c, d chỉ 9 tháng đầu; tháng 10-12 chỉ còn a
  for (let i = 0; i < 12; i++) { const d = new Date(Date.UTC(2025, 11 + i, 20)); ['a', 'b', 'c', 'd'].forEach((c, j) => { if (i < 9 || j < 1) ds.push(m(c, d)); }); }
  assert.ok(run(ds).tags.NHAN_XET.includes('số liệu nội kiểm từ 15/09/2026 đến 14/12/2026 chưa đầy đủ'), run(ds).tags.NHAN_XET);
  const nua = run(ds.concat([9, 10, 11].map((i) => m('b', new Date(Date.UTC(2025, 11 + i, 20)))))).tags; // đúng một nửa: không coi là thiếu
  assert.ok(!/chưa đầy đủ/.test(nua.NHAN_XET) && nua.NHAN_XET.includes('2 đơn vị đã nộp nhưng thiếu kết quả ít nhất một tháng'), nua.NHAN_XET); // SPEC-024: c, d thiếu 3 tháng
  assert.ok(run(ds.filter((x) => x.sampling_date >= new Date('2026-01-15'))).tags.NHAN_XET.includes('15/12/2025 đến 14/01/2026; 15/09/2026'));
});
t('SPEC-023: đơn vị chưa nộp và thiếu thông số nhóm A được nêu', () => {
  const s = run([m('a', '2026-01-05', { asen: null })]).tags;
  assert.ok(/3 đơn vị chưa có kết quả nội kiểm/.test(s.NHAN_XET) && /1 mẫu nội kiểm chưa đủ thông số nhóm A, thiếu nhiều nhất là Asen \(1 mẫu\)/.test(s.NHAN_XET) && /chú ý Asen/.test(s.KIEN_NGHI), s.NHAN_XET);
});
const K = { danh_gia_tu_dong: 'Không đạt' }, ngay = (i) => new Date(Date.UTC(2025, 11 + i, 20));
t('SPEC-024: mẫu của đơn vị ngừng hoạt động không sinh câu "0/4 đơn vị với 1 mẫu"', () => {
  const n = run([m('cu', '2026-03-01')]).tags.NHAN_XET;
  assert.ok(!/0\/4/.test(n) && n.includes('Có 1 đơn vị cấp nước, trong đó 1 đơn vị không còn trong danh mục hoạt động, có kết quả nội kiểm trên hệ thống với 1 mẫu'), n);
  assert.ok(run([m('a', '2026-03-01')]).tags.NHAN_XET.includes('Có 1/4 đơn vị cấp nước có kết quả'));
  const la = run([m('la', '2026-03-01', { _mode: 'noikiem' })]).tags.NHAN_XET; assert.ok(la.includes('- Kết quả nội kiểm trên hệ thống với 1 mẫu'), la);
});
t('SPEC-024: kỳ chưa kết thúc chỉ xét tháng đã xong; biên ngày 14/15', () => {
  const du = ['a', 'b', 'c', 'd'].map((c) => m(c, ngay(0)));
  const s14 = run(du, { homNay: new Date(2026, 0, 14) }).tags, s15 = run(du, { homNay: new Date(2026, 0, 15) }).tags;
  [s14, s15].forEach((s) => assert.ok(!/chưa đầy đủ|đã nộp nhưng thiếu/.test(s.NHAN_XET) && !/bổ sung kết quả/.test(s.KIEN_NGHI), s.NHAN_XET));
  assert.ok(s14.NHAN_XET.startsWith('- Kỳ báo cáo chưa kết thúc, số liệu tính đến ngày 14/01/2026.'), s14.NHAN_XET);
  assert.ok(!/chưa có kết quả nội kiểm/.test(run([du[0]], { homNay: new Date(2026, 0, 14) }).tags.NHAN_XET), 'chưa có tháng nào kết thúc');
  assert.ok(/3 đơn vị chưa có kết quả nội kiểm/.test(run([du[0]], { homNay: new Date(2026, 0, 15) }).tags.NHAN_XET));
  assert.ok(/chưa kết thúc/.test(run(du, { homNay: new Date(2026, 11, 14) }).tags.NHAN_XET) && !/chưa kết thúc/.test(run(du, { homNay: new Date(2026, 11, 15) }).tags.NHAN_XET));
});
t('SPEC-024: một đơn vị nộp thiếu tháng được nêu dù số liệu chung vẫn đủ', () => {
  const ds = []; for (let i = 0; i < 12; i++) ['a', 'b', 'c', 'd'].forEach((c) => { if (c !== 'd' || !i) ds.push(m(c, ngay(i))); });
  const s = run(ds).tags; assert.ok(s.NHAN_XET.includes('1 đơn vị đã nộp nhưng thiếu kết quả ít nhất một tháng') && /bổ sung kết quả nội kiểm/.test(s.KIEN_NGHI), s.NHAN_XET);
  const du = run(ds.concat(Array.from({ length: 11 }, (_, i) => m('d', ngay(i + 1))))).tags; assert.ok(!/đã nộp nhưng thiếu/.test(du.NHAN_XET) && !/bổ sung kết quả/.test(du.KIEN_NGHI), du.NHAN_XET);
});
t('SPEC-024: mẫu không đạt không rõ thông số được nêu ở cả ngoại kiểm và nội kiểm', () => {
  const s = run([m('PhuongX', '2026-01-05', { maquan: 'a', do_duc: 5, ...K }), m('PhuongX', '2026-01-06', { maquan: 'a', ...K }), m('a', '2026-01-05', K)]).tags.NHAN_XET;
  assert.ok(s.includes('Độ đục 1 mẫu, không rõ thông số 1 mẫu') && s.includes('Thông số không đạt: không rõ thông số 1 mẫu'), s);
});
t('SPEC-024: clo dư cao không bị khuyên duy trì clo dư; mùi ghi "Không" không bị tính là vượt', () => {
  const k = run([m('PhuongX', '2026-01-05', { maquan: 'a', clo_du: 3, ...K })]).tags.KIEN_NGHI; assert.ok(/giữ clo dư trong giới hạn/.test(k) && !/duy trì clo dư/.test(k), k);
  const s = run([m('PhuongX', '2026-01-05', { maquan: 'a', do_duc: 5, muivi: 'Không', ...K })]).tags; assert.ok(!/Mùi/.test(s.NHAN_XET + s.NGK_THONGSO) && !/nguồn nước/.test(s.KIEN_NGHI), s.NHAN_XET);
});
t('SPEC-032: mẫu không có trạng thái cũng được nêu là chờ duyệt', () => assert.ok(/1 mẫu đang chờ duyệt/.test(run([m('a', '2026-01-05', { status: null })]).tags.LUU_Y_NOI_KIEM)));
t('mẫu chờ duyệt được tính và được nêu', () => assert.ok(/1 mẫu đang chờ duyệt/.test(run([m('a', '2026-01-05', { status: 'pending' })]).tags.LUU_Y_NOI_KIEM)));
t('nối dây: report-core.js nạp sau 2 lõi phụ thuộc, trước app.js; chỉ còn Mẫu 03; không còn mã báo cáo cũ', () => {
  const h = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8'), a = fs.readFileSync(path.join(__dirname, '../app.js'), 'utf8');
  const p = (f) => { const i = h.search(new RegExp(f + '\\.js\\?v=\\w+')); assert.ok(i > 0, f); return i; };
  assert.ok(p('csccn-core') < p('report-core') && p('water-value-core') < p('report-core') && p('report-core') < p('src="app'));
  assert.ok(!/templateSelect/.test(h + a) && !/aggregateReportData|createHealthReport|DriveApp/.test(a));
});
console.log(`report_core_test: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);

// Kiểm thử delphi-import-core.js với tiêu đề thật dự kiến của Google Form (điểm tổng hợp) + đối chiếu với công cụ Python.
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), cp = require('child_process');
const Core = require('../delphi-import-core.js');
const G1 = 'Nhóm 1 – Khả năng xảy ra suy giảm chất lượng nước:\n', G2 = 'Nhóm 2 – Hậu quả đối với cộng đồng:  \n', G3 = 'Nhóm 3 – Độ bao phủ giám sát: \n';
const FORM = [G1 + 'Vị trí cuối mạng  ', G1 + ' Áp lực nước yếu  ', G1 + ' Thời gian lưu nước dài (nước chết)  ', G1 + ' Tuổi/vật liệu đường ống cũ ',
  G1 + ' Điểm bất lợi thủy lực  ', G1 + ' Lấy qua Bể chứa trung gian  ', G1 + ' Nguồn giếng khoan ', G1 + ' Gần nguồn ô nhiễm/xâm nhập mặn  ',
  G1 + ' Biến động chất lượng theo mùa  ', G1 + ' Khu vực có Khiếu nại/phản ánh của người dân  ', G1 + ' Khu vực mới đấu nối/mở rộng mạng  ',
  G2 + 'Dân số/mật độ dân cư phục vụ  ', G2 + 'Khoảng cách đến các cơ sở tập trung nhóm dân số dễ bị tổn thương (cơ sở y tế, giáo dục)  ',
  G2 + 'Trọng số ca bệnh đường tiêu hóa ', G3 + 'Vùng mù (khu vực chưa có điểm giám sát) ', G3 + ' Khoảng cách/mật độ điểm giám sát '];
const CRIT = [['KN01', 'KN', 'Vị trí cuối mạng'], ['KN02', 'KN', 'Áp lực nước yếu'], ['KN03', 'KN', 'Thời gian lưu nước dài (nước chết)'], ['KN04', 'KN', 'Tuổi/vật liệu đường ống cũ'],
  ['KN05', 'KN', 'Điểm bất lợi thủy lực'], ['KN06', 'KN', 'Lấy qua bể chứa trung gian'], ['KN07', 'KN', 'Nguồn giếng khoan'], ['KN08', 'KN', 'Gần nguồn ô nhiễm/xâm nhập mặn'],
  ['KN09', 'KN', 'Biến động chất lượng theo mùa'], ['KN10', 'KN', 'Khu vực có khiếu nại/phản ánh của người dân'], ['KN11', 'KN', 'Khu vực mới đấu nối/mở rộng mạng'],
  ['HQ01', 'HQ', 'Dân số/mật độ dân cư phục vụ'], ['HQ02', 'HQ', 'Khoảng cách đến cơ sở tập trung nhóm dễ bị tổn thương (y tế, giáo dục)'],
  ['HQ03', 'HQ', 'Trọng số ca bệnh đường tiêu hóa'], ['DBP01', 'DBP', 'Vùng mù (khu vực chưa có điểm giám sát)'], ['DBP02', 'DBP', 'Khoảng cách/mật độ điểm giám sát']]
  .map((c, i) => ({ ma_tieu_chi: c[0], nhom: c[1], ten_tieu_chi: c[2], thu_tu: i + 1 }));
const ROWS = ['Cần thiết', 'Phù hợp', 'Khả thi', 'Khả năng đo lường'], LAB = ['Rất không đồng ý', 'Không đồng ý', 'Trung lập', 'Đồng ý', 'Rất đồng ý'];
const DO = ['Chưa có dữ liệu', 'Có thể thu thập trong kỳ', 'Có sẵn ngay'];
const q = (s) => '"' + s.replace(/"/g, '""') + '"';
function makeCsv(experts, mut) {
  const head = ['Timestamp', 'Mã chuyên gia', 'Họ và tên', 'Đơn vị công tác', 'Lĩnh vực chuyên môn', 'Số năm kinh nghiệm'];
  FORM.forEach((f, i) => { ROWS.forEach((r) => head.push(f + '[' + r + ']')); if (i === 10 || i === 13 || i === 15) head.push('Đề xuất bổ sung (nếu có)'); });
  head.push('Nhận xét chung');
  const lines = [head.map(q).join(',')];
  experts.forEach(([code, base]) => {
    const row = ['2026/12/20 9:00:00', code, 'TÊN-BÍ-MẬT', 'ĐƠN-VỊ-BÍ-MẬT', 'Y tế công cộng', '10 -14 năm'];
    for (let i = 0; i < 16; i++) { for (let k = 0; k < 4; k++) row.push(k === 3 ? DO[(base + i) % 3] : LAB[(base + i + k) % 5]); if (i === 10 || i === 13 || i === 15) row.push('ý kiến tự do'); }
    row.push('nhận xét'); lines.push(row.map(q).join(','));
  });
  const t = lines.join('\r\n'); return mut ? mut(t) : t;
}
const ALLOWED = Array.from({ length: 10 }, (_, i) => 'CG' + String(i + 1).padStart(2, '0'));
const run = (t, o) => Core.convert(t, 1, ALLOWED, CRIT, o);

let r = run(makeCsv([['CG01', 0], ['cg02 ', 2], ['CG10', 4]]));
assert.deepStrictEqual(r.errors, []); assert.strictEqual(r.records.length, 48); assert.deepStrictEqual(r.experts, ['CG01', 'CG02', 'CG10']);
const kn01 = r.records.find((x) => x.ma_chuyen_gia === 'CG01' && x.ma_tieu_chi === 'KN01');
assert.deepStrictEqual([kn01.can_thiet, kn01.phu_hop, kn01.kha_thi, kn01.kha_nang_do], [1, 2, 3, 1]);
assert.ok(run(makeCsv([['CG01', 0]], (t) => t.replace('Có sẵn ngay', 'Đồng ý'))).errors.some((e) => /khả năng đo lường/.test(e)), 'nhãn Likert ở khả năng đo lường bị từ chối');
assert.ok(run(makeCsv([['CG01', 0]], (t) => t.replace('Có sẵn ngay', '4'))).errors.length, 'khả năng đo lường chỉ nhận 1-3');
assert.strictEqual(run(makeCsv([['CG01', 0]], (t) => t.replace('Có sẵn ngay', '3').replace('trong kỳ', 'trong kỳ nghiên cứu'))).errors.length, 0);
assert.ok(!JSON.stringify(r.records).includes('BÍ-MẬT') && !JSON.stringify(r.records).includes('tự do'), 'không lộ họ tên/ý kiến tự do');
assert.ok(r.records.every((x) => [1, 2, 3, 4, 5].includes(x.can_thiet)));
// lỗi
assert.ok(run(makeCsv([['CG99', 0]])).errors.length, 'mã lạ');
assert.ok(run(makeCsv([['CG01', 0], ['CG01', 1]])).errors.some((e) => /trùng/.test(e)), 'trùng');
assert.ok(run(makeCsv([['CG01', 0]], (t) => t.replace('Trung lập', 'Tạm được'))).errors.some((e) => /Likert/.test(e)), 'nhãn lạ');
assert.ok(run(makeCsv([['CG01', 0], ['CG02', 1]], (t) => t.replace('Trung lập', ''))).errors.length, 'ô trống');
assert.deepStrictEqual(run(makeCsv([['CG01', 0], ['CG02', 1]], (t) => t.replace('Trung lập', 'xx'))).records, [], 'có lỗi thì không trả bản ghi nào');
assert.ok(run('').errors.length, 'rỗng');
// tên khác
const alt = makeCsv([['CG01', 0]], (t) => t.split('Vị trí cuối mạng').join('Vị trí ở cuối đường ống'));
assert.ok(run(alt).errors.length, 'tên khác thì ghép theo tên thất bại');
assert.strictEqual(run(alt, { byOrder: true }).records.length, 16, 'byOrder');
// TSV (dán từ Google Sheet)
const tsv = makeCsv([['CG01', 0]]); // chuyển dấu phẩy ngăn cột -> tab bằng cách parse lại
const rows = Core.parseCsv(tsv); const tsvText = rows.map((rw) => rw.map((c) => (/[\t\n"]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c)).join('\t')).join('\n');
assert.strictEqual(run(tsvText).records.length, 16, 'TSV');
// TSV có tiêu đề chứa dấu phẩy và xuống dòng trong ô trích dẫn: vẫn nhận đúng dấu tab
const tsv2 = rows.map((rw, i) => rw.map((c, j) => (i === 0 && j === 6 ? '"' + (c + ', thêm, dấu, phẩy,\nxuống dòng').replace(/"/g, '""') + '"' : /[\t\n"]/.test(c) ? '"' + c.replace(/"/g, '""') + '"' : c)).join('\t')).join('\n');
assert.ok(Core.parseCsv(tsv2)[0].length > 50, 'TSV có dấu phẩy trong ô trích dẫn vẫn tách theo tab');
// đối chiếu Python
const f = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'dlp-')), 'x.csv'); fs.writeFileSync(f, makeCsv([['CG01', 0], ['CG02', 2], ['CG10', 4]]), 'utf8');
const py = cp.spawnSync('python', ['-I', '-X', 'utf8', '-c', `
import sys, json; sys.path.insert(0, 'tools'); import delphi_csv_to_sql as T
recs, e = T.convert(open(sys.argv[1], encoding='utf-8-sig', newline='').read(), 1, {'CG%02d' % i for i in range(1, 11)})
print(json.dumps(sorted([[c, m, s['can_thiet'], s['phu_hop'], s['kha_thi'], s['kha_nang_do']] for c, m, n, t, s in recs]) if not e else e))`, f], { encoding: 'utf8', cwd: path.join(__dirname, '..') });
const jsOut = r.records.map((x) => [x.ma_chuyen_gia, x.ma_tieu_chi, x.can_thiet, x.phu_hop, x.kha_thi, x.kha_nang_do]).sort((a, b) => (JSON.stringify(a) > JSON.stringify(b) ? 1 : -1));
assert.deepStrictEqual(JSON.parse(py.stdout), jsOut, 'JS và Python cho cùng kết quả: ' + py.stderr);
console.log('✅ delphi-import-core: tất cả đạt (48 bản ghi, lỗi, TSV, byOrder, trùng khớp Python)');

// SPEC-013: hồi quy tra cứu lịch sử — cơ sở không hoạt động vẫn thấy mẫu cũ, nhưng không làm sai danh mục hiện hành.
// Báo cáo chạy qua report-core.js (SPEC-022), cộng kiểm tra nối dây ở app.js.
const assert = require('assert'), fs = require('fs');
const C = require('../csccn-core.js');
const src = fs.readFileSync(__dirname + '/../app.js', 'utf8');
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ' + name); } catch (e) { fail++; console.log('  LỖI ' + name + '\n      ' + e.message); } };

function extractFn(name) {
  const i = src.indexOf('function ' + name + '(');
  assert.ok(i >= 0, 'không thấy hàm ' + name);
  let j = src.indexOf('{', src.indexOf(')', i)), d = 0, k = j;
  for (; k < src.length; k++) { if (src[k] === '{') d++; else if (src[k] === '}' && --d === 0) break; }
  return src.slice(i, k + 1);
}
const agg = (reports, units) => require('../report-core.js').buildMau03({ reports, units, nam: 2025, homNay: new Date(2025, 11, 20) }).tags;

const mk = (maphuong, cap, extra) => Object.assign({ maphuong, mode: 'noikiem', csccn_name: maphuong, capacity: cap, total_households: 100, is_active: true, operational_status: 'active' }, extra || {});
const units = [mk('a', 5000), mk('b', 20000), mk('thuanan', 69610, { is_active: false, operational_status: 'merged_pipeline', total_households: 1000 }), mk('tqt2', 2900, { is_active: false, operational_status: 'standby' }), { maphuong: 'ngoai1', mode: 'ngoaikiem', is_active: true }];
// 58 mẫu nội kiểm của cơ sở đã sáp nhập + 2 mẫu của cơ sở hoạt động
const reports = [];
for (let i = 0; i < 58; i++) reports.push({ maphuong_temp: 'thuanan', maquan: 'thuanan', mode: 'noikiem', sampling_date: '2025-05-01' });
reports.push({ maphuong_temp: 'a', maquan: 'a', mode: 'noikiem', sampling_date: '2025-05-01' }, { maphuong_temp: 'a', maquan: 'a', mode: 'noikiem', sampling_date: '2025-05-02' });
const tags = agg(reports, units);

t('mẫu nội kiểm của cơ sở đã sáp nhập vẫn được đếm (không mất mẫu lịch sử)', () => assert.strictEqual(tags.NOK_MAU, '60'));
t('"đã kiểm tra" tính cả cơ sở không hoạt động có mẫu (2 đơn vị: a và thuanan)', () => assert.strictEqual([1, 2, 3, 4].reduce((s, b) => s + Number(tags['NOK_DV_' + b]), 0), 2));
t('danh mục PT_DV chỉ đếm cơ sở hoạt động (2, không phải 4)', () => assert.strictEqual(tags.PT_DV, '2'));
t('tổng công suất danh mục không cộng 69.610 + 2.900', () => assert.strictEqual(tags.CONG_SUAT_TK, '25.000'));
t('dân số và nhóm công suất không tính cơ sở loại', () => { assert.strictEqual(tags.PT_HO, '200'); assert.deepStrictEqual([1, 2, 3, 4].map((b) => tags['PT_DV_' + b]), ['0', '1', '1', '0']); });
t('phân bậc "đã kiểm tra" theo công suất giữ cơ sở loại (bậc >=30.000 có thuanan)', () => assert.strictEqual(tags.NOK_DV_4, '1'));
t('DB cũ chưa có cột is_active: coi như hoạt động (không đổi hành vi cũ)', () => {
  const old = units.map((u) => { const c = Object.assign({}, u); delete c.is_active; delete c.operational_status; return c; });
  assert.strictEqual(agg(reports, old).PT_DV, '4');
});

// nối dây ở app.js: mỗi điểm sửa phải còn (test fail nếu bỏ bản sửa)
t('app.js: bảng tiến độ dùng unitsForProgress, không cộng hàng loại vào tổng, có chú thích', () => {
  const f = extractFn('renderComplianceTable');
  assert.ok(/CsccnCore\.unitsForProgress\(filteredUnits, actualCountMap\)/.test(f));
  assert.ok(/if \(!pr\.active\)[\s\S]*?return `/.test(f) && /Dòng màu xám là cơ sở không còn hoạt động/.test(f));
  assert.ok(/escapeHtml\(pr\.note\)/.test(f), 'ghi chú phải escape');
});
t('app.js: bảng tra units khi khởi tạo KHÔNG lọc is_active (giữ 89 + 170) và gắn nhãn cho mẫu', () => {
  assert.ok(/supabaseClient\.from\('units'\)\.select\('\*'\)/.test(src));
  assert.ok(/d\._trang_thai = CsccnCore\.statusLabel\(u\)/.test(src));
});
t('app.js: bộ lọc #f-ward giữ option.value gốc, chỉ đổi chữ hiển thị', () => {
  assert.ok(/option\.value = w;/.test(src) && /option\.textContent = wb \? w \+ ' \(' \+ wb\._trang_thai \+ '\)' : w;/.test(src));
});
t('app.js: bảng tra units dùng select(\'*\') (tương thích DB chưa có cột SPEC-013) ở nhập Excel và bảng tiến độ', () => {
  assert.ok(!/select\('maphuong, is_active/.test(src) && !/select\('maphuong, csccn_name, capacity, is_active/.test(src));
  assert.ok(/from\('units'\)\.select\('\*'\)\.range\(0, 10000\)/.test(src));
});
t('app.js: nhập Excel chỉ cảnh báo, không đẩy lỗi chặn cho cơ sở không hoạt động', () => {
  assert.ok(/if \(isValid && inputMaphuongLower && inactiveByCode\.has\(inputMaphuongLower\)\) inactiveHits\.set/.test(src) && /showToast\('warning', 'Lưu ý: '/.test(src));
  assert.ok(!/rowErrors\.push\([^)]*không còn hoạt động/.test(src));
});
t('index.html: csccn-core.js nạp trước app.js, có ?v=', () => {
  const h = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  const a = h.search(/csccn-core\.js\?v=\w+/), b = h.search(/src="app\.js\?v=\w+/);
  assert.ok(a > 0 && b > a);
});
console.log(`csccn_history_test: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);

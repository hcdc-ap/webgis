// SPEC-011: WATER_PARAMS nhất quán 2 chiều với lược đồ view_report_results và threshold_configs; renderDetailTable đọc được 10 chỉ tiêu t_...
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'app.js'), 'utf8');

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ✓ ' + name); } catch (e) { fail++; console.log('  ✗ ' + name + '\n      ' + String(e.message).split('\n')[0]); } };

// lấy nguyên khối mã từ app.js bằng ghép ngoặc, không chép tay
function grab(startRe, open, close) {
  const m = startRe.exec(app); assert.ok(m, 'không thấy ' + startRe);
  let i = app.indexOf(open, m.index), depth = 0;
  for (let k = i; k < app.length; k++) { if (app[k] === open) depth++; else if (app[k] === close && --depth === 0) return app.slice(m.index, k + 1); }
  throw new Error('không ghép được ngoặc ' + startRe);
}
const wpSrc = grab(/const WATER_PARAMS = \[/, '[', ']') + ';';
const checkSrc = grab(/function checkStatus\(/, '{', '}');
const detailSrc = grab(/function renderDetailTable\(/, '{', '}');
const viewCols = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'view_report_results_columns.json'), 'utf8'));
const thrCodes = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'threshold_param_codes.json'), 'utf8'));
const T10 = ['t_1_1_1_tricloroetan', 't_1_2_dicloroetan', 't_1_2_dicloroeten', 't_1_2_diclorobenzen', 't_1_2_dibromo_3_cloropropan', 't_1_2_dicloropropan', 't_1_3_dichloropropen', 't_2_4_d', 't_2_4_db', 't_2_4_6_triclorophenol'];

const sb = { out: null, WaterValueCore: require('../water-value-core.js') }; // SPEC-016: checkStatus gọi WaterValueCore
vm.createContext(sb);
vm.runInContext(wpSrc.replace('const WATER_PARAMS', 'var WATER_PARAMS') + '\n' + checkSrc + '\n' + detailSrc + `
var tbodyHtml = '';
function getTableBody() { return { set innerHTML(v) { tbodyHtml = v; }, get innerHTML() { return tbodyHtml; } }; }
`, sb);
const WP = sb.WATER_PARAMS;

t('WATER_PARAMS: key không trùng, đều là cột của view_report_results', () => {
  const keys = Array.from(WP, (p) => p.key);
  assert.strictEqual(new Set(keys).size, keys.length, 'trùng key');
  assert.deepStrictEqual(keys.filter((k) => !viewCols.includes(k)), [], 'key không phải cột của view');
});
t('WATER_PARAMS khớp ĐÚNG tập 99 mã của threshold_configs (không thiếu, không thừa)', () => {
  const keys = new Set(WP.map((p) => p.key));
  assert.strictEqual(thrCodes.length, 99);
  assert.deepStrictEqual(thrCodes.filter((c) => !keys.has(c)), [], 'mã ngưỡng chưa có trong WATER_PARAMS');
  assert.deepStrictEqual([...keys].filter((k) => !thrCodes.includes(k)), [], 'WATER_PARAMS có key không có ngưỡng');
});
t('10 chỉ tiêu t_... có trong WATER_PARAMS; 2,4,6-Triclorophenol nằm trong nhóm Phenol (ngay sau Pentachlorophenol)', () => {
  T10.forEach((k) => assert.ok(WP.some((p) => p.key === k), 'thiếu ' + k));
  assert.strictEqual(WP.find((p) => p.key === 't_2_4_6_triclorophenol').name, '2,4,6-Triclorophenol');
  const i = WP.findIndex((p) => p.key === 'pentachlorophenol');
  assert.strictEqual(WP[i + 1].key, 't_2_4_6_triclorophenol');
  assert.ok(!WP.some((p) => /^\d/.test(p.key)), 'không còn key bắt đầu bằng chữ số');
});
t('renderDetailTable: đọc được giá trị của cả 10 chỉ tiêu t_..., đếm đúng mẫu đo/đạt/không đạt (không còn undefined)', () => {
  const thr = new Map(thrCodes.map((c) => [c, { param_code: c, limit_min: null, limit_max: '10' }]));
  const mk = (v) => Object.fromEntries(T10.map((c) => [c, v]));
  const reports = [mk(0), mk(2), mk(50), mk(null), { ph: 7 }];   // 3 mẫu có giá trị (đạt, đạt, không đạt), 1 null, 1 không có cột
  sb.renderDetailTable(reports, thr);
  const html = sb.tbodyHtml;
  T10.forEach((c) => {
    const row = new RegExp('<code class="small">' + c + '</code></td>\\s*<td class="text-center fw-bold">3</td>\\s*<td class="text-center text-success">2</td>\\s*<td class="text-center text-danger fw-bold">1</td>').test(html);
    assert.ok(row, 'dòng của ' + c + ' phải có 3 mẫu đo, 2 đạt, 1 không đạt');
  });
  assert.ok(html.includes('2,4,6-Triclorophenol') && html.includes('2,4-D'));
});
t('renderDetailTable: khóa cũ không tiền tố không còn được đọc (hồi quy: dữ liệu chỉ có cột 2_4_d thì không hiện)', () => {
  sb.renderDetailTable([{ '2_4_d': 5 }], new Map());
  assert.ok(!sb.tbodyHtml.includes('2,4-D'), 'chỉ cột thật t_2_4_d mới được tính');
});
t('renderDetailTable: tỷ lệ làm tròn 100,0% nhưng còn mẫu không đạt thì huy hiệu KHÔNG xanh; không có mẫu không đạt thì xanh', () => {
  const thr = new Map([['t_2_4_d', { param_code: 't_2_4_d', limit_min: null, limit_max: '10' }]]);
  const rep = (n, bad) => Array.from({ length: n }, (_, i) => ({ t_2_4_d: i < bad ? 50 : 1 }));
  sb.renderDetailTable(rep(5000, 1), thr);
  let row = sb.tbodyHtml.split('<tr>').find((r) => r.includes('>t_2_4_d<'));
  assert.ok(row.includes('100.0%') && row.includes('bg-danger') && !row.includes('bg-success'), row);
  sb.renderDetailTable(rep(50, 0), thr);
  row = sb.tbodyHtml.split('<tr>').find((r) => r.includes('>t_2_4_d<'));
  assert.ok(row.includes('bg-success') && !row.includes('bg-danger'), row);
});

console.log(fail ? `\n❌ CÓ LỖI — ${pass} đạt, ${fail} lỗi` : `\n✅ TẤT CẢ ĐẠT — ${pass} đạt, 0 lỗi`);
process.exit(fail ? 1 : 0);

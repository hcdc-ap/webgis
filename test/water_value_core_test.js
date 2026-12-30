// SPEC-016: kiểm thử lõi đọc giá trị xét nghiệm + chuẩn hóa mã loại mẫu. Chạy: node test/water_value_core_test.js
const assert = require('assert');
const V = require('../water-value-core.js');
let pass = 0;
const t = (name, fn) => { fn(); pass++; console.log('ok -', name); };

const CONTAM = { limit_min: null, limit_max: '0.1' };   // chất ô nhiễm: chỉ có max (vd mangan)
const CLO = { limit_min: '0.2', limit_max: '1' };
const PH = { limit_min: '6', limit_max: '8.5' };
const VALID = ['NTM', 'NMQB-VT', 'TCN > 1000 m3', 'NGHD', 'NMN', 'TCN < 1000 m3', 'NNON', 'NTH', 'NCC, ON', 'NMQKC', 'NCC, HD', 'NCC'];
const ev = (raw, cfg, code) => V.evaluateValue(raw, cfg, code || 'mangan');

t('ND/KPH/"không phát hiện" -> 0 và đi qua ngưỡng', () => {
  ['ND', 'nd', ' KPH ', 'Không phát hiện', 'khong phat hien'].forEach((x) => {
    const r = ev(x, CONTAM); assert.strictEqual(r.value, 0); assert.strictEqual(r.ok, true);
  });
  const c = ev('ND', CLO, 'clo_du'); assert.strictEqual(c.value, 0); assert.strictEqual(c.ok, false, 'clo_du min 0,2: ND phải Không đạt');
  assert.strictEqual(ev('ND', PH, 'ph').ok, false);
  assert.strictEqual(ev('ND', null, 'coli_tong').ok, true, 'vi sinh: 0 là đạt');
});
t('SPEC-024: mùi vị ghi "không..." là 0; chữ khác vẫn không đạt; chỉ áp cho muivi', () => {
  const MUI = { limit_min: null, limit_max: 0 };
  ['Không', ' KHÔNG ', 'khong', 'Không mùi', 'không  mùi vị', 'Không có mùi', 'Không có mùi lạ', 'không có mùi vị lạ'].forEach((x) => assert.deepStrictEqual([ev(x, MUI, 'muivi').value, ev(x, MUI, 'muivi').ok], [0, true], x));
  ['Có mùi clo', 'Không có', 'không lạ', 'không đạt', 'không xác định', 'Không có mùi clo', 'x', '1'].forEach((x) => assert.strictEqual(ev(x, MUI, 'muivi').ok, false, x));
  assert.strictEqual(ev('Không', CONTAM).ok, false); [null, ''].forEach((x) => assert.strictEqual(ev(x, MUI, 'muivi').ok, null));
});
t('<x chất ô nhiễm: x <= max -> 0 đạt; x > max -> chặn', () => {
  assert.deepStrictEqual([ev('<0,05', CONTAM).value, ev('<0,05', CONTAM).ok], [0, true]);
  assert.strictEqual(ev('< 0.1', CONTAM).ok, true, 'x = max vẫn quy về 0');
  const b = ev('<0,5', CONTAM); assert.strictEqual(b.status, 'blocked'); assert.strictEqual(b.ok, false);
});
t('<LOD không kèm số / không có ngưỡng -> chặn', () => {
  assert.strictEqual(ev('<LOD', CONTAM).status, 'blocked');
  assert.strictEqual(ev('<', CONTAM).status, 'blocked');
  assert.strictEqual(ev('<0,05', null).status, 'blocked', 'thiếu cấu hình ngưỡng thì không tự cho Đạt');
  assert.strictEqual(ev('<0,05', { limit_min: null, limit_max: null }).status, 'blocked');
});
t('<x thông số có ngưỡng dưới (ph, clo_du) -> chặn', () => {
  assert.strictEqual(ev('<0,1', CLO, 'clo_du').status, 'blocked');
  assert.strictEqual(ev('<7', PH, 'ph').status, 'blocked');
});
t('dấu thập phân', () => {
  assert.strictEqual(V.parseDecimal('0,5'), 0.5);
  assert.strictEqual(V.parseDecimal('1.234,5'), 1234.5);
  assert.strictEqual(V.parseDecimal('1,234.5'), 1234.5);
  assert.strictEqual(V.parseDecimal('0.005'), 0.005, 'không làm hỏng 0.005');
  assert.strictEqual(V.parseDecimal('1.234'), 1.234, 'không coi 1.234 là hàng nghìn');
  assert.strictEqual(V.parseDecimal('1,234,567'), null, 'mơ hồ -> null');
  assert.strictEqual(V.parseDecimal('0.0,5'), null, 'nhóm nghìn sai -> null');
  assert.strictEqual(V.parseDecimal('12.34,5'), null);
  assert.strictEqual(V.parseDecimal('1.234.567,5'), 1234567.5);
  assert.strictEqual(ev('0,5', CONTAM).value, 0.5);
  assert.strictEqual(ev('0,5', CONTAM).ok, false, '0,5 > max 0,1');
  assert.strictEqual(ev(0.05, CONTAM).ok, true);
});
t('NULL / rỗng / N/A là thiếu, không vào mẫu số', () => {
  [null, undefined, '', '  ', 'N/A', 'n/a'].forEach((x) => {
    const r = ev(x, CONTAM); assert.strictEqual(r.status, 'missing'); assert.strictEqual(r.ok, null);
  });
});
t('0 theo từng thông số', () => {
  assert.strictEqual(ev(0, null, 'coli_tong').ok, true);
  assert.strictEqual(ev(0, CLO, 'clo_du').ok, false, '0 clo dư thấp hơn min 0,2');
  assert.strictEqual(ev(0, CONTAM).ok, true);
  assert.strictEqual(ev(3, null, 'ecoli').ok, false);
});
const MICRO0 = { limit_min: null, limit_max: '0' };
t('vi sinh <1: chỉ đúng x = 1 và ngưỡng max = 0 mới quy về 0', () => {
  ['<1', '< 1', '<1 CFU', '<1 cfu/100mL', '<1 CFU/100 mL', '<1 MPN/100mL', '<1,0', '<1.0 CFU'].forEach((x) => {
    const r = ev(x, MICRO0, 'coli_tong'); assert.strictEqual(r.value, 0, x); assert.strictEqual(r.ok, true, x);
  });
  ['<=1', '<2', '<10', '<1,5', '<11', '< 1 g', '<LOD', '<'].forEach((x) => {
    const r = ev(x, MICRO0, 'ecoli'); assert.strictEqual(r.status, 'blocked', x); assert.strictEqual(r.ok, false, x);
  });
  assert.strictEqual(ev('<1', CONTAM).status, 'blocked', 'hóa lý max 0,1: <1 vẫn chặn');
  assert.strictEqual(ev('<1', { limit_min: null, limit_max: '1' }).value, 0, 'hóa lý max 1: vẫn theo luật cũ x <= max -> 0, không do ngoại lệ vi sinh');
  assert.strictEqual(ev('<1', { limit_min: '0', limit_max: '0' }).status, 'blocked', 'có ngưỡng dưới thì không nới');
  assert.strictEqual(ev('<1', CLO, 'clo_du').status, 'blocked');
  assert.strictEqual(ev('<1', PH, 'ph').status, 'blocked');
  assert.strictEqual(ev('<1', null, 'coli_tong').status, 'blocked', 'thiếu cấu hình thì không nới');
});
t('payload nạp Excel: normalizeReportRow chuẩn hóa mọi cột trước khi gửi DB', () => {
  const thr = new Map([['mangan', CONTAM], ['clo_du', CLO], ['coli_tong', MICRO0], ['ph', PH]]);
  const o = { paramKeys: ['mangan', 'clo_du', 'coli_tong', 'ph', 'fe', 'muivi'].filter((k) => k !== 'muivi'), numericExtra: ['lat', 'lng'], thresholds: thr, validLoaiMau: VALID };
  const ok = V.normalizeReportRow({ mangan: '0,05', clo_du: '0,5', coli_tong: '<1 CFU', ph: 'ND', fe: 'KPH', muivi: '0', lat: '10,8123', lng: '106.7', loaimau_id: 'NCC,HD', diachi: 'x' }, o);
  assert.deepStrictEqual(ok.errors, [], 'ND ở ph không phải lỗi nhập (0 -> sẽ đánh giá Không đạt)');
  assert.strictEqual(ok.values.mangan, 0.05); assert.strictEqual(ok.values.clo_du, 0.5);
  assert.strictEqual(ok.values.coli_tong, 0); assert.strictEqual(ok.values.ph, 0); assert.strictEqual(ok.values.fe, 0);
  assert.strictEqual(ok.values.lat, 10.8123); assert.strictEqual(ok.values.lng, 106.7);
  assert.strictEqual(ok.values.loaimau_id, 'NCC, HD');
  assert.ok(!('muivi' in ok.values) && !('diachi' in ok.values), 'cột ngoài danh sách không bị đụng');
  Object.values(ok.values).forEach((v) => assert.ok(v === null || typeof v === 'number' || typeof v === 'string'));
  ['mangan', 'clo_du', 'coli_tong', 'ph', 'fe', 'lat', 'lng'].forEach((k) => assert.ok(ok.values[k] === null || typeof ok.values[k] === 'number', k + ' phải là số'));
  const bad = V.normalizeReportRow({ mangan: '<0,5', ph: '<7', coli_tong: '<10', fe: 'abc', clo_du: '' }, o);
  assert.deepStrictEqual(bad.errors.map((e) => e.key).sort(), ['coli_tong', 'fe', 'mangan', 'ph']);
  assert.strictEqual(bad.values.clo_du, null, 'ô trống -> null, không phải chuỗi rỗng');
  assert.ok(!('loaimau_id' in bad.values));
  const lat = V.normalizeReportRow({ lat: 'abc' }, o); assert.strictEqual(lat.errors[0].key, 'lat');
});
t('app.js: cleanData dùng đúng kết quả chuẩn hóa', () => {
  const app = require('fs').readFileSync(__dirname + '/../app.js', 'utf8');
  assert.ok(/WaterValueCore\.normalizeReportRow\(row,/.test(app) && /let cleanData = \{ \.\.\.row, \.\.\.paramVals \};/.test(app) && /const paramVals = norm\.values;/.test(app));
  assert.ok(/cleanData\.lat = paramVals\.lat === undefined/.test(app));
});
t('thiếu cấu hình ngưỡng: số hợp lệ đạt, <x bị chặn', () => {
  assert.strictEqual(ev(5, undefined).ok, true);
  assert.strictEqual(ev('<0,5', undefined).ok, false);
});
t('chữ rác -> invalid, không Đạt', () => {
  ['abc', '1.2.3', '--', 'N/D?'].forEach((x) => { const r = ev(x, CONTAM); assert.strictEqual(r.status, 'invalid'); assert.strictEqual(r.ok, false); });
});

const nl = (x) => V.normalizeLoaiMau(x, VALID);
t('mã loại mẫu: NCC,HD, khoảng trắng, TCN>1000', () => {
  assert.strictEqual(nl('NCC,HD').code, 'NCC, HD');
  assert.strictEqual(nl('ncc , hd').code, 'NCC, HD');
  assert.strictEqual(nl('NMN ').code, 'NMN');
  assert.strictEqual(nl(' NCC, ON').code, 'NCC, ON');
  assert.strictEqual(nl('TCN>1000').code, 'TCN > 1000 m3');
  assert.strictEqual(nl('TCN > 1000').code, 'TCN > 1000 m3');
  assert.strictEqual(nl('TCN<1000').code, 'TCN < 1000 m3');
  assert.strictEqual(nl('TCN > 1000 m3').known, true);
  assert.strictEqual(nl('TCN>100').known, false, 'không khớp tiền tố');
  assert.strictEqual(nl('TCN>1').known, false);
});
t('mã loại mẫu: trống và mã lạ', () => {
  assert.deepStrictEqual(nl(null), { code: null, known: true });
  assert.deepStrictEqual(nl('  '), { code: null, known: true });
  assert.deepStrictEqual(nl('XYZ'), { code: 'XYZ', known: false });
  assert.strictEqual(nl('TCN').known, false, 'không đoán TCN trơn');
  assert.strictEqual(nl('NCC').code, 'NCC', 'NCC không bị nhầm với NCC, ON');
});
t('app.js/index.html: nạp core trước app.js, không còn so !== "Đạt", dùng WaterValueCore', () => {
  const fs = require('fs'), app = fs.readFileSync(__dirname + '/../app.js', 'utf8'), html = fs.readFileSync(__dirname + '/../index.html', 'utf8');
  assert.ok(html.indexOf('water-value-core.js?v=') > 0 && html.indexOf('water-value-core.js') < html.indexOf('src="app.js'), 'core phải nạp trước app.js, có ?v=');
  assert.ok(!/danh_gia_tu_dong\s*!==\s*'Đạt'/.test(app), 'còn so danh_gia_tu_dong !== Đạt');
  assert.ok(/WaterValueCore\.evaluateValue/.test(app) && /WaterValueCore\.normalizeLoaiMau/.test(app));
});
console.log(`\n${pass} nhóm test đạt`);

// tools/appscript_delphi_form.gs với FormApp giả; form sau khi sửa phải nhập được bằng delphi-import-core.js
const assert = require('assert'); const A = require('../tools/appscript_delphi_form.gs'); const Core = require('../delphi-import-core.js');
console.log = ((l) => (...a) => (String(a[0]).startsWith('✅') ? l(...a) : 0))(console.log);
const N1 = 'Nhóm 1 – Khả năng xảy ra suy giảm chất lượng nước:', N2 = 'Nhóm 2 – Hậu quả đối với cộng đồng:', N3 = 'Nhóm 3 – Độ bao phủ giám sát:';
const TEN = [['KN', 'Vị trí cuối mạng'], ['KN', 'Áp lực nước yếu'], ['KN', 'Thời gian lưu nước dài (nước chết)'], ['KN', 'Tuổi/vật liệu đường ống cũ'], ['KN', 'Điểm bất lợi thủy lực'], ['KN', 'Lấy qua Bể chứa trung gian'],
  ['KN', 'Nguồn giếng khoan'], ['KN', 'Gần nguồn ô nhiễm/xâm nhập mặn'], ['KN', 'Biến động chất lượng theo mùa'], ['KN', 'Khu vực có Khiếu nại/phản ánh của người dân'], ['KN', 'Khu vực mới đấu nối/mở rộng mạng'],
  ['HQ', 'Dân số/mật độ dân cư phục vụ'], ['HQ', 'Khoảng cách đến các cơ sở tập trung nhóm dân số dễ bị tổn thương (cơ sở y tế, giáo dục)'], ['HQ', 'Trọng số ca bệnh đường tiêu hóa'], ['DBP', 'Vùng mù (khu vực chưa có điểm giám sát)'], ['DBP', 'Khoảng cách/mật độ điểm giám sát']];
const CRIT = TEN.map(([nhom, t], i) => ({ ma_tieu_chi: 'T' + i, ten_tieu_chi: t, nhom, thu_tu: i }));
function gia({ phieu = 0, hangLa = false, khongSheet = false } = {}) {
  const items = [], log = { copy: 0, dest: [] };
  const mk = (type, title, rows) => { const it = { type, title, rows, getTitle: () => it.title, setTitle(t) { it.title = t; return it; }, getRows: () => it.rows, setRows(r) { it.rows = r; return it; },
    setChoiceValues(c) { it.choices = c; return it; }, setRequired(b) { it.req = b; return it; }, setHelpText(h) { it.help = h; return it; }, getIndex: () => items.indexOf(it), asGridItem: () => it }; return it; };
  items.push(mk('TEXT', 'Mã chuyên gia'));
  TEN.forEach(([n, t], i) => { items.push(mk('GRID', ({ KN: N1, HQ: N2, DBP: N3 })[n] + (i % 2 ? '  ' : '\n') + t, [...A.HANG_LIKERT, hangLa && i === 9 ? 'Lạ' : 'Khả năng đo lường'])); if (i === 10) items.push(mk('TEXT', 'Đề xuất bổ sung')); });
  const form = { items, log, getResponses: () => Array(phieu), getItems: (t) => items.filter((x) => !t || x.type === t), getId: () => 'x', getTitle: () => 'F', setDescription(d) { log.moTa = d; },
    addTextItem() { const it = mk('TEXT', ''); items.push(it); return it; }, addSectionHeaderItem() { const it = mk('SECTION', ''); items.push(it); return it; },
    addMultipleChoiceItem() { const it = mk('MC', ''); items.push(it); return it; }, moveItem(a, b) { items.splice(b, 0, items.splice(a, 1)[0]); },
    getDestinationId() { if (khongSheet) throw new Error('no destination'); return 's'; }, removeDestination() { log.dest.push('bo'); }, setDestination(t, id) { log.dest.push(id); } };
  global.FormApp = { getActiveForm: () => form, ItemType: { GRID: 'GRID', MULTIPLE_CHOICE: 'MC' }, DestinationType: { SPREADSHEET: 'S' } };
  global.DriveApp = { getFileById: () => ({ makeCopy() { log.copy++; } }) };
  return form;
}
const anh = (f) => JSON.stringify(f.items);
let f = gia(); assert.strictEqual(A.suaForm(), 16); assert.strictEqual(f.log.copy, 1); assert.deepStrictEqual(f.log.dest, ['bo', 's']); assert.ok(/chọn một trong ba mức/.test(f.log.moTa));
f.items.forEach((x, i) => { if (x.type === 'GRID') { assert.strictEqual(x.rows.length, 3); const m = f.items[i + 1]; assert.ok(m.type === 'MC' && m.req && m.title === x.title + ' [Khả năng đo lường]' && m.choices.length === 3); } });
// CSV đúng tiêu đề form mới -> bộ nhập của webapp
const q = (s) => '"' + s.replace(/"/g, '""') + '"', head = ['Timestamp'], row = ['t'];
f.items.forEach((x) => { if (x.type === 'GRID') x.rows.forEach((r) => { head.push(`${x.title} [${r}]`); row.push('Đồng ý'); }); else { head.push(x.title); row.push(x.type === 'MC' ? x.choices[1] : x.title === 'Mã chuyên gia' ? 'CG01' : ''); } });
const r = Core.convert([head, row].map((l) => l.map(q).join(',')).join('\n'), 1, ['CG01'], CRIT, {});
assert.deepStrictEqual(r.errors, []); assert.strictEqual(r.records.length, 16); assert.ok(r.records.every((x) => x.can_thiet === 4 && x.kha_nang_do === 2));
let t = anh(f); assert.strictEqual(A.suaForm(), 0); assert.strictEqual(anh(f), t); assert.strictEqual(f.log.copy, 1);   // chạy lại không đổi gì
f = gia({ phieu: 1 }); t = anh(f); assert.throws(A.suaForm, /đã có phiếu/); assert.strictEqual(anh(f), t);
f = gia({ hangLa: true }); t = anh(f); assert.throws(A.suaForm, /khác mong đợi/); assert.strictEqual(anh(f), t); assert.strictEqual(f.log.copy, 0);
f = gia({ khongSheet: true }); assert.strictEqual(A.suaForm(), 16); assert.deepStrictEqual(f.log.dest, []);
// SPEC-020: câu hỏi ngưỡng ở cuối, không bắt buộc, chạy lại không trùng, không làm hỏng bộ nhập
f = gia(); A.suaForm(); const truoc = f.items.length; assert.strictEqual(A.themCauNguong(), A.CAU_NGUONG.length); assert.strictEqual(f.items.length, truoc + 1 + A.CAU_NGUONG.length);
assert.ok(f.items.slice(truoc + 1).every((x) => x.type === 'TEXT' && x.req === false && x.help)); t = anh(f); assert.strictEqual(A.themCauNguong(), 0); assert.strictEqual(anh(f), t); assert.strictEqual(f.log.copy, 2); assert.strictEqual(A.suaForm(), 0);
f.items.splice(truoc + 3, 1); assert.strictEqual(A.themCauNguong(), 1); assert.strictEqual(f.items.filter((x) => x.type === 'SECTION').length, 1);
const them = A.CAU_NGUONG.map((c) => c[0]), r2 = Core.convert([[...head, ...them], [...row, ...them.map((_, i) => (i % 2 ? '' : '300'))]].map((l) => l.map(q).join(',')).join('\n'), 1, ['CG01'], CRIT, {}); assert.deepStrictEqual(r2, r);
f = gia({ phieu: 1 }); t = anh(f); assert.throws(A.themCauNguong, /đã có phiếu/); assert.strictEqual(anh(f), t); assert.strictEqual(f.log.copy, 0);
console.log('✅ appscript_delphi_form: tất cả đạt');

// tools/appscript_delphi_form.gs với FormApp giả; form sau khi sửa phải nhập được bằng delphi-import-core.js
const assert = require('assert'); const Core = global.DelphiImportCore = require('../delphi-import-core.js'); const A = require('../tools/appscript_delphi_form.gs');
console.log = ((l) => (...a) => (String(a[0]).startsWith('✅') ? l(...a) : 0))(console.log);
const N1 = 'Nhóm 1 – Khả năng xảy ra suy giảm chất lượng nước:', N2 = 'Nhóm 2 – Hậu quả đối với cộng đồng:', N3 = 'Nhóm 3 – Độ bao phủ giám sát:';
const TEN = [['KN', 'Vị trí cuối mạng'], ['KN', 'Áp lực nước yếu'], ['KN', 'Thời gian lưu nước dài (nước chết)'], ['KN', 'Tuổi/vật liệu đường ống cũ'], ['KN', 'Điểm bất lợi thủy lực'], ['KN', 'Lấy qua Bể chứa trung gian'],
  ['KN', 'Nguồn giếng khoan'], ['KN', 'Gần nguồn ô nhiễm/xâm nhập mặn'], ['KN', 'Biến động chất lượng theo mùa'], ['KN', 'Khu vực có Khiếu nại/phản ánh của người dân'], ['KN', 'Khu vực mới đấu nối/mở rộng mạng'],
  ['HQ', 'Dân số/mật độ dân cư phục vụ'], ['HQ', 'Khoảng cách đến các cơ sở tập trung nhóm dân số dễ bị tổn thương (cơ sở y tế, giáo dục)'], ['HQ', 'Trọng số ca bệnh đường tiêu hóa'], ['DBP', 'Vùng mù (khu vực chưa có điểm giám sát)'], ['DBP', 'Khoảng cách/mật độ điểm giám sát']];
const CRIT = TEN.map(([nhom, t], i) => ({ ma_tieu_chi: 'T' + i, ten_tieu_chi: i === 6 ? A.TEN_XR07 : t, nhom, thu_tu: i }));   // CSDL đổi tên XR07 cùng đợt
const COT_CU = ['Rất không đồng ý', 'Không đồng ý', 'Trung lập', 'Đồng ý', 'Rất đồng ý'];
function gia({ phieu = 0, hangLa = false, khongSheet = false, daoCau = false, coDo = false } = {}) {
  const items = [], log = { copy: 0, dest: [] };
  const mk = (type, title, rows) => { const it = { type, title, rows, cols: COT_CU, help: '', getHelpText: () => it.help, getType: () => (type === 'MC' ? 'MULTIPLE_CHOICE' : type), asMultipleChoiceItem: () => it, getChoices: () => it.choices.map((v) => ({ getValue: () => v })), getColumns: () => it.cols, setColumns(c) { it.cols = c; return it; }, getTitle: () => it.title, setTitle(t) { it.title = t; return it; }, getRows: () => it.rows, setRows(r) { it.rows = r; return it; },
    setChoiceValues(c) { it.choices = c; return it; }, setRequired(b) { it.req = b; return it; }, setHelpText(h) { it.help = h; return it; }, getIndex: () => items.indexOf(it), asGridItem: () => it }; return it; };
  items.push(mk('TEXT', 'Mã chuyên gia'));
  (daoCau ? [TEN[1], TEN[0], ...TEN.slice(2)] : TEN).forEach(([n, t], i) => { items.push(mk('GRID', ({ KN: N1, HQ: N2, DBP: N3 })[n] + (i % 2 ? '  ' : '\n') + t, [...A.HANG_LIKERT, hangLa && i === 9 ? 'Lạ' : 'Khả năng đo lường'].slice(0, coDo ? 3 : 4))); if (coDo) items.push(mk('MC', items[items.length - 1].title + ' [Khả năng đo lường]').setChoiceValues(coDo === 'sai' ? ['Có', 'Không'] : A.LUA_CHON_DO)); if (i === 10) items.push(mk('TEXT', 'Đề xuất bổ sung')); });
  const form = { items, log, getResponses: () => Array(phieu), getItems: (t) => items.filter((x) => !t || x.type === t), getId: () => 'x', getTitle: () => 'F', setDescription(d) { log.moTa = d; }, getDescription: () => log.moTa,
    addTextItem() { const it = mk('TEXT', ''); items.push(it); return it; }, addParagraphTextItem() { const it = mk('PARAGRAPH_TEXT', ''); items.push(it); return it; },
    addMultipleChoiceItem() { const it = mk('MC', ''); items.push(it); return it; }, moveItem(a, b) { items.splice(b, 0, items.splice(a, 1)[0]); },
    getDestinationId() { if (khongSheet) throw new Error('no destination'); return 's'; }, removeDestination() { log.dest.push('bo'); }, setDestination(t, id) { log.dest.push(id); } };
  global.FormApp = { getActiveForm: () => form, ItemType: { GRID: 'GRID', MULTIPLE_CHOICE: 'MC' }, DestinationType: { SPREADSHEET: 'S' } };
  global.DriveApp = { getFileById: () => ({ makeCopy() { log.copy++; } }) };
  return form;
}
const hop = (c, g, ten) => Core.norm(c.title) === Core.norm(`${g.title} [${ten}]`);
const anh = (f) => JSON.stringify(f.items);
let f = gia(); assert.strictEqual(A.suaForm(), 16); assert.strictEqual(f.log.copy, 1); assert.deepStrictEqual(f.log.dest, ['bo', 's']); assert.ok(Object.values(Core.THANG).every((c) => f.log.moTa.includes(c)) && !/đồng ý|ngưỡng nào/.test(f.log.moTa));
f.items.forEach((x, i) => { if (x.type === 'GRID') { assert.strictEqual(x.rows.length, 3); assert.deepStrictEqual(x.cols, ['1', '2', '3', '4', '5']); const [m, d, y] = f.items.slice(i + 1, i + 4); assert.ok(m.type === 'MC' && m.req && hop(m, x, 'Khả năng đo lường') && m.choices.length === 3);
  assert.ok(d.type === 'TEXT' && !d.req && hop(d, x, 'Đơn vị cung cấp; tần suất') && /hằng tháng/.test(d.help) && y.type === 'PARAGRAPH_TEXT' && !y.req && hop(y, x, 'Ý kiến') && y.help === ''); } });
const L = f.items.filter((x) => x.type === 'GRID'); assert.ok(L[6].title.includes(A.TEN_XR07.toUpperCase()) && L[0].title === N1 + '\nVỊ TRÍ CUỐI MẠNG' && !f.items.some((x) => /giếng khoan/.test(x.title)));
Object.values(Core.DINH_NGHIA).forEach((dn, i) => assert.ok(L[i].help.startsWith('ĐỊNH NGHĨA: ' + dn + '\n\nTHANG ĐIỂM') && L[i].help.includes(Core.THANG.kha_thi))); assert.match(L[1].help, /10 m/); assert.match(L[7].help, /500 m/); assert.match(L[12].help, /300 m/);
// CSV đúng tiêu đề form mới -> bộ nhập của webapp
const q = (s) => '"' + s.replace(/"/g, '""') + '"', head = ['Timestamp'], row = ['t'];
f.items.forEach((x) => { if (x.type === 'GRID') x.rows.forEach((r) => { head.push(`${x.title} [${r}]`); row.push('4'); }); else { head.push(x.title); row.push(x.type === 'MC' ? x.choices[1] : x.title === 'Mã chuyên gia' ? 'CG01' : 'Trạm y tế, 1 lần/năm'); } });
const r = Core.convert([head, row].map((l) => l.map(q).join(',')).join('\n'), 1, ['CG01'], CRIT, {});
assert.deepStrictEqual(r.errors, []); assert.strictEqual(r.records.length, 16); assert.ok(r.records.every((x) => x.can_thiet === 4 && x.kha_nang_do === 2));
let t = anh(f); assert.strictEqual(A.suaForm(), 0); assert.strictEqual(anh(f), t); assert.strictEqual(f.log.copy, 1);   // chạy lại không đổi gì
f = gia({ phieu: 1 }); t = anh(f); assert.throws(A.suaForm, /đã có phiếu/); assert.strictEqual(anh(f), t);
f = gia({ hangLa: true }); t = anh(f); assert.throws(A.suaForm, /khác mong đợi/); assert.strictEqual(anh(f), t); assert.strictEqual(f.log.copy, 0);
f = gia({ khongSheet: true }); assert.strictEqual(A.suaForm(), 16); assert.deepStrictEqual(f.log.dest, []);
f = gia({ daoCau: true }); t = anh(f); assert.throws(A.suaForm, /thứ 1 phải là KN01/); assert.strictEqual(anh(f), t);
f = gia(); f.items.push(Object.assign(f.addTextItem(), { title: 'Ngưỡng XR02. Áp lực' })); t = anh(f); assert.throws(A.suaForm, /không hỏi ngưỡng/); assert.strictEqual(anh(f), t); assert.strictEqual(f.log.copy, 0);
// form đã chạy bản script cũ (đã tách Khả năng đo lường): không tạo câu trùng, đổi tên cả câu đi kèm của XR07
f = gia({ coDo: true }); assert.strictEqual(A.suaForm(), 16); assert.strictEqual(f.items.filter((x) => x.type === 'MC').length, 16); assert.strictEqual(new Set(f.items.map((x) => x.title)).size, f.items.length);
f.items.forEach((x, i) => { if (x.type === 'GRID') assert.deepStrictEqual(f.items.slice(i + 1, i + 4).map((y) => Core.norm(y.title)), A.CAU_THEM.map((c) => Core.norm(`${x.title} [${c}]`))); }); assert.strictEqual(A.suaForm(), 0);
f = gia({ coDo: 'sai' }); t = anh(f); assert.throws(A.suaForm, /đúng ba lựa chọn/); assert.strictEqual(anh(f), t);
f = gia(); f.setDestination = () => { throw new Error('mạng'); }; assert.throws(A.suaForm, /CHƯA nối lại/);
// form đã chạy bản 26/12 (tên chưa in hoa, câu tần suất chưa có hướng dẫn): chỉ sửa chữ, không thêm câu, không nối lại Sheet
f = gia(); A.suaForm(); f.items.forEach((x) => { if (x.type === 'GRID') { const i = x.title.indexOf(':') + 1; x.title = x.title.slice(0, i) + x.title.slice(i).toLowerCase(); x.help = 'cũ'; } if (x.type === 'TEXT') x.help = ''; });
{ const n = f.items.length; f.log.dest = []; assert.strictEqual(A.suaForm(), 16); assert.strictEqual(f.items.length, n); assert.deepStrictEqual(f.log.dest, []); assert.strictEqual(A.suaForm(), 0); }
console.log('✅ appscript_delphi_form: tất cả đạt');

// SPEC-019: tools/appscript_delphi_tu_dong.gs với dịch vụ Google giả (không gọi mạng, không gửi thư)
const assert = require('assert'), crypto = require('crypto');
global.DelphiImportCore = require('../delphi-import-core.js');
const A = require('../tools/appscript_delphi_tu_dong.gs'); const inRa = console.log; console.log = console.error = () => {};
const CRIT = ['Vị trí cuối mạng', 'Áp lực nước yếu', 'Vùng mù'].map((t, i) => ({ ma_tieu_chi: 'T' + i, ten_tieu_chi: t, nhom: 'KN', thu_tu: i }));
const DO = ['Có sẵn ngay', 'Có thể thu thập trong kỳ nghiên cứu', 'Chưa có dữ liệu'], COT = ['Rất không đồng ý', 'Không đồng ý', 'Trung lập', 'Đồng ý', 'Rất đồng ý'], HANG = ['Cần thiết', 'Phù hợp', 'Khả thi'];
const it = (type, title) => { const o = { getType: () => type, getTitle: () => title, getRows: () => HANG, getColumns: () => COT, getChoices: () => (/đo lường/.test(title) ? DO : ['Khác']).map((v) => ({ getValue: () => v })), createResponse: (v) => ({ getItem: () => o, getResponse: () => v }) }; o.asGridItem = o.asTextItem = o.asMultipleChoiceItem = () => o; return o; };
const ITEMS = [it('SECTION_HEADER', 'x'), it('TEXT', 'Mã chuyên gia'), it('TEXT', 'Họ và tên  '), it('MULTIPLE_CHOICE', 'Lĩnh vực chuyên môn')].concat(...CRIT.map((c) => [it('GRID', 'Nhóm 1:\n' + c.ten_tieu_chi + '  '), it('MULTIPLE_CHOICE', 'Nhóm 1:\n' + c.ten_tieu_chi + '   [Khả năng đo lường]')]), it('TEXT', 'Nhận xét chung'), ...require('../tools/appscript_delphi_form.gs').CAU_NGUONG.map((c) => it('TEXT', c[0])));   // SPEC-020: câu ngưỡng không vào CSDL
let khoa = 0, thuLoi = false, thuEmail = true, goi, thu, prop, trig, bang, tt, loiMay, phieu;
const mkP = (email) => { const a = []; const p = { withItemResponse(x) { a.push(x); return p; }, getItemResponses: () => a, getRespondentEmail: () => email, toPrefilledUrl: () => 'https://form/prefill?ma=' + a[0].getResponse() }; return p; };
const nop = (ma, email, diem = 'Đồng ý') => { const p = mkP(email); ITEMS.forEach((i) => { const t = i.getType(), ti = i.getTitle(); if (t === 'GRID') p.withItemResponse(i.createResponse(HANG.map(() => diem))); else if (t !== 'SECTION_HEADER') p.withItemResponse(i.createResponse(/Mã/.test(ti) ? ma : /đo lường/.test(ti) ? DO[1] : 'BÍ MẬT TÊN')); }); return p; };
function moi() {
  goi = []; thu = []; prop = { KHOA_KENH: 'k' }; trig = []; loiMay = null; phieu = [];
  bang = [['Mã chuyên gia', 'Email', '', '', ''], ['CG01', 'A@x.vn', '', '', ''], ['cg02 ', 'b@x.vn', '', '', ''], ['CG03', '', '', '', '']];
  tt = { giai_doan: 'vong1', criteria: CRIT, chuyen_gia: ['CG01', 'CG02'].map((ma) => ({ ma, token: 'tok' + ma, da_nop: false })) };
}
const trang = { getDataRange: () => ({ getValues: () => bang.map((r) => r.slice()) }), getRange: (d, c) => ({ setValues: (v) => { v[0].forEach((x, i) => { bang[d - 1][c - 1 + i] = x; }); } }) };
let coTrang = true;
Object.assign(global, {
  FormApp: { getActiveForm: () => ({ collectsEmail: () => thuEmail, getItems: (t) => (t ? ITEMS.filter((i) => i.getType() === t) : ITEMS), createResponse: () => mkP(''), getResponses: () => phieu, getDestinationId: () => 's' }), ItemType: { TEXT: 'TEXT' } },
  SpreadsheetApp: { openById: () => ({ getSheetByName: () => (coTrang ? trang : null), getSheets: () => [1], insertSheet: () => { coTrang = true; bang = [[]]; return trang; } }) },
  PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => prop[k], setProperty: (k, v) => { prop[k] = v; } }) },
  ScriptApp: { getProjectTriggers: () => trig.slice(), deleteTrigger: (t) => trig.splice(trig.indexOf(t), 1), newTrigger: (h) => { const b = { getHandlerFunction: () => h, create: () => trig.push(b) }; ['forForm', 'onFormSubmit', 'timeBased', 'everyDays', 'atHour'].forEach((k) => { b[k] = () => b; }); return b; } },
  Utilities: { getUuid: () => crypto.randomUUID(), DigestAlgorithm: {}, Charset: {}, computeDigest: (a, s) => [...new Int8Array(crypto.createHash('sha256').update(s).digest())] },
  Session: { getEffectiveUser: () => ({ getEmail: () => 'chu@x.vn' }) },
  MailApp: { sendEmail: (a, s, b) => { if (thuLoi && typeof a === 'object') throw new Error('hết hạn mức'); return thu.push(typeof a === 'object' ? a : { to: a, subject: s, body: b }); } },
  LockService: { getScriptLock: () => ({ waitLock: () => { khoa++; } }) },
  UrlFetchApp: { fetch: (u, o) => { const b = JSON.parse(o.payload); goi.push([u.split('/').pop(), b, o.payload]); const bad = loiMay && /submit/.test(u); return { getResponseCode: () => (bad ? 400 : 200), getContentText: () => JSON.stringify(bad ? { message: loiMay } : /trang_thai/.test(u) ? tt : { ok: true, n: b.p_rows.length, thu: !!b.p_thu }) }; } },
});
const gui = () => goi.filter((g) => g[0] === 'delphi_form_submit');
// cài đặt: 2 trigger, chạy lại không nhân đôi, băm đúng của khóa
moi(); coTrang = false; let ra = []; console.log = (m) => ra.push(m); A.caiDat(); const k1 = prop.KHOA_KENH; A.caiDat(); console.log = () => {};
assert.strictEqual(trig.length, 2); assert.notStrictEqual(prop.KHOA_KENH, k1); assert.ok(prop.KHOA_KENH.length === 64);
assert.ok(ra.some((m) => m.includes(crypto.createHash('sha256').update(prop.KHOA_KENH).digest('hex')))); assert.ok(!ra.some((m) => m.includes(prop.KHOA_KENH)), 'không in khóa');
// nộp phiếu: đúng điểm, không lộ họ tên/email
moi(); A.khiNopPhieu({ response: nop('cg01', 'a@X.vn') }); assert.strictEqual(gui().length, 1); assert.strictEqual(thu.length, 0);
assert.ok(gui()[0][1].p_rows.length === 3 && gui()[0][1].p_rows.every((r) => r.ma_chuyen_gia === 'CG01' && r.can_thiet === 4 && r.kha_nang_do === 2) && !gui()[0][1].p_thu); assert.ok(!/BÍ MẬT|x\.vn/i.test(gui()[0][2]));
// SPEC-020: bỏ trống câu ngưỡng (Google bỏ hẳn câu đó hoặc trả chuỗi rỗng) vẫn nhận đủ
[(x) => x.filter((i) => !/^Ngưỡng/.test(i.getItem().getTitle())), (x) => x.map((i) => /^Ngưỡng/.test(i.getItem().getTitle()) ? i.getItem().createResponse('') : i)].forEach((bo) => {
  moi(); const p = nop('CG01', 'a@x.vn'), a = bo(p.getItemResponses()); p.getItemResponses = () => a; A.khiNopPhieu({ response: p }); assert.ok(gui().length === 1 && gui()[0][1].p_rows.length === 3 && !thu.length); });
// lệch email / mã không có email / CSDL từ chối / phiếu thiếu -> không ghi, báo chủ form
moi(); A.khiNopPhieu({ response: nop('CG02', 'a@x.vn') }); A.khiNopPhieu({ response: nop('CG03', '') }); A.khiNopPhieu({ response: nop('CG01', 'a@x.vn', null) }); assert.strictEqual(gui().length, 0); assert.strictEqual(thu.length, 3); assert.ok(thu.every((t) => t.to === 'chu@x.vn'));
moi(); loiMay = 'Vòng 1 đã đóng'; A.khiNopPhieu({ response: nop('CG01', 'a@x.vn') }); assert.ok(/đã đóng/.test(thu[0].body));
moi(); phieu = [nop('CG01', 'a@x.vn'), nop('CG02', 'b@x.vn'), nop('CG01', 'a@x.vn', 'Rất đồng ý')]; A.napLai(); assert.strictEqual(gui().length, 3); assert.strictEqual(gui()[2][1].p_rows[0].can_thiet, 5);
// CSDL không trả lời được trạng thái -> vẫn báo chủ form; form không thu email -> không cho cài
moi(); { const f = UrlFetchApp.fetch; UrlFetchApp.fetch = () => { throw new Error('mất mạng'); }; A.khiNopPhieu({ response: nop('CG01', 'a@x.vn') }); UrlFetchApp.fetch = f; assert.ok(thu.length === 1 && /mất mạng/.test(thu[0].body)); }
assert.ok(khoa >= 6); thuEmail = false; assert.throws(A.caiDat, /thu email/); thuEmail = true;
// gửi lỗi thì không tính lượt, hôm sau vẫn là thư mời
moi(); thuLoi = true; A.hangNgay(); thuLoi = false; assert.ok(thu.length === 1 && thu[0].to === 'chu@x.vn' && bang[1][3] === 0); A.hangNgay(); assert.ok(thu.length === 3 && !/Nhắc/.test(thu[1].subject));
// gửi thư: mỗi người một link riêng, chạy lại cùng ngày không gửi lặp, tối đa 4 thư, đổi giai đoạn thì tính lại
moi(); A.hangNgay(); assert.deepStrictEqual(thu.map((t) => t.to), ['A@x.vn', 'b@x.vn']); assert.ok(/ma=CG01/.test(thu[0].body) && /ma=CG02/.test(thu[1].body)); A.hangNgay(); assert.strictEqual(thu.length, 2);
const lui = (n) => bang.slice(1).forEach((r) => { if (r[4]) r[4] = new Date(Date.now() - n * 864e5); });
lui(2); A.hangNgay(); assert.strictEqual(thu.length, 2); for (let i = 0; i < 8; i++) { lui(3); A.hangNgay(); } assert.strictEqual(thu.length, 8); assert.ok(/^\[Nhắc\]/.test(thu[7].subject));
tt.giai_doan = 'vong2'; tt.chuyen_gia[0].da_nop = true; A.hangNgay(); assert.strictEqual(thu.length, 9); assert.ok(thu[8].to === 'b@x.vn' && thu[8].body.includes('delphi.html#expert=CG02&k=tokCG02') && !/Nhắc/.test(thu[8].subject));
tt.giai_doan = 'ahp'; A.hangNgay(); assert.ok(thu[9].body.includes('ahp.html#expert=CG02&k=tokCG02')); tt.giai_doan = null; lui(9); A.hangNgay(); assert.strictEqual(thu.length, 10);
moi(); tt.chuyen_gia = []; A.hangNgay(); assert.strictEqual(thu.length, 0, 'chưa ai "Đang bật" thì không gửi gì');
moi(); tt.chuyen_gia = [{ ma: 'CG03', token: 't', da_nop: false }]; A.hangNgay(); assert.ok(thu.length === 1 && thu[0].to === 'chu@x.vn' && /CG03/.test(thu[0].body));
// thử nghiệm: p_thu, không nộp phiếu, chỉ gửi thư cho chủ
moi(); A.thuNghiem(); assert.ok(gui().length === 1 && gui()[0][1].p_thu === true); assert.ok(thu.length === 3 && thu.every((t) => t.to === 'chu@x.vn' && /^\[Thư mẫu\]/.test(t.subject))); assert.strictEqual(bang[1][3], '');
moi(); tt.giai_doan = 'ahp'; assert.throws(A.thuNghiem, /vòng 1 đang mở/);
// thư: bản chữ và HTML cùng link, cùng mã; ký tự đặc biệt được thoát; thư nhắc có nhãn
['vong1', 'vong2', 'ahp'].forEach((g) => [false, true].forEach((n) => { const t = A.noiDungThu_(g, 'https://x/?a=1&b="<i>', n, 'CG07');
  assert.ok(t.chu.includes('https://x/?a=1&b="<i>') && t.chu.includes('CG07') && t.html.includes('CG07')); assert.strictEqual(t.html.split('href="https://x/?a=1&amp;b=&quot;&lt;i&gt;"').length, 3); assert.ok(!t.html.includes('<i>') && !/undefined|<img|<script/.test(t.html + t.chu)); assert.strictEqual(/Thư nhắc/.test(t.html), n); }));
moi(); A.hangNgay(); assert.ok(thu[0].htmlBody.includes('CG01') && !thu[0].htmlBody.includes('CG02'));
const dat = {}; { const f = FormApp.getActiveForm; const o = new Proxy({}, { get: (_, k) => (v) => { dat[k] = v; return o; } }); FormApp.getActiveForm = () => o; A.chinhForm(); FormApp.getActiveForm = f; }
assert.deepStrictEqual(dat, { setLimitOneResponsePerUser: true, setAllowResponseEdits: true, setShowLinkToRespondAgain: false, setPublishingSummary: false });
inRa('✅ appscript_delphi_tu_dong: tất cả đạt');

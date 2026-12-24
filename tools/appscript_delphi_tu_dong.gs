/**
 * SPEC-019: phiếu Delphi vòng 1 nộp trên Google Form tự vào CSDL; tự gửi link và nhắc chuyên gia (vòng 1, vòng 2, AHP).
 * Gắn với form (mở form > dấu ba chấm > Apps Script), chạy bằng tài khoản CHỦ form, kèm nguyên tệp delphi-import-core.js.
 *   1. caiDat()     tạo khóa kênh, trang "Danh bạ", 2 trigger; in ra BĂM của khóa để nạp vào CSDL. Chạy lại = đổi khóa.
 *   2. thuNghiem()  đi trọn đường phiếu -> CSDL bằng phiếu giả KHÔNG nộp, CSDL tự hoàn tác; gửi 1 thư mẫu cho chính bạn.
 *   3. napLai()     nạp lại mọi phiếu đã nộp (dùng sau khi sửa Danh bạ hoặc mất mạng).
 * Chỉ gửi mã chuyên gia và điểm ra ngoài Google. Thư chỉ gửi cho người có ô "Đang bật" trong webapp.
 */
var API = 'https://yjtbvlydphuvuebsyavh.supabase.co/rest/v1/rpc/', KHOA_CONG_KHAI = 'sb_publishable_8LF17KEVZ3XqMyAnyA6S-Q_hCGqhA5v';
var WEB = 'https://hcdc-ap.github.io/webgis/';
var TRANG_DANH_BA = 'Danh bạ', COT_DANH_BA = ['Mã chuyên gia', 'Email', 'Giai đoạn', 'Số lần gửi', 'Gửi gần nhất'];
var CACH_NGAY = 3, TOI_DA_GUI = 4;   // 1 thư mời + 3 thư nhắc
var THU = {
  vong1: ['Phiếu Delphi vòng 1', 'chấm điểm 16 tiêu chí ứng viên'],
  vong2: ['Phiếu Delphi vòng 2', 'xem lại điểm của mình cùng ý kiến chung (ẩn danh) của nhóm ở vòng 1 và chấm lại'],
  ahp: ['Phiếu so sánh cặp AHP', 'so sánh mức quan trọng giữa các tiêu chí được giữ lại'],
};

function caiDat() {
  if (!FormApp.getActiveForm().collectsEmail()) throw new Error('Form phải thu email ở chế độ "Đã xác minh" (Cài đặt > Câu trả lời).');
  var khoa = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('KHOA_KENH', khoa);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (['khiNopPhieu', 'hangNgay'].indexOf(t.getHandlerFunction()) >= 0) ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('khiNopPhieu').forForm(FormApp.getActiveForm()).onFormSubmit().create();
  ScriptApp.newTrigger('hangNgay').timeBased().everyDays(1).atHour(8).create();
  var bang = SpreadsheetApp.openById(FormApp.getActiveForm().getDestinationId());
  if (!bang.getSheetByName(TRANG_DANH_BA)) bang.insertSheet(TRANG_DANH_BA, bang.getSheets().length).getRange(1, 1, 1, COT_DANH_BA.length).setValues([COT_DANH_BA]);
  var bam = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, khoa, Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
  console.log('BĂM KHÓA KÊNH (gửi cho người quản trị CSDL, không phải bí mật): ' + bam);
  console.log('Điền mã (CG01, CG02...) và email vào trang "' + TRANG_DANH_BA + '" của Sheet trả lời.');
}

/** Trigger: có phiếu mới. */
function khiNopPhieu(e) {
  try { LockService.getScriptLock().waitLock(300000); xuLyPhieu_(e.response, trangThai_(), docDanhBa_().theoMa); }
  catch (err) { baoChu_('Phiếu vòng 1 CHƯA vào CSDL', err.message + '\nSửa xong thì chạy napLai().'); }
}

/** Nạp lại toàn bộ phiếu; mỗi mã lấy phiếu nộp SAU CÙNG hợp lệ. */
function napLai() {
  LockService.getScriptLock().waitLock(300000);   // không chạy xen với phiếu đang nộp: phiếu cũ không đè phiếu mới
  var tt = trangThai_(), db = docDanhBa_().theoMa, ok = 0, ds = FormApp.getActiveForm().getResponses();
  ds.forEach(function (r) { if (xuLyPhieu_(r, tt, db)) ok++; });
  console.log('Đã nạp ' + ok + '/' + ds.length + ' phiếu.');
}

/** Trigger mỗi ngày: gửi link cho người chưa nộp, cách nhau 3 ngày, tối đa 4 thư mỗi giai đoạn. */
function hangNgay() {
  var tt, loi = [];
  try { tt = trangThai_(); } catch (err) { baoChu_('Không đọc được trạng thái nghiên cứu', err.message); return; }
  if (!tt.giai_doan) return;
  var db = docDanhBa_(), nay = new Date();
  tt.chuyen_gia.forEach(function (cg) {
    if (cg.da_nop) return;
    var d = db.theoMa[cg.ma];
    if (!d || !d.email) { loi.push(cg.ma + ': đang bật nhưng chưa có email trong Danh bạ'); return; }
    var lan = d.giaiDoan === tt.giai_doan ? d.lan : 0;
    if (lan >= TOI_DA_GUI || (lan > 0 && nay - d.luc < CACH_NGAY * 864e5 - 36e5)) return;   // bớt 1 giờ: trigger không chạy đúng phút
    var so = db.trang.getRange(d.dong, 3, 1, 3);
    try {
      so.setValues([[tt.giai_doan, lan + 1, nay]]);   // ghi sổ trước khi gửi để không bao giờ gửi lặp
      guiThu_(d.email, tt.giai_doan, link_(tt.giai_doan, cg), lan > 0);
    } catch (err) { so.setValues([[d.giaiDoan, d.lan, d.luc.getTime() ? d.luc : '']]); loi.push(cg.ma + ': ' + err.message); }   // chưa gửi được thì mai thử lại
  });
  if (loi.length) baoChu_('Có chuyên gia chưa gửi được thư', loi.join('\n'));
}

/** Đi trọn đường mà không để lại gì: phiếu tạo trong bộ nhớ (không nộp), CSDL ghi rồi hoàn tác. */
function thuNghiem() {
  var form = FormApp.getActiveForm(), tt = trangThai_(), p = form.createResponse();
  if (tt.giai_doan !== 'vong1') throw new Error('Chỉ thử được khi vòng 1 đang mở (hiện tại: ' + tt.giai_doan + ').');
  form.getItems().forEach(function (it) {
    var t = String(it.getType());
    if (t === 'GRID') { var g = it.asGridItem(); p.withItemResponse(g.createResponse(g.getRows().map(function () { return g.getColumns()[3]; }))); }
    else if (t === 'MULTIPLE_CHOICE') { var m = it.asMultipleChoiceItem(); p.withItemResponse(m.createResponse(m.getChoices()[0].getValue())); }
    else if (t === 'TEXT') p.withItemResponse(it.asTextItem().createResponse(laMa_(it) ? 'CG01' : 'thử'));
  });
  var kq = goi_('delphi_form_submit', { p_rows: doiPhieu_(p, tt.criteria), p_thu: true });
  if (!kq.thu || kq.n !== tt.criteria.length) throw new Error('Kết quả lạ: ' + JSON.stringify(kq));
  guiThu_(Session.getEffectiveUser().getEmail(), 'vong1', link_('vong1', { ma: 'CG01' }), false);
  console.log('ĐẠT: phiếu đọc đủ ' + kq.n + ' tiêu chí, CSDL nhận và đã hoàn tác. Thư mẫu đã gửi cho bạn. Đang bật: ' + tt.chuyen_gia.length + ' chuyên gia.');
}

// ---------- nội bộ ----------
function laMa_(it) { return DelphiImportCore.norm(it.getTitle()).indexOf('ma chuyen gia') >= 0; }

/** FormResponse -> bản ghi điểm, dùng đúng bộ nhập của webapp (cùng quy tắc với nạp CSV). */
function doiPhieu_(phieu, criteria) {
  var tieuDe = [], o = [];
  phieu.getItemResponses().forEach(function (ir) {
    var it = ir.getItem(), v = ir.getResponse(), t = String(it.getType());
    if (t === 'GRID') it.asGridItem().getRows().forEach(function (h, i) { tieuDe.push(it.getTitle() + ' [' + h + ']'); o.push(v[i]); });
    else if (laMa_(it) || /\[Khả năng đo lường\]\s*$/.test(it.getTitle())) { tieuDe.push(it.getTitle()); o.push(v); }   // bỏ họ tên, đơn vị, ý kiến
  });
  var q = function (a) { return a.map(function (x) { return '"' + String(x == null ? '' : x).replace(/"/g, '""') + '"'; }).join(','); };
  var iMa = tieuDe.map(function (h) { return DelphiImportCore.norm(h).indexOf('ma chuyen gia') >= 0; }).indexOf(true);
  var r = DelphiImportCore.convert(q(tieuDe) + '\n' + q(o), 1, [String(o[iMa]).trim()], criteria, {});
  if (r.errors.length) throw new Error(r.errors.slice(0, 5).join(' '));
  return r.records;
}

function xuLyPhieu_(phieu, tt, danhBa) {
  try {
    var rows = doiPhieu_(phieu, tt.criteria), ma = rows[0].ma_chuyen_gia, email = String(phieu.getRespondentEmail() || '').trim().toLowerCase();
    if (!danhBa[ma] || !danhBa[ma].email || danhBa[ma].email.toLowerCase() !== email) throw new Error('Email người nộp không khớp Danh bạ của mã ' + ma + '. Kiểm tra rồi chạy napLai().');
    goi_('delphi_form_submit', { p_rows: rows });
    return true;
  } catch (err) { baoChu_('Phiếu vòng 1 CHƯA vào CSDL', err.message); return false; }
}

function link_(gd, cg) {
  if (gd !== 'vong1') return WEB + (gd === 'vong2' ? 'delphi.html' : 'ahp.html') + '#expert=' + cg.ma + '&k=' + cg.token;
  var form = FormApp.getActiveForm(), o = form.getItems(FormApp.ItemType.TEXT).filter(laMa_)[0];
  return form.createResponse().withItemResponse(o.asTextItem().createResponse(cg.ma)).toPrefilledUrl();
}

function guiThu_(email, gd, link, nhac) {
  MailApp.sendEmail({ to: email, name: 'Nhóm nghiên cứu HCDC', subject: (nhac ? '[Nhắc] ' : '') + THU[gd][0] + ' – bộ tiêu chí vị trí lấy mẫu nước sạch',
    body: 'Kính gửi Anh/Chị,\n\nNhóm nghiên cứu kính mời Anh/Chị ' + THU[gd][1] + ' tại đường dẫn riêng sau:\n' + link
      + '\n\nĐường dẫn chỉ dành cho Anh/Chị, xin không chuyển tiếp. Kết quả được phân tích ẩn danh. Anh/Chị có thể sửa và gửi lại cho đến khi vòng đóng, hoặc trả lời thư này nếu muốn dừng tham gia.\n\nTrân trọng cảm ơn.' });
}
function baoChu_(tieuDe, noiDung) { console.error(tieuDe + ': ' + noiDung); MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[Delphi] ' + tieuDe, noiDung); }

function docDanhBa_() {
  var trang = SpreadsheetApp.openById(FormApp.getActiveForm().getDestinationId()).getSheetByName(TRANG_DANH_BA), theoMa = {};
  if (!trang) throw new Error('Chưa có trang Danh bạ: chạy caiDat().');
  trang.getDataRange().getValues().forEach(function (r, i) {
    var ma = String(r[0]).trim().toUpperCase();
    if (i && ma) theoMa[ma] = { dong: i + 1, email: String(r[1] || '').trim(), giaiDoan: r[2], lan: Number(r[3]) || 0, luc: r[4] ? new Date(r[4]) : new Date(0) };
  });
  return { trang: trang, theoMa: theoMa };
}

function trangThai_() { return goi_('delphi_kenh_trang_thai', {}); }
function goi_(ham, thamSo) {
  thamSo.p_khoa = PropertiesService.getScriptProperties().getProperty('KHOA_KENH');
  if (!thamSo.p_khoa) throw new Error('Chưa chạy caiDat().');
  var r = UrlFetchApp.fetch(API + ham, { method: 'post', contentType: 'application/json', headers: { apikey: KHOA_CONG_KHAI }, payload: JSON.stringify(thamSo), muteHttpExceptions: true });
  var t = r.getContentText();
  if (r.getResponseCode() !== 200) { var m = t; try { m = JSON.parse(t).message || t; } catch (e) { /* không phải JSON */ } throw new Error('CSDL từ chối (' + r.getResponseCode() + '): ' + String(m).slice(0, 300)); }
  return JSON.parse(t);
}

if (typeof module !== 'undefined') module.exports = { caiDat: caiDat, khiNopPhieu: khiNopPhieu, napLai: napLai, hangNgay: hangNgay, thuNghiem: thuNghiem };

/**
 * SPEC-019: phiếu Delphi vòng 1 nộp trên Google Form tự vào CSDL; tự gửi link và nhắc chuyên gia (vòng 1, vòng 2, AHP).
 * Gắn với form (mở form > dấu ba chấm > Apps Script), chạy bằng tài khoản CHỦ form, kèm nguyên tệp delphi-import-core.js.
 *   1. caiDat()     tạo khóa kênh, trang "Danh bạ", 2 trigger; in ra BĂM của khóa để nạp vào CSDL. Chạy lại = đổi khóa.
 *   2. thuNghiem()  đi trọn đường phiếu -> CSDL bằng phiếu giả KHÔNG nộp, CSDL tự hoàn tác; gửi 3 thư mẫu cho chính bạn.
 *   3. chinhForm()  bật: mỗi người 1 phiếu, được sửa phiếu; tắt: xem tổng hợp câu trả lời của người khác. Không đổi khóa.
 *   4. napLai()     nạp lại mọi phiếu đã nộp (dùng sau khi sửa Danh bạ hoặc mất mạng).
 * Chỉ gửi mã chuyên gia và điểm ra ngoài Google. Thư chỉ gửi cho người có ô "Đang bật" trong webapp.
 */
var API = 'https://yjtbvlydphuvuebsyavh.supabase.co/rest/v1/rpc/', KHOA_CONG_KHAI = 'sb_publishable_8LF17KEVZ3XqMyAnyA6S-Q_hCGqhA5v';
var WEB = 'https://hcdc-ap.github.io/webgis/';
var TRANG_DANH_BA = 'Danh bạ', COT_DANH_BA = ['Mã chuyên gia', 'Email', 'Giai đoạn', 'Số lần gửi', 'Gửi gần nhất'];
var CACH_NGAY = 3, TOI_DA_GUI = 4;   // 1 thư mời + 3 thư nhắc
var DE_TAI = 'Xây dựng bộ tiêu chí xác định vị trí điểm lấy mẫu giám sát ngoại kiểm chất lượng nước sạch sử dụng cho mục đích sinh hoạt tại Thành phố Hồ Chí Minh';
var THU = {
  vong1: { buoc: 'Bước 1/3', ten: 'Phiếu Delphi vòng 1', nut: 'Mở phiếu vòng 1', viec: 'chấm điểm 16 tiêu chí ứng viên',
    cach: ['Đăng nhập đúng tài khoản Google của địa chỉ email này để phiếu được ghi nhận.', 'Mã chuyên gia đã được điền sẵn, xin giữ nguyên.', 'Mỗi tiêu chí chấm ba phương diện theo thang 1–5 và chọn một mức khả năng đo lường.'],
    sua: 'Anh/Chị có thể mở lại phiếu để sửa cho đến khi vòng 1 đóng.' },
  vong2: { buoc: 'Bước 2/3', ten: 'Phiếu Delphi vòng 2', nut: 'Mở phiếu vòng 2', viec: 'xem lại điểm của mình cùng ý kiến chung của nhóm ở vòng 1, sau đó chấm lại từng tiêu chí',
    cach: ['Không cần đăng nhập: đường dẫn trong thư này là của riêng Anh/Chị.', 'Phiếu hiện điểm vòng 1 của Anh/Chị để tham khảo, không chọn sẵn ô nào. Anh/Chị chọn lại điểm cũ hoặc đổi điểm đều được.', 'Ý kiến của nhóm chỉ hiển thị dưới dạng thống kê, không kèm tên người.'],
    sua: 'Anh/Chị có thể mở lại đường dẫn để sửa và gửi lại cho đến khi vòng 2 đóng.' },
  ahp: { buoc: 'Bước 3/3', ten: 'Phiếu so sánh cặp AHP', nut: 'Mở phiếu so sánh', viec: 'so sánh mức quan trọng giữa các tiêu chí đã được giữ lại',
    cach: ['Không cần đăng nhập: đường dẫn trong thư này là của riêng Anh/Chị.', 'Với mỗi cặp, chọn tiêu chí quan trọng hơn và mức độ theo thang 1–9.', 'Nếu có các so sánh mâu thuẫn với nhau, trang sẽ chỉ ra sau khi gửi để Anh/Chị xem lại.'],
    sua: 'Sau khi gửi, mỗi phần có so sánh mâu thuẫn được xem lại và gửi thêm một lần; các phần khác được ghi nhận ngay.' },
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

/** Mỗi chuyên gia đúng một phiếu và sửa được phiếu đó; không ai xem được câu trả lời của người khác (nguyên tắc Delphi). */
function chinhForm() {
  FormApp.getActiveForm().setLimitOneResponsePerUser(true).setAllowResponseEdits(true).setShowLinkToRespondAgain(false).setPublishingSummary(false);
  console.log('Đã chỉnh cài đặt form.');
}

/** Trigger: có phiếu mới hoặc phiếu được sửa. */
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
      guiThu_(d.email, tt.giai_doan, link_(tt.giai_doan, cg), lan > 0, cg.ma);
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
  ['vong1', 'vong2', 'ahp'].forEach(function (gd) { guiThu_(Session.getEffectiveUser().getEmail(), gd, link_(gd, { ma: 'CG01', token: 'thu-mau' }), false, 'CG01', true); });
  console.log('ĐẠT: phiếu đọc đủ ' + kq.n + ' tiêu chí, CSDL nhận và đã hoàn tác. 3 thư mẫu đã gửi cho bạn. Đang bật: ' + tt.chuyen_gia.length + ' chuyên gia.');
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

function guiThu_(email, gd, link, nhac, ma, mau) {
  var t = noiDungThu_(gd, link, nhac, ma);
  MailApp.sendEmail({ to: email, name: 'Nhóm nghiên cứu HCDC', subject: (mau ? '[Thư mẫu] ' : '') + t.tieuDe, body: t.chu, htmlBody: t.html });
}

/** Thư HTML (bảng + CSS nội tuyến cho Gmail/Outlook, không ảnh ngoài) kèm bản chữ thuần cùng nội dung. */
function noiDungThu_(gd, link, nhac, ma) {
  var t = THU[gd], h = function (x) { return String(x).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); };
  var mo = nhac ? 'Phiếu của Anh/Chị ở bước này chưa hoàn tất. Nếu thuận tiện, kính mời Anh/Chị ' + t.viec + '.' : 'Nhóm nghiên cứu trân trọng kính mời Anh/Chị ' + t.viec + '.';
  var rieng = 'Đường dẫn chỉ dành cho Anh/Chị, xin không chuyển tiếp. Khi phân tích, nhóm chỉ dùng mã chuyên gia và điểm; họ tên không được công bố.';
  var dung = 'Việc tham gia là tự nguyện. Nếu cần hỗ trợ hoặc muốn dừng tham gia, xin trả lời thư này.';
  var chu = ['Kính gửi Anh/Chị,', mo, 'Đề tài: ' + DE_TAI + '.', 'Mã chuyên gia: ' + ma, t.nut + ':\n' + link, t.cach.map(function (x) { return '- ' + x; }).join('\n'), t.sua, rieng, dung, 'Trân trọng cảm ơn,\nNhóm nghiên cứu\nTrung tâm Kiểm soát bệnh tật Thành phố Hồ Chí Minh (HCDC)'].join('\n\n');
  var p = function (x, them) { return '<p style="margin:0 0 16px;' + (them || '') + '">' + x + '</p>'; };
  var html = '<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#eef3f4">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef3f4"><tr><td align="center" style="padding:24px 12px">'
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border:1px solid #d5e0e2;font-family:Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#24343a">'
    + '<tr><td style="background:#006a75;padding:24px 28px;color:#ffffff"><div style="font-size:13px;line-height:1.5;color:#d5eef1">Trung tâm Kiểm soát bệnh tật Thành phố Hồ Chí Minh</div>'
    + '<div style="font-size:23px;line-height:1.35;font-weight:bold;padding-top:8px">' + h(t.ten) + '</div><div style="font-size:14px;color:#d5eef1;padding-top:4px">' + t.buoc + (nhac ? ' · Thư nhắc' : '') + '</div></td></tr>'
    + '<tr><td style="padding:28px 28px 12px">' + p('Kính gửi Anh/Chị,') + p(h(mo))
    + '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 24px;background:#f3f8f9"><tr><td style="padding:14px 18px;font-size:14px;line-height:1.55"><span style="color:#4d6067">Đề tài</span><br>' + h(DE_TAI)
    + '<br><br><span style="color:#4d6067">Mã chuyên gia</span><br><strong style="font-size:16px">' + h(ma) + '</strong></td></tr></table>'
    + '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:0 0 24px"><tr><td style="background:#b8460e;border-radius:6px"><a href="' + h(link) + '" style="display:inline-block;padding:14px 28px;color:#ffffff;font-weight:bold;font-size:16px;text-decoration:none">' + h(t.nut) + '</a></td></tr></table>'
    + '<ul style="margin:0 0 16px;padding-left:20px">' + t.cach.map(function (x) { return '<li style="margin:0 0 8px">' + h(x) + '</li>'; }).join('') + '</ul>' + p(h(t.sua))
    + p('Trân trọng cảm ơn,<br><strong>Nhóm nghiên cứu</strong>') + '</td></tr>'
    + '<tr><td style="padding:18px 28px 24px;border-top:1px solid #d5e0e2;font-size:13px;line-height:1.55;color:#4d6067">' + p(h(rieng), 'margin-bottom:10px;') + p(h(dung), 'margin-bottom:10px;')
    + 'Nếu nút không mở được, xin chép đường dẫn này vào trình duyệt:<br><a href="' + h(link) + '" style="color:#006a75;word-break:break-all">' + h(link) + '</a></td></tr></table></td></tr></table></body></html>';
  return { tieuDe: (nhac ? '[Nhắc] ' : '') + t.ten + ' – bộ tiêu chí vị trí lấy mẫu nước sạch', chu: chu, html: html };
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

if (typeof module !== 'undefined') module.exports = { caiDat: caiDat, khiNopPhieu: khiNopPhieu, napLai: napLai, hangNgay: hangNgay, thuNghiem: thuNghiem, chinhForm: chinhForm, noiDungThu_: noiDungThu_ };

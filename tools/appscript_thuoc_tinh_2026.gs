/**
 * SPEC-018 mục 4.6: đồng bộ trang "Data_2026" -> bảng nghiên cứu trên CSDL, mỗi ngày một lần.
 * Tạo dự án RIÊNG tại script.google.com (KHÔNG mở Apps Script từ trong trang tính): người có quyền sửa trang tính sẽ đọc được
 * mã và khóa nếu script gắn với trang. Điền ID_TRANG_TINH rồi chạy lần lượt:
 *   1. caiDat()   tạo khóa kênh, đặt lịch 6 giờ sáng; gửi dòng "BĂM KHÓA KÊNH" cho người quản trị CSDL. Chạy lại sẽ đổi khóa.
 *   2. chayThu()  kiểm trọn đường đi, CSDL tự hoàn tác, không lưu gì.
 *   3. dongBo()   ghi thật ngay (lịch hằng ngày cũng gọi hàm này).
 *   dongBoChoPhepGiam()  chỉ dùng khi cố ý xóa nhiều ô (bình thường giảm quá 10% thì bị chặn).
 * Tọa độ (SPEC-018 mục 4.7) chỉ gửi thành đề xuất; admin duyệt trên webapp thì CSDL mới đổi.
 * Ô trống, "Không áp dụng", "Chưa có số liệu" là thiếu dữ liệu, không bao giờ thành 0. Ô sai được liệt kê ở trang "Loi_dong_bo".
 */
var ID_TRANG_TINH = '';
var BO_DU_LIEU = 'nk2026', TRANG = 'Data_2026', TRANG_LOI = 'Loi_dong_bo';
var API = 'https://yjtbvlydphuvuebsyavh.supabase.co/rest/v1/rpc/', KHOA_CONG_KHAI = 'sb_publishable_8LF17KEVZ3XqMyAnyA6S-Q_hCGqhA5v';

// ---------- Phần thuần (test/appscript_thuoc_tinh_test.js) ----------
var THIEU = ['', 'n/a', 'na', 'chưa có', 'chưa có số liệu', 'không áp dụng', 'chưa rõ', 'không rõ', 'không xác định', '-'];
function chu_(v) { return v === null || v === undefined ? '' : String(v).trim().normalize('NFC'); }
function so_(min, max, nguyen) {
  return function (v) {
    var t = typeof v === 'number' ? v : /^\d+([.,]\d+)?$/.test(chu_(v)) ? Number(chu_(v).replace(',', '.')) : NaN;
    if (!isFinite(t) || t < min || t > max || (nguyen && t % 1)) throw new Error('phải là số' + (nguyen ? ' nguyên' : '') + ' từ ' + min + ' đến ' + max);
    return t;
  };
}
function coKhong_(v) { var t = chu_(v).toLowerCase(); if (t === '1' || t === 'có' || t === 'true') return true; if (t === '0' || t === 'không' || t === 'false') return false; throw new Error('chỉ nhận Có hoặc Không'); }
function viTri_(v) {
  var t = { 'đầu': 'Đầu', 'giữa': 'Giữa', 'cuối': 'Cuối' }[chu_(v).toLowerCase()];
  if (!t) throw new Error('chỉ Đầu, Giữa, Cuối được tính điểm; giá trị này coi là thiếu, cần nhóm nghiên cứu quyết');
  return t;
}
function ngay_(v) {
  if (Object.prototype.toString.call(v) === '[object Date]') return new Date(v.getTime() + 7 * 3600e3).toISOString().slice(0, 10);   // giờ Việt Nam
  var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(chu_(v)), d = m && new Date(Date.UTC(+m[3], m[2] - 1, +m[1]));
  if (!d || d.getUTCDate() !== +m[1] || d.getUTCMonth() !== m[2] - 1) throw new Error('ngày phải dạng dd/mm/yyyy');
  return d.toISOString().slice(0, 10);
}
function uocLuong_(v) {
  return chu_(v).toUpperCase().split(/[\s,;]+/).filter(String).map(function (m) {
    if (!/^XR(0[1-7]|10|11)$/.test(m)) throw new Error('mã "' + m + '" không hợp lệ (ví dụ đúng: XR02, XR04)');
    return m.replace('XR', 'KN');
  });
}
var COT = [
  ['XR01. Điểm nằm ở đầu, giữa hay cuối mạng cấp nước?', 'vi_tri_mang', viTri_], ['XR02. Áp lực nước tại điểm (mét cột nước)', 'ap_luc_m', so_(0, 200)], ['XR03. Thời gian nước lưu trong ống trước khi tới điểm (giờ)', 'water_age_gio', so_(0, 2000)],
  ['XR04. Tuổi đoạn ống tại điểm (năm)', 'tuoi_ong_nam', so_(0, 150)], ['XR04. Vật liệu đoạn ống tại điểm', 'vat_lieu_ong', chu_], ['XR05. Điểm có bất lợi về thủy lực theo ngưỡng hướng dẫn không?', 'diem_bat_loi', coKhong_],
  ['XR06. Nước có qua bể chứa hoặc trạm tăng áp trước khi tới người dùng không?', 'qua_be_chua', coKhong_], ['XR07. Nước tại chính điểm này có lấy từ giếng khoan hoặc nguồn tự khai thác không?', 'nguon_gieng', coKhong_],
  ['XR10. Số vụ phản ánh, khiếu nại về chất lượng nước trong phường/xã, năm 2026', 'so_khieu_nai', so_(0, 100000, true)], ['XR11. Khu vực này có mới đấu nối hoặc mở rộng mạng trong năm 2026 không?', 'moi_dau_noi', coKhong_],
  ['Số liệu lấy từ đâu?', 'nguon_du_lieu', chu_], ['Ngày điền (ngày/tháng/năm)', 'ngay_thu_thap', ngay_], ['Mục nào chỉ là ước lượng? (ghi mã, ví dụ: XR02, XR04)', 'uoc_luong', uocLuong_],
];
/** bang = getValues(). Trả { dong: [...], loi: [[dòng, mã điểm, cột, giá trị, lý do]] }. Thiếu cột hoặc trùng mã thì dừng hẳn. */
function chuyenBang(bang) {
  var h = bang[0].map(function (v) { return chu_(v).replace(/\s+/g, ' '); }), vt = {}, dong = [], loi = [], daCo = {}, theoXa = {};
  ['Mã điểm', 'Phường/xã'].concat(COT.map(function (c) { return c[0]; })).forEach(function (c) {
    vt[c] = h.indexOf(c);
    if (vt[c] < 0 || h.lastIndexOf(c) !== vt[c]) throw new Error('Trang ' + TRANG + ' thiếu hoặc trùng cột "' + c + '"');
  });
  bang.slice(1).forEach(function (r, i) {
    var ma = chu_(r[vt['Mã điểm']]);
    if (!ma) { if (r.some(function (v) { return chu_(v); })) throw new Error('Dòng ' + (i + 2) + ' có dữ liệu nhưng mất mã điểm'); return; }
    if (daCo[ma]) throw new Error('Mã điểm ' + ma + ' bị trùng ở dòng ' + daCo[ma] + ' và ' + (i + 2));
    daCo[ma] = i + 2;
    var o = { diem_id: ma };
    COT.forEach(function (c) {
      var v = r[vt[c[0]]]; o[c[1]] = c[1] === 'uoc_luong' ? [] : null;
      if (THIEU.indexOf(chu_(v).toLowerCase()) >= 0) return;
      try { o[c[1]] = c[2](v); } catch (e) { loi.push([i + 2, ma, c[0], chu_(v), e.message]); if (c[1] === 'uoc_luong') o.uoc_luong = COT_UOC_LUONG_TAT_CA; }
    });
    dong.push(o);
    var xa = chu_(r[vt['Phường/xã']]).toLowerCase().replace(/\s+/g, ' ');
    if (xa && o.so_khieu_nai !== null) (theoXa[xa] = theoXa[xa] || []).push(o);
  });
  // SPEC-020: XR10 đếm theo phường/xã nên mọi điểm cùng phường/xã phải cùng một số; lệch thì coi là thiếu, không tự chọn số nào
  var cotXa = COT.filter(function (c) { return c[1] === 'so_khieu_nai'; })[0][0];
  Object.keys(theoXa).forEach(function (xa) {
    var ds = theoXa[xa];
    if (ds.every(function (o) { return o.so_khieu_nai === ds[0].so_khieu_nai; })) return;
    ds.forEach(function (o) { loi.push([daCo[o.diem_id], o.diem_id, cotXa, String(o.so_khieu_nai), 'các điểm cùng phường/xã ghi số vụ khác nhau']); o.so_khieu_nai = null; });
  });
  return { dong: dong, loi: loi };
}
var TD = { lat: 'Vĩ độ hiện có', lng: 'Kinh độ hiện có', latDung: 'Vĩ độ đúng (chỉ ghi khi tọa độ hiện có sai)', lngDung: 'Kinh độ đúng (chỉ ghi khi tọa độ hiện có sai)', xacNhan: 'Tọa độ hiện có đúng vị trí lấy mẫu không?' };
/** Tọa độ đề xuất: hai cột "đúng" nếu có đủ, không thì hai cột "hiện có". Dòng lỗi thì bỏ và báo, không đoán. Gọi sau chuyenBang (đã kiểm mã điểm). */
function chuyenToaDo(bang) {
  var h = bang[0].map(function (v) { return chu_(v).replace(/\s+/g, ' '); }), vt = { ma: h.indexOf('Mã điểm') }, dong = [], loi = [];
  Object.keys(TD).forEach(function (k) { vt[k] = h.indexOf(TD[k]); if (vt[k] < 0 || h.lastIndexOf(TD[k]) !== vt[k]) throw new Error('Trang ' + TRANG + ' thiếu hoặc trùng cột "' + TD[k] + '"'); });
  bang.slice(1).forEach(function (r, i) {
    var ma = chu_(r[vt.ma]); if (!ma) return;
    var coLat = chu_(r[vt.latDung]) !== '', coLng = chu_(r[vt.lngDung]) !== '', sua = coLat || coLng, o = { diem_id: ma, xac_nhan: chu_(r[vt.xacNhan]) || null }, tot = true;
    [['lat', 8, 12], ['lng', 105, 108]].forEach(function (c) {
      var k = c[0] + (sua ? 'Dung' : ''), v = r[vt[k]];
      try { if (sua && !(coLat && coLng) && !chu_(v)) throw new Error('phải ghi đủ cả vĩ độ đúng và kinh độ đúng'); o[c[0]] = so_(c[1], c[2])(v); } catch (e) { tot = false; loi.push([i + 2, ma, TD[k], chu_(v), e.message]); }
    });
    if (tot) dong.push(o);
  });
  return { dong: dong, loi: loi };
}
// ô ước lượng gõ sai: coi mọi tiêu chí của dòng là ước lượng cho tới khi sửa (không để giá trị phỏng đoán lọt vào như số thật)
var COT_UOC_LUONG_TAT_CA = ['KN01', 'KN02', 'KN03', 'KN04', 'KN05', 'KN06', 'KN07', 'KN10', 'KN11'];

// ---------- Phần gọi Google / CSDL ----------
function caiDat() {
  moTrang_();
  var khoa = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '');
  PropertiesService.getScriptProperties().setProperty('KHOA_KENH', khoa);
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'dongBo') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('dongBo').timeBased().everyDays(1).atHour(6).create();
  var bam = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, khoa, Utilities.Charset.UTF_8).map(function (b) { return ('0' + (b & 255).toString(16)).slice(-2); }).join('');
  console.log('BĂM KHÓA KÊNH (gửi cho người quản trị CSDL, không phải bí mật): ' + bam);
}
function chayThu() { chay_(true, false); }
function dongBo() { chay_(false, false); }
function dongBoChoPhepGiam() { chay_(false, true); }

function moTrang_() {
  if (!ID_TRANG_TINH) throw new Error('Chưa điền ID_TRANG_TINH ở đầu tệp.');
  var bang = SpreadsheetApp.openById(ID_TRANG_TINH);
  if (!bang.getSheetByName(TRANG)) throw new Error('Không thấy trang "' + TRANG + '"');
  return bang;
}
function chay_(thu, choGiam) {
  try {
    var bang = moTrang_(), v = bang.getSheetByName(TRANG).getDataRange().getValues(), k = chuyenBang(v), td = chuyenToaDo(v), loi = k.loi.concat(td.loi);
    var t = bang.getSheetByName(TRANG_LOI) || bang.insertSheet(TRANG_LOI, bang.getSheets().length);
    t.clearContents(); t.getRange(1, 1, loi.length + 1, 5).setNumberFormat('@').setValues([['Dòng', 'Mã điểm', 'Cột', 'Giá trị', 'Lý do (ô này đang được coi là thiếu)']].concat(loi));
    var r = goi_('research_points_sync', { p_dataset: BO_DU_LIEU, p_rows: k.dong, p_thu: thu, p_cho_giam: choGiam });
    console.log((thu ? 'ĐẠT (chạy thử, không lưu): ' : 'Đã đồng bộ: ') + r.n + ' điểm, ' + loi.length + ' ô lỗi. Số ô có dữ liệu: ' + JSON.stringify(r.co_du_lieu));
    var x = goi_('research_toado_nhan', { p_dataset: BO_DU_LIEU, p_rows: td.dong, p_thu: thu });
    console.log('Tọa độ: ' + x.moi + ' đề xuất mới, ' + x.cho_duyet + ' đang chờ duyệt trên webapp.' + (x.ngoai_ranh_gioi.length ? ' Ngoài ranh giới TP.HCM, không nhận: ' + x.ngoai_ranh_gioi.join(', ') : ''));
    if (!thu && x.moi) MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[Data_2026] Có ' + x.moi + ' đề xuất tọa độ mới', 'Vào webapp, nút "Chấm điểm nguy cơ", khối "Bộ dữ liệu nghiên cứu 2026", bấm "Duyệt tọa độ". CSDL chưa đổi cho tới khi duyệt.');
  } catch (e) {
    MailApp.sendEmail(Session.getEffectiveUser().getEmail(), '[Data_2026] Không đồng bộ được', e.message + '\n\nCSDL giữ nguyên dữ liệu lần đồng bộ trước.');
    throw e;
  }
}
function goi_(ham, thamSo) {
  thamSo.p_khoa = PropertiesService.getScriptProperties().getProperty('KHOA_KENH');
  if (!thamSo.p_khoa) throw new Error('Chưa chạy caiDat().');
  var r = UrlFetchApp.fetch(API + ham, { method: 'post', contentType: 'application/json', headers: { apikey: KHOA_CONG_KHAI }, payload: JSON.stringify(thamSo), muteHttpExceptions: true });
  var t = r.getContentText();
  if (r.getResponseCode() !== 200) { var m = t; try { m = JSON.parse(t).message || t; } catch (e) { /* không phải JSON */ } throw new Error('CSDL từ chối (' + r.getResponseCode() + '): ' + String(m).slice(0, 300)); }
  return JSON.parse(t);
}

if (typeof module !== 'undefined') module.exports = { chuyenBang: chuyenBang, chuyenToaDo: chuyenToaDo, TD: TD, COT: COT, caiDat: caiDat, chayThu: chayThu, dongBo: dongBo };

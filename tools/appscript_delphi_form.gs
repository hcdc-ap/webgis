/**
 * Sửa Google Form Delphi vòng 1 cho khớp đề cương (SPEC-018, SPEC-021): mốc thang ở Phụ lục 4, định nghĩa và ngưỡng ở Bảng 2.2,
 * "Khả năng đo lường" là câu trắc nghiệm riêng, thêm hai câu không bắt buộc "Đơn vị cung cấp; tần suất" và "Ý kiến" cho mỗi tiêu chí.
 * Cách chạy (tài khoản CHỦ form): mở form > dấu ba chấm > Apps Script > dán tệp này và delphi-import-core.js > chọn hàm suaForm > Chạy.
 * Script tự sao lưu form trước khi sửa, KHÔNG sửa gì nếu form đã có phiếu hoặc cấu trúc khác mong đợi, chạy lại an toàn.
 * Không ghi ID form/Sheet vào tệp này vì kho mã công khai.
 */
var HANG_LIKERT = ['Cần thiết', 'Phù hợp', 'Khả thi'];
var COT_LIKERT = ['1', '2', '3', '4', '5'];
var HANG_DO = 'Khả năng đo lường';
var LUA_CHON_DO = ['Có sẵn ngay', 'Có thể thu thập trong kỳ nghiên cứu', 'Chưa có dữ liệu'];
var CAU_THEM = [HANG_DO, 'Đơn vị cung cấp; tần suất', 'Ý kiến'];   // thứ tự ngay sau câu lưới
var TEN_XR07 = 'Khu vực đã có mạng cấp nước nhưng người dân còn dùng nước giếng';
// thứ tự 16 câu lưới và chữ phải có trong tiêu đề (đã bỏ dấu), để không gắn nhầm định nghĩa
var TIEU_CHI = [['KN01', 'cuoi mang'], ['KN02', 'ap luc'], ['KN03', 'thoi gian luu nuoc'], ['KN04', 'duong ong'], ['KN05', 'bat loi thuy luc'], ['KN06', 'be chua'], ['KN07', 'gieng'], ['KN08', 'nguon o nhiem'],
  ['KN09', 'theo mua'], ['KN10', 'khieu nai'], ['KN11', 'dau noi'], ['HQ01', 'mat do dan cu'], ['HQ02', 'de bi ton thuong'], ['HQ03', 'tieu hoa'], ['DBP01', 'vung mu'], ['DBP02', 'mat do diem giam sat']];

function moTa_() {
  var T = DelphiImportCore.THANG;
  return 'Kính mời Anh/Chị đánh giá từng tiêu chí ứng viên. Định nghĩa và ngưỡng của tiêu chí ghi ngay dưới tên. Ba phương diện chấm từ 1 đến 5:\n'
    + [T.can_thiet, T.phu_hop, T.kha_thi].join('\n')
    + '\nKhả năng đo lường: chọn một trong ba mức theo thực tế dữ liệu. Đơn vị cung cấp, tần suất và Ý kiến không bắt buộc.\nKết quả được phân tích ẩn danh theo nguyên tắc KAMET.';
}
function huongDan_(ma) { var T = DelphiImportCore.THANG; return [DelphiImportCore.DINH_NGHIA[ma], T.can_thiet, T.phu_hop, T.kha_thi].join('\n'); }

function suaForm() {
  var form = FormApp.getActiveForm();
  if (form.getResponses().length) throw new Error('Form đã có phiếu trả lời: KHÔNG sửa cấu trúc.');
  var luoi = form.getItems(FormApp.ItemType.GRID).map(function (it) { return it.asGridItem(); }), cau = {};
  form.getItems().forEach(function (it) { cau[it.getTitle()] = it; });
  // Kiểm hết rồi mới sửa: không để form dở dang
  if (luoi.length !== TIEU_CHI.length) throw new Error('Cần ' + TIEU_CHI.length + ' câu lưới, form có ' + luoi.length + '.');
  if (Object.keys(cau).some(function (x) { return /^(Ngưỡng (XR|HQ)|Góp ý ngưỡng)/.test(x); })) throw new Error('Form còn câu hỏi ngưỡng. Đề cương không hỏi ngưỡng: xóa các câu "Ngưỡng ..." và mục "Góp ý ngưỡng" rồi chạy lại.');
  var viec = luoi.map(function (g, i) {
    var ma = TIEU_CHI[i][0], cu = g.getTitle(), h = g.getRows().map(function (x) { return String(x).trim(); }).join('|');
    if (h !== HANG_LIKERT.join('|') && h !== HANG_LIKERT.concat(HANG_DO).join('|')) throw new Error('Câu "' + cu + '" có các hàng khác mong đợi: ' + h);
    if (g.getColumns().length !== 5) throw new Error('Câu "' + cu + '" không có đúng 5 mức chấm.');
    if (DelphiImportCore.norm(cu).indexOf(TIEU_CHI[i][1]) < 0) throw new Error('Câu lưới thứ ' + (i + 1) + ' phải là ' + ma + ' nhưng tiêu đề là "' + cu + '".');
    var ten = ma === 'KN07' ? cu.replace(/Nguồn giếng khoan/i, TEN_XR07) : cu;
    if (ma === 'KN07' && ten.indexOf(TEN_XR07) < 0) throw new Error('Không nhận ra tên cũ của XR07: "' + cu + '".');
    var d = cau[tieuDe_(cu, HANG_DO)];
    if (d && (String(d.getType()) !== 'MULTIPLE_CHOICE' || d.asMultipleChoiceItem().getChoices().map(function (c) { return c.getValue(); }).join('|') !== LUA_CHON_DO.join('|'))) throw new Error('Câu "' + d.getTitle() + '" không phải trắc nghiệm đúng ba lựa chọn: ' + LUA_CHON_DO.join('; ') + '.');
    var dung = ten === cu && h === HANG_LIKERT.join('|') && g.getColumns().join('|') === COT_LIKERT.join('|') && g.getHelpText() === huongDan_(ma) && CAU_THEM.every(function (c) { return cau[tieuDe_(cu, c)]; });
    return { g: g, ma: ma, cu: cu, ten: ten, dung: dung };
  }).filter(function (v) { return !v.dung; });
  if (!viec.length && form.getDescription() === moTa_()) { console.log('Form đã đúng cấu trúc, không sửa gì.'); return 0; }

  DriveApp.getFileById(form.getId()).makeCopy('SAO LƯU - ' + form.getTitle());
  viec.forEach(function (v) {
    CAU_THEM.forEach(function (c, k) {
      var it = cau[tieuDe_(v.cu, c)];
      if (it) { if (v.ten !== v.cu) it.setTitle(tieuDe_(v.ten, c)); return; }
      it = (k === 0 ? form.addMultipleChoiceItem().setChoiceValues(LUA_CHON_DO) : k === 1 ? form.addTextItem() : form.addParagraphTextItem()).setTitle(tieuDe_(v.ten, c)).setRequired(k === 0);
      form.moveItem(it.getIndex(), v.g.getIndex() + 1 + k);
    });
    v.g.setTitle(v.ten).setHelpText(huongDan_(v.ma)).setRows(HANG_LIKERT).setColumns(COT_LIKERT);
  });
  form.setDescription(moTa_());
  // Trang tính cũ giữ cột của cấu trúc cũ nên sẽ trùng tên với câu mới: nối sang trang trả lời mới, đủ thứ tự cột.
  var sheetId = null;
  try { sheetId = form.getDestinationId(); } catch (e) { console.log('Form chưa nối Sheet.'); }
  if (sheetId) {
    form.removeDestination();
    try { form.setDestination(FormApp.DestinationType.SPREADSHEET, sheetId); } catch (e) { throw new Error('Form đã sửa xong nhưng CHƯA nối lại được trang tính. Vào form > Câu trả lời > Liên kết với Trang tính, chọn lại trang tính cũ. (' + e.message + ')'); }
  }
  console.log('Đã sửa ' + viec.length + ' tiêu chí. Dùng trang trả lời MỚI trong Sheet; trang cũ (trống) có thể xóa tay.');
  return viec.length;
}
function tieuDe_(ten, cau) { return ten + ' [' + cau + ']'; }

if (typeof module !== 'undefined') module.exports = { suaForm: suaForm, LUA_CHON_DO: LUA_CHON_DO, HANG_LIKERT: HANG_LIKERT, CAU_THEM: CAU_THEM, TEN_XR07: TEN_XR07 };

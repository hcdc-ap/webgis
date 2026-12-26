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
var GOI_Y = ['', 'Đơn vị nào có số liệu này và bao lâu cập nhật một lần? Ví dụ: Đơn vị cấp nước; hằng tháng. Không rõ thì bỏ trống.', ''];   // dòng hướng dẫn của từng câu ở CAU_THEM
var TEN_XR07 = 'Khu vực đã có mạng cấp nước nhưng người dân còn dùng nước giếng';
// thứ tự 16 câu lưới và chữ phải có trong tiêu đề (đã bỏ dấu), để không gắn nhầm định nghĩa
var TIEU_CHI = [['KN01', 'cuoi mang'], ['KN02', 'ap luc'], ['KN03', 'thoi gian luu nuoc'], ['KN04', 'duong ong'], ['KN05', 'bat loi thuy luc'], ['KN06', 'be chua'], ['KN07', 'gieng'], ['KN08', 'nguon o nhiem'],
  ['KN09', 'theo mua'], ['KN10', 'khieu nai'], ['KN11', 'dau noi'], ['HQ01', 'mat do dan cu'], ['HQ02', 'de bi ton thuong'], ['HQ03', 'tieu hoa'], ['DBP01', 'vung mu'], ['DBP02', 'mat do diem giam sat']];

function moTa_() {
  var T = DelphiImportCore.THANG;
  return 'Kính mời Anh/Chị đánh giá từng tiêu chí ứng viên. Tên tiêu chí viết IN HOA, định nghĩa và ngưỡng ghi ngay bên dưới.\n\nTHANG ĐIỂM 1–5\n• '
    + [T.can_thiet, T.phu_hop, T.kha_thi].join('\n• ')
    + '\n\nKHẢ NĂNG ĐO LƯỜNG: chọn một trong ba mức theo thực tế dữ liệu.\nKHÔNG BẮT BUỘC: Đơn vị cung cấp; tần suất và Ý kiến.\n\nKết quả được phân tích ẩn danh theo nguyên tắc KAMET.';
}
function huongDan_(ma) { var T = DelphiImportCore.THANG; return 'ĐỊNH NGHĨA: ' + DelphiImportCore.DINH_NGHIA[ma] + '\n\nTHANG ĐIỂM\n• ' + [T.can_thiet, T.phu_hop, T.kha_thi].join('\n• '); }
// Apps Script không tô đậm được chữ trên form nên làm nổi tên tiêu chí bằng chữ in hoa; bộ đọc phiếu không phân biệt hoa thường.
function inHoa_(ten) { var i = ten.indexOf(':') + 1; return ten.slice(0, i) + ten.slice(i).toUpperCase(); }

function suaForm() {
  var form = FormApp.getActiveForm();
  if (form.getResponses().length) throw new Error('Form đã có phiếu trả lời: KHÔNG sửa cấu trúc.');
  var luoi = form.getItems(FormApp.ItemType.GRID).map(function (it) { return it.asGridItem(); }), cau = {};
  form.getItems().forEach(function (it) { cau[DelphiImportCore.norm(it.getTitle())] = it; });
  var tim = function (ten, c) { return cau[DelphiImportCore.norm(tieuDe_(ten, c))]; };
  // Kiểm hết rồi mới sửa: không để form dở dang
  if (luoi.length !== TIEU_CHI.length) throw new Error('Cần ' + TIEU_CHI.length + ' câu lưới, form có ' + luoi.length + '.');
  if (Object.keys(cau).some(function (x) { return /^(nguong (xr|hq)|gop y nguong)/.test(x); })) throw new Error('Form còn câu hỏi ngưỡng. Đề cương không hỏi ngưỡng: xóa các câu "Ngưỡng ..." và mục "Góp ý ngưỡng" rồi chạy lại.');
  var viec = luoi.map(function (g, i) {
    var ma = TIEU_CHI[i][0], cu = g.getTitle(), h = g.getRows().map(function (x) { return String(x).trim(); }).join('|');
    if (h !== HANG_LIKERT.join('|') && h !== HANG_LIKERT.concat(HANG_DO).join('|')) throw new Error('Câu "' + cu + '" có các hàng khác mong đợi: ' + h);
    if (g.getColumns().length !== 5) throw new Error('Câu "' + cu + '" không có đúng 5 mức chấm.');
    if (DelphiImportCore.norm(cu).indexOf(TIEU_CHI[i][1]) < 0) throw new Error('Câu lưới thứ ' + (i + 1) + ' phải là ' + ma + ' nhưng tiêu đề là "' + cu + '".');
    var ten = ma === 'KN07' ? cu.replace(/Nguồn giếng khoan/i, TEN_XR07) : cu;
    if (ma === 'KN07' && ten.toUpperCase().indexOf(TEN_XR07.toUpperCase()) < 0) throw new Error('Không nhận ra tên cũ của XR07: "' + cu + '".');
    var d = tim(cu, HANG_DO);
    if (d && (String(d.getType()) !== 'MULTIPLE_CHOICE' || d.asMultipleChoiceItem().getChoices().map(function (c) { return c.getValue(); }).join('|') !== LUA_CHON_DO.join('|'))) throw new Error('Câu "' + d.getTitle() + '" không phải trắc nghiệm đúng ba lựa chọn: ' + LUA_CHON_DO.join('; ') + '.');
    var du = h === HANG_LIKERT.join('|') && CAU_THEM.every(function (c) { return tim(cu, c); });
    var dung = du && inHoa_(ten) === cu && g.getColumns().join('|') === COT_LIKERT.join('|') && g.getHelpText() === huongDan_(ma) && CAU_THEM.every(function (c, k) { return tim(cu, c).getHelpText() === GOI_Y[k]; });
    return { g: g, ma: ma, cu: cu, ten: ten, du: du, dung: dung };
  }).filter(function (v) { return !v.dung; });
  if (!viec.length && form.getDescription() === moTa_()) { console.log('Form đã đúng cấu trúc, không sửa gì.'); return 0; }

  DriveApp.getFileById(form.getId()).makeCopy('SAO LƯU - ' + form.getTitle());
  viec.forEach(function (v) {
    CAU_THEM.forEach(function (c, k) {
      var it = tim(v.cu, c);
      if (it) { if (v.ten !== v.cu) it.setTitle(tieuDe_(v.ten, c)); it.setHelpText(GOI_Y[k]); return; }
      it = (k === 0 ? form.addMultipleChoiceItem().setChoiceValues(LUA_CHON_DO) : k === 1 ? form.addTextItem() : form.addParagraphTextItem()).setTitle(tieuDe_(v.ten, c)).setHelpText(GOI_Y[k]).setRequired(k === 0);
      form.moveItem(it.getIndex(), v.g.getIndex() + 1 + k);
    });
    v.g.setTitle(inHoa_(v.ten)).setHelpText(huongDan_(v.ma)).setRows(HANG_LIKERT).setColumns(COT_LIKERT);
  });
  form.setDescription(moTa_());
  // Trang tính cũ giữ cột của cấu trúc cũ nên sẽ trùng tên với câu mới: nối sang trang trả lời mới, đủ thứ tự cột.
  // Chỉ sửa chữ thì giữ nguyên trang đang nối.
  var sheetId = null, noiLai = viec.some(function (v) { return !v.du; });
  try { sheetId = form.getDestinationId(); } catch (e) { console.log('Form chưa nối Sheet.'); }
  if (sheetId && noiLai) {
    form.removeDestination();
    try { form.setDestination(FormApp.DestinationType.SPREADSHEET, sheetId); } catch (e) { throw new Error('Form đã sửa xong nhưng CHƯA nối lại được trang tính. Vào form > Câu trả lời > Liên kết với Trang tính, chọn lại trang tính cũ. (' + e.message + ')'); }
  }
  console.log('Đã sửa ' + viec.length + ' tiêu chí.' + (sheetId && noiLai ? ' Dùng trang trả lời MỚI trong Sheet; trang cũ (trống) có thể xóa tay.' : ''));
  return viec.length;
}
function tieuDe_(ten, cau) { return ten + ' [' + cau + ']'; }

if (typeof module !== 'undefined') module.exports = { suaForm: suaForm, LUA_CHON_DO: LUA_CHON_DO, HANG_LIKERT: HANG_LIKERT, CAU_THEM: CAU_THEM, TEN_XR07: TEN_XR07 };

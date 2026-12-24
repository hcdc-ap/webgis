/**
 * Sửa Google Form Delphi vòng 1 cho khớp đề cương: "Khả năng đo lường" là câu trắc nghiệm riêng, 3 lựa chọn.
 * Cách chạy (tài khoản CHỦ form): mở form > dấu ba chấm > Apps Script > dán toàn bộ tệp > chọn hàm suaForm > Chạy > cấp quyền.
 * Script tự sao lưu form trước khi sửa, KHÔNG sửa gì nếu form đã có phiếu hoặc cấu trúc khác mong đợi, chạy lại an toàn.
 * Không ghi ID form/Sheet vào tệp này vì kho mã công khai.
 */
var HANG_LIKERT = ['Cần thiết', 'Phù hợp', 'Khả thi'];
var HANG_DO = 'Khả năng đo lường';
var LUA_CHON_DO = ['Có sẵn ngay', 'Có thể thu thập trong kỳ nghiên cứu', 'Chưa có dữ liệu'];
var SO_TIEU_CHI = 16;
var MO_TA = 'Kính mời Anh/Chị đánh giá từng tiêu chí ứng viên. Ba phương diện Cần thiết – Phù hợp – Khả thi chấm theo thang Likert 5 mức: '
  + '1 = Rất không đồng ý; 2 = Không đồng ý; 3 = Trung lập; 4 = Đồng ý; 5 = Rất đồng ý. '
  + 'Riêng Khả năng đo lường chọn một trong ba mức theo thực tế dữ liệu: Có sẵn ngay; Có thể thu thập trong kỳ nghiên cứu; Chưa có dữ liệu. '
  + 'Kết quả được phân tích ẩn danh theo nguyên tắc KAMET.';

function suaForm() {
  var form = FormApp.getActiveForm();
  if (form.getResponses().length) throw new Error('Form đã có phiếu trả lời: KHÔNG sửa cấu trúc.');
  var luoi = form.getItems(FormApp.ItemType.GRID).map(function (it) { return it.asGridItem(); });
  var coCau = {};
  form.getItems(FormApp.ItemType.MULTIPLE_CHOICE).forEach(function (it) { coCau[it.getTitle()] = true; });
  // Kiểm hết rồi mới sửa: không để form dở dang
  if (luoi.length !== SO_TIEU_CHI) throw new Error('Cần ' + SO_TIEU_CHI + ' câu lưới, form có ' + luoi.length + '.');
  luoi.forEach(function (g) {
    var h = g.getRows().map(function (x) { return String(x).trim(); }).join('|');
    if (h !== HANG_LIKERT.join('|') && h !== HANG_LIKERT.concat(HANG_DO).join('|')) throw new Error('Câu "' + g.getTitle() + '" có các hàng khác mong đợi: ' + h);
  });
  var canSua = luoi.filter(function (g) { return g.getRows().length > HANG_LIKERT.length || !coCau[tieuDeDo_(g)]; });
  if (!canSua.length) { console.log('Form đã đúng cấu trúc, không sửa gì.'); return 0; }

  DriveApp.getFileById(form.getId()).makeCopy('SAO LƯU - ' + form.getTitle());
  canSua.forEach(function (g) {
    if (!coCau[tieuDeDo_(g)]) {
      var cau = form.addMultipleChoiceItem().setTitle(tieuDeDo_(g)).setChoiceValues(LUA_CHON_DO).setRequired(true);
      form.moveItem(cau.getIndex(), g.getIndex() + 1);
    }
    g.setRows(HANG_LIKERT);
  });
  form.setDescription(MO_TA);
  // Trang tính cũ giữ cột "Khả năng đo lường" của lưới nên sẽ trùng tên với câu mới: nối sang trang trả lời mới, đủ thứ tự cột.
  var sheetId = null;
  try { sheetId = form.getDestinationId(); } catch (e) { console.log('Form chưa nối Sheet.'); }
  if (sheetId) { form.removeDestination(); form.setDestination(FormApp.DestinationType.SPREADSHEET, sheetId); }
  console.log('Đã sửa ' + canSua.length + ' tiêu chí. Dùng trang trả lời MỚI trong Sheet; trang cũ (trống) có thể xóa tay.');
  return canSua.length;
}

function tieuDeDo_(g) { return g.getTitle() + ' [' + HANG_DO + ']'; }

if (typeof module !== 'undefined') module.exports = { suaForm: suaForm, LUA_CHON_DO: LUA_CHON_DO, HANG_LIKERT: HANG_LIKERT };

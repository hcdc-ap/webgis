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

/**
 * SPEC-020: thêm câu hỏi ngưỡng vào cuối phiếu vòng 1 (trả lời ngắn, không bắt buộc). Chạy sau suaForm, trước khi mở vòng 1.
 * Câu trả lời chỉ nằm ở Google Sheet của form; bộ đọc phiếu bỏ qua các câu này. Chạy lại không tạo câu trùng.
 */
var TIEU_DE_NGUONG = 'Góp ý ngưỡng cho một số tiêu chí (không bắt buộc)';
var MO_TA_NGUONG = 'Anh/Chị đề xuất ngưỡng nào nắm rõ, bỏ trống câu không có ý kiến. Nhóm nghiên cứu tổng hợp trung vị và trình lại ở vòng 2.';
var CAU_NGUONG = [
  ['Ngưỡng XR02. Áp lực nước tại điểm thấp hơn bao nhiêu thì coi là áp lực thấp?', 'Đơn vị: mét cột nước.'],
  ['Ngưỡng XR05a. Cốt nền tại điểm từ bao nhiêu thì coi là bất lợi thủy lực?', 'Đơn vị: mét; ghi rõ so với mốc nào.'],
  ['Ngưỡng XR05b. Điểm cách nguồn cấp từ bao xa thì coi là bất lợi thủy lực?', 'Đơn vị: km, tính theo đường ống.'],
  ['Ngưỡng XR05c. Lưu lượng tại điểm dưới bao nhiêu thì coi là bất lợi thủy lực?', 'Ghi rõ đơn vị.'],
  ['Ngưỡng XR08. Bán kính quanh nguồn ô nhiễm nên là bao nhiêu?', 'Đơn vị: mét. Đề xuất ban đầu của nhóm: 500 m.'],
  ['Ngưỡng XR09a. Tỷ lệ mẫu không đạt giữa hai mùa chênh lệch trên bao nhiêu thì coi là biến động theo mùa?', 'Đơn vị: điểm phần trăm, không xét mùa nào cao hơn.'],
  ['Ngưỡng XR09b. Mùa mưa nên tính từ tháng nào đến tháng nào?', 'Ví dụ cách ghi: tháng 5 đến tháng 11.'],
  ['Ngưỡng HQ02. Bán kính quanh trường học, bệnh viện nên là bao nhiêu?', 'Đơn vị: mét. Đề xuất ban đầu của nhóm: 300 m.'],
];
function themCauNguong() {
  var form = FormApp.getActiveForm();
  if (form.getResponses().length) throw new Error('Form đã có phiếu trả lời: KHÔNG sửa cấu trúc.');
  var co = {};
  form.getItems().forEach(function (it) { co[it.getTitle()] = true; });
  var them = CAU_NGUONG.filter(function (c) { return !co[c[0]]; });
  if (!them.length) { console.log('Form đã có đủ câu hỏi ngưỡng, không sửa gì.'); return 0; }
  DriveApp.getFileById(form.getId()).makeCopy('SAO LƯU - ' + form.getTitle());
  if (!co[TIEU_DE_NGUONG]) form.addSectionHeaderItem().setTitle(TIEU_DE_NGUONG).setHelpText(MO_TA_NGUONG);
  them.forEach(function (c) { form.addTextItem().setTitle(c[0]).setHelpText(c[1]).setRequired(false); });
  console.log('Đã thêm ' + them.length + ' câu hỏi ngưỡng ở cuối phiếu.');
  return them.length;
}

function tieuDeDo_(g) { return g.getTitle() + ' [' + HANG_DO + ']'; }

if (typeof module !== 'undefined') module.exports = { suaForm: suaForm, themCauNguong: themCauNguong, CAU_NGUONG: CAU_NGUONG, LUA_CHON_DO: LUA_CHON_DO, HANG_LIKERT: HANG_LIKERT };

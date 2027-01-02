/* Lõi nhập CSV Google Form Delphi -> bản ghi delphi_responses (chạy được trong trình duyệt và Node).
 * Cùng thuật toán với tools/delphi_csv_to_sql.py. Chỉ lấy mã chuyên gia + điểm; họ tên/đơn vị/ý kiến tự do bị bỏ qua.
 * Thiếu/sai bất kỳ ô nào -> trả lỗi, KHÔNG trả bản ghi nào (không nạp dở dang). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DelphiImportCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Tên tiêu chí trên Google Form khác tên trong delphi_criteria (theo tiêu đề form dự kiến 12/12/2026)
  var ALIASES = { HQ02: ['Khoảng cách đến các cơ sở tập trung nhóm dân số dễ bị tổn thương'] };
  var ROWS = { 'can thiet': 'can_thiet', 'phu hop': 'phu_hop', 'kha thi': 'kha_thi', 'kha nang do luong': 'kha_nang_do' };
  var LIKERT = { 'rat khong dong y': 1, 'khong dong y': 2, 'trung lap': 3, 'dong y': 4, 'rat dong y': 5 };
  // "Khả năng đo lường" là câu hỏi 3 lựa chọn, không phải Likert (SPEC-018)
  var DO_LUONG = { 'co san ngay': 3, 'co the thu thap trong ky': 2, 'co the thu thap trong ky nghien cuu': 2, 'chua co du lieu': 1 };
  // Đề cương: mốc thang ở Phụ lục 4, định nghĩa và ngưỡng ở Bảng 2.2. Form vòng 1 và delphi.js cùng lấy từ đây.
  var THANG = {
    can_thiet: 'Cần thiết: 1 = hoàn toàn không cần thiết, 3 = cần thiết ở mức trung bình, 5 = rất cần thiết.',
    phu_hop: 'Phù hợp: 1 = hoàn toàn không phù hợp với điều kiện cấp nước và ngoại kiểm tại Thành phố, 3 = phù hợp một phần, 5 = hoàn toàn phù hợp.',
    kha_thi: 'Khả thi: 1 = không thể áp dụng trong ngoại kiểm hằng năm, 3 = áp dụng được nếu có bổ sung nguồn lực, 5 = áp dụng ngay.',
  };
  var DINH_NGHIA = {
    KN01: 'Điểm thuộc nhóm đầu, giữa hoặc cuối mạng theo sơ đồ mạng do đơn vị cấp nước xác nhận.',
    KN02: 'Áp lực tự do tại điểm thấp hơn 10 m cột nước (mức tối thiểu tại điểm lấy nước vào nhà, mục 5.4.1 TCVN 13606:2023). Có nhiều giá trị thì dùng giá trị thấp nhất trong kỳ, ưu tiên số đo hơn mô hình.',
    KN03: 'Thời gian lưu nước (giờ) tại nút gần điểm nhất, theo mô hình thủy lực ở kịch bản vận hành điển hình.',
    KN04: 'Tuổi đoạn ống (năm) tại điểm theo hồ sơ mạng lưới. Vật liệu ống chỉ để mô tả, không cộng vào điểm.',
    KN05: 'Bất lợi do cốt nền cao, xa nguồn cấp hoặc lưu lượng nhỏ, do đơn vị cấp nước đánh giá theo hồ sơ mạng mình quản lý, có ghi điều kiện và căn cứ. Không tính lại áp lực thấp và nhánh cụt.',
    KN06: 'Nước đến điểm qua bể chứa hoặc trạm tăng áp trung gian trước khi đến người sử dụng.',
    KN07: 'Tỷ lệ hộ còn dùng nước giếng cho sinh hoạt (dùng riêng hoặc song song với nước máy) ở nơi đã có mạng cấp nước trong phường/xã. Dùng Có/Không khi thiếu tỷ lệ. Mẫu vẫn lấy từ mạng cấp nước; tiêu chí không đánh giá chất lượng nước giếng.',
    KN08: 'Có khu công nghiệp, bãi chôn lấp hoặc nghĩa trang trong bán kính 500 m, hoặc thuộc vùng xâm nhập mặn theo bản đồ của cơ quan quản lý.',
    KN09: 'Khu vực có chênh lệch tỷ lệ mẫu không đạt giữa mùa mưa (tháng 5–11) và mùa khô (tháng 12–4) với khoảng tin cậy 95% không chứa 0, không xét mùa nào cao hơn. Tiêu chí được hỏi để chuẩn bị cho kỳ sau, không tính điểm trong kỳ này.',
    KN10: 'Phường/xã chứa điểm có ít nhất một phản ánh, khiếu nại của người dân về chất lượng nước trong kỳ xét.',
    KN11: 'Khu vực chứa điểm có đấu nối mới hoặc mở rộng mạng trong kỳ xét, theo xác nhận của đơn vị cấp nước.',
    HQ01: 'Mật độ dân cư (người/km²) của phường/xã chứa điểm.',
    HQ02: 'Có trường học, bệnh viện hoặc phòng khám trong bán kính 300 m quanh điểm.',
    HQ03: 'Tiêu chí tùy chọn. Số ca bệnh đường tiêu hóa trong kỳ xét trên 100.000 dân của phường.',
    DBP01: 'Phường/xã chứa vị trí không có điểm ngoại kiểm nào trong 12 tháng trước kỳ xét (năm 2025).',
    DBP02: 'Khoảng cách (m) từ vị trí đến điểm ngoại kiểm gần nhất khác trong 12 tháng trước kỳ xét (năm 2025).',
  };
  var CODE_RE = /^CG\d{2}$/;

  function norm(s) {
    s = String(s == null ? '' : s).replace(/đ/g, 'd').replace(/Đ/g, 'D').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return s.replace(/[^a-z0-9\[\] ]+/g, ' ').replace(/\s+/g, ' ').trim();
  }

  /** CSV/TSV tối thiểu: hỗ trợ dấu nháy kép, xuống dòng trong ô, BOM; tự nhận dấu phân cách , hoặc tab. */
  function parseCsv(text) {
    text = String(text || '').replace(/^﻿/, '');
    var nTab = 0, nComma = 0, inQ = false;
    for (var k = 0; k < text.length; k++) {      // đếm dấu phân cách CHỈ ngoài ngoặc kép, trong bản ghi đầu tiên
      var c0 = text[k];
      if (c0 === '"') inQ = !inQ;
      else if (!inQ && (c0 === '\n' || c0 === '\r')) break;
      else if (!inQ && c0 === '\t') nTab++;
      else if (!inQ && c0 === ',') nComma++;
    }
    var delim = nTab > nComma ? '\t' : ',';
    var rows = [], row = [], cur = '', q = false;
    for (var i = 0; i < text.length; i++) {
      var ch = text[i];
      if (q) {
        if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; }
        else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) { row.push(cur); cur = ''; }
      else if (ch === '\n' || ch === '\r') {
        if (ch === '\r' && text[i + 1] === '\n') i++;
        row.push(cur); cur = ''; rows.push(row); row = [];
      } else cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
    return rows;
  }

  /**
   * @param {string} text   nội dung CSV
   * @param {number} vong   1 | 2
   * @param {string[]} allowed mã chuyên gia hợp lệ (vd lấy từ delphi_experts)
   * @param {Array} criteria  delphi_criteria: [{ma_tieu_chi, ten_tieu_chi, nhom, thu_tu}] theo thứ tự form
   * @param {{byOrder?:boolean}} opts
   * @returns {{records:Array, errors:string[], experts:string[]}}
   */
  function convert(text, vong, allowed, criteria, opts) {
    opts = opts || {};
    var errs = [], allowedSet = {};
    (allowed || []).forEach(function (c) { allowedSet[String(c).toUpperCase()] = 1; });
    var rows = parseCsv(text).filter(function (r) { return r.some(function (x) { return String(x).trim(); }); });
    if (!rows.length) return { records: [], errors: ['File CSV rỗng.'], experts: [] };
    var header = rows[0], nh = header.map(norm);
    var ic = [];
    nh.forEach(function (h, i) { if (h.indexOf('ma chuyen gia') >= 0) ic.push(i); });
    if (ic.length !== 1) return { records: [], errors: ["Cần đúng 1 cột 'Mã chuyên gia', tìm thấy " + ic.length + '.'], experts: [] };
    ic = ic[0];

    var qs = []; // [{q, cols:{key:index}}]
    nh.forEach(function (h, i) {
      var m = /^(.*)\[([^\]]+)\]$/.exec(h);
      if (!m || !ROWS[m[2].trim()]) return;
      var key = ROWS[m[2].trim()], q = m[1].trim(), last = qs[qs.length - 1];
      if (!last || last.q !== q || last.cols[key] !== undefined) { last = { q: q, cols: {} }; qs.push(last); }
      last.cols[key] = i;
    });
    if (qs.length !== criteria.length) errs.push('Form có ' + qs.length + ' câu lưới, danh mục có ' + criteria.length + ' tiêu chí.');
    qs.forEach(function (x) { if (Object.keys(x.cols).length !== 4) errs.push("Câu '" + x.q.slice(0, 50) + "' thiếu hàng."); });
    if (errs.length) return { records: [], errors: errs, experts: [] };

    var cmap = {};
    qs.forEach(function (x, pos) {
      if (opts.byOrder) { cmap[criteria[pos].ma_tieu_chi] = x.cols; return; }
      var hits = criteria.filter(function (c) {
        return [c.ten_tieu_chi].concat(ALIASES[c.ma_tieu_chi] || []).some(function (n) { return x.q.indexOf(norm(n)) >= 0; });
      });
      hits = hits.filter(function (c) {
        return !hits.some(function (o) { return o !== c && norm(o.ten_tieu_chi).indexOf(norm(c.ten_tieu_chi)) >= 0 && o.ten_tieu_chi !== c.ten_tieu_chi; });
      });
      if (hits.length !== 1) errs.push("Không ghép được câu '" + x.q.slice(-60) + "' với đúng 1 tiêu chí (" + hits.map(function (h) { return h.ma_tieu_chi; }).join(',') + '). Nếu tên trên form khác danh mục, bật "ghép theo thứ tự".');
      else cmap[hits[0].ma_tieu_chi] = x.cols;
    });
    if (errs.length) return { records: [], errors: errs, experts: [] };
    if (Object.keys(cmap).length !== criteria.length) return { records: [], errors: ['Có tiêu chí bị ghép trùng/thiếu.'], experts: [] };

    var records = [], seen = {};
    for (var ln = 1; ln < rows.length; ln++) {
      var row = rows[ln], code = String(row[ic] == null ? '' : row[ic]).trim().toUpperCase(), lineNo = ln + 1;
      if (!CODE_RE.test(code)) { errs.push('Dòng ' + lineNo + ": mã chuyên gia không hợp lệ ('" + code.slice(0, 12) + "')."); continue; }
      if (!allowedSet[code]) { errs.push('Dòng ' + lineNo + ': mã ' + code + ' không thuộc danh sách chuyên gia hợp lệ.'); continue; }
      if (seen[code]) { errs.push('Dòng ' + lineNo + ': mã ' + code + ' đã nộp ở dòng ' + seen[code] + ' (trùng).'); continue; }
      seen[code] = lineNo;
      var mine = [], bad = false;
      criteria.forEach(function (c) {
        var sc = {};
        Object.keys(cmap[c.ma_tieu_chi]).forEach(function (key) {
          var raw = String(row[cmap[c.ma_tieu_chi][key]] == null ? '' : row[cmap[c.ma_tieu_chi][key]]).trim();
          var laDo = key === 'kha_nang_do', v = raw ? (laDo ? DO_LUONG : LIKERT)[norm(raw)] : undefined;
          if (v === undefined && (laDo ? /^[1-3]$/ : /^[1-5]$/).test(raw)) v = parseInt(raw, 10);
          if (v === undefined) { errs.push('Dòng ' + lineNo + ' (' + code + '): ' + c.ma_tieu_chi + '/' + key + " = '" + raw.slice(0, 20) + "' không phải " + (laDo ? 'lựa chọn khả năng đo lường (Có sẵn ngay / Có thể thu thập trong kỳ / Chưa có dữ liệu).' : 'mức Likert.')); bad = true; }
          else sc[key] = v;
        });
        mine.push({ ma_chuyen_gia: code, vong: vong, ma_tieu_chi: c.ma_tieu_chi, ten_tieu_chi: c.ten_tieu_chi, nhom: c.nhom,
          can_thiet: sc.can_thiet, phu_hop: sc.phu_hop, kha_thi: sc.kha_thi, kha_nang_do: sc.kha_nang_do });
      });
      if (!bad) records = records.concat(mine);
    }
    if (!Object.keys(seen).length && !errs.length) errs.push('Không có dòng dữ liệu nào.');
    return { records: errs.length ? [] : records, errors: errs, experts: Object.keys(seen).sort() };
  }

  return { THANG: THANG, DINH_NGHIA: DINH_NGHIA, convert: convert, parseCsv: parseCsv, norm: norm };
});

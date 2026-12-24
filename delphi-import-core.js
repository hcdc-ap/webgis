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

  return { convert: convert, parseCsv: parseCsv, norm: norm };
});

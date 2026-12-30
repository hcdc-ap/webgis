/* water-value-core.js — lõi thuần (SPEC-016): đọc giá trị xét nghiệm (ND, <x, dấu phẩy), so ngưỡng, chuẩn hóa mã loại mẫu.
 * Không dùng document/window/supabaseClient/fetch: chạy được bằng Node (test/water_value_core_test.js). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.WaterValueCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var MICRO = ['coli_tong', 'ecoli', 'ps_aeruginosa', 'staphylococcus_aureus'];
  var NUM = /^[+-]?\d+(\.\d+)?$/;

  function fold(s) {
    return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\u0111/gi, 'd').toLowerCase().replace(/\s+/g, ' ').trim();
  }
  function toNum(v) {
    if (v === null || v === undefined || v === '') return null;
    var n = Number(v);
    return isFinite(n) ? n : null;
  }

  var KHONG_MUI = ['khong', 'khong mui', 'khong mui vi', 'khong co mui', 'khong co mui la', 'khong co mui vi la'];
  /** SPEC-024: cột mùi vị là chữ tự do; các cách ghi "không có mùi" tương đương 0. */
  function khongMui(v) {
    return KHONG_MUI.indexOf(fold(v)) >= 0;
  }

  /** Số thập phân dạng chuỗi -> số, hoặc null nếu mơ hồ/sai. '0,5'->0.5; '1.234,5'->1234.5; '0.005' và '1.234' giữ nguyên. */
  function parseDecimal(str) {
    var s = String(str).trim().replace(/\s+/g, '');
    var hasDot = s.indexOf('.') >= 0, hasComma = s.indexOf(',') >= 0;
    if (hasDot && hasComma) {
      var dec = s.lastIndexOf(',') > s.lastIndexOf('.') ? ',' : '.', thou = dec === ',' ? '.' : ',';
      var ip = s.split(dec)[0], dp = s.split(dec)[1];
      // phần nguyên phải là các nhóm nghìn đúng dạng 1.234.567; '0.0,5' hay '12.34,5' là mơ hồ
      if (s.split(dec).length !== 2 || !new RegExp('^\\d{1,3}(\\' + thou + '\\d{3})+$').test(ip) || !/^\d+$/.test(dp)) return null;
      s = ip.split(thou).join('') + '.' + dp;
    } else if (hasComma) {
      if (s.split(',').length !== 2) return null; // '1,234,567': mơ hồ
      s = s.replace(',', '.');
    }
    return NUM.test(s) ? Number(s) : null;
  }

  /**
   * Phân loại một ô kết quả (chưa so ngưỡng).
   * @returns {{status:'missing'|'value'|'blocked'|'invalid', value:number|null, kind?:string, note?:string}}
   * kind: 'number' | 'nd' | 'lt'. blocked = cần người nhập xác nhận (không tự cho Đạt).
   */
  function parseLabValue(raw, cfg) {
    cfg = cfg || {};
    if (raw === null || raw === undefined) return { status: 'missing', value: null };
    if (typeof raw === 'number') return isFinite(raw) ? { status: 'value', value: raw, kind: 'number' } : { status: 'invalid', value: null, note: 'số không hợp lệ' };
    var t = String(raw).trim();
    if (t === '' || fold(t) === 'n/a') return { status: 'missing', value: null };
    var f = fold(t);
    if (f === 'nd' || f === 'kph' || f === 'khong phat hien') return { status: 'value', value: 0, kind: 'nd' };
    var lt = /^<\s*(.*)$/.exec(t);
    if (lt) {
      // Vi sinh (ngưỡng max = 0, không có min): đúng '<1' kèm hoặc không kèm đơn vị CFU, CFU/100mL, MPN/100mL -> 0.
      // '<=1', '<2', '<10' (pha loãng), '<1,5' và các thông số khác vẫn đi theo luật chung (chặn).
      var m1 = /^1(?:[.,]0+)?\s*(?:cfu|cfu\/100\s*ml|mpn\/100\s*ml)?$/i.exec(lt[1].trim());
      if (m1 && toNum(cfg.limit_max) === 0 && toNum(cfg.limit_min) === null && cfg.limit_max !== null && cfg.limit_max !== '') return { status: 'value', value: 0, kind: 'lt' };
      var x = lt[1] === '' ? null : parseDecimal(lt[1]);
      if (x === null) return { status: 'blocked', value: null, note: '"' + t + '": ngưỡng phát hiện không rõ, cần xác nhận' };
      var min = toNum(cfg.limit_min), max = toNum(cfg.limit_max);
      if (min !== null) return { status: 'blocked', value: null, note: '"' + t + '": thông số có ngưỡng dưới, cần kiểm tra giá trị thật' };
      if (max === null || !(x <= max)) return { status: 'blocked', value: null, note: '"' + t + '": vượt ngưỡng tối đa hoặc không có ngưỡng để đối chiếu, cần xác nhận' };
      return { status: 'value', value: 0, kind: 'lt' };
    }
    var n = parseDecimal(t);
    if (n === null) return { status: 'invalid', value: null, note: '"' + t + '" không phải số' };
    return { status: 'value', value: n, kind: 'number' };
  }

  /**
   * Đánh giá một ô: ok = true (đạt) / false (không đạt) / null (thiếu, không vào mẫu số).
   * blocked/invalid luôn ok=false để không âm thầm cho Đạt.
   */
  function evaluateValue(raw, cfg, paramCode) {
    var p = parseLabValue(paramCode === 'muivi' && khongMui(raw) ? 0 : raw, cfg);
    if (p.status === 'missing') return { ok: null, status: 'missing', value: null };
    if (p.status !== 'value') return { ok: false, status: p.status, value: null, note: p.note };
    var out = { status: 'value', value: p.value, kind: p.kind };
    if (MICRO.indexOf(paramCode) >= 0) { out.ok = p.value === 0; return out; }
    var min = toNum(cfg && cfg.limit_min), max = toNum(cfg && cfg.limit_max);
    out.ok = (min === null || p.value >= min) && (max === null || p.value <= max);
    return out;
  }

  /** Chuẩn hóa mã loại mẫu về mã chuẩn trong validList. known=false: giữ chuỗi đã trim, không nhận ra. */
  function normalizeLoaiMau(raw, validList) {
    if (raw === null || raw === undefined) return { code: null, known: true };
    var s = String(raw).trim();
    if (s === '') return { code: null, known: true };
    var key = function (v) { return fold(v).replace(/\s*,\s*/g, ',').replace(/\s/g, ''); };
    var k = key(s), list = validList || [];
    for (var i = 0; i < list.length; i++) if (key(list[i]) === k) return { code: list[i], known: true };
    // Biến thể thiếu đơn vị: 'TCN>1000' -> 'TCN > 1000 m3' (chỉ khi khớp duy nhất)
    var hit = /^tcn[<>]\d+$/.test(k) ? list.filter(function (c) { return key(c).replace(/m3$/, '') === k; }) : [];
    if (hit.length === 1) return { code: hit[0], known: true };
    return { code: s.replace(/\s+/g, ' '), known: false };
  }

  /**
   * Chuẩn hóa một dòng Excel trước khi gửi DB: thông số số, lat/lng, mã loại mẫu. Một chỗ duy nhất cho xem trước và payload INSERT.
   * @param {Object} row dòng gốc
   * @param {{paramKeys:string[], thresholds:Map|Object, validLoaiMau:string[], numericExtra?:string[]}} o
   * @returns {{values:Object, errors:Array<{key,note}>, loaiMau:{code,known}}} values chỉ có khóa có mặt trong row
   */
  function normalizeReportRow(row, o) {
    var values = {}, errors = [], thr = o.thresholds || {};
    var get = function (k) { return typeof thr.get === 'function' ? thr.get(k) : thr[k]; };
    (o.paramKeys || []).forEach(function (k) {
      if (row[k] === undefined) return;
      var r = parseLabValue(row[k], get(k));
      if (r.status === 'blocked' || r.status === 'invalid') errors.push({ key: k, note: r.note });
      else values[k] = r.status === 'value' ? r.value : null;
    });
    (o.numericExtra || []).forEach(function (k) {
      if (row[k] === undefined) return;
      var r = parseLabValue(row[k], null);
      if (r.status === 'value') values[k] = r.value;
      else if (r.status === 'missing') values[k] = null;
      else errors.push({ key: k, note: r.note });
    });
    var lm = normalizeLoaiMau(row.loaimau_id, o.validLoaiMau);
    if (row.loaimau_id !== undefined) values.loaimau_id = lm.code;
    return { values: values, errors: errors, loaiMau: lm };
  }

  return { normalizeReportRow: normalizeReportRow, parseDecimal: parseDecimal, parseLabValue: parseLabValue, evaluateValue: evaluateValue, khongMui: khongMui, normalizeLoaiMau: normalizeLoaiMau, MICRO: MICRO };
});

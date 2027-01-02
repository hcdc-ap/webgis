// =====================================================================
// MODULE 3 — SCORING CORE (thuần JS, KHÔNG phụ thuộc DOM/Supabase)
// ---------------------------------------------------------------------
// "Một nguồn sự thật duy nhất" cho:
//   3.1 Gộp mẫu (water_reports) -> điểm (monitoring_points)
//   3.2 Chuẩn hóa tiêu chí điểm (point_attributes) về [0-1]
//   3.3 Tính điểm nguy cơ R + xếp hạng tứ phân vị
// Dùng chung bởi app.js (trang Admin) và test/scoring_test.js (Node).
// UMD pattern giống ahp-core.js.
// =====================================================================
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ScoringCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // -------------------------------------------------------------------
  // 3.1 GỘP MẪU -> ĐIỂM
  // -------------------------------------------------------------------
  function roundTo5(x) {
    // toPrecision(12) khử sai số nhị phân (vd 10.000065*1e5 = 1000006.4999999999) trước khi làm tròn
    return Math.round(Number((Number(x) * 100000).toPrecision(12))) / 100000;
  }

  function makePointCode(lat, lng) {
    return roundTo5(lat).toFixed(5) + '_' + roundTo5(lng).toFixed(5);
  }

  /**
   * Gộp danh sách mẫu nước (đã lọc sẵn theo năm/status/lat-lng hợp lệ ở
   * phía gọi) thành danh sách điểm duy nhất.
   * @param {Array<{lat, lng, hl_vs, maphuong_temp?}>} samples
   * @param {string} khongDatValue giá trị hl_vs coi là "không đạt" (vd 'K')
   * @returns {Array<{point_code, lat, lng, khu_vuc, n_mau, khong_dat, ty_le_khong_dat}>}
   */
  function aggregateSamplesToPoints(samples, khongDatValue) {
    var byPoint = {};
    (samples || []).forEach(function (s) {
      if (s.lat === null || s.lat === undefined) return;
      if (s.lng === null || s.lng === undefined) return;
      var code = makePointCode(s.lat, s.lng);
      if (!byPoint[code]) {
        byPoint[code] = {
          point_code: code,
          lat: roundTo5(s.lat),
          lng: roundTo5(s.lng),
          khu_vuc: s.maphuong_temp || s.ward_commune || null,
          n_mau: 0,
          n_khong_dat: 0,
        };
      }
      byPoint[code].n_mau += 1;
      if (s.hl_vs === khongDatValue) byPoint[code].n_khong_dat += 1;
    });

    return Object.keys(byPoint).map(function (code) {
      var p = byPoint[code];
      return {
        point_code: p.point_code,
        lat: p.lat,
        lng: p.lng,
        khu_vuc: p.khu_vuc,
        n_mau: p.n_mau,
        khong_dat: p.n_khong_dat >= 1 ? 1 : 0,
        ty_le_khong_dat: p.n_mau > 0 ? p.n_khong_dat / p.n_mau : 0,
      };
    });
  }

  // -------------------------------------------------------------------
  // 3.2 BẢNG ÁNH XẠ TIÊU CHÍ -> CỘT point_attributes -> KIỂU CHUẨN HÓA
  // ---------------------------------------------------------------------
  // "type" quyết định cách chuẩn hóa về [0-1] (càng cao = càng nguy cơ):
  //   'ordinal'    : tra cứu ordinalMap (vd Đầu/Giữa/Cuối -> 0/0.5/1)
  //   'binary'     : cột boolean, true=1 / false=0
  //   'binary_or'  : OR nhiều cột boolean (vd KN08 gộp gan_o_nhiem + xam_nhap_man)
  //   'continuous' : (x-min)/(max-min) trên toàn tập điểm có dữ liệu
  // HẰNG SỐ DUY NHẤT — mọi nơi cần bảng ánh xạ đều import từ đây.
  // -------------------------------------------------------------------
  var CRITERIA_MAP = {
    KN01: { column: 'vi_tri_mang', type: 'ordinal', ordinalMap: { 'Đầu': 0, 'Giữa': 0.5, 'Cuối': 1 } },
    KN02: { column: 'ap_luc_yeu', type: 'binary' },
    KN03: { column: 'water_age_gio', type: 'continuous' },
    KN04: { column: 'tuoi_ong_nam', type: 'continuous' },
    KN05: { column: 'diem_bat_loi', type: 'binary' },
    KN06: { column: 'qua_be_chua', type: 'binary' },
    KN07: { column: 'nguon_gieng', type: 'binary', coTyLe: true },   // bộ 2026 có thể dùng tỷ lệ hộ (số) thay cho 0/1, xem cachDoGieng
    KN08: { columns: ['gan_o_nhiem', 'xam_nhap_man'], type: 'binary_or' },
    KN09: { column: 'bien_dong_mua', type: 'binary' },
    KN10: { column: 'co_khieu_nai', type: 'binary' },
    KN11: { column: 'moi_dau_noi', type: 'binary' },
    HQ01: { column: 'mat_do_dan_cu', type: 'continuous' },
    HQ02: { column: 'gan_co_so_nhay_cam', type: 'binary' },
    HQ03: { column: 'ca_benh_tieu_hoa', type: 'continuous' },
    DBP01: { column: 'vung_mu', type: 'binary' },
    DBP02: { column: 'khoang_cach_diem', type: 'continuous' },
  };

  /**
   * Lấy giá trị THÔ (chưa chuẩn hóa) của 1 tiêu chí từ 1 bản ghi
   * point_attributes. Trả về null nếu thiếu dữ liệu (KHÔNG gán 0).
   */
  function getRawValue(pointAttr, config) {
    if (!config || !pointAttr) return null;
    if (config.type === 'binary_or') {
      var vals = config.columns.map(function (c) { return pointAttr[c]; });
      var allNull = vals.every(function (v) { return v === null || v === undefined; });
      if (allNull) return null;
      if (vals.some(function (v) { return v === true; })) return true;
      // không có thành phần nào true mà còn thành phần chưa biết -> chưa đủ thông tin (không coi là 0)
      if (vals.some(function (v) { return v === null || v === undefined; })) return null;
      return false;
    }
    var v = pointAttr[config.column];
    if (v === null || v === undefined) return null;
    return v;
  }

  /**
   * Tính min/max cho các tiêu chí 'continuous' trên TOÀN TẬP điểm có dữ
   * liệu (lưu lại để tái lập theo đúng yêu cầu 3.2/3.4).
   * @param {Array<Object>} pointAttrsList danh sách point_attributes
   * @param {string[]} criteriaCodes các ma_tieu_chi cần chuẩn hóa (từ criteria_weights)
   * @returns {Object<string,{min:number,max:number,n:number}>}
   */
  function computeNormalizationParams(pointAttrsList, criteriaCodes, phanVi) {
    var params = {};
    criteriaCodes.forEach(function (code) {
      var config = CRITERIA_MAP[code];
      if (!config || (config.type !== 'continuous' && !config.coTyLe)) return;
      var values = [];
      pointAttrsList.forEach(function (pa) {
        var raw = getRawValue(pa, config);
        if (raw !== null && !isNaN(Number(raw)) && (!config.coTyLe || typeof raw === 'number')) values.push(Number(raw));
      });
      if (values.length > 0) {
        // chuẩn hóa cực trị đúng đề cương; phanVi [0.05, 0.95] chỉ dùng cho phân tích độ nhạy
        values.sort(function (a, b) { return a - b; });
        params[code] = phanVi ? { min: percentileLinear(values, phanVi[0]), max: percentileLinear(values, phanVi[1]), n: values.length } : {
          min: Math.min.apply(null, values),
          max: Math.max.apply(null, values),
          n: values.length,
        };
      }
    });
    return params;
  }

  /**
   * Chuẩn hóa 1 giá trị thô về [0,1] theo đúng "type" trong CRITERIA_MAP.
   * @returns {number|null} null nếu thiếu dữ liệu hoặc không đủ tham số (vd continuous mà min=max)
   */
  function normalizeValue(code, rawValue, normParams) {
    var config = CRITERIA_MAP[code];
    if (!config || rawValue === null || rawValue === undefined) return null;

    if (config.type === 'ordinal') {
      return Object.prototype.hasOwnProperty.call(config.ordinalMap, rawValue)
        ? config.ordinalMap[rawValue]
        : null;
    }
    var tyLe = config.coTyLe && typeof rawValue === 'number';
    if (!tyLe && (config.type === 'binary' || config.type === 'binary_or')) {
      return rawValue === true ? 1 : 0;
    }
    if (config.type === 'continuous' || tyLe) {
      var p = normParams && normParams[code];
      if (!p) return null;
      if (p.max === p.min) return 0; // đề cương mục 2.5.2: lớn nhất bằng nhỏ nhất thì x' = 0
      return Math.min(1, Math.max(0, (Number(rawValue) - p.min) / (p.max - p.min)));
    }
    return null;
  }

  // -------------------------------------------------------------------
  // Percentile tuyến tính dùng chung cho tứ phân vị (đồng bộ với KAMET)
  // -------------------------------------------------------------------
  function percentileLinear(sortedArr, p) {
    var n = sortedArr.length;
    if (n === 0) return null;
    if (n === 1) return sortedArr[0];
    var idx = p * (n - 1);
    var lo = Math.floor(idx);
    var hi = Math.ceil(idx);
    if (lo === hi) return sortedArr[lo];
    var frac = idx - lo;
    return sortedArr[lo] + (sortedArr[hi] - sortedArr[lo]) * frac;
  }

  /**
   * 3.3 — Tính điểm nguy cơ R cho MỘT điểm, từ point_attributes của điểm
   * đó và danh sách trọng số toàn cục (criteria_weights).
   * Nếu 1 tiêu chí thiếu dữ liệu -> loại khỏi tổng, CHUẨN HÓA LẠI trọng
   * số trên các tiêu chí còn dữ liệu (tổng w dùng cho điểm đó = 1).
   * @param {Object} pointAttr bản ghi point_attributes (có thể null/thiếu)
   * @param {Array<{ma_tieu_chi, w_toan_cuc}>} weightRows từ criteria_weights
   * @param {Object} normParams kết quả computeNormalizationParams()
   * @returns {{R:number|null, usedCriteria:string[], missingCriteria:string[], detail:Object}}
   */
  function computeRiskScoreForPoint(pointAttr, weightRows, normParams, options) {
    var usedCriteria = [];
    var missingCriteria = [];
    var normalizedValues = {};

    weightRows.forEach(function (w) {
      var config = CRITERIA_MAP[w.ma_tieu_chi];
      if (!config) return; // tiêu chí không có ánh xạ dữ liệu -> bỏ qua hẳn
      var raw = getRawValue(pointAttr, config);
      var normalized = normalizeValue(w.ma_tieu_chi, raw, normParams);
      if (normalized === null) {
        missingCriteria.push(w.ma_tieu_chi);
      } else {
        usedCriteria.push(w.ma_tieu_chi);
        normalizedValues[w.ma_tieu_chi] = normalized;
      }
    });

    if (usedCriteria.length === 0) {
      return { R: null, usedCriteria: [], missingCriteria: missingCriteria, detail: {}, coverage: 0 };
    }

    // Độ phủ = tỷ lệ tổng trọng số GỐC của các tiêu chí có dữ liệu. Chuẩn hóa lại
    // trọng số khi độ phủ thấp làm điểm chỉ có 1 tiêu chí bất lợi đạt R cao như điểm
    // đủ tiêu chí -> options.minCoverage (0..1) loại các điểm phủ thấp khỏi xếp hạng.
    var totalW = 0;
    weightRows.forEach(function (w) { totalW += Number(w.w_toan_cuc); });
    var usedW = 0;
    usedCriteria.forEach(function (code) {
      var row = weightRows.filter(function (w) { return w.ma_tieu_chi === code; })[0];
      usedW += Number(row.w_toan_cuc);
    });
    var coverage = totalW > 0 ? usedW / totalW : 0;
    var thieuBatBuoc = ((options && options.requiredCodes) || []).filter(function (c) { return missingCriteria.indexOf(c) >= 0; });
    if (thieuBatBuoc.length) {
      return { R: null, usedCriteria: usedCriteria, missingCriteria: missingCriteria, detail: {}, coverage: coverage, thieuBatBuoc: thieuBatBuoc };
    }
    if (options && options.minCoverage > 0 && coverage < options.minCoverage - 1e-9) {
      return { R: null, usedCriteria: usedCriteria, missingCriteria: missingCriteria, detail: {}, coverage: coverage };
    }

    // Chuẩn hóa lại trọng số trên các tiêu chí còn dữ liệu (tổng = 1)
    // LƯU Ý: w_toan_cuc có thể trả về dạng CHUỖI (Postgres numeric qua một
    // số client/CLI) -> luôn ép Number() để tránh lỗi cộng chuỗi (string
    // concatenation) làm sai toàn bộ kết quả R.
    var sumW = 0;
    usedCriteria.forEach(function (code) {
      var row = weightRows.filter(function (w) { return w.ma_tieu_chi === code; })[0];
      sumW += Number(row.w_toan_cuc);
    });

    var R = 0;
    var detail = {};
    usedCriteria.forEach(function (code) {
      var row = weightRows.filter(function (w) { return w.ma_tieu_chi === code; })[0];
      var wGoc = Number(row.w_toan_cuc);
      var wRescaled = sumW > 0 ? wGoc / sumW : 0;
      var contrib = wRescaled * normalizedValues[code];
      R += contrib;
      detail[code] = { w_goc: wGoc, w_chuan_hoa_lai: wRescaled, gia_tri_chuan_hoa: normalizedValues[code], dong_gop: contrib };
    });

    R = Math.min(1, R); // sai số dấu phẩy động có thể vượt 1 rất nhỏ
    return { R: R, usedCriteria: usedCriteria, missingCriteria: missingCriteria, detail: detail, coverage: coverage };
  }

  /**
   * Xếp hạng R giảm dần + phân nhóm ưu tiên theo tứ phân vị.
   * @param {Array<{point_code, R:number|null}>} scoredPoints
   * @returns {Array} bản sao có thêm xep_hang (1-based, null nếu R=null) và nhom_uu_tien
   */
  function rankAndGroupByQuartile(scoredPoints) {
    var withR = scoredPoints.filter(function (p) { return p.R !== null && p.R !== undefined; });
    var values = withR.map(function (p) { return p.R; }).sort(function (a, b) { return a - b; });

    var Q1 = percentileLinear(values, 0.25);
    var Q2 = percentileLinear(values, 0.5);
    var Q3 = percentileLinear(values, 0.75);

    function groupOf(R) {
      if (R >= Q3) return 'Ưu tiên cao';
      if (R >= Q2) return 'Trung bình-cao';
      if (R >= Q1) return 'Trung bình';
      return 'Thấp';
    }

    var sorted = [...withR].sort(function (a, b) { return b.R - a.R || (a.point_code < b.point_code ? -1 : 1); }); // INV-08
    var rankMap = {};
    sorted.forEach(function (p, idx) { rankMap[p.point_code] = idx + 1; });

    return scoredPoints.map(function (p) {
      if (p.R === null || p.R === undefined) {
        return Object.assign({}, p, { xep_hang: null, nhom_uu_tien: null });
      }
      return Object.assign({}, p, { xep_hang: rankMap[p.point_code], nhom_uu_tien: groupOf(p.R) });
    });
  }

  /**
   * Giá trị SỐ của một tiêu chí cho bộ kiểm chứng thống kê (hồi quy logistic...).
   * ordinal -> tra ordinalMap (Đầu/Giữa/Cuối -> 0/0,5/1), boolean -> 1/0, còn lại ép số.
   * Trả null nếu thiếu hoặc không quy được về số (không bao giờ trả chuỗi).
   */
  function getFeatureValue(pointAttr, config) {
    var raw = getRawValue(pointAttr, config);
    if (raw === null || raw === undefined) return null;
    if (config.type === 'ordinal') {
      return Object.prototype.hasOwnProperty.call(config.ordinalMap, raw) ? config.ordinalMap[raw] : null;
    }
    if (typeof raw === 'boolean') return raw ? 1 : 0;
    var n = Number(raw);
    return isFinite(n) ? n : null;
  }

  // -------------------------------------------------------------------
  // SPEC-018 đợt 2 — chấm bộ dữ liệu nghiên cứu theo đề cương (mục 2.5.1, 2.5.2, Phụ lục 8, 9)
  // -------------------------------------------------------------------
  var DO_PHU_TOI_THIEU = 0.5, NGUONG_BAT_BUOC = 0.7, NGUONG_CHONG_LAN = 0.8;
  var maHienThi = function (ma) { return String(ma).replace(/^KN/, 'XR').replace(/^DBP/, 'BP'); };
  var laNguyCo = function (ma) { return /^(KN|HQ)/.test(ma); };   // hai nhóm của R_NC
  var hopLe = function (v) { return v !== null && v !== undefined; };

  /** Giá trị chỉ là ước lượng (cột uoc_luong) coi như không có dữ liệu. */
  function boUocLuong(p) {
    var q = Object.assign({}, p);
    (p.uoc_luong || []).forEach(function (ma) { if (CRITERIA_MAP[ma]) [].concat(CRITERIA_MAP[ma].columns || CRITERIA_MAP[ma].column).forEach(function (c) { q[c] = null; }); });
    if ((p.uoc_luong || []).indexOf('KN07') >= 0) q.ty_le_gieng = null;
    return q;
  }

  /** Jenks Natural Breaks (quy hoạch động, tối ưu). Trả cận trên của k-1 lớp đầu; null khi có ít hơn k giá trị khác nhau. */
  function jenksBreaks(values, k) {
    var dem = {}, x = [], i, j, c;
    values.forEach(function (v) { if (!(v in dem)) { dem[v] = 0; x.push(v); } dem[v]++; });
    x.sort(function (a, b) { return a - b; });
    var n = x.length; if (n < k) return null;
    var W = [0], S = [0], Q = [0];
    for (i = 0; i < n; i++) { var w = dem[x[i]], y = x[i] - x[0]; W.push(W[i] + w); S.push(S[i] + w * y); Q.push(Q[i] + w * y * y); }
    var ssd = function (a, b) { var w = W[b] - W[a], s = S[b] - S[a]; return Math.max(0, Q[b] - Q[a] - s * s / w); };   // lớp gồm x[a..b-1]
    var cost = [], cat = [];
    for (c = 0; c <= k; c++) { cost.push(new Array(n + 1).fill(Infinity)); cat.push(new Array(n + 1).fill(0)); }
    cost[0][0] = 0;
    for (c = 1; c <= k; c++) for (j = c; j <= n; j++) for (i = c - 1; i < j; i++) {
      var t = cost[c - 1][i] + ssd(i, j);
      if (t < cost[c][j] - 1e-15) { cost[c][j] = t; cat[c][j] = i; }
    }
    var br = []; j = n;
    for (c = k; c > 1; c--) { j = cat[c][j]; br.unshift(x[j - 1]); }
    return br;
  }
  function tertileBreaks(values) {
    var v = values.slice().sort(function (a, b) { return a - b; });
    return new Set(v).size < 3 ? null : [percentileLinear(v, 1 / 3), percentileLinear(v, 2 / 3)];
  }
  function nhom3(R, br) { return !br || !hopLe(R) ? null : R <= br[0] ? 'Thấp' : R <= br[1] ? 'Trung bình' : 'Cao'; }

  function hang(v) {   // hạng trung bình khi trùng
    var o = v.map(function (x, i) { return [x, i]; }).sort(function (a, b) { return a[0] - b[0]; }), r = [];
    for (var i = 0, j; i < o.length; i = j) { for (j = i; j < o.length && o[j][0] === o[i][0]; j++); for (var m = i; m < j; m++) r[o[m][1]] = (i + j + 1) / 2; }
    return r;
  }
  function spearman(a, b) {
    var x = hang(a), y = hang(b), n = x.length, tb = (n + 1) / 2, xy = 0, xx = 0, yy = 0;
    for (var i = 0; i < n; i++) { xy += (x[i] - tb) * (y[i] - tb); xx += (x[i] - tb) * (x[i] - tb); yy += (y[i] - tb) * (y[i] - tb); }
    return xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : null;
  }
  /** Cặp tiêu chí cùng nhóm có |Spearman| >= 0,8 trên các điểm có cả hai giá trị. Chỉ báo, không tự loại. */
  function capChongLan(points, codes) {
    var ra = [], nhom = function (m) { return m.replace(/\d+$/, ''); };
    codes.forEach(function (a, i) { codes.slice(i + 1).forEach(function (b) {
      if (nhom(a) !== nhom(b)) return;
      var x = [], y = [];
      points.forEach(function (p) { var u = getFeatureValue(p, CRITERIA_MAP[a]), v = getFeatureValue(p, CRITERIA_MAP[b]); if (u !== null && v !== null) { x.push(u); y.push(v); } });
      var rho = x.length >= 3 ? spearman(x, y) : null;
      if (rho !== null && Math.abs(rho) >= NGUONG_CHONG_LAN - 1e-12) ra.push({ a: a, b: b, rho: rho, n: x.length });
    }); });
    return ra;
  }

  // SPEC-036 (5.2): chốt danh sách tiêu chí vào AHP. Ba mốc dưới đây chỉ đặt ở đây.
  var NGUONG_KHU_VUC = 0.5, NGUONG_TUY_CHON = 0.5, TOI_DA_MOI_NHOM = 7;
  /** Điểm Mức 3 và điểm giếng khoan tự khai thác (NGHD) không thuộc phạm vi phân tích. */
  function trongPhamVi(p) { return Number(p.muc_dinh_vi) !== 3 && String(p.loai_mau || '').trim().toUpperCase() !== 'NGHD'; }
  /** Ba khu vực (HCM, Bình Dương, Bà Rịa – Vũng Tàu cũ) theo 3 số đầu của mã phường/xã; ngoài ranh giới thì null. */
  function khuVuc(p) { return p.ma_xa ? String(p.ma_xa).slice(0, 3) : null; }
  function tyLeTheoKhuVuc(ds, co) {
    var tl = function (x) { var k = x.filter(co).length; return { n: k, tong: x.length, ty_le: x.length ? k / x.length : 0 }; };
    var kv = Array.from(new Set(ds.map(khuVuc).filter(Boolean))).sort();
    return Object.assign(tl(ds), { khu_vuc: kv.map(function (k) { return Object.assign({ ma: k }, tl(ds.filter(function (p) { return khuVuc(p) === k; }))); }) });
  }
  var pt = function (v) { return (100 * v).toFixed(1).replace('.', ',') + '%'; };
  /** Tỷ lệ điểm có dữ liệu, chốt BB/TC (70% chung và 50% từng khu vực), tiêu chí cùng giá trị. cb: điểm trong phạm vi, đã qua chuanBiDiem. */
  function xetDuLieu(cb, ma, batBuoc) {
    var cf = CRITERIA_MAP[ma];
    if (!cf) throw new Error('Tiêu chí không có cột dữ liệu: ' + ma);
    var gt = function (p) { return getFeatureValue(p, cf); }, t = tyLeTheoKhuVuc(cb, function (p) { return gt(p) !== null; });
    var bb = batBuoc && t.ty_le >= NGUONG_BAT_BUOC - 1e-12 && t.khu_vuc.every(function (k) { return k.ty_le >= NGUONG_KHU_VUC - 1e-12; });
    return { ma: ma, n: t.n, tong: t.tong, ty_le: t.ty_le, khu_vuc: t.khu_vuc, du_kien: batBuoc ? 'BB' : 'TC', chot: bb ? 'BB' : 'TC',
      ly_do_chuyen: batBuoc && !bb ? (t.ty_le < NGUONG_BAT_BUOC - 1e-12 ? 'Có dữ liệu ở ' + pt(t.ty_le) + ' số điểm, dưới 70%' : 'Có khu vực dưới 50% số điểm có dữ liệu') : null,
      cung_gia_tri: t.n > 0 && new Set(cb.map(gt).filter(hopLe)).size === 1 };
  }
  /**
   * Chọn tiêu chí vào AHP từ các tiêu chí được giữ sau Delphi, thứ tự cố định: cùng giá trị -> BB/TC -> TC thiếu dữ liệu -> chồng lấn -> tối đa 7 mỗi nhóm.
   * KHÔNG nhận và không đọc kết cục đạt/không đạt.
   * @param {Array} points dòng research_points  @param {Array<{ma_tieu_chi,nhom,bat_buoc,mqi,icvi}>} criteria dòng delphi_criteria
   */
  function chonTieuChi(points, criteria) {
    var ds = points.filter(trongPhamVi), cach = cachDoGieng(ds), cb = chuanBiDiem(ds, false, cach);
    var tc = criteria.map(function (c) {
      var x = xetDuLieu(cb, c.ma_tieu_chi, !!c.bat_buoc);
      return Object.assign({ ma: x.ma, nhom: c.nhom, mqi: Number(c.mqi), icvi: Number(c.icvi) }, x, { giu: true, ly_do: null });
    });
    var bo = function (t, ly) { t.giu = false; t.ly_do = ly; };
    tc.forEach(function (t) {
      if (t.cung_gia_tri) bo(t, 'Cùng một giá trị ở mọi điểm có dữ liệu, không phân biệt được các điểm');
      else if (t.chot === 'TC' && t.ty_le < NGUONG_TUY_CHON - 1e-12) bo(t, 'Có dữ liệu ở ' + pt(t.ty_le) + ' số điểm, dưới 50%');
      delete t.cung_gia_tri;
    });
    var hon = function (a, b, coTyLe) { return b.mqi - a.mqi || b.icvi - a.icvi || (coTyLe ? b.ty_le - a.ty_le : 0) || (a.ma < b.ma ? -1 : 1); }, con = function () { return tc.filter(function (t) { return t.giu; }); };
    var cap = capChongLan(cb, con().map(function (t) { return t.ma; }));
    con().sort(function (a, b) { return hon(a, b, true); }).forEach(function (t, i, xep) {   // tiêu chí tốt hơn xét trước; đã bị bỏ thì không loại tiêu chí khác
      for (var j = 0; j < i; j++) {
        var c = xep[j].giu && cap.find(function (x) { return (x.a === t.ma && x.b === xep[j].ma) || (x.b === t.ma && x.a === xep[j].ma); });
        if (c) return bo(t, 'Chồng lấn với ' + maHienThi(xep[j].ma) + ' (Spearman ' + c.rho.toFixed(2).replace('.', ',') + ')');
      }
    });
    var dem = {};
    con().sort(hon).forEach(function (t) { dem[t.nhom] = (dem[t.nhom] || 0) + 1; if (dem[t.nhom] > TOI_DA_MOI_NHOM) bo(t, 'Nhóm đã đủ ' + TOI_DA_MOI_NHOM + ' tiêu chí xếp trên theo Mqi, I-CVI'); });
    var bbGiu = con().filter(function (t) { return t.chot === 'BB'; }).map(function (t) { return CRITERIA_MAP[t.ma]; });
    return {
      n: ds.length, bo_muc3: points.filter(function (p) { return Number(p.muc_dinh_vi) === 3; }).length, bo_ngoai_pham_vi: points.length - ds.length, chua_xep_muc: points.filter(function (p) { return !p.muc_dinh_vi; }).length,
      xr07_cach_do: cach, tieu_chi: tc, du_bb: tyLeTheoKhuVuc(cb, function (p) { return bbGiu.every(function (cf) { return getFeatureValue(p, cf) !== null; }); }),
    };
  }

  // SPEC-018 mục 4.8: cả bộ không có dữ liệu xâm nhập mặn thì XR08 chỉ xét nguồn ô nhiễm. Để trống từng điểm sẽ thành "chỉ có 1 hoặc trống".
  function khongXetMan(points) { return !points.some(function (p) { return hopLe(p.xam_nhap_man); }); }
  // Bảng 2.2: ngưỡng quy định trước; 20 m là mức phân tích độ nhạy của XR02 (TCVN 13606:2023)
  var NGUONG_DE_CUONG = { XR02: 10, XR08: 500, HQ02: 300 }, NGUONG_XR02_DO_NHAY = 20, SU_VIEC = ['KN10', 'KN11', 'HQ03'];
  /** XR07: dùng tỷ lệ hộ khi từ 70% số điểm có tỷ lệ, nếu không thì dùng Có/Không cho mọi điểm (không trộn). Không tính giá trị ước lượng. */
  function cachDoGieng(points) {
    var n = points.filter(function (p) { return hopLe(boUocLuong(p).ty_le_gieng); }).length;
    return points.length && n / points.length >= NGUONG_BAT_BUOC - 1e-12 ? 'ty_le' : 'co_khong';
  }
  function chuanBiDiem(points, giuUocLuong, cachDo) {
    var bo = khongXetMan(points); cachDo = cachDo || cachDoGieng(points);
    return points.map(function (p) {
      var o = giuUocLuong ? p : boUocLuong(p), g = hopLe(o.ty_le_gieng) ? Number(o.ty_le_gieng) : null;
      o = Object.assign({}, o, { nguon_gieng: cachDo === 'ty_le' ? g : hopLe(o.nguon_gieng) ? o.nguon_gieng : g === null ? null : g > 0 });
      return bo && hopLe(o.gan_o_nhiem) ? Object.assign({}, o, { xam_nhap_man: false }) : o;   // chỉ trong bộ nhớ, không ghi về CSDL
    });
  }

  /**
   * Chấm toàn bộ bộ dữ liệu. Không nhận và không cần kết cục đạt/không đạt.
   * @param {Array} points dòng research_points  @param {Array} weightRows criteria_weights
   * @param {string[]} batBuocDuKien mã tiêu chí bắt buộc dự kiến (delphi_criteria.bat_buoc)
   * @param {{giuUocLuong?:boolean, phanVi?:number[], trongSoBang?:boolean, cachDoGieng?:string}} [tuy] chỉ dùng cho phân tích độ nhạy
   */
  function chamBoDuLieu(points, weightRows, batBuocDuKien, tuy) {
    tuy = tuy || {};
    // SPEC-036 (5.3): điểm Mức 3 và giếng khoan tự khai thác vẫn có dòng kết quả nhưng không được chấm và không tham gia phép tính nào
    var trong = points.filter(trongPhamVi), cachDo = tuy.cachDoGieng || cachDoGieng(trong), ds = chuanBiDiem(trong, tuy.giuUocLuong, cachDo), moiTC = weightRows.map(function (w) { return w.ma_tieu_chi; });
    var tieuChi = moiTC.map(function (c) { return xetDuLieu(ds, c, batBuocDuKien.indexOf(c) >= 0); });
    var codes = tieuChi.filter(function (t) { return !t.cung_gia_tri; }).map(function (t) { return t.ma; });   // tiêu chí cùng giá trị: bỏ khỏi phép tính và khỏi tổng trọng số
    var W = tuy.trongSoBang ? codes.map(function (c) { return { ma_tieu_chi: c, w_toan_cuc: 1 / codes.length }; }) : weightRows.filter(function (w) { return codes.indexOf(w.ma_tieu_chi) >= 0; });
    var BB = tieuChi.filter(function (t) { return t.chot === 'BB' && !t.cung_gia_tri; }).map(function (t) { return t.ma; }), tongW = W.reduce(function (s, w) { return s + Number(w.w_toan_cuc); }, 0);
    var ch = computeNormalizationParams(ds, codes, tuy.phanVi), WN = W.filter(function (w) { return laNguyCo(w.ma_tieu_chi); });
    var tinh = function (p, w, bb) {
      var k = w.length ? computeRiskScoreForPoint(p, w, ch, { minCoverage: DO_PHU_TOI_THIEU, requiredCodes: bb }) : { R: null, coverage: 0 };
      if (k.R !== null) k.R = Number(k.R.toFixed(12));   // điểm bằng nhau không được tách hạng vì sai số dấu phẩy động
      return k;
    };
    var cb = new Map(ds.map(function (p) { return [p.diem_id, p]; }));
    var diem = points.map(function (p) {
      if (!cb.has(p.diem_id)) return { diem_id: p.diem_id, do_phu_r: 0, r: null, r_thap: null, r_cao: null, xep_hang: null, do_phu_nc: 0, r_nc: null, nhom_nc: null, ngoai_pham_vi: Number(p.muc_dinh_vi) === 3 ? 'muc_3' : 'gieng' };
      var q = cb.get(p.diem_id), r = tinh(q, W, BB), n = tinh(q, WN, BB.filter(laNguyCo));
      // khoảng R khi thay mọi giá trị thiếu bằng 0 rồi bằng 1, dùng trọng số gốc
      var thap = r.R === null ? null : Math.min(1, Object.keys(r.detail).reduce(function (s, c) { return s + r.detail[c].w_goc * r.detail[c].gia_tri_chuan_hoa; }, 0) / tongW);
      return { diem_id: p.diem_id, do_phu_r: r.coverage, r: r.R, r_thap: thap, r_cao: thap === null ? null : Math.min(1, thap + 1 - r.coverage), xep_hang: null, do_phu_nc: n.coverage, r_nc: n.R, nhom_nc: null };
    });
    var R = diem.map(function (d) { return d.r; }).filter(hopLe), NC = diem.map(function (d) { return d.r_nc; }).filter(hopLe);
    var jenks = jenksBreaks(NC, 3), tert = tertileBreaks(NC), giong = 0;
    diem.forEach(function (d) {
      if (hopLe(d.r)) d.xep_hang = 1 + R.filter(function (x) { return x > d.r; }).length;
      d.nhom_nc = nhom3(d.r_nc, jenks); if (d.nhom_nc && d.nhom_nc === nhom3(d.r_nc, tert)) giong++;
    });
    var haiDiem = diem.filter(function (d) { return hopLe(d.r) && hopLe(d.r_nc); }), coBP = codes.some(function (c) { return !laNguyCo(c); });
    return {
      diem: diem, tieu_chi: tieuChi, bat_buoc: BB, bo_cung_gia_tri: moiTC.filter(function (c) { return codes.indexOf(c) < 0; }),
      // không còn BP01, BP02 trong phép tính thì R trùng R_NC: không báo cáo tương quan
      r_trung_r_nc: !coBP, rho_r_r_nc: coBP && haiDiem.length > 2 ? spearman(haiDiem.map(function (d) { return d.r; }), haiDiem.map(function (d) { return d.r_nc; })) : null,
      bo_muc3: diem.filter(function (d) { return d.ngoai_pham_vi === 'muc_3'; }).length, bo_gieng: diem.filter(function (d) { return d.ngoai_pham_vi === 'gieng'; }).length,
      chuan_hoa: ch, jenks_r_nc: jenks, tertile_r_nc: tert,
      chuan_hoa_p5_p95: computeNormalizationParams(ds, codes, [0.05, 0.95]),   // khóa sẵn cho phân tích độ nhạy
      khop_tertile: jenks && NC.length ? giong / NC.length : null, chong_lan: capChongLan(ds, codes),
      xr08_khong_xet_man: moiTC.indexOf('KN08') >= 0 && khongXetMan(trong),
      xr07_cach_do: moiTC.indexOf('KN07') >= 0 ? cachDo : null,
      n: ds.length, n_r: R.length, n_r_nc: NC.length, ty_le_du_dieu_kien: ds.length ? R.length / ds.length : 0,
      trong_so: (tuy.trongSoBang ? W : weightRows).reduce(function (o, w) { o[w.ma_tieu_chi] = Number(w.w_toan_cuc); return o; }, {}),   // bản gốc, gồm cả tiêu chí cùng giá trị
    };
  }
  /** Tỷ lệ điểm đủ điều kiện xếp hạng theo từng nhóm (khu vực, loại mẫu); chỉ tính điểm trong phạm vi. diem: kết quả chamBoDuLieu, cùng thứ tự với points. */
  function duDieuKienTheo(points, diem, tenNhom) {
    var o = new Map();
    points.forEach(function (p, i) { if (!trongPhamVi(p)) return; var t = tenNhom(p), x = o.get(t) || { ten: t, n: 0, tong: 0 }; x.tong++; if (hopLe(diem[i].r)) x.n++; o.set(t, x); });
    return Array.from(o.values()).map(function (x) { return Object.assign(x, { ty_le: x.n / x.tong }); }).sort(function (a, b) { return a.ten < b.ten ? -1 : 1; });
  }

  /**
   * SPEC-018 mục 4.9: R_NC của phân tích chính và mọi phương án độ nhạy, tính lại từ điểm đã khóa. Không nhận kết cục.
   * @param {Object} khoa payload của bản khóa (trong_so, tieu_chi)
   * @returns {{goc:Object, phuong_an:Array<{ma,ten,loai,r_nc:number[]}|{ma,ten,ly_do}>}}
   */
  function phuongAnDoNhay(points, khoa) {
    var W = Object.keys(khoa.trong_so).sort().map(function (c) { return { ma_tieu_chi: c, w_toan_cuc: khoa.trong_so[c] }; });
    var BB = khoa.tieu_chi.filter(function (t) { return t.du_kien === 'BB'; }).map(function (t) { return t.ma; }), co = function (c) { return c in khoa.trong_so; };
    // mọi phương án giữ cách đo XR07 của phân tích chính
    var cd = cachDoGieng(points.filter(trongPhamVi)), cham = function (p, w, bb, tuy) { return chamBoDuLieu(p, w, bb, Object.assign({ cachDoGieng: cd }, tuy)); };
    var goc = cham(points, W, BB), pa = [], lay = function (k) { return k.diem.map(function (d) { return d.r_nc; }); };
    var them = function (ma, ten, loai, k) { pa.push({ ma: ma, ten: ten, loai: loai, r_nc: lay(k) }); };
    [['kn', /^KN/, 'Chỉ nhóm Khả năng xảy ra'], ['hq', /^HQ/, 'Chỉ nhóm Hậu quả']].forEach(function (x) {
      var w = W.filter(function (v) { return x[1].test(v.ma_tieu_chi) && goc.bo_cung_gia_tri.indexOf(v.ma_tieu_chi) < 0; });
      if (w.length) them(x[0], x[2], 'phu', cham(points, w, BB)); else pa.push({ ma: x[0], ten: x[2], loai: 'phu', ly_do: 'không còn tiêu chí nào của nhóm này' });
    });
    them('bang', 'Trọng số bằng nhau', 'do_nhay', cham(points, W, BB, { trongSoBang: true }));
    them('p5_95', 'Chuẩn hóa theo phân vị 5–95', 'do_nhay', cham(points, W, BB, { phanVi: [0.05, 0.95] }));
    them('uoc_luong', 'Dùng cả giá trị ước lượng', 'do_nhay', cham(points, W, BB, { giuUocLuong: true }));
    [['KN02', 'ap_luc_yeu', 'ap_luc_m', [NGUONG_XR02_DO_NHAY]], ['KN08', 'gan_o_nhiem', 'kc_o_nhiem_m', [250, 1000]], ['HQ02', 'gan_co_so_nhay_cam', 'kc_nhay_cam_m', [200, 500]]].forEach(function (x) {
      x[3].forEach(function (bk) {
        var ma = maHienThi(x[0]).toLowerCase() + '_' + bk, apLuc = x[0] === 'KN02', ten = maHienThi(x[0]) + (apLuc ? ' với ngưỡng ' : ' với bán kính ') + bk + ' m';
        if (!co(x[0])) return pa.push({ ma: ma, ten: ten, loai: 'do_nhay', ly_do: 'tiêu chí không được giữ sau Delphi' });
        if (!points.some(function (p) { return hopLe(p[x[2]]); })) return pa.push({ ma: ma, ten: ten, loai: 'do_nhay', ly_do: apLuc ? 'chưa có số liệu áp lực' : 'chưa có khoảng cách' });
        them(ma, ten, 'do_nhay', cham(points.map(function (p) { var o = Object.assign({}, p); o[x[1]] = hopLe(p[x[2]]) ? (apLuc ? Number(p[x[2]]) < bk : Number(p[x[2]]) <= bk) : null; return o; }), W, BB));
      });
    });
    var con = W.filter(function (w) { return SU_VIEC.indexOf(w.ma_tieu_chi) < 0; }), tenSV = 'Bỏ XR10, XR11, HQ03 (có thể gồm sự việc sau ngày lấy mẫu)';
    if (con.length === W.length) pa.push({ ma: 'bo_su_viec', ten: tenSV, loai: 'do_nhay', ly_do: 'không tiêu chí nào trong ba tiêu chí này được giữ sau Delphi' });
    else if (!con.some(function (w) { return laNguyCo(w.ma_tieu_chi); })) pa.push({ ma: 'bo_su_viec', ten: tenSV, loai: 'do_nhay', ly_do: 'không còn tiêu chí nào khác để tính R_NC' });
    else them('bo_su_viec', tenSV, 'do_nhay', cham(points, con, BB));
    var bcn = khoa.trong_so_bo_cap_nuoc, tenCN = 'Bỏ nhóm chuyên gia đơn vị cấp nước';
    if (bcn) them('bo_cap_nuoc', tenCN, 'do_nhay', cham(points, W.map(function (w) { return { ma_tieu_chi: w.ma_tieu_chi, w_toan_cuc: bcn[w.ma_tieu_chi] }; }), BB));
    else pa.push({ ma: 'bo_cap_nuoc', ten: tenCN, loai: 'do_nhay', ly_do: khoa.ly_do_bo_cap_nuoc || 'bản khóa không có bộ trọng số này' });
    // tiêu chí có dữ liệu ở mọi điểm được xếp hạng: không điểm nào phải chuẩn hóa lại trọng số
    var cb = chuanBiDiem(points, false, cd), xep = cb.filter(function (p, i) { return hopLe(goc.diem[i].r); }), day = W.filter(function (w) { return xep.length && xep.every(function (p) { return getFeatureValue(p, CRITERIA_MAP[w.ma_tieu_chi]) !== null; }); });
    var tenDay = 'Chỉ tiêu chí có dữ liệu ở mọi điểm được xếp hạng';
    if (day.some(function (w) { return laNguyCo(w.ma_tieu_chi) && goc.bo_cung_gia_tri.indexOf(w.ma_tieu_chi) < 0; })) them('du_du_lieu', tenDay, 'do_nhay', cham(points, day, BB));
    else pa.push({ ma: 'du_du_lieu', ten: tenDay, loai: 'do_nhay', ly_do: 'không tiêu chí nào của R_NC có dữ liệu ở mọi điểm được xếp hạng' });
    them('bo_bb', 'Cho phép thiếu tiêu chí bắt buộc', 'do_nhay', cham(points, W, []));
    // từng trọng số thay đổi, các trọng số còn lại co giãn theo tỷ lệ để tổng bằng 1
    if (W.length > 1) [-0.2, -0.1, 0.1, 0.2].forEach(function (t) { W.forEach(function (w) {
      var moi = Math.min(1, w.w_toan_cuc * (1 + t));
      var k = cham(points, W.map(function (v) { return { ma_tieu_chi: v.ma_tieu_chi, w_toan_cuc: v === w ? moi : v.w_toan_cuc * (1 - moi) / (1 - w.w_toan_cuc) }; }), BB);
      pa.push({ ma: 'w_' + w.ma_tieu_chi + '_' + t, ten: maHienThi(w.ma_tieu_chi) + (t > 0 ? ' +' : ' −') + Math.abs(t * 100) + '%', loai: 'trong_so', muc: Math.abs(t * 100), r_nc: lay(k), r: k.diem.map(function (d) { return d.r; }), giu_hang: doOnDinhHang(goc.diem, k.diem) });
    }); });
    return { goc: goc, phuong_an: pa };
  }
  // Độ ổn định hạng R: Spearman và tỷ lệ còn trong 20% điểm cao nhất
  function doOnDinhHang(a, b) {
    var x = [], y = []; a.forEach(function (d, i) { if (hopLe(d.r) && hopLe(b[i].r)) { x.push(d.r); y.push(b[i].r); } });
    if (x.length < 3) return null;
    var top = function (ds) {   // xét trên từng tập riêng: điểm mất điều kiện xếp hạng tính là rớt khỏi nhóm đầu
      var v = ds.map(function (d) { return d.r; }).filter(hopLe).sort(function (p, q) { return q - p; }), o = v[Math.ceil(0.2 * v.length - 1e-9) - 1];
      return ds.map(function (d) { return hopLe(d.r) && d.r >= o - 1e-12; });
    }, tx = top(a), ty = top(b);
    return { spearman: spearman(x, y), giu_top20: tx.filter(function (z, i) { return z && ty[i]; }).length / tx.filter(Boolean).length };
  }

  // SPEC-036 (5.4): độ ổn định hạng R khi đổi trọng số, tính riêng trong từng khu vực hoặc loại mẫu. Hệ số thấp nhất của mỗi mức; dưới 3 điểm có R thì null. Không dùng kết cục.
  function onDinhTheo(points, goc, phuongAn, tenNhom) {
    var o = new Map(); points.forEach(function (p, i) { if (!trongPhamVi(p)) return; var t = tenNhom(p); if (!o.has(t)) o.set(t, []); o.get(t).push(i); });
    return Array.from(o, function (x) {
      var g = x[1].map(function (i) { return goc[i]; }), thap = function (muc) {
        var v = phuongAn.filter(function (a) { return a.loai === 'trong_so' && Math.round(a.muc) === muc; }).map(function (a) { return doOnDinhHang(g, x[1].map(function (i) { return { r: a.r[i] }; })); }).filter(function (k) { return k && hopLe(k.spearman); });
        return v.length ? Math.min.apply(null, v.map(function (k) { return k.spearman; })) : null;
      };
      return { ten: x[0], n: g.filter(function (d) { return hopLe(d.r); }).length, spearman_10: thap(10), spearman_20: thap(20) };
    }).sort(function (a, b) { return a.ten < b.ten ? -1 : 1; });
  }

  // Đọc tệp xếp mức định vị (Bảng 2.6). Ô mức trống là chưa xếp, bỏ qua; không tự gán.
  function docDinhVi(rows) {
    var dong = [], loi = [], trong = 0, thay = {}, chu = function (v) { return v === null || v === undefined ? '' : String(v).normalize('NFC').trim(); }, so = function (v) { v = chu(v).replace(',', '.'); return v === '' ? NaN : Number(v); };
    rows.forEach(function (r, i) {
      var ma = chu(r['Mã điểm']), m = chu(r['Mức định vị']), cc = chu(r['Căn cứ']), k = /^(?:mức\s*)?([123])$/i.exec(m), la = so(r['Vĩ độ']), ln = so(r['Kinh độ']);
      if (!ma && !m && !cc) return;
      var lap = ma && thay[ma]; thay[ma] = true;
      if (ma && !m && !lap) { trong++; return; }
      if (ma && !lap && k && chu(r['Mức lúc tải tệp']) === k[1] && chu(r['Căn cứ lúc tải tệp']) === cc) { trong++; return; }   // dòng không sửa: không gửi, để mức tự động không thành mức của nhóm
      var l = !ma ? 'thiếu mã điểm' : lap ? 'mã điểm lặp lại' : !k ? 'mức phải là 1, 2 hoặc 3' : cc.length < 5 || cc.length > 500 ? 'căn cứ phải từ 5 đến 500 ký tự' : !(isFinite(la) && isFinite(ln)) ? 'thiếu tọa độ' : '';
      if (l) loi.push('dòng ' + (i + 2) + ' (' + (ma || 'trống') + '): ' + l); else dong.push({ diem_id: ma, lat: la, lng: ln, muc: Number(k[1]), muc_cu: Number(chu(r['Mức lúc tải tệp'])) || null, can_cu: cc });
    });
    return { dong: dong, loi: loi, trong: trong };
  }

  return {
    docDinhVi: docDinhVi, NGUONG_DE_CUONG: NGUONG_DE_CUONG, cachDoGieng: cachDoGieng,
    khongXetMan: khongXetMan, chuanBiDiem: chuanBiDiem, phuongAnDoNhay: phuongAnDoNhay, onDinhTheo: onDinhTheo,
    maHienThi: maHienThi, boUocLuong: boUocLuong, jenksBreaks: jenksBreaks, tertileBreaks: tertileBreaks, nhom3: nhom3, spearman: spearman,
    capChongLan: capChongLan, chonTieuChi: chonTieuChi, chamBoDuLieu: chamBoDuLieu, trongPhamVi: trongPhamVi, khuVuc: khuVuc, duDieuKienTheo: duDieuKienTheo,
    roundTo5: roundTo5,
    getFeatureValue: getFeatureValue,
    makePointCode: makePointCode,
    aggregateSamplesToPoints: aggregateSamplesToPoints,
    CRITERIA_MAP: CRITERIA_MAP,
    getRawValue: getRawValue,
    computeNormalizationParams: computeNormalizationParams,
    normalizeValue: normalizeValue,
    percentileLinear: percentileLinear,
    computeRiskScoreForPoint: computeRiskScoreForPoint,
    rankAndGroupByQuartile: rankAndGroupByQuartile,
  };
});

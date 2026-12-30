// =====================================================================
// MODULE 6 — PLANNER CORE (thuần JS, KHÔNG phụ thuộc DOM/Supabase)
// ---------------------------------------------------------------------
// Đề xuất (chế độ A) và đánh giá + hoán đổi (chế độ B) vị trí lấy mẫu.
// Điểm R do ScoringCore tính; module này chỉ chọn điểm theo ràng buộc.
// Quy tắc xác định: cùng đầu vào => cùng kết quả (không RANDOM, khóa phụ
// là point_code). Dùng bởi app.js và test/planner_core_test.js (Node).
// UMD giống scoring-core.js.
// =====================================================================
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./scoring-core.js'));
  } else {
    root.PlannerCore = factory(root.ScoringCore);
  }
})(typeof self !== 'undefined' ? self : this, function (ScoringCore) {
  'use strict';

  var POSITIONS = ['Đầu', 'Giữa', 'Cuối'];
  var MIN_TERCILE_REF = 6; // dưới ngưỡng này không tam phân
  var EPS = 1e-9;
  var MAX_INPUT_ROWS = 1000;

  // ---------------- tiện ích ----------------
  function haversineM(lat1, lng1, lat2, lng2) {
    var R = 6371008.8, rad = Math.PI / 180;
    var dLat = (lat2 - lat1) * rad, dLng = (lng2 - lng1) * rad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }

  function cmpStr(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  /** Khóa xếp hạng: R + λ·(không đạt năm trước). λ=0 => đúng R. R null => -Infinity. */
  function keyOf(p, lambda) {
    if (p.R === null || p.R === undefined) return -Infinity;
    return Number(p.R) + (lambda || 0) * (p.khong_dat_nam_truoc === 1 ? 1 : 0);
  }
  function byKeyDesc(lambda) {
    return function (a, b) {
      var d = keyOf(b, lambda) - keyOf(a, lambda);
      if (Math.abs(d) > EPS) return d;
      return cmpStr(a.point_code, b.point_code);
    };
  }

  /** Tọa độ chỉ ở mức phường/xã: không ép khoảng cách tối thiểu, chỉ cảnh báo. */
  function isCoarse(p) { return p.do_tin_cay_toa_do === 'thap'; }

  /** Điểm đủ điều kiện để TỰ ĐỘNG chọn. */
  function isEligible(p) {
    return p.R !== null && p.R !== undefined && !!p.unit_code && p.do_tin_cay_toa_do !== 'khong_tim_thay';
  }

  function tooClose(p, chosen, dMinM) {
    if (!(dMinM > 0) || isCoarse(p)) return false;
    for (var i = 0; i < chosen.length; i++) {
      var q = chosen[i];
      if (isCoarse(q)) continue;
      if (haversineM(p.lat, p.lng, q.lat, q.lng) < dMinM) return true;
    }
    return false;
  }

  // ---------------- chấm R ----------------
  /** Chấm R bằng ScoringCore với normParams CỐ ĐỊNH (tham chiếu). */
  function scorePoints(points, weightRows, normParams, minCoverage) {
    return points.map(function (p) {
      var r = ScoringCore.computeRiskScoreForPoint(p, weightRows, normParams, { minCoverage: minCoverage });
      return Object.assign({}, p, { R: r.R, coverage: r.coverage, missingCriteria: r.missingCriteria });
    });
  }

  // ---------------- gán đơn vị cấp nước ----------------
  function pad8(code) { return String(code).padStart(8, '0'); }

  /**
   * @param {string|number} maXa mã phường/xã (chuẩn hóa 8 chữ số)
   * @param {{primary:Object, secondary:Object}} wardMap
   * @param {{usePhoiHop?:string, doTinCay?:string}} opt usePhoiHop = unit_code vùng phối hợp được người dùng chọn
   */
  function assignUnit(maXa, wardMap, opt) {
    opt = opt || {};
    if (maXa === null || maXa === undefined || maXa === '') return { unit_code: null, unit_nguon: null, canh_bao: ['khong_co_phuong'] };
    var w = pad8(maXa);
    var primary = wardMap.primary[w] || null;
    var secondary = (wardMap.secondary && wardMap.secondary[w]) || [];
    var canh_bao = [];
    if (!primary) canh_bao.push('phuong_khong_co_vung');
    if (secondary.length) canh_bao.push('giap_ranh');
    if (opt.doTinCay === 'thap') canh_bao.push('toa_do_phuong_xa');
    if (opt.usePhoiHop && secondary.indexOf(opt.usePhoiHop) >= 0) {
      return { unit_code: opt.usePhoiHop, unit_nguon: 'phoi_hop', canh_bao: canh_bao };
    }
    return { unit_code: primary, unit_nguon: primary ? 'chinh' : null, canh_bao: canh_bao };
  }

  // ---------------- SPEC-007: ghép cơ sở cấp nước (v_csccn) với đơn vị, gợi ý số mẫu theo bậc ----------------
  function normName(s) { return String(s === null || s === undefined ? '' : s).normalize('NFC').replace(/\s+/g, ' ').trim().toLowerCase(); }

  /** wardRows: [{tenXa, maXa}] (hcm_ward_stats) -> { tên chuẩn hóa: [mã 8 chữ số] } */
  function buildWardNameIndex(wardRows) {
    var idx = {};
    (wardRows || []).forEach(function (w) {
      if (!w || w.maXa === null || w.maXa === undefined || w.maXa === '' || !normName(w.tenXa)) return;
      var k = normName(w.tenXa), m = pad8(w.maXa);
      idx[k] = idx[k] || [];
      if (idx[k].indexOf(m) < 0) idx[k].push(m);
    });
    return idx;
  }

  /**
   * Mỗi cơ sở -> trạng thái ghép. KHÔNG đoán: tên không khớp, trùng nhiều phường, hoặc phường không có vùng => ngoai_danh_muc.
   * @param {Array} csccnRows [{id, csccn_name, ward_commune, capacity, lat, lng}]
   * @param {Object} wardIndex từ buildWardNameIndex
   * @param {{primary:Object, secondary:Object}} wardMap giống assignUnit
   * @param {{bbox?:{latMin,latMax,lngMin,lngMax}}} opt
   */
  function matchStationsToUnits(csccnRows, wardIndex, wardMap, opt) {
    var bb = (opt && opt.bbox) || { latMin: 8, latMax: 24, lngMin: 102, lngMax: 110 };
    return (csccnRows || []).map(function (r) {
      var lat = Number(r.lat), lng = Number(r.lng), cap = Number(r.capacity);
      var o = { csccn_id: r.id, ten: r.csccn_name, phuong: r.ward_commune, lat: lat, lng: lng,
        cong_suat: isFinite(cap) && cap > 0 ? cap : null, ma_xa: null, trang_thai: 'ngoai_danh_muc',
        unit_mac_dinh: null, unit_ung_vien: [], hop_le: true, ly_do: null };
      if (!isFinite(lat) || !isFinite(lng) || r.lat === null || r.lng === null || r.lat === '' || r.lng === '' ||
          lat < bb.latMin || lat > bb.latMax || lng < bb.lngMin || lng > bb.lngMax) { o.hop_le = false; o.ly_do = 'toa_do'; }
      var ms = wardIndex[normName(r.ward_commune)] || [];
      if (ms.length !== 1) return o;
      var m = ms[0], primary = wardMap.primary[m] || null;
      if (!primary) return o;
      var sec = (wardMap.secondary && wardMap.secondary[m]) || [];
      o.ma_xa = m; o.unit_mac_dinh = primary;
      o.unit_ung_vien = [primary].concat(sec.filter(function (u) { return u !== primary; }));
      o.trang_thai = sec.length ? 'giap_ranh' : 'mot_vung';
      return o;
    });
  }

  function tierDen(x) { return x.cong_suat_den === null || x.cong_suat_den === undefined || x.cong_suat_den === '' ? Infinity : Number(x.cong_suat_den); }
  var isInt = function (v) { return isFinite(v) && Math.floor(v) === v; };

  /**
   * Bộ bậc có hiệu lực cho năm Y (SPEC-008): nam_ke_hoach là NĂM BẮT ĐẦU HIỆU LỰC, lấy năm lớn nhất <= Y. Không có thì [].
   */
  function selectTiersForYear(rows, Y) {
    var best = null;
    (rows || []).forEach(function (r) { var n = Number(r.nam_ke_hoach); if (isFinite(n) && n <= Y && (best === null || n > best)) best = n; });
    return best === null ? [] : rows.filter(function (r) { return Number(r.nam_ke_hoach) === best; });
  }

  /** Kiểm tra bảng bậc: trả mảng lỗi (rỗng = hợp lệ). Bậc là [tu, den) ; den null = không giới hạn. Cột mới thiếu = mặc định (bể 1, không bước, làm tròn xuống). */
  function validateTiers(tiers) {
    var errs = [], t = (tiers || []).map(function (x) { return { tu: Number(x.cong_suat_tu), den: tierDen(x), n: Number(x.so_mau_goi_y), x: x }; });
    t.forEach(function (o, i) {
      var k = 'Bậc ' + (i + 1) + ': ', x = o.x;
      if (!isFinite(o.tu) || o.tu < 0) errs.push(k + '"từ" phải là số không âm');
      else if (!(o.den > o.tu)) errs.push(k + '"đến" phải lớn hơn "từ"');
      if (!isInt(o.n) || o.n < 0) errs.push(k + 'số mẫu phải là số nguyên không âm');
      var be = x.so_mau_be === undefined || x.so_mau_be === null || x.so_mau_be === '' ? Math.min(1, o.n) : Number(x.so_mau_be);
      if (!isInt(be) || be < 0 || be > o.n) errs.push(k + 'số mẫu bể phải là số nguyên từ 0 đến tổng số mẫu');
      var them = x.them_moi_buoc === undefined || x.them_moi_buoc === null || x.them_moi_buoc === '' ? 0 : Number(x.them_moi_buoc);
      var buoc = x.moi_buoc_m3 === undefined || x.moi_buoc_m3 === null || x.moi_buoc_m3 === '' ? null : Number(x.moi_buoc_m3);
      if (!isInt(them) || them < 0) errs.push(k + 'số mẫu thêm mỗi bước phải là số nguyên không âm');
      if (buoc !== null && !(isFinite(buoc) && buoc > 0)) errs.push(k + 'bước công suất phải lớn hơn 0');
      if (isInt(them) && them > 0 && buoc === null) errs.push(k + 'có thêm mẫu mỗi bước thì phải nhập bước công suất');
      if (x.lam_tron !== undefined && x.lam_tron !== null && x.lam_tron !== '' && x.lam_tron !== 'xuong' && x.lam_tron !== 'len') errs.push(k + 'làm tròn phải là "xuong" hoặc "len"');
    });
    if (errs.length) return errs;
    t.sort(function (a, b) { return a.tu - b.tu; });
    for (var i = 1; i < t.length; i++) if (t[i].tu < t[i - 1].den) errs.push('Bậc chồng lấn: [' + t[i - 1].tu + ', ' + (t[i - 1].den === Infinity ? '∞' : t[i - 1].den) + ') và [' + t[i].tu + ', ...)');
    return errs;
  }

  /**
   * Số mẫu của MỘT cơ sở theo bậc: {tong, be, mang, cuoi}; null nếu công suất không hợp lệ, bảng bậc rỗng/lỗi, hoặc không rơi vào bậc nào.
   * Bậc có moi_buoc_m3/them_moi_buoc: cộng them_moi_buoc x floor((c - tu) / moi_buoc_m3) (hoặc ceil nếu lam_tron = 'len').
   * cuoi = số mẫu mạng của cơ sở thuộc bậc đánh dấu mang_vao_cuoi (gợi ý tối thiểu "Cuối"), còn lại 0.
   */
  function facilityQuota(capacity, tiers) {
    var c = Number(capacity);
    if (capacity === null || capacity === undefined || capacity === '' || !isFinite(c) || c <= 0) return null;
    if (!tiers || !tiers.length || validateTiers(tiers).length) return null;
    for (var i = 0; i < tiers.length; i++) {
      var t = tiers[i], tu = Number(t.cong_suat_tu), den = tierDen(t);
      if (!(c >= tu && c < den)) continue;
      var them = Number(t.them_moi_buoc || 0), buoc = Number(t.moi_buoc_m3 || 0), steps = 0;
      if (them > 0 && buoc > 0) steps = t.lam_tron === 'len' ? Math.ceil((c - tu) / buoc) : Math.floor((c - tu) / buoc);
      var tong = Number(t.so_mau_goi_y) + them * steps;
      var be = t.so_mau_be === undefined || t.so_mau_be === null || t.so_mau_be === '' ? Math.min(1, Number(t.so_mau_goi_y)) : Number(t.so_mau_be);
      return { tong: tong, be: be, mang: tong - be, cuoi: t.mang_vao_cuoi ? tong - be : 0 };
    }
    return null;
  }

  /** Tổng số mẫu một cơ sở (tương thích SPEC-007). */
  function suggestQuotaFromTiers(capacity, tiers) { var q = facilityQuota(capacity, tiers); return q ? q.tong : null; }

  /**
   * Gộp theo đơn vị (SPEC-007 quyết định 2): tổng công suất, số cơ sở, và nếu có bảng bậc hợp lệ thì tổng mẫu gợi ý = tổng số mẫu từng cơ sở,
   * tách be (mẫu bể = Đầu), mang (mẫu hộ dân), cuoi (mạng của cơ sở bậc nhỏ). stations: [{unit_code, cong_suat}]; dòng chưa gán đơn vị bị bỏ qua.
   * goi_y/be/mang/cuoi = null khi chưa có bảng bậc hợp lệ; thieu_bac = số cơ sở không rơi vào bậc nào (không được cộng).
   */
  function aggregateByUnit(stations, tiers) {
    var out = {}, haveTiers = !!(tiers && tiers.length) && validateTiers(tiers).length === 0;
    (stations || []).forEach(function (s) {
      if (!s || !s.unit_code) return;
      var u = out[s.unit_code] = out[s.unit_code] || { so_co_so: 0, tong_cong_suat: 0, goi_y: haveTiers ? 0 : null, be: haveTiers ? 0 : null, mang: haveTiers ? 0 : null, cuoi: haveTiers ? 0 : null, thieu_bac: 0 };
      u.so_co_so++;
      var c = Number(s.cong_suat);
      if (isFinite(c) && c > 0) u.tong_cong_suat += c;
      if (haveTiers) { var g = facilityQuota(s.cong_suat, tiers); if (g === null) u.thieu_bac++; else { u.goi_y += g.tong; u.be += g.be; u.mang += g.mang; u.cuoi += g.cuoi; } }
    });
    return out;
  }

  /**
   * Dân số từng khu vực (SPEC-009): mỗi phường chia đều dân số cho TẤT CẢ khu vực khác nhau của phường đó trong ward_water_unit
   * (1 khu vực -> trọn vẹn; chính + phối hợp -> 0,5 mỗi bên; 3 khu vực -> 1/3). Phường thiếu/không hợp lệ danSo bị bỏ qua và nằm trong `thieu`.
   * wardRows: [{maXa, danSo}], wardUnitRows: [{ma_xa, unit_code}] -> { pop: {unit_code: số}, thieu: [ma_xa 8 số] }
   */
  function unitPopulation(wardRows, wardUnitRows) {
    var ds = {}, byWard = {}, pop = {}, thieu = [];
    (wardRows || []).forEach(function (w) {
      if (!w || w.maXa === null || w.maXa === undefined || w.maXa === '') return;
      var n = Number(w.danSo);
      if (w.danSo !== null && w.danSo !== undefined && w.danSo !== '' && isFinite(n) && n > 0) ds[pad8(w.maXa)] = n;
    });
    (wardUnitRows || []).forEach(function (r) {
      if (!r || r.ma_xa === null || r.ma_xa === undefined || r.ma_xa === '' || !r.unit_code) return;
      var k = pad8(r.ma_xa), a = byWard[k] = byWard[k] || [];
      if (a.indexOf(r.unit_code) < 0) a.push(r.unit_code);
    });
    Object.keys(byWard).sort().forEach(function (k) {
      if (!(k in ds)) { thieu.push(k); return; }
      byWard[k].forEach(function (u) { pop[u] = (pop[u] || 0) + ds[k] / byWard[k].length; });
    });
    return { pop: pop, thieu: thieu };
  }

  /**
   * Chia `total` (số nguyên >= 0) theo trọng số bằng phương pháp số dư lớn nhất: tổng đúng bằng total.
   * Hòa phần dư thì khóa nhỏ hơn (theo chuỗi) được trước, nên kết quả không phụ thuộc thứ tự đầu vào.
   * weights: {khóa: số}; chỉ khóa có trọng số hữu hạn > 0 tham gia. Không có khóa hợp lệ hoặc total sai -> ném lỗi.
   */
  function largestRemainder(total, weights) {
    if (typeof total !== 'number' || !isFinite(total) || total < 0 || Math.floor(total) !== total) throw new Error('largestRemainder: total phải là số nguyên >= 0');
    var keys = Object.keys(weights || {}).filter(function (k) { var w = weights[k]; return typeof w === 'number' && isFinite(w) && w > 0; }).sort();
    if (!keys.length) throw new Error('largestRemainder: không có trọng số hợp lệ');
    var sum = keys.reduce(function (a, k) { return a + weights[k]; }, 0), out = {}, used = 0, rest = [];
    keys.forEach(function (k) { var x = total * weights[k] / sum, f = Math.floor(x); out[k] = f; used += f; rest.push({ k: k, r: Math.round((x - f) * 1e9) / 1e9 }); });
    rest.sort(function (a, b) { return b.r - a.r || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0); });
    for (var i = 0; i < total - used; i++) out[rest[i % rest.length].k]++;
    return out;
  }

  /**
   * Gộp theo khu vực CÓ phân bổ cấp sỉ và ngoại lệ (SPEC-009). Cùng dạng đầu ra với aggregateByUnit, thêm `nhan` (mẫu nhận từ cơ sở cấp sỉ).
   * stations: [{csccn_id, unit_code, cong_suat}]; cfg: {links:[{csccn_id,unit_code,trong_so}], pop:{unit:dân số}, adjustments:[{csccn_id,them_min_cuoi}]}.
   * Cơ sở có liên kết: mẫu bể ở lại khu vực đặt, mẫu mạng chia cho khu vực nhận theo trong_so x dân số. Không có khu vực nhận hợp lệ thì
   * giữ nguyên mẫu mạng ở khu vực đặt (không làm mất mẫu) và cảnh báo. them_min_cuoi chỉ cộng vào cuoi, không đổi tổng.
   * Trả {agg, chia:[{csccn_id, unit_code, mang, chia:{unit:n}}], canh_bao:[chuỗi]}. Kết quả không phụ thuộc thứ tự stations.
   */
  function applyWholesale(stations, tiers, cfg) {
    cfg = cfg || {};
    var haveTiers = !!(tiers && tiers.length) && validateTiers(tiers).length === 0;
    if (!haveTiers) return { agg: aggregateByUnit(stations, tiers), chia: [], canh_bao: [] };
    var pop = cfg.pop || {}, linksBy = {}, adjBy = {}, out = {}, chia = [], warn = [];
    (cfg.links || []).forEach(function (l) { if (l && l.csccn_id && l.unit_code) (linksBy[l.csccn_id] = linksBy[l.csccn_id] || {})[l.unit_code] = Number(l.trong_so); });
    (cfg.adjustments || []).forEach(function (a) { var n = Number(a && a.them_min_cuoi); if (a && a.csccn_id && isFinite(n) && n > 0) adjBy[a.csccn_id] = n; });
    function get(u) { return out[u] = out[u] || { so_co_so: 0, tong_cong_suat: 0, goi_y: 0, be: 0, mang: 0, cuoi: 0, thieu_bac: 0, nhan: 0 }; }
    (stations || []).forEach(function (s) {
      if (!s || !s.unit_code) return;
      var u = get(s.unit_code), c = Number(s.cong_suat), g = facilityQuota(s.cong_suat, tiers);
      u.so_co_so++;
      if (isFinite(c) && c > 0) u.tong_cong_suat += c;
      if (adjBy[s.csccn_id]) u.cuoi += adjBy[s.csccn_id];
      if (g === null) { u.thieu_bac++; return; }
      var links = linksBy[s.csccn_id], w = {};
      if (links && g.mang > 0) {
        Object.keys(links).forEach(function (k) {
          var t = links[k], p = pop[k];
          if (isFinite(t) && t > 0 && isFinite(p) && p > 0) w[k] = t * p; else warn.push('Bỏ khu vực nhận "' + k + '" của cơ sở ' + s.csccn_id + ': thiếu dân số hoặc trọng số không hợp lệ');
        });
      }
      if (!links || g.mang <= 0 || !Object.keys(w).length) {
        if (links && g.mang > 0) warn.push('Cơ sở cấp sỉ ' + s.csccn_id + ' không có khu vực nhận hợp lệ: giữ mẫu mạng ở khu vực đặt');
        u.goi_y += g.tong; u.be += g.be; u.mang += g.mang; u.cuoi += g.cuoi;
        return;
      }
      u.goi_y += g.be; u.be += g.be;
      var share = largestRemainder(g.mang, w);
      Object.keys(share).forEach(function (k) {
        var r = get(k); r.goi_y += share[k]; r.mang += share[k]; r.nhan += share[k];
        if (g.cuoi > 0) r.cuoi += share[k];
      });
      chia.push({ csccn_id: s.csccn_id, unit_code: s.unit_code, mang: g.mang, chia: share });
    });
    chia.sort(function (a, b) { return a.csccn_id < b.csccn_id ? -1 : a.csccn_id > b.csccn_id ? 1 : 0; });
    return { agg: out, chia: chia, canh_bao: warn.sort() };
  }

  /**
   * Định mức đề xuất tự động (SPEC-008): dòng giống sampling_quota_config cho đơn vị có cơ sở và có gợi ý > 0.
   * min_dau = số mẫu bể, min_cuoi = mẫu mạng bậc nhỏ, min_giua = 0 (phần mạng còn lại chọn theo R). Trả thêm:
   * zero = đơn vị không có cơ sở nào (vùng phân phối, admin tự nhập), thieu_bac = đơn vị có cơ sở không rơi vào bậc nào (không sinh dòng).
   */
  function buildSuggestedQuota(units, agg, nguon) {
    var rows = [], zero = [], thieu = [], xung = [];
    (units || []).forEach(function (u) {
      var g = agg && agg[u.unit_code];
      if (!g || (!g.so_co_so && !g.nhan)) { zero.push(u.unit_code); return; } // không có cơ sở và không nhận mẫu cấp sỉ
      if (g.thieu_bac) { thieu.push(u.unit_code); return; } // tổng mẫu thiếu thì KHÔNG điền sẵn: admin phải tự nhập định mức khu vực
      if (g.goi_y === null || !(g.goi_y > 0)) return;
      if (g.be + g.cuoi > g.goi_y) xung.push(u.unit_code); // ngoại lệ làm tối thiểu vượt tổng: vẫn sinh dòng nhưng báo để cán bộ chỉnh
      rows.push({ unit_code: u.unit_code, tong_mau_dinh_muc: g.goi_y, min_dau: g.be, min_giua: 0, min_cuoi: g.cuoi,
        cong_suat_m3_ngay: g.so_co_so ? g.tong_cong_suat : null, nguon_dieu_khoan: nguon || null });
    });
    return { rows: rows, zero: zero, thieu_bac: thieu, xung_dot: xung };
  }

  // ---------------- phân loại đầu / giữa / cuối ----------------
  /**
   * Điểm đã có vi_tri_mang thì GIỮ (nguồn 'khai_bao' nếu chưa ghi nguồn).
   * Điểm thiếu: nếu đơn vị có trạm nguồn và đủ điểm tham chiếu => tam phân theo
   * khoảng cách đường chim bay tới trạm gần nhất, nhãn 'tam_phan_loai_khoang_cach'.
   * Ngược lại để null ("Chưa xác định vị trí mạng") cho người dùng chọn tay.
   * @param {Array} points điểm cần phân loại
   * @param {Object<string,Array<{lat,lng}>>} stationsByUnit
   * @param {Array} reference tập điểm tham chiếu để lấy P33/P66 (mặc định = points)
   */
  function classifyPositions(points, stationsByUnit, reference) {
    reference = reference || points;
    function dStation(p) {
      var st = stationsByUnit[p.unit_code];
      if (!st || !st.length) return null;
      var m = Infinity;
      st.forEach(function (s) { m = Math.min(m, haversineM(p.lat, p.lng, s.lat, s.lng)); });
      return m;
    }
    var cuts = {};
    var byUnit = {};
    reference.forEach(function (p) {
      var d = dStation(p);
      if (d === null || !p.unit_code) return;
      (byUnit[p.unit_code] = byUnit[p.unit_code] || []).push(d);
    });
    Object.keys(byUnit).forEach(function (u) {
      var arr = byUnit[u].slice().sort(function (a, b) { return a - b; });
      if (arr.length >= MIN_TERCILE_REF) {
        cuts[u] = [ScoringCore.percentileLinear(arr, 1 / 3), ScoringCore.percentileLinear(arr, 2 / 3)];
      }
    });
    return points.map(function (p) {
      if (POSITIONS.indexOf(p.vi_tri_mang) >= 0) {
        return Object.assign({}, p, { vi_tri_nguon: p.vi_tri_nguon || 'khai_bao' });
      }
      var c = cuts[p.unit_code];
      var d = dStation(p);
      if (!c || d === null) return Object.assign({}, p, { vi_tri_mang: null, vi_tri_nguon: null });
      var pos = d <= c[0] ? 'Đầu' : d <= c[1] ? 'Giữa' : 'Cuối';
      return Object.assign({}, p, { vi_tri_mang: pos, vi_tri_nguon: 'tam_phan_loai_khoang_cach' });
    });
  }

  // ---------------- kế thừa thuộc tính từ bộ nền (2025 + bản cập nhật theo năm hiệu lực) ----------------
  // Chỉ kế thừa thuộc tính hạ tầng ỔN ĐỊNH. Thuộc tính đổi theo thời gian hoặc tính lại bằng GIS
  // (water_age_gio, khiếu nại, gần ô nhiễm, mật độ, vùng mù, khoảng cách điểm...) KHÔNG kế thừa.
  // tuoi_ong_nam tăng theo năm nên mặc định không kế thừa (quyết định của nhóm nghiên cứu).
  var STABLE_FIELDS = ['vi_tri_mang', 'ap_luc_yeu', 'qua_be_chua', 'nguon_gieng', 'diem_bat_loi', 'moi_dau_noi', 'vat_lieu_ong'];
  var TOL_MIN_M = 30, TOL_MAX_M = 50, TOL_DEFAULT_M = 40;

  /**
   * Dựng danh sách "phiên bản" bộ nền: bản gốc (valid_year mặc định 2025) + bản cập nhật hạ tầng.
   * Bản cập nhật chỉ ghi đè các trường KHÔNG null; trường còn lại lấy từ bản gốc cùng point_code.
   * @param {Array} baseRows point_attributes (lat, lng, point_code, ...)
   * @param {Array} overrideRows [{point_code, valid_year, ...trường ổn định}]
   */
  function buildBaselineVersions(baseRows, overrideRows) {
    var byCode = {};
    var out = (baseRows || []).map(function (b) {
      byCode[b.point_code] = b;
      return Object.assign({}, b, { valid_year: b.valid_year || 2025 });
    });
    (overrideRows || []).forEach(function (o) {
      var b = byCode[o.point_code];
      if (!b) return; // không có điểm nền tương ứng -> bỏ qua
      var v = Object.assign({}, b, { valid_year: Number(o.valid_year) });
      STABLE_FIELDS.forEach(function (f) { if (o[f] !== null && o[f] !== undefined) v[f] = o[f]; });
      out.push(v);
    });
    return out;
  }

  /**
   * Với mỗi điểm mới, tìm điểm nền trong bán kính dung sai (30–50 m, mặc định 40) có
   * valid_year <= năm kế hoạch, rồi kế thừa các trường ổn định còn thiếu. Giá trị người dùng
   * đã nhập (không null) luôn thắng. Chọn điểm nền: gần nhất (làm tròn 1 m), rồi valid_year mới
   * nhất, rồi point_code nhỏ nhất. Tọa độ ước lượng cấp phường/xã hoặc không tìm thấy => không khớp.
   * Kết quả ghi nguồn trong p.ke_thua = {tu, cach_m, valid_year, truong, canh_bao}.
   */
  function inheritAttributes(points, baselineVersions, planYear, opt) {
    opt = opt || {};
    var tol = Math.min(TOL_MAX_M, Math.max(TOL_MIN_M, opt.toleranceM === undefined ? TOL_DEFAULT_M : Number(opt.toleranceM)));
    var fields = opt.fields || STABLE_FIELDS;
    var valid = (baselineVersions || []).filter(function (b) { return (b.valid_year || 2025) <= planYear; });
    var dLat = tol / 111000 * 1.5; // hộp lọc thô, dư để không bỏ sót ở vĩ độ lớn

    return points.map(function (p) {
      if (isCoarse(p) || p.do_tin_cay_toa_do === 'khong_tim_thay') {
        return Object.assign({}, p, { ke_thua: null });
      }
      var near = [];
      valid.forEach(function (b) {
        if (Math.abs(b.lat - p.lat) > dLat) return;
        var d = haversineM(p.lat, p.lng, b.lat, b.lng);
        if (d <= tol) near.push({ b: b, d: d });
      });
      if (!near.length) return Object.assign({}, p, { ke_thua: null });
      near.sort(function (x, y) {
        var dx = Math.round(x.d), dy = Math.round(y.d);
        return dx - dy || (y.b.valid_year || 2025) - (x.b.valid_year || 2025) || cmpStr(x.b.point_code, y.b.point_code);
      });
      var win = near[0];
      var sites = {};
      near.forEach(function (n) { sites[n.b.point_code] = true; });
      var canh_bao = Object.keys(sites).length > 1 ? ['nhieu_diem_nen_trong_dung_sai'] : [];
      var res = Object.assign({}, p), got = [];
      fields.forEach(function (f) {
        var cur = p[f], v = win.b[f];
        if ((cur === null || cur === undefined) && v !== null && v !== undefined) { res[f] = v; got.push(f); }
      });
      if (got.indexOf('vi_tri_mang') >= 0) res.vi_tri_nguon = 'ke_thua';
      res.ke_thua = { tu: win.b.point_code, cach_m: Math.round(win.d * 10) / 10, valid_year: win.b.valid_year || 2025, truong: got, canh_bao: canh_bao };
      return res;
    });
  }

  // ---------------- ngưỡng "đáp ứng bộ tiêu chí" ----------------
  /**
   * mode: 'youden' | 'q2' | 'q3'. Youden không có => lùi về Q2 (fallback=true).
   * @param {number[]} refRs phân bố R tham chiếu (để tính Q2/Q3)
   * @param {number|null} youdenThreshold
   */
  function resolveThreshold(mode, refRs, youdenThreshold) {
    var sorted = (refRs || []).filter(function (x) { return x !== null && x !== undefined && isFinite(x); })
      .map(Number).sort(function (a, b) { return a - b; });
    var q2 = ScoringCore.percentileLinear(sorted, 0.5);
    var q3 = ScoringCore.percentileLinear(sorted, 0.75);
    var hasY = youdenThreshold !== null && youdenThreshold !== undefined && isFinite(youdenThreshold);
    if (mode === 'q3') return q3 === null ? null : { value: q3, source: 'q3', fallback: false };
    if (mode === 'q2') return q2 === null ? null : { value: q2, source: 'q2', fallback: false };
    if (hasY) return { value: Number(youdenThreshold), source: 'youden', fallback: false };
    return q2 === null ? null : { value: q2, source: 'q2', fallback: true };
  }

  /** Số điểm hoán đổi tối đa mặc định: 20% N, làm tròn lên, tối thiểu 3, tối đa 10 (không vượt N). */
  function defaultMaxSwaps(n) {
    return Math.min(n, Math.max(3, Math.min(10, Math.ceil(0.2 * n))));
  }

  // ---------------- kiểm tra ràng buộc ----------------
  function quotaMap(rows) {
    var m = {};
    (rows || []).forEach(function (r) { m[r.unit_code] = r; });
    return m;
  }

  /**
   * Vi phạm CỨNG (tính vào hard): lệch định mức đơn vị, thiếu đầu/giữa/cuối, khoảng cách < d_min.
   * Vi phạm MỀM (cảnh báo): dưới ngưỡng, thiếu dữ liệu, chưa xác định vị trí, đơn vị chưa có định mức.
   */
  function checkPlan(plan, quotaRows, opt) {
    opt = opt || {};
    var Q = quotaMap(quotaRows);
    var hard = 0, struct = 0, violations = [], warnings = [], shortage = {}, dev = {};
    var cnt = {}, pos = {};

    plan.forEach(function (p) {
      if (!p.unit_code) { warnings.push({ type: 'khong_co_don_vi', point_code: p.point_code }); return; }
      cnt[p.unit_code] = (cnt[p.unit_code] || 0) + 1;
      var k = p.unit_code + '|' + p.vi_tri_mang;
      pos[k] = (pos[k] || 0) + 1;
      if (!p.vi_tri_mang) warnings.push({ type: 'chua_xac_dinh_vi_tri', point_code: p.point_code });
      if (p.R === null || p.R === undefined) warnings.push({ type: 'thieu_du_lieu', point_code: p.point_code });
      else if (opt.threshold !== null && opt.threshold !== undefined && Number(p.R) < opt.threshold - EPS) {
        warnings.push({ type: 'duoi_nguong', point_code: p.point_code, R: p.R });
      }
      if (isCoarse(p)) warnings.push({ type: 'toa_do_uoc_luong_khong_ep_khoang_cach', point_code: p.point_code });
    });

    var units = {};
    Object.keys(cnt).forEach(function (u) { units[u] = true; });
    Object.keys(Q).forEach(function (u) { units[u] = true; });
    Object.keys(units).sort().forEach(function (u) {
      var q = Q[u];
      if (!q) { warnings.push({ type: 'chua_cau_hinh_dinh_muc', unit_code: u }); return; }
      var have = cnt[u] || 0;
      if (have !== q.tong_mau_dinh_muc) {
        hard += Math.abs(have - q.tong_mau_dinh_muc);
        struct += Math.abs(have - q.tong_mau_dinh_muc);
        dev[u] = Math.abs(have - q.tong_mau_dinh_muc);
        violations.push({ type: 'lech_dinh_muc', unit_code: u, co: have, can: q.tong_mau_dinh_muc });
      }
      [['Đầu', q.min_dau], ['Giữa', q.min_giua], ['Cuối', q.min_cuoi]].forEach(function (pm) {
        var h = pos[u + '|' + pm[0]] || 0;
        if (h < pm[1]) {
          hard += pm[1] - h;
          struct += pm[1] - h;
          shortage[u + '|' + pm[0]] = pm[1] - h;
          violations.push({ type: 'thieu_vi_tri', unit_code: u, vi_tri: pm[0], co: h, can: pm[1] });
        }
      });
    });

    if (opt.dMinM > 0) {
      for (var i = 0; i < plan.length; i++) {
        for (var j = i + 1; j < plan.length; j++) {
          if (isCoarse(plan[i]) || isCoarse(plan[j])) continue;
          var d = haversineM(plan[i].lat, plan[i].lng, plan[j].lat, plan[j].lng);
          if (d < opt.dMinM) {
            hard += 1;
            violations.push({ type: 'khoang_cach', a: plan[i].point_code, b: plan[j].point_code, met: Math.round(d) });
          }
        }
      }
    }
    return { hard: hard, struct: struct, shortage: shortage, dev: dev, violations: violations, warnings: warnings };
  }

  // ---------------- CHẾ ĐỘ A: đề xuất ----------------
  /**
   * @param {Array} candidates điểm đã có R, unit_code, vi_tri_mang (có thể null)
   * @param {Array} quotaRows [{unit_code,tong_mau_dinh_muc,min_dau,min_giua,min_cuoi}]
   * @param {{dMinM?:number, lambda?:number}} opt
   * @returns {{selected:Array, shortfalls:Array, ok:boolean}}
   */
  function proposePlanA(candidates, quotaRows, opt) {
    opt = opt || {};
    var cmp = byKeyDesc(opt.lambda);
    var pool = candidates.filter(isEligible).sort(cmp);
    var chosen = [], used = {}, shortfalls = [];
    var quotas = (quotaRows || []).slice().sort(function (a, b) { return cmpStr(a.unit_code, b.unit_code); });

    function pick(p) { chosen.push(p); used[p.point_code] = true; }

    // Giai đoạn 1: chỗ bắt buộc đầu/giữa/cuối
    quotas.forEach(function (q) {
      [['Đầu', q.min_dau], ['Giữa', q.min_giua], ['Cuối', q.min_cuoi]].forEach(function (pm) {
        var got = 0, sawAny = 0;
        for (var i = 0; i < pool.length && got < pm[1]; i++) {
          var p = pool[i];
          if (used[p.point_code] || p.unit_code !== q.unit_code || p.vi_tri_mang !== pm[0]) continue;
          sawAny++;
          if (tooClose(p, chosen, opt.dMinM)) continue;
          pick(p); got++;
        }
        if (got < pm[1]) {
          shortfalls.push({ type: 'thieu_vi_tri', unit_code: q.unit_code, vi_tri: pm[0], can: pm[1], co: got,
            ly_do: sawAny === 0 ? 'khong_co_ung_vien' : 'bi_loai_boi_khoang_cach' });
        }
      });
    });

    // Giai đoạn 2: lấp đủ tổng định mức từng đơn vị
    quotas.forEach(function (q) {
      var have = chosen.filter(function (p) { return p.unit_code === q.unit_code; }).length;
      for (var i = 0; i < pool.length && have < q.tong_mau_dinh_muc; i++) {
        var p = pool[i];
        if (used[p.point_code] || p.unit_code !== q.unit_code) continue;
        if (tooClose(p, chosen, opt.dMinM)) continue;
        pick(p); have++;
      }
      if (have < q.tong_mau_dinh_muc) {
        shortfalls.push({ type: 'thieu_tong', unit_code: q.unit_code, can: q.tong_mau_dinh_muc, co: have });
      }
    });

    chosen.sort(function (a, b) { return cmpStr(a.unit_code, b.unit_code) || cmp(a, b); });
    return { selected: chosen, shortfalls: shortfalls, ok: shortfalls.length === 0 };
  }

  // ---------------- CHẾ ĐỘ B: đánh giá + hoán đổi ----------------
  function evaluatePlanB(plan, quotaRows, opt) {
    var chk = checkPlan(plan, quotaRows, opt);
    var th = opt && opt.threshold;
    var perPoint = plan.map(function (p) {
      var dap_ung = (p.R === null || p.R === undefined || th === null || th === undefined) ? null : Number(p.R) >= th - EPS;
      return { point_code: p.point_code, R: p.R, dap_ung: dap_ung };
    });
    var known = perPoint.filter(function (x) { return x.dap_ung !== null; });
    return {
      n: plan.length,
      per_point: perPoint,
      ty_le_dap_ung: known.length ? known.filter(function (x) { return x.dap_ung; }).length / known.length : null,
      hard: chk.hard, violations: chk.violations, warnings: chk.warnings,
    };
  }

  /**
   * Hoán đổi 1-đổi-1 (giữ nguyên N). Mỗi bước chọn cặp (bỏ p, thêm c) làm giảm vi phạm CỨNG
   * nhiều nhất; hòa thì chọn ΔKhóa lớn nhất; hòa nữa thì theo point_code. Dừng khi hết cải thiện
   * hoặc đủ K. Chỉ thêm điểm đủ điều kiện (isEligible).
   * @returns {{swaps:Array, final:Array, before:Object, after:Object}}
   */
  function proposeSwapsB(plan, pool, quotaRows, opt) {
    opt = opt || {};
    var lambda = opt.lambda || 0;
    var K = opt.maxSwaps === undefined ? defaultMaxSwaps(plan.length) : opt.maxSwaps;
    var th = opt.threshold;
    var cur = plan.slice();
    var inPlan = {};
    cur.forEach(function (p) { inPlan[p.point_code] = true; });
    var cand = pool.filter(function (c) { return isEligible(c) && !inPlan[c.point_code]; }).sort(byKeyDesc(lambda));
    var chkOpt = { dMinM: opt.dMinM, threshold: th };
    var before = checkPlan(cur, quotaRows, chkOpt);
    var swaps = [];

    // Đổi 1 điểm chỉ làm đổi số đếm của tối đa hai đơn vị và các cặp gần điểm đó: chỉ tính phần thay đổi.
    // Quy tắc vi phạm phải khớp checkPlan (test so với cách kiểm lại toàn bộ).
    var Q = quotaMap(quotaRows), VT = [['Đầu', 'min_dau'], ['Giữa', 'min_giua'], ['Cuối', 'min_cuoi']], KHONG = { n: 0, vt: {} };
    function doi(t, x, d) { var vt = Object.assign({}, t.vt); vt[x.vi_tri_mang] = (vt[x.vi_tri_mang] || 0) + d; return { n: t.n + d, vt: vt }; }
    function lech(u, t) { // [lệch định mức, thiếu Đầu, thiếu Giữa, thiếu Cuối]
      var q = Q[u]; if (!q) return [0, 0, 0, 0];
      return [Math.abs(t.n - q.tong_mau_dinh_muc)].concat(VT.map(function (v) { var h = t.vt[v[0]] || 0; return h < q[v[1]] ? q[v[1]] - h : 0; }));
    }
    function tong(l) { return l[0] + l[1] + l[2] + l[3]; }
    function xauHon(goc, moi) { return moi.some(function (v, i) { return v > goc[i]; }); }
    function best_dk_or(b) { return b ? b.dk : NaN; }
    function belowTh(p) { return th !== null && th !== undefined && (p.R === null || p.R === undefined || Number(p.R) < th - EPS); }

    for (var step = 0; step < K; step++) {
      var base = checkPlan(cur, quotaRows, chkOpt);
      var best = null;

      // điểm có thể bỏ: dưới ngưỡng, thiếu dữ liệu, hoặc nằm trong vi phạm cứng
      var involved = {};
      base.violations.forEach(function (v) {
        if (v.type === 'khoang_cach') { involved[v.a] = true; involved[v.b] = true; }
        if ((v.type === 'lech_dinh_muc' && v.co > v.can) || v.type === 'thieu_vi_tri') {
          cur.forEach(function (p) { if (p.unit_code === v.unit_code) involved[p.point_code] = true; });
        }
      });
      var removable = cur.filter(function (p) { return involved[p.point_code] || belowTh(p) || !p.unit_code; });

      var dem = {}, soCap = {}, goc = {};
      cur.forEach(function (x) { if (x.unit_code) dem[x.unit_code] = doi(dem[x.unit_code] || KHONG, x, 1); });
      base.violations.forEach(function (v) {
        if (v.type !== 'khoang_cach') return;
        soCap[v.a] = (soCap[v.a] || 0) + 1;
        if (v.b !== v.a) soCap[v.b] = (soCap[v.b] || 0) + 1;
      });
      var gan = cand.map(function (c) { // mã các điểm trong kế hoạch gần ứng viên hơn d_min
        if (!(opt.dMinM > 0) || isCoarse(c)) return [];
        return cur.filter(function (x) { return !isCoarse(x) && haversineM(c.lat, c.lng, x.lat, x.lng) < opt.dMinM; }).map(function (x) { return x.point_code; });
      });

      removable.forEach(function (p) {
        var con = {}, hCon = base.hard - (soCap[p.point_code] || 0), xau = [];
        cur.forEach(function (x) { if (x.point_code === p.point_code && x.unit_code) con[x.unit_code] = doi(con[x.unit_code] || dem[x.unit_code], x, -1); });
        Object.keys(con).forEach(function (u) {
          var a = lech(u, dem[u]), b = lech(u, con[u]);
          hCon += tong(b) - tong(a);
          if (xauHon(a, b)) xau.push(u);
        });
        cand.forEach(function (c, ic) {
          var u = c.unit_code, t = con[u] || dem[u] || KHONG, moi = lech(u, doi(t, c, 1));
          // không làm xấu bất kỳ định mức đơn vị hay chỗ đầu/giữa/cuối nào
          if (xau.some(function (x) { return x !== u; }) || xauHon(goc[u] = goc[u] || lech(u, dem[u] || KHONG), moi)) return;
          var h = hCon + tong(moi) - tong(lech(u, t)) + gan[ic].filter(function (m) { return m !== p.point_code; }).length;
          var dh = base.hard - h;
          var dk = keyOf(c, lambda) - keyOf(p, lambda);
          if (!(dh > 0 || (dh === 0 && dk > EPS))) return;
          // cùng mức hard: chỉ đổi khi điểm mới đáp ứng ngưỡng (hoặc điểm cũ không đáp ứng)
          if (dh === 0 && !belowTh(p) && p.unit_code) return;
          // Không có cải thiện ràng buộc cứng thì đổi phải thực sự tăng R (λ chỉ dùng để xếp thứ tự)
          if (dh === 0 && !((c.R || 0) - (p.R || 0) > EPS || p.R === null || p.R === undefined)) return;
          var sameDk = dk === best_dk_or(best) || Math.abs(dk - best_dk_or(best)) <= EPS;
          var better = !best || dh > best.dh || (dh === best.dh && ((!sameDk && dk > best.dk) ||
            (sameDk && cmpStr(p.point_code + '|' + c.point_code, best.p.point_code + '|' + best.c.point_code) < 0)));
          if (better) best = { p: p, c: c, dh: dh, dk: dk, hardAfter: h };
        });
      });

      if (!best) break;
      cur = cur.filter(function (x) { return x.point_code !== best.p.point_code; }).concat([best.c]);
      cand = cand.filter(function (c) { return c.point_code !== best.c.point_code; });
      swaps.push({
        bo: best.p.point_code, them: best.c.point_code,
        delta_R: (best.c.R || 0) - (best.p.R || 0), giam_vi_pham_cung: best.dh,
        cung_don_vi: best.p.unit_code === best.c.unit_code,
      });
    }
    var after = checkPlan(cur, quotaRows, chkOpt);
    return { swaps: swaps, final: cur, before: before, after: after, maxSwaps: K };
  }

  // ---------------- nhập / xuất an toàn ----------------
  function normPos(s) {
    if (s === null || s === undefined) return null;
    var t = String(s).trim().toLowerCase();
    if (!t) return null;
    t = t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
    if (t === 'dau') return 'Đầu';
    if (t === 'giua') return 'Giữa';
    if (t === 'cuoi') return 'Cuối';
    return undefined; // giá trị lạ
  }

  /**
   * Phân tích văn bản nhập "lat,lng[,vi_tri_mang]" (dấu , ; hoặc tab). Dòng đầu là tiêu đề thì bỏ.
   * @returns {{rows:Array, errors:Array}}
   */
  function parsePlanInput(text, bbox) {
    bbox = bbox || { minLat: 8, maxLat: 24, minLng: 102, maxLng: 110 };
    var lines = String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    var rows = [], errors = [], seen = {};
    // Chỉ coi dòng đầu là tiêu đề khi cột đầu là chữ trông như tên cột; dòng lỗi khác vẫn báo lỗi.
    var flat = function (x) { return String(x || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/[\s_]+/g, ''); };
    var h0 = lines.length ? lines[0].split(/[,;\t]/) : [];
    var hasHeader = ['lat', 'latitude', 'vido', 'y'].indexOf(flat(h0[0])) >= 0 && ['lng', 'lon', 'long', 'longitude', 'kinhdo', 'x'].indexOf(flat(h0[1])) >= 0;
    var offset = hasHeader ? 1 : 0;
    if (lines.length - offset > MAX_INPUT_ROWS) {
      return { rows: [], errors: [{ dong: 0, loi: 'Tối đa ' + MAX_INPUT_ROWS + ' dòng dữ liệu' }] };
    }
    lines.forEach(function (line, i) {
      var parts = line.split(/[,;\t]/).map(function (s) { return s.trim(); });
      var lat = Number(parts[0].replace(',', '.')), lng = Number(parts[1] === undefined ? NaN : parts[1]);
      if (i < offset) return; // dòng tiêu đề
      if (isNaN(lat) || isNaN(lng) || parts[0] === '' || parts[1] === '') { errors.push({ dong: i + 1, loi: 'Tọa độ không hợp lệ' }); return; }
      if (lat < bbox.minLat || lat > bbox.maxLat || lng < bbox.minLng || lng > bbox.maxLng) { errors.push({ dong: i + 1, loi: 'Tọa độ ngoài vùng phục vụ' }); return; }
      var pos = normPos(parts[2]);
      if (pos === undefined) { errors.push({ dong: i + 1, loi: 'vi_tri_mang chỉ nhận Đầu/Giữa/Cuối' }); return; }
      var code = ScoringCore.makePointCode(lat, lng);
      if (seen[code]) { errors.push({ dong: i + 1, loi: 'Trùng điểm ' + code }); return; }
      seen[code] = true;
      rows.push({ point_code: code, lat: ScoringCore.roundTo5(lat), lng: ScoringCore.roundTo5(lng), vi_tri_mang: pos, vi_tri_nguon: pos ? 'khai_bao' : null });
    });
    return { rows: rows, errors: errors };
  }

  /** Chống CSV/công thức injection khi xuất Excel/CSV. */
  function csvSafe(v) {
    if (v === null || v === undefined) return '';
    var s = String(v);
    return /^[=+\-@\t\r]/.test(s) ? "'" + s : s;
  }

  /**
   * SPEC-014: chỉ giữ trạm nguồn của cơ sở đang hoạt động (csccn_id thuộc tập activeCsccnIds = id trong v_csccn) và trạm nhập tay (csccn_id rỗng).
   * activeCsccnIds null/undefined (không đọc được v_csccn): không biết cơ sở nào hoạt động => giữ tất cả, unknown = true.
   * Không đổi đầu vào, giữ thứ tự. Trả {kept, ignored, unknown}.
   */
  function filterActiveStations(stationRows, activeCsccnIds) {
    var rows = (stationRows || []).filter(function (r) { return r && typeof r === 'object'; });
    if (activeCsccnIds === null || activeCsccnIds === undefined) return { kept: rows.slice(), ignored: [], unknown: true };
    var ids = activeCsccnIds instanceof Set ? activeCsccnIds : new Set(activeCsccnIds);
    var kept = [], ignored = [];
    rows.forEach(function (r) {
      var id = r.csccn_id;
      if (id === null || id === undefined || id === '' || ids.has(id)) kept.push(r); else ignored.push(r);
    });
    return { kept: kept, ignored: ignored, unknown: false };
  }

  return {
    filterActiveStations: filterActiveStations,
    POSITIONS: POSITIONS,
    haversineM: haversineM,
    keyOf: keyOf,
    isEligible: isEligible,
    scorePoints: scorePoints,
    assignUnit: assignUnit,
    classifyPositions: classifyPositions,
    STABLE_FIELDS: STABLE_FIELDS,
    buildBaselineVersions: buildBaselineVersions,
    inheritAttributes: inheritAttributes,
    resolveThreshold: resolveThreshold,
    defaultMaxSwaps: defaultMaxSwaps,
    checkPlan: checkPlan,
    proposePlanA: proposePlanA,
    evaluatePlanB: evaluatePlanB,
    proposeSwapsB: proposeSwapsB,
    parsePlanInput: parsePlanInput,
    csvSafe: csvSafe,
    normName: normName,
    buildWardNameIndex: buildWardNameIndex,
    matchStationsToUnits: matchStationsToUnits,
    validateTiers: validateTiers,
    suggestQuotaFromTiers: suggestQuotaFromTiers,
    aggregateByUnit: aggregateByUnit,
    selectTiersForYear: selectTiersForYear,
    facilityQuota: facilityQuota,
    buildSuggestedQuota: buildSuggestedQuota,
    unitPopulation: unitPopulation,
    largestRemainder: largestRemainder,
    applyWholesale: applyWholesale,
  };
});

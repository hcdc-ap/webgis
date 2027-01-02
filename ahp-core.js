// =====================================================================
// MODULE 2 — AHP CORE (thuần JS, KHÔNG phụ thuộc DOM/Supabase)
// ---------------------------------------------------------------------
// File này là "một nguồn sự thật duy nhất" cho mọi phép tính AHP, được
// dùng chung bởi:
//   - ahp.js       (trang chuyên gia nhập ma trận, tính CR realtime)
//   - app.js       (trang Admin "Tổng hợp trọng số AHP")
//   - test/ahp_test.js (kiểm định bằng Node, đối chiếu Bảng 2.2 đề cương)
// UMD pattern: hoạt động cả trong trình duyệt (window.AHPCore) lẫn Node
// (module.exports), tránh hard-code hằng số RI hay công thức ở nhiều nơi.
// =====================================================================
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.AHPCore = factory();
  }
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Random Index (Saaty) — HẰNG SỐ DUY NHẤT dùng ở mọi nơi cần RI.
  var RI_TABLE = {
    1: 0, 2: 0, 3: 0.58, 4: 0.9, 5: 1.12,
    6: 1.24, 7: 1.32, 8: 1.41, 9: 1.45, 10: 1.49, 11: 1.51,
  };

  function getRI(n) {
    if (Object.prototype.hasOwnProperty.call(RI_TABLE, n)) return RI_TABLE[n];
    // n ngoài bảng (hiếm khi xảy ra, n rất lớn) -> lấy giá trị lớn nhất đã biết
    return RI_TABLE[11];
  }

  /**
   * Dựng ma trận so sánh cặp đầy đủ n×n từ các giá trị nửa TRÊN đường chéo.
   * getUpperValue(i, j) trả về a_ij (j>i); nửa dưới tự động = 1/a_ij.
   */
  function buildFullMatrix(n, getUpperValue) {
    var m = [];
    for (var i = 0; i < n; i++) {
      m.push(new Array(n).fill(1));
    }
    for (i = 0; i < n; i++) {
      for (var j = i + 1; j < n; j++) {
        var v = getUpperValue(i, j);
        if (!v || v <= 0) v = 1;
        m[i][j] = v;
        m[j][i] = 1 / v;
      }
    }
    return m;
  }

  /**
   * Tính trọng số + CR từ ma trận so sánh cặp vuông n×n (đã đủ 2 nửa).
   * Phương pháp CHUẨN theo đề bài: chuẩn hóa cột -> trung bình hàng.
   * @returns {{weights:number[], lambdaMax:number, ci:number, cr:number}}
   */
  function computeWeights(matrix) {
    var n = matrix.length;
    if (n === 0) return { weights: [], lambdaMax: null, ci: null, cr: null };
    if (n === 1) return { weights: [1], lambdaMax: 1, ci: 0, cr: 0 };

    var i, j;
    // 1. Tổng từng cột
    var colSums = new Array(n).fill(0);
    for (j = 0; j < n; j++) {
      for (i = 0; i < n; i++) colSums[j] += matrix[i][j];
    }

    // 2. Chuẩn hóa cột: ā_ij = a_ij / Σ_i a_ij
    var normalized = matrix.map(function (row) {
      return row.map(function (v, jj) {
        return v / colSums[jj];
      });
    });

    // 3. Trọng số w_i = trung bình cộng hàng i của ma trận chuẩn hóa
    var weights = normalized.map(function (row) {
      return row.reduce(function (s, v) { return s + v; }, 0) / n;
    });

    // 4. λmax = (1/n)·Σ_i (A·w)_i / w_i
    var Aw = matrix.map(function (row) {
      return row.reduce(function (s, v, jj) { return s + v * weights[jj]; }, 0);
    });
    var ratios = Aw.map(function (v, ii) {
      return weights[ii] !== 0 ? v / weights[ii] : 0;
    });
    var lambdaMax = ratios.reduce(function (s, v) { return s + v; }, 0) / n;

    // 5. CI = (λmax − n)/(n − 1); CR = CI/RI (n≤2 -> CR=0 vì RI=0)
    var ci = (lambdaMax - n) / (n - 1);
    var ri = getRI(n);
    var cr = ri === 0 ? 0 : ci / ri;

    return { weights: weights, lambdaMax: lambdaMax, ci: ci, cr: cr };
  }

  /**
   * Gộp NHIỀU ma trận (của nhiều chuyên gia) cho CÙNG một bộ items, bằng
   * trung bình nhân từng ô: a_ij_tổng = (∏_k a_ij^(k))^(1/m).
   * @param {number[][][]} matrices mảng các ma trận n×n cùng kích thước
   * @returns {number[][]} ma trận tổng hợp n×n
   */
  function aggregateMatricesGeometric(matrices) {
    if (!matrices || matrices.length === 0) return [];
    var m = matrices.length;
    var n = matrices[0].length;
    var result = [];
    for (var i = 0; i < n; i++) {
      var row = [];
      for (var j = 0; j < n; j++) {
        var product = 1;
        for (var k = 0; k < m; k++) {
          product *= matrices[k][i][j];
        }
        row.push(Math.pow(product, 1 / m));
      }
      result.push(row);
    }
    return result;
  }

  /**
   * Dựng cây phân cấp AHP ĐỘNG từ danh sách tiêu chí đã được KAMET giữ lại
   * (trang_thai='giu_lai'). KHÔNG hard-code số lượng nhóm/tiêu chí.
   * Xử lý đúng các ca đặc biệt:
   *   - Chỉ còn 1 nhóm  -> bỏ ma trận GROUP, trọng số nhóm đó = 1.
   *   - 1 nhóm chỉ có 1 tiêu chí con -> bỏ ma trận nhóm, trọng số cục bộ = 1.
   * @param {Array<{ma_tieu_chi:string, nhom:string, ten_tieu_chi?:string}>} criteriaGiuLai
   * @returns {{
   *   groups: string[],                 // các nhóm còn tồn tại, theo thứ tự xuất hiện
   *   needsGroupMatrix: boolean,        // true nếu >=2 nhóm
   *   itemsByGroup: Object<string,Array>,// tiêu chí con của từng nhóm
   *   needsLocalMatrix: Object<string,boolean> // true nếu nhóm có >=2 tiêu chí
   * }}
   */
  function buildAhpHierarchy(criteriaGiuLai) {
    var itemsByGroup = {};
    var groupOrder = [];
    (criteriaGiuLai || []).forEach(function (c) {
      if (!itemsByGroup[c.nhom]) {
        itemsByGroup[c.nhom] = [];
        groupOrder.push(c.nhom);
      }
      itemsByGroup[c.nhom].push(c);
    });

    var needsLocalMatrix = {};
    groupOrder.forEach(function (g) {
      needsLocalMatrix[g] = itemsByGroup[g].length >= 2;
    });

    return {
      groups: groupOrder,
      needsGroupMatrix: groupOrder.length >= 2,
      itemsByGroup: itemsByGroup,
      needsLocalMatrix: needsLocalMatrix,
    };
  }

  /**
   * Tính TRỌNG SỐ TOÀN CỤC = trọng số nhóm × trọng số cục bộ, đảm bảo
   * tổng = 1 (sai số < 0.001). Xử lý đúng ca đặc biệt (1 nhóm / 1 tiêu chí
   * trong nhóm -> hệ số tương ứng = 1).
   * @param {{groups:string[], itemsByGroup:Object}} hierarchy từ buildAhpHierarchy
   * @param {Object<string,number>} groupWeights {nhom: w_nhom} (rỗng nếu 1 nhóm)
   * @param {Object<string, number[]>} localWeightsByGroup {nhom: [w_cuc_bo,...] theo đúng thứ tự itemsByGroup[nhom]}
   * @returns {Array<{ma_tieu_chi, nhom, w_nhom, w_cuc_bo, w_toan_cuc}>}
   */
  function computeGlobalWeights(hierarchy, groupWeights, localWeightsByGroup) {
    var out = [];
    var singleGroup = hierarchy.groups.length === 1;

    hierarchy.groups.forEach(function (g) {
      var wGroup = singleGroup ? 1 : (groupWeights[g] !== undefined ? groupWeights[g] : 0);
      var items = hierarchy.itemsByGroup[g];
      var singleItem = items.length === 1;
      var localWeights = singleItem ? [1] : (localWeightsByGroup[g] || []);

      items.forEach(function (item, idx) {
        var wLocal = singleItem ? 1 : (localWeights[idx] !== undefined ? localWeights[idx] : 0);
        out.push({
          ma_tieu_chi: item.ma_tieu_chi,
          nhom: g,
          w_nhom: wGroup,
          w_cuc_bo: wLocal,
          w_toan_cuc: wGroup * wLocal,
        });
      });
    });

    return out;
  }

  /**
   * Danh sách lựa chọn thang đo Saaty 1-9 dùng chung cho UI (radio/slider),
   * tránh lặp lại chuỗi mô tả ở nhiều nơi.
   */
  function saatyOptions() {
    return [
      { value: 1, label: '1 - Quan trọng ngang nhau' },
      { value: 2, label: '2 - Trung gian (1-3)' },
      { value: 3, label: '3 - Quan trọng hơn một chút' },
      { value: 4, label: '4 - Trung gian (3-5)' },
      { value: 5, label: '5 - Quan trọng hơn nhiều' },
      { value: 6, label: '6 - Trung gian (5-7)' },
      { value: 7, label: '7 - Rất quan trọng hơn' },
      { value: 8, label: '8 - Trung gian (7-9)' },
      { value: 9, label: '9 - Vô cùng quan trọng hơn' },
    ];
  }

  // ---------- DELPHI: quy tắc quyết định tiêu chí (SPEC-018, đề cương Bảng 1.3 và mục 2.4.2) ----------
  // Nơi DUY NHẤT đặt các ngưỡng này. Mức 8 chuyên gia do nhóm nghiên cứu đề xuất.
  var NGUONG = {
    mqi: 3.5, qqi: 0.5, vqi: 15, icvi: 0.78, scviAve: 0.9, khaThi: 3.5, chuaCoDL: 0.5,
    doiManh: 2, soRoiXa: 2, toiThieuTraLoi: 6, toiThieuChuyenGiaAhp: 8, cr: 0.1,
  };

  // Đề cương mục 2.5.1: tiêu chí vẫn hỏi chuyên gia nhưng luôn vào dự trữ trong kỳ này, dù kết quả đồng thuận thế nào.
  var DU_TRU_KY_NAY = { KN09: 'Dự trữ trong kỳ này: chưa có dữ liệu ngoại kiểm đủ hai mùa để mã hóa' };

  /** Phân vị nội suy tuyến tính (Excel QUARTILE.INC / numpy 'linear'); mảng đã sắp xếp, p trong [0,1]. */
  function percentileLinear(sortedArr, p) {
    var n = sortedArr.length;
    if (n === 0) return null;
    var idx = p * (n - 1), lo = Math.floor(idx), hi = Math.ceil(idx);
    return sortedArr[lo] + (sortedArr[hi] - sortedArr[lo]) * (idx - lo);
  }
  function mean(a) { return a.length ? a.reduce(function (s, v) { return s + v; }, 0) / a.length : null; }

  /**
   * Bảng 1.3 (phương diện "cần thiết"). Vòng 1 (vqi = null) chỉ để phản hồi nên LUÔN trả 'vong_sau'.
   * soRoiXa: số chuyên gia đổi từ 2 mức trở lên VÀ rời xa trung vị vòng 2 (SPEC-036; hội tụ về phía nhóm không bị tính).
   */
  function kametDecision(mqi, qqi, vqi, soRoiXa) {
    if (mqi === null || qqi === null || vqi === null || vqi === undefined) return 'vong_sau';
    if (qqi > NGUONG.qqi) return 'khong_dong_thuan';
    if (mqi < NGUONG.mqi) return 'loai';
    if (vqi < NGUONG.vqi) return 'giu_lai';
    return soRoiXa < NGUONG.soRoiXa ? 'giu_lai' : 'khong_dong_thuan';
  }

  /** I-CVI: tỷ lệ chuyên gia chấm mức 4-5 ở phương diện "phù hợp"; null khi dưới 6 câu trả lời. */
  function icvi(diem) {
    if (diem.length < NGUONG.toiThieuTraLoi) return null;
    return diem.filter(function (v) { return v >= 4; }).length / diem.length;
  }

  /** Kết luận cuối sau vòng 2: {ket_luan, ly_do}. */
  function quyetDinhTieuChi(x) {
    if (x.kamet === 'vong_sau' && !(x.vong >= 2 && x.n < NGUONG.toiThieuTraLoi)) return { ket_luan: 'vong_sau', ly_do: null };
    if (x.n < NGUONG.toiThieuTraLoi || x.icvi === null) return { ket_luan: 'du_tru', ly_do: 'Dưới 6 câu trả lời hợp lệ ở vòng 2' };
    if (x.kamet !== 'giu_lai') return { ket_luan: x.kamet, ly_do: x.kamet === 'khong_dong_thuan' && x.qqi <= NGUONG.qqi ? 'Chưa ổn định: Vqi ≥ 15% và có từ 2 chuyên gia đổi từ 2 mức trở lên, rời xa trung vị' : null };
    if (Math.round(x.icvi * 100) / 100 < NGUONG.icvi) return { ket_luan: 'loai', ly_do: 'I-CVI dưới 0,78' };
    if (x.mqiKhaThi === null || x.mqiKhaThi < NGUONG.khaThi) return { ket_luan: 'du_tru', ly_do: 'Trung bình "khả thi" dưới 3,5' };
    if (x.tyLeChuaCoDL === null || x.tyLeChuaCoDL > NGUONG.chuaCoDL) return { ket_luan: 'du_tru', ly_do: 'Trên 50% chuyên gia chọn "Chưa có dữ liệu"' };
    return { ket_luan: 'giu_lai', ly_do: null };
  }

  /**
   * Phân tích Delphi cho mọi tiêu chí từ phiếu thô (dùng vòng mới nhất của từng tiêu chí).
   * @param {Array} criteria  dòng delphi_criteria
   * @param {Array} responses dòng delphi_responses (kha_nang_do: 3 = có sẵn, 2 = thu thập được trong kỳ, 1 = chưa có)
   */
  function phanTichDelphi(criteria, responses) {
    var co = function (v) { return v !== null && v !== undefined; };
    return criteria.map(function (c) {
      var rows = responses.filter(function (r) { return r.ma_tieu_chi === c.ma_tieu_chi && co(r.can_thiet); });
      var vong = rows.reduce(function (m, r) { return Math.max(m, r.vong); }, 0);
      var cuoi = rows.filter(function (r) { return r.vong === vong; });
      var cot = function (k) { return cuoi.map(function (r) { return r[k]; }).filter(co); };
      var ct = cot('can_thiet').sort(function (a, b) { return a - b; });
      var q1 = percentileLinear(ct, 0.25), q3 = percentileLinear(ct, 0.75);
      var out = {
        ma_tieu_chi: c.ma_tieu_chi, ten_tieu_chi: c.ten_tieu_chi, nhom: c.nhom, trang_thai_hien_tai: c.trang_thai,
        vong_dung: vong || null, n_chuyen_gia: cuoi.length,
        mdqi: percentileLinear(ct, 0.5), mqi: mean(ct), qqi: ct.length ? (q3 - q1) / 2 : null,
        vqi: null, doi_toi_da: null, so_roi_xa: null, icvi: icvi(cot('phu_hop')), mqi_kha_thi: mean(cot('kha_thi')), ty_le_chua_co_dl: null, canh_bao: null,
      };
      var kn = cot('kha_nang_do');
      if (kn.length) out.ty_le_chua_co_dl = kn.filter(function (v) { return v === 1; }).length / kn.length;
      if (vong >= 2) {
        var v1 = {}, doi = [];
        rows.forEach(function (r) { if (r.vong === 1) v1[r.ma_chuyen_gia] = r.can_thiet; });
        cuoi.forEach(function (r) { if (r.ma_chuyen_gia in v1) doi.push(Math.abs(r.can_thiet - v1[r.ma_chuyen_gia])); });
        if (doi.length) {
          out.vqi = (doi.filter(function (d) { return d > 0; }).length / doi.length) * 100;
          out.doi_toi_da = Math.max.apply(null, doi);
          out.so_roi_xa = cuoi.filter(function (r) {
            var c1 = v1[r.ma_chuyen_gia], c2 = r.can_thiet;
            return r.ma_chuyen_gia in v1 && Math.abs(c2 - c1) >= NGUONG.doiManh && Math.abs(c2 - out.mdqi) > Math.abs(c1 - out.mdqi);
          }).length;
        }
      }
      var kq = quyetDinhTieuChi({ kamet: kametDecision(out.mqi, out.qqi, out.vqi, out.so_roi_xa), n: ct.length, vong: vong, qqi: out.qqi,
        icvi: out.icvi, mqiKhaThi: out.mqi_kha_thi, tyLeChuaCoDL: out.ty_le_chua_co_dl });
      if (vong >= 2 && DU_TRU_KY_NAY[c.ma_tieu_chi]) kq = { ket_luan: 'du_tru', ly_do: DU_TRU_KY_NAY[c.ma_tieu_chi] };
      out.de_xuat = kq.ket_luan;
      out.canh_bao = !vong ? 'Chưa có dữ liệu Delphi cho tiêu chí này'
        : vong < 2 ? 'Mới có vòng 1: chỉ để phản hồi, mọi tiêu chí sang vòng 2'
        : out.vqi === null && !DU_TRU_KY_NAY[c.ma_tieu_chi] ? 'Có vòng 2 nhưng không ghép được chuyên gia giữa 2 vòng (kiểm tra mã chuyên gia) -> chưa tính được Vqi'
        : kq.ly_do;
      return out;
    });
  }

  /** S-CVI/Ave: trung bình I-CVI của các tiêu chí được giữ; null nếu chưa có. */
  function scviAve(ds) {
    return mean(ds.filter(function (r) { return r.de_xuat === 'giu_lai'; }).map(function (r) { return r.icvi; }));
  }

  // ---------- AHP: tổng hợp nhiều chuyên gia ----------
  /** Ma trận của bài nộp xếp lại theo thứ tự codes; null nếu tập tiêu chí khác. */
  function xepLaiMaTran(sub, codes) {
    var have = (sub.items || []).map(function (it) { return it.ma_tieu_chi; });
    var pos = codes.map(function (c) { return have.indexOf(c); });
    if (have.length !== codes.length || pos.indexOf(-1) >= 0) return null;
    return pos.map(function (i) { return pos.map(function (j) { return Number(sub.matrix[i][j]); }); });
  }

  /** Hội đồng AHP: mã chuyên gia đã trả lời CẢ HAI vòng Delphi (SPEC-036). */
  function hoiDongAhp(responses) {
    var co = function (v) { return new Set(responses.filter(function (r) { return r.vong === v; }).map(function (r) { return r.ma_chuyen_gia; })); }, v2 = co(2);
    return Array.from(co(1)).filter(function (e) { return v2.has(e); }).sort();
  }
  /** Mỗi chuyên gia, mỗi ma trận chỉ lấy lần nộp cuối (lần 2 là bản đã xem lại). */
  function lanNopCuoi(submissions) {
    var o = {};
    submissions.forEach(function (s) { var k = s.ma_chuyen_gia + '|' + s.ma_tran_key; if (!o[k] || (s.lan_nop || 1) > (o[k].lan_nop || 1)) o[k] = s; });
    return Object.keys(o).map(function (k) { return o[k]; });
  }
  /** Cặp lệch nhiều nhất so với trọng số suy ra từ cả ma trận: |ln(a_ij * w_j / w_i)| lớn nhất. Trả [i, j]. */
  function capMauThuanNhat(matrix, weights) {
    var lon = -1, cap = null;
    matrix.forEach(function (h, i) { for (var j = i + 1; j < h.length; j++) { var l = Math.abs(Math.log(h[j] * weights[j] / weights[i])); if (l > lon + 1e-12) { lon = l; cap = [i, j]; } } });
    return cap;
  }

  /**
   * Độ nhạy (xii) của đề cương: tính lại trọng số khi bỏ chuyên gia thuộc đơn vị cấp nước, cùng danh sách tiêu chí.
   * ly_do khác null nghĩa là không có phương án này (chưa ghi đủ nhóm thì không suy ra được; không có ai thuộc nhóm thì trùng kết quả chính).
   */
  function boNhomCapNuoc(hierarchy, submissions, hoiDong, experts) {
    var nhom = {}; experts.forEach(function (e) { nhom[e.ma_chuyen_gia] = e.nhom_chuyen_gia; });
    var hl = tongHopAhp(hierarchy, submissions, hoiDong).hop_le, chua = hl.filter(function (m) { return !nhom[m]; }).length, cn = hl.filter(function (m) { return nhom[m] === 'cap_nuoc'; }).length;
    return {
      chua_ghi: chua, kq: chua ? null : tongHopAhp(hierarchy, submissions, hoiDong.filter(function (m) { return nhom[m] !== 'cap_nuoc'; })),
      ly_do: !hl.length ? 'chưa có chuyên gia AHP hợp lệ' : chua ? 'còn ' + chua + ' chuyên gia chưa ghi nhóm' : !cn ? 'không có chuyên gia nào thuộc đơn vị cấp nước' : cn === hl.length ? 'mọi chuyên gia hợp lệ đều thuộc đơn vị cấp nước' : null,
    };
  }

  /**
   * Gộp trung bình nhân -> trọng số toàn cục. CHỈ dùng chuyên gia hợp lệ: đủ MỌI ma trận bắt buộc, đúng bộ tiêu chí
   * hiện tại, lần nộp cuối của từng ma trận CR <= 0,10, và thuộc hoiDong (hoiDongAhp). Dưới 8 chuyên gia hợp lệ thì so_bo = true.
   * phai_xem_lai: chuyên gia trong hội đồng có ma trận nộp lần 1 CR > 0,10 (đề cương yêu cầu báo cáo số này).
   */
  function tongHopAhp(hierarchy, submissions, hoiDong) {
    var lan1 = submissions.filter(function (s) { return (s.lan_nop || 1) === 1; });
    submissions = lanNopCuoi(submissions);
    var can = {}, matrixResults = {}, warnings = [], groupWeights = {}, local = {};
    if (hierarchy.needsGroupMatrix) can.GROUP = hierarchy.groups.slice();
    hierarchy.groups.forEach(function (g) {
      if (hierarchy.needsLocalMatrix[g]) can[g] = hierarchy.itemsByGroup[g].map(function (it) { return it.ma_tieu_chi; });
    });
    var keys = Object.keys(can), theoCG = {};
    submissions.forEach(function (s) {
      if (!can[s.ma_tran_key]) return;
      var m = xepLaiMaTran(s, can[s.ma_tran_key]);
      if (m && computeWeights(m).cr <= NGUONG.cr + 1e-9) (theoCG[s.ma_chuyen_gia] = theoCG[s.ma_chuyen_gia] || {})[s.ma_tran_key] = m;
    });
    var hopLe = Object.keys(theoCG).filter(function (e) { return hoiDong.indexOf(e) >= 0 && keys.every(function (k) { return theoCG[e][k]; }); }).sort();
    var daNop = {}; submissions.forEach(function (s) { daNop[s.ma_chuyen_gia] = 1; });
    var boQua = Object.keys(daNop).filter(function (e) { return hopLe.indexOf(e) < 0; }).sort();
    var xemLai = Array.from(new Set(lan1.filter(function (s) {
      var m = hoiDong.indexOf(s.ma_chuyen_gia) >= 0 && can[s.ma_tran_key] && xepLaiMaTran(s, can[s.ma_tran_key]);
      return m && computeWeights(m).cr > NGUONG.cr + 1e-9;
    }).map(function (s) { return s.ma_chuyen_gia; }))).sort();
    if (boQua.length) warnings.push('Không tính ' + boQua.join(', ') + ': chưa trả lời đủ hai vòng Delphi, thiếu ma trận, khác bộ tiêu chí hiện tại hoặc CR > 0,10.');
    if (keys.length && !hopLe.length) warnings.push('Chưa có chuyên gia nào nộp đủ ma trận hợp lệ.');
    if (hopLe.length) keys.forEach(function (k) {
      var m = aggregateMatricesGeometric(hopLe.map(function (e) { return theoCG[e][k]; })), r = computeWeights(m);
      matrixResults[k] = { nExperts: hopLe.length, codes: can[k], matrix: m, weights: r.weights, lambdaMax: r.lambdaMax, ci: r.ci, cr: r.cr };
      if (k === 'GROUP') can.GROUP.forEach(function (g, i) { groupWeights[g] = r.weights[i]; });
      else local[k] = r.weights;
    });
    var soBo = keys.length > 0 && hopLe.length < NGUONG.toiThieuChuyenGiaAhp;
    if (soBo && hopLe.length) warnings.push('Kết quả SƠ BỘ: ' + hopLe.length + ' chuyên gia hợp lệ, cần ít nhất ' + NGUONG.toiThieuChuyenGiaAhp + '.');
    var gw = computeGlobalWeights(hierarchy, groupWeights, local);
    return { hierarchy: hierarchy, matrixResults: matrixResults, globalWeights: gw, hop_le: hopLe, phai_xem_lai: xemLai, so_bo: soBo, warnings: warnings,
      sumGlobal: gw.reduce(function (s, r) { return s + r.w_toan_cuc; }, 0) };
  }

  /** Gói đối chiếu hai người: dữ liệu thô (chỉ mã chuyên gia) + kết quả của công cụ này. */
  function goiDoiChieu(criteria, responses, submissions, luc) {
    var kamet = phanTichDelphi(criteria, responses);
    var giu = criteria.filter(function (c) { return c.trang_thai === 'giu_lai'; });
    var ahp = submissions.length && giu.length ? tongHopAhp(buildAhpHierarchy(giu), submissions, hoiDongAhp(responses)) : null;
    return { xuat_luc: luc, du_lieu: { criteria: criteria, responses: responses, submissions: submissions },
      ket_qua: { kamet: kamet, scvi_ave: scviAve(kamet), ahp: ahp && { hop_le: ahp.hop_le, matrixResults: ahp.matrixResults, globalWeights: ahp.globalWeights } } };
  }

  /** SPEC-028: vì sao bảng trọng số đang lưu chưa phải kết quả chính thức; mảng rỗng = chính thức. maGiu, maTrongSo: mã tiêu chí. */
  function lyDoTrongSoTam(maGiu, maTrongSo, soHopLe, soBo) {
    var ly = [], chuoi = function (a) { return a.slice().sort().join(','); };
    if (!maGiu.length) ly.push('chưa có tiêu chí nào được giữ lại sau Delphi');
    else if (chuoi(maGiu) !== chuoi(maTrongSo)) ly.push('tiêu chí trong bảng khác danh sách tiêu chí được giữ lại');
    if (!soHopLe) ly.push('chưa có chuyên gia AHP hợp lệ');
    else if (soBo) ly.push('mới có ' + soHopLe + ' chuyên gia AHP hợp lệ, kết quả còn là sơ bộ');
    return ly;
  }

  return {
    lyDoTrongSoTam: lyDoTrongSoTam,
    xepLaiMaTran: xepLaiMaTran,
    hoiDongAhp: hoiDongAhp,
    lanNopCuoi: lanNopCuoi,
    capMauThuanNhat: capMauThuanNhat,
    goiDoiChieu: goiDoiChieu,
    NGUONG: NGUONG,
    percentileLinear: percentileLinear,
    kametDecision: kametDecision,
    icvi: icvi,
    quyetDinhTieuChi: quyetDinhTieuChi,
    phanTichDelphi: phanTichDelphi,
    scviAve: scviAve,
    tongHopAhp: tongHopAhp,
    boNhomCapNuoc: boNhomCapNuoc,
    RI_TABLE: RI_TABLE,
    getRI: getRI,
    buildFullMatrix: buildFullMatrix,
    computeWeights: computeWeights,
    aggregateMatricesGeometric: aggregateMatricesGeometric,
    buildAhpHierarchy: buildAhpHierarchy,
    computeGlobalWeights: computeGlobalWeights,
    saatyOptions: saatyOptions,
  };
});

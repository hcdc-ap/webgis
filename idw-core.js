/**
 * IDW (Inverse Distance Weighting) cho dò "vùng mù giám sát" - thuần tính toán, không phụ thuộc DOM/Supabase.
 * Đề cương: nội suy IDW giữ vai trò PHỤ TRỢ để phát hiện vùng mù; KHÔNG đi vào điểm R của từng điểm.
 *
 * Với mỗi ô lưới (cell) tại vị trí s0:
 *   R̂(s0) = Σ wᵢ·Rᵢ / Σ wᵢ ,  wᵢ = 1 / dᵢ^p   (k điểm giám sát gần nhất, p = lũy thừa, mặc định 2)
 *   d1(s0) = khoảng cách tới điểm giám sát GẦN NHẤT (m) = độ "mù" (xa điểm lấy mẫu → ước lượng kém tin cậy)
 *   ô "mù" khi d1 > D ; ô "mù ưu tiên" khi mù VÀ R̂ ≥ ngưỡng (mặc định Q3 của R các điểm) VÀ có dân cư (nếu có mặt nạ).
 * Kiểm chứng nội suy: leave-one-out (bỏ từng điểm, dự đoán từ các điểm còn lại) → RMSE/MAE so với dự đoán bằng trung bình.
 * Khoảng cách: xấp xỉ equirectangular (sai số < 0,1% ở quy mô vài chục km tại vĩ độ ~10–11°).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.IdwCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var R_EARTH = 6371008.8, RAD = Math.PI / 180;

  function distM(lat1, lng1, lat2, lng2) {
    var x = (lng2 - lng1) * RAD * Math.cos(((lat1 + lat2) / 2) * RAD), y = (lat2 - lat1) * RAD;
    return R_EARTH * Math.sqrt(x * x + y * y);
  }

  /** k điểm gần nhất (đã sắp theo khoảng cách tăng dần). skip = chỉ số bị loại (cho leave-one-out). */
  function nearest(points, lat, lng, k, skip) {
    var best = []; // [{d, i}] tăng dần, tối đa k phần tử
    for (var i = 0; i < points.length; i++) {
      if (i === skip) continue;
      var d = distM(lat, lng, points[i].lat, points[i].lng);
      if (best.length < k || d < best[best.length - 1].d) {
        var j = best.length - 1; best.push({ d: d, i: i });
        while (j >= 0 && best[j].d > d) { best[j + 1] = best[j]; j--; }
        best[j + 1] = { d: d, i: i };
        if (best.length > k) best.pop();
      }
    }
    return best;
  }

  /** Ước lượng IDW tại 1 vị trí. Trả {est, d1}. est=null nếu không có điểm nào. */
  function idwAt(points, lat, lng, opt, skip) {
    var p = opt.power, nn = nearest(points, lat, lng, opt.k, skip);
    if (!nn.length) return { est: null, d1: null };
    if (nn[0].d < 1e-6) return { est: points[nn[0].i].v, d1: 0 }; // trùng đúng vị trí điểm
    var sw = 0, sv = 0;
    nn.forEach(function (x) { var w = 1 / Math.pow(x.d, p); sw += w; sv += w * points[x.i].v; });
    return { est: sv / sw, d1: nn[0].d };
  }

  function quantile(arr, q) {
    var a = arr.filter(function (x) { return x !== null && x !== undefined && isFinite(x); }).sort(function (x, y) { return x - y; });
    if (!a.length) return null;
    var pos = (a.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos);
    return a[lo] + (a[hi] - a[lo]) * (pos - lo);
  }

  /** Leave-one-out: RMSE/MAE của IDW và của dự đoán nền (trung bình các điểm còn lại). skillScore = 1 − RMSE_idw/RMSE_nền (>0: IDW tốt hơn nền). */
  function looCV(points, opt) {
    var n = points.length, se = 0, ae = 0, seB = 0, sum = 0;
    points.forEach(function (p) { sum += p.v; });
    for (var i = 0; i < n; i++) {
      var r = idwAt(points, points[i].lat, points[i].lng, opt, i);
      var e = r.est - points[i].v, base = (sum - points[i].v) / (n - 1) - points[i].v;
      se += e * e; ae += Math.abs(e); seB += base * base;
    }
    var rmse = Math.sqrt(se / n), rmseB = Math.sqrt(seB / n);
    return { n: n, rmse: rmse, mae: ae / n, rmseBaseline: rmseB, skillScore: rmseB > 0 ? 1 - rmse / rmseB : null };
  }

  /** Phân bố khoảng cách tới điểm gần nhất khác (m) của các điểm giám sát: gợi ý chọn D. */
  function nnDistanceQuantiles(points, qs) {
    var d = points.map(function (p, i) { var nn = nearest(points, p.lat, p.lng, 1, i); return nn.length ? nn[0].d : null; });
    return qs.map(function (q) { return quantile(d, q); });
  }

  /** Lưới ô vuông cạnh cellM (m) phủ bbox {minLat,maxLat,minLng,maxLng}; trả mảng {lat,lng} là tâm ô. */
  function makeGrid(bbox, cellM) {
    var midLat = (bbox.minLat + bbox.maxLat) / 2, dLat = cellM / (R_EARTH * RAD), dLng = cellM / (R_EARTH * RAD * Math.cos(midLat * RAD));
    var cells = [];
    for (var la = bbox.minLat + dLat / 2; la < bbox.maxLat; la += dLat)
      for (var ln = bbox.minLng + dLng / 2; ln < bbox.maxLng; ln += dLng) cells.push({ lat: la, lng: ln });
    return { cells: cells, dLat: dLat, dLng: dLng };
  }

  /**
   * Phân tích vùng mù.
   * points: [{lat,lng,v}] (v = điểm R); cells: [{lat,lng,density?}] (density = mật độ dân cư người/km², tùy chọn)
   * opt: {power=2, k=12, blindDistM=1000, priorityQ=0.75, minDensity=0}
   */
  function analyze(points, cells, opt) {
    opt = Object.assign({ power: 2, k: 12, blindDistM: 1000, priorityQ: 0.75, minDensity: 0 }, opt || {});
    var thr = quantile(points.map(function (p) { return p.v; }), opt.priorityQ);
    var out = cells.map(function (c) {
      var r = idwAt(points, c.lat, c.lng, opt, -1);
      var populated = opt.minDensity <= 0 || (c.density !== undefined && c.density !== null && c.density >= opt.minDensity); // thiếu mật độ + đang bật mặt nạ => không tính là có dân cư
      var blind = r.d1 !== null && r.d1 > opt.blindDistM && populated;
      return { lat: c.lat, lng: c.lng, est: r.est, d1: r.d1, density: c.density === undefined ? null : c.density,
        blind: blind, priority: blind && r.est !== null && r.est >= thr };
    });
    return {
      options: opt, rThreshold: thr, cells: out,
      nBlind: out.filter(function (c) { return c.blind; }).length,
      nPriority: out.filter(function (c) { return c.priority; }).length,
      nCells: out.length,
    };
  }

  /**
   * SPEC-036 (5.3), đề cương mục 2.5.3: vùng mù của vùng thử nghiệm. Ô là vùng mù khi có dân cư và cách điểm giám sát gần nhất quá D.
   * points: mọi điểm giám sát [{lat,lng,v|null,trong}] (v = R_NC, trong = thuộc vùng thử nghiệm); cells: ô trong vùng [{lat,lng,density}].
   * D = phân vị 90 (độ nhạy 75, 95) của khoảng cách tới điểm gần nhất, giữa các điểm trong vùng. Khoảng cách của ô xét cả điểm ngoài vùng,
   * nếu không thì ô sát ranh bị báo mù oan. Nội suy chỉ dùng để xếp thứ tự khi giảm RMSE ít nhất 10%; nếu không thì xếp theo khoảng cách rồi mật độ dân cư.
   */
  function vungMu(points, cells) {
    var opt = { power: 2, k: 12 }, trong = points.filter(function (p) { return p.trong; }), co = trong.filter(function (p) { return p.v !== null && p.v !== undefined; });
    if (trong.length < 2) return { loi: 'vùng thử nghiệm có dưới 2 điểm giám sát' };
    var D = nnDistanceQuantiles(trong, [0.75, 0.9, 0.95]), cv = co.length > 2 ? looCV(co, opt) : null, tin = !!cv && cv.skillScore !== null && cv.skillScore >= 0.1 - 1e-12;
    var out = cells.map(function (c) {
      var d1 = nearest(points, c.lat, c.lng, 1, -1)[0].d, dan = c.density > 0;
      return { lat: c.lat, lng: c.lng, density: c.density === undefined ? null : c.density, d1: d1, est: tin ? idwAt(co, c.lat, c.lng, opt, -1).est : null, mu75: dan && d1 > D[0], blind: dan && d1 > D[1], mu95: dan && d1 > D[2], priority: false };
    });
    var xep = out.filter(function (c) { return c.blind; }).sort(function (a, b) { return (tin ? b.est - a.est : 0) || b.d1 - a.d1 || b.density - a.density; });
    var dem = function (k) { return out.filter(function (c) { return c[k]; }).length; };
    return { options: opt, D: D, cv: cv, tin: tin, cells: out, xep: xep, n_diem: trong.length, n_co_gia_tri: co.length, n75: dem('mu75'), n90: xep.length, n95: dem('mu95'), nCells: out.length };
  }

  return { vungMu: vungMu, distM: distM, nearest: nearest, idwAt: idwAt, quantile: quantile, looCV: looCV, nnDistanceQuantiles: nnDistanceQuantiles, makeGrid: makeGrid, analyze: analyze };
});

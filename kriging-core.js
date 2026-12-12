/**
 * Kriging thường (ordinary kriging) cho dò "vùng mù giám sát" - thuần tính toán, không phụ thuộc DOM/Supabase.
 * Bổ sung cho idw-core.js (đề cương: nội suy IDW/Kriging giữ vai trò PHỤ TRỢ; không tham gia điểm R).
 *
 * Quy trình:
 *  1) gộp điểm trùng vị trí (làm tròn 1e-5° ≈ 1 m, lấy trung bình R) để ma trận kriging không suy biến;
 *  2) tính semivariogram thực nghiệm γ(h) = ½·E[(Z(s)−Z(s+h))²] theo các lớp khoảng cách;
 *  3) khớp mô hình (cầu | mũ) γ(h) = c0 + c·f(h/a) (h>0), γ(0)=0 bằng bình phương tối thiểu có trọng số theo số cặp;
 *  4) kriging thường cục bộ (k điểm gần nhất): giải hệ [Γ 1; 1ᵀ 0][λ; μ] = [γ0; 1]  →  Ẑ = Σλᵢ Zᵢ ,  σ²_K = Σλᵢγ0ᵢ + μ.
 * Phương sai kriging σ²_K là SAI SỐ DỰ BÁO: ô có σ²_K/(c0+c) lớn là nơi dữ liệu xung quanh không đủ để suy ra R → "vùng mù".
 * Khoảng cách: xấp xỉ equirectangular quanh vĩ độ trung bình (sai số < 0,1% ở quy mô vài chục km).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.KrigingCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var R_EARTH = 6371008.8, RAD = Math.PI / 180;

  function makeProjector(lat0) {
    var cx = R_EARTH * RAD * Math.cos(lat0 * RAD), cy = R_EARTH * RAD;
    return { x: function (lng) { return lng * cx; }, y: function (lat) { return lat * cy; } };
  }
  function dist(a, b) { var dx = a.x - b.x, dy = a.y - b.y; return Math.sqrt(dx * dx + dy * dy); }

  /** Gộp điểm trùng vị trí (≈1 m) bằng trung bình; trả điểm đã chiếu {x,y,v,lat,lng,n}. */
  function prepare(points) {
    var lat0 = points.reduce(function (s, p) { return s + p.lat; }, 0) / points.length, pr = makeProjector(lat0), g = {};
    points.forEach(function (p) {
      var key = Math.round(p.lat * 1e5) + '_' + Math.round(p.lng * 1e5), e = g[key];
      if (!e) g[key] = { lat: p.lat, lng: p.lng, sum: p.v, n: 1 }; else { e.sum += p.v; e.n++; }
    });
    var pts = Object.keys(g).map(function (k) { var e = g[k]; return { lat: e.lat, lng: e.lng, x: pr.x(e.lng), y: pr.y(e.lat), v: e.sum / e.n, n: e.n }; });
    return { pts: pts, lat0: lat0, proj: pr };
  }

  /** Semivariogram thực nghiệm. Giới hạn 2500 điểm (lấy mẫu đều) để O(n²) vẫn nhanh. */
  function empiricalVariogram(pts, opt) {
    opt = Object.assign({ nBins: 15, maxDist: null }, opt || {});
    var P = pts; if (P.length > 2500) { var step = P.length / 2500; P = []; for (var i = 0; i < 2500; i++) P.push(pts[Math.floor(i * step)]); }
    var xs = P.map(function (p) { return p.x; }), ys = P.map(function (p) { return p.y; });
    var ext = Math.hypot(Math.max.apply(null, xs) - Math.min.apply(null, xs), Math.max.apply(null, ys) - Math.min.apply(null, ys));
    var maxD = opt.maxDist || Math.min(30000, ext / 3), w = maxD / opt.nBins;
    var sum = new Array(opt.nBins).fill(0), hs = new Array(opt.nBins).fill(0), cnt = new Array(opt.nBins).fill(0);
    for (var a = 0; a < P.length; a++) for (var b = a + 1; b < P.length; b++) {
      var h = dist(P[a], P[b]); if (h >= maxD || h <= 0) continue;
      var k = Math.floor(h / w), d = P[a].v - P[b].v; sum[k] += 0.5 * d * d; hs[k] += h; cnt[k]++;
    }
    var bins = []; for (var j = 0; j < opt.nBins; j++) if (cnt[j] >= 30) bins.push({ h: hs[j] / cnt[j], gamma: sum[j] / cnt[j], n: cnt[j] });
    return { bins: bins, maxDist: maxD };
  }

  function shape(type, r) { // r = h/a
    if (r >= 1 && type === 'spherical') return 1;
    return type === 'spherical' ? 1.5 * r - 0.5 * r * r * r : 1 - Math.exp(-3 * r);
  }
  /** γ(h) của mô hình đã khớp. γ(0) = 0 (nugget chỉ áp dụng cho h > 0). */
  function gammaModel(m, h) { return h <= 0 ? 0 : m.nugget + m.psill * shape(m.type, h / m.range); }

  /** Khớp (nugget, psill, range) cho từng mô hình, chọn SSE có trọng số nhỏ nhất. */
  function fitModel(bins, types) {
    types = types || ['spherical', 'exponential'];
    if (bins.length < 4) return null;
    var hmax = bins[bins.length - 1].h, best = null;
    types.forEach(function (type) {
      for (var i = 1; i <= 40; i++) {
        var a = hmax * (0.1 + 0.05 * i); // range thử từ 0,15·hmax đến 2,1·hmax
        // γ = c0 + c·f : hồi quy tuyến tính có trọng số n theo (1, f)
        var S = [[0, 0], [0, 0]], T = [0, 0];
        bins.forEach(function (b) { var f = shape(type, b.h / a), x = [1, f]; for (var r = 0; r < 2; r++) { T[r] += b.n * x[r] * b.gamma; for (var c = 0; c < 2; c++) S[r][c] += b.n * x[r] * x[c]; } });
        var det = S[0][0] * S[1][1] - S[0][1] * S[1][0]; if (Math.abs(det) < 1e-12) continue;
        var c0 = (T[0] * S[1][1] - T[1] * S[0][1]) / det, c = (S[0][0] * T[1] - S[1][0] * T[0]) / det;
        if (c0 < 0) { c0 = 0; var sf = 0, sg = 0; bins.forEach(function (b) { var f = shape(type, b.h / a); sf += b.n * f * f; sg += b.n * f * b.gamma; }); c = sf > 0 ? sg / sf : 0; }
        if (c <= 0) continue;
        var sse = 0; bins.forEach(function (b) { var e = c0 + c * shape(type, b.h / a) - b.gamma; sse += b.n * e * e; });
        if (!best || sse < best.sse) best = { type: type, nugget: c0, psill: c, range: a, sse: sse };
      }
    });
    return best;
  }

  /** Giải A·x = b (Gauss, chọn trụ từng phần). Trả null nếu suy biến. A, b bị sửa tại chỗ. */
  function solve(A, b) {
    var n = b.length;
    for (var i = 0; i < n; i++) {
      var p = i; for (var r = i + 1; r < n; r++) if (Math.abs(A[r][i]) > Math.abs(A[p][i])) p = r;
      if (Math.abs(A[p][i]) < 1e-12) return null;
      var t = A[i]; A[i] = A[p]; A[p] = t; var tb = b[i]; b[i] = b[p]; b[p] = tb;
      for (var r2 = i + 1; r2 < n; r2++) { var f = A[r2][i] / A[i][i]; if (f === 0) continue; for (var c = i; c < n; c++) A[r2][c] -= f * A[i][c]; b[r2] -= f * b[i]; }
    }
    var x = new Array(n); for (var i2 = n - 1; i2 >= 0; i2--) { var s = b[i2]; for (var c2 = i2 + 1; c2 < n; c2++) s -= A[i2][c2] * x[c2]; x[i2] = s / A[i2][i2]; }
    return x;
  }

  function knn(pts, q, k, skip) {
    var best = [];
    for (var i = 0; i < pts.length; i++) {
      if (i === skip) continue; var d = dist(pts[i], q);
      if (best.length < k || d < best[best.length - 1].d) {
        var j = best.length - 1; best.push({ d: d, i: i }); while (j >= 0 && best[j].d > d) { best[j + 1] = best[j]; j--; } best[j + 1] = { d: d, i: i }; if (best.length > k) best.pop();
      }
    }
    return best;
  }

  /** Kriging thường tại q={x,y}. Trả {est, variance, d1} hoặc {est:null,...} nếu suy biến/thiếu điểm. */
  function krigeAt(pts, model, q, k, skip) {
    var nn = knn(pts, q, k, skip); if (nn.length < 3) return { est: null, variance: null, d1: nn.length ? nn[0].d : null };
    var n = nn.length, A = [], b = [];
    for (var i = 0; i < n; i++) {
      A.push([]); for (var j = 0; j < n; j++) A[i].push(i === j ? 0 : gammaModel(model, dist(pts[nn[i].i], pts[nn[j].i]))); A[i].push(1); b.push(gammaModel(model, nn[i].d));
    }
    var last = []; for (var j2 = 0; j2 < n; j2++) last.push(1); last.push(0); A.push(last); b.push(1);
    var g0 = b.slice(0, n), x = solve(A, b); if (!x) return { est: null, variance: null, d1: nn[0].d };
    var est = 0, vr = x[n]; for (var m = 0; m < n; m++) { est += x[m] * pts[nn[m].i].v; vr += x[m] * g0[m]; }
    return { est: est, variance: Math.max(0, vr), d1: nn[0].d };
  }

  function quantile(arr, q) {
    var a = arr.filter(function (x) { return x !== null && x !== undefined && isFinite(x); }).sort(function (x, y) { return x - y; });
    if (!a.length) return null; var pos = (a.length - 1) * q, lo = Math.floor(pos), hi = Math.ceil(pos); return a[lo] + (a[hi] - a[lo]) * (pos - lo);
  }

  /** Leave-one-out: RMSE/MAE, RMSE nền (trung bình), skill; kiểm tra phương sai: z = (Ẑ−Z)/σ_K nên có trung bình ≈ 0, phương sai ≈ 1. */
  function looCV(pts, model, k) {
    var n = pts.length, se = 0, ae = 0, seB = 0, sum = 0, m = 0, zs = [];
    pts.forEach(function (p) { sum += p.v; });
    for (var i = 0; i < n; i++) {
      var r = krigeAt(pts, model, pts[i], k, i); if (r.est === null) continue;
      var e = r.est - pts[i].v, base = (sum - pts[i].v) / (n - 1) - pts[i].v; se += e * e; ae += Math.abs(e); seB += base * base; m++;
      if (r.variance > 1e-12) zs.push(e / Math.sqrt(r.variance));
    }
    var rmse = Math.sqrt(se / m), rmseB = Math.sqrt(seB / m), zm = zs.reduce(function (s, z) { return s + z; }, 0) / (zs.length || 1);
    var zv = zs.reduce(function (s, z) { return s + (z - zm) * (z - zm); }, 0) / (zs.length || 1);
    return { n: m, rmse: rmse, mae: ae / m, rmseBaseline: rmseB, skillScore: rmseB > 0 ? 1 - rmse / rmseB : null, zMean: zm, zVar: zv };
  }

  /**
   * Kiểm chứng chéo k-fold CÓ KHỚP LẠI variogram trên tập huấn luyện của từng fold (không để điểm bị giữ lại góp phần vào mô hình).
   * Trung thực hơn leave-one-out với variogram khớp trên toàn bộ dữ liệu. Gán fold theo vòng tròn trên thứ tự đã xáo trộn xác định (seed cố định).
   * Trả cùng dạng với looCV, thêm nFoldsFailed (số fold không khớp được variogram, bị bỏ qua).
   */
  function cvRefit(pts, k, folds, seed) {
    folds = folds || 5; var s = seed || 12345, order = pts.map(function (_, i) { return i; });
    for (var i = order.length - 1; i > 0; i--) { s = (s * 16807) % 2147483647; var j = s % (i + 1), t = order[i]; order[i] = order[j]; order[j] = t; }
    var se = 0, ae = 0, seB = 0, m = 0, failed = 0, zs = [];
    for (var f = 0; f < folds; f++) {
      var test = [], train = [];
      order.forEach(function (idx, pos) { (pos % folds === f ? test : train).push(pts[idx]); });
      var model = fitModel(empiricalVariogram(train).bins); if (!model) { failed++; continue; }
      var mean = train.reduce(function (a, p) { return a + p.v; }, 0) / train.length;
      test.forEach(function (q) {
        var r = krigeAt(train, model, q, k, -1); if (r.est === null) return;
        var e = r.est - q.v, b = mean - q.v; se += e * e; ae += Math.abs(e); seB += b * b; m++; if (r.variance > 1e-12) zs.push(e / Math.sqrt(r.variance));
      });
    }
    if (!m) return { n: 0, rmse: null, mae: null, rmseBaseline: null, skillScore: null, zMean: null, zVar: null, nFoldsFailed: failed };
    var rmse = Math.sqrt(se / m), rmseB = Math.sqrt(seB / m), zm = zs.reduce(function (a, z) { return a + z; }, 0) / (zs.length || 1);
    var zv = zs.reduce(function (a, z) { return a + (z - zm) * (z - zm); }, 0) / (zs.length || 1);
    return { n: m, rmse: rmse, mae: ae / m, rmseBaseline: rmseB, skillScore: rmseB > 0 ? 1 - rmse / rmseB : null, zMean: zm, zVar: zv, nFoldsFailed: failed, folds: folds };
  }

  /**
   * Fit variogram + phân tích vùng mù.
   * points: [{lat,lng,v}]  cells: [{lat,lng,density?}]
   * opt: {k=16, relVarThreshold=0.5, priorityQ=0.75, minDensity=0, types}
   * Ô "mù" khi relVar = clamp((σ²_K − c0)/c, 0, 1) ≥ relVarThreshold (dữ liệu quanh ô không đủ suy ra cấu trúc không gian của R) và có dân cư.
   */
  function analyze(points, cells, opt) {
    opt = Object.assign({ k: 16, relVarThreshold: 0.5, priorityQ: 0.75, minDensity: 0 }, opt || {});
    var prep = prepare(points), pts = prep.pts;
    var ev = empiricalVariogram(pts), model = fitModel(ev.bins, opt.types);
    if (!model) return { error: 'Không khớp được variogram (quá ít cặp điểm trong các lớp khoảng cách).', variogram: ev };
    var thr = quantile(pts.map(function (p) { return p.v; }), opt.priorityQ);
    var out = cells.map(function (c) {
      var r = krigeAt(pts, model, { x: prep.proj.x(c.lng), y: prep.proj.y(c.lat) }, opt.k, -1);
      // Phần cấu trúc không gian CHƯA được dữ liệu giải thích: (σ²_K − nugget)/sill riêng, kẹp [0,1]. Nugget là nhiễu không giảm được kể cả khi có điểm sát bên,
      // nên bỏ ra để chỉ số phản ánh đúng việc THIẾU điểm lấy mẫu chứ không phải R vốn dao động mạnh ở quy mô nhỏ.
      var rel = r.variance === null ? null : Math.min(1, Math.max(0, (r.variance - model.nugget) / model.psill));
      var populated = opt.minDensity <= 0 || (c.density !== undefined && c.density !== null && c.density >= opt.minDensity);
      var blind = rel !== null && rel >= opt.relVarThreshold && populated;
      return { lat: c.lat, lng: c.lng, est: r.est, d1: r.d1, variance: r.variance, relVar: rel, density: c.density === undefined ? null : c.density,
        blind: blind, priority: blind && r.est !== null && r.est >= thr };
    });
    return { options: opt, model: model, variogram: ev, rThreshold: thr, nPointsUsed: pts.length, cells: out, nCells: out.length,
      nBlind: out.filter(function (c) { return c.blind; }).length, nPriority: out.filter(function (c) { return c.priority; }).length,
      prepared: prep };
  }

  return { prepare: prepare, empiricalVariogram: empiricalVariogram, fitModel: fitModel, gammaModel: gammaModel, krigeAt: krigeAt, looCV: looCV, cvRefit: cvRefit, analyze: analyze, solve: solve };
});

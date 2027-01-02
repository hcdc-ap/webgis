/* SPEC-026: trình bày kết quả kiểm chứng 2026 theo bố cục Stata. JS thuần, KHÔNG tính thống kê: mọi con số lấy từ stats_core.py. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(); else root.StataCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var NHOM = ['Thấp', 'Trung bình', 'Cao'];
  var co = function (v) { return v !== null && v !== undefined && isFinite(v); };
  var f = function (v, n) { return co(v) ? Number(v).toFixed(n) : '.'; };
  var P = function (s, n) { return String(s).padStart(n); };
  var gach = function (n) { return new Array(n + 1).join('-'); };
  /** %9.0g của Stata: tối đa 7 chữ số có nghĩa, bỏ số 0 trước dấu chấm. */
  function g(v) {
    if (!co(v)) return '.';
    v = Number(v); var a = Math.abs(v);
    if (a !== 0 && (a < 1e-5 || a >= 1e8)) return v.toExponential(2);
    var s = a < 1 ? v.toFixed(7) : String(Number(v.toPrecision(Math.max(7, String(Math.trunc(a)).length))));
    if (s.indexOf('.') >= 0) s = s.replace(/\.?0+$/, '');
    return s.replace(/^(-?)0\./, '$1.') || '0';
  }
  var nghin = function (n) { return String(n).replace(/\B(?=(\d{3})+$)/g, ','); };

  function bangTanSo(t, fisher, pF) {
    var ke = gach(11) + '+' + gach(22) + '+' + gach(10), ra = ['           |       khong_dat', '      nhom |         0          1 |     Total', ke], tong = [0, 0];
    var dong = function (ten, a, b) { var n = a + b; ra.push(P(ten, 10) + ' |' + P(a, 10) + P(b, 11) + ' |' + P(n, 10), P('', 10) + ' |' + P(f(100 * a / n, 2), 10) + P(f(100 * b / n, 2), 11) + ' |' + P('100.00', 10)); };
    t.bang.forEach(function (o, i) { if (o[0] + o[1]) { dong(NHOM[i], o[0], o[1]); ra.push(ke); } tong[0] += o[0]; tong[1] += o[1]; });
    dong('Total', tong[0], tong[1]);
    if (t.chi2) ra.push('', fisher ? P("Fisher's exact = ", 34) + P(f(pF, 3), 11) : P('Pearson chi2(' + t.chi2.df + ') = ', 27) + P(f(t.chi2.chi2, 4), 8) + '   Pr = ' + f(t.chi2.p, 3));
    return ra;
  }

  /** @returns {Array<{ma:string, ten:string, dong:string[]}>} mỗi phần tử là một khối: dòng lệnh rồi kết quả */
  function khoi(kq) {
    var t = kq && kq.stata; if (!t) return [];
    var ra = [], n = t.n, k = t.n_khong_dat, c = kq.chinh, ss = (kq.phu || {}).so_sanh_nhom, fisher = !!ss && /^Fisher/.test(ss.phep);
    var them = function (ma, ten, lenh, dong) { ra.push({ ma: ma, ten: ten, dong: ['. ' + lenh, ''].concat(dong) }); };
    them('tabulate', 'So sánh ba nhóm', 'tabulate nhom khong_dat, row' + (t.chi2 ? (fisher ? ' exact' : ' chi2') : ''), bangTanSo(t, fisher, ss && ss.p));
    if (!k) return ra;   // không có điểm không đạt: chỉ mô tả (SPEC-026 mục 6)
    var tl = [];
    ((kq.phu || {}).nhom || []).forEach(function (x) {
      tl.push('-> nhom = ' + x.nhom, '', P('------ Wilson ------', 78), '    Variable |        Obs  Proportion    Std. err.       [95% conf. interval]', gach(13) + '+' + gach(64),
        '   khong_dat |' + P(nghin(x.n), 11) + P(g(x.ty_le), 12) + P(g(Math.sqrt(x.ty_le * (1 - x.ty_le) / x.n)), 13) + P(g(x.ci95[0]), 16) + P(g(x.ci95[1]), 12), '');
    });
    if (tl.length) them('ci', 'Tỷ lệ không đạt theo nhóm', 'by nhom, sort: ci proportions khong_dat, wilson', tl.slice(0, -1));
    var x = t.xu_huong;
    if (x) them('nptrend', 'Xu hướng Cochran–Armitage', 'nptrend khong_dat, group(nhom) carmitage notable', ['Cochran–Armitage test for trend', '',
      '   Number of observations =' + P(nghin(n), 10), '         Number of groups =' + P(t.bang.filter(function (o) { return o[0] + o[1]; }).length, 10), 'Number of response levels =' + P(2, 10), '',
      '                Statistic =' + P(g(x.thong_ke), 10), '                Std. err. =' + P(g(x.se), 10), '                        z =' + P(f(x.z, 3), 10), '               Prob > |z| =' + P(f(x.p, 4), 10)]
      .concat(x.lech_df > 0 ? ['', 'Test of departure from trend:', P('chi2(' + x.lech_df + ') =', 27) + P(f(x.lech_chi2, 2), 10), '              Prob > chi2 =' + P(f(x.lech_p, 4), 10)] : [])
      .concat(co(t.xu_huong_p_chinh_xac) ? ['', '               Exact prob =' + P(f(t.xu_huong_p_chinh_xac, 4), 10), '(HCDC-Sentinel liệt kê đủ mọi bảng; nptrend, exact lấy mẫu ngẫu nhiên)'] : []));
    var r = t.ranksum;
    if (r) {
      var hang = function (ten, o, s, e) { return P(ten, 12) + ' |' + P(nghin(o), 9) + P(g(s), 12) + P(g(e), 12); }, k0 = gach(13) + '+' + gach(33);
      them('ranksum', 'Mann–Whitney', 'ranksum r_nc, by(khong_dat)' + (co(r.p_chinh_xac) && n >= 200 ? ' exact' : ''), ['Two-sample Wilcoxon rank-sum (Mann–Whitney) test', '', '   khong_dat |      Obs    Rank sum    Expected', k0,
        hang(0, n - k, r.tong_0, (n - k) * (n + 1) / 2), hang(1, k, r.tong_1, k * (n + 1) / 2), k0, hang('Combined', n, n * (n + 1) / 2, n * (n + 1) / 2), '',
        'Unadjusted variance ' + P(f(r.var, 2), 11), 'Adjustment for ties ' + P(f(r.trung === 0 ? 0 : r.trung, 2), 11), P(gach(10), 31), 'Adjusted variance   ' + P(f(r.var + r.trung, 2), 11), '',
        'H0: r_nc(khong_dat==0) = r_nc(khong_dat==1)', '         z = ' + P(f(r.z, 3), 6), 'Prob > |z| = ' + f(r.p, 4)].concat(co(r.p_chinh_xac) ? ['Exact prob = ' + f(r.p_chinh_xac, 4)] : []));
    }
    if (t.roctab) them('roctab', 'Diện tích dưới đường cong ROC', 'roctab khong_dat r_nc', ['                      ROC                     Asymptotic normal', '           Obs       area     Std. err.      [95% conf. interval]', '         ' + gach(56),
      P(nghin(n), 14) + P(f(t.roctab.auc, 4), 11) + P(f(t.roctab.se, 4), 13) + P(f(t.roctab.ci95[0], 5), 15) + P(f(t.roctab.ci95[1], 5), 12)]);
    if (co(c.auc) && co(c.se_boot)) {
      var lap = kq.metadata.bootstrap_n, k1 = gach(13) + '+' + gach(64), trai = 'Bootstrap results';
      them('bootstrap', 'Phân tích chính: AUC với bootstrap theo phường/xã', 'bootstrap auc=r(area), reps(' + lap + ') seed(' + kq.metadata.random_state + ') cluster(cum): roctab khong_dat r_nc', [
        trai + P('Number of obs = ' + P(nghin(n), 6), 78 - trai.length), P('Replications  = ' + P(nghin(c.n_lap_hop_le), 6), 78), '', '      Command: roctab khong_dat r_nc', '          auc: r(area)', '', '. estat bootstrap, percentile', '',
        P('(Replications based on ' + nghin(c.n_cum) + ' clusters in cum)', 78), gach(78), '             |    Observed               Bootstrap', '             | coefficient       Bias    std. err.  [95% conf. interval]', k1,
        '         auc |' + P(g(c.auc), 12) + P(g(c.lech_boot), 11) + P(g(c.se_boot), 13) + P(g(c.ci95[0]), 12) + P(g(c.ci95[1]), 11) + '   (P)', gach(78), 'Key: P: Percentile'].concat(c.n_lap_hop_le < lap ? ['', 'Note: ' + nghin(lap - c.n_lap_hop_le) + ' replications had only one outcome class and were skipped.'] : []));
    }
    var y = (kq.phu || {}).youden;
    if (t.nguong && y) them('detail', 'Độ nhạy, độ đặc hiệu tại ngưỡng Youden', 'roctab khong_dat r_nc, detail   // chỉ in dòng ngưỡng Youden', dongNguong(t.nguong.filter(function (o) { return o[0] === y.nguong; })));
    var l = t.logistic;
    if (l) {
      var k2 = gach(13) + '+' + gach(64), ph = function (a, b) { return a + P(b, 78 - a.length); }, so = function (a, v) { return a + P(v, 7); };
      them('logistic', 'Hồi quy logistic nhiều biến', 'logistic khong_dat ' + l.bien.slice(0, -1).map(function (b) { return b[0]; }).join(' '), [ph('Logistic regression', so('Number of obs =', nghin(l.n))), P(so('LR chi2(' + l.df + ') =', f(l.lr, 2)), 78), P(so('Prob > chi2 =', f(l.p, 4)), 78), ph('Log likelihood = ' + g(l.ll), so('Pseudo R2 =', f(l.r2, 4))), '',
        gach(78), '   khong_dat | Odds ratio   Std. err.      z    P>|z|     [95% conf. interval]', k2].concat(l.bien.map(function (b, i) { return (i === l.bien.length - 1 ? ['_cons'] : [b[0]]).map(function (ten) { return P(ten, 12) + ' |' + P(g(b[1]), 11) + P(g(b[2]), 12) + P(f(b[3], 2), 9) + P(f(b[4], 3), 8) + P(g(b[5]), 14) + P(g(b[6]), 12); })[0]; }), [gach(78)]));
    }
    return ra;
  }
  function dongNguong(ds) {
    return ['Detailed report of sensitivity and specificity', gach(78), '                                           Correctly', 'Cutpoint      Sensitivity   Specificity   classified          LR+          LR-', gach(78)].concat(ds.map(function (o) {
      return ('( >= ' + g(o[0]) + ' )').padEnd(14) + P(f(100 * o[1], 2) + '%', 11) + P(f(100 * o[2], 2) + '%', 14) + P(f(100 * o[3], 2) + '%', 13) + P(o[2] < 1 ? f(o[1] / (1 - o[2]), 4) : '', 13) + P(o[2] > 0 ? f((1 - o[1]) / o[2], 4) : '', 13);
    }), [gach(78)]);
  }
  /** Dòng nguồn: nằm trong mọi hình và cuối tệp chữ. Không ai chạy Stata nên không được bỏ (SPEC-026 mục 1). */
  function nguon(kq) { var n = kq.chinh.n_khong_dat; return 'Nguồn: HCDC-Sentinel.' + (n > 0 && n < 10 ? ' Dưới 10 điểm không đạt: không kết luận về khả năng phân biệt.' : '') + (kq.bo_sung ? ' Phân tích bổ sung.' : ''); }
  function vanBan(kq) {
    var ds = khoi(kq).map(function (k) { return k.dong.join('\n'); });
    if (kq.stata && kq.stata.nguong) ds.push('. roctab khong_dat r_nc, detail\n\n' + dongNguong(kq.stata.nguong).join('\n'));
    return ds.concat(nguon(kq)).join('\n\n\n') + '\n';
  }
  /** Đồ thị ROC theo kiểu `roctab, graph`. */
  function rocSvg(kq) {
    var r = kq.phu && kq.phu.roc; if (!r) return '';
    var X = function (v) { return (70 + 400 * v).toFixed(1); }, Y = function (v) { return (440 - 400 * v).toFixed(1); };
    var luoi = [0, 0.25, 0.5, 0.75, 1].map(function (v) { return '<line x1="70" x2="470" y1="' + Y(v) + '" y2="' + Y(v) + '" stroke="#dfe8ea"/><text x="58" y="' + Y(v) + '" transform="rotate(-90 58 ' + Y(v) + ')" text-anchor="middle">' + v.toFixed(2) + '</text><text x="' + X(v) + '" y="470" text-anchor="middle">' + v.toFixed(2) + '</text>'; }).join('');
    return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 530" width="520" height="530" role="img" aria-label="Đường cong ROC của R_NC, AUC ' + f(kq.chinh.auc, 4) + '" font-family="Arial, sans-serif" font-size="13" fill="#000"><rect width="520" height="530" fill="#eaf2f3"/><rect x="66" y="30" width="414" height="414" fill="#fff"/>' + luoi +
      '<line x1="70" y1="440" x2="470" y2="40" stroke="#000"/><polyline fill="none" stroke="#1a476f" stroke-width="1.5" points="' + r.fpr.map(function (v, i) { return X(v) + ',' + Y(r.tpr[i]); }).join(' ') + '"/>' +
      r.fpr.map(function (v, i) { return '<circle cx="' + X(v) + '" cy="' + Y(r.tpr[i]) + '" r="3" fill="#1a476f"/>'; }).join('') +
      '<text x="270" y="492" text-anchor="middle">1 - Specificity</text><text x="24" y="240" text-anchor="middle" transform="rotate(-90 24 240)">Sensitivity</text><text x="66" y="517" font-size="12">Area under ROC curve = ' + f(kq.chinh.auc, 4) + '</text></svg>';
  }
  return { khoi: khoi, vanBan: vanBan, rocSvg: rocSvg, nguon: nguon, g: g };
});

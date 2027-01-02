/* Lõi điều phối quy trình nghiên cứu (thuần hàm, chạy được trong trình duyệt và Node).
 * assess(state) -> các bước + bước kế tiếp. Quy ước trạng thái bước:
 *   done    đã xong          ready   chạy tự động được ngay      gate   cần admin duyệt (chốt)
 *   waiting chờ người ngoài (chuyên gia nộp phiếu)               blocked chưa đủ điều kiện/ cần quyết định ngoài hệ thống
 * state: { experts:[{ma,active}], r1:[mã], r2cells:['mã|tiêu chí'], criteria:[{ma,nhom,trang_thai,vqi}], chotAhpAt,
 *          ahpSubs:[{ma,key,items:[mã],cr,lan}], lastAhpAt, weightsCount, weightsAt, pointsWithR, lastScoringAt, lastValidationAt }  (mốc thời gian: số ms hoặc null) */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.PipelineCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  var uniq = function (a) { return Array.from(new Set(a || [])); };
  var has = function (c, st) { return c.some(function (x) { return x.trang_thai === st; }); };

  var NGUONG = (typeof module === 'object' && module.exports ? require('./ahp-core.js') : self.AHPCore).NGUONG, TOI_THIEU_AHP = NGUONG.toiThieuChuyenGiaAhp;

  /** Ma trận AHP bắt buộc theo cấu trúc tiêu chí 'giu_lai' hiện tại: {GROUP:[nhóm...], KN:[mã...], ...} (đồng bộ với ahp.js/AHPCore). */
  function requiredAhp(crit) {
    var keep = (crit || []).filter(function (x) { return x.trang_thai === 'giu_lai'; }), byG = {}, groups = [], req = {};
    keep.forEach(function (c) { if (!byG[c.nhom]) { byG[c.nhom] = []; groups.push(c.nhom); } byG[c.nhom].push(c.ma); });
    if (groups.length >= 2) req.GROUP = groups.slice().sort();
    groups.forEach(function (g) { if (byG[g].length >= 2) req[g] = byG[g].slice().sort(); });
    return req;
  }
  /** Chuyên gia thuộc hội đồng đã nộp ĐỦ mọi ma trận bắt buộc, đúng tập mục hiện tại và đạt CR. subs: [{ma, key, items:[mã], cr, lan}]
   *  hetLuot = true: tính cả người còn ma trận chưa đạt nhưng đã dùng lần xem lại (lần 2), tức là không còn gì để chờ. */
  function ahpComplete(panel, subs, req, hetLuot) {
    var keys = Object.keys(req);
    return panel.filter(function (e) {
      return keys.every(function (k) {
        return (subs || []).some(function (x) { return x.ma === e && x.key === k && (!(x.cr > NGUONG.cr + 1e-9) || (hetLuot && x.lan === 2)) && JSON.stringify((x.items || []).slice().sort()) === JSON.stringify(req[k]); });
      });
    });
  }
  /** Mốc chốt danh sách AHP còn hiệu lực (ms) hoặc null: danh sách đã chốt phải đúng bằng tiêu chí đang giữ (cùng quy tắc với _ahp_da_chot ở CSDL). */
  function chotAhp(bo, crit) {
    var giu = crit.filter(function (c) { return c.trang_thai === 'giu_lai'; }).map(function (c) { return c.ma; }).sort().join();
    return (bo || []).reduce(function (m, b) {
      var ds = ((b.danh_sach_ahp || {}).tieu_chi || []).filter(function (t) { return t.giu; }).map(function (t) { return t.ma; }).sort().join();
      return b.chot_ahp_luc && giu && ds === giu ? Math.max(m || 0, Date.parse(b.chot_ahp_luc)) : m;
    }, null);
  }

  function assess(s) {
    var steps = [], r1 = uniq(s.r1), r2 = uniq(s.r2), crit = s.criteria || [];
    var cells = {}; (s.r2cells || []).forEach(function (c) { cells[c] = 1; });
    var nPanel = r1.length;                                          // hội đồng chuyên gia = những người đã nộp vòng 1
    var add = function (id, title, status, detail) { var o = { id: id, title: title, status: status, detail: detail }; steps.push(o); return o; };

    // 1. Nhập Delphi vòng 1
    var expected = (s.experts || []).length;
    add('import1', '1. Thu phiếu Delphi vòng 1 (tự động từ Google Form, hoặc CSV)', nPanel ? 'done' : 'ready',
      nPanel ? nPanel + '/' + expected + ' chuyên gia đã có điểm vòng 1' : 'Chưa có phiếu. Phiếu nộp trên Google Form tự vào đây; dự phòng: chọn file CSV vòng 1.');
    var ok1 = nPanel > 0;

    // 2-3. KAMET (+ vòng 2 nếu cần)
    var unjudged = has(crit, 'ung_vien'), second = has(crit, 'vong_sau');
    var secondCrit = crit.filter(function (x) { return x.trang_thai === 'vong_sau'; });
    var r2Need = secondCrit.length * nPanel, r2Have = 0;
    secondCrit.forEach(function (c) { r1.forEach(function (e) { if (cells[e + '|' + c.ma]) r2Have++; }); });
    var r2Done = nPanel > 0 && secondCrit.length > 0 && r2Have === r2Need;
    // mọi tiêu chí đủ số câu trả lời tối thiểu thì cho chốt, không phải chờ cả hội đồng
    var r2DuToiThieu = secondCrit.length > 0 && secondCrit.every(function (c) { return r1.filter(function (e) { return cells[e + '|' + c.ma]; }).length >= NGUONG.toiThieuTraLoi; });
    var decidedAfterR2 = secondCrit.length > 0 && secondCrit.every(function (x) { return x.vqi != null; });
    var kametDone = ok1 && !unjudged && !second;
    var kStatus, kDetail;
    if (!ok1) { kStatus = 'blocked'; kDetail = 'Cần dữ liệu vòng 1.'; }
    else if (unjudged) { kStatus = 'gate'; kDetail = 'Đã có ' + nPanel + '/' + expected + ' phiếu; chốt sẽ ĐÓNG vòng 1, không nhận thêm phiếu. Tính thống kê vòng 1 và chờ bạn bấm chốt để mở vòng 2 cho mọi tiêu chí (vòng 1 không giữ hay loại).'; }
    else if (second && !r2Have) { kStatus = 'waiting'; kDetail = secondCrit.length + ' tiêu chí chuyển vòng sau: gửi link vòng 2 cho chuyên gia.'; }
    else if (second && !r2Done && !r2DuToiThieu) { kStatus = 'waiting'; kDetail = 'Vòng 2: ' + r2Have + '/' + r2Need + ' phiếu (chuyên gia × tiêu chí vòng 2). Chờ mỗi tiêu chí có ít nhất ' + NGUONG.toiThieuTraLoi + ' câu trả lời.'; }
    else if (second && decidedAfterR2) { kStatus = 'blocked'; kDetail = 'Sau vòng 2 vẫn còn ' + secondCrit.length + ' tiêu chí chưa kết luận được. Kiểm tra mã chuyên gia ở hai vòng rồi tính lại KAMET.'; }
    else if (second) { kStatus = 'gate'; kDetail = r2Done ? 'Đủ phiếu vòng 2. Tính lại KAMET và chốt.' : 'Vòng 2: ' + r2Have + '/' + r2Need + ' phiếu, mỗi tiêu chí đã có ít nhất ' + NGUONG.toiThieuTraLoi + ' câu trả lời. Có thể chờ thêm; chốt sẽ ĐÓNG vòng 2.'; }
    else { kStatus = 'done'; kDetail = crit.filter(function (x) { return x.trang_thai === 'giu_lai'; }).length + ' tiêu chí giữ lại, ' + crit.filter(function (x) { return x.trang_thai === 'loai'; }).length + ' loại, ' + crit.filter(function (x) { return x.trang_thai === 'khong_dong_thuan'; }).length + ' không đồng thuận, ' + crit.filter(function (x) { return x.trang_thai === 'du_tru'; }).length + ' dự trữ.'; }
    add('kamet', '2. KAMET duyệt tiêu chí' + (second || r2.length ? ' (gồm vòng 2)' : ''), kStatus, kDetail);

    // 4. AHP: thu ma trận so sánh cặp
    var nKeep = crit.filter(function (x) { return x.trang_thai === 'giu_lai'; }).length;
    var hd = r1.filter(function (e) { return r2.indexOf(e) >= 0; }), nHd = hd.length;   // hội đồng AHP = trả lời đủ hai vòng Delphi
    var req = requiredAhp(crit), ahp = ahpComplete(hd, s.ahpSubs, req), het = ahpComplete(hd, s.ahpSubs, req, true).length;
    var duAhp = ahp.length >= TOI_THIEU_AHP;                          // đủ 8 người hợp lệ thì admin được đóng, không phải chờ cả hội đồng
    var ahpDone = ahp.length > 0 && Object.keys(req).length > 0 && (duAhp || het >= nHd);
    var aStatus, aDetail;
    if (!kametDone) { aStatus = 'blocked'; aDetail = 'Chờ KAMET xong.'; }
    else if (nKeep < 2 || !Object.keys(req).length) { aStatus = 'blocked'; aDetail = 'Cần ít nhất 2 tiêu chí giữ lại (và có ma trận cần so sánh).'; }
    else if (s.chotAhpAt == null) { aStatus = 'blocked'; aDetail = 'Chờ chốt danh sách tiêu chí vào AHP: mở Chấm điểm nguy cơ, bấm "Chốt danh sách AHP" (cần dữ liệu thuộc tính). Chưa gửi thư mời, chưa nhận phiếu AHP.'; }
    else if (nHd && !ahp.length && het >= nHd) { aStatus = 'blocked'; aDetail = 'Cả ' + nHd + ' chuyên gia đã dùng lần xem lại nhưng không ai đạt CR ≤ 0,10 ở mọi ma trận. Nhóm nghiên cứu cần quyết định cách xử lý.'; }
    else if (!ahpDone) { aStatus = 'waiting'; aDetail = 'AHP: ' + ahp.length + '/' + nHd + ' chuyên gia có đủ ma trận đạt CR' + (het > ahp.length ? ' (' + (het - ahp.length) + ' người đã xem lại mà chưa đạt, không được tính)' : '') + '. Gửi link AHP và bật active cho chuyên gia.'; }
    else { aStatus = 'done'; aDetail = ahp.length + '/' + nHd + ' chuyên gia đã nộp đủ ma trận hợp lệ' + (duAhp ? '.' : ' (SƠ BỘ: dưới ' + TOI_THIEU_AHP + ' người).') + (duAhp && het < nHd ? ' Có thể chờ thêm hoặc lưu trọng số để đóng bước này.' : ''); }
    add('ahp', '3. AHP thu so sánh cặp', aStatus, aDetail);

    // 5. Lưu trọng số (gate)
    var wFresh = s.weightsCount > 0 && s.weightsAt != null && s.lastAhpAt != null && s.weightsAt >= s.lastAhpAt;
    var wStatus = aStatus !== 'done' ? 'blocked' : (wFresh ? 'done' : 'gate');
    add('weights', '4. Tổng hợp & lưu trọng số', wStatus, wStatus === 'blocked' ? 'Chờ đủ phiếu AHP.' : wFresh ? s.weightsCount + ' trọng số đã lưu, mới hơn phiếu AHP cuối.' : 'Tính trung bình nhân + CR và chờ bạn bấm lưu.');

    // 6. Chấm điểm R (tự động)
    var sFresh = s.pointsWithR > 0 && s.lastScoringAt != null && s.weightsAt != null && s.lastScoringAt >= s.weightsAt;
    add('scoring', '5. Gộp mẫu và chấm điểm nguy cơ R', wStatus !== 'done' ? 'blocked' : (sFresh ? 'done' : 'ready'),
      wStatus !== 'done' ? 'Chờ lưu trọng số.' : sFresh ? s.pointsWithR + ' điểm đã có R theo trọng số hiện tại.' : 'Chạy tự động (gộp mẫu 2025 rồi chấm R).');

    // 7. Kiểm chứng thống kê (tự động)
    var vFresh = sFresh && s.lastValidationAt != null && s.lastValidationAt >= s.lastScoringAt;
    add('validation', '6. Kiểm chứng thống kê (χ², logistic, ROC-AUC, độ nhạy)', !sFresh ? 'blocked' : (vFresh ? 'done' : 'ready'),
      !sFresh ? 'Chờ chấm điểm.' : vFresh ? 'Đã chạy và lưu vào analysis_runs.' : 'Chạy tự động (Pyodide trong trình duyệt, khoảng 15-60 giây).');

    // 8. Báo cáo
    add('report', '7. Xuất kết quả để viết nhận định, kiến nghị', vFresh ? 'ready' : 'blocked', vFresh ? 'Mở tab Kết quả để xuất CSV/PDF.' : 'Chờ kiểm chứng.');

    var next = steps.filter(function (x) { return x.status !== 'done'; })[0] || null;
    return { steps: steps, next: next, panel: nPanel };
  }
  /** Cơ cấu hội đồng (đề cương 2.3.2): nhóm cấp nước không quá 1/3. ds: [{ma, nhom}] -> {n, capNuoc, chuaGhi, vuot}. */
  function coCauNhom(ds) {
    var dem = function (g) { return ds.filter(function (x) { return (x.nhom || null) === g; }).length; }, cn = dem('cap_nuoc');
    return { n: ds.length, capNuoc: cn, chuaGhi: dem(null), vuot: cn * 3 > ds.length };
  }
  /** Bước được chạy ngay khi mở bảng điều phối: chỉ bước tính toán, KHÔNG BAO GIỜ là điểm người duyệt (SPEC-019). */
  function tuChay(step) { return !!step && step.status === 'ready' && (step.id === 'scoring' || step.id === 'validation'); }
  return { chotAhp: chotAhp, coCauNhom: coCauNhom, tuChay: tuChay, assess: assess, requiredAhp: requiredAhp, ahpComplete: ahpComplete };
});

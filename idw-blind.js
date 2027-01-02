// Giao diện dò "vùng mù giám sát" bằng nội suy IDW hoặc Kriging thường, trong modal Bản đồ ưu tiên (admin).
// Tính toán ở idw-core.js và kriging-core.js (có test). Vai trò PHỤ TRỢ theo đề cương: không ghi vào điểm R, không ghi vào monitoring_points,
// không dùng chung lớp/hàm nội suy theo thông số của bản đồ chính (idwLayer/updateIDW). Chỉ ghi 1 dòng analysis_runs khi bấm "Lưu bằng chứng".
(function () {
  const $ = (id) => document.getElementById(id);
  let last = null, blindLayer = null;
  const num = (id, d) => { const v = parseFloat($(id).value); return isFinite(v) ? v : d; };
  const colorOf = (v) => (v === null ? '#616161' : v >= 0.75 ? '#c0392b' : v >= 0.5 ? '#e67e22' : v >= 0.25 ? '#f1c40f' : '#27ae60');
  const f3 = (x) => (x === null || x === undefined ? '—' : x.toFixed(3));

  function hcmFeatures() {
    const g = window.hcmGeoJSON; if (!g) return [];
    const fs = g.type === 'FeatureCollection' ? g.features : [g];
    return fs.filter((f) => { const p = f.properties || {}; return p.maTinh === 701 || String(p.tenTinh || '').toLowerCase().includes('hồ chí minh'); });
  }
  function bboxOf(features) { const b = turf.bbox({ type: 'FeatureCollection', features }); return { minLng: b[0], minLat: b[1], maxLng: b[2], maxLat: b[3] }; }

  function syncMethodUi() {
    const kr = $('idw-method').value === 'kriging';
    document.querySelectorAll('.idw-only').forEach((e) => (e.style.display = kr ? 'none' : ''));
    document.querySelectorAll('.krig-only').forEach((e) => (e.style.display = kr ? '' : 'none'));
    $('idw-k').value = kr ? 16 : 12;
  }

  /** SPEC-036 (5.3): vùng mù của vùng thử nghiệm trên bộ 2026 đã khóa, tham số cố định theo đề cương. Không đọc kết cục. */
  async function vungMu2026(out) {
    const { data: k, error } = await supabaseClient.from('research_locks').select('id, sha256, payload').eq('dataset_id', 'nk2026').is('huy_luc', null).maybeSingle();
    if (error) throw error;
    if (!k) { out.innerHTML = 'Chưa khóa tiêu chí và trọng số của bộ 2026 nên chưa có R_NC để dùng.'; return; }
    const ma = $('idw-vung').value.split(/[,;\s]+/).filter(Boolean);
    if (!ma.length || ma.some((m) => !/^\d{3,8}$/.test(m))) { out.innerHTML = 'Nhập mã vùng thử nghiệm: 701, 711, 717 hoặc mã phường/xã 8 chữ số, cách nhau bằng dấu phẩy.'; return; }
    const trong = (xa) => !!xa && ma.some((m) => String(xa).startsWith(m)), nc = {}; k.payload.diem.forEach((d) => { nc[d.diem_id] = d; });
    const pts = (await fetchAllRows('research_points', 'diem_id, lat, lng, ma_xa, loai_mau, muc_dinh_vi', (q) => q.eq('dataset_id', 'nk2026').order('diem_id')))
      .filter(ScoringCore.trongPhamVi).map((p) => ({ code: p.diem_id, lat: +p.lat, lng: +p.lng, trong: trong(p.ma_xa), v: nc[p.diem_id] ? nc[p.diem_id].r_nc : null }));
    if (!window.hcmGeoJSON) await loadHCMBoundary();
    const feats = ((window.hcmGeoJSON || {}).features || []).filter((f) => trong((f.properties || {}).maXa)); // xã, phường trong vùng
    if (!feats.length) { out.innerHTML = 'Không tìm thấy ranh giới phường/xã nào có mã đã nhập.'; return; }
    const grid = IdwCore.makeGrid(bboxOf(feats), 500), hop = feats.map((f) => turf.bbox(f));
    const cells = []; grid.cells.forEach((c) => { const pt = turf.point([c.lng, c.lat]), i = feats.findIndex((f, j) => c.lng >= hop[j][0] && c.lng <= hop[j][2] && c.lat >= hop[j][1] && c.lat <= hop[j][3] && turf.booleanPointInPolygon(pt, f));
      if (i >= 0) { const p = feats[i].properties; cells.push({ ...c, xa: p.tenXa, density: Number(p.dienTich) > 0 && p.danSo != null ? Number(p.danSo) / Number(p.dienTich) : null }); } });
    if (!cells.length) { out.innerHTML = 'Vùng thử nghiệm không chứa tâm ô lưới nào.'; return; }
    const thieu = cells.filter((c) => c.density === null).length;
    if (thieu) { out.innerHTML = `${thieu} ô thuộc phường/xã không có số dân hoặc diện tích nên không biết ô có dân cư hay không. Bổ sung số liệu rồi chạy lại.`; return; }
    const r = IdwCore.vungMu(pts, cells);
    if (r.loi) { out.innerHTML = 'Không xác định được vùng mù: ' + r.loi + '.'; return; }
    r.xep.forEach((c, i) => { c.priority = i < 15; });
    last = { bo: '2026', method: 'idw', res: { cells: r.cells, nCells: r.nCells, nBlind: r.n90 }, r, vung: ma, khoa: k, cellM: 500, xa: cells.map((c) => c.xa) }; draw(last.res, grid, false);
    const m = (x) => Math.round(x) + ' m', cv = r.cv;
    out.innerHTML = `Vùng ${ma.map(escapeHtml).join(', ')}: <b>${r.n_diem}</b> điểm giám sát, ${r.n_co_gia_tri} điểm có R_NC; lưới 500 m, <b>${r.nCells}</b> ô.<br>
      <b>Ô mù: ${r.n90}</b> ô có dân cư và cách điểm giám sát gần nhất quá ${m(r.D[1])} (phân vị 90). Độ nhạy: ${r.n75} ô với phân vị 75 (${m(r.D[0])}); ${r.n95} ô với phân vị 95 (${m(r.D[2])}).<br>
      Nội suy IDW (lũy thừa 2, 12 điểm gần nhất), loại từng điểm: ${cv ? `RMSE ${f3(cv.rmse)}, RMSE nền ${f3(cv.rmseBaseline)}, giảm ${cv.skillScore === null ? 'không xác định' : (100 * cv.skillScore).toFixed(1).replace('.', ',') + '%'}` : 'không tính được vì có dưới 3 điểm có R_NC'}.
      ${r.tin ? 'Giảm ít nhất 10% nên xếp thứ tự theo R_NC nội suy.' : 'Không giảm được 10% nên không dùng nội suy, xếp theo khoảng cách rồi mật độ dân cư.'}`;
    $('idw-actions').style.display = 'block';
    $('idw-top').innerHTML = r.xep.length ? '<table class="table table-sm"><thead><tr><th>#</th><th>Tâm ô (lat, lng)</th><th>R_NC nội suy</th><th>Cách điểm gần nhất (m)</th><th>Mật độ (người/km²)</th></tr></thead><tbody>' + r.xep.slice(0, 15).map((c, i) => `<tr><td>${i + 1}</td><td>${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}</td><td>${r.tin ? f3(c.est) : 'không dùng'}</td><td>${Math.round(c.d1)}</td><td>${Math.round(c.density)}</td></tr>`).join('') + '</tbody></table>' : 'Không có ô mù.';
  }
  const syncBo = () => { const m = $('idw-bo').value === '2026'; $('idw-chon-2025').style.display = m ? 'none' : ''; $('idw-chon-2026').style.display = m ? '' : 'none'; };

  async function runIdwBlind() {
    const btn = $('idw-run'), out = $('idw-summary'); btn.disabled = true; out.innerHTML = '⏳ Đang tải điểm R…'; last = null; $('idw-actions').style.display = 'none'; clearIdw();
    try {
      if ($('idw-bo').value === '2026') {
        if (typeof riskMapLeaflet === 'undefined' || !riskMapLeaflet || typeof turf === 'undefined') { out.innerHTML = 'Bản đồ chưa sẵn sàng: đợi bản đồ tải xong rồi bấm lại.'; return; }
        return await vungMu2026(out);
      }
      const method = $('idw-method').value, kr = method === 'kriging';
      const opt = { power: num('idw-p', NaN), k: Math.round(num('idw-k', NaN)), blindDistM: num('idw-d', NaN), relVarThreshold: num('idw-rv', NaN), priorityQ: 0.75, minDensity: num('idw-dens', NaN) };
      const cellM = num('idw-cell', NaN);
      if (typeof riskMapLeaflet === 'undefined' || !riskMapLeaflet) { out.innerHTML = '<i class="fa-solid fa-triangle-exclamation ic-warn"></i> Bản đồ chưa sẵn sàng: đợi bản đồ ưu tiên tải xong rồi bấm lại.'; return; }
      const rows = await fetchAllRows('monitoring_points', 'point_code, lat, lng, diem_r', (q) => q.not('diem_r', 'is', null).order('point_code'));
      const pts = rows.filter((r) => r.lat != null && r.lng != null).map((r) => ({ code: r.point_code, lat: +r.lat, lng: +r.lng, v: +r.diem_r }));
      if (pts.length < 30) { out.innerHTML = '<i class="fa-solid fa-triangle-exclamation ic-warn"></i> Cần ≥ 30 điểm có R (hiện ' + pts.length + '). Hãy chấm điểm R trước.'; return; }
      const okCommon = opt.k >= 3 && opt.k <= 50 && opt.minDensity >= 0 && cellM >= 250;
      const okMethod = kr ? (opt.relVarThreshold > 0 && opt.relVarThreshold <= 1) : (opt.power >= 1 && opt.power <= 4 && opt.blindDistM >= 100);
      if (!okCommon || !okMethod) { out.innerHTML = '<i class="fa-solid fa-triangle-exclamation ic-warn"></i> Tham số ngoài giới hạn: k 3–50, ô lưới ≥ 250 m, mật độ ≥ 0, ' + (kr ? 'ngưỡng σ² tương đối trong (0; 1].' : 'p 1–4, D ≥ 100 m.'); return; }

      // lưới trong ranh giới HCM; mật độ dân cư của xã/phường có tâm gần nhất (cùng cách tính HQ01)
      if (!hcmFeatures().length && typeof loadHCMBoundary === 'function') { out.innerHTML = '⏳ Đang tải ranh giới TP.HCM…'; await loadHCMBoundary(); }
      const feats = hcmFeatures();
      if (!feats.length || typeof turf === 'undefined') { out.innerHTML = '<i class="fa-solid fa-triangle-exclamation ic-warn"></i> Chưa tải được ranh giới TP.HCM (hoặc Turf.js). Đóng/mở lại trang rồi thử lại: không chạy khi chưa cắt ranh giới vì sẽ tính cả vùng ngoài thành phố.'; return; }
      const grid = IdwCore.makeGrid(bboxOf(feats), cellM);
      const cells = grid.cells.filter((c) => { const pt = turf.point([c.lng, c.lat]); return feats.some((f) => turf.booleanPointInPolygon(pt, f)); });
      if (!cells.length) { out.innerHTML = '<i class="fa-solid fa-triangle-exclamation ic-warn"></i> Không có ô nào trong ranh giới HCM: giảm kích thước ô lưới.'; return; }
      let densNote = '';
      const { data: wards, error: we } = await supabaseClient.from('hcm_ward_stats').select('X, Y, danSo, dienTich');
      const W = (!we && wards ? wards : []).filter((w) => w.dienTich > 0 && w.X != null && w.Y != null).map((w) => ({ lat: +w.Y, lng: +w.X, d: w.danSo / w.dienTich }));
      if (W.length) cells.forEach((c) => { let b = 1e18, bd = null; W.forEach((w) => { const d = IdwCore.distM(c.lat, c.lng, w.lat, w.lng); if (d < b) { b = d; bd = w.d; } }); c.density = bd; });
      else if (opt.minDensity > 0) { out.innerHTML = '<i class="fa-solid fa-triangle-exclamation ic-warn"></i> Không đọc được mật độ dân cư (hcm_ward_stats) nên không áp dụng được ngưỡng ' + opt.minDensity + ' người/km². Đặt ngưỡng mật độ = 0 nếu muốn chạy không có mặt nạ dân cư.'; return; }

      out.innerHTML = '⏳ Đang kiểm chứng và nội suy ' + cells.length + ' ô (' + (kr ? 'Kriging' : 'IDW') + ')…'; await new Promise((r) => setTimeout(r, 30));
      let res, cv, nnq, modelHtml = '';
      if (kr) {
        res = KrigingCore.analyze(pts, cells, opt);
        if (res.error) { out.innerHTML = '<i class="fa-solid fa-triangle-exclamation ic-warn"></i> ' + res.error; return; }
        cv = KrigingCore.cvRefit(res.prepared.pts, opt.k, 5);
        const m = res.model; modelHtml = `Variogram ${m.type === 'spherical' ? 'cầu' : 'mũ'}: nugget = ${m.nugget.toFixed(4)}, sill riêng = ${m.psill.toFixed(4)}, tầm ảnh hưởng (range) = ${(m.range / 1000).toFixed(1)} km (${res.nPointsUsed} vị trí sau khi gộp điểm trùng).<br>`;
      } else {
        res = IdwCore.analyze(pts, cells, opt); cv = IdwCore.looCV(pts, opt);
      }
      nnq = IdwCore.nnDistanceQuantiles(pts, [0.5, 0.75, 0.9, 0.95]);
      const fullCv = !kr || (cv.nFoldsFailed === 0 && cv.n === res.prepared.pts.length); // Kriging: cần mọi fold khớp được variogram và mọi điểm có dự báo hợp lệ
      const trusted = fullCv && cv.skillScore !== null && cv.skillScore > 0.1; // R̂ chỉ dùng để xếp ưu tiên khi nội suy dự đoán tốt hơn nền
      if (!trusted) { res.cells.forEach((c) => (c.priority = false)); res.nPriority = 0; }
      const ptsHash = await sha256Hex(stableStringify(pts.map((p) => [p.code, p.lat, p.lng, p.v]).sort((a, b) => (a[0] > b[0] ? 1 : -1))));
      last = { method, res, cv, nnq, n: pts.length, cellM, opt, trusted, ptsHash, model: kr ? res.model : null };
      draw(res, grid, kr);
      const pr = res.cells.filter((c) => c.priority).sort((a, b) => b.est - a.est);
      const rule = kr ? `phần cấu trúc không gian chưa được dữ liệu giải thích (σ² − nugget)/sill ≥ ${opt.relVarThreshold}` : `cách điểm giám sát gần nhất &gt; ${opt.blindDistM} m`;
      out.innerHTML =
        `<b>${kr ? 'Kriging thường' : 'IDW'}</b> · <b>${pts.length}</b> điểm có R · lưới ${cellM / 1000} km: <b>${res.nCells}</b> ô trong ranh giới HCM${densNote}.<br>` + modelHtml +
        `Khoảng cách tới điểm giám sát gần nhất giữa các điểm (trung vị / P75 / P90 / P95): ${nnq.map((x) => Math.round(x) + ' m').join(' / ')}.<br>` +
        `<b>Ô mù</b> (${rule}${opt.minDensity > 0 ? ', mật độ dân cư ≥ ' + opt.minDensity + ' người/km²' : ''}): <b>${res.nBlind}</b> (${(100 * res.nBlind / res.nCells).toFixed(1)}%) · ` +
        `<b>mù ưu tiên</b> (R̂ ≥ ${res.rThreshold.toFixed(3)}, tứ phân vị 3 của R các điểm): <b style="color:#c0392b">${res.nPriority}</b>.<br>` +
        `Kiểm chứng ${kr ? 'chéo 5-fold (khớp lại variogram mỗi fold' + (cv.nFoldsFailed ? ', ' + cv.nFoldsFailed + ' fold lỗi' : '') + ')' : 'leave-one-out'}: RMSE = ${f3(cv.rmse)} · MAE = ${f3(cv.mae)} · RMSE nền (trung bình) = ${f3(cv.rmseBaseline)} · skill = <b>${cv.skillScore === null ? 'không xác định' : cv.skillScore.toFixed(2)}</b>` +
        (kr ? ` · z̄ = ${cv.zMean === null ? '—' : cv.zMean.toFixed(2)}, var(z) = ${cv.zVar === null ? '—' : cv.zVar.toFixed(2)} (lý tưởng 0 và 1)` : '') + ' ' +
        (trusted ? '(dự đoán tốt hơn nền)' : !fullCv ? '<span style="color:#c0392b">(kiểm chứng chéo KHÔNG đầy đủ: có fold không khớp được variogram hoặc thiếu dự báo → KHÔNG xếp ô mù ưu tiên)</span>' : '<span style="color:#c0392b">(KHÔNG tốt hơn dự đoán nền: R̂ không đáng tin nên KHÔNG xếp ô mù ưu tiên)</span>');
      $('idw-actions').style.display = 'block'; $('idw-top').innerHTML = pr.length
        ? '<table class="table table-sm"><thead><tr><th>#</th><th>Tâm ô (lat, lng)</th><th>R̂</th><th>' + (kr ? 'Chưa giải thích' : 'Cách điểm gần nhất (m)') + '</th><th>Mật độ (người/km²)</th></tr></thead><tbody>' +
          pr.slice(0, 15).map((c, i) => `<tr><td>${i + 1}</td><td>${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}</td><td>${c.est.toFixed(3)}</td><td>${kr ? c.relVar.toFixed(2) : Math.round(c.d1)}</td><td>${c.density == null ? '—' : Math.round(c.density)}</td></tr>`).join('') + '</tbody></table>'
        : 'Không có ô mù ưu tiên theo tham số hiện tại.';
    } catch (e) { console.error(e); out.innerHTML = '<i class="fa-solid fa-xmark ic-no"></i> Lỗi: ' + e.message; } finally { btn.disabled = false; }
  }

  function draw(res, grid, kr) {
    const map = riskMapLeaflet; if (!map) return;
    if (blindLayer) map.removeLayer(blindLayer);
    const rd = L.canvas({ padding: 0.3 }); blindLayer = L.layerGroup();
    res.cells.filter((c) => c.blind).forEach((c) => {
      L.rectangle([[c.lat - grid.dLat / 2, c.lng - grid.dLng / 2], [c.lat + grid.dLat / 2, c.lng + grid.dLng / 2]],
        { renderer: rd, stroke: false, fillColor: colorOf(c.est), fillOpacity: c.priority ? 0.7 : 0.25 })
        .bindPopup(`<b>Ô mù${c.priority ? ' ưu tiên' : ''}</b> (${kr ? 'Kriging' : 'IDW'})<br>R̂: ${f3(c.est)}<br>` + (kr ? `Chưa giải thích: ${f3(c.relVar)}<br>` : '') + `Cách điểm gần nhất: ${Math.round(c.d1)} m<br>Mật độ: ${c.density == null ? '—' : Math.round(c.density)} người/km²<br>Tâm: ${c.lat.toFixed(5)}, ${c.lng.toFixed(5)}`).addTo(blindLayer);
    });
    blindLayer.addTo(map);
  }
  function clearIdw() { if (blindLayer && typeof riskMapLeaflet !== 'undefined' && riskMapLeaflet) riskMapLeaflet.removeLayer(blindLayer); blindLayer = null; }

  function exportIdw() {
    if (!last) return; const kr = last.method === 'kriging';
    if (last.bo === '2026') {
      const xa = new Map(last.res.cells.map((c, i) => [c, last.xa[i]])), q = (v) => `"${String(v == null ? '' : v).replace(/"/g, '""')}"`;
      const t = '\ufeff' + [`# khoa,${last.khoa.id}`, `# sha256,${last.khoa.sha256}`, `# vung,${last.vung.join(' ')}`, `# D75_D90_D95_m,${last.r.D.map(Math.round).join(',')}`, 'thu_tu,lat,lng,phuong_xa,R_NC_noi_suy,cach_diem_gan_nhat_m,mat_do_nguoi_km2']
        .concat(last.r.xep.map((c, i) => [i + 1, c.lat.toFixed(5), c.lng.toFixed(5), q(xa.get(c)), c.est === null ? 'NA' : c.est.toFixed(4), Math.round(c.d1), Math.round(c.density)].join(','))).join('\r\n');
      const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([t], { type: 'text/csv;charset=utf-8' })); l.download = 'vung_mu_2026.csv'; l.click(); return;
    }
    const o = last.res.cells.filter((c) => c.blind).sort((a, b) => (b.priority - a.priority) || (b.est - a.est));
    const csv = '﻿' + ['phuong_phap,lat,lng,R_uoc_luong,sigma2_tuong_doi,cach_diem_gan_nhat_m,mat_do_nguoi_km2,mu_uu_tien'].concat(o.map((c) => [last.method, c.lat.toFixed(5), c.lng.toFixed(5), c.est.toFixed(4), kr ? c.relVar.toFixed(3) : '', Math.round(c.d1), c.density == null ? '' : Math.round(c.density), c.priority ? 1 : 0].join(','))).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'vung_mu_' + last.method + '.csv'; a.click();
  }
  let saving = false;
  async function saveIdw() {
    if (!last || saving || last.saved) return; saving = true; const snap = last; const { method, res, cv, nnq, n, cellM, opt, trusted, ptsHash, model } = snap;
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) { saving = false; showToast('error', 'Chưa đăng nhập'); return; }
    const sum = snap.bo === '2026' ? { bo: 'nk2026', khoa: { id: snap.khoa.id, sha256: snap.khoa.sha256 }, vung: snap.vung, cell_m: 500, options: snap.r.options, D_m: snap.r.D, n_diem: snap.r.n_diem, n_co_r_nc: snap.r.n_co_gia_tri, n_o: snap.r.nCells, n_o_mu: [snap.r.n75, snap.r.n90, snap.r.n95], loo_cv: snap.r.cv, xep_theo_noi_suy: snap.r.tin }
      : { phuong_phap: method, options: opt, cell_m: cellM, r_hat_tin_cay: trusted, points_sha256: ptsHash, n_diem: n, n_o: res.nCells, n_o_mu: res.nBlind, n_o_mu_uu_tien: res.nPriority, r_threshold: res.rThreshold, loo_cv: cv, nn_quantiles_m: nnq, variogram: model };
    const { error } = await supabaseClient.from('analysis_runs').insert({ run_time: new Date().toISOString(), nguoi_thuc_hien: user.email,
      mo_ta: snap.bo === '2026' ? 'Nghiên cứu 2026 - Vùng mù của vùng thử nghiệm' : 'Phụ trợ - ' + (method === 'kriging' ? 'Kriging' : 'IDW') + ' dò vùng mù giám sát (không tham gia điểm R)', data_checksum: await sha256Hex(stableStringify(sum)), n_diem: snap.bo === '2026' ? snap.r.n_diem : n, n_khong_dat: null, ket_qua_kiem_dinh: sum, phien_ban_thu_vien: { idw_core: '1.0', kriging_core: '1.0' } });
    saving = false; if (!error) snap.saved = true;
    showToast(error ? 'error' : 'success', error ? 'Không lưu được: ' + error.message : 'Đã lưu bằng chứng vào analysis_runs');
  }
  Object.assign(window, { runIdwBlind, clearIdw, exportIdw, saveIdw, syncBlindBo: syncBo, syncBlindMethodUi: syncMethodUi });
})();

// Giao diện dò "vùng mù giám sát" bằng nội suy IDW hoặc Kriging thường, trong modal Bản đồ ưu tiên (admin).
// Tính toán ở idw-core.js và kriging-core.js (có test). Vai trò PHỤ TRỢ theo đề cương: không ghi vào điểm R, không ghi vào monitoring_points,
// không dùng chung lớp/hàm nội suy theo thông số của bản đồ chính (idwLayer/updateIDW). Chỉ ghi 1 dòng analysis_runs khi bấm "Lưu bằng chứng".
(function () {
  const $ = (id) => document.getElementById(id);
  let last = null, blindLayer = null;
  const num = (id, d) => { const v = parseFloat($(id).value); return isFinite(v) ? v : d; };
  const colorOf = (v) => (v >= 0.75 ? '#c0392b' : v >= 0.5 ? '#e67e22' : v >= 0.25 ? '#f1c40f' : '#27ae60');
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

  async function runIdwBlind() {
    const btn = $('idw-run'), out = $('idw-summary'); btn.disabled = true; out.innerHTML = '⏳ Đang tải điểm R…'; last = null; $('idw-actions').style.display = 'none'; clearIdw();
    try {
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
    const o = last.res.cells.filter((c) => c.blind).sort((a, b) => (b.priority - a.priority) || (b.est - a.est));
    const csv = '﻿' + ['phuong_phap,lat,lng,R_uoc_luong,sigma2_tuong_doi,cach_diem_gan_nhat_m,mat_do_nguoi_km2,mu_uu_tien'].concat(o.map((c) => [last.method, c.lat.toFixed(5), c.lng.toFixed(5), c.est.toFixed(4), kr ? c.relVar.toFixed(3) : '', Math.round(c.d1), c.density == null ? '' : Math.round(c.density), c.priority ? 1 : 0].join(','))).join('\r\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = 'vung_mu_' + last.method + '.csv'; a.click();
  }
  let saving = false;
  async function saveIdw() {
    if (!last || saving || last.saved) return; saving = true; const snap = last; const { method, res, cv, nnq, n, cellM, opt, trusted, ptsHash, model } = snap;
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) { saving = false; showToast('error', 'Chưa đăng nhập'); return; }
    const sum = { phuong_phap: method, options: opt, cell_m: cellM, r_hat_tin_cay: trusted, points_sha256: ptsHash, n_diem: n, n_o: res.nCells, n_o_mu: res.nBlind, n_o_mu_uu_tien: res.nPriority, r_threshold: res.rThreshold, loo_cv: cv, nn_quantiles_m: nnq, variogram: model };
    const { error } = await supabaseClient.from('analysis_runs').insert({ run_time: new Date().toISOString(), nguoi_thuc_hien: user.email,
      mo_ta: 'Phụ trợ - ' + (method === 'kriging' ? 'Kriging' : 'IDW') + ' dò vùng mù giám sát (không tham gia điểm R)', data_checksum: await sha256Hex(stableStringify(sum)), n_diem: n, n_khong_dat: null, ket_qua_kiem_dinh: sum, phien_ban_thu_vien: { idw_core: '1.0', kriging_core: '1.0' } });
    saving = false; if (!error) snap.saved = true;
    showToast(error ? 'error' : 'success', error ? 'Không lưu được: ' + error.message : 'Đã lưu bằng chứng vào analysis_runs');
  }
  Object.assign(window, { runIdwBlind, clearIdw, exportIdw, saveIdw, syncBlindMethodUi: syncMethodUi });
})();

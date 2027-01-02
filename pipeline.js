// Bảng điều phối quy trình nghiên cứu (admin): nhập CSV Delphi vòng 1, link gửi chuyên gia, chạy tự động các bước kế tiếp.
// Dừng ở 2 điểm cần người duyệt (chốt KAMET, lưu trọng số) và ở các bước chờ chuyên gia nộp phiếu. Dùng lại các hàm của app.js.
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICON = { done: '<i class="fa-solid fa-check-circle ic-ok"></i>', ready: '<span class="dot dot-pass"></span>', gate: '<i class="fa-solid fa-circle-info"></i>', waiting: '<i class="fa-solid fa-spinner"></i>', blocked: '<i class="fa-solid fa-lock"></i>' };
  const LABEL = { done: 'Xong', ready: 'Sẵn sàng (tự chạy)', gate: 'Chờ bạn duyệt', waiting: 'Chờ chuyên gia', blocked: 'Chưa đủ điều kiện' };
  const NHOM_CG = [['', 'Chưa ghi'], ['cap_nuoc', 'Cấp nước'], ['y_te', 'Y tế'], ['doc_lap', 'Độc lập']];
  let busy = false;
  const ms = (t) => (t ? Date.parse(t) : null);
  const maxMs = (a) => a.reduce((m, t) => (t && (m == null || Date.parse(t) > m) ? Date.parse(t) : m), null);

  async function gatherState() {
    const q = (p) => p.then((r) => { if (r.error) throw r.error; return r.data || []; });
    const [experts, resp, crit, ahp, weights, runs, bo] = await Promise.all([
      q(supabaseClient.from('delphi_experts').select('ma_chuyen_gia, active')),
      fetchAllRows('delphi_responses', 'ma_chuyen_gia, vong, ma_tieu_chi', (x) => x.order('id')),
      q(supabaseClient.from('delphi_criteria').select('ma_tieu_chi, nhom, trang_thai, vqi').order('thu_tu')),
      q(supabaseClient.from('ahp_submissions').select('ma_chuyen_gia, ma_tran_key, items, cr, lan_nop, thoi_gian')),
      q(supabaseClient.from('criteria_weights').select('updated_at')),
      q(supabaseClient.from('analysis_runs').select('run_time, mo_ta').order('run_time', { ascending: false }).limit(200)),
      q(supabaseClient.from('research_datasets').select('chot_ahp_luc, danh_sach_ahp').eq('loai', 'chinh')),
    ]);
    const { count } = await supabaseClient.from('monitoring_points').select('point_code', { count: 'exact', head: true }).not('diem_r', 'is', null);
    const byVong = (v) => [...new Set(resp.filter((r) => r.vong === v).map((r) => r.ma_chuyen_gia))];
    const lastRun = (prefix) => maxMs(runs.filter((r) => String(r.mo_ta || '').startsWith(prefix)).map((r) => r.run_time));
    const criteria = crit.map((c) => ({ ma: c.ma_tieu_chi, nhom: c.nhom, trang_thai: c.trang_thai, vqi: c.vqi }));
    return {
      experts: experts.map((e) => ({ ma: e.ma_chuyen_gia, active: e.active })), r1: byVong(1), r2: byVong(2),
      r2cells: resp.filter((r) => r.vong === 2).map((r) => r.ma_chuyen_gia + '|' + r.ma_tieu_chi),
      criteria, chotAhpAt: PipelineCore.chotAhp(bo, criteria),
      ahpSubs: ahp.map((a) => ({ ma: a.ma_chuyen_gia, key: a.ma_tran_key, items: (a.items || []).map((i) => i.ma_tieu_chi), cr: Number(a.cr), lan: a.lan_nop })), lastAhpAt: maxMs(ahp.map((a) => a.thoi_gian)),
      weightsCount: weights.length, weightsAt: maxMs(weights.map((w) => w.updated_at)),
      pointsWithR: count || 0, lastScoringAt: lastRun('Module 3'), lastValidationAt: lastRun('Module 4'),
    };
  }

  function renderSteps(a) {
    $('pl-steps').innerHTML = a.steps.map((s) => `<div class="pl-step pl-${s.status}"><div class="pl-ic">${ICON[s.status]}</div><div><b>${esc(s.title)}</b> <span class="pl-chip">${LABEL[s.status]}</span><div class="pl-detail">${esc(s.detail)}</div></div></div>`).join('');
    $('pl-next').innerHTML = a.next ? `<b>Bước tiếp theo:</b> ${esc(a.next.title)} — ${esc(a.next.detail)}` : '<b>Tất cả các bước đã xong.</b>';
  }
  function log(msg) { const e = $('pl-log'); e.innerHTML += `<div>${new Date().toLocaleTimeString('vi-VN')} · ${esc(msg)}</div>`; e.scrollTop = e.scrollHeight; }

  async function refreshPipeline() {
    try { renderSteps(PipelineCore.assess(await gatherState())); }
    catch (e) { $('pl-steps').innerHTML = `<div class="text-danger">Không đọc được trạng thái (cần đăng nhập admin): ${esc(e.message)}</div>`; }
  }
  function openPipelineModal() { $('modal-pipeline').style.display = 'block'; return runPipelineAuto(true); }
  function closePipelineModal() { $('modal-pipeline').style.display = 'none'; }

  // ---------- Nhập CSV Delphi vòng 1 ----------
  async function importDelphiCsv(input) {
    const file = input.files && input.files[0]; input.value = '';
    if (!file) return;
    try {
      const [{ data: ex, error: e1 }, { data: crit, error: e2 }] = await Promise.all([
        supabaseClient.from('delphi_experts').select('ma_chuyen_gia'),
        supabaseClient.from('delphi_criteria').select('ma_tieu_chi, ten_tieu_chi, nhom, thu_tu').order('thu_tu'),
      ]);
      if (e1 || e2) throw e1 || e2;
      const res = DelphiImportCore.convert(await file.text(), 1, ex.map((x) => x.ma_chuyen_gia), crit, { byOrder: $('pl-byorder').checked });
      if (res.errors.length) {
        log('CSV có lỗi, CHƯA nhập gì.');
        return Swal.fire({ icon: 'error', title: 'CSV chưa hợp lệ — chưa nhập gì', html: '<div style="text-align:left;max-height:260px;overflow:auto;font-size:13px">' + res.errors.slice(0, 30).map((m) => '• ' + esc(m)).join('<br>') + (res.errors.length > 30 ? `<br>… và ${res.errors.length - 30} lỗi khác` : '') + '</div>' });
      }
      const { data: cst, error: e3 } = await supabaseClient.from('delphi_criteria').select('trang_thai');
      if (e3) throw e3;
      const judged = (cst || []).some((c) => c.trang_thai !== 'ung_vien');
      const ok = await Swal.fire({
        icon: judged ? 'warning' : 'question', title: 'Nhập Delphi vòng 1?', showCancelButton: true, confirmButtonText: judged ? 'Nhập và đặt lại KAMET' : 'Nhập', cancelButtonText: 'Hủy',
        html: `<b>${res.experts.length}</b> chuyên gia (${esc(res.experts.join(', '))}) × ${crit.length} tiêu chí = <b>${res.records.length}</b> dòng vào <code>delphi_responses</code> (vòng 1).<br><small>Chỉ lấy mã chuyên gia và điểm; họ tên, đơn vị, ý kiến tự do không được lưu. Mã đã có điểm vòng 1 sẽ bị ghi đè.</small>` +
          (judged ? '<br><br><b style="color:#c0392b">KAMET đã được chốt trước đó.</b> Điểm vòng 1 thay đổi nên kết quả chốt cũ không còn đúng: tiêu chí sẽ được đặt lại về "ứng viên" để duyệt lại. Phiếu vòng 2 đã nộp vẫn còn trong bảng nên hãy kiểm tra lại trước khi chốt.' : ''),
      });
      if (!ok.isConfirmed) return;
      // 1 yêu cầu duy nhất (một giao dịch): hoặc ghi đủ tất cả, hoặc không ghi gì
      const { error } = await supabaseClient.from('delphi_responses').upsert(res.records, { onConflict: 'ma_chuyen_gia,vong,ma_tieu_chi' });
      if (error) throw error;
      if (judged) {
        const { error: e4 } = await supabaseClient.from('delphi_criteria').update({ trang_thai: 'ung_vien', mqi: null, mdqi: null, qqi: null, vqi: null, doi_toi_da: null, icvi: null, mqi_kha_thi: null, ty_le_chua_co_dl: null }).not('ma_tieu_chi', 'is', null);
        if (e4) throw new Error('Đã nhập điểm nhưng chưa đặt lại KAMET được: ' + e4.message + '. Hãy chạy KAMET và chốt lại thủ công.');
        log('Đã đặt lại KAMET về "ứng viên" vì điểm vòng 1 thay đổi.');
      }
      log(`Đã nhập vòng 1: ${res.experts.length} chuyên gia, ${res.records.length} dòng.`);
      showToast('success', 'Đã nhập Delphi vòng 1');
      await refreshPipeline();
    } catch (e) { console.error(e); log('Lỗi nhập CSV: ' + e.message); showToast('error', 'Lỗi nhập CSV: ' + e.message); }
  }

  // ---------- Link gửi chuyên gia ----------
  async function showExpertLinks() {
    const [{ data, error }, { data: nh, error: e2 }, ph] = await Promise.all([supabaseClient.rpc('delphi_admin_links'),
      supabaseClient.from('delphi_experts').select('ma_chuyen_gia, nhom_chuyen_gia'), fetchAllRows('delphi_responses', 'ma_chuyen_gia, vong', (x) => x.order('id'))]).catch((e) => [{ error: e }, {}, []]);
    if (error || e2) return showToast('error', 'Không lấy được link: ' + (error || e2).message);
    const nhom = Object.fromEntries(nh.map((x) => [x.ma_chuyen_gia, x.nhom_chuyen_gia]));
    const coCau = [['Đang bật', data.filter((r) => r.active).map((r) => r.ma_chuyen_gia)], ...[1, 2].map((v) => ['Đã nộp vòng ' + v, [...new Set(ph.filter((x) => x.vong === v).map((x) => x.ma_chuyen_gia))]])]
      .filter(([, ds]) => ds.length).map(([ten, ds]) => { const c = PipelineCore.coCauNhom(ds.map((ma) => ({ ma, nhom: nhom[ma] })));
        return `<div style="font-size:13px${c.vuot ? ';color:#c0392b' : ''}">${ten}: ${c.n} người, nhóm cấp nước ${c.capNuoc}${c.vuot ? ' <b>(vượt 1/3, trái mục 2.3.2 của đề cương)</b>' : ''}${c.chuaGhi ? `; <b>${c.chuaGhi} người chưa ghi nhóm</b>` : ''}</div>`; }).join('');
    const base = (f) => new URL(f, location.href).href.split('#')[0].split('?')[0];
    $('pl-links').innerHTML = '<div class="pl-warn"><i class="fa-solid fa-triangle-exclamation ic-warn"></i> Link vòng 2 chứa <b>mã bí mật</b> của từng chuyên gia: chỉ gửi riêng cho đúng người, không đăng công khai.</div>' +
      coCau + '<table class="table table-sm"><thead><tr><th>Mã</th><th>Nhóm</th><th>Đang bật</th><th>Vòng 2</th><th>AHP</th></tr></thead><tbody>' +
      data.map((r) => `<tr><td>${esc(r.ma_chuyen_gia)}</td><td><select aria-label="Nhóm của ${esc(r.ma_chuyen_gia)}" onchange="plSetNhom('${esc(r.ma_chuyen_gia)}', this.value)">${NHOM_CG.map(([v, t]) => `<option value="${v}" ${(nhom[r.ma_chuyen_gia] || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></td><td><input type="checkbox" ${r.active ? 'checked' : ''} onchange="plSetActive('${esc(r.ma_chuyen_gia)}', this.checked)"></td>
        <td><button class="btn-secondary" style="margin:0;padding:2px 8px" onclick="plCopy('${esc(base('delphi.html'))}#expert=${esc(r.ma_chuyen_gia)}&k=${esc(r.token)}')">Sao chép</button></td>
        <td><button class="btn-secondary" style="margin:0;padding:2px 8px" onclick="plCopy('${esc(base('ahp.html'))}#expert=${esc(r.ma_chuyen_gia)}&k=${esc(r.token)}')">Sao chép</button></td></tr>`).join('') + '</tbody></table>' +
      '<div style="font-size:12px;color:#666">Chuyên gia chỉ mở được link khi ô <b>Đang bật</b> được chọn. Bật khi bắt đầu thu phiếu, tắt khi đóng.</div>';
  }
  async function plSetNhom(ma, v) {
    const { error } = await supabaseClient.from('delphi_experts').update({ nhom_chuyen_gia: v || null }).eq('ma_chuyen_gia', ma);
    if (error) showToast('error', error.message);
    return showExpertLinks();
  }
  async function plSetActive(ma, on) {
    const { error } = await supabaseClient.from('delphi_experts').update({ active: on }).eq('ma_chuyen_gia', ma);
    if (error) showToast('error', error.message); else { log(`${ma}: ${on ? 'bật' : 'tắt'}`); refreshPipeline(); showExpertLinks(); }
  }
  async function plCopy(text) { try { await navigator.clipboard.writeText(text); showToast('success', 'Đã sao chép link'); } catch (e) { prompt('Sao chép link:', text); } }

  // Các bước ghi nhiều dữ liệu qua mạng thỉnh thoảng gặp lỗi 502 tạm thời: thử lại 1 lần (các bước đều ghi idempotent: upsert/ghi đè).
  async function withRetry(fn, name) {
    if (await fn()) return true;
    log(name + ' lỗi, thử lại sau 4 giây…'); await new Promise((r) => setTimeout(r, 4000));
    return fn();
  }

  // ---------- Chạy tự động ----------
  // chiTuChay: mở bảng thì chỉ chạy các bước tính toán, dừng trước điểm cần duyệt
  async function runPipelineAuto(chiTuChay) {
    if (busy) return; busy = true; $('pl-run').disabled = true; let prevKey = null;
    try {
      for (let i = 0; i < 12; i++) {
        const a = PipelineCore.assess(await gatherState()); renderSteps(a); const n = a.next;
        if (chiTuChay && !PipelineCore.tuChay(n)) break;
        if (!n) { log('Tất cả các bước đã xong.'); break; }
        const key = n.id + ':' + n.status;
        if (key === prevKey) { log('Bước "' + n.title + '" chưa tiến triển (bạn hủy hoặc có lỗi). Dừng.'); break; }
        prevKey = key;
        if (n.id === 'import1') { log('Chờ bạn chọn file CSV vòng 1.'); break; }
        if (n.status === 'waiting' || n.status === 'blocked') { log(n.title + ': ' + n.detail); break; }
        if (n.id === 'kamet') { log('Tính KAMET, chờ bạn duyệt để chốt…'); if (!(await loadKametAnalysis())) { log('Không tải được dữ liệu KAMET. Dừng.'); break; } await commitKametResults(); continue; }
        if (n.id === 'weights') { log('Tổng hợp AHP, chờ bạn duyệt để lưu…'); if (!(await loadAhpAggregate())) { log('Không tổng hợp được AHP. Dừng.'); break; } await saveCriteriaWeights(); continue; }
        if (n.id === 'scoring') { log('Gộp mẫu và chấm điểm R…'); if (!(await withRetry(runAggregateSamplesToPoints, 'Gộp mẫu'))) { log('Gộp mẫu thất bại. Không chấm điểm trên dữ liệu dở dang. Dừng.'); break; } if (!(await withRetry(runRiskScoring, 'Chấm điểm R'))) { log('Chấm điểm R thất bại hoặc chưa đủ thuộc tính. Dừng.'); break; } continue; }
        if (n.id === 'validation') { log('Kiểm chứng thống kê (có thể mất tới 1 phút)…'); if (!(await withRetry(runStatisticalValidation, 'Kiểm chứng'))) { log('Kiểm chứng thất bại. Dừng.'); break; } continue; }
        if (n.id === 'report') { log('Đã sẵn sàng: mở tab Kết quả nghiên cứu để xuất báo cáo.'); break; }
      }
    } catch (e) { console.error(e); log('Lỗi: ' + e.message); showToast('error', e.message); }
    finally { busy = false; $('pl-run').disabled = false; await refreshPipeline(); }
  }

  Object.assign(window, { openPipelineModal, closePipelineModal, importDelphiCsv, showExpertLinks, plSetNhom, plSetActive, plCopy, runPipelineAuto, refreshPipeline });
})();

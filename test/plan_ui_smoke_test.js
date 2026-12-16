// Smoke test plan-ui.js với DOM và Supabase GIẢ (không gọi mạng, không đụng DB thật).
// Chạy: node test/plan_ui_smoke_test.js
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const assert = require('node:assert');
const ScoringCore = require('../scoring-core.js');
const PlannerCore = require('../planner-core.js');

// ---- DOM giả ----
const els = {};
const el = (id) => (els[id] = els[id] || { id, value: '', innerHTML: '', style: {}, dataset: {}, querySelectorAll: () => [], disabled: false });
const document = { getElementById: el, querySelectorAll: () => [] };

// ---- dữ liệu tổng hợp ----
const M = 1 / 111320;
const base = [];
for (let i = 0; i < 24; i++) {
  const u2 = i >= 12;
  base.push({
    point_code: 'P' + String(i).padStart(2, '0'), lat: 10.7 + (i % 12) * 0.01, lng: (u2 ? 106.9 : 106.6) + Math.floor(i / 12) * 0,
    ma_xa: u2 ? '70105069' : '70101063', do_tin_cay_toa_do: 'goc',
    vi_tri_mang: ['Đầu', 'Giữa', 'Cuối'][i % 3], ap_luc_yeu: i % 4 === 0, water_age_gio: (i * 7) % 40,
  });
}
const tables = {
  criteria_weights: [{ ma_tieu_chi: 'KN01', w_toan_cuc: 0.5 }, { ma_tieu_chi: 'KN02', w_toan_cuc: 0.3 }, { ma_tieu_chi: 'KN03', w_toan_cuc: 0.2 }],
  water_units: [{ unit_code: 'u1', ten_don_vi: 'Đơn vị 1' }, { unit_code: 'u2', ten_don_vi: 'Đơn vị 2' }],
  ward_water_unit: [{ ma_xa: '70101063', unit_code: 'u1', la_chinh: true }, { ma_xa: '70105069', unit_code: 'u2', la_chinh: true }, { ma_xa: '70101063', unit_code: 'u2', la_chinh: false }],
  sampling_quota_config: [
    { nam_ke_hoach: 2027, unit_code: 'u1', tong_mau_dinh_muc: 4, min_dau: 1, min_giua: 1, min_cuoi: 1 },
    { nam_ke_hoach: 2027, unit_code: 'u2', tong_mau_dinh_muc: 3, min_dau: 1, min_giua: 0, min_cuoi: 1 },
  ],
  water_source_stations: [], point_attribute_versions: [], point_attributes: base,
  water_reports: [], v_csccn: [], hcm_ward_stats: [], sampling_capacity_tiers: [],
  analysis_runs: [{ run_time: 'x', ket_qua_kiem_dinh: { normalization_params: { KN03: { min: 0, max: 40, n: 24 } }, roc_auc: { youden: { threshold: 0.4 } } } }],
};
const calls = [], failTables = {}, failOnce = {}, selects = [], hold = {};
function query(table) {
  const q = { _t: table };
  ['eq', 'like', 'order', 'limit', 'gte', 'lte', 'not'].forEach((m) => (q[m] = () => q));
  q.select = (cols) => { selects.push([table, cols]); q._sel = cols; return q; };
  q.range = (a, b) => ({ then: (ok) => ok({ data: (tables[table] || []).slice(a, b + 1), error: null }) });
  q.insert = async (rows) => { calls.push(['insert', table, rows]); return { error: null }; };
  q.upsert = async (rows, opts) => { calls.push(['upsert', table, rows, opts]); return { error: null }; };
  q.delete = () => { calls.push(['delete', table]); return q; };
  q.then = (ok) => {
    if (hold[table] && !q._released) return hold[table].then(() => { q._released = true; return q.then(ok); }); // giữ truy vấn đến khi test nhả
    if (failOnce[table]) { const e = failOnce[table]; delete failOnce[table]; return ok({ data: null, error: e }); }
    if (failTables[table]) return ok({ data: null, error: new Error(failTables[table]) });
    let rows = tables[table] || [];
    const m = table === 'analysis_runs' && /(\w+):ket_qua_kiem_dinh->([\w>-]+)/.exec(q._sel || ''); // giả lập đường dẫn JSON của PostgREST
    if (m) rows = rows.map((r) => ({ run_time: r.run_time, [m[1]]: m[2].split('->').reduce((o, k) => (o == null ? null : o[k] === undefined ? null : o[k]), r.ket_qua_kiem_dinh) }));
    return ok({ data: rows, error: null });
  };
  return q;
}
const supabaseClient = {
  from: query,
  auth: { getUser: async () => ({ data: { user: { email: 'admin@test' } } }) },
  rpc: async (fn, args) => {
    calls.push(['rpc', fn]);
    if (fn === 'plan_assign_wards') return { data: args.in_lat.map((_, i) => ({ idx: i + 1, ma_xa: i % 2 ? '70101063' : '70105069', phuong_phap: 'tam_gan_nhat' })), error: null };
    if (fn === 'plan_enrich_points') return { data: args.in_lat.map((_, i) => ({ idx: i + 1, mat_do_dan_cu: 5000, gan_co_so_nhay_cam: i % 3 === 0, gan_o_nhiem: false, vung_mu: false, khoang_cach_diem: 800 })), error: null };
    return { data: null, error: new Error('rpc lạ') };
  },
};
const noop = () => ({ addTo: () => noop(), bindPopup: () => noop(), setView: () => noop(), removeLayer() {}, invalidateSize() {}, fitBounds() {}, getLayers: () => [], getBounds: () => ({ isValid: () => false }) });
const L = { map: noop, tileLayer: noop, layerGroup: noop, circleMarker: noop, featureGroup: noop };
async function fetchAllRows(t, s, f) { selects.push([t, s]); if (failOnce[t]) { const e = failOnce[t]; delete failOnce[t]; throw e; } if (failTables[t]) throw new Error(failTables[t]); const q = query(t); if (typeof f === 'function') f(q); const { data } = await new Promise((r) => q.range(0, 999).then(r)); return data; }

const sandbox = {
  document, supabaseClient, L, ScoringCore, PlannerCore, InitCore: require('../init-core.js'), fetchAllRows, console,
  escapeHtml: (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  showToast: (k, m) => { if (k === 'error') toasts.push(m); else okToasts.push(m); },
  stableStringify: JSON.stringify, sha256Hex: async (s) => 'sha256:' + s.length, loadLib: async () => {}, setTimeout: (f) => f(),
  window: {}, MIN_CRITERIA_COVERAGE: 0.5, XLSX: null,
  localStorage: (() => { const m = {}; const d = (n, f) => Object.defineProperty(m, n, { value: f, enumerable: false }); d('getItem', (k) => (Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null)); d('setItem', (k, v) => { m[k] = String(v); }); d('removeItem', (k) => { delete m[k]; }); return m; })(),
};
const toasts = [], okToasts = [];
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'plan-ui.js'), 'utf8'), sandbox);
const W = sandbox.window;
// Các test cũ giả định mỗi lần mở modal đọc lại DB: bọc để xóa cache danh mục trước mỗi lần mở. Test cache dùng W.openPlanModalCached (hàm thật).
W.openPlanModalCached = W.openPlanModal; W.openPlanModal = (...a) => { W.planCatalogCache.clear(); return W.openPlanModalCached(...a); };

let pass = 0, fail = 0;
async function t(name, fn) { try { W.planCatalogCache.clear(); await fn(); pass++; console.log('  ✓ ' + name); } catch (e) { fail++; console.log('  ✗ ' + name + '\n      ' + String(e.message).split('\n')[0]); } }

(async () => {
  el('plan-year').value = '2027'; el('plan-dmin').value = '500'; el('plan-tol').value = '40'; el('plan-lambda').value = '0'; el('plan-th').value = 'youden'; el('plan-k').value = '';
  await t('mở modal nạp ngữ cảnh và vẽ bảng định mức', async () => {
    el('plan-mode').value = 'A'; await W.openPlanModal();
    assert.ok(el('modal-plan').style.display === 'block');
    assert.ok(el('plan-quota').innerHTML.includes('Đơn vị 1'));
    assert.ok(el('plan-status').innerHTML.includes('Đã tải'), el('plan-status').innerHTML);
  });
  await t('chế độ A: đề xuất đủ 7 điểm, đủ định mức', async () => {
    el('plan-mode').value = 'A'; await W.runPlan();
    assert.ok(el('plan-result').innerHTML.includes('Đề xuất 7 điểm'), el('plan-status').innerHTML + ' | ' + el('plan-result').innerHTML.slice(0, 300));
    assert.ok(el('plan-result').innerHTML.includes('đủ định mức'));
    assert.ok(el('plan-actions').style.display === '');
  });
  await t('vùng kết quả: hiện bản đồ + cuộn khi chạy, ẩn lại khi xóa bộ nhớ đệm', async () => {
    let scrolled = 0; el('plan-result').scrollIntoView = (o) => { if (o && o.behavior === 'smooth') scrolled++; };
    el('plan-mode').value = 'A'; await W.runPlan();
    assert.ok(el('plan-result').innerHTML.length > 0 && el('plan-map').style.display === 'block', 'phải hiện kết quả và bản đồ');
    assert.strictEqual(scrolled, 1, 'phải cuộn mượt tới kết quả');
    W.clearPlanCache();
    assert.strictEqual(el('plan-result').innerHTML, ''); assert.strictEqual(el('plan-map').style.display, 'none'); assert.strictEqual(el('plan-actions').style.display, 'none');
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
    assert.ok(/#modal-plan #plan-result:empty\s*\{\s*display:\s*none/.test(html) && /id="plan-map"[^>]*display: none/.test(html) && /#modal-plan \.gis-modal-content\s*\{[^}]*max-height:\s*90vh/.test(html), 'CSS ôm sát nội dung');
  });
  await t('chế độ A: không có định mức thì báo lỗi rõ ràng', async () => {
    const keep = tables.sampling_quota_config; tables.sampling_quota_config = [];
    await W.openPlanModal(); await W.runPlan();
    assert.ok(el('plan-status').innerHTML.includes('Chưa có định mức'), el('plan-status').innerHTML);
    tables.sampling_quota_config = keep; await W.openPlanModal();
  });
  await t('chế độ B: đánh giá + hoán đổi, thấy bảng kết quả', async () => {
    el('plan-mode').value = 'B';
    el('plan-input').value = ['lat,lng,vi_tri_mang', '10.70000,106.60000,Đầu', '10.70020,106.60000,Giữa', '10.71000,106.60000,Cuối', '10.72000,106.60000,Giữa', '10.70000,106.90000,Đầu', '10.72000,106.90000,Cuối', '10.73000,106.90000,Giữa'].join('\n');
    await W.runPlan();
    const h = el('plan-result').innerHTML;
    assert.ok(h.includes('Kế hoạch nhập 7 điểm'), el('plan-status').innerHTML + ' | ' + h.slice(0, 300));
    assert.ok(h.includes('Đề xuất hoán đổi'));
  });
  await t('chế độ B: dữ liệu nhập lỗi bị chặn, không gọi hoán đổi', async () => {
    el('plan-input').value = 'abc,def'; await W.runPlan();
    assert.ok(el('plan-status').innerHTML.includes('Dữ liệu nhập lỗi'), el('plan-status').innerHTML);
  });
  await t('chống XSS: mã điểm/đơn vị được escape khi hiển thị', async () => {
    const keep = Object.assign({}, base[0]);
    Object.assign(base[0], { point_code: '<img src=x onerror=alert(1)>', vi_tri_mang: 'Cuối', ap_luc_yeu: true, water_age_gio: 40 }); // R cao nhất => chắc chắn được chọn
    el('plan-mode').value = 'A'; await W.openPlanModal(); await W.runPlan();
    const h = el('plan-result').innerHTML;
    assert.ok(h.includes('&lt;img src=x'), 'điểm độc hại phải xuất hiện ở dạng đã escape');
    assert.ok(!h.includes('<img src=x'), 'chưa escape');
    Object.assign(base[0], keep);
  });
  await t('lưu kế hoạch ghi đúng vào sampling_plans, không đụng bảng nghiên cứu', async () => {
    el('plan-mode').value = 'A'; await W.openPlanModal(); await W.runPlan(); calls.length = 0;
    await W.savePlanRun();
    const ins = calls.filter((c) => c[0] === 'insert');
    assert.deepStrictEqual(ins.map((c) => c[1]), ['sampling_plans']);
    assert.ok(ins[0][2].norm_params && ins[0][2].trong_so && ins[0][2].ket_qua.chon.length === 7);
    assert.ok(!calls.some((c) => ['point_attributes', 'monitoring_points', 'analysis_runs'].includes(c[1]) && c[0] !== 'rpc'));
  });
  await t('thiếu migration: báo hướng dẫn thay vì treo', async () => {
    const orig = supabaseClient.from;
    supabaseClient.from = (tb) => (tb === 'water_units' ? { select: () => ({ order: () => ({ then: (ok) => ok({ data: null, error: { message: 'relation "public.water_units" does not exist' } }) }) }) } : orig(tb));
    await W.openPlanModal();
    assert.ok(el('plan-status').innerHTML.includes('migration'), el('plan-status').innerHTML);
    supabaseClient.from = orig;
  });
  await t('chế độ B: dòng chỉ có tọa độ giữ vị trí mạng của điểm nền', async () => {
    el('plan-year').value = '2027'; el('plan-mode').value = 'B';
    const keepCode = base[0].point_code, code0 = ScoringCore.makePointCode(base[0].lat, base[0].lng);
    base[0].point_code = code0; // điểm nền có mã đúng theo tọa độ => nhập lat,lng sẽ trùng đúng điểm nền
    el('plan-input').value = '10.70000,106.60000\n10.71000,106.60000,Cuối';
    await W.openPlanModal(); await W.runPlan();
    const h = el('plan-result').innerHTML;
    base[0].point_code = keepCode;
    const row = h.split('<tr').find((r) => r.includes(code0));
    assert.ok(row && row.includes('Đầu') && !row.includes('Chưa xác định vị trí mạng'), row || h.slice(0, 300));
  });
  await t('ngưỡng Youden null: lùi về Q2, không thành 0', async () => {
    const keep = tables.analysis_runs[0].ket_qua_kiem_dinh.roc_auc.youden.threshold;
    tables.analysis_runs[0].ket_qua_kiem_dinh.roc_auc.youden.threshold = null;
    el('plan-th').value = 'youden'; el('plan-mode').value = 'A';
    await W.openPlanModal(); await W.runPlan();
    assert.ok(el('plan-result').innerHTML.includes('lùi về Q2'), el('plan-result').innerHTML.slice(0, 250));
    tables.analysis_runs[0].ket_qua_kiem_dinh.roc_auc.youden.threshold = keep;
  });
  await t('đổi năm mà chưa tải lại: không ghi định mức sang năm khác', async () => {
    await W.openPlanModal(); calls.length = 0; toasts.length = 0;
    el('plan-year').value = '2028';
    await W.savePlanQuota();
    assert.ok(!calls.some((c) => c[0] === 'upsert'), 'không được upsert');
    assert.ok(toasts.some((m) => m.includes('Năm kế hoạch đã đổi')), JSON.stringify(toasts));
    el('plan-year').value = '2027';
  });
  await t('thêm trạm nguồn: tọa độ trống bị từ chối', async () => {
    await W.openPlanModal(); calls.length = 0; toasts.length = 0;
    el('plan-stations').value = 'u1,Trạm A,,106.7';
    await W.savePlanStations();
    assert.ok(!calls.some((c) => c[0] === 'insert'), 'không được insert');
    assert.ok(toasts.length === 1);
  });
  await t('lưu kế hoạch dùng bản chụp lúc chạy, không dùng ngữ cảnh mới', async () => {
    el('plan-mode').value = 'A'; await W.openPlanModal(); await W.runPlan();
    const snapW = JSON.stringify(tables.criteria_weights);
    tables.criteria_weights = [{ ma_tieu_chi: 'KN01', w_toan_cuc: 1 }]; // đổi trọng số SAU khi chạy
    await W.openPlanModal(); // nạp lại ngữ cảnh
    calls.length = 0; await W.savePlanRun();
    const ins = calls.find((c) => c[0] === 'insert' && c[1] === 'sampling_plans');
    assert.strictEqual(JSON.stringify(ins[2].trong_so), snapW);
    tables.criteria_weights = JSON.parse(snapW);
  });
  await t('phường giáp ranh: dropdown đổi vùng, tính lại tổng hợp, không gọi lại RPC', async () => {
    el('plan-mode').value = 'A'; el('plan-th').value = 'q2'; await W.openPlanModal(); await W.runPlan();
    const h0 = el('plan-result').innerHTML;
    const m = h0.match(/class="plan-unit-sel" data-p="([^"]+)"/);
    assert.ok(m, 'phải có dropdown cho điểm giáp ranh');
    assert.ok(h0.includes('Tổng hợp theo đơn vị'), 'phải có bảng tổng hợp');
    const sum0 = h0.slice(h0.indexOf('Tổng hợp theo đơn vị'), h0.indexOf('Tổng hợp theo đơn vị') + 900);
    calls.length = 0;
    el('plan-result').onchange({ target: { classList: { contains: () => true }, dataset: { p: m[1] }, value: 'u2' } });
    const h1 = el('plan-result').innerHTML;
    assert.strictEqual(calls.filter((c) => c[0] === 'rpc').length, 0, 'không được gọi lại RPC');
    assert.ok(h1.slice(h1.indexOf('Tổng hợp theo đơn vị'), h1.indexOf('Tổng hợp theo đơn vị') + 900) !== sum0, 'tổng hợp phải đổi khi chuyển vùng');
    assert.ok(new RegExp('data-p="' + m[1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"[^>]*>\\s*<option value="u1">[^<]*</option><option value="u2" selected').test(h1), 'dropdown phải chọn u2');
    calls.length = 0; await W.savePlanRun();
    const ins = calls.find((c) => c[0] === 'insert' && c[1] === 'sampling_plans');
    assert.strictEqual(ins[2].tham_so.doi_don_vi[m[1]], 'u2');
  });
  await t('ngưỡng Q2 tính trên tập điểm năm kế hoạch (ghi rõ số điểm)', async () => {
    el('plan-mode').value = 'A'; el('plan-th').value = 'q2'; await W.openPlanModal(); await W.runPlan();
    assert.ok(/Q2\/Q3 tính trên \d+ điểm năm 2027/.test(el('plan-result').innerHTML), el('plan-result').innerHTML.slice(0, 300));
  });
  await t('Youden cao hơn Q3 của năm kế hoạch: hiện cảnh báo lệch phân bố', async () => {
    const y = tables.analysis_runs[0].ket_qua_kiem_dinh.roc_auc.youden; const keep = y.threshold; y.threshold = 0.99;
    el('plan-th').value = 'youden'; el('plan-mode').value = 'A'; await W.openPlanModal(); await W.runPlan();
    assert.ok(el('plan-result').innerHTML.includes('lệch phân bố'), el('plan-result').innerHTML.slice(0, 400));
    y.threshold = keep; el('plan-th').value = 'q2';
  });
  await t('đệm theo năm: lần mở lại không gọi lại plan_enrich_points', async () => {
    W.clearPlanCache(); await W.openPlanModal(); calls.length = 0; await W.runPlan();
    const first = calls.filter((c) => c[1] === 'plan_enrich_points').length; assert.ok(first >= 1, 'lần đầu phải gọi RPC');
    assert.ok(Object.keys(sandbox.localStorage).some((k) => k.startsWith('hcdcPlanCache2:2027')), 'phải lưu vào localStorage');
    await W.openPlanModal(); calls.length = 0; await W.runPlan();   // ctx mới, đọc lại đệm
    assert.strictEqual(calls.filter((c) => c[1] === 'plan_enrich_points').length, 0, 'lần hai phải dùng đệm');
  });
  await t('điểm nền thiếu ma_xa: thông báo dùng ma_xa tạm tính, không ghi point_attributes', async () => {
    W.clearPlanCache(); const keep = base[3].ma_xa; base[3].ma_xa = null;
    await W.openPlanModal(); calls.length = 0; await W.runPlan();
    base[3].ma_xa = keep;
    assert.ok(el('plan-result').innerHTML.includes('thiếu ma_xa'), el('plan-result').innerHTML.slice(0, 300));
    assert.ok(!calls.some((c) => c[1] === 'point_attributes' && c[0] !== 'rpc'));
  });
  await t('lưu kế hoạch giữ đúng lựa chọn đổi vùng dù đổi năm sau đó', async () => {
    el('plan-year').value = '2027'; el('plan-mode').value = 'A'; await W.openPlanModal(); await W.runPlan();
    const m = el('plan-result').innerHTML.match(/class="plan-unit-sel" data-p="([^"]+)"/); assert.ok(m);
    el('plan-result').onchange({ target: { classList: { contains: () => true }, dataset: { p: m[1] }, value: 'u2' } });
    await W.planYearChanged();            // xóa trạng thái đổi vùng hiện tại
    calls.length = 0; await W.savePlanRun();
    const ins = calls.find((c) => c[0] === 'insert' && c[1] === 'sampling_plans');
    assert.strictEqual(ins[2].tham_so.doi_don_vi[m[1]], 'u2');
  });

  // ---------- SPEC-007 ----------
  tables.hcm_ward_stats = [{ tenXa: 'Phường A', maXa: 70101063 }, { tenXa: 'Phường B', maXa: 70105069 }];
  tables.v_csccn = [
    { id: 'c1', csccn_name: 'Trạm nhỏ', capacity: 500, ward_commune: 'Phường A ', lat: 10.8, lng: 106.7 },
    { id: 'c2', csccn_name: 'Nhà máy lớn', capacity: 20000, ward_commune: 'Phường B', lat: 10.9, lng: 106.8 },
    { id: 'c3', csccn_name: 'Cơ sở Bình Dương', capacity: 3000, ward_commune: 'Xã Bình Cơ', lat: 11.0, lng: 106.6 },
    { id: 'c4', csccn_name: '<img src=x onerror=alert(1)>', capacity: 800, ward_commune: 'Phường B', lat: 10.85, lng: 106.75 },
    { id: 'c5', csccn_name: 'Tọa độ lỗi', capacity: 9000, ward_commune: 'Phường B', lat: null, lng: null },
    { id: 'c6', csccn_name: 'Thiếu công suất', capacity: null, ward_commune: 'Phường B', lat: 10.95, lng: 106.85 },
  ];
  await t('SPEC-007: nạp v_csccn, đếm trạng thái, chống XSS, bỏ chọn sẵn ngoài danh mục và tọa độ lỗi', async () => {
    el('plan-year').value = '2027'; await W.openPlanModal(); calls.length = 0; toasts.length = 0;
    await W.loadCsccnPreview();
    const h = el('plan-csccn').innerHTML;
    assert.ok(h.includes('6 cơ sở: 4 khớp 1 vùng, 1 giáp ranh, 1 ngoài danh mục'), h.slice(0, 200));
    assert.ok(!h.includes('<img src=x'), 'phải escape tên cơ sở');
    assert.ok(h.includes('Đã chọn <b>4</b>'), 'c1, c2, c4, c6 chọn sẵn; c3 (ngoài DM) và c5 (tọa độ lỗi) không');
    assert.ok(h.includes('tọa độ lỗi'));
  });
  await t('SPEC-007: chọn cơ sở ngoài danh mục nhưng chưa chọn đơn vị thì chặn lưu', async () => {
    calls.length = 0; toasts.length = 0; W.csccnSel(2, true);
    await W.saveCsccnStations();
    assert.ok(!calls.some((c) => c[0] === 'upsert'), 'không được ghi'); assert.ok(toasts.some((m) => m.includes('chưa chọn đơn vị')), JSON.stringify(toasts));
  });
  await t('SPEC-007: bỏ chọn nhanh trạm < ngưỡng, rồi lưu upsert theo csccn_id', async () => {
    calls.length = 0; toasts.length = 0;
    el('plan-csccn-min').value = '1000'; W.csccnDeselectSmall(); // c1 (500), c4 (800) và c6 (không có công suất) bị bỏ; c3 (3000) còn
    W.csccnUnit(2, 'u2'); W.csccnSel(4, true); // c5 tọa độ lỗi: dù lỡ chọn cũng không được lưu
    await W.saveCsccnStations();
    const up = calls.find((c) => c[0] === 'upsert' && c[1] === 'water_source_stations');
    assert.ok(up, 'phải upsert'); assert.strictEqual(up[3].onConflict, 'csccn_id');
    assert.deepStrictEqual(up[2].map((r) => r.csccn_id).sort(), ['c2', 'c3']);
    const c3 = up[2].find((r) => r.csccn_id === 'c3'); assert.strictEqual(c3.unit_code, 'u2'); assert.strictEqual(c3.cong_suat_m3_ngay, 3000);
    assert.ok(!calls.some((c) => c[0] === 'insert' && c[1] === 'water_source_stations'), 'không được insert thường (sẽ nhân đôi)');
    assert.ok(!up[2].some((r) => r.csccn_id === 'c5'), 'tọa độ lỗi không được lưu');
  });
  await t('SPEC-007: nạp lại sau khi đã lưu: dòng đã nạp giữ đơn vị đã lưu, bấm lưu lần 2 vẫn cùng khóa', async () => {
    tables.water_source_stations = [{ id: 1, csccn_id: 'c3', unit_code: 'u1', station_name: 'x', lat: 11, lng: 106.6, cong_suat_m3_ngay: 3000 }, { id: 2, csccn_id: 'c2', unit_code: 'u2', station_name: 'y', lat: 10.9, lng: 106.8, cong_suat_m3_ngay: 20000 }];
    await W.openPlanModal(); await W.loadCsccnPreview();
    const h = el('plan-csccn').innerHTML;
    assert.ok(h.includes('(đã nạp)'));
    calls.length = 0; await W.saveCsccnStations();
    const up = calls.find((c) => c[0] === 'upsert' && c[1] === 'water_source_stations');
    assert.strictEqual(up[2].find((r) => r.csccn_id === 'c3').unit_code, 'u1', 'giữ đơn vị admin đã chọn, không bị ghi đè bởi khớp tự động');
  });
  await t('SPEC-007: bảng bậc: chồng lấn bị chặn, hợp lệ thì upsert + xóa bậc thừa', async () => {
    await W.openPlanModal(); calls.length = 0; toasts.length = 0;
    W.planTierAdd(); W.planTierEdit(0, 'tu', '0'); W.planTierEdit(0, 'den', '1000'); W.planTierEdit(0, 'n', '2');
    W.planTierAdd(); W.planTierEdit(1, 'tu', '500'); W.planTierEdit(1, 'den', ''); W.planTierEdit(1, 'n', '3');
    await W.savePlanTiers();
    assert.ok(!calls.some((c) => c[0] === 'upsert'), 'chồng lấn không được ghi'); assert.ok(toasts.some((m) => m.includes('chồng lấn')), JSON.stringify(toasts));
    W.planTierEdit(1, 'tu', '1000'); toasts.length = 0; await W.savePlanTiers();
    const up = calls.find((c) => c[0] === 'upsert' && c[1] === 'sampling_capacity_tiers');
    assert.ok(up && up[2].length === 2 && up[3].onConflict === 'nam_ke_hoach,cong_suat_tu', JSON.stringify(up));
    assert.strictEqual(up[2][1].cong_suat_den, null); assert.strictEqual(up[2][0].nam_ke_hoach, 2027);
    assert.ok(calls.some((c) => c[0] === 'delete' && c[1] === 'sampling_capacity_tiers'));
  });
  // ---------- SPEC-007: các lỗi do review chéo ----------
  await t('SPEC-007 review: lưu trạm không làm mất ô định mức đang nhập dở và bản nháp bảng bậc', async () => {
    await W.openPlanModal(); await W.loadCsccnPreview();
    W.planTierAdd(); W.planTierEdit(0, 'tu', '7');
    const rowsHtml = el('plan-tiers').innerHTML; assert.ok(!rowsHtml.includes('Chưa có bậc nào'));
    let n = 0; const draft = { dataset: { u: 'u1', k: 'tong_mau_dinh_muc' }, value: '123' }, fresh = { dataset: { u: 'u1', k: 'tong_mau_dinh_muc' }, value: '' };
    el('plan-quota').querySelectorAll = () => (++n === 1 ? [draft] : n === 2 ? [] : [fresh]);
    await W.saveCsccnStations();
    assert.strictEqual(fresh.value, '123', 'ô đang nhập phải được giữ lại sau khi dựng lại bảng');
    W.planTierAdd(); // vẽ lại từ bản nháp hiện có
    assert.ok(el('plan-tiers').innerHTML.includes('value="7"'), 'bản nháp bảng bậc (từ=7) không được bị thay bằng dữ liệu đã lưu');
    el('plan-quota').querySelectorAll = () => [];
  });
  await t('SPEC-007 review: chưa áp migration mới thì vẫn mở được Module 6 và hiện hướng dẫn đúng migration', async () => {
    failTables.sampling_capacity_tiers = 'relation "public.sampling_capacity_tiers" does not exist';
    toasts.length = 0; el('plan-quota').innerHTML = '';
    await W.openPlanModal();
    assert.ok(el('plan-quota').innerHTML.includes('Đơn vị 1'), 'vẫn phải dựng được bảng định mức');
    await W.savePlanTiers(); // (bảng bậc trống => xóa; DB giả báo lỗi thiếu bảng)
    assert.ok(toasts.some((m) => m.includes('station_source_20261214.sql')), JSON.stringify(toasts));
    delete failTables.sampling_capacity_tiers;
  });
  await t('SPEC-007 review: xóa hết bậc của năm rồi lưu thì gửi lệnh xóa, không upsert', async () => {
    tables.sampling_capacity_tiers = [{ nam_ke_hoach: 2027, cong_suat_tu: 0, cong_suat_den: null, so_mau_goi_y: 2 }];
    await W.openPlanModal(); calls.length = 0; toasts.length = 0;
    W.planTierDel(0); await W.savePlanTiers();
    assert.ok(calls.some((c) => c[0] === 'delete' && c[1] === 'sampling_capacity_tiers'));
    assert.ok(!calls.some((c) => c[0] === 'upsert' && c[1] === 'sampling_capacity_tiers'));
    assert.strictEqual(toasts.length, 0, JSON.stringify(toasts));
  });
  await t('SPEC-007 review: lỗi mạng khi đọc bảng bậc KHÔNG bị coi là bảng rỗng (không được phép lưu/xóa nhầm)', async () => {
    await W.openPlanModal();
    failTables.sampling_capacity_tiers = 'Failed to fetch';
    el('plan-status').innerHTML = ''; calls.length = 0;
    await W.openPlanModal();
    assert.ok(el('plan-status').innerHTML.includes('Failed to fetch'), el('plan-status').innerHTML);
    delete failTables.sampling_capacity_tiers;
  });
const PL2 = [
  { nam_ke_hoach: 2026, cong_suat_tu: 0, cong_suat_den: 1000, so_mau_goi_y: 2, so_mau_be: 1, moi_buoc_m3: null, them_moi_buoc: 0, lam_tron: 'xuong', mang_vao_cuoi: true },
  { nam_ke_hoach: 2026, cong_suat_tu: 1000, cong_suat_den: 15000, so_mau_goi_y: 3, so_mau_be: 1, moi_buoc_m3: null, them_moi_buoc: 0, lam_tron: 'xuong', mang_vao_cuoi: false },
  { nam_ke_hoach: 2026, cong_suat_tu: 15000, cong_suat_den: 30000, so_mau_goi_y: 4, so_mau_be: 1, moi_buoc_m3: null, them_moi_buoc: 0, lam_tron: 'xuong', mang_vao_cuoi: false },
  { nam_ke_hoach: 2026, cong_suat_tu: 30000, cong_suat_den: null, so_mau_goi_y: 4, so_mau_be: 1, moi_buoc_m3: 15000, them_moi_buoc: 1, lam_tron: 'xuong', mang_vao_cuoi: false },
];

  // ---------- SPEC-008 ----------
  const savedQuota = tables.sampling_quota_config;
  await t('SPEC-008: mở Module 6 tự đề xuất định mức từ v_csccn, tô màu, tách bể/mạng, nêu khu vực 0 cơ sở và cơ sở chưa tính', async () => {
    tables.sampling_quota_config = []; tables.sampling_capacity_tiers = PL2; tables.water_source_stations = [];
    tables.water_units.push({ unit_code: 'u3', ten_don_vi: 'Khu 3 phân phối' });
    calls.length = 0; toasts.length = 0;
    await W.openPlanModal();
    const h = el('plan-quota').innerHTML, st = el('plan-quota-status').innerHTML;
    assert.ok(h.includes('plan-suggested'), 'ô đề xuất phải tô màu');
    assert.ok(h.includes('Khu vực cấp nước'), 'nhãn đổi thành Khu vực cấp nước');
    assert.ok(h.includes('0 trạm nguồn (vùng phân phối)'), 'khu vực không có cơ sở phải được nêu');
    assert.ok(h.includes('Bể (Đầu) 1 + hộ dân (mạng) 1 = <b>2</b>'), h.slice(0, 600)); // u1: 1 cơ sở 500 m3
    assert.ok(h.includes('Bể (Đầu) 2 + hộ dân (mạng) 4 = <b>6</b>') && h.includes('thiếu bậc cho 1 cơ sở'), 'u2: 20000 (4) + 800 (2) + 1 cơ sở không có công suất');
    assert.ok(st.includes('Đang dùng định mức đề xuất tự động theo Phụ lục II / TT 52/2024/TT-BYT (chưa lưu cấu hình riêng)'), st);
    assert.ok(st.includes('2 cơ sở chưa tính'), 'c3 (ngoài danh mục) + c5 (tọa độ lỗi): ' + st);
    assert.ok(!calls.some((c) => c[0] === 'upsert' || c[0] === 'insert'), 'đề xuất tự động không được ghi DB');
  });
  await t('SPEC-008: cơ sở đã lưu với đơn vị admin chọn thì đề xuất theo đơn vị đã lưu, không theo ghép tự động', async () => {
    tables.sampling_quota_config = []; tables.water_source_stations = [{ id: 1, csccn_id: 'c2', unit_code: 'u1', station_name: 'x', lat: 10.9, lng: 106.8, cong_suat_m3_ngay: 20000 }];
    await W.openPlanModal();
    const h = el('plan-quota').innerHTML;
    assert.ok(h.indexOf('= <b>6</b>') > -1 && h.indexOf('= <b>6</b>') < h.indexOf('= <b>2</b>'), 'u1 (hàng trước) phải nhận cả c2: ' + h.replace(/<[^>]+>/g, ' ').slice(0, 300));
    tables.water_source_stations = []; tables.sampling_quota_config = savedQuota;
  });
  await t('SPEC-008: chưa lưu định mức thì kế hoạch chạy bằng đề xuất, có biểu ngữ và ghi nguồn + bộ bậc vào bằng chứng', async () => {
    tables.sampling_quota_config = []; el('plan-mode').value = 'A'; await W.openPlanModal(); calls.length = 0;
    await W.runPlan();
    const r = el('plan-result').innerHTML;
    assert.ok(r.includes('Đang dùng định mức đề xuất tự động theo Phụ lục II / TT 52/2024/TT-BYT (chưa lưu cấu hình riêng)'), el('plan-status').innerHTML + ' | ' + r.slice(0, 300));
    assert.ok(r.includes('u3'), 'cảnh báo khu vực không có cơ sở phải nêu mã u3');
    await W.savePlanRun();
    const ins = calls.find((c) => c[0] === 'insert' && c[1] === 'sampling_plans');
    assert.strictEqual(ins[2].tham_so.dinh_muc_nguon, 'de_xuat_tu_dong');
    assert.strictEqual(ins[2].tham_so.bac_cong_suat.length, 4);
    assert.deepStrictEqual(ins[2].tham_so.dinh_muc.map((q) => q.unit_code).sort(), ['u1'], 'u2 có cơ sở thiếu công suất => không tự điền, phải nhập tay');
    assert.ok(r.includes('không rơi vào bậc công suất nào') && r.includes('u2'));
    assert.ok(ins[2].tham_so.bac_cong_suat.every((b) => 'mang_vao_cuoi' in b && b.hieu_luc_tu === 2026), 'bằng chứng phải ghi cờ mang_vao_cuoi và năm hiệu lực');
  });
  // ---------- SPEC-009 ----------
  const setup9 = () => {
    tables.sampling_quota_config = []; tables.sampling_capacity_tiers = PL2;
    tables.hcm_ward_stats = [{ tenXa: 'Phường A', maXa: 70101063, danSo: 1000 }, { tenXa: 'Phường B', maXa: 70105069, danSo: 3000 }, { tenXa: 'Phường C', maXa: 70101999, danSo: 2000 }];
    tables.ward_water_unit = tables.ward_water_unit.concat([{ ma_xa: '70101999', unit_code: 'u3', la_chinh: true }]);
    tables.v_csccn[5].capacity = 100; // u2 không còn thiếu bậc
    tables.water_wholesale_links = [{ csccn_id: 'c2', unit_code: 'u2', trong_so: 1, ghi_chu: 'x' }, { csccn_id: 'c2', unit_code: 'u3', trong_so: 1, ghi_chu: 'x' }];
    tables.water_facility_adjustments = [{ csccn_id: 'c1', them_min_cuoi: 1, ghi_chu: 'x' }];
  };
  const teardown9 = () => {
    tables.ward_water_unit.pop(); tables.hcm_ward_stats = [{ tenXa: 'Phường A', maXa: 70101063 }, { tenXa: 'Phường B', maXa: 70105069 }];
    tables.v_csccn[5].capacity = null; delete tables.water_wholesale_links; delete tables.water_facility_adjustments; delete failTables.water_wholesale_links;
    tables.sampling_quota_config = savedQuota;
  };
  await t('SPEC-009: khu vực không có cơ sở nhận mẫu cấp sỉ theo dân số, được điền sẵn; chạy được ngay, bằng chứng ghi phân bổ', async () => {
    setup9(); el('plan-mode').value = 'A'; await W.openPlanModal();
    assert.ok(selects.some((x) => x[0] === 'hcm_ward_stats' && /danSo/.test(x[1])), 'phải đọc cột danSo để chia theo dân số');
    const h = el('plan-quota').innerHTML, row = (n) => h.slice(h.indexOf(n), h.indexOf('</tr>', h.indexOf(n)));
    assert.ok(row('Khu 3 phân phối').includes('nhận 1 mẫu từ nhà máy cấp sỉ') && !row('Khu 3 phân phối').includes('tự nhập'), row('Khu 3 phân phối').replace(/<[^>]+>/g, ' ').slice(0, 300));
    assert.ok(row('Khu 3 phân phối').includes('plan-suggested'));
    assert.ok(el('plan-quota-status').innerHTML.includes('Đã phân bổ mẫu mạng của 1 nhà máy cấp sỉ theo dân số'), el('plan-quota-status').innerHTML);
    calls.length = 0; await W.runPlan(); await W.savePlanRun();
    const ins = calls.find((c) => c[0] === 'insert' && c[1] === 'sampling_plans'), th = ins[2].tham_so, dm = {}; th.dinh_muc.forEach((q) => (dm[q.unit_code] = q));
    assert.deepStrictEqual([dm.u3.tong_mau_dinh_muc, dm.u3.min_dau], [1, 0], 'u3 nhận 1 mẫu mạng, không có bể');
    assert.deepStrictEqual([dm.u2.tong_mau_dinh_muc, dm.u2.min_dau], [7, 3], 'u2: c2 (bể 1 + nhận 2) + c4 (2) + c6 (2); 3 bể');
    assert.deepStrictEqual(th.phan_bo_cap_si.phan_bo[0].chia, { u2: 2, u3: 1 }); assert.strictEqual(th.phan_bo_cap_si.lien_ket.length, 2);
    assert.ok(el('plan-result').innerHTML.includes('Đã phân bổ mẫu mạng của 1 nhà máy cấp sỉ'));
    teardown9();
  });
  await t('SPEC-009: ngoại lệ chỉ cộng Tối thiểu cuối, không đổi tổng mẫu', async () => {
    setup9(); await W.openPlanModal(); calls.length = 0; await W.runPlan(); await W.savePlanRun();
    const ins = calls.find((c) => c[0] === 'insert' && c[1] === 'sampling_plans'), u1 = ins[2].tham_so.dinh_muc.find((q) => q.unit_code === 'u1');
    assert.deepStrictEqual([u1.tong_mau_dinh_muc, u1.min_cuoi], [2, 2], 'c1 (500): tổng 2, cuối 1 theo bậc + 1 ngoại lệ');
    assert.strictEqual(ins[2].tham_so.phan_bo_cap_si.dieu_chinh_co_so[0].them_min_cuoi, 1);
    teardown9();
  });
  await t('SPEC-009: thiếu bảng cấp sỉ (chưa chạy migration) thì vẫn chạy như SPEC-008 kèm cảnh báo, không có phan_bo_cap_si', async () => {
    setup9(); failTables.water_wholesale_links = 'relation "public.water_wholesale_links" does not exist';
    await W.openPlanModal();
    assert.ok(el('plan-quota-status').innerHTML.includes('wholesale_links_20261214.sql'), el('plan-quota-status').innerHTML);
    assert.ok(el('plan-quota').innerHTML.includes('tự nhập'), 'u3 vẫn là vùng không cơ sở khi chưa phân bổ');
    calls.length = 0; await W.runPlan(); await W.savePlanRun();
    const ins = calls.find((c) => c[0] === 'insert' && c[1] === 'sampling_plans');
    assert.ok(ins && !('phan_bo_cap_si' in ins[2].tham_so)); assert.ok(el('plan-result').innerHTML.includes('Chưa phân bổ mẫu của nhà máy cấp sỉ'));
    teardown9();
  });
  await t('SPEC-009 review: cấu hình trỏ cơ sở đã mất, cảnh báo hiện cả khi không phân bổ được; nguồn điều khoản ghi phần nhận; ngoại lệ xung đột được báo', async () => {
    setup9(); tables.water_wholesale_links = tables.water_wholesale_links.concat([{ csccn_id: 'cu-da-mat', unit_code: 'u3', trong_so: 1, ghi_chu: 'x' }]);
    tables.water_facility_adjustments = [{ csccn_id: 'c1', them_min_cuoi: 2, ghi_chu: 'x' }];
    await W.openPlanModal(); const st = el('plan-quota-status').innerHTML;
    assert.ok(st.includes('1 cơ sở trong cấu hình cấp sỉ/ngoại lệ không còn trong v_csccn'), st);
    assert.ok(st.includes('Tối thiểu đầu + cuối vượt tổng mẫu ở: u1'), st);
    calls.length = 0; await W.runPlan(); await W.savePlanRun();
    const ins = calls.find((c) => c[0] === 'insert' && c[1] === 'sampling_plans'), u3 = ins[2].tham_so.dinh_muc.find((q) => q.unit_code === 'u3');
    assert.ok(el('plan-result').innerHTML.includes('vượt tổng mẫu'));
    const sav = calls.length; assert.ok(sav > 0);
    teardown9();
    // nguồn điều khoản: kiểm trên hàng đề xuất hiển thị
    setup9(); await W.openPlanModal();
    assert.ok(el('plan-quota').innerHTML.includes('nhận 1 mẫu mạng từ nhà máy cấp sỉ (theo dân số)'), 'ô điều khoản phải ghi phần nhận');
    teardown9();
  });
  await t('SPEC-009 review: không phân bổ được nhà máy nào (khu vực nhận thiếu dân số) vẫn hiện cảnh báo, mẫu giữ ở khu vực đặt', async () => {
    setup9(); tables.hcm_ward_stats = [{ tenXa: 'Phường A', maXa: 70101063, danSo: 1000 }, { tenXa: 'Phường B', maXa: 70105069, danSo: 3000 }]; // u3 (Phường C) không có dân số
    tables.water_wholesale_links = [{ csccn_id: 'c2', unit_code: 'u3', trong_so: 1, ghi_chu: 'x' }];
    await W.openPlanModal(); const st = el('plan-quota-status').innerHTML;
    assert.ok(st.includes('Cảnh báo') && st.includes('u3') && !st.includes('Đã phân bổ mẫu mạng'), st);
    teardown9();
  });
  await t('Nút "Điền theo gợi ý": nạp lại toàn bộ số đề xuất lên ô nhập, tô vàng; không có gợi ý thì báo', async () => {
    setup9(); await W.openPlanModal();
    const mk = (u, k, v) => ({ dataset: { u, k }, value: v, type: 'number', classList: { added: [], add(c) { this.added.push(c); } } });
    const a = mk('u3', 'tong_mau_dinh_muc', '99'), b = mk('u1', 'min_dau', '99'), c = mk('zzz', 'min_dau', '55');
    el('plan-quota').querySelectorAll = () => [a, b, c];
    W.planFillSuggestion();
    assert.strictEqual(a.value, 1, 'u3 nhận 1 mẫu cấp sỉ'); assert.strictEqual(b.value, 1, 'u1 min_dau = số bể'); assert.strictEqual(c.value, '55', 'khu vực không có gợi ý giữ nguyên');
    assert.deepStrictEqual(a.classList.added, ['plan-suggested']);
    el('plan-quota').querySelectorAll = () => [];
    toasts.length = 0; tables.sampling_capacity_tiers = []; await W.openPlanModal(); W.planFillSuggestion();
    assert.ok(toasts.some((m) => m.includes('Chưa có gợi ý')), JSON.stringify(toasts));
    tables.sampling_capacity_tiers = PL2; teardown9();
  });
  await t('Bố cục: chỉ khối số mẫu mở sẵn, Chạy đề xuất/Xóa đệm nằm ở chân modal, bảng cao 400px, hướng dẫn 1 dòng', async () => {
    const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8'), m = html.slice(html.indexOf('id="modal-plan"'));
    const det = m.match(/<details[^>]*>/g); assert.strictEqual(det.length, 3); assert.deepStrictEqual(det.map((d) => d.includes('open')), [true, false, false]);
    const foot = m.slice(m.indexOf('gis-modal-footer')); assert.ok(foot.includes('id="plan-run"') && foot.includes('clearPlanCache()') && foot.includes('closePlanModal()'));
    assert.ok(!m.slice(0, m.indexOf('gis-modal-footer')).includes('id="plan-run"'), 'nút chạy không còn trong thân modal');
    assert.ok(m.includes('id="plan-quota" style="max-height: 400px'));
    assert.ok(m.includes('Hệ thống tự tính đề xuất từ v_csccn và phân bổ mẫu mạng theo dân số (ô nền vàng là chưa lưu). Bạn có thể sửa trực tiếp rồi bấm Lưu định mức.') && !m.includes('Mỗi dòng là một khu vực cấp nước'));
  });
  await t('Tổng số mẫu: bảng có tfoot, cột công suất nhập tay ẩn, tổng tính lại theo ô đang nhập', async () => {
    setup9(); await W.openPlanModal();
    const h = el('plan-quota').innerHTML;
    assert.ok(h.includes('<tfoot>') && h.includes('id="qt-tong"') && h.includes('Tổng cộng'));
    assert.ok(h.includes('<th class="plan-col-cs">') && h.includes('<td class="plan-col-cs"><input'), 'cột công suất ẩn bằng CSS nhưng ô vẫn còn để lưu');
    assert.ok(el('plan-quota-status').innerHTML.includes('id="plan-quota-total"'));
    assert.ok(h.includes('<td class="plan-col-cs"></td><td></td></tr></tfoot>'), 'tfoot khớp số cột'); assert.ok(h.includes('planQuotaTotals()'));
    tables.sampling_quota_config = savedQuota; await W.openPlanModal();
    assert.ok(el('plan-quota').innerHTML.includes(' oninput="planQuotaTotals()"'), 'ô đã lưu cũng phải cập nhật tổng khi sửa');
    tables.sampling_quota_config = [];
    const mk = (u, k, v) => ({ dataset: { u, k }, value: String(v) });
    el('plan-quota').querySelectorAll = () => [mk('u1', 'tong_mau_dinh_muc', 5), mk('u2', 'tong_mau_dinh_muc', 4), mk('u1', 'min_dau', 2), mk('u2', 'min_dau', 1), mk('u2', 'min_giua', 1), mk('u1', 'min_cuoi', 3), mk('u1', 'cong_suat_m3_ngay', 999), mk('u2', 'min_cuoi', '')]; // mỗi (khu vực, cột) một ô như bảng thật; ô âm/chữ đã có ở ca 'Tổng định mức theo DOM'
    const r = W.planQuotaTotals();
    assert.strictEqual(JSON.stringify(r), JSON.stringify({ tong_mau_dinh_muc: 9, min_dau: 3, min_giua: 1, min_cuoi: 3 }));
    assert.strictEqual(el('plan-quota-total').textContent, ' — Tổng: 9 mẫu (Đầu: 3 | Giữa: 1 | Cuối: 3)');
    assert.deepStrictEqual(['qt-tong', 'qt-dau', 'qt-giua', 'qt-cuoi'].map((i) => el(i).textContent), [9, 3, 1, 3]);
    el('plan-quota').querySelectorAll = () => []; teardown9();
  });
  await t('Tổng định mức theo DOM: ép số nguyên không âm, ghi "— chưa lưu" khi còn ô nền vàng, cập nhật sau "Điền theo gợi ý" và khi gõ', async () => {
    setup9(); await W.openPlanModal();
    const mk = (u, k, v, yellow) => ({ dataset: { u, k }, value: v, type: 'number', classList: { s: !!yellow, contains(c) { return c === 'plan-suggested' && this.s; }, add(c) { if (c === 'plan-suggested') this.s = true; }, remove() { this.s = false; } } });
    const cells = [mk('u1', 'tong_mau_dinh_muc', '5'), mk('u2', 'tong_mau_dinh_muc', '-3'), mk('u1', 'min_dau', '2.9'), mk('u2', 'min_giua', '1e1'), mk('u2', 'min_dau', ''), mk('u1', 'min_giua', 'abc'), mk('u2', 'min_cuoi', '4', true), mk('u1', 'cong_suat_m3_ngay', '999'), mk('u9', 'tong_mau_dinh_muc', ''), mk('u9', 'min_dau', '7')];
    el('plan-quota').querySelectorAll = () => cells;
    const r = W.planQuotaTotals();
    assert.strictEqual(JSON.stringify(r), JSON.stringify({ tong_mau_dinh_muc: 5, min_dau: 3, min_giua: 10, min_cuoi: 4 }), 'khu vực u9 trống tổng mẫu bị bỏ (như lúc lưu); âm/rỗng/chữ = 0, làm tròn như lúc lưu (2,9 -> 3; 1e1 -> 10), cột công suất không tính');
    assert.strictEqual(el('plan-quota-total').textContent, ' — Tổng: 5 mẫu (Đầu: 3 | Giữa: 10 | Cuối: 4) — chưa lưu');
    cells.forEach((c) => (c.classList.s = false)); W.planQuotaTotals();
    assert.ok(!el('plan-quota-total').textContent.includes('chưa lưu'), 'hết ô vàng thì bỏ ghi chú');
    // Điền theo gợi ý phải cập nhật tổng ngay (trước đây tổng không đổi cho tới khi gõ vào ô)
    const by = { u3: 'tong_mau_dinh_muc', u1: 'min_dau' };
    const a = mk('u3', 'tong_mau_dinh_muc', '0'), b = mk('u1', 'min_dau', '0');
    el('plan-quota').querySelectorAll = () => [a, b];
    W.planFillSuggestion();
    assert.strictEqual(el('plan-quota-total').textContent, ' — Tổng: 1 mẫu (Đầu: 1 | Giữa: 0 | Cuối: 0) — chưa lưu', el('plan-quota-total').textContent);
    assert.strictEqual(el('qt-tong').textContent, 1);
    // sự kiện input ủy quyền trên bảng: dựng lại bảng gắn đúng một lần, gõ vào ô thì tổng đổi
    const handlers = []; el('plan-quota').addEventListener = (ev, fn) => handlers.push([ev, fn]); el('plan-quota')._quotaSyncBound = false;
    await W.openPlanModal(); await W.openPlanModal();
    assert.strictEqual(handlers.length, 1); assert.strictEqual(handlers[0][0], 'input');
    const x = mk('u1', 'tong_mau_dinh_muc', '7'); el('plan-quota').querySelectorAll = () => [x];
    handlers[0][1]({ target: x });
    assert.strictEqual(el('qt-tong').textContent, 7);
    // số hiển thị phải đúng bằng số sẽ lưu: cùng cách làm tròn với savePlanQuota
    const sv = require('fs').readFileSync(__dirname + '/../plan-ui.js', 'utf8');
    assert.ok(/Math\.round\(Number\(by\[u\]\[k\]\)\)/.test(sv) && /Math\.round\(Number\(r\[k\]\)\)/.test(sv), 'tính tổng và lưu phải cùng làm tròn');
    // dựng lại bảng giữ ô nhập dở rồi khôi phục giá trị: phải đồng bộ lại tổng sau khôi phục
    const keepBody = sv.slice(sv.indexOf('function renderQuotaKeep()'), sv.indexOf('// --- bảng bậc ---'));
    assert.ok(keepBody.lastIndexOf('syncQuotaTotalsFromDom()') > keepBody.indexOf('i.value = v'), 'renderQuotaKeep phải gọi sync sau khi khôi phục ô');
    assert.ok(/i\.value = v; if \(i\.classList && i\.classList\.remove\) i\.classList\.remove\('plan-suggested'\)/.test(keepBody), 'ô khôi phục (đã sửa dở) phải gỡ nền vàng để lần dựng sau không bị ghi đè');
    delete el('plan-quota').addEventListener; el('plan-quota').querySelectorAll = () => []; teardown9();
  });
  await t('Lưu định mức: thông báo ghi tổng mẫu đã lưu và dòng trạng thái cuối modal cập nhật số định mức', async () => {
    setup9(); tables.sampling_quota_config = []; await W.openPlanModal();
    assert.ok(el('plan-status').innerHTML.includes('0 định mức'), el('plan-status').innerHTML);
    const mk = (u, k, v) => ({ dataset: { u, k }, value: String(v), classList: { contains: () => false } });
    el('plan-quota').querySelectorAll = () => ['u1', 'u2'].reduce((o, u) => o.concat([mk(u, 'tong_mau_dinh_muc', u === 'u1' ? 5 : 4), mk(u, 'min_dau', 1), mk(u, 'min_giua', ''), mk(u, 'min_cuoi', ''), mk(u, 'cong_suat_m3_ngay', ''), mk(u, 'nguon_dieu_khoan', '')]), []);
    const saved = [{ nam_ke_hoach: 2027, unit_code: 'u1', tong_mau_dinh_muc: 5, min_dau: 1, min_giua: 0, min_cuoi: 0 }, { nam_ke_hoach: 2027, unit_code: 'u2', tong_mau_dinh_muc: 4, min_dau: 1, min_giua: 0, min_cuoi: 0 }];
    const orig = tables.sampling_quota_config; okToasts.length = 0;
    const realUpsert = supabaseClient.from; supabaseClient.from = (tb) => { const q = realUpsert(tb); if (tb === 'sampling_quota_config') { const u = q.upsert; q.upsert = async (...a) => { const r = await u(...a); tables.sampling_quota_config = saved; return r; }; } return q; };
    try { await W.savePlanQuota(); } finally { supabaseClient.from = realUpsert; }
    assert.ok(okToasts.some((m) => m === 'Đã lưu định mức 2/3 khu vực (năm 2027) — Tổng cộng 9 mẫu.'), JSON.stringify(okToasts) + JSON.stringify(toasts));
    assert.ok(el('plan-status').innerHTML.includes('2 định mức năm 2027') && !el('plan-status').innerHTML.includes('0 định mức'), el('plan-status').innerHTML);
    el('plan-quota').querySelectorAll = () => []; tables.sampling_quota_config = orig; teardown9();
  });
  await t('Bản đồ nền Module 6 dùng Esri, không gọi OpenStreetMap', async () => {
    const urls = [];
    const L2 = Object.assign({}, L, { tileLayer: (url) => { urls.push(url); return { on() { return this; }, addTo() { return this; } }; } });
    const sb2 = Object.assign({}, sandbox, { L: L2, window: {} }); vm.createContext(sb2);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'plan-ui.js'), 'utf8'), sb2);
    el('plan-mode').value = 'A'; await sb2.window.openPlanModal(); await sb2.window.runPlan();
    assert.ok(urls.some((u) => u.includes('arcgisonline.com')), 'phải có lớp Esri');
    assert.ok(!urls.some((u) => u.includes('openstreetmap.org')), 'không được gọi OSM');
  });
  const CATALOG_TABLES = ['criteria_weights', 'water_units', 'ward_water_unit', 'water_source_stations', 'point_attribute_versions', 'sampling_capacity_tiers', 'v_csccn', 'hcm_ward_stats', 'water_wholesale_links', 'water_facility_adjustments', 'point_attributes'];
  await t('SPEC-010: mọi truy vấn Module 6 bắt đầu cùng đợt (analysis_runs treo vẫn không chặn các bảng khác), analysis_runs chỉ lấy nhánh JSON cần', async () => {
    let release; hold.analysis_runs = new Promise((r) => { release = r; });
    selects.length = 0; const p = W.openPlanModalCached();
    await new Promise((r) => setTimeout(r, 20));
    const seen = new Set(selects.map((x) => x[0]));
    CATALOG_TABLES.concat(['sampling_quota_config', 'analysis_runs']).forEach((tb) => assert.ok(seen.has(tb), 'chưa gọi sớm: ' + tb));
    release(); hold.analysis_runs = null; await p;
    const ar = selects.filter((x) => x[0] === 'analysis_runs');
    assert.strictEqual(ar.length, 2, 'hai lượt (Module 3, Module 4)');
    ar.forEach((x) => assert.ok(/->/.test(x[1]) && !/^ket_qua_kiem_dinh/.test(x[1]) && /run_time/.test(x[1]), 'không tải nguyên cột JSON: ' + x[1]));
    assert.ok(el('plan-status').innerHTML.includes('Đã tải'), el('plan-status').innerHTML);
  });
  await t('SPEC-010: lần mở thứ hai dùng cache danh mục (chỉ đọc lại định mức năm và analysis_runs); hiện giờ tải danh mục', async () => {
    await W.openPlanModalCached(); selects.length = 0; await W.openPlanModalCached();
    const tb = new Set(selects.map((x) => x[0]));
    assert.deepStrictEqual([...tb].sort(), ['analysis_runs', 'sampling_quota_config'], JSON.stringify([...tb]));
    assert.ok(/Danh mục tải lúc \d\d:\d\d/.test(el('plan-status').innerHTML), el('plan-status').innerHTML);
  });
  await t('SPEC-010: lưu bảng bậc xóa cache bậc; lưu trạm xóa cache trạm; "Xóa bộ nhớ đệm" xóa toàn bộ', async () => {
    const keepTiers = tables.sampling_capacity_tiers; tables.sampling_capacity_tiers = [];
    await W.openPlanModalCached(); calls.length = 0;
    W.planTierAdd(); W.planTierEdit(0, 'tu', '0'); W.planTierEdit(0, 'den', ''); W.planTierEdit(0, 'n', '2'); await W.savePlanTiers();
    assert.ok(calls.some((c) => c[0] === 'upsert' && c[1] === 'sampling_capacity_tiers'), 'bảng bậc phải được ghi: ' + JSON.stringify(toasts));
    selects.length = 0; await W.openPlanModalCached();
    assert.ok(selects.some((x) => x[0] === 'sampling_capacity_tiers'), 'sau khi lưu bậc phải đọc lại bậc');
    assert.ok(!selects.some((x) => x[0] === 'criteria_weights'), 'bảng không liên quan vẫn dùng cache');
    await W.loadCsccnPreview(); calls.length = 0; selects.length = 0; await W.saveCsccnStations();
    assert.ok(calls.some((c) => c[0] === 'upsert' && c[1] === 'water_source_stations'), 'trạm từ v_csccn phải được ghi');
    assert.ok(selects.some((x) => x[0] === 'water_source_stations'), 'sau khi lưu trạm từ v_csccn phải đọc lại trạm (không dùng cache cũ)');
    await W.openPlanModalCached();
    el('plan-stations').value = 'u1,Trạm A,10.8,106.7'; selects.length = 0; await W.savePlanStations();
    assert.ok(selects.some((x) => x[0] === 'water_source_stations'), 'sau khi lưu trạm phải đọc lại trạm');
    assert.ok(!selects.some((x) => x[0] === 'water_units'), 'bảng không liên quan vẫn dùng cache');
    selects.length = 0; W.clearPlanCache(); await new Promise((r) => setTimeout(r, 100)); // Xóa bộ nhớ đệm tự tải lại ngữ cảnh
    const tb = new Set(selects.map((x) => x[0])); CATALOG_TABLES.forEach((x) => assert.ok(tb.has(x), 'sau Xóa bộ nhớ đệm phải đọc lại ' + x));
    tables.sampling_capacity_tiers = keepTiers;
    await W.openPlanModalCached(); selects.length = 0; W.clearPlanCache(); await new Promise((r) => setTimeout(r, 100));
    assert.ok(CATALOG_TABLES.every((x) => selects.some((y) => y[0] === x)), 'Xóa bộ nhớ đệm phải tải lại ngay ngữ cảnh (ctx) từ DB, không giữ danh mục cũ');
  });
  await t('SPEC-010: lỗi một nhánh bắt buộc làm hỏng cả lần mở và KHÔNG được lưu vào cache; nhánh SPEC-008/009 chỉ cảnh báo', async () => {
    failTables.water_units = 'mạng hỏng'; await W.openPlanModalCached();
    assert.ok(/mạng hỏng|Failed|ic-no/.test(el('plan-status').innerHTML), el('plan-status').innerHTML);
    delete failTables.water_units; await W.openPlanModalCached();
    assert.ok(el('plan-status').innerHTML.includes('Đã tải'), 'lần sau phải tải lại được, không dính lỗi cũ: ' + el('plan-status').innerHTML);
    failTables.v_csccn = 'v_csccn hỏng'; W.planCatalogCache.clear(); await W.openPlanModalCached();
    assert.ok(el('plan-status').innerHTML.includes('Đã tải'), 'lỗi nhánh gợi ý không chặn cả module: ' + el('plan-status').innerHTML);
    delete failTables.v_csccn;
  });
  await t('Tự thử lại 1 lần với lỗi mạng thoáng qua; lỗi 400/401/403 không thử lại; lỗi không vào cache', async () => {
    const netErr = () => Object.assign(new TypeError('Failed to fetch'), {});
    for (const tb of ['water_units', 'sampling_quota_config', 'point_attributes']) { // cache + không cache + phân trang
      W.planCatalogCache.clear(); selects.length = 0; failOnce[tb] = netErr();
      await W.openPlanModalCached();
      assert.ok(el('plan-status').innerHTML.includes('Đã tải'), tb + ': lỗi mạng lần 1 phải được thử lại: ' + el('plan-status').innerHTML);
      assert.strictEqual(selects.filter((x) => x[0] === tb).length, 2, tb + ': đúng 2 lần gọi (1 lỗi + 1 thử lại)');
    }
    for (const extra of [{ status: 400 }, { status: 401 }, { status: 403 }, { code: 'PGRST301' }]) { // thông báo giống lỗi mạng nhưng có mã HTTP/PostgREST => KHÔNG thử lại
      W.planCatalogCache.clear(); selects.length = 0; failOnce.water_units = Object.assign(new Error('Failed to fetch'), extra);
      await W.openPlanModalCached();
      assert.ok(/ic-no/.test(el('plan-status').innerHTML), JSON.stringify(extra) + ' phải báo lỗi');
      assert.strictEqual(selects.filter((x) => x[0] === 'water_units').length, 1, JSON.stringify(extra) + ' không được thử lại');
    }
    W.planCatalogCache.clear(); selects.length = 0; failOnce.water_units = netErr(); failTables.water_units = 'Failed to fetch';
    await W.openPlanModalCached();
    assert.strictEqual(selects.filter((x) => x[0] === 'water_units').length, 2, 'chỉ thử lại đúng 1 lần');
    assert.ok(/ic-no/.test(el('plan-status').innerHTML)); delete failTables.water_units;
    selects.length = 0; await W.openPlanModalCached();
    assert.ok(selects.some((x) => x[0] === 'water_units'), 'lần sau phải gọi lại DB, không dính lỗi cũ');
  });
  await t('SPEC-010: analysis_runs trống (chưa có lần chạy Module 3/4) vẫn chạy: chuẩn hóa tính lại, Youden null', async () => {
    const keep = tables.analysis_runs; tables.analysis_runs = [];
    await W.openPlanModalCached(); assert.ok(el('plan-status').innerHTML.includes('Đã tải'), el('plan-status').innerHTML);
    el('plan-mode').value = 'A'; await W.runPlan();
    assert.ok(el('plan-result').innerHTML.includes('chưa có lần chạy Module 3'), el('plan-result').innerHTML.slice(0, 300));
    tables.analysis_runs = keep;
  });
  await t('SPEC-008: đã có định mức lưu thì dùng định mức lưu, không biểu ngữ', async () => {
    tables.sampling_quota_config = savedQuota; el('plan-mode').value = 'A'; await W.openPlanModal(); calls.length = 0;
    await W.runPlan(); await W.savePlanRun();
    assert.ok(!el('plan-result').innerHTML.includes('Đang dùng định mức đề xuất tự động'));
    const ins = calls.find((c) => c[0] === 'insert' && c[1] === 'sampling_plans');
    assert.strictEqual(ins[2].tham_so.dinh_muc_nguon, 'da_luu');
    assert.ok(!el('plan-quota').innerHTML.includes('plan-suggested'), 'định mức đã lưu thắng đề xuất: không tô màu');
    assert.ok(!el('plan-quota-status').innerHTML.includes('Đang dùng định mức đề xuất tự động'));
  });
  await t('SPEC-008: tải v_csccn lỗi và chưa có định mức lưu thì KHÔNG chạy bằng đề xuất rỗng', async () => {
    tables.sampling_quota_config = []; failTables.v_csccn = 'Failed to fetch';
    await W.openPlanModal(); calls.length = 0; toasts.length = 0; el('plan-status').innerHTML = '';
    await W.runPlan();
    assert.ok(el('plan-status').innerHTML.includes('không đọc được v_csccn') || toasts.some((m) => m.includes('không đọc được v_csccn')), el('plan-status').innerHTML + JSON.stringify(toasts));
    assert.ok(!calls.some((c) => c[0] === 'rpc'), 'không được làm giàu thuộc tính khi đã biết không chạy được');
    assert.ok(el('plan-quota-status').innerHTML.includes('Không đọc được v_csccn'));
    delete failTables.v_csccn; tables.sampling_quota_config = savedQuota;
  });
  await t('SPEC-008 review: khu vực thiếu bậc không tô sẵn; có định mức lưu một phần thì không tô đề xuất cho khu vực chưa lưu; liệt kê cơ sở chưa tính', async () => {
    tables.sampling_quota_config = []; await W.openPlanModal();
    let h = el('plan-quota').innerHTML;
    const u2row = h.slice(h.indexOf('Đơn vị 2'), h.indexOf('Khu 3 phân phối'));
    assert.ok(!u2row.includes('plan-suggested') && u2row.includes('thiếu bậc cho 1 cơ sở'), 'u2 thiếu bậc: hiện cảnh báo, không điền sẵn');
    const um = el('plan-unmatched').innerHTML;
    assert.ok(um.includes('Cơ sở Bình Dương') && um.includes('Xã Bình Cơ') && um.includes('Tọa độ lỗi') && um.includes('tọa độ lỗi'), um);
    const c6 = tables.v_csccn[5].capacity; tables.v_csccn[5].capacity = 100; // u2 không còn thiếu bậc => u2 có đề xuất
    tables.sampling_quota_config = []; await W.openPlanModal();
    assert.ok(el('plan-quota').innerHTML.includes('plan-suggested'), 'đối chứng: chưa lưu gì thì u1, u2 được tô đề xuất');
    tables.sampling_quota_config = [savedQuota[0]]; await W.openPlanModal(); // chỉ u1 đã lưu
    h = el('plan-quota').innerHTML;
    assert.ok(h.includes('plan-suggested'), 'đã lưu một phần: khu vực chưa lưu vẫn được tô sẵn gợi ý');
    assert.ok(el('plan-quota-status').innerHTML.includes('chưa lưu được điền sẵn gợi ý') && el('plan-quota-status').innerHTML.includes('Lưu định mức'), el('plan-quota-status').innerHTML);
    tables.v_csccn[5].capacity = c6; tables.sampling_quota_config = [];
  });
  await t('SPEC-008 review: sau khi đổi bảng bậc, ô còn nguyên màu đề xuất KHÔNG được chép lại giá trị cũ', async () => {
    tables.sampling_quota_config = []; await W.openPlanModal(); await W.loadCsccnPreview();
    let n = 0; const stale = { dataset: { u: 'u1', k: 'tong_mau_dinh_muc' }, value: '2', classList: { contains: () => true } }, edited = { dataset: { u: 'u1', k: 'min_dau' }, value: '9', classList: { contains: () => false } };
    const fresh = { dataset: { u: 'u1', k: 'tong_mau_dinh_muc' }, value: '' }, fresh2 = { dataset: { u: 'u1', k: 'min_dau' }, value: '' };
    el('plan-quota').querySelectorAll = () => (++n === 1 ? [stale, edited] : n === 2 ? [] : [fresh, fresh2]);
    await W.saveCsccnStations();
    assert.strictEqual(fresh.value, '', 'ô đề xuất chưa sửa phải lấy lại từ đề xuất mới'); assert.strictEqual(fresh2.value, '9', 'ô admin đã sửa phải được giữ');
    el('plan-quota').querySelectorAll = () => [];
  });
  await t('SPEC-008 review: bảng bậc chưa có cột SPEC-008 (chưa áp migration) thì KHÔNG tính/chạy đề xuất bằng cấu hình cũ', async () => {
    tables.sampling_quota_config = []; tables.sampling_capacity_tiers = [{ nam_ke_hoach: 2026, cong_suat_tu: 0, cong_suat_den: null, so_mau_goi_y: 2 }];
    await W.openPlanModal(); calls.length = 0; toasts.length = 0; el('plan-status').innerHTML = '';
    assert.ok(el('plan-quota-status').innerHTML.includes('capacity_tiers_seed_20261214.sql'), el('plan-quota-status').innerHTML);
    await W.runPlan();
    assert.ok(!calls.some((c) => c[0] === 'rpc'));
    assert.ok((el('plan-status').innerHTML + JSON.stringify(toasts)).includes('capacity_tiers_seed_20261214.sql'), el('plan-status').innerHTML);
    tables.sampling_capacity_tiers = PL2; tables.sampling_quota_config = savedQuota;
  });
  await t('SPEC-008 review: ô trống cũ không ghi đè đề xuất mới; nguồn điều khoản lấy từ bộ bậc đang áp dụng, không ghi cứng Phụ lục II', async () => {
    tables.sampling_quota_config = []; tables.sampling_capacity_tiers = PL2.map((r) => Object.assign({}, r, { nguon_dieu_khoan: 'Quy định nội bộ X' }));
    await W.openPlanModal(); await W.loadCsccnPreview();
    let n = 0; const blank = { dataset: { u: 'u1', k: 'tong_mau_dinh_muc' }, value: '', classList: { contains: () => false } }, fresh = { dataset: { u: 'u1', k: 'tong_mau_dinh_muc' }, value: '3' };
    el('plan-quota').querySelectorAll = () => (++n === 1 ? [blank] : n === 2 ? [] : [fresh]);
    await W.saveCsccnStations();
    assert.strictEqual(fresh.value, '3', 'ô trống cũ không được ghi đè đề xuất mới');
    el('plan-quota').querySelectorAll = () => [];
    const h = el('plan-quota').innerHTML;
    assert.ok(h.includes('Quy định nội bộ X') && !h.includes('Phụ lục II – Tiêu chí'), 'nguồn lấy từ bộ bậc: ' + h.slice(h.indexOf('nguon_dieu_khoan') - 40, h.indexOf('nguon_dieu_khoan') + 200));
    tables.sampling_capacity_tiers = PL2; tables.sampling_quota_config = savedQuota;
  });
  await t('SPEC-008: bảng bậc hiện cột bể/bước/làm tròn, nêu năm hiệu lực và lưu đủ cột mới', async () => {
    tables.sampling_capacity_tiers = PL2; await W.openPlanModal(); calls.length = 0; toasts.length = 0;
    const h = el('plan-tiers').innerHTML;
    assert.ok(h.includes('hiệu lực từ năm <b>2026</b>') && h.includes('tạo/ghi đè bộ bậc hiệu lực từ năm <b>2027</b>'), h.slice(0, 300));
    assert.ok(h.includes('Trong đó mẫu bể') && h.includes('Làm tròn bước'));
    await W.savePlanTiers();
    const up = calls.find((c) => c[0] === 'upsert' && c[1] === 'sampling_capacity_tiers');
    assert.ok(up && up[2].length === 4 && up[2].every((r) => r.nam_ke_hoach === 2027), JSON.stringify(up && up[2]).slice(0, 200));
    const top = up[2].find((r) => r.cong_suat_tu === 30000);
    assert.strictEqual(top.moi_buoc_m3, 15000); assert.strictEqual(top.them_moi_buoc, 1); assert.strictEqual(top.lam_tron, 'xuong'); assert.strictEqual(top.so_mau_be, 1);
    assert.strictEqual(up[2].find((r) => r.cong_suat_tu === 0).mang_vao_cuoi, true);
  });
  await t('SPEC-014: trạm của cơ sở không còn trong v_csccn bị bỏ khỏi stationsByUnit (không đổi stationRows) và có thông báo', async () => {
    const saveSt = tables.water_source_stations, saveCs = tables.v_csccn;
    tables.water_source_stations = [
      { id: 1, csccn_id: 'c1', unit_code: 'u1', station_name: 'hoạt động', lat: 10.8, lng: 106.7, cong_suat_m3_ngay: 500 },
      { id: 2, csccn_id: 'da-loai', unit_code: 'u1', station_name: 'đã loại', lat: 11.5, lng: 107.5, cong_suat_m3_ngay: 900 },
      { id: 3, csccn_id: null, unit_code: 'u1', station_name: 'nhập tay', lat: 10.85, lng: 106.75, cong_suat_m3_ngay: null },
    ];
    await W.openPlanModal();
    const c = W.planDebugCtx();
    assert.strictEqual(c.stationRows.length, 3, 'stationRows phải giữ đủ');
    assert.strictEqual(JSON.stringify(c.stationsByUnit.u1.map((s) => s.lat).sort()), JSON.stringify([10.8, 10.85]));
    assert.strictEqual(c.stationsIgnored, 1);
    assert.ok(el('plan-status').innerHTML.includes('1 trạm nguồn của cơ sở không còn hoạt động được bỏ qua'), el('plan-status').innerHTML);
    tables.water_source_stations = saveSt; tables.v_csccn = saveCs;
  });
  await t('SPEC-014: chỉ hcm_ward_stats lỗi (v_csccn đọc được) thì vẫn lọc trạm đã loại', async () => {
    const saveSt = tables.water_source_stations;
    tables.water_source_stations = [{ id: 1, csccn_id: 'c1', unit_code: 'u1', station_name: 'a', lat: 10.8, lng: 106.7, cong_suat_m3_ngay: 500 }, { id: 2, csccn_id: 'da-loai', unit_code: 'u1', station_name: 'b', lat: 11.5, lng: 107.5, cong_suat_m3_ngay: 900 }];
    failTables.hcm_ward_stats = 'lỗi giả lập';
    try { await W.openPlanModal(); } finally { delete failTables.hcm_ward_stats; }
    const c = W.planDebugCtx();
    assert.strictEqual(c.stationsIgnored, 1); assert.strictEqual(c.stationsUnknown, false); assert.strictEqual(c.stationsByUnit.u1.length, 1);
    tables.water_source_stations = saveSt;
  });
  await t('SPEC-014: không đọc được v_csccn thì không lọc và hiện cảnh báo', async () => {
    const saveSt = tables.water_source_stations;
    tables.water_source_stations = [{ id: 2, csccn_id: 'da-loai', unit_code: 'u1', station_name: 'x', lat: 11.5, lng: 107.5, cong_suat_m3_ngay: 900 }];
    failTables.v_csccn = 'lỗi mạng giả lập';
    try { await W.openPlanModal(); } finally { delete failTables.v_csccn; }
    const c = W.planDebugCtx();
    assert.strictEqual(c.stationsByUnit.u1.length, 1, 'không biết cơ sở nào hoạt động thì giữ tất cả');
    assert.strictEqual(c.stationsUnknown, true);
    assert.ok(el('plan-status').innerHTML.includes('Không đọc được v_csccn: dùng toàn bộ trạm nguồn'), el('plan-status').innerHTML);
    tables.water_source_stations = saveSt;
  });
  console.log('\n' + (fail === 0 ? '✅ TẤT CẢ ĐẠT' : '❌ CÓ LỖI') + ` — ${pass} đạt, ${fail} lỗi`);
  process.exit(fail === 0 ? 0 : 1);
})();

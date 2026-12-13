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
  water_reports: [],
  analysis_runs: [{ run_time: 'x', ket_qua_kiem_dinh: { normalization_params: { KN03: { min: 0, max: 40, n: 24 } }, roc_auc: { youden: { threshold: 0.4 } } } }],
};
const calls = [];
function query(table) {
  const q = { _t: table };
  ['select', 'eq', 'like', 'order', 'limit', 'gte', 'lte', 'not'].forEach((m) => (q[m] = () => q));
  q.range = (a, b) => ({ then: (ok) => ok({ data: (tables[table] || []).slice(a, b + 1), error: null }) });
  q.insert = async (rows) => { calls.push(['insert', table, rows]); return { error: null }; };
  q.upsert = async (rows) => { calls.push(['upsert', table, rows]); return { error: null }; };
  q.then = (ok) => ok({ data: tables[table] || [], error: null });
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
async function fetchAllRows(t, s, f) { const q = query(t); if (typeof f === 'function') f(q); const { data } = await new Promise((r) => q.range(0, 999).then(r)); return data; }

const sandbox = {
  document, supabaseClient, L, ScoringCore, PlannerCore, fetchAllRows, console,
  escapeHtml: (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
  showToast: (k, m) => { if (k === 'error') toasts.push(m); },
  stableStringify: JSON.stringify, sha256Hex: async (s) => 'sha256:' + s.length, loadLib: async () => {}, setTimeout: (f) => f(),
  window: {}, MIN_CRITERIA_COVERAGE: 0.5, XLSX: null,
  localStorage: (() => { const m = {}; const d = (n, f) => Object.defineProperty(m, n, { value: f, enumerable: false }); d('getItem', (k) => (Object.prototype.hasOwnProperty.call(m, k) ? m[k] : null)); d('setItem', (k, v) => { m[k] = String(v); }); d('removeItem', (k) => { delete m[k]; }); return m; })(),
};
const toasts = [];
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'plan-ui.js'), 'utf8'), sandbox);
const W = sandbox.window;

let pass = 0, fail = 0;
async function t(name, fn) { try { await fn(); pass++; console.log('  ✓ ' + name); } catch (e) { fail++; console.log('  ✗ ' + name + '\n      ' + String(e.message).split('\n')[0]); } }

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
  console.log('\n' + (fail === 0 ? '✅ TẤT CẢ ĐẠT' : '❌ CÓ LỖI') + ` — ${pass} đạt, ${fail} lỗi`);
  process.exit(fail === 0 ? 0 : 1);
})();

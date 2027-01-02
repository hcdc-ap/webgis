// SPEC-018 đợt 2: khối giao diện 2026 trong app.js (Supabase, Swal giả). Kiểm: không đọc kết cục, khóa đúng dữ liệu đã chấm.
const assert = require('assert'), fs = require('fs'), vm = require('vm'), path = require('path'), goc = path.join(__dirname, '..');
const src = fs.readFileSync(path.join(goc, 'app.js'), 'utf8').replace(/\r\n/g, '\n'), a = src.indexOf("const NC_BO = 'nk2026'"), b = src.indexOf('/**', src.indexOf('function ncKhoa()')), kt = src.indexOf('/**', src.indexOf('function ncXuatKiemChung()')), khoi = src.slice(a, b);
assert.ok(a > 0 && b > a); assert.ok(!/water_reports|hl_vs|khong_dat|monitoring_points|point_attributes/.test(khoi), 'khoi 2026 khong duoc doc ket cuc');
const css = fs.readFileSync(path.join(goc, 'style.css'), 'utf8'), lop = (r) => Number(r.exec(css)[1]);
assert.ok(lop(/\.swal2-container \{\s*z-index: (\d+)/) > lop(/z-index: (\d+) !important; \/\* Phải có !important để đè lớp bản đồ/), 'hop hoi phai nam tren cua so');
const boDL = { nguong_ap_luc_m: 10, ban_kinh_o_nhiem_m: 500 };
const el = {}, bao = [], rpc = [], dvi = [{ diem_id: 'NK26-0', dia_chi: '=1', lat: 10.7, lng: 106.7, muc: 2, can_cu: 'Đúng đường' }, { diem_id: 'NK26-1', dia_chi: null, lat: 10.7, lng: 106.7, muc: null, can_cu: null }]; const hoi = []; let xuat = null, nap = []; let lopXr = [], moKq = null, chayTk = null, luu = [], chon = [], cho = [], khoa = null, swal = [], csv = '';
const diem = Array.from({ length: 10 }, (_, i) => ({ diem_id: 'NK26-' + i, vi_tri_mang: ['Đầu', 'Giữa', 'Cuối'][i % 3], mat_do_dan_cu: i * 100, vung_mu: false, ma_xa: 'X' + (i % 5), muc_dinh_vi: 1, giap_ranh: i === 0, lat: 10.7, lng: 106.7, uoc_luong: [], cap_nhat: '2027-01-0' + (1 + i % 3) }));
const bang = { criteria_weights: [['HQ01', 0.4], ['KN01', 0.6]].map(([ma_tieu_chi, w_toan_cuc]) => ({ ma_tieu_chi, w_toan_cuc })), delphi_criteria: [{ ma_tieu_chi: 'KN01', bat_buoc: true, trang_thai: 'giu_lai' }, { ma_tieu_chi: 'HQ01', bat_buoc: true, trang_thai: 'giu_lai' }, { ma_tieu_chi: 'KN02', bat_buoc: true, trang_thai: 'loai' }] };
const nhatKy = [], ra = []; let loiNk = null, ketQua = [], soMau = [];
const q = (d) => { const o = { select: () => o, eq: () => o, is: () => o, not: () => o, like: () => o, limit: () => o, order: () => o, maybeSingle: async () => ({ data: d }), then: (r) => r({ data: Array.isArray(d) ? d : [] }) }; return o; };
const g = { console: { error() {} }, setTimeout, Date, Blob: class { constructor(x) { csv = x[0]; } }, URL: { createObjectURL: () => '', revokeObjectURL() {} }, ScoringCore: require('../scoring-core.js'), StataCore: require('../stata-core.js'), AHPCore: require('../ahp-core.js'), PlannerCore: require('../planner-core.js'), PipelineCore: require('../pipeline-core.js'), MoTaCore: require('../mota-core.js'), escapeHtml: (x) => String(x).replace(/</g, '&lt;'), showToast: (t, m) => bao.push([t, m]),
  Swal: { fire: async (o) => { hoi.push(o); const v = swal.shift(); if (v === undefined) return { isConfirmed: false }; if (!o.input) return { isConfirmed: true }; const l = o.inputValidator(v); if (l) { bao.push(['chan', l]); return { isConfirmed: false }; } return { isConfirmed: true, value: v }; } },
  RISK_GROUP_COLORS: { 'Ưu tiên cao': '#1', 'Trung bình-cao': '#2', 'Trung bình': '#3', Thấp: '#4' },
  document: { getElementById: (i) => (el[i] = el[i] || {}), querySelectorAll: (s) => s === '.nc-td' || s === '.nc-lop' ? chon : [], createElement: () => ({ click() {} }) }, fetchAllRows: async (t) => (t === 'research_dataset_samples' ? diem.map((d) => ({ sample_code: 'M-' + d.diem_id, diem_id: d.diem_id })) : t === 'research_nhat_ky_cham' ? nhatKy.map((x) => ({ ...x, luc: '2026-12-31', nguoi: 'a@b' })) : t === 'research_ra_ket_luan' ? (assert.ok(khoa.outcome_opened_at || rpc.some((x) => x[0] === 'research_open_outcome'), 'chua mo thi khong doc ket luan da ra'), ra.map((x) => ({ ...x, truoc: 'Đ', luc: '2027-02-01' }))) : diem), sha256Hex: async () => 'sha256:' + 'a'.repeat(64), stableStringify: JSON.stringify, runStatsInBrowser: async (p) => { chayTk = p; return kqGia(p); },
  loadLib: async () => {}, XLSX: { utils: { json_to_sheet: (x) => { xuat = x; return {}; }, book_new: () => ({}), book_append_sheet() {}, sheet_to_json: () => nap }, writeFile() {}, read: () => ({ Sheets: { Muc_dinh_vi: {} } }) },
  L: { map: () => ({ setView() { return this; } }), tileLayer: () => ({ addTo() {} }), circleMarker: () => ({ bindPopup(x) { bao.push(['ghim', x]); return this; }, addTo() {} }) },
  supabaseClient: { auth: { getUser: async () => ({ data: { user: { email: 'a@b' } } }) }, from: (t) => t === 'analysis_runs' ? { ...q(luu.slice(-1)), insert: async (o) => { luu.push(o); return {}; } } : t === 'research_nhat_ky_cham' ? { ...q(nhatKy.map((x) => ({ ...x, luc: '2026-12-31', nguoi: 'a@b' }))), insert: async (o) => { if (loiNk) return { error: { message: loiNk } }; if (!/^[0-9a-f]{64}$/.test(o.bam_trong_so)) return { error: { message: 'check bam_trong_so' } }; nhatKy.push(o); return {}; } } : t === 'research_ra_ket_luan' ? { ...q(ra.map((x) => ({ ...x, truoc: 'Đ', luc: '2027-02-01' }))), insert: async (o) => { ra.push(...o); o.forEach((x) => { const k = ketQua.find((y) => 'M-' + y.diem_id === x.sample_code); k.da_ra = true; k.hl = x.sau; }); return {}; } } : q(t === 'research_locks' ? khoa : t === 'research_datasets' ? boDL : bang[t]), rpc: async (h, p) => { if (h === 'research_toado_cho') return { data: cho }; if (h === 'research_dinh_vi_xem') return { data: dvi }; if (h === 'research_dinh_vi_ban_do') { rpc.push([h, p]); return { data: 1 }; } if (h === 'research_dinh_vi_nap') { rpc.push([h, p]); return { data: { doi: 1, con_trong: 1 } }; } if (h === 'research_lop_xem') return { data: lopXr }; if (h === 'research_mo_ta_b') { rpc.push([h, p]); return { data: { ket_qua: ketQua, nguong: [{ param_code: 'ecoli', limit_min: null, limit_max: 0 }] } }; } if (h === 'research_open_outcome') { rpc.push([h, p]); return { data: moKq }; } rpc.push([h, p]); if (h === 'research_lock') khoa = { id: 'L', bam_mau: 'bam1', bam_nguong: 'bam2', payload: { payload: p.p_payload, diem: p.p_diem }, sha256: 'ab', nguoi_lap: '<b>x', nguoi_tham_du: 'Y', locked_at: '2027-01-01', nguong: p.p_payload.nguong }; if (h === 'research_unlock') khoa = null; return { data: { n: 10, BP01: 0 } }; } } };
const kqGia = (p) => JSON.parse(require('child_process').execFileSync('python', ['-X', 'utf8', '-c', 'import sys,json;sys.path.insert(0,".");from stats_core import run_research_validation as r;d=json.load(sys.stdin);print(json.dumps(r(d["points"],d["phuong_an"],bootstrap_n=100)))'], { cwd: goc, input: JSON.stringify(p), encoding: 'utf8' }));
vm.createContext(g); vm.runInContext(khoi + src.slice(b, kt), g);
// lấy nguyên văn một hàm của app.js (kết thúc ở dấu } cùng mức thụt)
const ham = (ten) => { const i = src.search(new RegExp('        (async )?function ' + ten + '\\(')); assert.ok(i > 0, ten); return src.slice(i, src.indexOf('\n        }\n', i) + 11); };
const chay = (ma, g2) => { vm.createContext(g2); vm.runInContext(ma, g2); return g2; };

// SPEC-025 (5.3): lỗi đọc ở bất kỳ lô nào thì dừng, không chạy thống kê, không lưu bằng chứng
async function module4() {
  const pts = Array.from({ length: 700 }, (_, i) => ({ point_code: 'P' + i, khong_dat: i % 7 ? 0 : 1, diem_r: 0.5, nhom_uu_tien: 'Thấp', n_mau: 1 }));
  const thu = async (loiTs, loiLo) => {
    const bao = []; let tk = 0, ghi = 0, lo = 0; const e = {};
    const g2 = chay(ham('runStatisticalValidation') + ';this.f=runStatisticalValidation;', { console: { log() {}, error() {}, warn() {} }, ScoringCore: g.ScoringCore, RESEARCH_GROUP_LABEL_TO_CODE: {}, window: { userRole: 'admin' },
      showToast: (t, m) => bao.push([t, m]), document: { getElementById: (i) => (e[i] = e[i] || {}) }, fetchAllRows: async () => pts, runStatsInBrowser: async () => { tk++; throw new Error('den thong ke'); },
      supabaseClient: { from: (t) => ({ insert: async () => { ghi++; return {}; }, select: () => (t === 'criteria_weights' ? Promise.resolve(loiTs ? { error: { message: 'mat mang TS' } } : { data: [{ ma_tieu_chi: 'KN01' }] }) : { in: async () => (++lo === loiLo ? { error: { message: 'mat mang lo' } } : { data: [] }) }) }) } });
    const kq = await g2.f(); return { kq, bao: bao.pop()[1], tk, ghi };
  };
  let r = await thu(true); assert.ok(r.kq === false && r.tk === 0 && r.ghi === 0 && /mat mang TS/.test(r.bao), JSON.stringify(r));
  r = await thu(false, 2); assert.ok(r.kq === false && r.tk === 0 && r.ghi === 0 && /mat mang lo/.test(r.bao), JSON.stringify(r));
  r = await thu(false, 0); assert.ok(r.tk === 1 && /den thong ke/.test(r.bao), 'khong loi thi phai chay toi thong ke: ' + JSON.stringify(r));
}

// SPEC-025 (5.4): chốt bằng một RPC, gửi kèm đúng phiếu đã dùng để tính
async function kamet() {
  const bao = [], goi = []; let loi = null, tai = 0;
  const g2 = chay(ham('commitKametResults') + ';this.f=commitKametResults;', { console: { error() {} }, kametAnalysisResult: [{ ma_tieu_chi: 'KN01', de_xuat: 'giu_lai', mqi: 4.5, icvi: 1, n_chuyen_gia: 9 }], kametPhieu: [{ ma_chuyen_gia: 'CG01' }], kametCoverage: { r1: 9, r2: 9 },
    Swal: { fire: async () => ({ isConfirmed: true }) }, document: { getElementById: () => ({}) }, showToast: (t, m) => bao.push([t, m]), loadKametAnalysis: async () => { tai++; },
    supabaseClient: { rpc: async (h, p) => { goi.push([h, p]); return loi ? { error: { message: loi } } : { data: 1 }; } } });
  await g2.f(); assert.strictEqual(goi.length, 1); const [h, p] = JSON.parse(JSON.stringify(goi[0])); assert.strictEqual(h, 'commit_kamet');
  assert.deepStrictEqual(p, { p_rows: [{ ma_tieu_chi: 'KN01', trang_thai: 'giu_lai', mqi: 4.5, icvi: 1 }], p_phieu: [{ ma_chuyen_gia: 'CG01' }] }); assert.deepStrictEqual([bao.pop()[0], tai], ['success', 1]);
  loi = 'Phiếu Delphi đã thay đổi'; await g2.f(); const b2 = bao.pop(); assert.ok(b2[0] === 'error' && /Phiếu Delphi đã thay đổi/.test(b2[1])); assert.strictEqual(tai, 1, 'bi tu choi thi giu bang cu de xem');
}
// SPEC-025 (5.7): không ghi được bằng chứng hoặc không điểm nào có R thì trả về false và không báo thành công
async function chamDiem() {
  const thu = async (loiGhi, attr) => {
    const bao = []; let td = '';
    const g2 = chay('const MIN_CRITERIA_COVERAGE = 0.5; let lastScoringRunResult;' + ham('runRiskScoringCore') + ';this.f=runRiskScoringCore;', { console: { log() {}, error() {}, warn() {} }, ScoringCore: g.ScoringCore, escapeHtml: String, setScoringProgress: (x) => { td = x; }, showToast: (t, m) => bao.push(t),
      renderScoringSummary() {}, renderScoringTable() {}, sha256Hex: async () => 'h', stableStringify: JSON.stringify, supabaseClient: { auth: { getUser: async () => ({ data: {} }) }, from: () => ({ upsert: async () => ({}), insert: async () => (loiGhi ? { error: { message: 'tu choi' } } : {}) }) } });
    const kq = await g2.f(['a', 'b'].map((c) => ({ point_code: c, khong_dat: 0, n_mau: 1 })), attr, [{ ma_tieu_chi: 'KN01', w_toan_cuc: 1 }], 'v'); return { kq, bao: bao.pop(), td };
  };
  const co = [{ point_code: 'a', vi_tri_mang: 'Đầu' }, { point_code: 'b', vi_tri_mang: 'Cuối' }];
  let k = await thu(false, co); assert.deepStrictEqual([k.kq, k.bao], [true, 'success']); assert.match(k.td, /ghi 1 analysis_run/);
  k = await thu(true, co); assert.deepStrictEqual([k.kq, k.bao], [false, 'error']); assert.match(k.td, /chưa có bằng chứng/);
  k = await thu(false, [{ point_code: 'a' }]); assert.deepStrictEqual([k.kq, k.bao], [false, 'warning']);
  assert.match(ham('runRiskScoring'), /return await runRiskScoringCore\(/);
}

// SPEC-025 (5.8): Tab 2 lấy CR ma trận gộp và số chuyên gia hợp lệ như Module 2
function tab2() {
  const o = {}, items = [{ ma_tieu_chi: 'KN01' }, { ma_tieu_chi: 'KN02' }, { ma_tieu_chi: 'KN03' }], tot = [[1, 3, 5], [1 / 3, 1, 2], [1 / 5, 1 / 2, 1]], xau = [[1, 9, 1 / 9], [1 / 9, 1, 9], [9, 1 / 9, 1]];
  const g2 = chay(ham('renderTab2') + ham('buildTab2Html') + ';this.f=renderTab2;', { AHPCore: g.AHPCore, ScoringCore: g.ScoringCore, escapeHtml: String, kametBadge: String, RESEARCH_GROUP_LABEL_FULL: {}, renderAhpHierarchyTree: () => '', drawTab2Chart() {}, document: { getElementById: () => o } });
  const crit = ['KN01', 'KN02', 'KN03'].map((m, i) => ({ ma_tieu_chi: m, ten_tieu_chi: m, nhom: 'KN', thu_tu: i, trang_thai: 'giu_lai', mdqi: null, mqi: i ? null : 4.5, qqi: null, vqi: i ? null : 11.25, icvi: i ? null : 0.89, mqi_kha_thi: null, ty_le_chua_co_dl: i ? null : 0.25 })), p = (ma, matrix, it) => ({ ma_chuyen_gia: ma, ma_tran_key: 'KN', items: it || items, matrix });
  const sub = [p('CG01', tot), p('CG02', tot), p('CG03', xau), p('CG99', tot), p('CG04', tot, items.slice(0, 2).concat({ ma_tieu_chi: 'KN09' }))];
  g2.f(crit, [], sub, ['CG01', 'CG02', 'CG03', 'CG04']); const cr = g.AHPCore.computeWeights(tot).cr.toFixed(4);
  assert.ok(o.innerHTML.includes('2 chuyên gia AHP hợp lệ (sơ bộ) · 3 người nộp không được tính')); assert.ok(o.innerHTML.includes('<td>KN</td><td>2</td>') && o.innerHTML.includes(cr)); assert.ok(!/CG0|CG99|undefined|NaN/.test(o.innerHTML)); assert.match(o.innerHTML, /<td>4,50<\/td>\s*<td>—<\/td>\s*<td>11,3; 0,89; —; 25,0<\/td>\s*<td>Giữ<\/td>[\s\S]*S-CVI\/Ave[^<]*<\/td><td><\/td><td><\/td><td>0,89<\/td><td><\/td>/);
  // tiêu chí Delphi giữ nhưng loại khi chốt AHP: vẫn ghi Giữ, vẫn vào S-CVI/Ave; danh sách cũ không khớp thì không dùng
  { const c3 = crit.map((c, i) => ({ ...c, icvi: [0.8, 0.9, 1][i], trang_thai: i === 2 ? 'du_tru' : 'giu_lai' })), t = (ma, giu) => ({ ma, giu, ly_do: giu ? null : 'chồng lấn KN01' });
    g2.f(c3, [], [], [], { tieu_chi: [t('KN01', true), t('KN02', true), t('KN03', false)] }); assert.match(o.innerHTML, /Giữ; dự trữ khi chốt danh sách AHP \(chồng lấn KN01\)[\s\S]*S-CVI\/Ave[^<]*<\/td><td><\/td><td><\/td><td>0,90</);
    g2.f(c3, [], [], [], { tieu_chi: [t('KN01', true), t('KN03', false)] }); assert.match(o.innerHTML, /Dự trữ<\/td>[\s\S]*S-CVI\/Ave[^<]*<\/td><td><\/td><td><\/td><td>0,85</); }
  g2.f(crit.map((c) => ({ ...c, trang_thai: 'ung_vien' })), [], [], []); assert.match(o.innerHTML, /Chưa có phiếu AHP hợp lệ/); assert.ok(!/số tạm/i.test(o.innerHTML), 'chua co trong so thi khong co nhan');
  // SPEC-028: nhãn nằm trong bảng nên CSV cũng có; đủ 8 chuyên gia và đúng danh sách thì hết nhãn
  const w = crit.map((c, i) => ({ ma_tieu_chi: c.ma_tieu_chi, nhom: 'KN', w_nhom: 1, w_cuc_bo: [0.5, 0.3, 0.2][i], w_toan_cuc: [0.5, 0.3, 0.2][i] })), bang = () => /id="table-ahp-weights-tab2"[\s\S]*?<\/table>/.exec(o.innerHTML)[0];
  g2.f(crit.map((c) => ({ ...c, trang_thai: 'ung_vien' })), w, [], []); assert.match(bang(), /SỐ TẠM/); assert.match(o.innerHTML, /chưa có tiêu chí nào được giữ lại sau Delphi; chưa có chuyên gia AHP hợp lệ/); assert.ok(!/ic-ok/.test(o.innerHTML), 'so tam khong co dau dat');
  const cg = Array.from({ length: 8 }, (_, i) => 'CG1' + i); g2.f(crit, w, cg.map((m) => p(m, tot)), cg); assert.ok(!/số tạm/i.test(o.innerHTML)); assert.match(o.innerHTML, /tiêu chí đã giữ lại\)/);
  g2.f(crit, w.slice(0, 2), cg.map((m) => p(m, tot)), cg); assert.match(bang(), /SỐ TẠM/);
}

// SPEC-025 (5.6): tab dài ra nhiều trang, không mất và không lặp nội dung; tiêu đề tạm được gỡ kể cả khi lỗi
async function pdf() {
  const anh = [], h = []; let loi = false; const mk = () => ({ getContext: () => ({ drawImage: (c, x, y) => anh.push([-y]) }), toDataURL: () => '', remove() { h.pop(); } });
  const g2 = chay(ham('pdfChiaTrang') + ham('pdfThemKhoi') + ham('pdfChanTrang') + ';this.f=pdfThemKhoi;this.chia=pdfChiaTrang;this.chan=pdfChanTrang;', { document: { createElement: mk }, html2canvas: async () => { if (loi) throw new Error('chup'); return { width: 1000, height: 3000 }; } });
  assert.deepStrictEqual([...g2.chia(2500, 1000, [900, 990, 1010, 1980])], [0, 990, 1980, 2500]); assert.deepStrictEqual([...g2.chia(2500, 1000, [100])], [0, 1000, 2000, 2500]); assert.deepStrictEqual([...g2.chia(800, 1000, [])], [0, 800]);
  const them = [], chu = []; let trang = 1; const p = { internal: { pageSize: { getWidth: () => 210, getHeight: () => 297 }, getNumberOfPages: () => trang }, addPage() { trang++; }, addImage: (a, b, x, y, w, c) => them.push([w, c]), setPage() {}, setFontSize() {}, setTextColor() {}, text: (t) => chu.push(t) };
  const e = { prepend: (x) => h.push(x), getBoundingClientRect: () => ({ width: 500, top: 0, bottom: 1500 }), querySelectorAll: () => [{ getBoundingClientRect: () => ({ bottom: 650 }) }] };
  await g2.f(p, e, 'Tiêu đề', false); assert.strictEqual(trang, them.length); assert.strictEqual(anh[1][0], 1300, 'cat o mep dong bang'); assert.ok(them.every(([w, c]) => w === 190 && c <= 273.01)); assert.ok(Math.abs(them.reduce((s, x) => s + x[1], 0) - 3000 * 0.19) < 1e-6, 'du chieu cao, khong ep');
  assert.strictEqual(h.length, 0); loi = true; await assert.rejects(() => g2.f(p, e, 'x', true)); assert.strictEqual(h.length, 0);
  g2.chan(p, null); assert.ok(chu.length === trang && chu.every((x) => /^[\x20-\x7e]+$/.test(x)), 'chan trang chi chu khong dau');
}
// SPEC-025: chân trang theo lần chạy đang hiện (DB có lần mới hơn vẫn không đổi); tab tải lỗi thì không xuất PDF
async function pdfDungLan() {
  const pts = Array.from({ length: 20 }, (_, i) => ({ point_code: 'P' + i, khong_dat: i % 2, diem_r: 0.5, nhom_uu_tien: 'Thấp', n_mau: 1 })), moi = '2030-01-01T00:00:00.000Z';
  const e = {}, chan = [], bia = [], luuPdf = [], ghi = [], bao = []; let hien = null, loiLuu = null, loiBang = null, lan = 0, giuaChung = null;
  const kq = (d) => { const o = {}; ['select', 'order', 'eq', 'in', 'like', 'limit', 'maybeSingle'].forEach((k) => { o[k] = () => o; }); o.then = (r) => r(d); return o; };
  const g2 = chay('let lastValidationResult = null, validationRunTime = null, researchTai = null, latestAnalysisRun = null, tab1Map = null, tab1Bo = "2025";' + ['runStatisticalValidation', 'saveValidationAnalysisRun', 'loadLatestAnalysisRunBadge', 'pdfChanTrang', ...(src.includes('function pdfKiemLanChay') ? ['pdfKiemLanChay'] : []), 'exportValidationPDF', 'exportResearchFullPDF', 'openResearchModal', 'loadResearchTab1', 'loadResearchTab2'].map(ham).join('\n') + ';this.kq=()=>lastValidationResult;', {
    NC_BO: 'nk2026', console: { log() {}, error() {}, warn() {} }, setTimeout: (f) => f(), Date, escapeHtml: String, stableStringify: JSON.stringify, sha256Hex: async () => 'h', ScoringCore: g.ScoringCore, AHPCore: g.AHPCore, RESEARCH_GROUP_LABEL_TO_CODE: {}, showToast: (t, m) => bao.push([t, m]), loadLib: async () => {}, switchResearchTab() {}, countRows: async () => 1, renderTab1() {}, renderTab2() {},
    window: { userRole: 'admin', jspdf: { jsPDF: class { constructor() { this.internal = { getNumberOfPages: () => 1, pageSize: { getHeight: () => 297 } }; } setPage() {} setFontSize() {} setTextColor() {} text(t) { chan.push(t); } save(t) { luuPdf.push(t); } } } },
    document: { getElementById: (i) => (e[i] = e[i] || { style: {} }), querySelector: () => null, querySelectorAll: () => [], createElement: () => ({ style: {}, remove() {} }), body: { appendChild: (x) => bia.push(x.innerHTML) } }, pdfThemKhoi: async () => { if (giuaChung) { const f = giuaChung; giuaChung = null; await f(); } },
    fetchAllRows: async (b) => { if (b === loiBang) throw new Error('mang'); return b === 'monitoring_points' ? pts : []; }, runStatsInBrowser: async () => ({ lan: ++lan, metadata: { n_points: 20, n_khong_dat: 10 } }), renderValidationResult: (r) => { hien = r.lan; },
    supabaseClient: { auth: { getUser: async () => ({ data: { user: { email: 'a@b' } } }) }, from: (b) => Object.assign(kq({ data: b === 'analysis_runs' ? [{ run_time: moi }] : [] }), { insert: async (o) => { if (loiLuu) return { error: { message: loiLuu } }; ghi.push(o.run_time); return {}; } }) } });
  const tong = async () => { g2.openResearchModal(); await g2.exportResearchFullPDF(); };
  await tong(); assert.deepStrictEqual([luuPdf.length, chan.pop()], [1, 'Chua chay kiem chung - Trang 1/1'], JSON.stringify(bao)); assert.match(bia.pop(), /Chưa chạy kiểm chứng/);
  assert.strictEqual(await g2.runStatisticalValidation(), true, JSON.stringify(bao)); assert.strictEqual(ghi.length, 1);
  await g2.exportValidationPDF(); assert.strictEqual(chan.pop(), `Run: ${ghi[0]} - Trang 1/1`); await tong(); assert.strictEqual(chan.pop(), `Run: ${ghi[0]} - Trang 1/1`); assert.match(bia.pop(), /Lần chạy kiểm chứng: /);
  loiLuu = 'mang'; assert.strictEqual(await g2.runStatisticalValidation(), false); assert.deepStrictEqual([hien, g2.kq().lan], [1, 1], 'khong luu duoc thi giu ket qua dang hien');
  const n = luuPdf.length; for (const [b, t] of [['water_reports', 'Tab 1'], ['delphi_responses', 'Tab 2']]) { loiBang = b; await tong(); const l = bao.pop(); assert.strictEqual(luuPdf.length, n, 'tab loi thi khong xuat'); assert.ok(l[0] === 'error' && l[1].includes(t + ' chưa tải được'), l[1]); }
  loiBang = null; await tong(); assert.strictEqual(luuPdf.length, n + 1, 'mo lai thi xuat duoc');
  loiLuu = null; for (const xuat of [tong, () => g2.exportValidationPDF()]) { await new Promise((r) => setTimeout(r, 3)); giuaChung = () => g2.runStatisticalValidation(); await xuat(); assert.strictEqual(luuPdf.length, n + 1, 'doi lan chay giua chung thi khong luu'); assert.match(bao.pop()[1], /vừa đổi trong lúc xuất/); }
  giuaChung = async () => { loiBang = 'delphi_responses'; g2.openResearchModal(); }; await tong(); assert.strictEqual(luuPdf.length, n + 1, 'mo lai cua so giua chung thi khong luu'); assert.match(bao.pop()[1], /vừa được mở lại/);
}
// SPEC-027: Tab 1 bộ 2026: chưa mở kết quả thì không gọi hàm B; đã mở thì có Bảng 3.2
async function moTa2026() {
  const e = {}, goi = [], tron = []; let dao = false; let mo = false, loi = null, loiB = null, goBo = 0, khung = null; global.WaterValueCore = require('../water-value-core.js');
  const mau = [1, 2, 3].map((i) => ({ stt: i, diem_id: 'P' + i, loai_hinh: 'dinh_ky', khu_vuc: 'KHUVUC1', loai_mau: 'NMN', vi_tri_mang: null, ma_xa: '70101001', muc: i === 3 ? 3 : 1, vung_cap_nuoc: 'sawaco' }));
  const lop = { addTo() { return this; }, bindPopup(h) { tron.push(h); return this; }, setView() { return this; }, invalidateSize() {}, fitBounds() {}, remove() { goBo++; }, getBounds: () => ({ isValid: () => true }) };
  const g3 = chay('let researchTai = null, tab1Map = null; const NC_BO = "nk2026"; let tab1Bo = "2026";' + ['loadMoTa2026', 'htmlMoTa', 'veBanDoMoTa', 'loadResearchTab1', 'chonBoTab1'].map(ham).join('\n') + ';this.cho=()=>researchTai;', {
    console: { log() {}, error() {}, warn() {} }, setTimeout: (f) => f(), MoTaCore: require('../mota-core.js'), drawTab1BoundaryOverlay() {}, escapeHtml: (v) => String(v ?? '').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    L: { map: () => lop, tileLayer: () => lop, featureGroup: () => lop, circleMarker: () => lop, latLngBounds: (d) => { khung = d; return { isValid: () => true }; } }, countRows: async () => { goi.push('2025'); throw new Error('dung o day'); },
    document: { getElementById: (i) => (e[i] = e[i] || { style: {} }), querySelectorAll: () => [] },
    supabaseClient: { rpc: async (h) => { goi.push(h); if (loiB && h === 'research_mo_ta_b') return { error: { message: loiB.trim() } }; return loi ? { error: { message: loi } } : { data: h === 'research_mo_ta_a' ? { mau, xa: [{ ma: '70101001', ten: '<b>X', lat: 10.7, lng: 106.7 }].concat(dao ? [{ ma: '71713027', ten: 'Đặc khu Côn Đảo', lat: 8.7, lng: 106.6 }] : []), da_mo: mo } : { bo_sung: true, nhom_a: ['ecoli'], nguong: [{ param_code: 'ecoli', limit_min: null, limit_max: 0 }], ket_qua: [1, 2, 3].map((i) => ({ stt: i, diem_id: 'P' + i, hl: i === 1 ? 'K' : 'Đ', vs: i === 2 ? null : 'Đ', xn: 'Đ', mt: 'Đ', gt: { ecoli: i === 1 ? 2 : 0 } })) } }; } } });
  const trang = () => e['tab1-content'].innerHTML;
  assert.strictEqual(await g3.loadResearchTab1(), true, trang()); assert.deepStrictEqual(goi, ['research_mo_ta_a']); assert.match(trang(), /Xem được sau khi khóa tiêu chí/); assert.ok(!/id="mt-bang_3_2"|NaN|undefined|khong_dat/.test(trang()));
  assert.match(trang(), /loại <b>1<\/b> mẫu định vị Mức 3 → <b>2<\/b> mẫu hợp lệ/); assert.ok(tron.length === 1 && /&lt;b&gt;X/.test(tron[0]) && !/không đạt/.test(tron[0]), tron[0]);
  mo = true; goi.length = 0; assert.strictEqual(await g3.loadResearchTab1(), true, trang()); assert.deepStrictEqual(goi, ['research_mo_ta_a', 'research_mo_ta_b']); assert.match(trang(), /id="mt-bang_3_2"[\s\S]*Phân tích bổ sung|Phân tích bổ sung[\s\S]*id="mt-bang_3_2"/); assert.match(trang(), /<td>50,0 \(9,5–90,5\)<\/td>/); assert.match(trang(), /1 \(1 chưa xác định\)/); assert.match(tron.pop(), /1 mẫu không đạt/); assert.ok(!/NaN|undefined/.test(trang()));
  loiB = 'rớt <mạng>'; assert.strictEqual(await g3.loadResearchTab1(), undefined, 'thieu phan B thi khong xuat PDF'); assert.match(trang(), /id="mt-bang_3_1"[\s\S]*Không tải được phần kết quả: rớt &lt;mạng/); loiB = ' '; const go = goBo; assert.strictEqual(await g3.loadResearchTab1(), undefined); assert.strictEqual(goBo, go + 1, 'go ban do cu truoc khi tai lai'); loiB = null;
  loi = '<mang>'; assert.strictEqual(await g3.loadResearchTab1(), undefined, 'loi thi PDF phai bi chan'); assert.match(trang(), /&lt;mang/); loi = null;
  dao = true; mau[1].ma_xa = '71713027'; tron.length = 0; await g3.loadResearchTab1(); assert.deepStrictEqual([khung.length, khung[0][0], tron.length], [1, 10.7, 2], 've ca hai, chi canh theo dat lien'); assert.strictEqual(e['mt-dac-khu'].textContent, 'Ngoài khơi: Đặc khu Côn Đảo có 1 điểm giám sát, 0 mẫu không đạt.');
  g3.chonBoTab1('2025'); await g3.cho(); assert.ok(goi.includes('2025') && !goi.includes('research_mo_ta_a', goi.indexOf('2025')));
}
// SPEC-036 (5.2): xem rồi chốt danh sách AHP; thiếu mức định vị thì không có nút; gửi đúng kết quả đang xem
async function chotAhp() {
  const goc = [bang.delphi_criteria, { ...boDL }, diem.map((p) => p.ma_xa)], h = () => el['nc-ket-qua'].innerHTML, C = (ma, x) => ({ ma_tieu_chi: ma, nhom: ma.slice(0, 2), bat_buoc: false, trang_thai: 'giu_lai', mqi: 4.5, icvi: 1, ...x });
  const ds = [C('KN01', { bat_buoc: true }), C('HQ01'), C('KN03'), C('KN09', { trang_thai: 'du_tru' })]; bang.delphi_criteria = ds; diem.forEach((p, i) => { p.ma_xa = i < 5 ? '70100001' : '71700001'; });
  await g.ncChotDanhSachAhp(); assert.match(bao.pop()[1], /cần xem danh sách/);
  await g.ncXemDanhSachAhp(); assert.match(h(), /<b>2\/3<\/b> tiêu chí vào AHP, tính trên 10 điểm/); assert.match(h(), /XR03[\s\S]*Dự trữ\.<\/b> Có dữ liệu ở 0,0%/); assert.match(h(), /ncChotDanhSachAhp\(\)/); assert.ok(!/NaN|undefined|XR09|KN0/.test(h()), h()); assert.ok(h().includes(require('../mota-core.js').KHU_VUC.find((k) => k.tien_to === '717').ten));
  await g.ncChotDanhSachAhp(); assert.strictEqual(rpc.length, 0, 'chua xac nhan thi khong goi'); swal = [true]; await g.ncChotDanhSachAhp(); const [ten, p] = rpc.pop();
  assert.deepStrictEqual([ten, p.p_dataset, p.p_cap_nhat, [...p.p_ket_qua.tieu_chi].map((t) => t.ma + t.giu).join()], ['research_chot_danh_sach_ahp', 'nk2026', '2027-01-03', 'KN01true,HQ01true,KN03false']); assert.match(bao.pop()[1], /Đã chốt/); await nghi();
  // đã chốt: xét lại đủ 3 tiêu chí ban đầu dù KN03 đã thành dự trữ; tiêu chí được giữ đổi thì báo hết hiệu lực
  ds[2].trang_thai = 'du_tru'; Object.assign(boDL, { chot_ahp_luc: '2027-03-01T00:00:00Z', chot_ahp_boi: '<b>x', danh_sach_ahp: p.p_ket_qua }); await g.ncXemDanhSachAhp(); assert.match(h(), /2\/3/); assert.ok(/Đã chốt lúc/.test(h()) && !/<b>x|không còn hiệu lực/.test(h()));
  ds[3].trang_thai = 'giu_lai'; await g.ncXemDanhSachAhp(); assert.match(h(), /không còn hiệu lực/); ds[3].trang_thai = 'du_tru';
  diem[0].muc_dinh_vi = null; await g.ncXemDanhSachAhp(); assert.match(h(), /còn 1 điểm chưa xếp mức định vị/); assert.ok(!/ncChotDanhSachAhp/.test(h())); await g.ncChotDanhSachAhp(); assert.match(bao.pop()[1], /cần xem danh sách/); diem[0].muc_dinh_vi = 1;
  diem[1].can_tinh_lai = true; await g.ncXemDanhSachAhp(); assert.match(bao.pop()[1], /Tính tiêu chí từ bản đồ/); delete diem[1].can_tinh_lai; ds[0].trang_thai = 'vong_sau'; await g.ncXemDanhSachAhp(); assert.match(bao.pop()[1], /chưa chốt xong Delphi/);
  bang.delphi_criteria = goc[0]; Object.keys(boDL).forEach((k) => delete boDL[k]); Object.assign(boDL, goc[1]); diem.forEach((d, i) => { d.ma_xa = goc[2][i]; }); rpc.length = bao.length = hoi.length = 0; swal = []; el['nc-ket-qua'] = {};
}
const nghi = () => new Promise((r) => setTimeout(r, 5));
(async () => {
  await moTa2026(); await chotAhp();
  await g.ncHienKhoa(); assert.match(el['nc-ket-qua'].innerHTML, /Chưa khóa/);
  await g.ncKhoa(); assert.match(bao.pop()[1], /chấm thử/); assert.strictEqual(rpc.length, 0);
  // SPEC-036 (5.3): không ghi lý do hoặc không ghi được nhật ký thì không hiện điểm nào
  await g.ncChamThu(); assert.strictEqual(nhatKy.length, 0); swal = ['ab']; await g.ncChamThu(); assert.strictEqual(nhatKy.length, 0); loiNk = 'mat mang'; swal = ['Chấm lần đầu']; bao.length = 0; await g.ncChamThu(); assert.match(bao.pop()[1], /nhật ký/); assert.ok(!/10\/10/.test(el['nc-ket-qua'].innerHTML)); await g.ncKhoa(); assert.match(bao.pop()[1], /chấm thử/); loiNk = null;
  swal = ['Chấm lần đầu']; await g.ncChamThu(); assert.deepStrictEqual(JSON.parse(JSON.stringify(nhatKy)), [{ dataset_id: 'nk2026', bam_trong_so: 'a'.repeat(64), so_diem_r: 10, ghi_chu: 'Chấm lần đầu' }]);
  assert.match(el['nc-ket-qua'].innerHTML, /R trùng R_NC[\s\S]*chưa có chuyên gia AHP hợp lệ[\s\S]*Điểm đủ điều kiện xếp hạng[\s\S]*Ngoài ranh giới<\/td><td>10<\/td><td>10/);
  assert.match(el['nc-ket-qua'].innerHTML, /<b>10\/10<\/b>/); assert.match(el['nc-ket-qua'].innerHTML, /XR01/); assert.ok(!/KN01|NaN|undefined/.test(el['nc-ket-qua'].innerHTML));
  await g.ncXuatCsv(); assert.strictEqual(csv.trim().split('\n').length, 18); assert.strictEqual(nhatKy.length, 2); assert.match(csv, /R_thap,R_cao/); assert.match(csv, /# nguong_m,XR02,10,XR08,500,HQ02,300/); assert.match(el['nc-ket-qua'].innerHTML, /XR02 dưới 10 m[\s\S]*Đúng theo đề cương/); assert.ok(!/NaN|undefined/.test(csv));
  diem[0].muc_dinh_vi = null; await g.ncKhoa(); assert.match(bao.pop()[1], /1 điểm chưa xếp mức/); diem[0].muc_dinh_vi = 1;
  swal = ['ab']; await g.ncKhoa(); assert.strictEqual(rpc.length, 0); bao.length = 0;
  swal = ['Nguoi A']; await g.ncKhoa(); await nghi(); assert.strictEqual(rpc[0][0], 'research_lock'); const p = rpc[0][1];
  assert.strictEqual(p.p_cap_nhat, '2027-01-03'); assert.strictEqual(p.p_diem.length, 10); assert.deepStrictEqual({ ...p.p_payload.trong_so }, { HQ01: 0.4, KN01: 0.6 }); assert.ok(!('diem' in p.p_payload) && p.p_payload.nguong_kamet.icvi === 0.78 && p.p_payload.jenks_r_nc.length === 2 && p.p_payload.chuan_hoa.HQ01.max === 900);
  assert.deepStrictEqual({ ...p.p_payload.nguong }, { XR02: 10, XR08: 500, HQ02: 300 }); assert.match(hoi.at(-1).inputLabel, /XR02 dưới 10 m/);
  assert.match(g.ncDongNguong({ XR02: 8.5, XR08: 500, HQ02: 300 }), /8,5 m cột nước[\s\S]*Khác đề cương: XR02 \(đề cương 10 m\)/);
  assert.match(el['nc-ket-qua'].innerHTML, /Đang khóa[\s\S]*&lt;b>x[\s\S]*XR02 dưới 10 m/); assert.match(el['nc-khoa'].innerHTML, /Hủy khóa/);
  // biên bản P9.1 và bản đồ có ngay sau khi khóa, chưa gọi mở kết quả
  assert.match(p.p_payload.ly_do_bo_cap_nuoc, /chưa có chuyên gia/); const bb = el['nc-ket-qua'].innerHTML; assert.match(bb, /id="nc-bien-ban"[\s\S]*XR01: 100,0%[\s\S]*bam1[\s\S]*bam2[\s\S]*2 lần[\s\S]*Chấm lần đầu[\s\S]*Chưa mở kết quả/); assert.ok(!/undefined|NaN|null|KN01/.test(bb), bb);
  bao.length = 0; await g.ncBanDoKhoa(); assert.strictEqual(bao.filter((x) => x[0] === 'ghim').length, 20, JSON.stringify(bao.slice(-1))); assert.ok(!rpc.some((x) => x[0] === 'research_open_outcome')); bao.length = 0;
  swal = ['ngan']; await g.ncKhoa(); assert.strictEqual(rpc.length, 1); swal = ['Sửa ngưỡng áp lực']; await g.ncKhoa(); assert.strictEqual(rpc[1][0], 'research_unlock');
  swal = ['8,5', '750']; await g.ncTinhTieuChi(); assert.strictEqual(rpc[2][1].p_nguong_ap_luc_m, 8.5); assert.strictEqual(rpc[2][1].p_ban_kinh_o_nhiem_m, 750); assert.match(el['nc-ket-qua'].innerHTML, /Chưa tính XR08/); swal = ['', '10']; await g.ncTinhTieuChi(); assert.strictEqual(rpc.length, 3, 'ban kinh vo ly'); swal = ['', '500']; await g.ncTinhTieuChi(); assert.strictEqual(rpc.length, 3, 'khong duoc bo trong nguong XR02'); swal = ['1e309', '500']; await g.ncTinhTieuChi(); assert.strictEqual(rpc.length, 3, 'so vo han'); boDL.nguong_ap_luc_m = null; hoi.length = 0; swal = ['10', '500']; await g.ncTinhTieuChi(); assert.strictEqual(hoi[0].inputValue, '10'); assert.strictEqual(rpc[3][1].p_nguong_ap_luc_m, 10);
  swal = ['Chấm lại']; bao.length = 0; await g.ncChamThu(); assert.match(bao.pop()[1], /chưa có ngưỡng XR02/); boDL.nguong_ap_luc_m = 10;
  bang.delphi_criteria[2].trang_thai = 'giu_lai'; bao.length = 0; swal = ['Chấm lại']; await g.ncChamThu(); assert.match(bao[0][1], /chưa khớp/);
  // duyệt tọa độ: địa chỉ thoát HTML, bắt buộc căn cứ/lý do, chỉ gửi điểm đã chọn
  cho = [{ id: 7, diem_id: 'NK26-001', dia_chi: '<img>', xa_cu: 'Phường A', xa_moi: 'Phường B', lech_m: 1500.4, lat: 10.7, lng: 106.7, xac_nhan: 'Đúng – đã đo GPS tại vòi lấy mẫu' }, { id: 8, diem_id: 'NK26-002', dia_chi: null, xa_cu: null, xa_moi: 'Phường B', lech_m: 20, lat: 10.7, lng: 106.7, xac_nhan: null }];
  await g.ncToaDo(); const bangTd = el['nc-ket-qua'].innerHTML; assert.match(bangTd, /<b>2<\/b> đề xuất/); assert.match(bangTd, /&lt;img>/); assert.match(bangTd, /1500 \(trên 1 km\)/); assert.match(bangTd, /<td>Mức 1<\/td>/); assert.match(bangTd, /chưa đủ căn cứ/); assert.ok(!/undefined|NaN|<td>null/.test(bangTd));
  el['nc-td-muc'] = { value: '' }; el['nc-td-ghi-chu'] = { value: '' }; const truoc = rpc.length; bao.length = 0;
  await g.ncXuLyToaDo(true); assert.match(bao.pop()[1], /chưa chọn/); chon = [{ checked: true, value: '7' }, { checked: false, value: '8' }];
  await g.ncXuLyToaDo(false); assert.match(bao.pop()[1], /lý do/); el['nc-td-muc'].value = '1'; await g.ncXuLyToaDo(true); assert.match(bao.pop()[1], /căn cứ/);
  el['nc-td-ghi-chu'].value = 'GPS'; await g.ncXuLyToaDo(true); assert.strictEqual(rpc.length, truoc, 'bam Huy thi khong ghi');
  swal = [1]; await g.ncXuLyToaDo(true); assert.deepStrictEqual(JSON.parse(JSON.stringify(rpc.pop())), ['research_toado_duyet', { p_dataset: 'nk2026', p_ids: [7], p_duyet: true, p_ghi_chu: 'GPS', p_muc: 1 }]);
  cho = []; await g.ncToaDo(); assert.match(el['nc-ket-qua'].innerHTML, /Không có đề xuất/);
  diem[0].can_tinh_lai = true; bao.length = 0; swal = ['Chấm lại']; await g.ncChamThu(); assert.match(bao[0][1], /Tính tiêu chí từ bản đồ/);
  // đợt 3: lớp ranh
  await g.ncLop(); assert.match(el['nc-ket-qua'].innerHTML, /Chưa nạp lớp/); lopXr = [{ id: 'way/1', loai: 'khu_cong_nghiep', ten: '<img>', trang_thai: 'cho_duyet', dien_tich_ha: 12.34, so_diem: 3 }];
  await g.ncLop(); assert.match(el['nc-ket-qua'].innerHTML, /<b>1<\/b> vùng chờ rà[\s\S]*&lt;img>/); chon = []; bao.length = 0; await g.ncDuyetLop('dung'); assert.match(bao.pop()[1], /chưa chọn/);
  chon = [{ checked: true, value: 'way/1' }]; await g.ncDuyetLop('dung'); assert.deepStrictEqual(JSON.parse(JSON.stringify(rpc.pop())), ['research_lop_duyet', { p_ids: ['way/1'], p_trang_thai: 'dung' }]);
  // mức định vị: xuất, nạp, tệp sai thì không ghi
  await g.ncDinhVi(); assert.match(el['nc-ket-qua'].innerHTML, /Mức 2 <b>1<\/b>[\s\S]*chưa xếp <b>1<\/b>[\s\S]*50,0%/); await g.ncTaiDinhVi(); assert.strictEqual(xuat.length, 2); assert.notStrictEqual(xuat[0]['Địa chỉ'][0], '=');
  assert.ok(!/Nhận Mức 2|cần xem/.test(el['nc-ket-qua'].innerHTML)); Object.assign(dvi[1], { ban_do: 'phu_hop', ban_do_mo_ta: 'cách 5 m' }); dvi.push({ diem_id: 'NK26-2', dia_chi: '<img>', lat: 10.7, lng: 106.7, muc: null, xac_nhan: 'Đúng – khớp chính xác địa chỉ', ban_do: 'lech', ban_do_mo_ta: 'lệch phường' });
  await g.ncDinhVi(); assert.match(el['nc-ket-qua'].innerHTML, /Nhận Mức 2 cho 1 điểm[\s\S]*1 điểm cần xem[\s\S]*&lt;img>[\s\S]*lệch phường/); assert.ok(!/undefined|NaN/.test(el['nc-ket-qua'].innerHTML)); rpc.length = 0; await g.ncNhanBanDo(); assert.strictEqual(rpc.length, 0); swal = [1]; await g.ncNhanBanDo(); assert.strictEqual(rpc[0][0], 'research_dinh_vi_ban_do'); dvi.pop();
  rpc.length = 0; bao.length = 0; el['nc-dv-tep'] = { files: [] }; await g.ncNapDinhVi(); assert.match(bao.pop()[1], /chưa chọn tệp/); el['nc-dv-tep'] = { files: [{ arrayBuffer: async () => 0 }] };
  nap = xuat.map((x) => ({ ...x, 'Mức định vị': 5 })); await g.ncNapDinhVi(); assert.match(bao.pop()[1], /2 dòng sai/); nap = xuat; await g.ncNapDinhVi(); assert.match(bao.pop()[1], /chưa có dòng nào/, 'tep khong sua thi khong gui'); nap = xuat.map((x) => ({ ...x, 'Căn cứ': x['Căn cứ'] && 'Nhóm đã xem' })); await g.ncNapDinhVi(); assert.strictEqual(rpc.length, 0, 'bam Huy thi khong ghi');
  swal = [1]; await g.ncNapDinhVi(); assert.deepStrictEqual(JSON.parse(JSON.stringify(rpc.pop())), ['research_dinh_vi_nap', { p_dataset: 'nk2026', p_dong: [{ diem_id: 'NK26-0', lat: 10.7, lng: 106.7, muc: 2, muc_cu: 2, can_cu: 'Nhóm đã xem' }] }]);
  // đợt 3: mở kết cục và kiểm chứng (kết cục giả)
  delete diem[0].can_tinh_lai; khoa = null; rpc.length = 0; bao.length = 0; await g.ncKiemChung(); assert.match(bao.pop()[1], /phải khóa/); assert.strictEqual(rpc.length, 0, 'chua khoa thi khong goi mo ket cuc');
  const kq = Object.assign(g.ScoringCore.chamBoDuLieu(diem, bang.criteria_weights, ['KN01', 'HQ01']), { nguong: { XR02: 10, XR08: 500, HQ02: 300 }, trong_so_bo_cap_nuoc: null, ly_do_bo_cap_nuoc: 'chưa có chuyên gia AHP hợp lệ' }), { diem: dk, ...pl } = JSON.parse(JSON.stringify(kq));
  khoa = { id: 'L', sha256: 'ab', nguoi_lap: 'x', nguoi_tham_du: 'Y', locked_at: '2027-01-01', nguong: pl.nguong, outcome_opened_at: null, payload: { payload: pl, diem: dk } };
  moKq = { lock_id: 'L', sha256: 'ab', mo_luc: 'x', bo_sung: false, diem: diem.map((d, i) => ({ diem_id: d.diem_id, khong_dat: i === 9 ? null : Number(i === 8 || i === 2), khong_dat_gop_dot_xuat: Number(i > 7), khong_dat_mau_dau: Number(i === 8), khong_dat_nhom_a: null, n_mau: 1, du_nhom_a: null })) };
  // SPEC-025 (5.2): dữ liệu lệch bản khóa thì dừng TRƯỚC khi hỏi và trước khi ghi thời điểm mở
  dk[3].r_nc += 0.01; hoi.length = 0; swal = ['mo ket qua']; await g.ncKiemChung(); assert.match(bao.pop()[1], /không trùng bản khóa \(1 điểm/); assert.strictEqual(rpc.length, 0, 'lech thi khong mo'); assert.strictEqual(hoi.length, 0); dk[3].r_nc -= 0.01; dk[3].r += 0.01; await g.ncKiemChung(); assert.match(bao.pop()[1], /không trùng bản khóa \(1 điểm/, 'R lech ma R_NC khong lech'); dk[3].r -= 0.01; hoi.length = 0; swal = [];
  const du = moKq.diem; moKq.diem = du.slice(1); khoa.outcome_opened_at = 'x'; await g.ncKiemChung(); assert.match(bao.pop()[1], /thiếu điểm/); assert.strictEqual(luu.length, 0); moKq.diem = du; khoa.outcome_opened_at = null; rpc.length = 0;
  await g.ncKiemChung(); swal = ['co']; await g.ncKiemChung(); assert.strictEqual(rpc.length, 0, 'khong xac nhan dung thi khong mo'); bao.length = 0;
  // SPEC-036 (5.3): còn mẫu K/Đ lệch chưa rà thì không chạy thống kê, không hiện R; rà xong mới chạy
  ketQua = diem.map((d, i) => ({ stt: i + 1, diem_id: d.diem_id, hl: i === 2 || i === 8 ? 'K' : 'Đ', hl_goc: i === 2 ? 'Đ' : i === 8 ? 'K' : 'Đ', gt: { ecoli: i === 2 || i === 8 ? 3 : 0 } })); ketQua[2].hl = 'Đ'; chayTk = null;
  swal = ['mo ket qua']; await g.ncKiemChung(); const le = el['nc-ket-qua'].innerHTML; assert.strictEqual(chayTk, null); assert.match(le, /<b>1<\/b> mẫu có kết luận[\s\S]*M-NK26-2[\s\S]*ecoli = 3/); assert.ok(!/AUC|R_NC:|hạng/.test(le) && !/M-NK26-8/.test(le));
  el['nc-ra-nguoi'] = { value: 'Người B' }; el['nc-ra-0'] = { value: '' }; el['nc-ra-cc-0'] = { value: 'x' }; await g.ncLuuRa(); assert.match(bao.pop()[1], /chưa chọn/); el['nc-ra-0'].value = 'K'; await g.ncLuuRa(); assert.match(bao.pop()[1], /căn cứ/); el['nc-ra-cc-0'].value = 'Phiếu gốc số 2'; await g.ncLuuRa(); assert.strictEqual(ra.length, 0, 'chua xac nhan');
  khoa.outcome_opened_at = 'x'; khoa.outcome_opened_by = 'a@b'; rpc.length = 0; swal = [1]; await g.ncLuuRa(); assert.ok(/Đã rà hết/.test(el['nc-ket-qua'].innerHTML) && !rpc.some((x) => x[0] === 'research_open_outcome'), 'nguoi ra khong duoc thay diem so'); assert.deepStrictEqual(JSON.parse(JSON.stringify(ra)), [{ dataset_id: 'nk2026', sample_code: 'M-NK26-2', sau: 'K', nguoi_ra: 'Người B', can_cu: 'Phiếu gốc số 2' }]); khoa.outcome_opened_at = null; bao.length = 0; rpc.length = 0;
  swal = ['mo ket qua']; await g.ncKiemChung(); assert.deepStrictEqual(bao.filter((x) => x[0] !== 'ghim'), []); assert.strictEqual(rpc[0][1].p_lock, 'L'); { const t = rpc.map((x) => x[0]); assert.ok(t.includes('research_mo_ta_b') && t.lastIndexOf('research_open_outcome') > t.lastIndexOf('research_mo_ta_b'), 'ket cuc phai doc lai sau khi biet da ra het'); } const h = el['nc-ket-qua'].innerHTML;
  assert.match(h, /<b>AUC 0,\d{3}<\/b>; không có khoảng tin cậy vì dưới 5 điểm không đạt/); assert.match(h, /Vị trí điểm không đạt[^<]*NK26-2 hạng \d+\/9[^<]*/);
  assert.match(h, /id="nc-bang-3-8"[\s\S]*<td>Cao<\/td>[\s\S]*<td>Trung bình<\/td>[\s\S]*<td>Thấp<\/td><td>\d<\/td><td>[^<]*<\/td><td>—/); const b39 = /id="nc-bang-3-9"[\s\S]*?<\/table>/.exec(h)[0]; assert.ok((b39.match(/<tr>/g) || []).length >= 30 && !/<td><\/td>|<td>thiếu/.test(b39)); assert.match(b39, /mẫu đầu tiên của mỗi điểm<\/td><td>không áp dụng/); assert.match(b39, /chính xác/); assert.match(b39, /Bỏ nhóm chuyên gia đơn vị cấp nước<\/td><td>không tính, chưa có chuyên gia/); assert.match(h, /9 điểm, <b>2<\/b> điểm không đạt; 1 điểm không có kết cục/); assert.match(h, /không kết luận/); assert.match(h, /Fisher/); assert.match(h, /±20%/); assert.match(h, /không tính, chưa có danh mục nhóm A/); assert.ok(!/undefined|NaN|null|KN0|bổ sung/.test(h), (/.{60}(undefined|NaN|null|KN0|bổ sung).{40}/.exec(h) || [])[0]);
  assert.strictEqual(bao.filter((x) => x[0] === 'ghim').length, 10); assert.ok(luu.length === 1 && luu[0].mo_ta.startsWith('Nghiên cứu 2026') && luu[0].ket_qua_kiem_dinh.khoa.id === 'L'); assert.ok(!/diem_id|"lat"/.test(JSON.stringify(chayTk.points)), 'khong gui ma diem, toa do vao bo tinh');
  // SPEC-026: khối kiểu Stata có dòng nguồn trong từng khung chụp; tệp chữ tải về đủ khối và nguồn
  const kh = h.split('class="stata-khoi"').slice(1); assert.ok(kh.length >= 6 && kh.every((x) => /class="stata-hinh"[\s\S]*Nguồn: HCDC-Sentinel\.[\s\S]*không kết luận/.test(x)), 'moi hinh phai co nguon'); assert.match(h, /<b>\. ranksum r_nc, by\(khong_dat\)<\/b>[\s\S]*Area under ROC curve/);
  g.ncTaiStata(); assert.ok(/\. tabulate nhom khong_dat, row exact\r\n/.test(csv) && /Nguồn: HCDC-Sentinel/.test(csv) && !/undefined|NaN/.test(csv));
  g.ncXuatKiemChung(); const dg = csv.trim().split('\n'); assert.strictEqual(dg.filter((x) => /^"?NK26-/.test(x)).length, 10); assert.ok(dg.some((x) => /kq\.chinh\.auc,/.test(x)) && !/undefined|NaN|\[object/.test(csv) && dg.some((x) => /bien_XR01/.test(x)) && dg.some((x) => x.startsWith('# kq.seed,42')));
  assert.match(h, /Độ ổn định thứ hạng R[\s\S]*Khu vực<\/th>[\s\S]*Loại mẫu<\/th>/); assert.strictEqual(luu[0].ket_qua_kiem_dinh.on_dinh.map((x) => x.nhom).join(), 'Khu vực,Loại mẫu');
  khoa.outcome_opened_at = '2027-02-01'; await g.ncHienKhoa(); assert.match(el['nc-ket-qua'].innerHTML, /M-NK26-2: trước Đ, sau K; Người B[\s\S]*2 \/ 9; 0[\s\S]*1–4 điểm không đạt[\s\S]*không kết luận/);
  // sửa kết luận đã rà: hiện lại mẫu đã rà, thêm dòng mới; biên bản không dùng kết quả chạy trước lần sửa
  await g.ncSuaRa(); assert.match(el['nc-ket-qua'].innerHTML, /Sửa kết luận đã rà[\s\S]*M-NK26-2[\s\S]*đã rà thành K[\s\S]*Giữ nguyên/); el['nc-ra-0'].value = 'Đ'; el['nc-ra-cc-0'].value = 'Xem lại phiếu gốc'; swal = [1]; await g.ncLuuRa(); assert.strictEqual(ra.length, 2); assert.strictEqual(ketQua[2].hl, 'Đ');
  { await g.ncHienKhoa(); assert.match(el['nc-ket-qua'].innerHTML, /Chưa chạy kiểm chứng với kết luận hiện tại/); } ra.pop(); ketQua[2].hl = 'K';
  moKq.bo_sung = true; khoa.outcome_opened_at = 'x'; await g.ncKiemChung(); assert.match(el['nc-ket-qua'].innerHTML, /Phân tích bổ sung/); assert.match(luu[1].mo_ta, /bổ sung/);
  khoa.payload.diem[3].r_nc += 0.01; bao.length = 0; await g.ncKiemChung(); assert.match(bao[0][1], /không trùng bản khóa \(1 điểm/); assert.strictEqual(luu.length, 2);
  await module4(); await kamet(); await chamDiem(); tab2(); await pdf(); await pdfDungLan();
  console.log('✅ nghien_cuu_ui_smoke: tất cả đạt');
})().catch((e) => { console.error(e); process.exit(1); });

// MODULE 6 — Giao diện "Đề xuất kế hoạch lấy mẫu" (admin). Logic chọn điểm nằm ở planner-core.js (có test);
// R do ScoringCore tính với trọng số criteria_weights và tham số chuẩn hóa CỐ ĐỊNH từ lần chạy Module 3.
// Không ghi vào point_attributes / monitoring_points / analysis_runs. Chỉ ghi: sampling_quota_config,
// water_source_stations, sampling_capacity_tiers (khi admin bấm Lưu) và sampling_plans (khi bấm Lưu kế hoạch).
// SPEC-007: nạp trạm nguồn từ v_csccn (ghép theo tên phường) và gợi ý số mẫu theo bậc công suất; chỉ gợi ý, không tự lưu định mức.
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = (v) => escapeHtml(v);
  const f2 = (x) => (x === null || x === undefined || !isFinite(x) ? '—' : Number(x).toFixed(3));
  let ctx = null, last = null, map = null, layer = null;
  let overrides = {}; // point_code -> unit_code do người dùng chọn ở phường giáp ranh (chỉ trong phiên, không ghi DB)
  const CK = 'hcdcPlanCache2:'; // đệm kết quả RPC theo năm kế hoạch; hết hạn sau 6 giờ vì water_reports có thể đổi
  const cacheLoad = (Y) => { try { const o = JSON.parse(localStorage.getItem(CK + Y) || 'null'); if (o && Date.now() - o.t < 6 * 3600e3) return o; } catch (e) { /* bỏ qua */ } return { t: Date.now(), assign: {}, enrich: {} }; };
  const cacheSave = (Y, o) => { try { localStorage.setItem(CK + Y, JSON.stringify(o)); } catch (e) { /* đầy bộ nhớ: bỏ qua */ } };
  window.clearPlanCache = function () {
    try { Object.keys(localStorage).filter((k) => k.indexOf(CK) === 0).forEach((k) => localStorage.removeItem(k)); } catch (e) { /* bỏ qua */ }
    catalog.clear(); // SPEC-010: bỏ cả cache danh mục trong phiên; lần mở/làm mới sau sẽ tải lại từ DB
    if (ctx) { ctx.cache = { t: Date.now(), assign: {}, enrich: {} }; ctx.pool = null; }
    last = null; $('plan-result').innerHTML = ''; $('plan-map').style.display = 'none'; $('plan-actions').style.display = 'none'; // ẩn lại vùng kết quả
    showToast('success', 'Đã xóa bộ nhớ đệm kế hoạch');
    // tải lại ngữ cảnh ngay để lần chạy kế tiếp không dùng danh mục cũ trong ctx (giữ nguyên các ô định mức đang nhập)
    if (ctx) loadContext(ctx.year, true).then(() => { renderQuotaKeep(); }).catch((e) => { if (!e.stale) status('<i class="fa-solid fa-xmark ic-no"></i> ' + esc(hint(e))); });
  };

  const num = (id, d) => { const v = parseFloat($(id).value); return isFinite(v) ? v : d; };
  const status = (html) => { $('plan-status').innerHTML = html; };
  const minCov = () => (typeof MIN_CRITERIA_COVERAGE !== 'undefined' ? MIN_CRITERIA_COVERAGE : 0.5);
  const hint = (e) => (/water_wholesale_links|water_facility_adjustments/.test(e.message || '') ? 'Chưa chạy migration sql/wholesale_links_20261214.sql (SPEC-009).'
    : /so_mau_be|moi_buoc_m3|them_moi_buoc|lam_tron|mang_vao_cuoi/.test(e.message || '') ? 'Chưa chạy migration sql/capacity_tiers_seed_20261214.sql (SPEC-008).'
    : /csccn_id|cong_suat_m3_ngay|sampling_capacity_tiers/.test(e.message || '') ? 'Chưa chạy migration sql/station_source_20261214.sql (SPEC-007).'
    : /relation .* does not exist|Could not find the table/i.test(e.message || '') ? 'Chưa chạy migration sql/sampling_plan_20261213.sql (và water_units_seed_20261213.sql).' : e.message);

  function year() { return Math.round(num('plan-year', new Date().getFullYear() + 1)); }

  window.openPlanModal = async function () {
    $('modal-plan').style.display = 'block';
    $('plan-year').value = $('plan-year').value || new Date().getFullYear() + 1;
    syncMode();
    tierYear = null;
    try { await loadContext(year(), true); renderQuotaTable(); } catch (e) { if (!e.stale) status('<i class="fa-solid fa-xmark ic-no"></i> ' + esc(hint(e))); }
  };
  window.planYearChanged = async function () {
    try { tierYear = null; ctx = null; overrides = {}; await loadContext(year(), true); renderQuotaTable(); } catch (e) { if (!e.stale) status('<i class="fa-solid fa-xmark ic-no"></i> ' + esc(hint(e))); }
  };
  window.closePlanModal = function () { $('modal-plan').style.display = 'none'; };
  window.planModeChanged = syncMode;
  function syncMode() {
    const b = $('plan-mode').value === 'B';
    document.querySelectorAll('.plan-b-only').forEach((e) => (e.style.display = b ? '' : 'none'));
  }

  // ---------- nạp ngữ cảnh ----------
  async function one(q) { const { data, error } = await q; if (error) throw error; return data || []; }
  // Lỗi mạng thoáng qua (không có mã HTTP/PostgREST): thử lại đúng 1 lần sau 500 ms. 400/401/403 và lỗi có mã thì ném ngay.
  const isTransient = (e) => !!e && !/^(400|401|403)$/.test(String(e.status || '')) && !/^(PGRST|\d)/.test(String(e.code || '')) && (e instanceof TypeError || /Failed to fetch|ERR_NETWORK|NetworkError|Load failed/i.test(e.message || ''));
  async function retryNet(fn) { try { return await fn(); } catch (e) { if (!isTransient(e)) throw e; await new Promise((r) => setTimeout(r, 500)); return fn(); } }

  let loadSeq = 0;
  // SPEC-010: cache danh mục trong bộ nhớ trang (không localStorage), hết hạn sau 30 phút; quota/analysis_runs KHÔNG cache.
  const CATALOG_TTL_MS = 30 * 60e3;
  const catalog = InitCore.createCache(CATALOG_TTL_MS);
  const clone = (v) => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
  window.planDebugCtx = () => ctx; // chỉ để kiểm thử (SPEC-014)
  window.planCatalogCache = catalog; // chỉ để kiểm thử/chẩn đoán (xem test/plan_ui_smoke_test.js)
  const cg = (key, loader) => catalog.getOrLoad(key, () => retryNet(loader)).then(clone); // trả bản sao: mã phía sau được phép sửa mà không làm bẩn cache
  // Lấy một nhánh JSON của analysis_runs mới nhất theo tiền tố mô tả; chỉ tải đúng nhánh cần (không tải cả ket_qua_kiem_dinh).
  // Cú pháp đường dẫn bị máy chủ từ chối thì rơi về cách cũ (tải nguyên cột) để không mất chức năng.
  async function latestRunValue(prefix, alias, path, legacyPick) {
    const base = () => supabaseClient.from('analysis_runs');
    try {
      const rows = await retryNet(() => one(base().select('run_time, ' + alias + ':ket_qua_kiem_dinh->' + path).like('mo_ta', prefix + '%').order('run_time', { ascending: false }).limit(1)));
      return rows[0] ? rows[0][alias] : null;
    } catch (e) {
      if (!/PGRST100|parse|syntax|unexpected/i.test((e && (e.code + ' ' + e.message)) || '')) throw e;
      console.warn('analysis_runs: đường dẫn JSON bị từ chối, dùng cách tải cũ', e.message);
      const rows = await retryNet(() => one(base().select('ket_qua_kiem_dinh, run_time').like('mo_ta', prefix + '%').order('run_time', { ascending: false }).limit(1)));
      return rows[0] ? legacyPick(rows[0].ket_qua_kiem_dinh) : null;
    }
  }
  const stale = () => Object.assign(new Error('stale'), { stale: true });
  const catalogAt = () => { const t = catalog.oldest(); if (t === null) return ''; const d = new Date(t), p2 = (n) => (n < 10 ? '0' : '') + n; return ' Danh mục tải lúc ' + p2(d.getHours()) + ':' + p2(d.getMinutes()) + '.'; };
  const loadedMsg = (c) => 'Đã tải: ' + c.baseRows.length + ' điểm nền, ' + c.units.length + ' đơn vị, ' + c.quotas.length + ' định mức năm ' + c.year + '.' + catalogAt()
    + (c.stationsIgnored ? ' ' + c.stationsIgnored + ' trạm nguồn của cơ sở không còn hoạt động được bỏ qua khi chia Đầu/Giữa/Cuối.' : '')
    + (c.stationsUnknown ? ' <b>Không đọc được v_csccn: dùng toàn bộ trạm nguồn (kể cả của cơ sở đã loại).</b>' : '');
  async function loadContext(Y, force) {
    if (ctx && ctx.year === Y && !force) return ctx;
    const seq = ++loadSeq; let tiersMissing = false, activeCsccnIds = null;
    status('⏳ Đang tải trọng số, thuộc tính và cấu hình…');
    let loaded; try { loaded = await Promise.all([
      cg('criteria_weights', () => one(supabaseClient.from('criteria_weights').select('*'))),
      cg('water_units', () => one(supabaseClient.from('water_units').select('*').order('unit_code'))),
      cg('ward_water_unit', () => one(supabaseClient.from('ward_water_unit').select('*'))),
      retryNet(() => one(supabaseClient.from('sampling_quota_config').select('*').eq('nam_ke_hoach', Y))), // theo năm, admin sửa trong modal: không cache
      cg('water_source_stations', () => one(supabaseClient.from('water_source_stations').select('*'))),
      cg('point_attribute_versions', () => fetchAllRows('point_attribute_versions', '*', (q) => q.order('point_code').order('valid_year'))),
      cg('tiers:' + Y, () => one(supabaseClient.from('sampling_capacity_tiers').select('*').lte('nam_ke_hoach', Y))).catch((e) => { if (!/does not exist|Could not find the table/i.test(e.message || '')) throw e; tiersMissing = true; return []; }), // chỉ bỏ qua khi CHƯA áp station_source_20261214.sql; lỗi khác phải dừng để không coi bảng bậc là rỗng
      // SPEC-008: danh sách cơ sở + tên phường để đề xuất định mức tự động. Lỗi ở đây KHÔNG làm hỏng cả module; chỉ khóa đề xuất.
      Promise.all([cg('v_csccn', () => fetchAllRows('v_csccn', 'id,csccn_name,capacity,ward_commune,lat,lng', (q) => q.order('id'))).then((rows) => { activeCsccnIds = new Set(rows.map((r) => r.id)); return rows; }), cg('hcm_ward_stats', () => fetchAllRows('hcm_ward_stats', 'tenXa,maXa,danSo', (q) => q.order('maXa')))])
        .then(([rows, wards]) => ({ rows, wards, wardIndex: PlannerCore.buildWardNameIndex(wards) }), (err) => ({ err })),
      // SPEC-009: liên kết cấp sỉ + ngoại lệ. Thiếu bảng/lỗi đọc KHÔNG chặn: chạy theo SPEC-008 kèm cảnh báo.
      Promise.all([cg('wholesale_links', () => fetchAllRows('water_wholesale_links', '*', (q) => q.order('csccn_id').order('unit_code'))), cg('facility_adjustments', () => fetchAllRows('water_facility_adjustments', '*', (q) => q.order('csccn_id')))])
        .then(([links, adj]) => ({ links, adj }), (err) => ({ err })),
      cg('point_attributes', () => fetchAllRows('point_attributes', '*', (q) => q.order('point_code'))),
      latestRunValue('Module 3', 'normalization_params', 'normalization_params', (r) => r && r.normalization_params), // không cache
      latestRunValue('Module 4', 'youden_threshold', 'roc_auc->youden->threshold', (r) => (r && r.roc_auc && r.roc_auc.youden ? r.roc_auc.youden.threshold : null)),
    ]); } catch (e) { if (seq !== loadSeq) throw stale(); throw e; } // lượt cũ lỗi (kể cả sau thử lại) không được ghi đè trạng thái của lượt mới
    const [weightRows, units, wu, quotas, stations, versions, tierRows0, csccn, wholesale, baseRows, normFromRun, yv] = loaded;
    const tiers = PlannerCore.selectTiersForYear(tierRows0, Y);
    const tiersLegacy = tiers.some((t) => !('so_mau_be' in t) || !('mang_vao_cuoi' in t)); // chưa áp capacity_tiers_seed_20261214.sql
    if (seq !== loadSeq) throw stale();
    if (!weightRows.length) throw new Error('Chưa có trọng số trong criteria_weights.');
    if (!units.length || !wu.length) throw new Error('Chưa nạp vùng cấp nước (water_units_seed_20261213.sql).');

    const wardMap = { primary: {}, secondary: {} };
    wu.forEach((r) => { if (r.la_chinh) wardMap.primary[r.ma_xa] = r.unit_code; else (wardMap.secondary[r.ma_xa] = wardMap.secondary[r.ma_xa] || []).push(r.unit_code); });
    // SPEC-014: trạm của cơ sở không còn trong v_csccn (đã loại) không được làm mốc chia Đầu/Giữa/Cuối; ctx.stationRows vẫn giữ đủ dòng
    const stationFilter = PlannerCore.filterActiveStations(stations, activeCsccnIds); // null khi CHÍNH v_csccn không đọc được (lỗi hcm_ward_stats không làm mất bộ lọc)
    const stationsByUnit = {};
    stationFilter.kept.forEach((s) => (stationsByUnit[s.unit_code] = (stationsByUnit[s.unit_code] || []).concat([{ lat: Number(s.lat), lng: Number(s.lng) }])));

    if (!baseRows.length) throw new Error('point_attributes trống.');
    let normParams = normFromRun, normSource = 'analysis_runs Module 3';
    if (!normParams) { normParams = ScoringCore.computeNormalizationParams(baseRows, weightRows.map((w) => w.ma_tieu_chi)); normSource = 'tính lại từ point_attributes (chưa có lần chạy Module 3)'; }
    const youden = yv !== null && yv !== undefined && yv !== '' && isFinite(Number(yv)) ? Number(yv) : null; // null/∞ không được thành 0

    if (seq !== loadSeq) throw stale();
    ctx = { year: Y, weightRows, units, wardMap, stationsByUnit, stationRows: stations, stationsIgnored: stationFilter.ignored.length, stationsUnknown: stationFilter.unknown, wuRows: wu, tiers, tiersMissing, tiersLegacy, csccn, wholesale, quotas, versions, baseRows, normParams, normSource, youden, cache: cacheLoad(Y), pool: null };
    computeSuggestion(ctx);
    status(loadedMsg(ctx));
    return ctx;
  }

  // thuộc tính hiệu lực của điểm nền theo năm kế hoạch (bản cập nhật mới nhất có valid_year <= Y)
  function effectiveBase(c) {
    const best = {};
    c.versions.filter((v) => Number(v.valid_year) <= c.year).forEach((v) => { if (!best[v.point_code] || v.valid_year > best[v.point_code].valid_year) best[v.point_code] = v; });
    return c.baseRows.map((b) => {
      const v = best[b.point_code]; const out = Object.assign({}, b, { nguon: '2025', valid_year: 2025 });
      if (v) { PlannerCore.STABLE_FIELDS.forEach((f) => { if (v[f] !== null && v[f] !== undefined) out[f] = v[f]; }); out.valid_year = Number(v.valid_year); }
      return out;
    });
  }

  const CHUNK = 450, PARALLEL = 2;
  async function rpcChunks(fn, rows, extra, store) {
    const key = (p) => String(p.lat) + '|' + String(p.lng);
    const out = {}, miss = [];
    rows.forEach((p, i) => { const h = store && store[key(p)]; if (h) out[i] = h; else miss.push(i); });
    const chunks = [];
    for (let i = 0; i < miss.length; i += CHUNK) chunks.push(miss.slice(i, i + CHUNK));
    for (let j = 0; j < chunks.length; j += PARALLEL) {
      await Promise.all(chunks.slice(j, j + PARALLEL).map(async (idxs) => {
        const part = idxs.map((i) => rows[i]);
        const { data, error } = await supabaseClient.rpc(fn, Object.assign({ in_lat: part.map((p) => p.lat), in_lng: part.map((p) => p.lng) }, extra || {}));
        if (error) throw error;
        (data || []).forEach((r) => { const i = idxs[r.idx - 1]; if (i === undefined) return; out[i] = r; if (store) store[key(rows[i])] = r; });
      }));
    }
    return out;
  }

  // gán phường/đơn vị + làm giàu thuộc tính không gian + phân loại vị trí; trả điểm đã chấm R
  async function prepare(points, c, opt) {
    let pts = points;
    try {
      const w = await rpcChunks('plan_assign_wards', pts, null, c.cache && c.cache.assign);
      pts = pts.map((p, i) => {
        if (p.unit_code && p.ma_xa) return p;
        const r = w[i]; if (!r) return p;
        const a = PlannerCore.assignUnit(r.ma_xa, c.wardMap, { doTinCay: p.do_tin_cay_toa_do });
        return Object.assign({}, p, { ma_xa: r.ma_xa, unit_code: a.unit_code, unit_nguon: a.unit_nguon, canh_bao: a.canh_bao, ma_xa_phuong_phap: r.phuong_phap });
      });
    } catch (e) { opt.notes.push('Không gán được phường (plan_assign_wards): ' + hint(e)); }
    pts = pts.map((p) => {
      if (p.unit_code || !p.ma_xa) return p;
      const a = PlannerCore.assignUnit(p.ma_xa, c.wardMap, { doTinCay: p.do_tin_cay_toa_do });
      return Object.assign({}, p, { unit_code: a.unit_code, unit_nguon: a.unit_nguon, canh_bao: a.canh_bao });
    });
    try {
      const en = await rpcChunks('plan_enrich_points', pts, { in_year: c.year }, c.cache && c.cache.enrich);
      pts = pts.map((p, i) => {
        const r = en[i]; if (!r) return p;
        const coarse = p.do_tin_cay_toa_do === 'thap' || p.do_tin_cay_toa_do === 'khong_tim_thay';
        const o = Object.assign({}, p, { mat_do_dan_cu: r.mat_do_dan_cu });
        if (!coarse) Object.assign(o, { gan_co_so_nhay_cam: r.gan_co_so_nhay_cam, gan_o_nhiem: p.gan_o_nhiem === true ? true : r.gan_o_nhiem, vung_mu: r.vung_mu, khoang_cach_diem: r.khoang_cach_diem });
        return o;
      });
    } catch (e) { opt.notes.push('Chưa làm giàu thuộc tính không gian (plan_enrich_points): ' + hint(e) + ' — R có thể là R từng phần.'); }
    if (c.cache) cacheSave(c.year, c.cache);
    pts = PlannerCore.classifyPositions(pts, c.stationsByUnit, c.refPositions || pts);
    return PlannerCore.scorePoints(pts, c.weightRows, c.normParams, minCov());
  }

  async function buildPool(c, tol, notes) {
    if (c.pool && c.poolTol === tol) { (c.poolNotes || []).forEach((n) => notes.push(n)); return c.pool; }
    const own = [];
    const base = effectiveBase(c).map((b) => { const a = PlannerCore.assignUnit(b.ma_xa, c.wardMap, { doTinCay: b.do_tin_cay_toa_do }); return Object.assign(b, { unit_code: a.unit_code, unit_nguon: a.unit_nguon, canh_bao: a.canh_bao }); });
    const missMa = base.filter((x) => !x.ma_xa).length;
    if (missMa) own.push(missMa + ' điểm nền thiếu ma_xa đang dùng ma_xa tạm tính trong phiên làm việc (không ghi vào point_attributes).');
    // kết quả năm trước + điểm mới phát sinh năm trước (chỉ có lat/lng, kết quả)
    const prev = await fetchAllRows('water_reports', 'lat, lng, hl_vs, maphuong_temp, sampling_date, status', (q) =>
      q.order('id').gte('sampling_date', (c.year - 1) + '-01-01').lte('sampling_date', (c.year - 1) + '-12-31').eq('status', 'approved').not('lat', 'is', null).not('lng', 'is', null));
    const prevPts = ScoringCore.aggregateSamplesToPoints(prev, 'K');
    const prevByCode = {}; prevPts.forEach((p) => (prevByCode[p.point_code] = p));
    base.forEach((b) => { if (prevByCode[b.point_code]) b.khong_dat_nam_truoc = prevByCode[b.point_code].khong_dat; });
    const known = new Set(base.map((b) => b.point_code));
    const fresh = prevPts.filter((p) => !known.has(p.point_code)).map((p) => ({ point_code: p.point_code, lat: p.lat, lng: p.lng, nguon: String(c.year - 1), khong_dat_nam_truoc: p.khong_dat, do_tin_cay_toa_do: 'goc' }));
    const versions = PlannerCore.buildBaselineVersions(base, []);
    const inherited = PlannerCore.inheritAttributes(fresh, versions, c.year, { toleranceM: tol });
    c.refPositions = null; // để prepare() dùng chính tập điểm SAU khi gán phường/đơn vị
    c.pool = await prepare(base.concat(inherited), c, { notes: own });
    own.forEach((n) => notes.push(n)); c.poolNotes = own;
    c.refPositions = c.pool;
    c.poolTol = tol; c.baseVersions = versions; c.nFresh = fresh.length;
    return c.pool;
  }

  // ---------- chạy ----------
  window.runPlan = async function () {
    const btn = $('plan-run'); btn.disabled = true; last = null; $('plan-actions').style.display = 'none';
    const notes = [], inputText = $('plan-input').value, modeSel = $('plan-mode').value, thSel = $('plan-th').value, kRaw = $('plan-k').value.trim();
    try {
      const Y = year(); if (!(Y >= 2026 && Y <= 2100)) throw new Error('Năm kế hoạch phải từ 2026.');
      const dMin = num('plan-dmin', 500), tol = num('plan-tol', 40), lambda = Math.min(1, Math.max(0, num('plan-lambda', 0)));
      if (dMin < 200 || dMin > 2000) throw new Error('Khoảng cách tối thiểu phải trong 200–2000 m.');
      const c = await loadContext(Y, !ctx || ctx.year !== Y);
      status('⏳ Đang chuẩn bị tập điểm (gán đơn vị, kế thừa thuộc tính, chấm R)…');
      let qSrc = c.quotas, dinhMucNguon = 'da_luu', tiersSnap = null, capSnap = null;
      if (!qSrc.length) { // SPEC-008: chưa lưu định mức năm này thì dùng đề xuất tự động (kèm biểu ngữ), nhưng KHÔNG chạy khi tải v_csccn lỗi
        if (c.csccn && c.csccn.err) throw new Error('Chưa có định mức năm ' + Y + ' và không đọc được v_csccn để đề xuất: ' + hint(c.csccn.err));
        if (!c.sugg || !c.sugg.rows.length) throw new Error('Chưa có định mức năm ' + Y + ' và chưa có đề xuất tự động (bảng bậc công suất trống hoặc không có cơ sở): nhập định mức rồi bấm Lưu.');
        qSrc = c.sugg.rows; dinhMucNguon = 'de_xuat_tu_dong';
        tiersSnap = c.tiers.map((t) => ({ hieu_luc_tu: t.nam_ke_hoach, tu: t.cong_suat_tu, den: t.cong_suat_den, mau: t.so_mau_goi_y, be: t.so_mau_be, buoc: t.moi_buoc_m3, them: t.them_moi_buoc, lam_tron: t.lam_tron, mang_vao_cuoi: t.mang_vao_cuoi })); // chụp CÙNG LÚC với định mức, trước khi chờ buildPool
        notes.unshift(BANNER);
        if (c.sugg.capSiErr) notes.push('Chưa phân bổ mẫu của nhà máy cấp sỉ theo dân số (' + hint(c.sugg.capSiErr) + '): mẫu mạng của nhà máy nằm hết ở khu vực đặt nhà máy.');
        else { if (c.sugg.chia.length) notes.push('Đã phân bổ mẫu mạng của ' + c.sugg.chia.length + ' nhà máy cấp sỉ theo dân số khu vực nhận.'); c.sugg.canhBao.forEach((w) => notes.push(w)); }
        if (c.sugg.xung_dot.length) notes.push('Tối thiểu đầu + cuối vượt tổng mẫu ở khu vực: ' + c.sugg.xung_dot.join(', ') + ' (do ngoại lệ); kế hoạch có thể không đạt đủ tối thiểu.');
        capSnap = c.sugg.capSiErr ? null : { lien_ket: c.wholesale.links.map((l) => ({ csccn_id: l.csccn_id, unit_code: l.unit_code, trong_so: l.trong_so })), dieu_chinh_co_so: c.wholesale.adj.map((a) => ({ csccn_id: a.csccn_id, them_min_cuoi: a.them_min_cuoi })), phan_bo: c.sugg.chia };
        if (c.sugg.zero.length) notes.push(c.sugg.zero.length + ' khu vực không có cơ sở trong v_csccn (vùng phân phối) nên chưa có định mức, sẽ không có điểm đề xuất: ' + c.sugg.zero.join(', '));
        if (c.sugg.thieu_bac.length) notes.push('Khu vực có cơ sở không rơi vào bậc công suất nào (tổng mẫu chưa đủ): ' + c.sugg.thieu_bac.join(', '));
        if (c.sugg.unmatched.length) notes.push(c.sugg.unmatched.length + ' cơ sở không ghép được khu vực hoặc tọa độ lỗi, chưa tính vào định mức.');
      }
      const pool = await buildPool(c, tol, notes);
      const poolRs = pool.map((p) => p.R).filter((x) => x !== null && x !== undefined);
      const th = PlannerCore.resolveThreshold(thSel, poolRs, c.youden); // Q2/Q3 tính trên chính tập điểm đã làm giàu của năm kế hoạch
      if (thSel === 'youden' && th && !th.fallback) {
        const q3 = PlannerCore.resolveThreshold('q3', poolRs, null);
        if (q3 && isFinite(q3.value) && th.value > q3.value) notes.push('Cảnh báo lệch phân bố: ngưỡng Youden cố định (' + f2(th.value) + ') cao hơn Q3 (' + f2(q3.value) + ') của R năm ' + Y + '. Hầu hết điểm sẽ bị coi là chưa đáp ứng; cân nhắc chọn Q2/Q3.');
      }
      const quotas = qSrc.map((q) => ({ unit_code: q.unit_code, tong_mau_dinh_muc: Number(q.tong_mau_dinh_muc), min_dau: Number(q.min_dau), min_giua: Number(q.min_giua), min_cuoi: Number(q.min_cuoi) }));
      const params = { nam: Y, che_do: modeSel, d_min_m: dMin, dung_sai_ke_thua_m: tol, lambda, nguong: th, so_diem_tinh_nguong: poolRs.length, min_coverage: minCov(), dinh_muc: quotas, dinh_muc_nguon: dinhMucNguon };
      if (tiersSnap) params.bac_cong_suat = tiersSnap;
      if (capSnap) params.phan_bo_cap_si = capSnap;
      const st = { c, pool, quotas, th, dMin, lambda, params, fresh: true };
      if (params.che_do === 'B') {
        const parsed = PlannerCore.parsePlanInput(inputText);
        if (parsed.errors.length) throw new Error('Dữ liệu nhập lỗi: ' + parsed.errors.slice(0, 5).map((e) => 'dòng ' + e.dong + ' ' + e.loi).join('; '));
        if (!parsed.rows.length) throw new Error('Chưa nhập vị trí nào.');
        const codes = new Set(pool.map((p) => p.point_code));
        const asBase = parsed.rows.map((r0) => {
          const r = Object.assign({}, r0);
          if (r.vi_tri_mang === null) { delete r.vi_tri_mang; delete r.vi_tri_nguon; } // chỉ ghi đè khi dòng nhập khai báo vị trí
          return Object.assign({ do_tin_cay_toa_do: 'goc', nguon: 'nguoi_dung' }, pool.find((p) => p.point_code === r.point_code) || {}, r);
        });
        const inh = PlannerCore.inheritAttributes(asBase.filter((p) => !codes.has(p.point_code)), c.baseVersions, c.year, { toleranceM: tol });
        const merged = asBase.map((p) => inh.find((x) => x.point_code === p.point_code) || p);
        st.plan = await prepare(merged, c, { notes });
        st.inputRows = parsed.rows.map((r) => ({ point_code: r.point_code, vi_tri_mang: r.vi_tri_mang }));
        st.maxSwaps = kRaw === '' ? undefined : Math.max(0, Math.round(Number(kRaw)));
      }
      const res = computeRes(st);
      last = { st, ov: Object.assign({}, overrides), params, res, notes, input: params.che_do === 'B' ? inputText : null,
        snap: { weightRows: c.weightRows, normParams: c.normParams, normSource: c.normSource, nam: Y } };
      render(c, last); $('plan-actions').style.display = '';
      const rs = $('plan-result'); if (rs.scrollIntoView) rs.scrollIntoView({ behavior: 'smooth', block: 'start' });
      status('Xong.');
    } catch (e) { if (!e.stale) { console.error(e); status('<i class="fa-solid fa-xmark ic-no"></i> ' + esc(hint(e))); } }
    finally { btn.disabled = false; }
  };

  // Đổi vùng ở phường giáp ranh. Điểm có vị trí "tạm phân loại theo khoảng cách" phải phân loại lại theo trạm của vùng mới, rồi chấm lại R.
  function applyOv(list, c) {
    let redo = false;
    const out = list.map((p) => {
      const u = overrides[p.point_code];
      if (!u || u === p.unit_code) return p;
      const q = Object.assign({}, p, { unit_code: u, unit_nguon: 'chinh_tay' });
      if (p.vi_tri_nguon === 'tam_phan_loai_khoang_cach') { q.vi_tri_mang = null; q.vi_tri_nguon = null; redo = true; }
      return q;
    });
    if (!redo) return out;
    const cl = PlannerCore.classifyPositions(out, c.stationsByUnit, c.refPositions || out);
    return PlannerCore.scorePoints(cl, c.weightRows, c.normParams, minCov());
  }
  function computeRes(st) {
    const { quotas, th, dMin, lambda, params, c } = st, thv = th && th.value, pool = applyOv(st.pool, c);
    if (params.che_do === 'A') {
      let selected, shortfalls, ok;
      if (st.selCodes) { const by = {}; pool.forEach((p) => (by[p.point_code] = p)); selected = st.selCodes.map((k) => by[k]).filter(Boolean); }
      else { const r = PlannerCore.proposePlanA(pool, quotas, { dMinM: dMin, lambda }); selected = r.selected; st.selCodes = selected.map((p) => p.point_code); st.first = r; }
      const chk = PlannerCore.checkPlan(selected, quotas, { dMinM: dMin, threshold: thv });
      if (st.fresh) { shortfalls = st.first.shortfalls; ok = st.first.ok; } else { shortfalls = chk.violations; ok = chk.hard === 0; }
      return { loai: 'A', selected, shortfalls, ok, check: chk };
    }
    const plan = applyOv(st.plan, c);
    const ev = PlannerCore.evaluatePlanB(plan, quotas, { dMinM: dMin, threshold: thv });
    const sw = PlannerCore.proposeSwapsB(plan, pool, quotas, { dMinM: dMin, threshold: thv, lambda, maxSwaps: st.maxSwaps });
    return { loai: 'B', input_rows: st.inputRows, plan, eval: ev, swaps: sw.swaps, final: sw.final, before: sw.before, after: sw.after, maxSwaps: sw.maxSwaps };
  }
  // đổi vùng cấp nước của điểm giáp ranh: tính lại tổng hợp + cảnh báo định mức, không gọi lại DB
  function onUnitChange(ev) {
    const t = ev.target; if (!t || !t.classList || !t.classList.contains('plan-unit-sel') || !last) return;
    overrides[t.dataset.p] = t.value; last.st.fresh = false;
    last.res = computeRes(last.st); last.ov = Object.assign({}, overrides); render(ctx, last);
  }

  // ---------- hiển thị ----------
  const VI = { khoang_cach: 'Hai điểm quá gần', lech_dinh_muc: 'Lệch định mức đơn vị', thieu_vi_tri: 'Thiếu điểm theo vị trí mạng', thieu_tong: 'Thiếu tổng mẫu của đơn vị', khong_co_ung_vien: 'không có ứng viên', bi_loai_boi_khoang_cach: 'ứng viên bị loại do khoảng cách' };
  function viol(v) {
    const t = VI[v.type] || v.type;
    if (v.type === 'khoang_cach') return `${t}: ${esc(v.a)} – ${esc(v.b)} (${v.met} m)`;
    if (v.type === 'lech_dinh_muc') return `${t}: ${esc(v.unit_code)} có ${v.co}/${v.can}`;
    if (v.type === 'thieu_vi_tri') return `${t}: ${esc(v.unit_code)} · ${esc(v.vi_tri)} có ${v.co}/${v.can}${v.ly_do ? ' (' + (VI[v.ly_do] || esc(v.ly_do)) + ')' : ''}`;
    if (v.type === 'thieu_tong') return `${t}: ${esc(v.unit_code)} có ${v.co}/${v.can}`;
    return esc(t);
  }
  const WARN = { chua_cau_hinh_dinh_muc: 'Điểm thuộc đơn vị chưa cấu hình định mức', khong_co_don_vi: 'Điểm chưa gán được đơn vị', chua_xac_dinh_vi_tri: 'Điểm chưa xác định vị trí mạng', thieu_du_lieu: 'Điểm không đủ dữ liệu để tính R', duoi_nguong: 'Điểm dưới ngưỡng đáp ứng', toa_do_uoc_luong_khong_ep_khoang_cach: 'Tọa độ ước lượng (không ép khoảng cách)' };
  function warnHtml(ws) {
    const n = {}; ws.forEach((w) => { const k = w.type === 'chua_cau_hinh_dinh_muc' ? w.type + '|' + w.unit_code : w.type; n[k] = (n[k] || 0) + 1; });
    const items = Object.keys(n).map((k) => { const [t, u] = k.split('|'); return '<li>' + esc(WARN[t] || t) + (u ? ': ' + esc(u) : '') + ' (' + n[k] + ')</li>'; });
    return items.length ? '<p>Cảnh báo:</p><ul>' + items.join('') + '</ul>' : '';
  }
  function badges(p) {
    const b = [];
    if (p.vi_tri_nguon === 'tam_phan_loai_khoang_cach') b.push('Tạm phân loại');
    if (p.vi_tri_nguon === 'ke_thua') b.push('Kế thừa vị trí');
    if (!p.vi_tri_mang) b.push('Chưa xác định vị trí mạng');
    (p.canh_bao || []).forEach((w) => b.push({ giap_ranh: 'Giáp ranh', toa_do_phuong_xa: 'Tọa độ cấp phường/xã', khong_co_phuong: 'Chưa có phường', phuong_khong_co_vung: 'Phường chưa có vùng' }[w] || w));
    if (p.R === null || p.R === undefined) b.push('Không đủ dữ liệu R'); else if (p.coverage < 0.999) b.push('R từng phần (' + Math.round(p.coverage * 100) + '%)');
    if (p.ke_thua && p.ke_thua.canh_bao && p.ke_thua.canh_bao.length) b.push('Nhiều điểm nền gần');
    return b.map((x) => `<span class="plan-badge">${esc(x)}</span>`).join(' ');
  }
  function unitCell(p) {
    const border = (p.canh_bao || []).indexOf('giap_ranh') >= 0;
    const opts = border && ctx ? [ctx.wardMap.primary[p.ma_xa]].concat(ctx.wardMap.secondary[p.ma_xa] || []).filter(Boolean) : [];
    if (opts.length < 2) return esc(p.unit_code || '—');
    return '<select class="plan-unit-sel" data-p="' + esc(p.point_code) + '">' + opts.map((u, i) => `<option value="${esc(u)}"${u === p.unit_code ? ' selected' : ''}>${i === 0 ? 'Chính' : 'Phối hợp'}: ${esc(u)}</option>`).join('') + '</select>';
  }
  function summaryHtml(list, quotas) {
    const POS = ['Đầu', 'Giữa', 'Cuối'], by = {}, q = {};
    list.forEach((p) => { const u = p.unit_code || '(chưa có đơn vị)'; const o = by[u] = by[u] || { n: 0, 'Đầu': 0, 'Giữa': 0, 'Cuối': 0, x: 0 }; o.n++; if (POS.indexOf(p.vi_tri_mang) >= 0) o[p.vi_tri_mang]++; else o.x++; });
    quotas.forEach((x) => (q[x.unit_code] = x));
    const units = Object.keys(q).concat(Object.keys(by).filter((u) => !q[u])).sort();
    const cell = (have, need, exact) => `<td style="${need !== null && (exact ? have !== need : have < need) ? 'background:#fde8e8' : ''}">${have}${need !== null ? '/' + need : ''}</td>`;
    return '<p><b>Tổng hợp theo đơn vị (có/định mức):</b></p><div class="plan-tbl"><table><tr><th>Đơn vị</th><th>Tổng</th><th>Đầu</th><th>Giữa</th><th>Cuối</th><th>Chưa xác định</th></tr>' +
      units.map((u) => { const o = by[u] || { n: 0, 'Đầu': 0, 'Giữa': 0, 'Cuối': 0, x: 0 }, x = q[u]; return `<tr><td>${esc(u)}</td>${cell(o.n, x ? x.tong_mau_dinh_muc : null, true)}${cell(o['Đầu'], x ? x.min_dau : null)}${cell(o['Giữa'], x ? x.min_giua : null)}${cell(o['Cuối'], x ? x.min_cuoi : null)}<td>${o.x}</td></tr>`; }).join('') + '</table></div>';
  }
  function rows(list, swapMark) {
    return list.map((p) => `<tr${swapMark && swapMark[p.point_code] ? ' style="background:' + swapMark[p.point_code] + '"' : ''}><td>${esc(p.point_code)}</td><td>${unitCell(p)}</td><td>${esc(p.vi_tri_mang || '—')}</td><td>${f2(p.R)}</td><td>${badges(p)}</td></tr>`).join('');
  }
  const TH = '<tr><th>Điểm</th><th>Đơn vị</th><th>Vị trí mạng</th><th>R</th><th>Ghi chú</th></tr>';

  function render(c, L0) {
    const { params, res, notes } = L0; const th = params.nguong;
    let h = `<p><b>Ngưỡng đáp ứng:</b> ${th ? f2(th.value) + ' (' + esc(th.source) + (th.fallback ? ', lùi về Q2 vì chưa có ngưỡng ROC' : '') + ')' : 'không xác định'} · Q2/Q3 tính trên ${params.so_diem_tinh_nguong || '—'} điểm năm ${params.nam} · <b>chuẩn hóa:</b> ${esc(c.normSource)} · phường giáp ranh mặc định vùng chính (có thể đổi ở cột Đơn vị)</p>`;
    if (notes.length) h += '<div class="plan-warn">' + notes.map(esc).join('<br>') + '</div>';
    const mapPts = [];
    if (res.loai === 'A') {
      h += `<p><b>Đề xuất ${res.selected.length} điểm</b> — ${res.ok ? 'đủ định mức và ràng buộc' : '<span style="color:#c0392b">chưa đủ, xem thiếu hụt</span>'}</p>`;
      if (res.shortfalls.length) h += '<ul>' + res.shortfalls.map((s) => '<li>' + viol(s) + '</li>').join('') + '</ul>';
      h += warnHtml(res.check.warnings) + summaryHtml(res.selected, params.dinh_muc);
      h += '<div class="plan-tbl"><table>' + TH + rows(res.selected) + '</table></div>';
      res.selected.forEach((p) => mapPts.push([p, '#2563eb', 'Đề xuất']));
    } else {
      const e = res.eval;
      h += `<p><b>Kế hoạch nhập ${e.n} điểm</b> · đáp ứng ngưỡng: ${e.ty_le_dap_ung === null ? '—' : Math.round(e.ty_le_dap_ung * 100) + '%'} · vi phạm cứng: ${res.before.hard} → ${res.after.hard} sau ${res.swaps.length}/${res.maxSwaps} hoán đổi</p>`;
      const sumQ = params.dinh_muc.reduce((a, q) => a + q.tong_mau_dinh_muc, 0);
      if (e.n !== sumQ) h += '<div class="plan-warn">Tổng số điểm nhập (' + e.n + ') khác tổng định mức các đơn vị (' + sumQ + ').</div>';
      h += warnHtml(res.after.warnings);
      if (res.before.violations.length) h += '<p>Vi phạm hiện tại:</p><ul>' + res.before.violations.map((v) => '<li>' + viol(v) + '</li>').join('') + '</ul>';
      if (res.after.violations.length) h += '<p style="color:#c0392b">Còn lại sau hoán đổi:</p><ul>' + res.after.violations.map((v) => '<li>' + viol(v) + '</li>').join('') + '</ul>';
      const byCode = {}; res.plan.concat(res.final).forEach((p) => (byCode[p.point_code] = p));
      h += '<p><b>Đề xuất hoán đổi (giữ nguyên tổng số mẫu):</b></p>' + (res.swaps.length ? '<div class="plan-tbl"><table><tr><th>Bỏ</th><th>Thêm</th><th>ΔR</th><th>Giảm vi phạm</th><th>Khác đơn vị</th></tr>' +
        res.swaps.map((s) => `<tr><td style="background:#fde8e8">${esc(s.bo)}</td><td style="background:#e6f7ea">${esc(s.them)}</td><td>${f2(s.delta_R)}</td><td>${s.giam_vi_pham_cung}</td><td>${s.cung_don_vi ? '' : 'có'}</td></tr>`).join('') + '</table></div>' : '<p>Không có hoán đổi nào cải thiện được.</p>');
      const mark = {}; res.swaps.forEach((s) => { mark[s.bo] = '#fde8e8'; mark[s.them] = '#e6f7ea'; });
      h += summaryHtml(res.final, params.dinh_muc) + '<p><b>Kế hoạch sau hoán đổi:</b></p><div class="plan-tbl"><table>' + TH + rows(res.final, mark) + '</table></div>';
      const removed = new Set(res.swaps.map((s) => s.bo)), added = new Set(res.swaps.map((s) => s.them));
      res.plan.forEach((p) => mapPts.push([p, removed.has(p.point_code) ? '#c0392b' : '#6b7280', removed.has(p.point_code) ? 'Đề xuất bỏ' : 'Giữ']));
      res.final.filter((p) => added.has(p.point_code)).forEach((p) => mapPts.push([p, '#16a34a', 'Đề xuất thêm']));
    }
    $('plan-result').innerHTML = h;
    $('plan-result').onchange = onUnitChange;
    drawMap(mapPts);
  }

  function drawMap(items) {
    $('plan-map').style.display = 'block'; // bản đồ chỉ hiện khi đã có kết quả
    if (!map) { map = L.map('plan-map').setView([10.78, 106.7], 10); L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Tiles © Esri' }).addTo(map); }
    if (layer) map.removeLayer(layer);
    layer = L.layerGroup().addTo(map);
    items.forEach(([p, color, label]) => L.circleMarker([p.lat, p.lng], { radius: 6, color, fillColor: color, fillOpacity: 0.8, weight: 1 })
      .bindPopup(`<b>${esc(label)}</b><br>${esc(p.point_code)}<br>Đơn vị: ${esc(p.unit_code || '—')}<br>Vị trí: ${esc(p.vi_tri_mang || '—')}<br>R: ${f2(p.R)}`).addTo(layer));
    setTimeout(() => { map.invalidateSize(); const b = L.featureGroup(layer.getLayers()).getBounds(); if (b.isValid()) map.fitBounds(b, { padding: [30, 30], maxZoom: 14 }); }, 150);
  }

  // ---------- định mức & trạm nguồn ----------
  // ---------- SPEC-008: định mức đề xuất tự động (TT 52/2024/TT-BYT), tính trong bộ nhớ, KHÔNG ghi DB ----------
  const BANNER = 'Đang dùng định mức đề xuất tự động theo Phụ lục II / TT 52/2024/TT-BYT (chưa lưu cấu hình riêng)';
  function computeSuggestion(c) {
    c.sugg = null;
    if (c.tiersLegacy) { c.csccn = { err: new Error('so_mau_be: bảng bậc chưa có cột SPEC-008') }; return; } // không tính đề xuất bằng cấu hình cũ
    if (!c.csccn || c.csccn.err) return;
    const saved = {}; c.stationRows.forEach((r) => { if (r.csccn_id) saved[r.csccn_id] = r; });
    const matches = PlannerCore.matchStationsToUnits(c.csccn.rows, c.csccn.wardIndex, c.wardMap);
    const stations = [], unmatched = [];
    matches.forEach((m) => {
      const sv = saved[m.csccn_id], unit = sv ? sv.unit_code : m.unit_mac_dinh; // đơn vị admin đã chọn khi lưu trạm thắng ghép tự động
      if (!m.hop_le || !unit) { unmatched.push(m); return; }
      stations.push({ csccn_id: m.csccn_id, unit_code: unit, cong_suat: m.cong_suat });
    });
    // SPEC-009: phân bổ mẫu mạng của nhà máy cấp sỉ theo dân số + ngoại lệ; thiếu bảng cấu hình thì chạy như SPEC-008 kèm cảnh báo
    let res, capSiErr = null, canhBao = [];
    if (c.wholesale && !c.wholesale.err) {
      const pp = PlannerCore.unitPopulation(c.csccn.wards, c.wuRows);
      res = PlannerCore.applyWholesale(stations, c.tiers, { links: c.wholesale.links, pop: pp.pop, adjustments: c.wholesale.adj });
      canhBao = res.canh_bao.slice();
      const ids = new Set(c.csccn.rows.map((r) => r.id)), lost = new Set(c.wholesale.links.concat(c.wholesale.adj).map((x) => x.csccn_id).filter((id) => !ids.has(id)));
      if (lost.size) canhBao.push(lost.size + ' cơ sở trong cấu hình cấp sỉ/ngoại lệ không còn trong v_csccn (đổi mã sau khi nạp lại?), cấu hình đó không có tác dụng.');
      if (pp.thieu.length) canhBao.push(pp.thieu.length + ' phường thiếu dân số (danSo), không tính vào tỉ trọng chia mẫu.');
    } else { res = { agg: PlannerCore.aggregateByUnit(stations, c.tiers), chia: [] }; capSiErr = c.wholesale ? c.wholesale.err : new Error('Chưa đọc được cấu hình cấp sỉ'); }
    const agg = res.agg;
    const src = Array.from(new Set(c.tiers.map((t) => String(t.nguon_dieu_khoan || '').trim()).filter(Boolean))); // nguồn lấy từ chính bộ bậc đang áp dụng (admin có thể đã sửa)
    const from = c.tiers.length ? c.tiers[0].nam_ke_hoach : '';
    const built = PlannerCore.buildSuggestedQuota(c.units, agg, ('Đề xuất tự động theo bộ bậc hiệu lực từ năm ' + from + (src.length ? ': ' + src.join('; ') : '')).slice(0, 200));
    built.rows.forEach((r) => { const n = agg[r.unit_code] && agg[r.unit_code].nhan; if (n) r.nguon_dieu_khoan = ('nhận ' + n + ' mẫu mạng từ nhà máy cấp sỉ (theo dân số) | ' + String(r.nguon_dieu_khoan || '')).slice(0, 200); });
    c.sugg = { xung_dot: built.xung_dot, agg, rows: built.rows, zero: built.zero, thieu_bac: built.thieu_bac, unmatched, chia: res.chia, canhBao, capSiErr };
  }
  function quotaAgg() { return ctx && ctx.sugg ? ctx.sugg.agg : {}; }

  let quotaYear = null;
  function renderQuotaTable() {
    if (!ctx) return;
    quotaYear = ctx.year;
    const q = {}; ctx.quotas.forEach((r) => (q[r.unit_code] = r));
    const sg = {}; if (ctx.sugg) ctx.sugg.rows.forEach((r) => (sg[r.unit_code] = r)); // khu vực chưa lưu luôn được tô sẵn gợi ý; kế hoạch chỉ dùng phần đã lưu cho tới khi bấm Lưu định mức
    const inp = (u, k, v, auto) => `<input type="number" min="0" data-u="${esc(u)}" data-k="${k}" value="${v === null || v === undefined ? '' : esc(v)}" style="width:${k === 'cong_suat_m3_ngay' ? 110 : 62}px"${auto ? ' class="plan-suggested" title="Đề xuất tự động, chưa lưu: bấm Lưu định mức để kế hoạch dùng" oninput="this.classList.remove(\'plan-suggested\'); planQuotaTotals()"' : ' oninput="planQuotaTotals()"'}>`;
    const done = ctx.units.filter((u) => q[u.unit_code] && q[u.unit_code].tong_mau_dinh_muc > 0).length;
    const nUnsaved = ctx.quotas.length && ctx.sugg ? ctx.sugg.rows.filter((r) => !q[r.unit_code]).length : 0;
    const sgN = ctx.sugg ? ctx.sugg.rows.length : 0, sgNote = ctx.quotas.length ? (nUnsaved ? ' ' + nUnsaved + ' khu vực chưa lưu được điền sẵn gợi ý (ô vàng): <b>bấm “Lưu định mức” thì kế hoạch mới dùng</b>, nếu không các khu vực này sẽ không có điểm.' : '') : (ctx.csccn && ctx.csccn.err ? ' <b>Không đọc được v_csccn: ' + esc(hint(ctx.csccn.err)) + '</b>' : sgN ? ' <b>' + BANNER + '.</b> Ô tô vàng là đề xuất, bấm “Lưu định mức” để lưu.' : ' Chưa có đề xuất tự động (bảng bậc trống hoặc không có cơ sở).')
      + (ctx.quotas.length || !ctx.sugg ? '' : ctx.sugg.capSiErr ? ' <b>Chưa phân bổ mẫu cấp sỉ: ' + esc(hint(ctx.sugg.capSiErr)) + '</b>' : (ctx.sugg.chia.length ? ' Đã phân bổ mẫu mạng của ' + ctx.sugg.chia.length + ' nhà máy cấp sỉ theo dân số.' : '') + (ctx.sugg.canhBao.length ? ' <b>Cảnh báo:</b> ' + ctx.sugg.canhBao.map(esc).join('; ') : '') + (ctx.sugg.xung_dot.length ? ' <b>Tối thiểu đầu + cuối vượt tổng mẫu ở: ' + ctx.sugg.xung_dot.map(esc).join(', ') + ' (chỉnh trong bảng).</b>' : ''))
      + (ctx.sugg && ctx.sugg.unmatched.length ? ' ' + ctx.sugg.unmatched.length + ' cơ sở chưa tính vì không ghép được khu vực/tọa độ lỗi (' + ctx.sugg.unmatched.reduce((a, m) => a + (PlannerCore.facilityQuota(m.cong_suat, ctx.tiers) || { tong: 0 }).tong, 0) + ' mẫu).' : '');
    $('plan-quota-status').innerHTML = (done === ctx.units.length ? 'Đã nhập đủ ' + done + '/' + ctx.units.length + ' khu vực (năm ' + ctx.year + ')<span id="plan-quota-total"></span>.' : '<b>Đã nhập ' + done + '/' + ctx.units.length + ' khu vực</b> (năm ' + ctx.year + ')<span id="plan-quota-total"></span>.') + sgNote;
    const sel = $('plan-st-unit');
    if (sel) sel.innerHTML = '<option value="">Chọn đơn vị để chèn mã…</option>' + ctx.units.map((u) => `<option value="${esc(u.unit_code)}">${esc(u.ten_don_vi)} (${esc(u.unit_code)})</option>`).join('');
    const agg = quotaAgg();
    const aggCells = (u) => { const g = agg[u.unit_code]; if (!g) return ctx.sugg ? '<td colspan="3"><i>0 trạm nguồn (vùng phân phối): tự nhập số mẫu</i></td>' : '<td colspan="3">—</td>';
      return `<td>${g.tong_cong_suat.toLocaleString('vi-VN')}</td><td>${g.so_co_so}</td><td>${g.goi_y === null ? '—' : 'Bể (Đầu) ' + g.be + ' + hộ dân (mạng) ' + g.mang + ' = <b>' + g.goi_y + '</b>' + (g.nhan ? ' (trong đó nhận ' + g.nhan + ' mẫu từ nhà máy cấp sỉ)' : '') + (g.thieu_bac ? ' (thiếu bậc cho ' + g.thieu_bac + ' cơ sở)' : '')}</td>`; };
    renderTiers();
    const um = $('plan-unmatched');
    if (um) um.innerHTML = ctx.sugg && ctx.sugg.unmatched.length ? '<p><b>Chưa tính vào định mức (' + ctx.sugg.unmatched.length + ' cơ sở):</b> chọn khu vực ở mục “Nạp từ v_csccn” để tính, hoặc bỏ qua nếu nằm ngoài TP.HCM.</p><ul>' + ctx.sugg.unmatched.map((m) => '<li>' + esc(m.ten) + ' (' + esc(String(m.phuong || '').trim()) + ') — ' + (m.hop_le ? 'phường không khớp 168 phường' : 'tọa độ lỗi') + ' — ' + ((PlannerCore.facilityQuota(m.cong_suat, ctx.tiers) || { tong: 0 }).tong) + ' mẫu</li>').join('') + '</ul>' : '';
    $('plan-quota').innerHTML = '<table><tr><th>Khu vực cấp nước</th><th title="Cộng công suất các cơ sở trong v_csccn thuộc khu vực">Tổng công suất cơ sở (m³/ngày)</th><th title="Số cơ sở trong v_csccn thuộc khu vực">Số cơ sở</th><th title="Cộng số mẫu của từng cơ sở theo bảng bậc, tách bể và hộ dân">Gợi ý số mẫu</th><th>Tổng số mẫu</th><th>Tối thiểu đầu</th><th>Tối thiểu giữa</th><th>Tối thiểu cuối</th><th class="plan-col-cs">Công suất (m³/ngày)</th><th>Điều khoản áp dụng</th></tr>' +
      ctx.units.map((u) => { const saved = q[u.unit_code], r = saved || sg[u.unit_code] || {}, a = !saved && !!sg[u.unit_code]; return `<tr><td>${esc(u.ten_don_vi)}</td>${aggCells(u)}<td>${inp(u.unit_code, 'tong_mau_dinh_muc', r.tong_mau_dinh_muc, a)}</td><td>${inp(u.unit_code, 'min_dau', r.min_dau, a)}</td><td>${inp(u.unit_code, 'min_giua', r.min_giua, a)}</td><td>${inp(u.unit_code, 'min_cuoi', r.min_cuoi, a)}</td><td class="plan-col-cs">${inp(u.unit_code, 'cong_suat_m3_ngay', r.cong_suat_m3_ngay, a)}</td><td><input type="text" maxlength="200" data-u="${esc(u.unit_code)}" data-k="nguon_dieu_khoan" value="${esc(r.nguon_dieu_khoan || '')}" title="${esc(r.nguon_dieu_khoan || '')}" style="width:130px"></td></tr>`; }).join('') + '<tfoot><tr><td colspan="4">Tổng cộng</td><td id="qt-tong">0</td><td id="qt-dau">0</td><td id="qt-giua">0</td><td id="qt-cuoi">0</td><td class="plan-col-cs"></td><td></td></tr></tfoot></table>';
    syncQuotaTotalsFromDom();
    const qe = $('plan-quota'); // ủy quyền sự kiện một lần: ô nhập nào đổi cũng cập nhật tổng (xử lý inline của ô chạy trước nên đã gỡ nền vàng nếu admin sửa)
    if (qe.addEventListener && !qe._quotaSyncBound) { qe._quotaSyncBound = true; qe.addEventListener('input', syncQuotaTotalsFromDom); }
  }

  // Tổng các ô ĐANG HIỂN THỊ (kể cả chưa lưu), đọc trực tiếp từ DOM: số nguyên không âm làm tròn như lúc lưu (2,9 -> 3), ô rỗng/lỗi = 0. Cập nhật hàng Tổng cộng và dòng tóm tắt.
  // Còn ô nền vàng (đề xuất chưa lưu) thì ghi chú "— chưa lưu". Gọi sau khi dựng bảng, sau "Điền theo gợi ý" và mỗi lần gõ vào ô.
  function syncQuotaTotalsFromDom() {
    const sum = { tong_mau_dinh_muc: 0, min_dau: 0, min_giua: 0, min_cuoi: 0 };
    let unsaved = false;
    const by = {};
    $('plan-quota').querySelectorAll('input').forEach((i) => {
      (by[i.dataset.u] = by[i.dataset.u] || {})[i.dataset.k] = i.value;
      if (i.classList && typeof i.classList.contains === 'function' && i.classList.contains('plan-suggested')) unsaved = true;
    });
    // như savePlanQuota: khu vực để trống "Tổng số mẫu" bị bỏ qua khi lưu nên không tính vào tổng; làm tròn cùng cách => số hiển thị = số sẽ lưu
    Object.keys(by).forEach((u) => {
      if (by[u].tong_mau_dinh_muc !== undefined && String(by[u].tong_mau_dinh_muc).trim() === '') return; // đúng điều kiện bỏ qua của savePlanQuota
      Object.keys(sum).forEach((k) => { sum[k] += Math.max(0, Math.round(Number(by[u][k])) || 0); });
    });
    $('qt-tong').textContent = sum.tong_mau_dinh_muc; $('qt-dau').textContent = sum.min_dau; $('qt-giua').textContent = sum.min_giua; $('qt-cuoi').textContent = sum.min_cuoi;
    $('plan-quota-total').textContent = ' — Tổng: ' + sum.tong_mau_dinh_muc + ' mẫu (Đầu: ' + sum.min_dau + ' | Giữa: ' + sum.min_giua + ' | Cuối: ' + sum.min_cuoi + ')' + (unsaved ? ' — chưa lưu' : '');
    return sum;
  }
  window.planQuotaTotals = syncQuotaTotalsFromDom; // tên cũ, còn được gọi từ thuộc tính oninput của ô nhập

  // ---------- SPEC-007: nạp trạm nguồn từ v_csccn, bảng bậc công suất, gợi ý số mẫu ----------
  // dựng lại bảng định mức nhưng giữ nguyên các ô admin đang nhập dở (chưa lưu)
  function renderQuotaKeep() {
    const keep = {}, same = quotaYear === ctx.year; // không chép ô của năm khác sang bảng năm mới
    // ô còn nguyên màu đề xuất (admin chưa sửa) thì KHÔNG giữ: dựng lại từ đề xuất mới nhất
    $('plan-quota').querySelectorAll('input').forEach((i) => { if (!(i.classList && i.classList.contains && i.classList.contains('plan-suggested'))) keep[i.dataset.u + '|' + i.dataset.k] = i.value; });
    renderQuotaTable();
    if (same) $('plan-quota').querySelectorAll('input').forEach((i) => { const v = keep[i.dataset.u + '|' + i.dataset.k]; if (v !== undefined && v !== '' && v !== i.value) { i.value = v; if (i.classList && i.classList.remove) i.classList.remove('plan-suggested'); } }); // ô trống không phải "đã sửa": để đề xuất mới điền vào
    syncQuotaTotalsFromDom(); // giá trị vừa khôi phục không phát sự kiện input
  }

  // --- bảng bậc ---
  let tierRows = [], tierYear = null;
  function renderTiers(force) {
    const box = $('plan-tiers'); if (!box || !ctx) return;
    if (!force && tierYear === ctx.year) return; // giữ bản nháp đang nhập khi chỉ dựng lại bảng định mức
    tierYear = ctx.year;
    tierRows = ctx.tiers.map((t) => ({ tu: t.cong_suat_tu, den: t.cong_suat_den, n: t.so_mau_goi_y, nguon: t.nguon_dieu_khoan || '', be: t.so_mau_be === undefined ? 1 : t.so_mau_be, buoc: t.moi_buoc_m3, them: t.them_moi_buoc || 0, lt: t.lam_tron || 'xuong', cuoi: !!t.mang_vao_cuoi }))
      .sort((a, b) => Number(a.tu) - Number(b.tu));
    drawTiers();
  }
  function drawTiers() {
    const box = $('plan-tiers'); if (!box) return;
    const cell = (i, k, v, w, type) => `<td><input type="${type || 'number'}" min="0" data-ti="${i}" data-tk="${k}" value="${v === null || v === undefined ? '' : esc(v)}" style="width:${w}px" onchange="planTierEdit(${i},'${k}',this.value)"></td>`;
    const from = ctx.tiers.length ? ctx.tiers[0].nam_ke_hoach : null;
    const tsel = (i, v) => `<td><select style="min-width:90px" onchange="planTierEdit(${i},'lt',this.value)"><option value="xuong"${v === 'len' ? '' : ' selected'}>xuống</option><option value="len"${v === 'len' ? ' selected' : ''}>lên</option></select></td>`;
    const tchk = (i, v) => `<td><input type="checkbox" ${v ? 'checked' : ''} onchange="planTierEdit(${i},'cuoi',this.checked)"></td>`;
    box.innerHTML = '<div class="plan-hint">' + (from ? 'Đang áp dụng bộ bậc hiệu lực từ năm <b>' + esc(from) + '</b>. Lưu sẽ tạo/ghi đè bộ bậc hiệu lực từ năm <b>' + esc(ctx.year) + '</b> (các năm sau dùng bộ này cho đến khi có bộ mới).' : 'Chưa có bộ bậc nào hiệu lực cho năm ' + esc(ctx.year) + '.') + '</div><table><tr><th>Công suất từ (m³/ngày, tính cả mốc)</th><th>Đến (m³/ngày, không tính mốc; trống = không giới hạn)</th><th>Tổng mẫu mỗi cơ sở</th><th>Trong đó mẫu bể (Đầu)</th><th>Thêm mẫu mạng mỗi bước</th><th>Bước (m³/ngày)</th><th>Làm tròn bước</th><th>Mạng vào “Cuối”</th><th>Điều khoản</th><th></th></tr>' +
      (tierRows.length ? tierRows.map((r, i) => `<tr>${cell(i, 'tu', r.tu, 90)}${cell(i, 'den', r.den, 90)}${cell(i, 'n', r.n, 60)}${cell(i, 'be', r.be, 55)}${cell(i, 'them', r.them, 55)}${cell(i, 'buoc', r.buoc, 80)}${tsel(i, r.lt)}${tchk(i, r.cuoi)}${cell(i, 'nguon', r.nguon, 200, 'text')}<td><button class="btn-secondary" style="margin:0;padding:2px 8px" onclick="planTierDel(${i})">Xóa</button></td></tr>`).join('')
        : '<tr><td colspan="10">Chưa có bậc nào cho năm này.</td></tr>') + '</table>';
  }
  window.planTierEdit = function (i, k, v) { if (tierRows[i]) tierRows[i][k] = v; };
  window.planTierDel = function (i) { tierRows.splice(i, 1); drawTiers(); };
  window.planTierAdd = function () { tierRows.push({ tu: '', den: '', n: '', nguon: '', be: 1, buoc: '', them: 0, lt: 'xuong', cuoi: false }); drawTiers(); };
  window.savePlanTiers = async function () {
    try {
      if (!ctx) throw new Error('Chưa tải dữ liệu.');
      const c0 = ctx, Y = c0.year;
      if (c0.tiersMissing) throw new Error('Chưa chạy migration sql/station_source_20261214.sql (SPEC-007).');
      if (year() !== Y) throw new Error('Năm kế hoạch đã đổi (' + year() + ') nhưng bảng đang hiển thị năm ' + Y + '. Bấm tải lại trước khi lưu.');
      const snap = JSON.stringify(tierRows);
      const blank = (v) => v === undefined || v === null || String(v).trim() === ''; // null từ DB (bậc cuối không giới hạn) phải coi là trống, không phải chữ "null"
      const num2 = (v, d) => (blank(v) ? d : Number(v));
      const rows = tierRows.filter((r) => !blank(r.tu) || !blank(r.den) || !blank(r.n)).map((r) => ({
        nam_ke_hoach: Y, cong_suat_tu: blank(r.tu) ? NaN : Number(r.tu), cong_suat_den: blank(r.den) ? null : Number(r.den),
        so_mau_goi_y: blank(r.n) ? NaN : Number(r.n), nguon_dieu_khoan: String(r.nguon || '').trim().slice(0, 200) || null,
        so_mau_be: num2(r.be, 1), moi_buoc_m3: num2(r.buoc, null), them_moi_buoc: num2(r.them, 0), lam_tron: r.lt === 'len' ? 'len' : 'xuong', mang_vao_cuoi: !!r.cuoi }));
      const errs = PlannerCore.validateTiers(rows);
      if (errs.length) throw new Error(errs[0]);
      if (rows.length) {
        const { error } = await supabaseClient.from('sampling_capacity_tiers').upsert(rows, { onConflict: 'nam_ke_hoach,cong_suat_tu' });
        if (error) throw error;
      }
      // xóa bậc không còn trong bảng (bảng rỗng = xóa hết bậc của năm). Hai bước không nguyên tử: hai admin lưu cùng lúc có thể làm rỗng bảng, sẽ thấy ngay khi tải lại.
      let del = supabaseClient.from('sampling_capacity_tiers').delete().eq('nam_ke_hoach', Y);
      if (rows.length) del = del.not('cong_suat_tu', 'in', '(' + rows.map((r) => r.cong_suat_tu).join(',') + ')');
      const d = await del; catalog.invalidatePrefix('tiers:'); if (d && d.error) throw d.error; // bảng bậc đã đổi: bỏ cache bậc (mọi năm, vì tải theo nam_ke_hoach ≤ Y)
      c0.tiers = PlannerCore.selectTiersForYear(await one(supabaseClient.from('sampling_capacity_tiers').select('*').lte('nam_ke_hoach', Y)), Y);
      computeSuggestion(c0);
      if (ctx === c0) { renderQuotaKeep(); if (JSON.stringify(tierRows) === snap) renderTiers(true); } // đã sửa tiếp trong lúc chờ thì giữ bản đang sửa
      showToast('success', rows.length ? 'Đã lưu ' + rows.length + ' bậc công suất năm ' + Y : 'Đã xóa hết bậc công suất năm ' + Y);
    } catch (e) { showToast('error', hint(e)); }
  };

  // --- nạp từ v_csccn ---
  let cs = [], csRaw = null;
  window.loadCsccnPreview = async function () {
    try {
      if (!ctx) throw new Error('Chưa tải dữ liệu.');
      const c0 = ctx;
      $('plan-csccn').innerHTML = '⏳ Đang đọc v_csccn…';
      const [rows, wards] = await Promise.all([
        fetchAllRows('v_csccn', 'id,csccn_name,capacity,ward_commune,lat,lng', (q) => q.order('id')),
        fetchAllRows('hcm_ward_stats', 'tenXa,maXa', (q) => q.order('maXa')),
      ]);
      if (ctx !== c0) return;
      csRaw = { rows, wardIndex: PlannerCore.buildWardNameIndex(wards) };
      buildCsccn();
    } catch (e) { $('plan-csccn').innerHTML = ''; showToast('error', hint(e)); }
  };
  function buildCsccn() {
    const saved = {}; ctx.stationRows.forEach((s) => { if (s.csccn_id) saved[s.csccn_id] = s; });
    cs = PlannerCore.matchStationsToUnits(csRaw.rows, csRaw.wardIndex, ctx.wardMap).map((m) => {
      const sv = saved[m.csccn_id];
      return Object.assign(m, { da_nap: !!sv, unit: sv ? sv.unit_code : m.unit_mac_dinh || '',
        sel: m.hop_le && (!!sv || m.trang_thai !== 'ngoai_danh_muc') });
    });
    drawCsccn();
  }
  const TT = { mot_vung: '1 vùng', giap_ranh: 'Giáp ranh', ngoai_danh_muc: 'Ngoài danh mục' };
  function drawCsccn() {
    const n = (k) => cs.filter((x) => x.trang_thai === k).length;
    const opts = (cur) => '<option value="">— chọn đơn vị —</option>' + ctx.units.map((u) => `<option value="${esc(u.unit_code)}"${u.unit_code === cur ? ' selected' : ''}>${esc(u.ten_don_vi)}</option>`).join('');
    $('plan-csccn').innerHTML = `<div class="plan-hint">${cs.length} cơ sở: ${n('mot_vung')} khớp 1 vùng, ${n('giap_ranh')} giáp ranh, ${n('ngoai_danh_muc')} ngoài danh mục (bỏ chọn sẵn; chọn đơn vị hoặc bỏ qua). Đã chọn <b>${cs.filter((x) => x.sel).length}</b>.</div>` +
      '<div style="margin:4px 0">Bỏ chọn nhanh trạm dưới <input id="plan-csccn-min" type="number" min="0" value="1000" style="width:80px"> m³/ngày ' +
      '<button class="btn-secondary" style="margin:0;padding:2px 10px" onclick="csccnDeselectSmall()">Bỏ chọn</button> ' +
      '<button class="btn-secondary" style="margin:0 0 0 8px;padding:2px 10px" onclick="saveCsccnStations()">Lưu trạm đã chọn</button></div>' +
      '<div style="max-height:260px;overflow:auto"><table class="plan-prev"><tr><th></th><th>Cơ sở</th><th>Công suất (m³/ngày)</th><th>Phường</th><th>Khớp</th><th>Khu vực cấp nước</th></tr>' +
      cs.map((x, i) => `<tr><td><input type="checkbox" ${x.sel ? 'checked' : ''} ${x.hop_le ? '' : 'disabled'} onchange="csccnSel(${i},this.checked)"></td><td>${esc(x.ten)}${x.da_nap ? ' <i>(đã nạp)</i>' : ''}${x.hop_le ? '' : ' <b>(tọa độ lỗi)</b>'}</td><td>${x.cong_suat === null ? '—' : esc(x.cong_suat)}</td><td>${esc(x.phuong)}</td><td>${TT[x.trang_thai]}</td><td><select onchange="csccnUnit(${i},this.value)">${opts(x.unit)}</select></td></tr>`).join('') + '</table></div>';
  }
  window.csccnSel = function (i, v) { if (cs[i]) cs[i].sel = !!v; };
  window.csccnUnit = function (i, v) { if (cs[i]) cs[i].unit = v; };
  window.csccnDeselectSmall = function () {
    const m = num('plan-csccn-min', 1000);
    cs.forEach((x) => { if (x.cong_suat === null || x.cong_suat < m) x.sel = false; });
    drawCsccn();
  };
  window.saveCsccnStations = async function () {
    try {
      if (!ctx) throw new Error('Chưa tải dữ liệu.');
      const known = new Set(ctx.units.map((u) => u.unit_code));
      const pick = cs.filter((x) => x.sel && x.hop_le);
      if (!pick.length) throw new Error('Chưa chọn cơ sở nào.');
      const nul = pick.filter((x) => !known.has(x.unit));
      if (nul.length) throw new Error('Còn ' + nul.length + ' cơ sở được chọn nhưng chưa chọn đơn vị (' + String(nul[0].ten).slice(0, 40) + '…).');
      const out = pick.map((x) => ({ csccn_id: x.csccn_id, unit_code: x.unit, station_name: String(x.ten || 'Cơ sở').slice(0, 120), lat: x.lat, lng: x.lng, cong_suat_m3_ngay: x.cong_suat }));
      const { error } = await supabaseClient.from('water_source_stations').upsert(out, { onConflict: 'csccn_id' });
      catalog.invalidate('water_source_stations');
      if (error) throw error;
      await loadContext(year(), true); renderQuotaKeep(); if (csRaw) buildCsccn();
      showToast('success', 'Đã lưu ' + out.length + ' trạm nguồn từ v_csccn');
    } catch (e) { showToast('error', hint(e)); }
  };

  window.planInsertUnit = function (sel) {
    if (!sel.value) return;
    const t = $('plan-stations'); t.value += (t.value && !t.value.endsWith('\n') ? '\n' : '') + sel.value + ',';
    sel.value = ''; t.focus();
  };
  // điền lại toàn bộ gợi ý mới nhất lên ô nhập (chưa lưu); ô được tô vàng trở lại
  window.planFillSuggestion = function () {
    if (!ctx || !ctx.sugg || !ctx.sugg.rows.length) { showToast('error', 'Chưa có gợi ý tự động để điền.'); return; }
    const by = {}; ctx.sugg.rows.forEach((r) => (by[r.unit_code] = r));
    $('plan-quota').querySelectorAll('input').forEach((i) => {
      const r = by[i.dataset.u]; if (!r) return;
      const v = r[i.dataset.k]; i.value = v === null || v === undefined ? '' : v;
      if (i.type === 'number' && i.classList) i.classList.add('plan-suggested');
    });
    syncQuotaTotalsFromDom();
  };
  window.savePlanQuota = async function () {
    try {
      if (!ctx) throw new Error('Chưa tải dữ liệu.');
      const c0 = ctx, Y = c0.year, by = {};
      if (year() !== Y) throw new Error('Năm kế hoạch đã đổi (' + year() + ') nhưng bảng đang hiển thị năm ' + Y + '. Bấm tải lại trước khi lưu.');
      $('plan-quota').querySelectorAll('input').forEach((i) => { (by[i.dataset.u] = by[i.dataset.u] || {})[i.dataset.k] = i.value.trim(); });
      const rowsOut = [];
      Object.keys(by).forEach((u) => {
        const r = by[u]; if (r.tong_mau_dinh_muc === '') return;
        const n = (k) => (r[k] === '' ? 0 : Math.round(Number(r[k])));
        const row = { nam_ke_hoach: Y, unit_code: u, tong_mau_dinh_muc: n('tong_mau_dinh_muc'), min_dau: n('min_dau'), min_giua: n('min_giua'), min_cuoi: n('min_cuoi'),
          cong_suat_m3_ngay: r.cong_suat_m3_ngay === '' ? null : Number(r.cong_suat_m3_ngay), nguon_dieu_khoan: r.nguon_dieu_khoan || null };
        if ([row.tong_mau_dinh_muc, row.min_dau, row.min_giua, row.min_cuoi].some((x) => !isFinite(x) || x < 0)) throw new Error('Số mẫu phải là số nguyên không âm (' + u + ').');
        if (row.min_dau + row.min_giua + row.min_cuoi > row.tong_mau_dinh_muc) throw new Error('Tổng đầu+giữa+cuối vượt tổng mẫu (' + u + ').');
        rowsOut.push(row);
      });
      if (!rowsOut.length) throw new Error('Chưa nhập định mức nào.');
      const { error } = await supabaseClient.from('sampling_quota_config').upsert(rowsOut, { onConflict: 'nam_ke_hoach,unit_code' });
      if (error) throw error;
      const saved = await one(supabaseClient.from('sampling_quota_config').select('*').eq('nam_ke_hoach', Y)); // đồng bộ cache từ dữ liệu đã lưu (ô trống = giữ nguyên cấu hình cũ)
      c0.quotas = saved; c0.pool = null;
      if (ctx === c0) renderQuotaTable();
      const tot = rowsOut.reduce((x, r) => x + r.tong_mau_dinh_muc, 0);
      if (ctx === c0) status(loadedMsg(c0));
      showToast('success', 'Đã lưu định mức ' + rowsOut.length + '/' + c0.units.length + ' khu vực (năm ' + Y + ') — Tổng cộng ' + tot + ' mẫu.');
    } catch (e) { showToast('error', hint(e)); }
  };
  window.savePlanStations = async function () {
    try {
      const out = [], known = new Set((ctx ? ctx.units : []).map((u) => u.unit_code));
      $('plan-stations').value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).forEach((l, i) => {
        const [u, name, lat, lng] = l.split(',').map((s) => s.trim());
        if (!known.has(u) || !name || !lat || !lng || !isFinite(Number(lat)) || !isFinite(Number(lng)) || Math.abs(Number(lat)) > 90 || Math.abs(Number(lng)) > 180) throw new Error('Dòng ' + (i + 1) + ' không hợp lệ (unit_code,tên,lat,lng).');
        out.push({ unit_code: u, station_name: name.slice(0, 120), lat: Number(lat), lng: Number(lng) });
      });
      if (!out.length) throw new Error('Chưa có dòng nào.');
      const { error } = await supabaseClient.from('water_source_stations').insert(out);
      catalog.invalidate('water_source_stations');
      if (error) throw error;
      $('plan-stations').value = ''; await loadContext(year(), true); showToast('success', 'Đã thêm ' + out.length + ' trạm nguồn');
    } catch (e) { showToast('error', hint(e)); }
  };

  // ---------- lưu kế hoạch / xuất ----------
  window.savePlanRun = async function () {
    if (!last) return;
    const L0 = last; // chụp trước await: chạy lại trong lúc lưu không làm lẫn kết quả
    try {
      const { data: { user } } = await supabaseClient.auth.getUser(); if (!user) throw new Error('Chưa đăng nhập');
      const r = L0.res;
      const ket_qua = r.loai === 'A'
        ? { chon: r.selected.map((p) => ({ point_code: p.point_code, unit_code: p.unit_code, vi_tri_mang: p.vi_tri_mang, vi_tri_nguon: p.vi_tri_nguon || null, R: p.R })), thieu: r.shortfalls, kiem_tra: r.check.violations, canh_bao: r.check.warnings }
        : { ke_hoach_nhap: r.plan.map((p) => p.point_code), hoan_doi: r.swaps, ke_hoach_sau: r.final.map((p) => p.point_code), vi_pham_truoc: r.before.violations, vi_pham_sau: r.after.violations, canh_bao_sau: r.after.warnings, tong_nhap: r.eval.n, dau_vao: r.input_rows, max_swaps: r.maxSwaps };
      const { error } = await supabaseClient.from('sampling_plans').insert({
        nguoi_tao: user.email, nam_ke_hoach: L0.params.nam, che_do: L0.params.che_do, tham_so: Object.assign({}, L0.params, { doi_don_vi: L0.ov }),
        trong_so: L0.snap.weightRows, norm_params: L0.snap.normParams,
        input_checksum: await sha256Hex(stableStringify({ p: L0.params, o: L0.ov, i: L0.input, k: ket_qua })), ket_qua,
        phien_ban: { planner_core: '1.0', scoring_core: '1.0', min_coverage: minCov(), chuan_hoa: L0.snap.normSource },
      });
      if (error) throw error;
      showToast('success', 'Đã lưu kế hoạch vào sampling_plans');
    } catch (e) { showToast('error', 'Không lưu được: ' + hint(e)); }
  };
  window.exportPlan = async function () {
    if (!last) return;
    const L0 = last;
    await loadLib('xlsx');
    const list = L0.res.loai === 'A' ? L0.res.selected : L0.res.final;
    const aoa = [['Điểm', 'Vĩ độ', 'Kinh độ', 'Đơn vị cấp nước', 'Vị trí mạng', 'Nguồn vị trí', 'R', 'Độ phủ tiêu chí']].concat(
      list.map((p) => [p.point_code, p.lat, p.lng, p.unit_code, p.vi_tri_mang, p.vi_tri_nguon, p.R === null ? '' : Number(p.R.toFixed(4)), p.coverage === undefined ? '' : Number(p.coverage.toFixed(2))]
        .map((v) => (typeof v === 'string' ? PlannerCore.csvSafe(v) : v))));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(aoa), 'KeHoach');
    XLSX.writeFile(wb, 'ke_hoach_lay_mau_' + L0.params.nam + '_' + L0.params.che_do + '.xlsx');
  };
})();

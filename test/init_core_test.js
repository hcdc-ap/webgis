// SPEC-010: lõi tải song song khởi động (init-core.js). Không cần DB.
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const C = require('../init-core.js');
const root = path.join(__dirname, '..');

let pass = 0, fail = 0;
const t = async (name, fn) => { try { await fn(); pass++; console.log('  ✓ ' + name); } catch (e) { fail++; console.log('  ✗ ' + name + '\n      ' + String(e.message).split('\n')[0]); } };

const appSrc = fs.readFileSync(path.join(root, 'app.js'), 'utf8');
const wpBlock = appSrc.slice(appSrc.indexOf('const WATER_PARAMS = ['), appSrc.indexOf('\n        ];', appSrc.indexOf('const WATER_PARAMS = [')));
const waterKeys = [...wpBlock.matchAll(/key:\s*'([^']+)'/g)].map((m) => m[1]);
const viewCols = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'view_report_results_columns.json'), 'utf8'));
// SPEC-011: key của WATER_PARAMS đã là tên cột thật (t_...), không còn khóa lệch.
const KNOWN_MISMATCH = [];

(async () => {
  await t('buildReportSelect: có đủ khóa WATER_PARAMS hợp lệ (đọc từ app.js) và đủ cột cố định', () => {
    assert.ok(waterKeys.length > 90, 'đọc được WATER_PARAMS: ' + waterKeys.length);
    const r = C.buildReportSelect(waterKeys);
    waterKeys.filter((k) => !KNOWN_MISMATCH.includes(k)).forEach((k) => assert.ok(r.columns.includes(k), 'thiếu ' + k));
    C.FIXED_REPORT_COLUMNS.forEach((k) => assert.ok(r.columns.includes(k), 'thiếu cột cố định ' + k));
    assert.deepStrictEqual([...r.skipped].sort(), [...KNOWN_MISMATCH].sort());
    assert.strictEqual(new Set(r.columns).size, r.columns.length, 'không trùng');
    assert.deepStrictEqual(r.columns, [...r.columns].sort(), 'sắp xếp ổn định');
    assert.strictEqual(r.select, r.columns.join(','));
  });
  await t('buildReportSelect: mọi cột chọn có trong lược đồ view_report_results (chống lỗi "column does not exist")', () => {
    const r = C.buildReportSelect(waterKeys);
    const missing = r.columns.filter((c) => !viewCols.includes(c));
    assert.deepStrictEqual(missing, []);
  });
  await t('mọi mã ngưỡng của threshold_configs đều được chọn (renderSummaryTable duyệt Object.keys(hàng) đối chiếu ngưỡng)', () => {
    const codes = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'threshold_param_codes.json'), 'utf8'));
    const sel = new Set(C.buildReportSelect(waterKeys).columns);
    assert.deepStrictEqual(codes.filter((c) => !sel.has(c)), [], 'mã ngưỡng chưa được chọn cột');
    assert.deepStrictEqual(codes.filter((c) => !viewCols.includes(c)), [], 'mã ngưỡng không phải cột của view');
    assert.ok(/Object\.keys\(r\)\.forEach\(\(key\) => \{[\s\S]{0,200}thresholdMap\.has\(key\)/.test(appSrc), 'nếu duyệt khóa theo ngưỡng đã bị bỏ thì có thể nới lại test này');
  });
  await t('buildReportSelect: khử trùng, từ chối tên không hợp lệ, đầu vào không phải mảng', () => {
    const r = C.buildReportSelect(['ph', 'ph', 'id', 'a b', 'x;drop', 'Ph', '1abc', null]);
    assert.ok(r.columns.includes('ph') && r.columns.filter((c) => c === 'ph').length === 1);
    assert.deepStrictEqual(r.skipped, ['a b', 'x;drop', 'Ph', '1abc', 'null']);
    assert.throws(() => C.buildReportSelect('ph'));
  });
  await t('đối chiếu chống sót: cột view bị loại mà mã còn đọc phải nằm trong danh sách đã rà soát', () => {
    const sel = new Set(C.buildReportSelect(waterKeys).columns);
    // Cột bị loại nhưng tên xuất hiện trong mã: đã rà từng chỗ, dữ liệu KHÔNG đến từ allData (view_report_results nạp ở initInternal).
    const REVIEWED = {
      stt: 'dòng Excel xem trước (nhập dữ liệu)', diachi: 'dòng Excel xem trước (nhập dữ liệu)', loaimau_id: 'xem trước nhập + tab 1 (tải riêng water_reports)',
      location: 'window.location, bảng khác (ahp/delphi)', ward_commune: 'scoring-core: điểm nền, không phải mẫu nước',
      user_submit: 'chỉ ghi lúc nhập', unit_id: '', report_code: '', file_name: '', donvilaymau: '', ghi_chu_admin: '', nguoi_duyet: '', timestamp_report: '',
    };
    const files = fs.readdirSync(root).filter((f) => /\.(js)$/.test(f) && !/^(server|sw|_test_ws)\.js$/.test(f));
    const hits = [];
    viewCols.filter((c) => !sel.has(c)).forEach((c) => {
      const re = new RegExp('(?:\\.|\\[[\'"])' + c + '\\b|[\'"]' + c + '[\'"]');
      files.forEach((f) => { if (re.test(fs.readFileSync(path.join(root, f), 'utf8')) && !(c in REVIEWED)) hits.push(c + ' trong ' + f); });
    });
    assert.deepStrictEqual(hits, [], 'cột bị loại nhưng mã còn đọc (thêm vào FIXED_REPORT_COLUMNS hoặc rà rồi ghi vào REVIEWED): ' + hits.join('; '));
  });
  await t('planPages: 0, 1, 999, 1000, 1001, 7822; đầu vào xấu', () => {
    assert.deepStrictEqual(C.planPages(0), []);
    assert.deepStrictEqual(C.planPages(1), [{ index: 0, from: 0, to: 0 }]);
    assert.strictEqual(C.planPages(999).length, 1);
    assert.strictEqual(C.planPages(1000).length, 1);
    assert.deepStrictEqual(C.planPages(1001).map((p) => [p.from, p.to]), [[0, 999], [1000, 1000]]);
    const p = C.planPages(7822); assert.strictEqual(p.length, 8); assert.deepStrictEqual(p[7], { index: 7, from: 7000, to: 7821 });
    [-1, 1.5, NaN, null, '5'].forEach((x) => assert.throws(() => C.planPages(x), /không hợp lệ/));
    assert.throws(() => C.planPages(10, 0));
  });
  await t('mergePages: ghép đúng theo chỉ số; trang lỗi/thiếu thì ném lỗi, không trả một phần', () => {
    assert.deepStrictEqual(C.mergePages([[1, 2], [3], [4, 5]]), [1, 2, 3, 4, 5]);
    assert.throws(() => C.mergePages([[1], { error: new Error('mạng') }, [3]]), /trang 2 lỗi.*mạng/);
    assert.throws(() => C.mergePages([[1], undefined, [3]]), /trang 2 thiếu/);
    assert.throws(() => C.mergePages([[1], [2]], 3), /Thiếu trang/);
    assert.throws(() => C.mergePages('x'));
  });
  await t('dedupeById + verifyComplete', () => {
    const d = C.dedupeById([{ id: 1, v: 'a' }, { id: 2 }, { id: 1, v: 'b' }]);
    assert.strictEqual(d.duplicates, 1); assert.deepStrictEqual(d.rows, [{ id: 1, v: 'a' }, { id: 2 }]);
    assert.deepStrictEqual(C.verifyComplete(d.rows, 2), { ok: true, missing: 0, extra: 0 });
    assert.strictEqual(C.verifyComplete(d.rows, 3).ok, false); assert.strictEqual(C.verifyComplete(d.rows, 3).missing, 1);
    assert.strictEqual(C.verifyComplete([{ id: 1 }, { id: 1 }], 2).ok, false);
  });
  await t('runLimited: kết quả theo chỉ số dù hoàn thành đảo thứ tự; không vượt giới hạn đồng thời', async () => {
    let cur = 0, peak = 0;
    const mk = (i, ms) => async () => { cur++; peak = Math.max(peak, cur); await new Promise((r) => setTimeout(r, ms)); cur--; return 'p' + i; };
    const delays = [30, 5, 20, 1, 10, 2, 15, 3];
    const res = await C.runLimited(delays.map((ms, i) => mk(i, ms)), 3);
    assert.deepStrictEqual(res, delays.map((_, i) => 'p' + i)); assert.ok(peak <= 3, 'peak=' + peak);
    // ghép trang theo chỉ số cho cùng kết quả dù thứ tự hoàn thành khác nhau
    const pages = await C.runLimited([[3, 4], [1, 2], [5]].map((p, i) => async () => { await new Promise((r) => setTimeout(r, [20, 1, 5][i])); return p; }), 6);
    assert.deepStrictEqual(C.mergePages(pages), [3, 4, 1, 2, 5]);
  });
  await t('runLimited: một tác vụ lỗi → { error } đúng chỉ số, không khởi động tác vụ sau; mergePages ném lỗi', async () => {
    const started = [];
    const tasks = [0, 1, 2, 3, 4, 5].map((i) => async () => { started.push(i); await new Promise((r) => setTimeout(r, 2)); if (i === 1) throw new Error('trang 2 hỏng'); return [i]; });
    const res = await C.runLimited(tasks, 2);
    assert.ok(res[1].error && /hỏng/.test(res[1].error.message));
    assert.ok(started.length < 6, 'không chạy hết: ' + started.length);
    assert.throws(() => C.mergePages(res), /Không tải đủ dữ liệu mẫu/);
  });
  await t('createCache: lượt tải chậm bị vô hiệu hóa giữa chừng không được ghi đè dữ liệu mới', async () => {
    const c = C.createCache(1e9, () => 1);
    let slowDone; const slow = c.getOrLoad('k', () => new Promise((r) => { slowDone = () => r('CŨ'); }));
    c.invalidate('k');
    assert.strictEqual(await c.getOrLoad('k', async () => 'MỚI'), 'MỚI');
    slowDone(); assert.strictEqual(await slow, 'CŨ', 'người gọi cũ vẫn nhận kết quả của mình');
    assert.strictEqual(c.peek('k'), 'MỚI', 'cache phải giữ bản mới');
    c.clear(); const s2 = c.getOrLoad('z', () => new Promise((r) => setTimeout(() => r(1), 5))); c.clear(); await s2; assert.strictEqual(c.peek('z'), undefined, 'sau clear lượt đang chạy không được ghi vào cache');
  });
  await t('createCache: hết hạn theo TTL, gộp lượt tải đang chạy, không lưu lỗi, invalidate/clear', async () => {
    let now = 1000, loads = 0;
    const c = C.createCache(30 * 60e3, () => now);
    const load = async () => { loads++; await new Promise((r) => setTimeout(r, 5)); return { n: loads }; };
    const [a, b] = await Promise.all([c.getOrLoad('k', load), c.getOrLoad('k', load)]);
    assert.strictEqual(loads, 1); assert.strictEqual(a, b);
    assert.strictEqual((await c.getOrLoad('k', load)).n, 1, 'lần hai dùng cache');
    now += 30 * 60e3 - 1; assert.strictEqual((await c.getOrLoad('k', load)).n, 1, 'chưa hết hạn');
    now += 1; assert.strictEqual((await c.getOrLoad('k', load)).n, 2, 'hết hạn thì tải lại');
    await assert.rejects(c.getOrLoad('bad', async () => { throw new Error('lỗi nhánh'); }), /lỗi nhánh/);
    assert.strictEqual(c.peek('bad'), undefined, 'lỗi không được lưu');
    assert.strictEqual((await c.getOrLoad('bad', async () => 'ok')), 'ok');
    c.invalidate('k'); assert.strictEqual(c.peek('k'), undefined); assert.strictEqual(c.peek('bad'), 'ok');
    assert.strictEqual(typeof c.oldest(), 'number'); c.clear(); assert.strictEqual(c.peek('bad'), undefined); assert.strictEqual(c.oldest(), null);
  });

  // ---- loadAllReportRows: bộ giả lập máy chủ ----
  const mkServer = (n, opts) => {
    opts = opts || {};
    const all = Array.from({ length: n }, (_, i) => ({ id: 'id' + String(i).padStart(5, '0'), v: i }));
    const state = { calls: [], peak: 0, cur: 0 };
    const fetchPage = async (from, to, withCount) => {
      state.calls.push([from, to, withCount]); state.cur++; state.peak = Math.max(state.peak, state.cur);
      await new Promise((r) => setTimeout(r, opts.delay ? opts.delay(from) : 1));
      state.cur--;
      if (opts.failFrom === from) return { data: null, error: new Error('trang ' + from + ' hỏng') };
      const rows = opts.mutate ? opts.mutate(state, all, from, to) : all.slice(from, to + 1);
      return { data: rows, error: null, count: withCount ? (opts.count !== undefined ? opts.count : all.length) : undefined };
    };
    return { all, state, fetchPage };
  };
  await t('loadAllReportRows: 7.822 dòng, đủ + đúng thứ tự dù các trang hoàn thành đảo ngược; trang 0 có count, các trang sau thì không', async () => {
    const sv = mkServer(7822, { delay: (from) => 30 - from / 300 });
    const rows = await C.loadAllReportRows(sv.fetchPage);
    assert.strictEqual(rows.length, 7822); assert.deepStrictEqual(rows, sv.all);
    assert.strictEqual(sv.state.calls.length, 8); assert.deepStrictEqual(sv.state.calls[0], [0, 999, true]);
    assert.ok(sv.state.calls.slice(1).every((c) => c[2] === false)); assert.ok(sv.state.peak <= C.MAX_CONCURRENT_PAGES + 1, 'peak=' + sv.state.peak);
  });
  await t('loadAllReportRows: 0 dòng, đúng 1000 dòng, 1001 dòng', async () => {
    assert.deepStrictEqual(await C.loadAllReportRows(mkServer(0).fetchPage), []);
    assert.strictEqual((await C.loadAllReportRows(mkServer(1000).fetchPage)).length, 1000);
    assert.strictEqual((await C.loadAllReportRows(mkServer(1001).fetchPage)).length, 1001);
  });
  await t('loadAllReportRows: một trang lỗi → ném lỗi nêu số trang, không trả dữ liệu thiếu', async () => {
    await assert.rejects(C.loadAllReportRows(mkServer(3500, { failFrom: 2000 }).fetchPage), /trang 3 lỗi.*hỏng/);
    await assert.rejects(C.loadAllReportRows(mkServer(3500, { failFrom: 0 }).fetchPage), /Không tải được dữ liệu mẫu.*hỏng/);
  });
  await t('loadAllReportRows: không đọc được tổng số dòng → lỗi rõ ràng', async () => {
    await assert.rejects(C.loadAllReportRows(mkServer(2500, { count: null }).fetchPage), /không đọc được tổng số dòng/);
  });
  await t('loadAllReportRows: dữ liệu đổi giữa các trang → thử lại một lần rồi thành công; vẫn lệch → báo lỗi', async () => {
    let round = 0;
    const flaky = mkServer(2500, { mutate: (st, all, from, to) => { if (from === 1000 && round++ === 0) return all.slice(from + 5, to + 6); return all.slice(from, to + 1); } });
    const rows = await C.loadAllReportRows(flaky.fetchPage); assert.deepStrictEqual(rows, flaky.all);
    assert.strictEqual(flaky.state.calls.filter((c) => c[2]).length, 2, 'trang 0 gọi lại đúng 2 lần');
    const bad = mkServer(2500, { mutate: (st, all, from, to) => (from === 1000 ? all.slice(from + 5, to + 6) : all.slice(from, to + 1)) });
    await assert.rejects(C.loadAllReportRows(bad.fetchPage), /đang thay đổi khi tải/);
  });
  await t('loadAllReportRows: trang trả trùng dòng được loại theo id', async () => {
    const dup = mkServer(2000, { mutate: (st, all, from, to) => (from === 1000 ? all.slice(1000, 1001).concat(all.slice(999, 2000)) : all.slice(from, to + 1)) });
    assert.deepStrictEqual(await C.loadAllReportRows(dup.fetchPage), dup.all, 'trùng bị loại, đủ 2000 dòng, đúng thứ tự');
    const lose = mkServer(2000, { mutate: (st, all, from, to) => (from === 1000 ? all.slice(1000, 1001).concat(all.slice(1000, 1999)) : all.slice(from, to + 1)) }); // lặp 1 dòng + mất 1 dòng
    await assert.rejects(C.loadAllReportRows(lose.fetchPage), /đang thay đổi khi tải/);
  });
  await t('app.js: truy vấn có khóa id làm khóa phân xử cuối; allData chỉ gán sau khi mẫu và units đã tải; _mode tính sau đó', () => {
    const fn = appSrc.slice(appSrc.indexOf('async function fetchReportRows'), appSrc.indexOf('async function initInternal'));
    const o = [...fn.matchAll(/\.order\('([a-z_]+)'/g)].map((m) => m[1]);
    assert.deepStrictEqual(o, ['sampling_date', 'sample_code', 'id']);
    assert.ok(/\.select\(select,/.test(fn) && !/select\('\*'\)/.test(fn), 'không dùng select(*)');
    const init = appSrc.slice(appSrc.indexOf('async function initInternal'), appSrc.indexOf('async function setupRealtime'));
    const pos = (re) => { const m = re.exec(init); assert.ok(m, 'thiếu ' + re); return m.index; };
    assert.ok(pos(/await fetchReportRows\(\)/) < pos(/await unitsPromise/), 'đợi mẫu rồi units');
    assert.ok(pos(/await unitsPromise/) < pos(/\ballData = allFetchedData/), 'gán allData sau khi đủ');
    assert.ok(pos(/\ballData = allFetchedData/) < pos(/d\._mode = /), 'tính _mode sau khi có allData và units');
    assert.ok(pos(/const unitsPromise/) < pos(/await fetchReportRows\(\)/) && pos(/const mapExtrasReady/) < pos(/await fetchReportRows\(\)/), 'units/bản đồ phụ bắt đầu trước khi chờ mẫu');
    assert.ok(!/await supabaseClient\s*\.from\('units'\)/.test(init), 'units không được tải tuần tự sau mẫu');
    assert.ok(/const unitsPromise = Promise\.resolve\(supabaseClient\.from\('units'\)/.test(init), 'builder Supabase chỉ chạy khi được then/await: phải bọc Promise.resolve để gửi ngay');
  });

  await t('SPEC-032: tachTheoDuyet chỉ nhận approved, không mất dòng', () => {
    const rows = ['approved', ' Approved ', 'pending', null, undefined, '', 'rejected'].map((status, id) => ({ id, status }));
    const r = C.tachTheoDuyet(rows);
    assert.deepStrictEqual(r.daDuyet.map((x) => x.id), [0, 1]); assert.deepStrictEqual(r.choDuyet.map((x) => x.id), [2, 3, 4, 5, 6]);
  });
  await t('SPEC-032: báo cáo và nhập Excel theo vai trò (chạy mã thật của app.js)', () => {
    const ham = (ten) => { const i = appSrc.indexOf('function ' + ten + '('); return appSrc.slice(i, appSrc.indexOf('\n        }\n', i) + 10); };
    const chan = (role) => { const tb = []; return [new Function('window', 'showToast', ham('chanBaoCao') + 'return chanBaoCao();')({ userRole: role }, (k, m) => tb.push(m)), tb.length]; };
    assert.deepStrictEqual([chan('admin'), chan('tyt'), chan('csccn'), chan(undefined)], [[false, 0], [true, 1], [true, 1], [true, 1]]);
    for (const ten of ['executeExport', 'handleExport']) assert.ok(new RegExp('async function ' + ten + '\\(\\) \\{\\s*if \\(chanBaoCao\\(\\)\\) return;').test(appSrc), ten + ' phải chặn trước tiên');
    assert.ok(/userRole === 'admin'\) cleanData\.status = 'approved'/.test(appSrc), 'admin nhập Excel phải gửi trạng thái');
    const gt = new Function('WaterValueCore', 'escapeHtml', ham('geterrs') + 'return geterrs({ muivi: "<img src=x onerror=alert(1)>" });')(require('../water-value-core.js'), (v) => String(v).replace(/</g, '&lt;'));
    assert.ok(gt.length === 1 && !gt[0].includes('<'), 'mùi vị là chữ tự do do người nộp nhập: phải escape trước khi vào HTML');
    assert.ok(/reports: allData\.concat\(pendingData\)/.test(appSrc), 'Mẫu 03 vẫn nhận mẫu chờ duyệt');
  });

  console.log(fail ? `\n❌ CÓ LỖI — ${pass} đạt, ${fail} lỗi` : `\n✅ TẤT CẢ ĐẠT — ${pass} đạt, 0 lỗi`);
  process.exit(fail ? 1 : 0);
})();

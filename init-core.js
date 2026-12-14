/* init-core.js — lõi thuần (SPEC-010): kế hoạch tải song song dữ liệu khởi động.
 * Không dùng document/window/supabaseClient/fetch: chạy được bằng Node (test/init_core_test.js). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.InitCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const PAGE_SIZE = 1000; // giới hạn dòng mỗi lượt của PostgREST
  const MAX_CONCURRENT_PAGES = 6; // giới hạn kết nối đồng thời mỗi máy chủ của trình duyệt
  const COLUMN_RE = /^[a-z_][a-z0-9_]*$/;

  // Cột của view_report_results mà mã đọc từ allData ngoài các khóa chỉ tiêu (WATER_PARAMS).
  // Muốn thêm cột: thêm vào đây; test/init_core_test.js đối chiếu với lược đồ view và quét mã.
  const FIXED_REPORT_COLUMNS = [
    'id', 'sample_code', 'sampling_date', 'lat', 'lng', 'csccn_name', 'maphuong_temp', 'maquan',
    'danh_gia_tu_dong', 'vs', 'hl_xn', 'hl_mt', 'hl_vs',
    // Cột ngưỡng (threshold_configs.param_code) không có trong WATER_PARAMS: renderSummaryTable duyệt Object.keys(hàng) đối chiếu thresholdMap,
    // nên thiếu các cột này thì vi phạm ngưỡng của chúng không được tính (test đối chiếu với test/fixtures/threshold_param_codes.json)
    't_1_1_1_tricloroetan', 't_1_2_dibromo_3_cloropropan', 't_1_2_diclorobenzen', 't_1_2_dicloroetan', 't_1_2_dicloroeten', 't_1_2_dicloropropan', 't_1_3_dichloropropen', 't_2_4_6_triclorophenol', 't_2_4_d', 't_2_4_db',
  ];

  /** Danh sách cột cho .select(): cột cố định + khóa chỉ tiêu hợp lệ, khử trùng, sắp xếp ổn định.
   *  Khóa không phải tên cột hợp lệ (vd. bắt đầu bằng chữ số) bị bỏ và trả về trong `skipped`. */
  function buildReportSelect(waterParamKeys) {
    if (!Array.isArray(waterParamKeys)) throw new Error('waterParamKeys phải là mảng');
    const set = new Set(FIXED_REPORT_COLUMNS), skipped = [];
    waterParamKeys.forEach((k) => {
      if (typeof k === 'string' && COLUMN_RE.test(k)) set.add(k); else skipped.push(String(k));
    });
    const columns = [...set].sort();
    return { select: columns.join(','), columns, skipped };
  }

  /** Các trang [from,to] cần tải cho `total` dòng. */
  function planPages(total, pageSize) {
    const size = pageSize === undefined ? PAGE_SIZE : pageSize;
    if (!Number.isInteger(total) || total < 0) throw new Error('Tổng số dòng không hợp lệ: ' + total);
    if (!Number.isInteger(size) || size <= 0) throw new Error('Kích thước trang không hợp lệ: ' + size);
    const pages = [];
    for (let i = 0, from = 0; from < total; i++, from += size) pages.push({ index: i, from, to: Math.min(from + size, total) - 1 });
    return pages;
  }

  /** Ghép các trang THEO CHỈ SỐ (không theo thứ tự hoàn thành). Trang lỗi/thiếu → ném lỗi, không bao giờ trả một phần. */
  function mergePages(pages, expectedPages) {
    if (!Array.isArray(pages)) throw new Error('pages phải là mảng');
    if (expectedPages !== undefined && pages.length !== expectedPages) throw new Error('Thiếu trang: nhận ' + pages.length + '/' + expectedPages);
    const out = [];
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      if (p && p.error) throw new Error('Không tải đủ dữ liệu mẫu: trang ' + (i + 1) + ' lỗi (' + (p.error.message || p.error) + ')');
      if (!Array.isArray(p)) throw new Error('Không tải đủ dữ liệu mẫu: trang ' + (i + 1) + ' thiếu');
      for (let j = 0; j < p.length; j++) out.push(p[j]);
    }
    return out;
  }

  /** Bỏ dòng trùng `id`, giữ dòng đầu tiên. */
  function dedupeById(rows) {
    const seen = new Set(), out = [];
    let duplicates = 0;
    rows.forEach((r) => {
      if (r && r.id !== null && r.id !== undefined) {
        if (seen.has(r.id)) { duplicates++; return; }
        seen.add(r.id);
      }
      out.push(r);
    });
    return { rows: out, duplicates };
  }

  /** Số dòng khác nhau phải bằng tổng đã đếm. */
  function verifyComplete(rows, expectedTotal) {
    const ids = new Set(rows.map((r) => r && r.id));
    const n = ids.size;
    return { ok: n === expectedTotal && rows.length === expectedTotal, missing: Math.max(0, expectedTotal - n), extra: Math.max(0, rows.length - n) };
  }

  /** Chạy các tác vụ (hàm trả Promise) với tối đa `limit` tác vụ cùng lúc; kết quả theo CHỈ SỐ tác vụ.
   *  Tác vụ ném lỗi → phần tử tương ứng là { error }. Sau lỗi đầu tiên không khởi động thêm tác vụ mới. */
  async function runLimited(tasks, limit) {
    const lim = Math.max(1, limit === undefined ? MAX_CONCURRENT_PAGES : limit);
    const results = new Array(tasks.length);
    let next = 0, failed = false;
    async function worker() {
      while (!failed && next < tasks.length) {
        const i = next++;
        try { results[i] = await tasks[i](); } catch (e) { failed = true; results[i] = { error: e }; }
      }
    }
    await Promise.all(Array.from({ length: Math.min(lim, tasks.length) }, worker));
    for (let i = 0; i < tasks.length; i++) if (results[i] === undefined) results[i] = { error: new Error('chưa chạy do lỗi trước đó') };
    return results;
  }

  /** Tải đủ mọi dòng. `fetchPage(from, to, withCount)` → { data, error, count } (count chỉ có ở trang 0).
   *  Trang 0 kèm tổng số dòng; các trang còn lại chạy đồng thời (tối đa `limit`). Ghép theo chỉ số trang, bỏ trùng id,
   *  đối chiếu tổng; lệch → thử lại cả lượt một lần; vẫn lệch hoặc có trang lỗi → ném lỗi (không bao giờ trả dữ liệu thiếu). */
  async function loadAllReportRows(fetchPage, limit) {
    let lastCheck = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const first = await fetchPage(0, PAGE_SIZE - 1, true);
      if (first.error) throw new Error('Không tải được dữ liệu mẫu: ' + (first.error.message || first.error));
      if (!Number.isInteger(first.count)) throw new Error('Không tải được dữ liệu mẫu: không đọc được tổng số dòng');
      const pages = planPages(first.count);
      const rest = await runLimited(pages.slice(1).map((p) => async () => {
        const r = await fetchPage(p.from, p.to, false);
        if (r.error) throw r.error;
        return r.data || [];
      }), limit);
      const rows = dedupeById(mergePages([first.data || []].concat(rest), pages.length || 1)).rows;
      lastCheck = verifyComplete(rows, first.count);
      if (lastCheck.ok) return rows;
    }
    throw new Error('Dữ liệu mẫu đang thay đổi khi tải (thiếu ' + lastCheck.missing + ' dòng), hãy tải lại trang');
  }

  /** Cache trong bộ nhớ (SPEC-010, Module 6): hết hạn sau ttlMs, gộp các lượt tải đang chạy cùng khóa,
   *  KHÔNG lưu kết quả lỗi. `nowFn` truyền vào để test bằng đồng hồ giả. */
  function createCache(ttlMs, nowFn) {
    const now = nowFn || Date.now, store = new Map(), inflight = new Map();
    const fresh = (e) => e && now() - e.t < ttlMs;
    return {
      peek(key) { const e = store.get(key); return fresh(e) ? e.v : undefined; },
      async getOrLoad(key, loader) {
        const e = store.get(key);
        if (fresh(e)) return e.v;
        if (inflight.has(key)) return inflight.get(key);
        // Lượt tải đã bị vô hiệu hóa (invalidate/clear) trong lúc chạy thì KHÔNG được ghi đè cache bằng dữ liệu cũ
        let p;
        p = (async () => { try { const v = await loader(); if (inflight.get(key) === p) store.set(key, { v, t: now() }); return v; } finally { if (inflight.get(key) === p) inflight.delete(key); } })();
        inflight.set(key, p);
        return p;
      },
      invalidate(...keys) { keys.forEach((k) => { store.delete(k); inflight.delete(k); }); },
      invalidatePrefix(prefix) { [...store.keys()].concat([...inflight.keys()]).forEach((k) => { if (String(k).indexOf(prefix) === 0) { store.delete(k); inflight.delete(k); } }); },
      clear() { store.clear(); inflight.clear(); },
      oldest() { let t = null; store.forEach((e) => { if (fresh(e) && (t === null || e.t < t)) t = e.t; }); return t; },
    };
  }

  return { PAGE_SIZE, MAX_CONCURRENT_PAGES, FIXED_REPORT_COLUMNS, buildReportSelect, planPages, mergePages, dedupeById, verifyComplete, runLimited, loadAllReportRows, createCache };
});

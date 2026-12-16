/* csccn-core.js — lõi thuần (SPEC-013): chọn cơ sở cấp nước hoạt động / gắn nhãn trạng thái.
 * Không dùng document/window/supabaseClient/fetch: chạy được bằng Node (test/csccn_core_test.js). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CsccnCore = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Nhãn theo operational_status: một chỗ duy nhất (INV-03); lý do chi tiết nằm ở capacity_note, không hard-code tên đơn vị.
  const LABELS = { standby: 'Dự phòng', merged_pipeline: 'Đã sáp nhập (đường ống)' };
  const norm = (s) => (s === null || s === undefined ? '' : String(s).trim().toLowerCase());

  /** Thiếu cột/null => hoạt động (tương thích DB chưa áp SPEC-012). Chỉ false rõ ràng mới là không hoạt động. */
  function isActive(u) { return !!u && u.is_active !== false; }
  /** '' nếu hoạt động; ngược lại nhãn theo operational_status (giá trị lạ => 'Không hoạt động'). */
  function statusLabel(u) {
    if (!u || isActive(u)) return '';
    return LABELS[u.operational_status] || 'Không hoạt động';
  }
  function statusNote(u) { return u && u.capacity_note ? String(u.capacity_note) : ''; }
  const isNoiKiem = (u) => !!u && norm(u.mode) === 'noikiem';

  /** Danh mục hiện hành: nội kiểm đang hoạt động. */
  function catalogUnits(units) { return (units || []).filter((u) => isNoiKiem(u) && isActive(u)); }
  /** Mọi cơ sở nội kiểm (kể cả không hoạt động): dùng để đếm đơn vị đã kiểm tra, giữ mẫu lịch sử. */
  function checkedPool(units) { return (units || []).filter(isNoiKiem); }

  /**
   * Hàng của bảng tiến độ nộp mẫu: cơ sở hoạt động + cơ sở không hoạt động CÓ mẫu trong kỳ. Giữ thứ tự đầu vào.
   * counts: { maphuong: số mẫu }. Cơ sở hoạt động giữ cách khớp cũ của bảng; cơ sở không hoạt động khớp không phân biệt hoa/thường
   * (mã nhập từ Excel có thể khác hoa/thường) để không ẩn nhầm mẫu lịch sử. `count` chỉ dùng cho hàng không hoạt động.
   * @returns {Array<{unit, active:boolean, badge:string, note:string, count:number}>}
   */
  function unitsForProgress(units, counts) {
    const low = {};
    Object.keys(counts || {}).forEach((k) => { const n = norm(k); low[n] = (low[n] || 0) + (Number(counts[k]) || 0); });
    const out = [];
    (units || []).forEach((u) => {
      if (!u) return;
      const active = isActive(u), count = active ? 0 : low[norm(u.maphuong)] || 0;
      if (!active && !(count > 0)) return;
      out.push({ unit: u, active: active, badge: statusLabel(u), note: statusNote(u), count: count });
    });
    return out;
  }

  return { isActive, statusLabel, statusNote, catalogUnits, checkedPool, unitsForProgress, LABELS };
});

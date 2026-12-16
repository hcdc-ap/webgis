// SPEC-013: lõi csccn-core.js (không cần DB).
const assert = require('assert');
const C = require('../csccn-core.js');
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; console.log('  ok  ' + name); } catch (e) { fail++; console.log('  LỖI ' + name + '\n      ' + e.message); } };

// 89 nội kiểm (2 không hoạt động) + 170 ngoại kiểm — dữ liệu tổng hợp
const units = [];
for (let i = 0; i < 87; i++) units.push({ maphuong: 'nk' + i, mode: 'noikiem', is_active: true, operational_status: 'active', capacity: 1000 });
units.push({ maphuong: 'tqt2', mode: 'noikiem', is_active: false, operational_status: 'standby', capacity: 2900, capacity_note: 'dự phòng <b>x</b>' });
units.push({ maphuong: 'thuanan', mode: 'noikiem', is_active: false, operational_status: 'merged_pipeline', capacity: 69610, capacity_note: 'đã tính trong cơ sở khác' });
for (let i = 0; i < 170; i++) units.push({ maphuong: 'nkk' + i, mode: 'ngoaikiem', is_active: true });

t('isActive: thiếu cột/null/true => hoạt động; chỉ false => không', () => {
  assert.strictEqual(C.isActive({}), true); assert.strictEqual(C.isActive({ is_active: null }), true);
  assert.strictEqual(C.isActive({ is_active: true }), true); assert.strictEqual(C.isActive({ is_active: false }), false);
  assert.strictEqual(C.isActive(null), false);
});
t('statusLabel: 2 nhãn chuẩn, giá trị lạ, hoạt động => rỗng', () => {
  assert.strictEqual(C.statusLabel({ is_active: false, operational_status: 'standby' }), 'Dự phòng');
  assert.strictEqual(C.statusLabel({ is_active: false, operational_status: 'merged_pipeline' }), 'Đã sáp nhập (đường ống)');
  assert.strictEqual(C.statusLabel({ is_active: false, operational_status: 'abc' }), 'Không hoạt động');
  assert.strictEqual(C.statusLabel({ is_active: false }), 'Không hoạt động');
  assert.strictEqual(C.statusLabel({ is_active: true, operational_status: 'active' }), '');
  assert.strictEqual(C.statusLabel(null), '');
});
t('nhãn không hard-code tên đơn vị cụ thể', () => {
  assert.ok(!/Dĩ An|Thuận An|Tân Quý/i.test(JSON.stringify(C.LABELS)));
});
t('catalogUnits = 87; checkedPool = 89; ngoại kiểm không lẫn vào', () => {
  assert.strictEqual(C.catalogUnits(units).length, 87);
  assert.strictEqual(C.checkedPool(units).length, 89);
  assert.ok(C.catalogUnits(units).every((u) => u.mode === 'noikiem'));
});
t('unitsForProgress: bỏ cơ sở loại không có mẫu; giữ cơ sở loại có mẫu, đúng nhãn và ghi chú', () => {
  const nk = C.checkedPool(units);
  let r = C.unitsForProgress(nk, {});
  assert.strictEqual(r.length, 87);
  r = C.unitsForProgress(nk, { thuanan: 58, nk0: 3 });
  assert.strictEqual(r.length, 88);
  const ta = r.find((x) => x.unit.maphuong === 'thuanan');
  assert.strictEqual(ta.active, false); assert.strictEqual(ta.badge, 'Đã sáp nhập (đường ống)'); assert.ok(ta.note.includes('đã tính'));
  assert.strictEqual(r.find((x) => x.unit.maphuong === 'nk0').badge, '');
});
t('unitsForProgress: giữ thứ tự đầu vào, không đổi mảng gốc, đầu vào xấu không ném lỗi', () => {
  const nk = C.checkedPool(units), copy = nk.slice();
  const r = C.unitsForProgress(nk, { tqt2: 1 });
  assert.deepStrictEqual(r.map((x) => x.unit.maphuong), nk.filter((u) => u.is_active || u.maphuong === 'tqt2').map((u) => u.maphuong));
  assert.deepStrictEqual(nk, copy);
  assert.deepStrictEqual(C.unitsForProgress(null, null), []);
  assert.deepStrictEqual(C.catalogUnits(undefined), []);
});
t('tổng công suất danh mục = 87 x 1000 (không cộng 72.510 của 2 cơ sở loại)', () => {
  assert.strictEqual(C.catalogUnits(units).reduce((s, u) => s + u.capacity, 0), 87000);
});
t('unitsForProgress: mã mẫu khác hoa/thường vẫn khớp cơ sở không hoạt động và cộng đúng số mẫu', () => {
  const r = C.unitsForProgress(C.checkedPool(units), { THUANAN: 50, thuanan: 8 });
  const ta = r.find((x) => x.unit.maphuong === 'thuanan');
  assert.ok(ta); assert.strictEqual(ta.count, 58);
});
console.log(`csccn_core_test: ${pass} đạt, ${fail} lỗi`);
process.exit(fail ? 1 : 0);

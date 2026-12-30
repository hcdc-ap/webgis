// SPEC-025 (5.1): ahp.js thật với DOM/Supabase giả. Phiếu cũ phải khôi phục theo MÃ tiêu chí, không theo vị trí.
const fs = require('fs'), vm = require('vm'), assert = require('assert'), AHPCore = require('../ahp-core.js');
const tc = (ds) => ds.map((m, i) => ({ ma_tieu_chi: m, ten_tieu_chi: m, nhom: m.slice(0, 2), thu_tu: i }));
const phieu = (key, ma, matrix) => ({ ma_tran_key: key, items: ma.map((m) => ({ ma_tieu_chi: m })), matrix });
const M = [[1, 5, 7], [1 / 5, 1, 3], [1 / 7, 1 / 3, 1]];
async function mo(criteria, submissions) {
  const els = {}, el = (id) => (els[id] = els[id] || { style: {}, value: '', innerHTML: '', disabled: true, appendChild() {} }), gui = [];
  const g = { console, URLSearchParams, AHPCore, window: { location: { hostname: 'x', origin: '', hash: '#expert=CG01&k=t', search: '' } }, Swal: { fire: async () => ({}) },
    document: { getElementById: el, createElement: () => ({ style: {} }), addEventListener() {} },
    supabase: { createClient: () => ({ rpc: async (f, a) => (f === 'ahp_context' ? { data: { criteria: tc(criteria), submissions } } : (gui.push(a), { error: null })) }) } };
  vm.createContext(g); vm.runInContext(fs.readFileSync(__dirname + '/../ahp.js', 'utf8') + ';this.mo=initAhpPage;this.nop=submitAhpAll', g); await g.mo();
  return { o: (k, i, j) => el(`sel-${k}-${i}-${j}`).value, khoa: () => el('btn-ahp-submit').disabled, bao: (k) => el('cr-box-' + k).innerHTML, nop: g.nop, gui };
}
(async () => {
  const cu = phieu('KN', ['KN01', 'KN02', 'KN03'], M);
  let p = await mo(['KN01', 'KN02', 'KN03'], [cu]); // giữ nguyên bộ: điền lại đủ
  assert.deepStrictEqual([p.o('KN', 0, 1), p.o('KN', 0, 2), p.o('KN', 1, 2)], ['5', '7', '3']); assert.strictEqual(p.khoa(), false);
  p = await mo(['KN01', 'KN03', 'KN05'], [cu]); // đổi bộ: để trống, không cho gửi
  assert.deepStrictEqual([p.o('KN', 0, 1), p.o('KN', 0, 2), p.o('KN', 1, 2)], ['', '', '']); assert.strictEqual(p.khoa(), true); assert.match(p.bao('KN'), /Bộ tiêu chí đã thay đổi/);
  p = await mo(['KN01', 'KN02'], [cu]); assert.strictEqual(p.o('KN', 0, 1), ''); assert.strictEqual(p.khoa(), true); // bớt tiêu chí
  p = await mo(['KN03', 'KN01', 'KN02'], [cu]); // cùng bộ, khác thứ tự: theo mã
  assert.deepStrictEqual([p.o('KN', 0, 1), p.o('KN', 0, 2), p.o('KN', 1, 2)], ['-7', '-3', '5']); assert.strictEqual(p.khoa(), false);
  await p.nop(); assert.strictEqual(Math.round(p.gui[0].p_rows[0].matrix[1][0]), 7); assert.strictEqual(p.gui[0].p_rows[0].items[1].ma_tieu_chi, 'KN01');
  // ma trận nhóm cũng theo mã; phiếu của nhóm không còn thì bỏ qua
  p = await mo(['KN01', 'HQ01'], [phieu('GROUP', ['KN', 'HQ'], [[1, 3], [1 / 3, 1]]), phieu('DBP', ['a', 'b'], [[1, 1], [1, 1]])]);
  const nhom = AHPCore.buildAhpHierarchy(tc(['KN01', 'HQ01'])).groups; assert.strictEqual(p.o('GROUP', 0, 1), nhom[0] === 'KN' ? '3' : '-3');
  console.log('✅ ahp_ui_smoke: tất cả đạt');
})().catch((e) => { console.error(e); process.exit(1); });

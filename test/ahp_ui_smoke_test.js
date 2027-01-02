// SPEC-025 (5.1), SPEC-036 (5.2): ahp.js thật với DOM/Supabase giả. Khôi phục theo MÃ tiêu chí; nộp tối đa 2 lần; không hiện trọng số, chỉ hiện CR sau lần 1.
const fs = require('fs'), vm = require('vm'), assert = require('assert'), AHPCore = require('../ahp-core.js');
const tc = (ds) => ds.map((m, i) => ({ ma_tieu_chi: m, ten_tieu_chi: 'Tên ' + m, nhom: m.slice(0, 2), thu_tu: i }));
const phieu = (key, ma, matrix, lan_nop = 1) => ({ ma_tran_key: key, items: ma.map((m) => ({ ma_tieu_chi: m })), matrix, lan_nop, cr: AHPCore.computeWeights(matrix).cr });
const M = [[1, 5, 7], [1 / 5, 1, 3], [1 / 7, 1 / 3, 1]], XAU = [[1, 9, 1 / 9], [1 / 9, 1, 9], [9, 1 / 9, 1]], BA = ['KN01', 'KN02', 'KN03'];
async function mo(criteria, submissions = [], loiMo = null) {
  const els = {}, el = (id) => (els[id] = els[id] || { style: {}, value: '', innerHTML: '', disabled: false, appendChild() {} }), gui = [], hoi = [], loi = { m: null }, khiGui = {}; let dongY = true;
  const g = { console: { log() {}, error() {} }, URLSearchParams, AHPCore, window: { location: { hostname: 'x', origin: '', hash: '#expert=CG01&k=t', search: '' } }, Swal: { fire: async (o) => { hoi.push(o); return { isConfirmed: dongY }; } },
    document: { getElementById: el, createElement: () => ({ style: {} }), addEventListener() {} },
    supabase: { createClient: () => ({ rpc: async (f, a) => (f === 'ahp_context' ? loiMo ? { error: { message: loiMo } } : { data: { criteria: tc(criteria), submissions } } : (gui.push(a), khiGui.f && khiGui.f(), { error: loi.m && { message: loi.m } })) }) } };
  vm.createContext(g); vm.runInContext(fs.readFileSync(__dirname + '/../ahp.js', 'utf8') + ';this.mo=initAhpPage;this.nop=submitAhpAll;this.chon=onPairChange', g); await g.mo();
  return { o: (k, i, j) => el(`sel-${k}-${i}-${j}`).value, oKhoa: (k, i, j) => el(`sel-${k}-${i}-${j}`).disabled, khoa: () => el('btn-ahp-submit').disabled, nut: () => el('btn-ahp-submit').innerHTML, tt: () => el('ahp-overall-status').innerHTML,
    bao2: () => el('ahp-error-box').innerHTML, bao: (k) => el('cr-box-' + k).innerHTML, tatCa: () => Object.values(els).map((e) => e.innerHTML).join('\n'), nop: g.nop, chon: g.chon, gui, hoi, loi, khiGui, tuChoi: (v) => { dongY = !v; } };
}
(async () => {
  // khôi phục phiếu đã nộp, đạt CR: điền lại theo mã và đóng
  let p = await mo(BA, [phieu('KN', BA, M)]);
  assert.deepStrictEqual([p.o('KN', 0, 1), p.o('KN', 0, 2), p.o('KN', 1, 2)], ['5', '7', '3']); assert.ok(p.khoa() && p.oKhoa('KN', 0, 1)); assert.match(p.tt(), /đã hoàn thành/);
  p = await mo(['KN01', 'KN03', 'KN05'], [phieu('KN', BA, M)]); // đổi bộ: để trống, không cho gửi
  assert.deepStrictEqual([p.o('KN', 0, 1), p.o('KN', 0, 2), p.o('KN', 1, 2)], ['', '', '']); assert.strictEqual(p.khoa(), true); assert.match(p.bao('KN'), /Bộ tiêu chí đã thay đổi/);
  p = await mo(['KN01', 'KN02'], [phieu('KN', BA, M)]); assert.strictEqual(p.o('KN', 0, 1), ''); assert.strictEqual(p.khoa(), true); // bớt tiêu chí
  p = await mo(['KN03', 'KN01', 'KN02'], [phieu('KN', BA, XAU)]); // cùng bộ, khác thứ tự: theo mã; CR cao nên còn được xem lại
  assert.deepStrictEqual([p.o('KN', 0, 1), p.o('KN', 0, 2), p.o('KN', 1, 2)], ['9', '-9', '9']); assert.strictEqual(p.khoa(), false); assert.match(p.nut(), /BẢN XEM LẠI/);
  await p.nop(); assert.strictEqual(Math.round(p.gui[0].p_rows[0].matrix[0][1]), 9); assert.strictEqual(p.gui[0].p_rows[0].items[1].ma_tieu_chi, 'KN01');
  // ma trận nhóm cũng theo mã; phiếu của nhóm không còn thì bỏ qua
  p = await mo(['KN01', 'HQ01'], [phieu('GROUP', ['KN', 'HQ'], [[1, 3], [1 / 3, 1]]), phieu('DBP', ['a', 'b'], [[1, 1], [1, 1]])]);
  const nhom = AHPCore.buildAhpHierarchy(tc(['KN01', 'HQ01'])).groups; assert.strictEqual(p.o('GROUP', 0, 1), nhom[0] === 'KN' ? '3' : '-3');

  // lần 1: đang điền thì không thấy CR; CR cao vẫn gửi được, gửi xong mới báo CR và cặp mâu thuẫn
  p = await mo([...BA, 'HQ01', 'HQ02']); const dien = (k, v) => Object.entries(v).forEach(([c, x]) => p.chon(k, ...c.split('-').map(Number), x));
  dien('GROUP', { '0-1': 3 }); dien('HQ', { '0-1': 2 }); assert.strictEqual(p.khoa(), true); dien('KN', { '0-1': 9, '0-2': -9 }); assert.match(p.bao('KN'), /2\/3 cặp/); dien('KN', { '1-2': 9 });
  assert.strictEqual(p.khoa(), false, 'CR cao vẫn gửi được lần 1'); assert.ok(!/CR|λ|Trọng số/i.test(p.tatCa()), 'chưa nộp thì không lộ CR, trọng số');
  p.tuChoi(true); await p.nop(); assert.strictEqual(p.gui.length, 0, 'chưa xác nhận thì không gửi'); p.tuChoi(false);
  let khoaLuc = null; p.khiGui.f = () => { khoaLuc = p.khoa() && ['GROUP', 'HQ', 'KN'].every((k) => p.oKhoa(k, 0, 1)); };
  p.loi.m = 'mất mạng'; await p.nop(); assert.ok(khoaLuc, 'đang gửi thì khóa ô'); assert.ok(!p.khoa() && !p.oKhoa('KN', 0, 1) && !/mâu thuẫn/.test(p.bao('KN')), 'lỗi gửi thì giữ nguyên lần 1'); p.loi.m = null; p.gui.length = 0;
  await p.nop(); assert.deepStrictEqual([...p.gui[0].p_rows].map((r) => r.ma_tran_key).sort(), ['GROUP', 'HQ', 'KN']);
  assert.match(p.bao('KN'), /CR = \d+,\d{4}/); assert.match(p.bao('KN'), /Cặp lệch nhiều nhất.*<b>Tên KN0\d<\/b> và <b>Tên KN0\d<\/b>/s); assert.ok(p.oKhoa('GROUP', 0, 1) && p.oKhoa('HQ', 0, 1) && !p.oKhoa('KN', 0, 1)); assert.ok(!p.khoa());
  // lần 2: chỉ gửi phần mâu thuẫn, xong là đóng dù CR thế nào
  dien('KN', { '0-1': 8 }); assert.match(p.bao('KN'), /mâu thuẫn/, 'đang xem lại thì giữ lời nhắc'); await p.nop(); assert.deepStrictEqual([...p.gui[1].p_rows].map((r) => r.ma_tran_key + r.lan_nop), ['KN2']); assert.strictEqual(p.gui[0].p_rows[0].lan_nop, 1); assert.ok(p.khoa() && p.oKhoa('KN', 0, 1)); assert.match(p.tt(), /đã hoàn thành/);
  assert.ok(!/Trọng số|λ/i.test(p.tatCa()) && !p.hoi.some((h) => /Trọng số/i.test(h.title + h.text)), 'không bao giờ hiện trọng số');
  // mở lại đường dẫn sau lần 2: lấy lần cuối và đóng
  p = await mo(BA, [phieu('KN', BA, M, 2), phieu('KN', BA, XAU)]); assert.strictEqual(p.o('KN', 0, 2), '7'); assert.ok(p.khoa());
  p = await mo(BA, [phieu('KN', BA, XAU), phieu('KN', BA, XAU, 2)]); assert.ok(p.khoa() && p.oKhoa('KN', 0, 1), 'hết lượt dù CR còn cao');
  for (const [m, can] of [['Bước so sánh cặp chưa mở: x', /chưa mở/], ['Bước so sánh cặp dành cho chuyên gia đã trả lời đủ hai vòng Delphi', /đủ hai vòng/], ['Liên kết không hợp lệ', /Liên kết không hợp lệ/]]) { p = await mo(BA, [], m); assert.match(p.bao2(), can); assert.ok(p.khoa()); }
  console.log('✅ ahp_ui_smoke: tất cả đạt');
})().catch((e) => { console.error(e); process.exit(1); });

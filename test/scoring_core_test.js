// SPEC-018 đợt 2: chấm bộ dữ liệu theo đề cương (mục 2.5.1, 2.5.2, Phụ lục 8). Không cần DB.
const assert = require('assert'), S = require('../scoring-core.js');
const gan = (a, b, m) => assert.ok(Math.abs(a - b) < 1e-9, (m || '') + ' ' + a + ' != ' + b);
const W = [['KN01', 0.3], ['KN02', 0.2], ['HQ01', 0.3], ['DBP01', 0.2]].map(([ma_tieu_chi, w_toan_cuc]) => ({ ma_tieu_chi, w_toan_cuc: String(w_toan_cuc) }));
const P = (diem_id, vi_tri_mang, ap_luc_yeu, mat_do_dan_cu, vung_mu, uoc_luong) => ({ diem_id, vi_tri_mang, ap_luc_yeu, mat_do_dan_cu, vung_mu, uoc_luong: uoc_luong || [] });
const pts = [P('a', 'Cuối', true, 300, false), P('b', 'Giữa', false, 100, true), P('c', 'Đầu', null, 200, false), P('d', 'Cuối', true, null, true), P('e', null, null, 100, true)];

// tính tay
let k = S.chamBoDuLieu(pts, W, []), d = Object.fromEntries(k.diem.map((x) => [x.diem_id, x]));
gan(d.a.r, 0.8); gan(d.a.r_nc, 1); gan(d.b.r, 0.35); gan(d.b.r_nc, 0.15 / 0.8);
gan(d.c.r, 0.15 / 0.8); gan(d.c.do_phu_r, 0.8); gan(d.c.r_nc, 0.25);
gan(d.d.r, 1); gan(d.d.do_phu_nc, 0.625); gan(d.d.r_nc, 1);
gan(d.e.do_phu_r, 0.5); gan(d.e.r, 0.4); assert.strictEqual(d.e.r_nc, null, 'du 50% o R nhung thieu o R_NC');
assert.deepStrictEqual([d.d.xep_hang, d.a.xep_hang, d.e.xep_hang, d.b.xep_hang, d.c.xep_hang], [1, 2, 3, 4, 5]);
// bắt buộc: chốt lại theo 70%; thiếu bắt buộc thì không chấm, xét riêng cho R và R_NC
k = S.chamBoDuLieu(pts, W, ['KN01', 'KN02', 'DBP01']); d = Object.fromEntries(k.diem.map((x) => [x.diem_id, x]));
assert.deepStrictEqual(k.bat_buoc, ['KN01', 'DBP01'], 'KN02 co 3/5 du lieu phai chuyen TC'); assert.strictEqual(d.e.r, null); assert.ok(d.c.r !== null);
k = S.chamBoDuLieu(pts.map((p) => p.diem_id === 'a' ? { ...p, vung_mu: null } : p), W, ['DBP01']); d = Object.fromEntries(k.diem.map((x) => [x.diem_id, x]));
assert.strictEqual(d.a.r, null, 'thieu BP01 bat buoc'); gan(d.a.r_nc, 1, 'R_NC khong xet BP01');
const muoi = Array.from({ length: 10 }, (_, i) => P('m' + i, i < 7 ? 'Đầu' : null, true, i, true)); assert.ok(S.chamBoDuLieu(muoi, W, ['KN01']).bat_buoc.includes('KN01'), 'dung 70% van la BB');
// ước lượng coi là thiếu; độ nhạy mới dùng
k = S.chamBoDuLieu([P('a', 'Cuối', true, 1, true, ['KN01']), ...pts.slice(1)], W, []); assert.strictEqual(k.tieu_chi[0].n, 3);
assert.strictEqual(S.chamBoDuLieu([P('a', 'Cuối', true, 1, true, ['KN01']), ...pts.slice(1)], W, [], { giuUocLuong: true }).tieu_chi[0].n, 4);
// max = min -> 0; phân vị; giá trị ngoài khoảng bị kẹp; trọng số bằng nhau
gan(S.chamBoDuLieu([P('x', 'Đầu', false, 5, false), P('y', 'Đầu', false, 5, false)], W, []).diem[0].r, 0);
gan(S.normalizeValue('HQ01', 999, { HQ01: { min: 0, max: 10 } }), 1); gan(S.normalizeValue('HQ01', -9, { HQ01: { min: 0, max: 10 } }), 0);
const tr = Array.from({ length: 101 }, (_, i) => ({ mat_do_dan_cu: i })); assert.deepStrictEqual(S.computeNormalizationParams(tr, ['HQ01'], [0.05, 0.95]).HQ01, { min: 5, max: 95, n: 101 });
{ const b = S.chamBoDuLieu(pts, W, [], { trongSoBang: true }); gan(b.diem[0].r, 0.75); gan(b.trong_so.KN01, 0.25); assert.deepStrictEqual([b.chuan_hoa.HQ01.max, b.chuan_hoa_p5_p95.HQ01.max], [300, 285]); }
// kết cục không được đi vào phép chấm
const goc = JSON.stringify(S.chamBoDuLieu(pts, W, ['KN01'])); assert.strictEqual(JSON.stringify(S.chamBoDuLieu(pts.map((p, i) => ({ ...p, khong_dat: i % 2 })), W, ['KN01'])), goc);
// xáo trộn đầu vào: cùng kết quả
const xao = S.chamBoDuLieu([...pts].reverse(), W, ['KN01']); assert.deepStrictEqual(xao.diem.map((x) => [x.diem_id, x.r, x.xep_hang, x.nhom_nc]).sort(), JSON.parse(goc).diem.map((x) => [x.diem_id, x.r, x.xep_hang, x.nhom_nc]).sort());
assert.throws(() => S.chamBoDuLieu(pts, [{ ma_tieu_chi: 'ZZ9', w_toan_cuc: 1 }], []), /ZZ9/);
{ const m = ['KN02', 'KN05', 'KN06', 'KN07', 'KN10', 'KN11', 'HQ02']; let hat2 = 3; const r2 = () => (hat2 = (hat2 * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 3000; i++) { const w = m.map((c) => ({ ma_tieu_chi: c, w_toan_cuc: r2() })), p = { ap_luc_yeu: true, diem_bat_loi: true, qua_be_chua: true, nguon_gieng: true, co_khieu_nai: true, moi_dau_noi: true, gan_co_so_nhay_cam: true }; assert.ok(S.computeRiskScoreForPoint(p, w, {}).R <= 1, 'R vuot 1'); } }
// Jenks đối chiếu vét cạn
const ssd = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return a.reduce((x, y) => x + (y - m) ** 2, 0); };
const chia = (v, br) => [v.filter((x) => x <= br[0]), v.filter((x) => x > br[0] && x <= br[1]), v.filter((x) => x > br[1])].reduce((s, g) => s + ssd(g), 0);
let hat = 7; const rnd = () => (hat = (hat * 16807) % 2147483647) / 2147483647;
for (let l = 0; l < 200; l++) {
  const v = Array.from({ length: 6 + l % 14 }, () => Math.round(rnd() * (l % 2 ? 12 : 1000)) / (l % 2 ? 12 : 1000)), u = [...new Set(v)].sort((a, b) => a - b), br = S.jenksBreaks(v, 3);
  if (u.length < 3) { assert.strictEqual(br, null); continue; }
  let min = Infinity; for (let i = 0; i < u.length - 2; i++) for (let j = i + 1; j < u.length - 1; j++) min = Math.min(min, chia(v, [u[i], u[j]]));
  assert.ok(chia(v, br) <= min + 1e-9, 'jenks chua toi uu'); assert.ok(['Thấp', 'Trung bình', 'Cao'].every((g) => v.some((x) => S.nhom3(x, br) === g)));
}
assert.strictEqual(S.jenksBreaks([1, 1, 2], 3), null); assert.strictEqual(S.nhom3(null, [0, 1]), null);
const lon = Array.from({ length: 462 }, rnd), t0 = Date.now(); S.jenksBreaks(lon, 3); assert.ok(Date.now() - t0 < 2000);
// Spearman và cặp chồng lấn (chỉ trong cùng nhóm)
gan(S.spearman([1, 2, 3, 4], [10, 20, 30, 40]), 1); gan(S.spearman([1, 2, 3], [3, 2, 1]), -1); gan(S.spearman([1, 2, 2, 3], [1, 2, 3, 4]), 0.9486832980505138); assert.strictEqual(S.spearman([1, 1], [1, 2]), null);
const cl = S.capChongLan([1, 2, 3, 4].map((i) => ({ water_age_gio: i, tuoi_ong_nam: i * i, mat_do_dan_cu: i })), ['KN03', 'KN04', 'HQ01']); assert.deepStrictEqual(cl.map((x) => [x.a, x.b, x.n]), [['KN03', 'KN04', 4]]);
assert.deepStrictEqual(['KN08', 'HQ01', 'DBP02'].map(S.maHienThi), ['XR08', 'HQ01', 'BP02']);
console.log('✅ scoring_core: tất cả đạt');

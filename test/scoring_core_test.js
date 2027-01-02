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
const muoi = Array.from({ length: 10 }, (_, i) => P('m' + i, i < 7 ? (i ? 'Đầu' : 'Cuối') : null, true, i, true)); assert.ok(S.chamBoDuLieu(muoi, W, ['KN01']).bat_buoc.includes('KN01'), 'dung 70% van la BB');
// ước lượng coi là thiếu; độ nhạy mới dùng
k = S.chamBoDuLieu([P('a', 'Cuối', true, 1, true, ['KN01']), ...pts.slice(1)], W, []); assert.strictEqual(k.tieu_chi[0].n, 3);
assert.strictEqual(S.chamBoDuLieu([P('a', 'Cuối', true, 1, true, ['KN01']), ...pts.slice(1)], W, [], { giuUocLuong: true }).tieu_chi[0].n, 4);
// max = min -> 0; phân vị; giá trị ngoài khoảng bị kẹp; trọng số bằng nhau
gan(S.normalizeValue('HQ01', 5, { HQ01: { min: 5, max: 5 } }), 0);
assert.strictEqual(S.chamBoDuLieu([P('x', 'Đầu', false, 5, false), P('y', 'Đầu', false, 5, false)], W, []).diem[0].r, null, 'moi tieu chi cung gia tri thi khong cham duoc');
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
// SPEC-018 mục 4.8: không có dữ liệu mặn ở điểm nào thì XR08 vẫn có đủ 0 và 1; có ở một phần điểm thì giữ quy tắc "hoặc"
{
  const S = require('../scoring-core.js'), W = [{ ma_tieu_chi: 'KN08', w_toan_cuc: 0.5 }, { ma_tieu_chi: 'HQ02', w_toan_cuc: 0.3 }, { ma_tieu_chi: 'HQ01', w_toan_cuc: 0.2 }];
  const P = Array.from({ length: 12 }, (_, i) => ({ diem_id: 'D' + i, gan_o_nhiem: i < 11 ? i % 2 === 0 : null, xam_nhap_man: null, kc_o_nhiem_m: i < 11 ? (i % 2 ? 600 + 100 * i : 100 * (i % 5)) : null, gan_co_so_nhay_cam: i % 3 === 0, kc_nhay_cam_m: i % 3 ? 400 : 100, mat_do_dan_cu: i * 10, uoc_luong: [] }));
  const k = S.chamBoDuLieu(P, W, ['KN08']), t = k.tieu_chi.find((x) => x.ma === 'KN08');
  assert.strictEqual(t.n, 11, 'diem khong gan nguon o nhiem phai co du lieu (0), khong phai trong'); assert.strictEqual(k.xr08_khong_xet_man, true);
  assert.ok(Math.abs(k.diem[1].r - 0.2 * 10 / 110) < 1e-12 && k.diem[11].r === null && P[1].xam_nhap_man === null, 'khong ghi vao du lieu goc');
  const Q = P.map((p, i) => ({ ...p, xam_nhap_man: i === 1 ? true : i === 3 ? false : null })), q = S.chamBoDuLieu(Q, W, []);
  assert.strictEqual(q.xr08_khong_xet_man, false); assert.strictEqual(q.tieu_chi.find((x) => x.ma === 'KN08').n, 8, '6 diem gan nguon, 1 diem man, 1 diem biet ca hai');
  assert.strictEqual(S.chamBoDuLieu(P, W.slice(1), []).xr08_khong_xet_man, false, 'khong giu XR08 thi khong can ghi chu');
  const d = S.phuongAnDoNhay(P, { trong_so: k.trong_so, tieu_chi: k.tieu_chi }), m = Object.fromEntries(d.phuong_an.map((x) => [x.ma, x]));
  assert.deepStrictEqual(d.goc.diem, S.chamBoDuLieu(P, W.slice().sort((a, b) => (a.ma_tieu_chi < b.ma_tieu_chi ? -1 : 1)), ['KN08']).diem, 'phuong an goc phai trung ban khoa');
  assert.strictEqual(d.phuong_an.filter((x) => x.loai === 'trong_so').length, 12); assert.ok(d.phuong_an.every((x) => x.ly_do || x.r_nc.length === 12));
  assert.ok(m.xr08_250.r_nc[4] < d.goc.diem[4].r_nc && m.xr08_1000.r_nc[1] > d.goc.diem[1].r_nc && m.xr08_1000.r_nc[11] === null, 'ban kinh nho thi it diem gan hon, lon thi nhieu hon, trong van trong');
  assert.ok(m.hq02_500.r_nc[1] > d.goc.diem[1].r_nc && m.hq02_200.r_nc[1] === d.goc.diem[1].r_nc); assert.deepStrictEqual(m.kn.r_nc.slice(0, 2), [1, 0]);
  { const d = (ma, m, c, la = 10.7) => ({ 'Mã điểm': ma, 'Vĩ độ': la, 'Kinh độ': '106,7', 'Mức định vị': m, 'Căn cứ': c });
    const r = S.docDinhVi([d('A', 1, 'GPS tại vòi'), d('B', ' mức 2 ', 'Đúng đường và phường'), d('C', null, null), {}, d('D', 4, 'GPS tại vòi'), d('E', 1, null), d('F', null, 'có căn cứ'), d('G', 3, 'Tâm phường', null)]);
    assert.deepStrictEqual(r.dong, [{ diem_id: 'A', lat: 10.7, lng: 106.7, muc: 1, muc_cu: null, can_cu: 'GPS tại vòi' }, { diem_id: 'B', lat: 10.7, lng: 106.7, muc: 2, muc_cu: null, can_cu: 'Đúng đường và phường' }]); assert.strictEqual(r.trong, 2, 'co ghi chu ma chua xep thi bo qua'); assert.deepStrictEqual(r.loi.map((x) => x.slice(0, 10)), ['dòng 6 (D)', 'dòng 7 (E)', 'dòng 9 (G)']);
    { const k = { ...d('A', 2, 'Theo bản đồ'), 'Mức lúc tải tệp': 2, 'Căn cứ lúc tải tệp': 'Theo bản đồ' }, x = S.docDinhVi([k, { ...k, 'Mã điểm': 'B', 'Căn cứ': 'Nhóm đã xem' }]); assert.deepStrictEqual([x.dong.map((o) => o.diem_id), x.trong], [['B'], 1], 'dong khong sua thi khong gui'); }
    assert.match(S.docDinhVi([d('A', 1, 'GPS tại vòi'), d('A', null, null)]).loi[0], /lặp lại/); }
  { const X = (a, b) => [{ diem_id: 'a', gan_co_so_nhay_cam: true, mat_do_dan_cu: 0, uoc_luong: [] }, { diem_id: 'b', gan_co_so_nhay_cam: false, mat_do_dan_cu: 9, uoc_luong: [] }], z = Object.fromEntries(S.phuongAnDoNhay(X(), { trong_so: { HQ01: 0.5, HQ02: 0.5 }, tieu_chi: [] }).phuong_an.map((x) => [x.ma, x]));
    assert.ok(Math.abs(z['w_HQ02_0.2'].r_nc[0] - 0.6) < 1e-12 && Math.abs(z['w_HQ02_0.2'].r_nc[1] - 0.4) < 1e-12, 'tang 20% la 0,5 thanh 0,6'); }
  // 462 điểm chỉ có tiêu chí Có/Không: điểm bằng nhau phải trùng hẳn, không lệch nhau ở chữ số thứ 16
  { let a = 7; const r = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }, th = (v) => (r() < 0.1 ? null : v), w = { KN01: 0.17, KN02: 0.13, KN06: 0.19, KN08: 0.11, KN10: 0.07, HQ02: 0.23, DBP01: 0.1 };
    const p = Array.from({ length: 462 }, (_, i) => ({ diem_id: 'G' + i, ma_xa: '70100001', loai_mau: 'HGD', muc_dinh_vi: 1, uoc_luong: [], vi_tri_mang: ['Đầu', 'Giữa', 'Cuối'][i % 3], ap_luc_yeu: r() < 0.3, qua_be_chua: th(r() < 0.3), gan_o_nhiem: th(r() < 0.3), co_khieu_nai: th(r() < 0.3), gan_co_so_nhay_cam: r() < 0.3, vung_mu: r() < 0.3 }));
    const k = S.chamBoDuLieu(p, Object.entries(w).map(([ma_tieu_chi, w_toan_cuc]) => ({ ma_tieu_chi, w_toan_cuc })), ['KN01']);
    ['r', 'r_nc'].forEach((c) => { const v = k.diem.map((d) => d[c]).sort((x, y) => x - y); assert.ok(v.every((x, i) => !i || x === v[i - 1] || x - v[i - 1] > 1e-13), c + ': điểm bằng nhau bị tách hạng'); }); }
  // ổn định theo nhóm: một nhóm gồm mọi điểm thì trùng hệ số chung; nhóm dưới 3 điểm không có hệ số; đổi thứ tự trong nhóm phải thấy
  { const g = [1, 2, 3, 4, 5].map((r) => ({ r })), p = g.map((_, i) => ({ diem_id: i, kv: i < 3 ? 'A' : 'B' })), a = (muc, r) => ({ loai: 'trong_so', muc, r }), pa = [a(10, [1, 2, 3, 4, 5]), a(20, [1, 2, 3, 5, 4]), a(20, [2, 1, 3, 4, 5]), { loai: 'do_nhay' }];
    assert.deepStrictEqual(S.onDinhTheo(p, g, pa, (x) => x.kv), [{ ten: 'A', n: 3, spearman_10: 1, spearman_20: 0.5 }, { ten: 'B', n: 2, spearman_10: null, spearman_20: null }]); }
  const gh = m['w_HQ01_0.1'].giu_hang; assert.ok(gh.spearman > 0.9 && gh.giu_top20 > 0 && gh.giu_top20 <= 1);
  const e = S.phuongAnDoNhay(P.map((p) => ({ ...p, kc_nhay_cam_m: null })), { trong_so: { HQ02: 0.6, HQ01: 0.4 }, tieu_chi: [] }).phuong_an.filter((x) => x.ly_do).map((x) => x.ma);
  assert.deepStrictEqual(e, ['kn', 'xr02_20', 'xr08_250', 'xr08_1000', 'hq02_200', 'hq02_500', 'bo_su_viec', 'bo_cap_nuoc']);
}
// SPEC-021: XR07 dùng tỷ lệ khi từ 70% điểm có tỷ lệ, không trộn hai cách đo; XR02 20 m; bỏ XR10, XR11, HQ03
{
  assert.deepStrictEqual(S.NGUONG_DE_CUONG, { XR02: 10, XR08: 500, HQ02: 300 });
  const G = (i, x) => ({ diem_id: 'G' + i, ty_le_gieng: null, nguon_gieng: null, ap_luc_m: 5 + i, ap_luc_yeu: 5 + i < 10, co_khieu_nai: i % 2 === 0, uoc_luong: [], ...x }), w = [{ ma_tieu_chi: 'KN07', w_toan_cuc: 1 }];
  const ty = Array.from({ length: 10 }, (_, i) => G(i, i < 7 ? { ty_le_gieng: i * 10, nguon_gieng: i > 0 } : { nguon_gieng: true })), k = S.chamBoDuLieu(ty, w, []);
  assert.strictEqual(k.xr07_cach_do, 'ty_le', 'dung 70%'); gan(k.diem[3].r, 0.5); gan(k.diem[6].r, 1); assert.strictEqual(k.diem[8].r, null, 'diem chi co Co/Khong khong duoc tron'); assert.strictEqual(k.tieu_chi[0].n, 7);
  const it = ty.map((p, i) => i === 6 ? { ...p, uoc_luong: ['KN07'] } : p), c = S.chamBoDuLieu(it, w, []);
  assert.strictEqual(c.xr07_cach_do, 'co_khong', '60% sau khi bo uoc luong'); gan(c.diem[0].r, 0); gan(c.diem[1].r, 1); gan(c.diem[8].r, 1); assert.strictEqual(c.diem[6].r, null);
  gan(S.chamBoDuLieu([G(0, { ty_le_gieng: 0 }), G(1, { ty_le_gieng: 3 }), G(2, { nguon_gieng: false }), G(3, { nguon_gieng: true })], w, []).diem[1].r, 1, 'chi co ty le thi suy ra Co');
  assert.strictEqual(S.normalizeValue('KN07', true, {}), 1, 'Module 2025 van dung 0/1'); assert.deepStrictEqual(S.computeNormalizationParams([{ nguon_gieng: true }], ['KN07']), {});
  const kh = { trong_so: { KN02: 0.4, KN07: 0.2, KN10: 0.4 }, tieu_chi: [] }, pa = (ds, h = kh) => Object.fromEntries(S.phuongAnDoNhay(ds, h).phuong_an.map((x) => [x.ma, x]));
  const day = Array.from({ length: 20 }, (_, i) => G(i, { nguon_gieng: i % 2 === 0 })), m = pa(day);
  gan(m.xr02_20.r_nc[14], 1); gan(m.xr02_20.r_nc[15], 0, '20 m khong phai duoi 20'); gan(m.bo_su_viec.r_nc[6], 0.2 / 0.6); gan(m.bo_su_viec.r_nc[1], 0.4 / 0.6);
  assert.match(pa(day.map((p) => ({ ...p, ap_luc_m: null, ap_luc_yeu: null }))).xr02_20.ly_do, /áp lực/); assert.match(pa(day, { trong_so: { KN10: 1 }, tieu_chi: [] }).bo_su_viec.ly_do, /không còn/);
  gan(pa(it, { trong_so: { KN07: 1 }, tieu_chi: [] }).uoc_luong.r_nc[6], 1, 'phuong an uoc luong giu cach do cua phan tich chinh');
}
// SPEC-036 (5.2): chọn tiêu chí vào AHP, thứ tự cố định, mỗi tiêu chí bị bỏ có lý do
{
  const P = (i, x) => ({ diem_id: 'C' + i, ma_xa: (i < 10 ? '701' : i < 15 ? '711' : '717') + '00001', muc_dinh_vi: 1, loai_mau: 'NTM', uoc_luong: [], vi_tri_mang: ['Đầu', 'Giữa', 'Cuối'][i % 3], ap_luc_yeu: i % 4 === 0, water_age_gio: (i * 7) % 20, tuoi_ong_nam: (i * 3) % 20, diem_bat_loi: i % 5 === 0, qua_be_chua: i % 2 === 0, co_khieu_nai: i % 7 === 0, moi_dau_noi: i % 6 === 1, mat_do_dan_cu: (i * 11) % 20, gan_co_so_nhay_cam: i % 3 === 1, vung_mu: false, khoang_cach_diem: i * 10, ...x });
  const ds = Array.from({ length: 20 }, (_, i) => P(i)), C = (ma, x) => ({ ma_tieu_chi: ma, nhom: ma.replace(/\d+$/, ''), bat_buoc: false, mqi: 4, icvi: 1, ...x }), xem = (p, c) => { const k = S.chonTieuChi(p, c); return { k, m: Object.fromEntries(k.tieu_chi.map((t) => [t.ma, t])) }; };
  let r = xem(ds, [C('KN01', { bat_buoc: true }), C('HQ01', { bat_buoc: true }), C('DBP01', { bat_buoc: true }), C('DBP02')]);
  assert.ok(!r.m.DBP01.giu && /Cùng một giá trị/.test(r.m.DBP01.ly_do)); assert.deepStrictEqual([r.m.KN01.chot, r.m.KN01.giu, r.m.DBP02.giu], ['BB', true, true]); assert.deepStrictEqual(r.k.du_bb.khu_vuc.map((x) => [x.ma, x.tong]), [['701', 10], ['711', 5], ['717', 5]]);
  // Mức 3 và giếng khoan không vào mẫu số, cũng không vào phép xét cùng giá trị
  r = xem(ds.concat(P(20, { muc_dinh_vi: 3, vung_mu: true, vi_tri_mang: null }), P(21, { loai_mau: 'nghd ', vung_mu: true, vi_tri_mang: null }), P(22, { muc_dinh_vi: null })), [C('KN01'), C('DBP01')]);
  assert.deepStrictEqual([r.k.n, r.k.bo_muc3, r.k.bo_ngoai_pham_vi, r.k.chua_xep_muc, r.m.KN01.ty_le, r.m.DBP01.giu], [21, 1, 2, 1, 1, false]);
  // BB: đúng 70% và từ 50% ở mọi khu vực; 14/20 nhưng một khu vực 2/5 thì thành TC
  const thieu = (bo, cot) => ds.map((p, i) => (bo.includes(i) ? { ...p, [cot]: null } : p)), bb = (bo) => xem(thieu(bo, 'mat_do_dan_cu'), [C('HQ01', { bat_buoc: true }), C('KN01', { bat_buoc: true })]);
  r = bb([0, 1, 2, 3, 10, 15]); assert.strictEqual(r.m.HQ01.chot, 'BB'); gan(r.k.du_bb.ty_le, 0.7);
  r = bb([0, 1, 2, 3, 4, 10, 15]); assert.ok(r.m.HQ01.chot === 'TC' && r.m.HQ01.giu && /65,0%/.test(r.m.HQ01.ly_do_chuyen)); assert.strictEqual(r.k.du_bb.ty_le, 1, 'khong con la BB thi khong tinh');
  r = bb([15, 16, 17]); assert.ok(r.m.HQ01.chot === 'TC' && /khu vực/.test(r.m.HQ01.ly_do_chuyen));
  // TC: đúng 50% giữ, dưới 50% dự trữ; giá trị ước lượng không tính là có dữ liệu
  const nua = [...Array(10).keys()]; assert.ok(xem(thieu(nua, 'water_age_gio'), [C('KN03')]).m.KN03.giu); r = xem(thieu(nua.concat(10), 'water_age_gio'), [C('KN03')]); assert.ok(!r.m.KN03.giu && /45,0%.*dưới 50%/.test(r.m.KN03.ly_do));
  assert.ok(!xem(ds.map((p, i) => (i < 11 ? { ...p, uoc_luong: ['KN03'] } : p)), [C('KN03')]).m.KN03.giu); assert.match(xem(ds.map((p) => ({ ...p, water_age_gio: null })), [C('KN03')]).m.KN03.ly_do, /0,0%/);
  // chồng lấn (kể cả tương quan âm): Mqi, I-CVI, tỷ lệ dữ liệu, mã; tiêu chí đã bị bỏ không kéo theo tiêu chí khác
  const cl = ds.map((p, i) => ({ ...p, water_age_gio: i, tuoi_ong_nam: 40 - i })), hai = (a, b, d = cl) => xem(d, [C('KN03', a), C('KN04', b)]).k.tieu_chi.filter((t) => t.giu).map((t) => t.ma).join();
  assert.deepStrictEqual([hai({ mqi: 4.1 }, { mqi: 4.2, icvi: 0.8 }), hai({ icvi: 0.9 }, {}), hai({}, {}, cl.map((p, i) => (i ? p : { ...p, water_age_gio: null }))), hai({}, {})], ['KN04', 'KN04', 'KN04', 'KN03']);
  assert.match(xem(cl, [C('KN03', { mqi: 4.5 }), C('KN04')]).m.KN04.ly_do, /Chồng lấn với XR03 \(Spearman -1,00\)/); assert.ok(xem(cl.map((p, i) => ({ ...p, mat_do_dan_cu: i })), [C('KN03'), C('HQ01')]).k.tieu_chi.every((t) => t.giu), 'khac nhom thi khong xet');
  { const v = [...Array(20).keys()], b = v.map((i) => (i % 2 ? i - 3 : i + 3)), c = b.map((x, i) => (i % 4 < 2 ? x - 4 : x + 4)), d = ds.map((p, i) => ({ ...p, water_age_gio: v[i], tuoi_ong_nam: b[i], ap_luc_m: null, mat_do_dan_cu: 1 }));   // A-B chồng lấn, B-C chồng lấn, A-C không
    const ab = S.spearman(v, b), bc = S.spearman(b, c), ac = S.spearman(v, c); assert.ok(ab >= 0.8 && bc >= 0.8 && ac < 0.8, [ab, bc, ac].join());
    const e = d.map((p, i) => ({ ...p, vi_tri_mang: null, ty_le_gieng: c[i] + 10 })); assert.deepStrictEqual(xem(e, [C('KN03', { mqi: 4.9 }), C('KN04', { mqi: 4.8 }), C('KN07', { mqi: 4.7 })]).k.tieu_chi.map((t) => t.giu), [true, false, true]); }
  // tối đa 7 mỗi nhóm theo Mqi rồi I-CVI rồi mã
  r = xem(ds.map((p, i) => ({ ...p, gan_o_nhiem: i % 9 === 0, water_age_gio: (i * i * 3) % 17 })), [C('KN01'), C('KN02'), C('KN03', { icvi: 0.9 }), C('KN05'), C('KN06'), C('KN08'), C('KN10', { mqi: 4.5 }), C('KN11'), C('HQ01')]);
  assert.deepStrictEqual(r.k.tieu_chi.filter((t) => !t.giu).map((t) => t.ma), ['KN03']); assert.match(r.m.KN03.ly_do, /đủ 7/); assert.throws(() => S.chonTieuChi(ds, [C('ZZ01')]), /không có cột dữ liệu/);
  assert.deepStrictEqual(xem(ds.map((p, i) => ({ ...p, khong_dat: i % 2, hl_vs: 'K' })), [C('KN01'), C('HQ01')]).k, xem(ds, [C('KN01'), C('HQ01')]).k, 'ket cuc khong anh huong');
}
// SPEC-036 (5.3): phạm vi, tiêu chí cùng giá trị, khoảng R, R trùng R_NC, phương án (xii)–(xiv)
{
  // ví dụ của đề cương: w = 0,45; 0,35; 0,20; cả hai điểm thiếu vị trí mạng. Hai điểm phụ giữ min = 0, max = 1 và làm XR01 không đồng giá trị
  const w = [['KN01', 0.45], ['HQ01', 0.35], ['DBP01', 0.2]].map(([ma_tieu_chi, w_toan_cuc]) => ({ ma_tieu_chi, w_toan_cuc })), ds = [P('mot', null, null, 0.8, false), P('hai', null, null, 0.3, true), P('min', 'Đầu', null, 0, false), P('max', 'Cuối', null, 1, true)];
  let k = S.chamBoDuLieu(ds, w, []), m = Object.fromEntries(k.diem.map((x) => [x.diem_id, x]));
  gan(m.mot.r, 0.28 / 0.55); gan(m.mot.r_thap, 0.28); gan(m.mot.r_cao, 0.73); gan(m.hai.r, 0.305 / 0.55); gan(m.hai.r_thap, 0.305); gan(m.hai.r_cao, 0.755); gan(m.max.r_thap, 1); gan(m.max.r_cao, 1);
  // Mức 3 và giếng khoan: còn dòng, không có điểm, không đổi kết quả của các điểm khác
  const xa = [P('m3', 'Cuối', true, 99, true), P('g', 'Cuối', true, -99, true)]; xa[0].muc_dinh_vi = 3; xa[1].loai_mau = 'NGHD';
  const q = S.chamBoDuLieu([xa[0], ...ds, xa[1]], w, []); assert.deepStrictEqual(q.diem.slice(1, 5), k.diem); assert.deepStrictEqual([q.chuan_hoa, q.jenks_r_nc, q.tieu_chi, q.ty_le_du_dieu_kien], [k.chuan_hoa, k.jenks_r_nc, k.tieu_chi, k.ty_le_du_dieu_kien]);
  assert.deepStrictEqual([q.n, q.diem.length, q.bo_muc3, q.bo_gieng, q.diem[0].r, q.diem[0].r_nc, q.diem[0].ngoai_pham_vi, q.diem[5].ngoai_pham_vi], [4, 6, 1, 1, null, null, 'muc_3', 'gieng']);
  assert.deepStrictEqual(S.duDieuKienTheo([xa[0], ...ds], S.chamBoDuLieu([xa[0], ...ds], w, ['KN01']).diem, (p) => (p.diem_id === 'mot' ? 'B' : 'A')), [{ ten: 'A', n: 3, tong: 3, ty_le: 1 }, { ten: 'B', n: 1, tong: 1, ty_le: 1 }], 'KN01 co 50% du lieu thi khong con BB');
  // cùng giá trị: như thể không có tiêu chí đó, kể cả khi dự kiến bắt buộc; trọng số gốc vẫn được giữ để đối chiếu bản khóa
  const c = ds.map((p) => ({ ...p, vung_mu: true })), a = S.chamBoDuLieu(c, w, ['DBP01']), b = S.chamBoDuLieu(ds, w.slice(0, 2), []);
  a.diem.forEach((d, i) => { gan(d.do_phu_r, b.diem[i].do_phu_r); assert.strictEqual(d.r === null, b.diem[i].r === null); if (d.r !== null) { gan(d.r, b.diem[i].r); gan(d.r_thap, b.diem[i].r_thap); gan(d.r_cao, b.diem[i].r_cao); } });
  assert.deepStrictEqual([a.bo_cung_gia_tri, a.bat_buoc, Object.keys(a.trong_so).length, a.r_trung_r_nc, a.rho_r_r_nc], [['DBP01'], [], 3, true, null]);
  // 'mot', 'hai' thiếu XR01 nên R_NC chỉ đủ 0,35/0,80 trọng số: không có R_NC, không vào tương quan
  assert.strictEqual(k.rho_r_r_nc, null, 'con 2 diem'); const r1 = S.chamBoDuLieu(pts, W, []), co = r1.diem.filter((x) => x.r !== null && x.r_nc !== null); gan(r1.rho_r_r_nc, S.spearman(co.map((x) => x.r), co.map((x) => x.r_nc)));
  // mốc 50% từng khu vực cũng áp dụng khi chấm, trùng với danh sách đã chốt
  const kv = Array.from({ length: 20 }, (_, i) => ({ ...P('k' + i, i % 2 ? 'Đầu' : 'Cuối', i % 3 === 0, i > 16 ? null : i, i % 4 === 0), ma_xa: (i < 15 ? '701' : '717') + '00001' }));
  const ch = S.chamBoDuLieu(kv, W, ['HQ01', 'KN01']), ct = S.chonTieuChi(kv, W.map((v) => ({ ma_tieu_chi: v.ma_tieu_chi, nhom: 'X', bat_buoc: ['HQ01', 'KN01'].includes(v.ma_tieu_chi), mqi: 4, icvi: 1 })));
  assert.deepStrictEqual(ch.bat_buoc, ['KN01']); assert.match(ch.tieu_chi.find((t) => t.ma === 'HQ01').ly_do_chuyen, /khu vực/); assert.deepStrictEqual(ch.tieu_chi.map((t) => t.chot), ct.tieu_chi.map((t) => t.chot));
  // độ nhạy
  const day = Array.from({ length: 12 }, (_, i) => P('d' + i, ['Đầu', 'Giữa', 'Cuối'][i % 3], i < 9 ? i % 2 === 0 : null, i * 10, i % 4 === 0)), kh = (x) => ({ trong_so: { KN01: 0.3, KN02: 0.2, HQ01: 0.3, DBP01: 0.2 }, tieu_chi: [{ ma: 'KN02', du_kien: 'BB' }], ...x }), pa = (x, d = day) => Object.fromEntries(S.phuongAnDoNhay(d, kh(x)).phuong_an.map((v) => [v.ma, v]));
  let v = pa({ trong_so_bo_cap_nuoc: { KN01: 0.1, KN02: 0.1, HQ01: 0.6, DBP01: 0.2 } });
  gan(v.bo_cap_nuoc.r_nc[1], (0.05 + 0.6 / 11) / 0.8); gan(v.hq.r_nc[11], 1); gan(v.hq.r_nc[1], 1 / 11); assert.ok(S.phuongAnDoNhay(day, kh()).goc.ty_le_du_dieu_kien === 0.75 && v.bo_bb.r_nc[10] !== null && v.hq.loai === 'phu', 'bo_bb luon chay');
  gan(v.du_du_lieu.r_nc[1], (0.3 * 0.5 + 0.2 * 0 + 0.3 / 11) / 0.8); gan(pa({ tieu_chi: [] }).du_du_lieu.r_nc[1], (0.3 * 0.5 + 0.3 / 11) / 0.6, 'XR02 thieu o diem duoc xep hang thi bi bo');
  assert.match(pa({ ly_do_bo_cap_nuoc: 'còn 2 chuyên gia chưa ghi nhóm' }).bo_cap_nuoc.ly_do, /2 chuyên gia/); assert.match(pa({}, day.map((p) => ({ ...p, mat_do_dan_cu: 5 }))).hq.ly_do, /không còn/);
}
console.log('✅ scoring_core: tất cả đạt');

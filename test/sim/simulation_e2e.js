// =====================================================================
// GIẢ LẬP END-TO-END (không đụng DB): sinh dữ liệu có đáp án biết trước,
// chạy qua MÃ THẬT (KAMET trong app.js, ahp-core.js, scoring-core.js,
// stats_core.py) và kiểm tra kết quả phục hồi đúng đáp án.
// Chạy: node test/sim/simulation_e2e.js
// =====================================================================
const fs = require('fs'), path = require('path'), cp = require('child_process');
const AHP = require('../../ahp-core.js');
const SC = require('../../scoring-core.js');
let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('  ❌', m); } else console.log('  ✅', m); };

function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function gauss(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }

const kametMod = (crit, resp) => AHP.phanTichDelphi(crit, resp.map((x) => ({ phu_hop: 5, kha_thi: 4, kha_nang_do: 3, ...x })));

// ================= A. KAMET =================
console.log('\n[A] KAMET/Delphi: 12 chuyên gia, 2 vòng');
{
  const r = rng(11);
  const plan = { // mã: [điểm trung bình thật, độ phân tán, xác suất đổi ý ở vòng 2]
    KN01: [4.7, 0.3, 0.05], KN02: [4.5, 0.4, 0.05],      // đồng thuận cao -> giữ lại
    KN09: [2.0, 0.3, 0.05], KN10: [1.8, 0.3, 0.05],      // đồng thuận thấp -> loại
    KN03: [3.5, 1.4, 0.6],                               // chia rẽ -> không đồng thuận
    KN05: [3.0, 1.6, 0.5],                               // Mqi<3,5 nhưng chia rẽ (Qqi>0,5) -> không đồng thuận
    KN04: [4.2, 0.4, 0.5],                               // điểm cao, đổi ý nhiều (Vqi>=15) nhưng không ai quá 1 mức -> giữ
  };
  const crit = Object.keys(plan).map((c) => ({ ma_tieu_chi: c, nhom: 'KN' }));
  const resp = [];
  const clamp = (x) => Math.min(5, Math.max(1, Math.round(x)));
  Object.entries(plan).forEach(([c, [m, sd, pc]]) => {
    for (let e = 1; e <= 12; e++) {
      const v1 = clamp(m + sd * gauss(r));
      const v2 = r() < pc ? clamp(v1 + (r() < 0.5 ? -1 : 1)) : v1;
      resp.push({ ma_tieu_chi: c, ma_chuyen_gia: 'CG' + e, vong: 1, can_thiet: v1 });
      resp.push({ ma_tieu_chi: c, ma_chuyen_gia: 'CG' + e, vong: 2, can_thiet: v2 });
    }
  });
  const res = Object.fromEntries(kametMod(crit, resp).map((x) => [x.ma_tieu_chi, x]));
  ok(res.KN01.de_xuat === 'giu_lai' && res.KN02.de_xuat === 'giu_lai', 'tiêu chí đồng thuận cao -> giu_lai');
  ok(res.KN10.de_xuat === 'loai' && res.KN09.de_xuat === 'du_tru', 'tiêu chí điểm thấp, đồng thuận -> loai; riêng KN09 (XR09) luôn du_tru');
  ok(res.KN05.mqi < 3.5 && res.KN05.qqi > 0.5 && res.KN05.de_xuat === 'khong_dong_thuan', `Mqi=${res.KN05.mqi.toFixed(2)}<3,5 nhưng Qqi=${res.KN05.qqi.toFixed(2)}>0,5 -> khong_dong_thuan`);
  ok(res.KN03.de_xuat === 'khong_dong_thuan', 'tiêu chí chia rẽ -> khong_dong_thuan');
  ok(res.KN04.de_xuat === 'giu_lai' && res.KN04.vqi >= 15 && res.KN04.doi_toi_da === 1, `đổi ý nhiều (Vqi=${res.KN04.vqi.toFixed(0)}%) nhưng không ai quá 1 mức -> giu_lai`);
  // vòng 2 do chuyên gia KHÁC vòng 1 (không ghép được cặp) -> không được tự giữ lại
  const lech = [1, 2, 3, 4, 5, 6].map((e) => ({ ma_tieu_chi: 'X', ma_chuyen_gia: 'A' + e, vong: 1, can_thiet: 4 }))
    .concat([1, 2, 3, 4, 5, 6].map((e) => ({ ma_tieu_chi: 'X', ma_chuyen_gia: 'B' + e, vong: 2, can_thiet: 4 })));
  ok(kametMod([{ ma_tieu_chi: 'X', nhom: 'KN' }], lech)[0].de_xuat === 'vong_sau', 'vòng 2 không ghép được cặp -> vong_sau, không tự giu_lai');
  // chỉ có vòng 1: chưa kết luận tiêu chí nào
  const r1 = Object.fromEntries(kametMod(crit, resp.filter((x) => x.vong === 1)).map((x) => [x.ma_tieu_chi, x]));
  ok(Object.values(r1).every((x) => x.de_xuat === 'vong_sau'), 'chỉ vòng 1: mọi tiêu chí sang vòng 2');
}

// ================= B. AHP =================
console.log('\n[B] AHP: 12 chuyên gia nhiễu quanh trọng số thật');
const crits = ['KN01', 'KN02', 'KN06', 'KN07', 'KN08', 'HQ01', 'HQ02', 'DBP01', 'DBP02'];
const nhomOf = (c) => c.replace(/\d+/, '');
const trueLocal = { KN: [0.35, 0.25, 0.2, 0.12, 0.08], HQ: [0.7, 0.3], DBP: [0.6, 0.4] };
const trueGroup = { KN: 0.6, HQ: 0.25, DBP: 0.15 };
const SAATY = [1 / 9, 1 / 8, 1 / 7, 1 / 6, 1 / 5, 1 / 4, 1 / 3, 1 / 2, 1, 2, 3, 4, 5, 6, 7, 8, 9];
const snap = (x) => SAATY.reduce((best, s) => (Math.abs(Math.log(s / x)) < Math.abs(Math.log(best / x)) ? s : best));
let globalW;
{
  const r = rng(22);
  const hier = AHP.buildAhpHierarchy(crits.map((c) => ({ ma_tieu_chi: c, nhom: nhomOf(c) })));
  function expertMatrix(w, sd) {
    const n = w.length;
    return AHP.buildFullMatrix(n, (i, j) => snap((w[i] / w[j]) * Math.exp(sd * gauss(r))));
  }
  function aggregate(w, sd) {
    const ms = Array.from({ length: 12 }, () => expertMatrix(w, sd));
    return AHP.computeWeights(AHP.aggregateMatricesGeometric(ms));
  }
  const g = hier.groups; // thứ tự nhóm
  const gRes = aggregate(g.map((x) => trueGroup[x]), 0.25);
  ok(gRes.cr <= 0.1, `CR nhóm = ${gRes.cr.toFixed(3)} <= 0,10`);
  const groupW = Object.fromEntries(g.map((x, i) => [x, gRes.weights[i]]));
  const localW = {};
  g.forEach((x) => {
    const items = hier.itemsByGroup[x];
    if (items.length === 1) { localW[x] = [1]; return; }
    const tl = trueLocal[x].slice(0, items.length);
    const s = tl.reduce((p, q) => p + q, 0);
    const lr = aggregate(tl.map((v) => v / s), 0.25);
    ok(lr.cr <= 0.1, `CR nhóm ${x} = ${lr.cr.toFixed(3)} <= 0,10`);
    localW[x] = lr.weights;
  });
  const gw = AHP.computeGlobalWeights(hier, groupW, localW);
  const sum = gw.reduce((p, q) => p + q.w_toan_cuc, 0);
  ok(Math.abs(sum - 1) < 1e-9, `tổng trọng số toàn cục = ${sum.toFixed(6)}`);
  let maxErr = 0;
  gw.forEach((x) => {
    const items = hier.itemsByGroup[x.nhom];
    const tl = trueLocal[x.nhom].slice(0, items.length); const s = tl.reduce((p, q) => p + q, 0);
    const idx = items.findIndex((it) => it.ma_tieu_chi === x.ma_tieu_chi);
    maxErr = Math.max(maxErr, Math.abs(x.w_toan_cuc - trueGroup[x.nhom] * tl[idx] / s));
  });
  ok(maxErr < 0.06, `sai lệch trọng số toàn cục so với thật: tối đa ${maxErr.toFixed(3)} (<0,06)`);
  globalW = gw;
}

// ================= C. Chấm điểm R + kiểm chứng =================
const cfgTrueW = Object.fromEntries(globalW.map((x) => [x.ma_tieu_chi, x.w_toan_cuc]));
function makeDataset(seed, effect, missRate) {
  const r = rng(seed);
  const N = 1300; const samples = []; const attrByCode = {};
  const BIN = { KN02: 0.2, KN06: 0.3, KN07: 0.15, KN08: 0.05, HQ02: 0.3, DBP01: 0.5 };
  for (let i = 0; i < N; i++) {
    const lat = 10.3 + r() * 0.7, lng = 106.4 + r() * 0.6;
    const code = SC.makePointCode(lat, lng);
    const at = { point_code: code };
    at.vi_tri_mang = ['Đầu', 'Giữa', 'Cuối'][Math.floor(r() * 3)];
    Object.entries(BIN).forEach(([c, p]) => { at[SC.CRITERIA_MAP[c].column] = r() < p; });
    at.gan_o_nhiem = r() < 0.05; at.xam_nhap_man = false;
    at.mat_do_dan_cu = Math.exp(8 + 1.2 * gauss(r)); // lệch phải, có ngoại lai
    at.khoang_cach_diem = Math.exp(5 + 1.0 * gauss(r));
    // nguy cơ thật = chính R chuẩn hóa theo trọng số thật (dữ liệu đầy đủ)
    attrByCode[code] = at;
    const nm = 1 + Math.floor(r() * r() * 6);
    for (let k = 0; k < nm; k++) samples.push({ lat, lng, hl_vs: null, _code: code });
  }
  // nguy cơ thật: tính ĐỘC LẬP bằng công thức tay (không dùng scoring-core) để không tự xác nhận chính mình
  const full = Object.values(attrByCode);
  const ORD = { 'Đầu': 0, 'Giữa': 0.5, 'Cuối': 1 };
  const rangeOf = (k) => { const v = full.map((a) => a[k]); return [Math.min(...v), Math.max(...v)]; };
  const rHQ = rangeOf('mat_do_dan_cu'), rDB = rangeOf('khoang_cach_diem');
  const mm = (x, [lo, hi]) => (x - lo) / (hi - lo);
  const trueR = {};
  full.forEach((a) => {
    const x = { KN01: ORD[a.vi_tri_mang], KN02: +a.ap_luc_yeu, KN06: +a.qua_be_chua, KN07: +a.nguon_gieng,
      KN08: +(a.gan_o_nhiem === true), HQ01: mm(a.mat_do_dan_cu, rHQ), HQ02: +a.gan_co_so_nhay_cam,
      DBP01: +a.vung_mu, DBP02: mm(a.khoang_cach_diem, rDB) };
    trueR[a.point_code] = Object.entries(cfgTrueW).reduce((t, [c, w]) => t + w * x[c], 0);
  });
  const rs = Object.values(trueR); const mean = rs.reduce((p, q) => p + q, 0) / rs.length;
  samples.forEach((s) => {
    const p = 1 / (1 + Math.exp(-(-1.6 + effect * (trueR[s._code] - mean) * 6)));
    s.hl_vs = r() < p ? 'K' : 'D';
  });
  // làm thiếu dữ liệu ngẫu nhiên
  full.forEach((at) => Object.keys(at).forEach((k) => { if (k !== 'point_code' && r() < missRate) at[k] = null; }));
  const wRows = Object.entries(cfgTrueW).map(([c, w]) => ({ ma_tieu_chi: c, w_toan_cuc: w }));
  return { samples, attrByCode, wRows, trueR };
}

function pipeline(ds) {
  const pts = SC.aggregateSamplesToPoints(ds.samples, 'K');
  const attrs = pts.map((p) => ds.attrByCode[p.point_code]);
  const nrm = SC.computeNormalizationParams(attrs, ds.wRows.map((w) => w.ma_tieu_chi));
  const scored = pts.map((p) => {
    const out = SC.computeRiskScoreForPoint(ds.attrByCode[p.point_code], ds.wRows, nrm, { minCoverage: 0.5 });
    return Object.assign({}, p, { R: out.R, coverage: out.coverage });
  });
  const ranked = SC.rankAndGroupByQuartile(scored);
  const gm = { 'Thấp': 'thap', 'Trung bình': 'tb', 'Trung bình-cao': 'tb_cao', 'Ưu tiên cao': 'cao' };
  const points = ranked.filter((p) => p.R !== null).map((p) => {
    const f = {};
    ds.wRows.forEach((w) => { const v = SC.getFeatureValue(ds.attrByCode[p.point_code], SC.CRITERIA_MAP[w.ma_tieu_chi]); if (v !== null) f[w.ma_tieu_chi] = v; });
    return { khong_dat: p.khong_dat, R: p.R, nhom_uu_tien: gm[p.nhom_uu_tien], features: f, n_mau: p.n_mau, cluster: 'c' + (Math.floor(p.lat * 20) % 13), coord_conf: 'goc' };
  });
  return { pts, ranked, points };
}
// 4 tiến trình Python cùng lúc: đủ nhanh mà không chiếm hết máy
let dangChay = 0; const hangCho = [];
async function stats(points) {
  if (dangChay >= 4) await new Promise((r) => hangCho.push(r)); else dangChay++;
  try {
    return await new Promise((res, rej) => {
      const p = cp.spawn('python', ['-I', '-X', 'utf8', path.join(__dirname, 'stats_runner.py')]); let o = '', e = '';
      p.stdout.setEncoding('utf8').on('data', (d) => { o += d; }); p.stderr.setEncoding('utf8').on('data', (d) => { e += d; });
      p.on('error', rej).on('close', (c) => (c ? rej(new Error(e.slice(-800))) : res(JSON.parse(o))));
      p.stdin.end(JSON.stringify({ points, bootstrap_n: 200 }));
    });
  } finally { if (hangCho.length) hangCho.shift()(); else dangChay--; }
}

(async () => {
const REP = 12, DS1 = makeDataset(101, 1.0, 0), P1 = pipeline(DS1), DS3 = makeDataset(303, 1.0, 0.4), P3 = pipeline(DS3);
const lap = () => stats(pipeline(makeDataset(404, 0.8, 0.1)).points);
const [S1, S2, S3, S4] = await Promise.all([stats(P1.points), Promise.all(Array.from({ length: REP }, (_, k) => stats(pipeline(makeDataset(500 + k, 0, 0)).points))), stats(P3.points), Promise.all([lap(), lap()])]);

console.log('\n[C1] Có tín hiệu thật (effect lớn), dữ liệu đủ');
{
  const ds = DS1;
  const { pts, ranked, points } = P1;
  ok(pts.length === Object.keys(ds.attrByCode).length, `gộp mẫu: ${ds.samples.length} mẫu -> ${pts.length} điểm (khớp ${Object.keys(ds.attrByCode).length})`);
  { let md = 0; ranked.forEach((p) => { md = Math.max(md, Math.abs(p.R - ds.trueR[p.point_code])); }); ok(md < 1e-9, `R của scoring-core khớp công thức tính tay độc lập (lệch tối đa ${md.toExponential(1)})`); }
  const q = { 'Ưu tiên cao': 0, 'Thấp': 0 }; ranked.forEach((p) => { if (q[p.nhom_uu_tien] !== undefined) q[p.nhom_uu_tien]++; });
  ok(Math.abs(q['Ưu tiên cao'] / ranked.length - 0.25) < 0.02, `nhóm Ưu tiên cao ≈ 25% (${(100 * q['Ưu tiên cao'] / ranked.length).toFixed(1)}%)`);
  const s = S1;
  ok(s.or > 1 && s.or_ci[0] > 1, `OR(R)=${s.or.toFixed(1)} KTC [${s.or_ci.map((x) => x.toFixed(1))}] loại trừ 1`);
  ok(s.auc > 0.6 && s.auc_ci[0] > 0.5, `AUC=${s.auc.toFixed(3)} KTC [${s.auc_ci.map((x) => x.toFixed(2))}]`);
  ok(s.trend_p < 0.05, `xu hướng Cochran-Armitage p=${s.trend_p}`);
  ok(s.sens_keys.includes('cv_youden') && s.sens_keys.includes('cluster_bootstrap_auc'), 'khối sensitivity có đủ: ' + s.sens_keys.join(','));
}

console.log('\n[C2] Không có tín hiệu (effect=0): tỷ lệ dương tính giả');
{
  let fp = 0, aucs = [];
  for (let k = 0; k < REP; k++) {
    const s = S2[k];
    if (s.p < 0.05) fp++; aucs.push(s.auc);
  }
  const mean = aucs.reduce((p, q) => p + q, 0) / REP;
  ok(fp <= 3, `dương tính giả ${fp}/${REP} (kỳ vọng ≈ 5%)`);
  ok(Math.abs(mean - 0.5) < 0.04, `AUC trung bình khi không có tín hiệu = ${mean.toFixed(3)} (≈0,5)`);
}

console.log('\n[C3] Thiếu dữ liệu 40% ngẫu nhiên');
{
  const { ranked, points } = P3;
  const nNull = ranked.filter((p) => p.R === null).length;
  ok(points.every((p) => Number.isFinite(p.R) && p.R >= 0 && p.R <= 1), 'mọi R có giá trị trong [0,1], không NaN');
  ok(nNull > 0 && points.length > 100, `${nNull} điểm bị loại do độ phủ <0,5; còn ${points.length} điểm`);
  const s = S3;
  ok(s.auc > 0.55, `vẫn phát hiện tín hiệu: AUC=${s.auc.toFixed(3)}`);
}

console.log('\n[C4] Tái lập: chạy 2 lần cùng seed');
{
  const [a1, a2] = S4;
  ok(JSON.stringify(a1) === JSON.stringify(a2), 'kết quả thống kê giống hệt giữa 2 lần chạy');
}

console.log(fails ? `\n❌ ${fails} kiểm tra thất bại` : '\n✅ GIẢ LẬP END-TO-END: tất cả đạt');
process.exit(fails ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

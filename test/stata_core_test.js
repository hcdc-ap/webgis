// SPEC-026: khối kết quả theo bố cục Stata; số lấy từ stats_core.py thật trên kết cục GIẢ. Cần Python (scipy, statsmodels, sklearn).
const assert = require('assert'), path = require('path'), cp = require('child_process'), C = require('../stata-core.js');
assert.deepStrictEqual([0.1489384, 43312.5, 0.0246239, 9394, 0, 1, -0.25, null, 1.234567891, 12345678].map(C.g), ['.1489384', '43312.5', '.0246239', '9394', '0', '1', '-.25', '.', '1.234568', '12345678']);
const PY = `
import sys, json, numpy as np; sys.path.insert(0, '.')
import stats_core as S
def bo(n, k, nhom=S.NHOM3, trung=False):
    r = np.random.RandomState(3); s = r.rand(n); s = np.round(s, 1) if trung else s; y = np.zeros(n, int); y[np.argsort(-(s + r.normal(0, .3, n)))[:k]] = 1
    p = [dict(cum=str(i % 40), nhom=nhom[min(len(nhom) - 1, int(v * len(nhom)))], r_nc=float(v), khong_dat=int(d), khong_dat_gop=int(d), khong_dat_mau_dau=int(d), khong_dat_nhom_a=None, n_mau=1, du_nhom_a=None, muc_dinh_vi=1, giap_ranh=False, bien={'XR01': float(r.rand() + .3 * d)}) for i, (v, d) in enumerate(zip(s, y))]
    k = S.run_research_validation(p, [], bootstrap_n=100); json.dumps(k, allow_nan=False); return k
# ví dụ in trong tài liệu Stata: ranksum (fuel) và nptrend (relief)
A = [20, 23, 21, 25, 18, 17, 18, 24, 20, 24, 23, 19]; B = [24, 25, 21, 22, 23, 18, 17, 28, 24, 27, 21, 23]; tm = lambda y, s, g: S._bang_stata(S.pd.DataFrame({'y': y, 's': s, 'nhom': g}), None, [], False)
fuel = tm([0] * 12 + [1] * 12, [float(v) for v in A + B], ['Thấp'] * 24)
S.NHOM3 = ['a', 'b', 'c']   # ba nhóm: so với công thức hồi quy tính tay
y = [1] * 5 + [0] * 45 + [1] * 10 + [0] * 40 + [1] * 20 + [0] * 30; ba = tm(y, list(range(150)), ['a'] * 50 + ['b'] * 50 + ['c'] * 50); S.NHOM3 = ['Thấp', 'Trung bình', 'Cao']
print(json.dumps(dict(fuel=fuel, ba=ba, thuong=bo(314, 60), hiem=bo(314, 5), it=bo(314, 4), nho=bo(120, 12, trung=True), khong=bo(100, 0), het=bo(50, 50), hai=bo(150, 20, ['Thấp', 'Cao']))))`;
const D = JSON.parse(cp.execFileSync('python', ['-X', 'utf8', '-c', PY], { cwd: path.join(__dirname, '..'), encoding: 'utf8', maxBuffer: 1 << 27 }));
const gan = (a, b, s) => assert.ok(Math.abs(a - b) <= s, `${a} khac ${b}`), chu = (kq, ma) => (C.khoi(kq).find((k) => k.ma === ma) || { dong: [] }).dong.join('\n');

const f = D.fuel.ranksum; assert.deepStrictEqual([f.tong_0, f.tong_1, f.var], [128, 172, 300]); gan(f.trung, -4.04, 0.005); gan(f.z, -1.279, 0.0005); gan(f.p, 0.201, 0.00005); gan(f.p_chinh_xac, 0.2117, 0.00005);
gan(D.ba.xu_huong.thong_ke, 0.15, 1e-12); gan(D.ba.xu_huong.se, Math.sqrt((35 / 150) * (115 / 150) / 100), 1e-12); gan(D.ba.xu_huong.lech_chi2 + D.ba.xu_huong.z ** 2, D.ba.chi2.chi2, 1e-9);   // không dùng N - 1

const t = D.thuong; assert.deepStrictEqual(C.khoi(t).map((k) => k.ma), ['tabulate', 'ci', 'nptrend', 'ranksum', 'roctab', 'bootstrap', 'detail', 'logistic']);
gan(Math.abs(t.stata.xu_huong.z), Math.abs(t.phu.xu_huong.z), 1e-9); gan(t.stata.ranksum.p, t.phu.mann_whitney.p, 1e-12); gan(t.stata.roctab.auc, t.chinh.auc, 1e-12); gan(t.stata.chi2.p, t.phu.so_sanh_nhom.p, 1e-12);   // hai nơi hiển thị cùng số
assert.match(chu(t, 'tabulate'), /^\. tabulate nhom khong_dat, row chi2\n[\s\S]*Pearson chi2\(2\) = +\d+\.\d{4}   Pr = \d\.\d{3}$/); assert.match(chu(t, 'logistic'), /LR chi2\(1\)[\s\S]*XR01 \|[\s\S]*_cons \|/); assert.ok(!/Exact prob/.test(chu(t, 'ranksum')));
gan(t.stata.logistic.bien[0][1], t.hoi_quy.ket_qua.result.variables.XR01.OR_adjusted, 1e-9);
assert.match(chu(D.hiem, 'tabulate'), /row exact[\s\S]*Fisher's exact = +\d\.\d{3}$/); assert.match(C.nguon(D.hiem), /không kết luận/); assert.ok(!/không kết luận/.test(C.nguon(t))); assert.ok(!chu(D.hiem, 'logistic'));
assert.match(chu(D.nho, 'ranksum'), /Adjustment for ties +-\d[\s\S]*Exact prob = \d\.\d{4}$/); assert.strictEqual(D.nho.phu.mann_whitney.p, D.nho.stata.ranksum.p_chinh_xac);
assert.match(chu(D.hiem, 'nptrend'), /\n +Exact prob = +[01]\.\d{4}\n\(HCDC/); assert.ok(!/Exact prob/.test(chu(D.thuong, 'nptrend')));
// SPEC-036: dưới 20 điểm không đạt thì có p chính xác dù trên 200 điểm; dưới 5 thì không khối nào có khoảng tin cậy của AUC
assert.match(chu(D.hiem, 'ranksum'), /^\. ranksum r_nc, by\(khong_dat\) exact\n[\s\S]*Exact prob = \d\.\d{4}$/); assert.match(chu(D.nho, 'ranksum'), /^\. ranksum r_nc, by\(khong_dat\)\n/);
assert.deepStrictEqual(C.khoi(D.it).map((k) => k.ma), ['tabulate', 'ci', 'nptrend', 'ranksum', 'detail']); assert.ok(C.khoi(D.hiem).some((k) => k.ma === 'roctab'));
for (const [k, m] of [['khong', ['tabulate']], ['het', ['tabulate', 'ci']]]) { assert.deepStrictEqual(C.khoi(D[k]).map((x) => x.ma), m); assert.strictEqual(C.rocSvg(D[k]), ''); }
assert.match(chu(D.hai, 'tabulate'), /chi2\(1\)|Fisher/); assert.ok(!/departure/.test(chu(D.hai, 'nptrend'))); assert.match(chu(D.hai, 'nptrend'), /groups = +2/);
for (const k of ['thuong', 'hiem', 'it', 'nho', 'khong', 'het', 'hai']) { const v = C.vanBan(D[k]); assert.ok(!/NaN|undefined|null|Infinity/.test(v), k); assert.match(v, /Nguồn: HCDC-Sentinel\./); assert.ok(!/StataCorp|Stata\/|Serial/i.test(v)); C.khoi(D[k]).forEach((b) => b.dong.slice(1).forEach((d) => assert.ok(d.length <= 84, `${k} ${b.ma}: dong dai ${d.length}: ${d}`))); }
assert.strictEqual((C.vanBan(t).match(/\( >= /g) || []).length, t.stata.nguong.length + 1); assert.match(C.rocSvg(t), /Area under ROC curve = 0\.\d{4}/); assert.deepStrictEqual(C.khoi({ chinh: {} }), []);
console.log('✅ stata_core: tất cả đạt');

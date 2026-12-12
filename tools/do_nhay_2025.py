"""Phân tích độ nhạy: kết quả chấm R thay đổi bao nhiêu nếu giá trị suy luận sai.
Đọc: nguon_goc_tung_o.csv (kết quả việc 2) + wr_all.json (hl_vs chỉ đọc từ Supabase). Không ghi gì vào DB."""
import csv, json, sys, collections as C, re
import numpy as np
from scipy.stats import spearmanr, fisher_exact
from sklearn.metrics import roc_auc_score
OUT = 'du_lieu_2025_kiem_dinh'
WR = sys.argv[1]
rng = np.random.default_rng(20261212)
wr = {r['id']: r['hl_vs'] for r in json.load(open(WR, encoding='utf-8'))}
src = {r['ma_diem']: r for r in csv.DictReader(open(f'{OUT}/nguon_goc_tung_o.csv', encoding='utf-8-sig'))}
xl = {}
import openpyxl
for r in openpyxl.load_workbook('VITRILAYMAU_2025_hoanthien.xlsx', read_only=True)['Data'].iter_rows(min_row=2, values_only=True):
    xl[r[1]] = (round(r[2], 5), round(r[3], 5))
# KN tiêu chí hiện có trọng số và có trong file (KN08/HQ/DBP không có ở đây)
W = {'KN01': 0.30, 'KN02': 0.25, 'KN06': 0.20, 'KN07': 0.15}
COL = {'KN01': 'vitri', 'KN02': 'apluc', 'KN06': 'be', 'KN07': 'nguon'}
VAL = {'KN01': {'Đầu': 0, 'Giữa': .5, 'Cuối': 1}, 'KN02': {'Không': 0, 'Có': 1}, 'KN06': {'Không': 0, 'Có': 1}, 'KN07': {'Nước mặt': 0, 'Nước giếng': 1}}
# ---- gộp thành điểm (cùng tọa độ làm tròn 5 số như scoring-core)
pts = C.defaultdict(lambda: {'ids': [], 'v': {k: [] for k in W}})
for id_, row in src.items():
    if id_ not in wr or id_ not in xl: continue
    p = pts[xl[id_]]; p['ids'].append(id_)
    for k, c in COL.items():
        p['v'][k].append((VAL[k][row[c + '_gia_tri_sau_lan_truyen']], row[c + '_nguon_sau']))
keys = sorted(pts)
N = len(keys)
y = np.array([int(any(wr[i] == 'K' for i in pts[k]['ids'])) for k in keys])
def agg(lst):  # giá trị điểm = ưu tiên giá trị do đơn vị/lan truyền; nếu không có thì trung bình suy luận
    real = [v for v, s in lst if s in ('don_vi', 'lan_truyen')]
    if real: return np.mean(real), True
    return np.mean([v for v, s in lst]), False
X = np.zeros((N, 4)); real = np.zeros((N, 4), bool)
for i, k in enumerate(keys):
    for j, c in enumerate(W):
        X[i, j], real[i, j] = agg(pts[k]['v'][c])
w = np.array(list(W.values()))
def score(X, mask=None):
    m = np.ones_like(X, bool) if mask is None else mask
    num = (X * w * m).sum(1); den = (w * m).sum(1)
    return np.where(den > 0, num / np.where(den > 0, den, 1), np.nan)
def quart(r):
    ok = ~np.isnan(r); q = np.full(len(r), -1)
    q[ok] = np.minimum(3, (np.argsort(np.argsort(r[ok])) * 4 // ok.sum()))
    return q
def auc(r):
    ok = ~np.isnan(r); return roc_auc_score(y[ok], r[ok]) if len(set(y[ok])) > 1 else np.nan
base = score(X)
print('điểm', N, 'không đạt', y.sum(), 'AUC nền (cả giá trị suy luận)', round(auc(base), 3))
rows = []
# A. mối liên hệ từng thuộc tính với "không đạt": chỉ giá trị thật vs tất cả
print('\nA. Liên hệ thuộc tính ~ không đạt (OR, Fisher)')
for j, c in enumerate(W):
    for name, m in (('chỉ giá trị thật', real[:, j]), ('cả suy luận', np.ones(N, bool))):
        x = (X[m, j] >= 0.5 if c != 'KN01' else X[m, j] == 1).astype(int); yy = y[m]
        t = [[((x == 1) & (yy == 1)).sum(), ((x == 1) & (yy == 0)).sum()], [((x == 0) & (yy == 1)).sum(), ((x == 0) & (yy == 0)).sum()]]
        o, p = fisher_exact(t) if min(map(min, t)) >= 0 and x.sum() and (1 - x).sum() else (np.nan, np.nan)
        print(c, name, 'n=%d' % m.sum(), 'tỉ lệ=1: %.2f' % x.mean(), 'OR=%.2f' % o, 'p=%.3g' % p)
        rows.append(['A', c, name, m.sum(), round(x.mean(), 3), round(o, 3), round(p, 4), '', ''])
# B. kịch bản bỏ cột khuyến nghị bỏ (apluc, be): chỉ KN01, KN07
mask = np.ones_like(real); mask[:, 1] = 0; mask[:, 2] = 0
s1 = score(X, mask.astype(bool))
# C. chỉ dùng giá trị thật (thiếu thì bỏ tiêu chí; cần độ phủ >= 0,5)
s2 = score(X, real); cov = (w * real).sum(1) / w.sum(); s2[cov < 0.5] = np.nan
print('\nB/C. so với nền: ρ Spearman, giữ cùng tứ phân vị, AUC')
for name, s in (('nền', base), ('bỏ áp lực+bể (KN02,KN06)', s1), ('chỉ giá trị thật, độ phủ>=0,5', s2)):
    ok = ~np.isnan(s) & ~np.isnan(base)
    rho = spearmanr(base[ok], s[ok])[0]; same = (quart(base)[ok] == quart(s)[ok]).mean()
    print(f'{name}: n={ok.sum()} ρ={rho:.3f} cùng tứ phân vị={same:.2f} AUC={auc(s):.3f}')
    rows.append(['B', name, '', int(ok.sum()), '', round(rho, 3), round(same, 3), round(auc(s), 3), ''])
# D. Monte Carlo: ô suy luận sai với xác suất e
print('\nD. Monte Carlo (1000 lần): ô suy luận bị sai với xác suất e')
simres = {}
levels = [.1, .2, .3, .4, .5]
for e in levels:
    rs, ss, au = [], [], []
    for _ in range(1000):
        Xp = X.copy()
        for j, c in enumerate(W):
            flip = (~real[:, j]) & (rng.random(N) < e)
            vals = np.array(sorted(set(VAL[c].values())))
            Xp[flip, j] = rng.choice(vals, flip.sum())
        s = score(Xp); rs.append(spearmanr(base, s)[0]); ss.append((quart(base) == quart(s)).mean()); au.append(auc(s))
    simres[e] = (rs, ss, au)
    q = lambda a: np.percentile(a, [2.5, 50, 97.5])
    print(f'e={e:.0%}: ρ={q(rs)[1]:.3f} [{q(rs)[0]:.3f};{q(rs)[2]:.3f}]  cùng tứ phân vị={q(ss)[1]:.2f} [{q(ss)[0]:.2f};{q(ss)[2]:.2f}]  AUC={q(au)[1]:.3f} [{q(au)[0]:.3f};{q(au)[2]:.3f}]')
    rows.append(['D', f'e={e}', '', N, '', round(q(rs)[1], 3), round(q(ss)[1], 3), round(q(au)[1], 3), f'ρ[{q(rs)[0]:.3f};{q(rs)[2]:.3f}] AUC[{q(au)[0]:.3f};{q(au)[2]:.3f}]'])
with open(f'{OUT}/do_nhay.csv', 'w', newline='', encoding='utf-8-sig') as f:
    w_ = csv.writer(f); w_.writerow(['nhom', 'a', 'b', 'n', 'ti_le', 'rho_hoac_OR', 'cung_tu_phan_vi_hoac_p', 'auc', 'khoang_95']); w_.writerows(rows)
np.save(f'{OUT}/_sim.npy', np.array([[np.median(simres[e][0]), np.median(simres[e][1]), np.median(simres[e][2])] for e in levels]))

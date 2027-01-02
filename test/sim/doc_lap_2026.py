# Tính lại ĐỘC LẬP kết quả bộ 2026 từ dữ liệu thô: chỉ dùng thư viện chuẩn Python, không dùng scoring-core.js, stats_core.py, scipy, statsmodels.
# stdin: {points, w, bb, vao, kq, diem}  (kq, diem = kết quả của công cụ web). stdout: [[tên, giá trị web, giá trị độc lập, đạt]]
import json, math, sys
from math import comb, erfc, sqrt

d = json.load(sys.stdin); P, W, BB, V, KQ, D = (d[k] for k in ("points", "w", "bb", "vao", "kq", "diem"))
ra = []
def so(ten, web, dl, sai=1e-3): ra.append([ten, web, dl, web is not None and dl is not None and abs(web - dl) <= sai])

# ---- R và R_NC theo đề cương ----
B = lambda v: None if v is None else float(v)
def tho(p):
    u = set(p["uoc_luong"] or []); g = lambda ma, v: None if ma in u else v
    return {"KN01": g("KN01", {"Đầu": 0.0, "Giữa": 0.5, "Cuối": 1.0}.get(p["vi_tri_mang"])), "KN02": g("KN02", None if p["ap_luc_m"] is None else float(p["ap_luc_m"] < 10)),
            "KN03": g("KN03", B(p["water_age_gio"])), "KN04": g("KN04", B(p["tuoi_ong_nam"])), "KN05": g("KN05", B(p["diem_bat_loi"])), "KN06": g("KN06", B(p["qua_be_chua"])),
            "KN07": g("KN07", B(p["ty_le_gieng"])), "KN08": None if p["kc_o_nhiem_m"] is None else float(p["kc_o_nhiem_m"] <= 500), "KN10": g("KN10", None if p["so_khieu_nai"] is None else float(p["so_khieu_nai"] > 0)),
            "KN11": g("KN11", B(p["moi_dau_noi"])), "HQ01": B(p["mat_do_dan_cu"]), "HQ02": None if p["kc_nhay_cam_m"] is None else float(p["kc_nhay_cam_m"] <= 300),
            "DBP01": B(p["vung_mu"]), "DBP02": B(p["khoang_cach_diem"])}
T = [tho(p) for p in P]
# điểm Mức 3 và giếng khoan tự khai thác không tham gia phép tính nào
TRONG = [p["muc_dinh_vi"] != 3 and (p["loai_mau"] or "").strip().upper() != "NGHD" for p in P]; TT = [t for t, o in zip(T, TRONG) if o]
for c in ("KN03", "KN04", "KN07", "HQ01", "DBP02"):   # min-max
    x = [t[c] for t in TT if t[c] is not None]; a, b = min(x), max(x)
    for t in TT:
        if t[c] is not None and b > a: t[c] = (t[c] - a) / (b - a)
W = {c: w for c, w in W.items() if len({t[c] for t in TT if t[c] is not None}) != 1}   # tiêu chí cùng một giá trị: bỏ cả trọng số
KV = {}
for p, t, o in zip(P, T, TRONG):
    if o and p["ma_xa"]: KV.setdefault(p["ma_xa"][:3], []).append(t)
bb = [c for c in BB if c in W and sum(t[c] is not None for t in TT) >= 0.7 * len(TT) and all(sum(t[c] is not None for t in v) >= 0.5 * len(v) for v in KV.values())]
def cham(t, nc):
    cs = [c for c in W if not (nc and c.startswith("DBP"))]; co = [c for c in cs if t[c] is not None]; w = sum(W[c] for c in co)
    if not cs or w / sum(W[c] for c in cs) < 0.5 or any(t[c] is None for c in bb if c in cs): return None
    return round(sum(W[c] * t[c] for c in co) / w, 12)
R, NC = [cham(t, False) if o else None for t, o in zip(T, TRONG)], [cham(t, True) if o else None for t, o in zip(T, TRONG)]
thap = [None if r is None else sum(W[c] * t[c] for c in W if t[c] is not None) / sum(W.values()) for r, t in zip(R, T)]
cao = [None if r is None else sum(W[c] * (1 if t[c] is None else t[c]) for c in W) / sum(W.values()) for r, t in zip(R, T)]
for ten, k, x in (("R", "r", R), ("R_NC", "r_nc", NC), ("R thấp", "r_thap", thap), ("R cao", "r_cao", cao)):
    lech = max((abs(a[k] - b) for a, b in zip(D, x) if a[k] is not None and b is not None), default=9)
    ra.append([f"{ten}: số điểm có giá trị", sum(a[k] is not None for a in D), sum(b is not None for b in x), all((a[k] is None) == (b is None) for a, b in zip(D, x))])
    so(f"{ten}: lệch lớn nhất trên từng điểm", lech, 0.0, 1e-9)
ra.append(["Hạng R: số điểm khác hạng", 0, sum(a["xep_hang"] != (None if b is None else 1 + sum(z is not None and z > b + 1e-12 for z in R)) for a, b in zip(D, R)), None]); ra[-1][3] = ra[-1][2] == 0
# Jenks: thử MỌI cặp điểm cắt
x = sorted(v for v in NC if v is not None); n = len(x); S = [0.0]; Q = [0.0]
for v in x: S.append(S[-1] + v); Q.append(Q[-1] + v * v)
f = lambda i, j: Q[j] - Q[i] - (S[j] - S[i]) ** 2 / (j - i)
_, i, j = min((f(0, i) + f(i, j) + f(j, n), i, j) for i in range(1, n - 1) if x[i] > x[i - 1] for j in range(i + 1, n) if x[j] > x[j - 1])
so("Jenks: ngưỡng thấp", d["jenks"][0], x[i - 1], 1e-9); so("Jenks: ngưỡng cao", d["jenks"][1], x[j - 1], 1e-9)

# ---- Kiểm chứng ----
G = ["Thấp", "Trung bình", "Cao"]; nhom = lambda r: G[0] if r <= x[i - 1] else G[1] if r <= x[j - 1] else G[2]
def auc(ds):
    p = [r for y, r in ds if y == 1]; q = [r for y, r in ds if y == 0]
    return sum((a > b) + 0.5 * (a == b) for a in p for b in q) / (len(p) * len(q))
def tap(cot="khong_dat", loc=lambda v: True): return [(v[cot], r) for v, r in zip(V, NC) if v[cot] is not None and r is not None and v["muc_dinh_vi"] != 3 and loc(v)]
C = tap(); N, K = len(C), sum(y for y, _ in C); c, p = KQ["chinh"], KQ["phu"]
so("Số điểm phân tích", c["n"], N, 0); so("Số điểm không đạt", c["n_khong_dat"], K, 0); so("AUC phân tích chính", c["auc"], auc(C))
obs = [[sum(nhom(r) == g and y == v for y, r in C) for v in (0, 1)] for g in G]; ng = [sum(o) for o in obs]
for g, o, m in zip(G, obs, p["nhom"]): so(f"Tỷ lệ không đạt nhóm {g}", m["ty_le"], o[1] / sum(o))
kv = min(m * t / N for m in ng for t in (K, N - K))
if kv < 5:   # Fisher–Freeman–Halton: liệt kê bằng số nguyên chính xác
    t0 = comb(ng[0], obs[0][1]) * comb(ng[1], obs[1][1]) * comb(ng[2], obs[2][1])
    pv = sum(t for a in range(K + 1) for b in range(K - a + 1) if (t := comb(ng[0], a) * comb(ng[1], b) * comb(ng[2], K - a - b)) <= t0) / comb(N, K)
else:        # chi bình phương 2 bậc tự do: p = exp(-x/2)
    chi = sum((obs[a][v] - ng[a] * t / N) ** 2 / (ng[a] * t / N) for a in range(3) for v, t in ((0, N - K), (1, K))); pv = math.exp(-chi / 2); so("χ² (2 bậc tự do)", p["so_sanh_nhom"]["thong_ke"], chi)
so("p so sánh 3 nhóm (" + p["so_sanh_nhom"]["phep"] + ")", p["so_sanh_nhom"]["p"], pv)
s = [1, 2, 3]; tb = sum(a * m for a, m in zip(s, ng)) / N; U = sum(a * (o[1] - m * K / N) for a, o, m in zip(s, obs, ng)); var = K * (N - K) / N ** 2 * sum(m * (a - tb) ** 2 for a, m in zip(s, ng))
z = U / sqrt(var); so("Cochran–Armitage |z|", abs(p["xu_huong"]["z"]), abs(z)); so("Cochran–Armitage p xấp xỉ", p["xu_huong"]["p_xap_xi"], erfc(abs(z) / sqrt(2)))
if K < 20:   # liệt kê mọi bảng cùng tổng biên
    lech = lambda x, y_: abs(N * (x + 2 * y_ + 3 * (K - x - y_)) - K * (ng[0] + 2 * ng[1] + 3 * ng[2])); t0 = lech(obs[0][1], obs[1][1])
    so("Cochran–Armitage p chính xác", p["xu_huong"]["p"], sum(comb(ng[0], a) * comb(ng[1], b) * comb(ng[2], K - a - b) for a in range(K + 1) for b in range(K - a + 1) if lech(a, b) >= t0) / comb(N, K))
    # Mann–Whitney: đếm mọi cách chọn K điểm theo tổng hạng (hạng nhân 2 để là số nguyên), đa thức gói trong số nguyên lớn
    v_ = sorted(r for _, r in C); h2 = {r: 2 * v_.index(r) + v_.count(r) + 1 for r in set(v_)}; O = 128; c_ = [1] + [0] * K
    for r in v_:
        for q in range(K, 0, -1): c_[q] += c_[q - 1] << (h2[r] * O)
    kv2, t0 = K * (N + 1), abs(sum(h2[r] for y, r in C if y == 1) - K * (N + 1)); by = c_[K].to_bytes((c_[K].bit_length() + 7) // 8 + 16, "little")
    so("Mann–Whitney p chính xác", p["mann_whitney"]["p"], sum(int.from_bytes(by[q * 16:q * 16 + 16], "little") for q in range(len(by) // 16) if abs(q - kv2) >= t0) / comb(N, K))
u = auc(C) * K * (N - K); dem = {}
for _, r in C: dem[r] = dem.get(r, 0) + 1
sd = sqrt(K * (N - K) / 12 * (N + 1 - sum(t ** 3 - t for t in dem.values()) / (N * (N - 1))))
so("Mann–Whitney U", p["mann_whitney"]["u"], u); so("Mann–Whitney p xấp xỉ", p["mann_whitney"]["p_xap_xi"], erfc(abs(u - K * (N - K) / 2) / sd / sqrt(2)))   # trên 200 điểm: xấp xỉ, không hiệu chỉnh, như Stata
jm, cat = max((sum(y and r >= t for y, r in C) / K - sum((not y) and r >= t for y, r in C) / (N - K), t) for t in dem)
se, sp = sum(y and r >= p["youden"]["nguong"] for y, r in C) / K, sum((not y) and r < p["youden"]["nguong"] for y, r in C) / (N - K)
so("Youden J", p["youden"]["do_nhay"] + p["youden"]["do_dac_hieu"] - 1, jm); so("Độ nhạy tại ngưỡng", p["youden"]["do_nhay"], se); so("Độ đặc hiệu tại ngưỡng", p["youden"]["do_dac_hieu"], sp)
k = math.ceil(0.2 * N); r_ = sorted((r for _, r in C), reverse=True)[k - 1]; tren = sum(r > r_ for _, r in C)
so("Tỷ lệ phát hiện ở 20% điểm cao nhất", p["top20"]["ty_le"], (sum(y for y, r in C if r > r_) + sum(y for y, r in C if r == r_) * (k - tren) / sum(r == r_ for _, r in C)) / K)
def wilson(x, n_):
    q, z_ = x / n_, 1.959963984540054; g_ = (q + z_ * z_ / (2 * n_)) / (1 + z_ * z_ / n_); w_ = z_ * sqrt(q * (1 - q) / n_ + z_ * z_ / (4 * n_ * n_)) / (1 + z_ * z_ / n_); return g_ - w_, g_ + w_
for a, b, t in zip(p["top20"]["ci95"], wilson(p["top20"]["ty_le"] * K, K), ("dưới", "trên")): so("KTC Wilson của tỷ lệ phát hiện, cận " + t, a, b)
if "ci95_hm" in c:   # Hanley–McNeil trên thang logit
    a = auc(C); q1, q2 = a / (2 - a), 2 * a * a / (1 + a); e = 1.959963984540054 * sqrt((a * (1 - a) + (K - 1) * (q1 - a * a) + (N - K - 1) * (q2 - a * a)) / (K * (N - K))) / (a * (1 - a)); l = math.log(a / (1 - a))
    for w_, b, t in zip(c["ci95_hm"], (1 / (1 + math.exp(e - l)), 1 / (1 + math.exp(-e - l))), ("dưới", "trên")): so("KTC Hanley–McNeil, cận " + t, w_, b)
dn = {a["ma"]: a for a in KQ["do_nhay"]}
for ma, ds in (("gop_dot_xuat", tap("khong_dat_gop")), ("nhom_a", tap("khong_dat_nhom_a")), ("muc_2", tap(loc=lambda v: v["muc_dinh_vi"] == 1)), ("giap_ranh", tap(loc=lambda v: v["giap_ranh"] is not True))):
    so("Độ nhạy: " + dn[ma]["ten"] + " (n)", dn[ma]["n"], len(ds), 0); so("Độ nhạy: " + dn[ma]["ten"] + " (AUC)", dn[ma].get("auc"), auc(ds))
print(json.dumps(ra, ensure_ascii=False))

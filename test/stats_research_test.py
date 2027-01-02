# SPEC-018 mục 4.9: run_research_validation trên KẾT CỤC GIẢ, đối chiếu cách tính độc lập. Chạy: python test/stats_research_test.py
import itertools, json, math, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."))
if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8")
import numpy as np, scipy.stats as st
import stats_core as S

# 1) AUC cụm phải trùng từng số với bản bootstrap cũ (cùng seed), kể cả khi có điểm trùng
r = np.random.RandomState(1); y = (r.rand(150) < .2).astype(int); s = np.round(r.rand(150) + .2 * y, 1); g = r.randint(0, 25, 150).astype(str)
a, ci, n = S._auc_boot_ci(y, s, 300, np.random.RandomState(42), groups=g); m = S._auc_cum(y, s, g, 300, 42)
assert abs(a - m["auc"]) < 1e-12 and np.allclose(ci, m["ci95"], atol=1e-12) and n == m["n_lap_hop_le"], (a, ci, n, m)

# 2) Fisher 3 x 2 đối chiếu tổ hợp nguyên (không dùng scipy)
def tay(o):
    n = [int(x) for x in o.sum(1)]; k = int(o[:, 1].sum()); w = lambda v: math.prod(math.comb(a, b) for a, b in zip(n, v)); w0 = w([int(x) for x in o[:, 1]])
    return sum(w(v) for v in itertools.product(*[range(a + 1) for a in n]) if sum(v) == k and w(v) <= w0) / math.comb(sum(n), k)
for o in ([[10, 0], [8, 2], [3, 5]], [[30, 1], [20, 1], [9, 3]], [[5, 5], [5, 5], [5, 5]], [[12, 0], [12, 0], [11, 1]]):
    o = np.array(o, float); assert abs(S._fisher_3x2(o) - tay(o)) < 1e-9, (o, S._fisher_3x2(o), tay(o))

# 3) 20% điểm cao nhất: trùng ở ranh giới thì theo kỳ vọng
yy, ss = np.array([1, 0, 1, 0, 0, 0, 0, 0, 0, 1]), np.array([.9, .5, .5, .5, .5, .1, .1, .1, .1, .1])
assert S._phat_hien_top(yy, ss) == ((1 + 1 * 1 / 4) / 3, 2)

# 4) quy tắc biến cố và các phân tích
def bo(k, n=449, **sua):
    r = np.random.RandomState(7); s = r.rand(n); y = np.zeros(n, int); y[np.argsort(-(s + r.normal(0, .3, n)))[:k]] = 1
    p = [dict(cum=str(i % 134), nhom="Thấp" if v < .4 else "Trung bình" if v < .7 else "Cao", r_nc=float(v), khong_dat=int(d), khong_dat_gop=int(d), khong_dat_mau_dau=int(d), khong_dat_nhom_a=None, n_mau=1, du_nhom_a=None, muc_dinh_vi=None, giap_ranh=bool(i % 5 == 0), bien={"HQ01": float(v), "KN01": float(r.rand())}) for i, (v, d) in enumerate(zip(s, y))]
    for q in p: q.update(sua)
    p += [dict(p[0], khong_dat=None, khong_dat_gop=1, khong_dat_mau_dau=None) for _ in range(13)]
    return p
pa = lambda p: [dict(ma="kn", ten="KN", loai="phu", r_nc=[q["r_nc"] for q in p]), dict(ma="bang", ten="Bằng", loai="do_nhay", r_nc=[None if i < 100 else q["r_nc"] for i, q in enumerate(p)]),
                dict(ma="xr08_250", ten="XR08", loai="do_nhay", ly_do="không giữ"), dict(ma="w", ten="XR01 +10%", loai="trong_so", muc=10, r_nc=[q["r_nc"] for q in p]), dict(ma="w", ten="XR01 -10%", loai="trong_so", muc=10, r_nc=[None if q["r_nc"] is None else -q["r_nc"] for q in p])]
def chay(p, B=200): k = S.run_research_validation(p, pa(p), bootstrap_n=B); json.dumps(k, allow_nan=False); return k
for k, kl in ((0, "mo_ta"), (3, "khong_ket_luan"), (5, "khong_ket_luan"), (9, "khong_ket_luan"), (12, "co_tin_hieu"), (25, "co_tin_hieu"), (60, "co_tin_hieu")):
    x = chay(bo(k)); c = x["chinh"]; assert (c["ket_luan"], c["n"], c["n_khong_dat"], c["n_khong_co_ket_cuc"]) == (kl, 449, k, 13), c
    assert ("auc" in c) == (k > 0) and ("roc" in x["phu"]) == (k > 0)
    dn = {v["ma"]: v for v in x["do_nhay"]}
    assert dn["gop_dot_xuat"]["n_khong_dat"] == k + 13 and dn["bang"]["n"] == 349 and all("không áp dụng" in dn[m]["ly_do"] for m in ("mau_dau", "so_mau")) and all("ly_do" in dn[m] for m in ("so_mau", "nhom_a", "muc_2", "xr08_250")), dn
    assert ("ket_qua" in x["hoi_quy"]) == (k >= 20), x["hoi_quy"]
    if k: assert abs(x["trong_so"][0]["auc_thap"] + x["trong_so"][0]["auc_cao"] - 1) < 1e-9 and x["phu"]["auc_kn"]["auc"] == c["auc"]
    # mốc 5: dưới 5 thì không AUC nào có khoảng, kể cả khối theo bố cục Stata; từ 5 thì đủ hai khoảng
    for v in (c, dn["bang"], x["phu"]["auc_kn"]):
        if k: assert ("ci95" in v) == ("ci95_hm" in v) == ("ly_do_ktc" not in v) == (v["n_khong_dat"] >= 5), v
    assert ("roctab" in x["stata"]) == (k >= 5) and c["muc"] == ("0" if k == 0 else "1–4" if k < 5 else "5–9" if k < 10 else "từ 10") and ("vi_tri" in c) == (k == 3)
    if k: assert (x["phu"]["mann_whitney"]["p_chinh_xac"] is not None) == (x["phu"]["xu_huong"]["p_chinh_xac"] is not None) == (k < 20) and not x["phu"]["ly_do"]
    else: assert set(x["phu"]["ly_do"]) == {"so_sanh_nhom", "xu_huong", "mann_whitney", "youden", "top20"}
    if k in (3, 12): assert x["phu"]["so_sanh_nhom"]["phep"].startswith("Fisher")
    if k == 60: assert x["phu"]["so_sanh_nhom"]["phep"] == "χ²" and sum(v["khong_dat"] for v in x["phu"]["nhom"]) == 60
# bảng có ô 0: xu hướng tính tay, không được cộng 0,5
p = [dict(q, nhom=g, r_nc=.1 * i, khong_dat=int(j < k)) for i, (g, k) in enumerate(zip(S.NHOM3, (0, 1, 5))) for j, q in enumerate(bo(1)[:100])]
t = np.repeat([1., 2, 3], 100); y = np.concatenate([(np.arange(100) < k).astype(float) for k in (0, 1, 5)]); N = 300
z = ((t - t.mean()) * y).sum() / math.sqrt(y.mean() * (1 - y.mean()) * ((t - t.mean()) ** 2).sum())
x = chay(p)["phu"]["xu_huong"]; assert min(abs(abs(x["z"]) - abs(z)), abs(abs(x["z"]) - abs(z) * math.sqrt((N - 1) / N))) < 1e-9, (x, z)
# định vị Mức 3 bị loại; không có kết cục nào thì không nói "không có điểm không đạt"; mức trống ở điểm chỉ có mẫu đột xuất không chặn độ nhạy Mức 2
p = bo(20, muc_dinh_vi=1); p[0]["muc_dinh_vi"] = 3; p[-1]["muc_dinh_vi"] = None; x = chay(p); assert (x["chinh"]["n"], x["chinh"]["n_muc_3"], x["chinh"]["n_khong_co_ket_cuc"]) == (448, 1, 13) and [v for v in x["do_nhay"] if v["ma"] == "muc_2"][0]["n"] == 448, x["chinh"]
assert chay(bo(5, khong_dat=None))["chinh"]["ket_luan"] == "thieu_du_lieu"
# mọi điểm không đạt: không kết luận, hồi quy không báo đã chạy
x = chay(bo(449)); assert x["chinh"]["ket_luan"] == "mot_lop" and "ly_do" in x["hoi_quy"], x["hoi_quy"]
# xáo thứ tự điểm trong cùng dữ liệu: ước lượng điểm không đổi
p = bo(20); q = p[::-1]; assert chay(p)["chinh"]["auc"] == chay(q)["chinh"]["auc"]
# thiếu phường, thiếu R_NC, có mức định vị và nhóm A
p = bo(20); p[0]["cum"] = None; p[1]["cum"] = None; p[2]["r_nc"] = None; p[2]["nhom"] = None
for i, v in enumerate(p): v["muc_dinh_vi"] = 1 + i % 2; v["du_nhom_a"] = i % 3 > 0; v["khong_dat_nhom_a"] = v["khong_dat"] if i % 3 > 0 else None
x = chay(p); dn = {v["ma"]: v for v in x["do_nhay"]}; assert x["chinh"]["n"] == 448 and x["chinh"]["n_khong_co_diem"] == 1 and x["chinh"]["n_cum"] == 136 and dn["muc_2"]["n"] == 224 and dn["nhom_a"]["n"] == 298, (x["chinh"], dn["muc_2"], dn["nhom_a"])
k = S.run_research_validation(bo(20), pa(bo(20))); print("2.000 lần lặp:", k["metadata"]["elapsed_seconds"], "s")

# ===== SPEC-036 (5.4): đối chiếu cách tính độc lập =====
# Hanley–McNeil: viết lại từ công thức gốc, chỉ dùng math
def hm(a, m, n):
    se = math.sqrt((a*(1-a) + (m-1)*(a/(2-a) - a*a) + (n-1)*(2*a*a/(1+a) - a*a)) / (m*n)); l = math.log(a/(1-a)); w = 1.959963984540054*se/(a*(1-a)); return [math.exp(v)/(1+math.exp(v)) for v in (l-w, l+w)]
for a, m, n in ((.7, 10, 440), (.55, 5, 300), (.93, 25, 40)): assert np.allclose(S._hanley_mcneil(a, m, n), hm(a, m, n), atol=1e-12)
# p chính xác so với liệt kê MỌI cách gán nhãn
r = np.random.RandomState(5)
for _ in range(40):
    n, k = r.randint(6, 12), r.randint(1, 5); s = r.randint(0, 5, n) / 4; g = np.sort(r.randint(0, 3, n)); y = np.zeros(n, int); y[r.choice(n, k, False)] = 1
    for diem, ham in ((st.rankdata(s), lambda: S._ranksum_chinh_xac(y, s)), (g + 1., lambda: S._xu_huong_chinh_xac(np.array([[((g == i) & (y == v)).sum() for v in (0, 1)] for i in range(3) if (g == i).any()]), [i + 1 for i in range(3) if (g == i).any()]))):
        ky = k * diem.mean(); tat = [abs(diem[list(c)].sum() - ky) for c in itertools.combinations(range(n), k)]; quan = abs(diem[y == 1].sum() - ky)
        assert abs(ham() - sum(t >= quan - 1e-9 for t in tat) / len(tat)) < 1e-12, (y, s, g)
# bảng quyết định: cả hai khoảng cùng phía; AUC 0 hoặc 1 theo p; không có khoảng thì không kết luận
K = S._ket_luan
assert [K(9, 1., None, None, 0), K(10, .8, [.6, .9], [.55, .9], 0), K(10, .8, [.6, .9], [.49, .9], 0), K(10, .8, [.49, .9], [.6, .9], 0), K(10, .2, [.1, .4], [.1, .45], 0), K(10, .2, [.1, .4], [.1, .51], 0), K(10, 1., None, None, .049), K(10, 0., None, None, .049), K(10, 1., None, None, .05), K(10, .8, [None, None], [.6, .9], 0)] == \
    ["khong_ket_luan", "co_tin_hieu", "chua_xac_dinh", "chua_xac_dinh", "nguoc_chieu", "chua_xac_dinh", "co_tin_hieu", "nguoc_chieu", "chua_xac_dinh", "chua_xac_dinh"]
def tach_han(k, dau=1):   # k điểm không đạt có R_NC cao nhất (dau = 1) hoặc thấp nhất
    p = bo(k)[:449]
    for i, q in enumerate(sorted(p, key=lambda q: -dau * q["r_nc"])): q["khong_dat"] = int(i < k)
    return chay(p)
for k in (12, 25): assert [tach_han(k, d)["chinh"]["ket_luan"] for d in (1, -1)] == ["co_tin_hieu", "nguoc_chieu"]
x = tach_han(12); assert "ci95" not in x["chinh"] and "0 hoặc 1" in x["chinh"]["ly_do_ktc"] and "roctab" not in x["stata"] and x["phu"]["top20"]["ty_le"] == 1
# vị trí từng điểm khi có 1–4 điểm không đạt; điểm không đạt thiếu R_NC được đếm riêng; đồng hạng
p = bo(0)[:100]; cao = sorted(range(100), key=lambda i: -p[i]["r_nc"])
for h in (0, 9, 49): p[cao[h]]["khong_dat"] = 1
p[cao[10]]["r_nc"] = p[cao[9]]["r_nc"]; p[cao[99]].update(r_nc=None, nhom=None, khong_dat=1); c = chay(p)["chinh"]
assert sorted((v["hang"], v["cung_hang"], v["i"]) for v in c["vi_tri"]) == [(1, 1, cao[0]), (10, 2, cao[9]), (50, 1, cao[49])] and c["n_khong_dat_bi_loai"] == 1, c
# ví dụ của đề cương: nhóm 10 điểm đồng hạng có 2 điểm không đạt, 5 điểm nằm trong mốc thì tính 1; khoảng Wilson
s = np.r_[np.full(5, .9), np.full(10, .5), np.full(35, .1)]; y = np.zeros(50, int); y[[0, 6, 7, 40]] = 1
d = S.pd.DataFrame(dict(y=y, s=s, cum="a", nhom="Cao")); t = S._nghien_cuu_phu(d)["top20"]; assert t["ty_le"] == .5 and t["so_diem"] == 10 and np.allclose(t["ci95"], st.binomtest(2, 4).proportion_ci(method="wilson"), atol=1e-9), t
assert "một nhóm" in S._nghien_cuu_phu(d)["ly_do"]["xu_huong"]
print("✅ stats_research: tất cả đạt")

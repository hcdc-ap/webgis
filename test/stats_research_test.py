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
for k, kl in ((0, "mo_ta"), (1, "khong_ket_luan"), (9, "khong_ket_luan"), (10, "tham_do"), (60, "tham_do")):
    x = chay(bo(k)); c = x["chinh"]; assert (c["ket_luan"], c["n"], c["n_khong_dat"], c["n_khong_co_ket_cuc"]) == (kl, 449, k, 13), c
    assert ("auc" in c) == (k > 0) and ("roc" in x["phu"]) == (k > 0)
    dn = {v["ma"]: v for v in x["do_nhay"]}
    assert dn["gop_dot_xuat"]["n_khong_dat"] == k + 13 and dn["bang"]["n"] == 349 and "trùng" in dn["mau_dau"]["ly_do"] and all("ly_do" in dn[m] for m in ("so_mau", "nhom_a", "muc_2", "xr08_250")), dn
    assert ("ket_qua" in x["hoi_quy"]) == (k >= 20), x["hoi_quy"]
    if k: assert abs(x["trong_so"][0]["auc_thap"] + x["trong_so"][0]["auc_cao"] - 1) < 1e-9 and x["phu"]["auc_kn"]["auc"] == c["auc"]
    if k in (1, 10): assert x["phu"]["so_sanh_nhom"]["phep"].startswith("Fisher")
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
print("✅ stats_research: tất cả đạt")

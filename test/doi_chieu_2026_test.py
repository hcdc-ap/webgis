# SPEC-026 mục 5.5: sổ Excel tự động cho R, R_NC và kiểm chứng phải khớp webapp trên dữ liệu GIẢ, xuất bằng đúng hàm của app.js. Cần Node và Excel trên Windows.
# Chạy: python test/doi_chieu_2026_test.py
import json, os, re, subprocess, sys, tempfile
GOC = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); sys.path[:0] = [GOC, os.path.join(GOC, "tools")]
if hasattr(sys.stdout, "reconfigure"): sys.stdout.reconfigure(encoding="utf-8")
import doi_chieu_2_nguoi as T, stats_core as S
CHUNG = r"""
const fs = require('fs'), vm = require('vm'), SC = require('./scoring-core.js'), src = fs.readFileSync('app.js', 'utf8').replace(/\r\n/g, '\n');
const ham = (t) => { const i = src.search(new RegExp('        (async )?function ' + t + '\\(')); return src.slice(i, src.indexOf('\n        }\n', i) + 11); };
let csv = ''; const g = { ScoringCore: SC, PlannerCore: require('./planner-core.js'), Date, Blob: class { constructor(x) { csv = x[0]; } }, URL: { createObjectURL: () => '' }, document: { createElement: () => ({ click() {} }) } }; vm.createContext(g);
const vao = JSON.parse(fs.readFileSync(0, 'utf8'));
"""
DIEM = CHUNG + r"""
let a = vao.seed; const r = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }, th = (p, v) => (r() < p ? null : v), so = (x) => Number(x.toFixed(1));
const W = { KN01: .2, KN02: .15, KN03: .05, KN04: .05, KN06: .15, KN07: .1, HQ01: .15, HQ02: .05, DBP01: .05, DBP02: .05 }, w = Object.keys(W).sort().map((c) => ({ ma_tieu_chi: c, w_toan_cuc: W[c] }));
const points = Array.from({ length: 200 }, (_, i) => ({ diem_id: 'G' + i, uoc_luong: r() < .05 ? ['KN03'] : [], vi_tri_mang: th(.05, ['Đầu', 'Giữa', 'Cuối'][Math.floor(r() * 3)]), ap_luc_yeu: th(.05, r() < .3), water_age_gio: th(.6, so(r() * 90)), qua_be_chua: th(.03, r() < .4), ty_le_gieng: th(vao.gieng, so(r() * 40)), nguon_gieng: r() < .3,
  mat_do_dan_cu: r() * 20000, gan_co_so_nhay_cam: r() < .3, vung_mu: th(.4, r() < .2), khoang_cach_diem: r() * 2000, tuoi_ong_nam: 12, ma_xa: ['70100001', '71100001', '71700001'][i % 3], muc_dinh_vi: i % 40 === 5 ? 3 : 1, loai_mau: i % 45 === 9 ? 'NGHD' : 'HGD' }));
const kq = SC.chamBoDuLieu(points, w, ['KN01', 'KN02', 'HQ01', 'DBP01']); kq.nguong = { XR02: 10, XR08: 500, HQ02: 300 };
g.ncChay = (t, f) => f(); g.ncGhiCham = async () => {}; g.ncTaiVaCham = async () => ({ kq, points }); vm.runInContext(ham('ncXuatCsv') + ';this.f=ncXuatCsv;', g);
g.f().then(() => { fs.writeFileSync(vao.tep, csv); if (kq.bo_cung_gia_tri.join() !== 'KN04' || !kq.bo_muc3 || !kq.bo_gieng) throw new Error('du lieu thu thieu truong hop'); console.log(JSON.stringify(kq.diem)); });
"""
KIEM = CHUNG + r"""
g.x = vao; vm.runInContext('let ncKiem = { kq: x.kq, points: x.points, vao: x.vao, dn: { phuong_an: [] } };' + ham('ncXuatKiemChung') + ';ncXuatKiemChung();', g); fs.writeFileSync(vao.tep, csv); console.log('{}');
"""
def node(ma, vao): return json.loads(subprocess.run(["node", "-e", ma], cwd=GOC, input=json.dumps(vao), capture_output=True, encoding="utf-8", check=True).stdout)

with tempfile.TemporaryDirectory(prefix="dc 'x ") as d:   # tên có dấu nháy và khoảng trắng
    def chay(ten, mong=0):
        ra = os.path.join(d, ten + "_ra"); rc = T.main(["tu-dong", os.path.join(d, ten + ".csv"), "--nguoi-2", "B", "--ra", ra]); bb = open(os.path.join(ra, "bien_ban_doi_chieu.md"), encoding="utf-8").read()
        assert rc == mong, bb; assert "CHỜ NGƯỜI THỨ HAI KIỂM CHỨNG" in bb and "Stata" not in bb and "Chưa đối chiếu được bằng Excel" in bb, bb; return ra, bb
    diem = None
    for seed, gieng in ((1, .1), (2, .6)):   # XR07 theo tỷ lệ, rồi theo Có/Không
        ten = f"diem{seed}"; diem = node(DIEM, dict(seed=seed, gieng=gieng, tep=os.path.join(d, ten + ".csv"))); ra, bb = chay(ten)
    assert any(x["r"] is None for x in diem) and any(x["r"] is not None for x in diem), "dữ liệu thử phải có cả điểm thiếu"
    for k in (60, 12, 3, 0):   # χ², Fisher–Freeman–Halton và p xu hướng chính xác, dưới 5 điểm thì không có khoảng, không có điểm không đạt
        co = sorted((i for i, x in enumerate(diem) if x["r_nc"] is not None), key=lambda i: -diem[i]["r_nc"]); xau = set(co[::max(1, len(co) // k)][:k // 2] + co[: k - k // 2]) if k else set()
        vao = [dict(cum=str(i % 30), nhom=x["nhom_nc"], r_nc=x["r_nc"], khong_dat=None if i % 40 == 7 else int(i in xau), khong_dat_gop=0, khong_dat_mau_dau=0, khong_dat_nhom_a=None, n_mau=1, du_nhom_a=None, muc_dinh_vi=3 if i % 50 == 3 else 1, giap_ranh=False, bien={}) for i, x in enumerate(diem)]
        kq = S.run_research_validation(vao, [], bootstrap_n=50); kq.update(khoa={"id": "L"}, bo_sung=False, xr08_khong_xet_man=False)
        node(KIEM, dict(kq=kq, vao=vao, points=[{"diem_id": f"G{i}"} for i in range(len(vao))], tep=os.path.join(d, f"kiem{k}.csv"))); ra, bb = chay(f"kiem{k}")
        if k: assert kq["phu"]["so_sanh_nhom"]["phep"].startswith("χ²" if k == 60 else "Fisher"), kq["phu"]["so_sanh_nhom"]
    # người thứ hai ký sau; trùng tên thì từ chối; sổ đã có thì không ghi đè
    f, x = os.path.join(d, "kiem60.csv"), os.path.join(d, "kiem60_ra", "so_excel_kiem60.xlsx")
    assert T.main(["so-sanh", x, f, "--nguoi-1", "A", "--nguoi-2", "B", "--ra", os.path.join(d, "ky")]) == 0 and "CHỜ" not in open(os.path.join(d, "ky", "bien_ban_doi_chieu.md"), encoding="utf-8").read()
    for a in (["so-sanh", x, f, "--nguoi-1", "b ", "--nguoi-2", "B", "--ra", d], ["tu-dong", f, "--nguoi-2", "B", "--ra", os.path.join(d, "kiem60_ra")]):
        try: T.main(a); sys.exit("phải từ chối: " + a[0])
        except SystemExit as e: assert "khác nhau" in str(e) or "Đã có" in str(e), e
    # webapp sai 0,002 thì phải bị phát hiện
    t = open(f, encoding="utf-8-sig").read(); sai = re.sub(r"(# kq\.chinh\.auc,)([\d.]+)", lambda m: m[1] + str(float(m[2]) + .002), t); assert sai != t
    open(os.path.join(d, "sai.csv"), "w", encoding="utf-8").write(sai); ra, bb = chay("sai", 1); assert "chinh.auc" in bb and "lệch hoặc thiếu: 1" in bb, bb
print("✅ doi_chieu_2026: Excel khớp webapp; phát hiện lệch, thiếu người kiểm chứng, trùng tên")

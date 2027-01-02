"""Sổ Excel công thức cho bộ 2026 (SPEC-026 mục 5.5): điểm R, R_NC và kiểm chứng. Dùng qua doi_chieu_2_nguoi.py.

Sổ chỉ nhận dữ liệu THÔ trong tệp webapp xuất ra; kết quả của webapp không được chép vào sổ.
"""
import csv, hashlib
from openpyxl import Workbook, load_workbook
from openpyxl.utils import get_column_letter as L

LIEN_TUC = {"XR03", "XR04", "HQ01", "HQ03", "BP02"}   # chuẩn hóa min-max; XR07 chỉ khi dùng tỷ lệ hộ
NHOM = ["Thấp", "Trung bình", "Cao"]
CHUA_DIEM = ["phân loại bắt buộc/tùy chọn (Excel dùng phân loại webapp xuất ra)", "vị trí tối ưu của ngưỡng Jenks (Excel dùng ngưỡng webapp xuất ra)"]
CHUA_KIEM = ["khoảng tin cậy bootstrap của AUC", "p chính xác của Mann–Whitney", "sai số chuẩn DeLong", "hồi quy logistic", "AUC của các phân tích độ nhạy", "R_NC (đối chiếu bằng tệp doi_chieu_diem_nguy_co)"]
so = lambda v: None if v in ("NA", "", None) else float(v)


def doc_csv(path):
    raw = open(path, "rb").read(); dau, bang = [], []
    for r in csv.reader(raw.decode("utf-8-sig").splitlines()):
        (dau if r and r[0].startswith("# ") else bang).append(r)
    if not bang or bang[0][0] != "ma_diem": raise SystemExit("Tệp CSV không phải do webapp xuất để đối chiếu.")
    kiem = any(r[0].startswith("# kq.") for r in dau)
    return kiem, {r[0][2:]: r[1:] for r in dau}, bang[0], bang[1:], hashlib.sha256(raw).hexdigest()


def _so_moi(sha):
    wb = Workbook(); w = wb.active; w.title = "HUONG_DAN"
    for t in ["SỔ ĐỐI CHIẾU: mọi ô kết quả là công thức Excel, tính từ dữ liệu thô ở trang DU_LIEU.", "Kiểm tra công thức, KHÔNG sửa dữ liệu thô, bấm Lưu (Ctrl+S).",
              "Kết quả của webapp không nằm trong sổ này.", "SHA-256 của tệp dữ liệu:", sha]: w.append([t])
    w.column_dimensions["A"].width = 110
    return wb


def tao_excel_csv(src, out):
    kiem, dau, cot, dong, sha = doc_csv(src); wb = _so_moi(sha)
    (_so_kiem if kiem else _so_diem)(wb, dau, cot, dong); wb.save(out)
    print(f"Đã tạo {out}: {len(dong)} điểm. Mở bằng Excel rồi Lưu trước khi so sánh.")


def _so_diem(wb, dau, cot, dong):
    ma = [c[:-4] for c in cot if c.endswith("_tho")]; m, n = len(ma), len(dong); i0 = cot.index(ma[0] + "_tho"); cuoi = n + 1
    lt = LIEN_TUC | ({"XR07"} if dau.get("xr07_cach_do", [""])[0] == "ty_le" else set())
    d = wb.create_sheet("DU_LIEU"); d.append(["ma_diem"] + ma)
    pv = cot.index("pham_vi")
    for r in dong: d.append([r[0]] + [so(v) if r[pv] == "trong" else None for v in r[i0:i0 + m]])   # điểm Mức 3, giếng khoan: không tham gia
    t = wb.create_sheet("THAM_SO"); t.append(["", *ma])
    t.append(["trọng số"] + [f"=IF(AND(COUNT(DU_LIEU!{L(j+2)}2:{L(j+2)}{cuoi})>0,{L(j+2)}6={L(j+2)}7),0,{L(j+2)}9)" for j in range(m)]);   # tiêu chí cùng một giá trị: bỏ cả trọng số
    t.append(["bắt buộc"] + [int(c in dau["bat_buoc"]) for c in ma])
    t.append(["trọng số R_NC"] + [f"={L(j+2)}2" if c[:2] in ("XR", "HQ") else 0 for j, c in enumerate(ma)]); t.append(["bắt buộc R_NC"] + [f"={L(j+2)}3*({L(j+2)}4>0)" for j in range(m)])
    t.append(["nhỏ nhất"] + [f"=MIN(DU_LIEU!{L(j+2)}2:{L(j+2)}{cuoi})" for j in range(m)]); t.append(["lớn nhất"] + [f"=MAX(DU_LIEU!{L(j+2)}2:{L(j+2)}{cuoi})" for j in range(m)])
    t.append(["Jenks"] + [so(x) for x in dau["jenks_r_nc"]]); t.append(["trọng số gốc"] + [float(x) for x in dau["trong_so"]])
    k = wb.create_sheet("KET_QUA"); a, b = L(11), L(10 + m); k.append(["ma_diem", "do_phu_R", "R", "hang", "do_phu_R_NC", "R_NC", "nhom_R_NC", "R_lam_tron", "R_thap", "R_cao"] + ma)
    w = lambda h: f"THAM_SO!$B${h}:${L(m+1)}${h}"
    for i in range(2, cuoi + 1):
        x = f"${a}{i}:${b}{i}"
        diem = lambda phu, hw, hb: f'=IF(AND({phu}{i}>=0.5-1E-12,SUMPRODUCT({w(hb)}*NOT(ISNUMBER({x})))=0),SUMPRODUCT({w(hw)},{x})/SUMPRODUCT({w(hw)}*ISNUMBER({x})),"")'
        k.append([f"=DU_LIEU!A{i}", f"=IF(SUM({w(2)})=0,0,SUMPRODUCT({w(2)}*ISNUMBER({x}))/SUM({w(2)}))", diem("B", 2, 3), f'=IF(ISNUMBER(H{i}),RANK(H{i},H$2:H${cuoi}),"")',
                  f"=IF(SUM({w(4)})=0,0,SUMPRODUCT({w(4)}*ISNUMBER({x}))/SUM({w(4)}))", diem("E", 4, 5), f'=IF(ISNUMBER(F{i}),IF(F{i}<=THAM_SO!$B$8+1E-9,"Thấp",IF(F{i}<=THAM_SO!$C$8+1E-9,"Trung bình","Cao")),"")', f'=IF(ISNUMBER(C{i}),ROUND(C{i},12),"")', f'=IF(ISNUMBER(C{i}),SUMPRODUCT({w(2)},{x})/SUM({w(2)}),"")', f'=IF(ISNUMBER(C{i}),MIN(1,I{i}+1-B{i}),"")']
                 + [(f'=IF(AND(ISNUMBER(DU_LIEU!{c}{i}),THAM_SO!{c}$7>THAM_SO!{c}$6),(DU_LIEU!{c}{i}-THAM_SO!{c}$6)/(THAM_SO!{c}$7-THAM_SO!{c}$6),"")' if q in lt else f'=IF(ISNUMBER(DU_LIEU!{c}{i}),DU_LIEU!{c}{i},"")') for q, c in zip(ma, (L(j + 2) for j in range(m)))])


def _so_kiem(wb, dau, cot, dong):
    c = {x: cot.index(x) for x in ("nhom", "r_nc", "khong_dat", "muc_dinh_vi")}; n = len(dong); z = n + 1
    d = wb.create_sheet("DU_LIEU")
    d.append(["ma_diem", "nhom", "r_nc", "khong_dat", "muc_dinh_vi", "dung", "y", "s", "s_dat", "s_khong_dat", "hang", "t2_1", "do_nhay", "do_dac_hieu", "J", "nguong"])
    for i, r in enumerate(dong, 2):
        d.append([r[0], None if r[c["nhom"]] == "NA" else r[c["nhom"]], so(r[c["r_nc"]]), so(r[c["khong_dat"]]), so(r[c["muc_dinh_vi"]]), f"=IF(AND(ISNUMBER(C{i}),ISNUMBER(D{i}),E{i}<>3),1,0)",
                  f'=IF(F{i}=1,D{i},"")', f'=IF(F{i}=1,C{i},"")', f'=IF(AND(F{i}=1,D{i}=0),C{i},"")', f'=IF(AND(F{i}=1,D{i}=1),C{i},"")', f'=IF(F{i}=1,_xlfn.RANK.AVG(H{i},H$2:H${z},1),0)', f'=IF(F{i}=1,SUMPRODUCT(--(H$2:H${z}=H{i}))^2-1,0)',
                  f'=IF(F{i}=1,SUMPRODUCT((G$2:G${z}=1)*(H$2:H${z}>=H{i}))/K,0)'.replace("/K,", "/KIEM_DINH!$B$3,"), f'=IF(F{i}=1,SUMPRODUCT((G$2:G${z}=0)*(H$2:H${z}<H{i}))/(KIEM_DINH!$B$2-KIEM_DINH!$B$3),0)', f"=IF(F{i}=1,M{i}+N{i}-1,-9)", f"=IF(F{i}=1,C{i},0)"])
    g = lambda q: f"DU_LIEU!${q}$2:${q}${z}"
    k = wb.create_sheet("KIEM_DINH"); k.append(["chi_so", "gia_tri"]); o = {}
    def them(ten, ct): k.append([ten, "=" + ct]); o[ten] = f"$B${k.max_row}"; return o[ten]
    N, K = them("chinh.n", f"SUM({g('F')})"), them("chinh.n_khong_dat", f"SUM({g('G')})")
    # số điểm không đạt chỉ để biết cỡ lưới Fisher; giá trị dùng để tính vẫn là công thức ở trên
    kd = sum(1 for r in dong if so(r[c["khong_dat"]]) == 1 and so(r[c["r_nc"]]) is not None and so(r[c["muc_dinh_vi"]]) != 3)
    tong = sum(1 for r in dong if so(r[c["khong_dat"]]) is not None and so(r[c["r_nc"]]) is not None and so(r[c["muc_dinh_vi"]]) != 3)
    a = [them(f"_khong_dat_{i}", f'COUNTIFS({g("B")},"{q}",{g("G")},1)') for i, q in enumerate(NHOM)]; m = [them(f"_n_{i}", f'COUNTIFS({g("B")},"{q}",{g("F")},1)') for i, q in enumerate(NHOM)]
    u = "NORMSINV(0.975)"
    def wilson(ten, x, y):
        for i, dau_ in enumerate("-+"): them(f"{ten}.{i}", f'IF({y}=0,"",({x}/{y}+{u}^2/(2*{y}){dau_}{u}*SQRT({x}/{y}*(1-{x}/{y})/{y}+{u}^2/(4*{y}^2)))/(1+{u}^2/{y}))')
    co = [i for i, q in enumerate(NHOM) if any(r[c["nhom"]] == q and so(r[c["khong_dat"]]) is not None and so(r[c["muc_dinh_vi"]]) != 3 for r in dong)]
    for v, i in enumerate(co):
        them(f"phu.nhom.{v}.n", m[i]); them(f"phu.nhom.{v}.khong_dat", a[i]); them(f"phu.nhom.{v}.ty_le", f"{a[i]}/{m[i]}"); wilson(f"phu.nhom.{v}.ci95", a[i], m[i])
    if not 0 < kd < tong: return
    R1 = them("_tong_hang_khong_dat", f"SUMPRODUCT(({g('G')}=1)*{g('K')})"); A = them("chinh.auc", f"({R1}-{K}*({K}+1)/2)/({K}*({N}-{K}))")
    q = f"({A}*(1-{A})+({K}-1)*({A}/(2-{A})-{A}^2)+({N}-{K}-1)*(2*{A}^2/(1+{A})-{A}^2))"; se = them("_se_hanley", f"SQRT({q}/({K}*({N}-{K})))")
    for i, dau_ in enumerate("-+"): them(f"chinh.ci95_hm.{i}", f'IF(OR({K}<5,{A}<=1E-12,{A}>=1-1E-12),"",1/(1+EXP(-(LN({A}/(1-{A})){dau_}{u}*{se}/({A}*(1-{A}))))))')
    if len(co) > 1:
        kv = them("phu.so_sanh_nhom.ky_vong_nho_nhat", f"MIN({','.join(f'{m[i]}*{x}/{N}' for i in co for x in (K, f'({N}-{K})'))})")
        chi = them("_chi2", "+".join(f"({a[i]}-{m[i]}*{K}/{N})^2/({m[i]}*{K}/{N})+(({m[i]}-{a[i]})-{m[i]}*({N}-{K})/{N})^2/({m[i]}*({N}-{K})/{N})" for i in co))
        if kd <= 150:   # lưới (a, b): mọi bảng cùng tổng biên, xác suất siêu bội
            f = wb.create_sheet("FISHER"); lc = lambda p, q: f"GAMMALN({p}+1)-GAMMALN({q}+1)-GAMMALN({p}-{q}+1)"; x = lambda s: "KIEM_DINH!" + s
            f["A1"] = f"={lc(x(N), x(K))}"
            for i in range(kd + 1): f.cell(1, i + 2, i); f.cell(i + 2, 1, i)
            for i in range(kd + 1):
                for j in range(kd + 1 - i):
                    p, q = f"$A{i+2}", f"{L(j+2)}$1"; r = f"({x(K)}-{p}-{q})"
                    f.cell(i + 2, j + 2, f'=IF(OR({p}>{x(m[0])},{q}>{x(m[1])},{r}<0,{r}>{x(m[2])}),0,EXP({lc(x(m[0]), p)}+{lc(x(m[1]), q)}+{lc(x(m[2]), r)}-$A$1))')
            luoi = f"FISHER!$B$2:${L(kd+2)}${kd+2}"; p0 = them("_p_bang_quan_sat", f"INDEX({luoi},{a[0]}+1,{a[1]}+1)"); fi = them("_p_fisher", f"MIN(1,SUMPRODUCT(({luoi}<={p0}*(1+1E-7))*{luoi}))")
        else: fi = '""'
        them("phu.so_sanh_nhom.thong_ke", f'IF({kv}<5,"",{chi})'); them("phu.so_sanh_nhom.p", f"IF({kv}<5,{fi},CHIDIST({chi},{len(co)-1}))")
        tb = f"(({m[0]}+2*{m[1]}+3*{m[2]})/{N})"; sxx = them("_sxx", "+".join(f"{m[i]}*({i+1}-{tb})^2" for i in range(3)))
        zt = them("phu.xu_huong.z", f"({'+'.join(f'({i+1}-{tb})*{a[i]}' for i in range(3))})/SQRT({K}/{N}*(1-{K}/{N})*{sxx})"); px = them("phu.xu_huong.p_xap_xi", f"2*NORMSDIST(-ABS({zt}))")
        if kd < 20:   # cộng xác suất mọi bảng lệch khỏi kỳ vọng ít nhất bằng bảng quan sát, trên cùng lưới FISHER
            ha, hb = f"FISHER!$A$2:$A${kd+2}", f"FISHER!$B$1:${L(kd+2)}$1"; lech = lambda p, q: f"ABS({N}*({p}+2*{q}+3*({K}-{p}-{q}))-{K}*({m[0]}+2*{m[1]}+3*{m[2]}))"
            px = them("phu.xu_huong.p_chinh_xac", f"SUMPRODUCT(({lech(ha, hb)}>={lech(a[0], a[1])}-1E-6)*{luoi})")
        them("phu.xu_huong.p", px)
    U = them("phu.mann_whitney.u", f"{A}*{K}*({N}-{K})"); zu = them("_z_mann_whitney", f"({U}-{K}*({N}-{K})/2)/SQRT({K}*({N}-{K})/12*({N}+1-SUM({g('L')})/({N}*({N}-1))))")
    them("phu.mann_whitney.p_xap_xi", f"2*NORMSDIST(-ABS({zu}))"); them("phu.mann_whitney.trung_vi_khong_dat", f"MEDIAN({g('J')})"); them("phu.mann_whitney.trung_vi_dat", f"MEDIAN({g('I')})")
    J = them("_J", f"MAX({g('O')})"); T = them("phu.youden.nguong", f'IF({J}<=1E-12,"",SUMPRODUCT(MAX(({g("O")}>={J}-1E-12)*{g("P")})))')
    for ten, y, ss, mau in (("do_nhay", 1, ">=", K), ("do_dac_hieu", 0, "<", f"({N}-{K})")):
        x = them(f"_{ten}", f'IF({T}="",0,SUMPRODUCT(({g("G")}={y})*({g("H")}{ss}{T})))'); them(f"phu.youden.{ten}", f'IF({T}="","",{x}/{mau})'); wilson(f"phu.youden.{ten}_ci95", x, mau)
    k20 = them("phu.top20.so_diem", f"ROUNDUP(0.2*{N}-1E-9,0)"); t = them("_nguong_20", f"LARGE({g('H')},{k20})"); s = f"ISNUMBER({g('H')})"
    them("phu.top20.ty_le", f"(SUMPRODUCT(({g('G')}=1)*({g('H')}>{t}))+SUMPRODUCT(({g('G')}=1)*({g('H')}={t}))*({k20}-SUMPRODUCT({s}*({g('H')}>{t})))/SUMPRODUCT({s}*({g('H')}={t})))/{K}")
    wilson("phu.top20.ci95", f"({o['phu.top20.ty_le']}*{K})", K)
    k.column_dimensions["A"].width = 38


def so_lieu_csv(xlsx, src):
    """(kết quả Excel, kết quả webapp, danh sách chưa đối chiếu, sha)."""
    kiem, dau, cot, dong, sha = doc_csv(src); wb = load_workbook(xlsx, data_only=True)
    if wb["HUONG_DAN"]["A5"].value != sha: raise SystemExit("Sổ Excel không được tạo từ đúng tệp dữ liệu này (khác SHA-256).")
    ten = "KIEM_DINH" if kiem else "KET_QUA"
    if ten not in wb.sheetnames or wb[ten]["B2"].value is None: raise SystemExit("Sổ Excel chưa được tính: mở bằng Excel, bấm Lưu rồi chạy lại.")
    sach = lambda v: None if v in ("", None, "NA") else v
    if kiem:
        a = {r[0]: sach(r[1]) for r in wb[ten].iter_rows(min_row=2, max_col=2, values_only=True) if r[0] and not r[0].startswith("_")}
        w = {k_[3:]: v[0] for k_, v in dau.items() if k_.startswith("kq.")}
        return a, {x: so(w[x]) if x in w else None for x in a}, CHUA_KIEM, sha
    cs = ["do_phu_R", "R", "hang", "do_phu_R_NC", "R_NC", "nhom_R_NC", None, "R_thap", "R_cao"]; a, b = {}, {}
    for r, q in zip(wb[ten].iter_rows(min_row=2, max_col=10, values_only=True), dong):
        for i, x in enumerate(cs):
            if not x: continue
            v = q[cot.index(x)]; a[f"{r[0]}.{x}"] = sach(r[i + 1]); b[f"{q[0]}.{x}"] = sach(v) if x == "nhom_R_NC" else so(v)
    return a, b, CHUA_DIEM, sha

"""Đối chiếu hai lần tính độc lập: Delphi (KAMET, I-CVI), AHP, điểm R và R_NC, kiểm chứng (SPEC-018, 026; đề cương: lệch tuyệt đối <= 0,001).

Tự động (cần Excel trên Windows): tạo sổ công thức, cho Excel tính, so sánh, ghi biên bản.
  python tools/doi_chieu_2_nguoi.py tu-dong TEP --nguoi-2 "Người chạy webapp" [--ra thu_muc]
TEP là doi_chieu_*.json (Delphi, AHP), doi_chieu_diem_nguy_co_*.csv (R, R_NC) hoặc kiem_chung_2026_*.csv (kiểm định).
Chưa có --nguoi-1 thì biên bản ghi CHỜ NGƯỜI THỨ HAI KIỂM CHỨNG. Người đó tự mở sổ, kiểm tra, Lưu, rồi chạy `so-sanh` với tên mình.

Người 2 (công cụ web): bấm "Xuất đối chiếu" -> doi_chieu_*.json (phiếu thô chỉ có mã chuyên gia + kết quả của công cụ).
Người 1 (Excel):
  python tools/doi_chieu_2_nguoi.py tao-excel doi_chieu.json nguoi1.xlsx
      Sổ Excel chỉ có dữ liệu thô và CÔNG THỨC, không có kết quả của người 2. Mở bằng Excel, kiểm tra, Lưu.
So sánh:
  python tools/doi_chieu_2_nguoi.py so-sanh nguoi1.xlsx doi_chieu.json --nguoi-1 MA1 --nguoi-2 MA2 [--ra thu_muc]
      Ghi bang_doi_chieu.csv và bien_ban_doi_chieu.md; mã thoát 1 nếu có chỉ số lệch hoặc thiếu.
"""
import argparse, csv, hashlib, json, os, subprocess, sys
from datetime import datetime
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter as L

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from doi_chieu_2026 import so_lieu_csv, tao_excel_csv

NGUONG_LECH = 0.001
RI = [0, 0, 0.58, 0.90, 1.12, 1.24, 1.32, 1.41, 1.45, 1.49, 1.51]
SHEETS = [("CT1", 1, "can_thiet"), ("CT2", 2, "can_thiet"), ("PH2", 2, "phu_hop"), ("KT2", 2, "kha_thi"), ("KN2", 2, "kha_nang_do")]
KAMET = ["n_chuyen_gia", "mdqi", "mqi", "qqi", "vqi", "doi_toi_da", "icvi", "mqi_kha_thi", "ty_le_chua_co_dl", "de_xuat"]


def doc(path):
    raw = open(path, "rb").read()
    return json.loads(raw.decode("utf-8-sig")), hashlib.sha256(raw).hexdigest()


def nhom_ahp(criteria):
    """{khóa ma trận: [mã theo thứ tự]} và {nhóm: [mã]} từ các tiêu chí giữ lại."""
    byg = {}
    for c in criteria:
        if c["trang_thai"] == "giu_lai":
            byg.setdefault(c["nhom"], []).append(c["ma_tieu_chi"])
    can = {"GROUP": list(byg)} if len(byg) >= 2 else {}
    can.update({g: ms for g, ms in byg.items() if len(ms) >= 2})
    return can, byg


def tao_excel(src, out):
    if src.lower().endswith(".csv"):
        return tao_excel_csv(src, out)
    goi, sha = doc(src)
    d = goi["du_lieu"]
    crit, resp = d["criteria"], d["responses"]
    if not any(r["vong"] == 2 for r in resp):
        raise SystemExit("Chưa có phiếu vòng 2: chưa đối chiếu được.")
    experts = sorted({r["ma_chuyen_gia"] for r in resp})
    diem = {(r["vong"], r["ma_chuyen_gia"], r["ma_tieu_chi"]): r for r in resp}
    wb = Workbook(); dam = Font(bold=True)
    ws = wb.active; ws.title = "HUONG_DAN"
    for t in ["SỔ TÍNH NGƯỜI 1: các ô kết quả là công thức Excel, tính từ dữ liệu thô ở các trang CT1, CT2, PH2, KT2, KN2, AHP_*.",
              "Kiểm tra công thức, KHÔNG sửa dữ liệu thô, bấm Lưu (Ctrl+S) rồi giao lại tệp.",
              "CT = cần thiết, PH = phù hợp, KT = khả thi, KN = khả năng đo lường; số 1/2 là vòng.", "SHA-256 của tệp dữ liệu:", sha]:
        ws.append([t])
    ws.column_dimensions["A"].width = 110

    for ten, vong, cot in SHEETS:
        s = wb.create_sheet(ten); s.append(["Chuyên gia"] + [c["ma_tieu_chi"] for c in crit])
        for e in experts:
            s.append([e] + [(diem.get((vong, e, c["ma_tieu_chi"])) or {}).get(cot) for c in crit])
    e1 = len(experts) + 1

    k = wb.create_sheet("KAMET"); k.append(["ma_tieu_chi", "nhom"] + KAMET + ["so_bo", "so_roi_xa"])
    n = len(crit)
    for i, c in enumerate(crit):
        r, col = i + 2, L(i + 2)
        g = {t: f"{t}!${col}$2:${col}${e1}" for t, _, _ in SHEETS}
        cap = f"ISNUMBER({g['CT1']})*ISNUMBER({g['CT2']})"
        k.append([c["ma_tieu_chi"], c["nhom"],
                  f"=COUNT({g['CT2']})", f"=MEDIAN({g['CT2']})", f"=AVERAGE({g['CT2']})",
                  f"=(QUARTILE({g['CT2']},3)-QUARTILE({g['CT2']},1))/2",
                  f"=SUMPRODUCT({cap}*({g['CT1']}<>{g['CT2']}))/SUMPRODUCT({cap})*100",
                  "=" + "".join(f"IF(SUMPRODUCT({cap}*(ABS({g['CT1']}-{g['CT2']})={m}))>0,{m}," for m in (4, 3, 2, 1)) + "0))))",
                  f'=IF(COUNT({g["PH2"]})<6,"",COUNTIF({g["PH2"]},">=4")/COUNT({g["PH2"]}))',
                  f"=AVERAGE({g['KT2']})", f"=COUNTIF({g['KN2']},1)/COUNT({g['KN2']})",
                  f'=IF(A{r}="KN09","du_tru",M{r})',   # XR09 luôn dự trữ trong kỳ này (đề cương 2.5.1)
                  # thứ tự xét: dưới 6 trả lời -> KAMET (Bảng 1.3) -> I-CVI -> khả thi / dữ liệu
                  f'=IF(OR(C{r}<6,I{r}=""),"du_tru",IF(F{r}>0.5,"khong_dong_thuan",IF(E{r}<3.5,"loai",'
                  f'IF(AND(G{r}>=15,N{r}>=2),"khong_dong_thuan",IF(ROUND(I{r},2)<0.78,"loai",IF(OR(J{r}<3.5,K{r}>0.5),"du_tru","giu_lai"))))))',
                  # số người đổi từ 2 mức trở lên và rời xa trung vị vòng 2
                  f"=SUMPRODUCT({cap}*(ABS({g['CT2']}-{g['CT1']})>=2)*(ABS({g['CT2']}-D{r})>ABS({g['CT1']}-D{r})))"])
    k[f"A{n+3}"] = "scvi_ave"; k[f"B{n+3}"] = f'=IFERROR(AVERAGEIF(L2:L{n+1},"giu_lai",I2:I{n+1}),"")'

    can, byg = nhom_ahp(crit)
    subs = {(s["ma_chuyen_gia"], s["ma_tran_key"]): s for s in sorted(d["submissions"], key=lambda s: s.get("lan_nop") or 1)}   # lần nộp cuối
    # chuyên gia có đủ mọi ma trận đúng bộ tiêu chí; CR từng người tính bằng công thức, người CR > 0,10 không được gộp
    hoi_dong = {r["ma_chuyen_gia"] for r in resp if r["vong"] == 1} & {r["ma_chuyen_gia"] for r in resp if r["vong"] == 2}
    du = [e for e in sorted({x[0] for x in subs} & hoi_dong) if can and all(
        (e, key) in subs and sorted(i["ma_tieu_chi"] for i in subs[e, key]["items"]) == sorted(ms) for key, ms in can.items())]
    if du:
        hl = wb.create_sheet("AHP_HOP_LE"); hl.append(["Chuyên gia"] + [f"CR_{key}" for key in can] + ["Hợp lệ"])
        w = wb.create_sheet("TRONG_SO"); w.append(["ma_tran", "ma", "trong_so", "lambda_max", "ci", "cr"])
        vi_tri = {}

        def trong_so(s, r0, m):
            """Ma trận m×m ở B(r0+1)..: thêm cột trọng số, A·w/w và CR; trả ô (trọng số đầu, lambda, ci, cr)."""
            cw, cl = L(m + 2), L(m + 3); r1, r2 = r0 + 1, r0 + m
            s[f"{cw}{r0}"], s[f"{cl}{r0}"] = "w", "(A·w)/w"
            for i in range(m):
                r = r1 + i
                s[f"{cw}{r}"] = "=(" + "+".join(f"{L(2+j)}{r}/SUM({L(2+j)}${r1}:{L(2+j)}${r2})" for j in range(m)) + f")/{m}"
                s[f"{cl}{r}"] = "=(" + "+".join(f"{L(2+j)}{r}*{cw}{r1+j}" for j in range(m)) + f")/{cw}{r}"
            x = r2 + 1
            s[f"A{x}"], s[f"B{x}"] = "lambda_max", f"=AVERAGE({cl}{r1}:{cl}{r2})"
            s[f"C{x}"], s[f"D{x}"] = "ci", f"=(B{x}-{m})/{m-1}"
            ri = RI[min(m, 11) - 1]
            s[f"E{x}"], s[f"F{x}"] = "cr", (f"=D{x}/{ri}" if ri else "=0")
            return cw, r1, x

        for ki, (key, ms) in enumerate(can.items()):
            s = wb.create_sheet("AHP_" + key); m, buoc, cr = len(ms), len(ms) + 3, []
            for t, e in enumerate(du):
                r0 = 1 + t * buoc; sub = subs[e, key]; pos = [[i["ma_tieu_chi"] for i in sub["items"]].index(c) for c in ms]
                s[f"A{r0}"] = e; s[f"A{r0}"].font = dam
                for i in range(m):
                    s[f"A{r0+1+i}"] = ms[i]; s[f"{L(2+i)}{r0}"] = ms[i]
                    for j in range(m):
                        s[f"{L(2+j)}{r0+1+i}"] = float(sub["matrix"][pos[i]][pos[j]])
                x = trong_so(s, r0, m)[2]
                hl[f"{L(2+ki)}{t+2}"] = f"=AHP_{key}!F{x}"
            r0 = 1 + len(du) * buoc; s[f"A{r0}"] = "TỔNG HỢP (trung bình nhân)"; s[f"A{r0}"].font = dam
            for i in range(m):
                s[f"A{r0+1+i}"] = ms[i]; s[f"{L(2+i)}{r0}"] = ms[i]
                for j in range(m):
                    o = [f"AHP_HOP_LE!${L(len(can)+2)}${t+2}*LN({L(2+j)}{2+t*buoc+i})" for t in range(len(du))]
                    s[f"{L(2+j)}{r0+1+i}"] = "=EXP((" + "+".join(o) + f")/SUM(AHP_HOP_LE!${L(len(can)+2)}$2:${L(len(can)+2)}${len(du)+1}))"
            cw, r1, x = trong_so(s, r0, m)
            for i, c in enumerate(ms):
                vi_tri[key, c] = f"AHP_{key}!{cw}{r1+i}"
                w.append([key, c, f"={vi_tri[key, c]}"] + ([f"=AHP_{key}!B{x}", f"=AHP_{key}!D{x}", f"=AHP_{key}!F{x}"] if i == 0 else []))
        for t, e in enumerate(du):
            hl[f"A{t+2}"] = e
            hl[f"{L(len(can)+2)}{t+2}"] = f"=IF(MAX(B{t+2}:{L(len(can)+1)}{t+2})<=0.1+1E-9,1,0)"
        for g, ms in byg.items():
            for c in ms:
                w.append(["TOAN_CUC", c, "=" + vi_tri.get(("GROUP", g), "1") + "*" + vi_tri.get((g, c), "1")])
        w.append(["SO_CHUYEN_GIA", "hop_le", f"=SUM(AHP_HOP_LE!{L(len(can)+2)}2:{L(len(can)+2)}{len(du)+1})"])
    for s in wb:
        s.freeze_panes = None if s.title in ("HUONG_DAN",) or s.title.startswith("AHP_") else "B2"
    wb.save(out)
    print(f"Đã tạo {out}: {len(experts)} chuyên gia, {n} tiêu chí" + (f", {len(du)} bộ ma trận AHP." if du else ", chưa có AHP.") + " Mở bằng Excel rồi Lưu trước khi so sánh.")


def ket_qua_excel(path, sha):
    wb = load_workbook(path, data_only=True)
    if wb["HUONG_DAN"]["A5"].value != sha:
        raise SystemExit("Sổ Excel không được tạo từ đúng tệp dữ liệu này (khác SHA-256).")
    k, out = wb["KAMET"], {}
    if k["C2"].value is None:
        raise SystemExit("Sổ Excel chưa được tính: mở bằng Excel, bấm Lưu rồi chạy lại.")
    for row in k.iter_rows(min_row=2, values_only=True):
        if row[0] == "scvi_ave": out["scvi_ave"] = row[1]
        elif row[0]:
            for ten, v in zip(KAMET, row[2:]): out[f"kamet.{row[0]}.{ten}"] = v
            out[f"kamet.{row[0]}.so_roi_xa"] = row[13]
    if "TRONG_SO" in wb.sheetnames:
        for key, ma, tw, lam, ci, cr in wb["TRONG_SO"].iter_rows(min_row=2, max_col=6, values_only=True):
            out[f"ahp.{key}.{ma}"] = tw
            if lam is not None: out.update({f"ahp.{key}.lambda_max": lam, f"ahp.{key}.ci": ci, f"ahp.{key}.cr": cr})
    return {a: (None if b == "" else b) for a, b in out.items()}


def ket_qua_web(goi):
    kq, out = goi["ket_qua"], {"scvi_ave": goi["ket_qua"]["scvi_ave"]}
    for r in kq["kamet"]:
        for ten in KAMET + ["so_roi_xa"]: out[f"kamet.{r['ma_tieu_chi']}.{ten}"] = r[ten]
    if kq["ahp"]:
        for key, m in kq["ahp"]["matrixResults"].items():
            for ma, tw in zip(m["codes"], m["weights"]): out[f"ahp.{key}.{ma}"] = tw
            out.update({f"ahp.{key}.lambda_max": m["lambdaMax"], f"ahp.{key}.ci": m["ci"], f"ahp.{key}.cr": m["cr"]})
        for r in kq["ahp"]["globalWeights"]: out[f"ahp.TOAN_CUC.{r['ma_tieu_chi']}"] = r["w_toan_cuc"]
        out["ahp.SO_CHUYEN_GIA.hop_le"] = len(kq["ahp"]["hop_le"])
    return out


def so_sanh(xlsx, src, nguoi1, nguoi2, ra):
    if (nguoi1 or "").strip().lower() == nguoi2.strip().lower():
        raise SystemExit("Người 1 và người 2 phải là hai người khác nhau.")
    chua = []
    if src.lower().endswith(".csv"):
        a, b, chua, sha = so_lieu_csv(xlsx, src)
    else:
        goi, sha = doc(src); a, b = ket_qua_excel(xlsx, sha), ket_qua_web(goi)
    dong, lech = [], 0
    for ten in sorted(set(a) | set(b)):
        x, y = a.get(ten), b.get(ten)
        so = isinstance(x, (int, float)) and isinstance(y, (int, float))
        d = abs(x - y) if so else None
        dat = ten in a and ten in b and (d <= NGUONG_LECH if so else x == y)
        lech += not dat
        dong.append([ten, x, y, d, "khớp" if dat else "LỆCH"])
    os.makedirs(ra, exist_ok=True)
    with open(os.path.join(ra, "bang_doi_chieu.csv"), "w", encoding="utf-8-sig", newline="") as f:
        csv.writer(f).writerows([["chi_so", "nguoi_1_excel", "nguoi_2_cong_cu", "chenh_lech", "ket_luan"]] + dong)
    lon = max((r[3] for r in dong if r[3] is not None), default=0)
    with open(os.path.join(ra, "bien_ban_doi_chieu.md"), "w", encoding="utf-8") as f:
        f.write(f"# Biên bản đối chiếu hai lần tính\n\n- Tệp dữ liệu: {os.path.basename(src)}\n- Thời điểm: {datetime.now():%d/%m/%Y %H:%M}\n"
                + (f"- Người 1 (kiểm chứng bằng Excel): {nguoi1}\n" if nguoi1 else f"- Sổ Excel: {nguoi2} cho chạy tự động\n- **CHỜ NGƯỜI THỨ HAI KIỂM CHỨNG**: chưa có ai khác kiểm tra độc lập\n")
                + f"- Người 2 (HCDC-Sentinel): {nguoi2}\n- Công cụ: Microsoft Excel (công thức) và HCDC-Sentinel. Stata: không dùng\n- SHA-256 dữ liệu: `{sha}`\n"
                f"- Số chỉ số so sánh: {len(dong)}; khớp: {len(dong)-lech}; lệch hoặc thiếu: {lech}\n"
                f"- Chênh lệch tuyệt đối lớn nhất: {lon:.6f} (ngưỡng {NGUONG_LECH})\n- Kết luận: {'ĐẠT' if not lech else 'CHƯA ĐẠT, phải giải thích và xử lý trước khi báo cáo'}\n")
        if lech:
            f.write("\n| Chỉ số | Người 1 | Người 2 |\n|---|---|---|\n" + "".join(f"| {r[0]} | {r[1]} | {r[2]} |\n" for r in dong if r[4] == "LỆCH"))
        if chua: f.write("\n**Chưa đối chiếu được bằng Excel:** " + "; ".join(chua) + ".\n")
        f.write("\nNgười 1 ký: ....................    Người 2 ký: ....................\n")
    print(f"{len(dong)} chỉ số, {lech} lệch/thiếu, chênh lớn nhất {lon:.6f}. Kết quả ở {ra}")
    return 1 if lech else 0


def tinh_excel(path):
    """Mở sổ bằng Excel, tính lại toàn bộ rồi lưu. Đường dẫn truyền qua biến môi trường nên dấu nháy trong tên không thành lệnh."""
    ps = ("$x=New-Object -ComObject Excel.Application;$x.DisplayAlerts=$false;try{$w=$x.Workbooks.Open($env:SO_EXCEL);$x.CalculateFull();$w.Save();$w.Close($false)}"
          "finally{$x.Quit();[void][Runtime.InteropServices.Marshal]::ReleaseComObject($x)}")
    if subprocess.run(["powershell", "-NoProfile", "-Command", "$ErrorActionPreference='Stop';" + ps], env={**os.environ, "SO_EXCEL": os.path.abspath(path)}).returncode:
        raise SystemExit("Không cho Excel tính được: mở sổ bằng Excel, bấm Lưu, rồi chạy lệnh so-sanh.")


def main(argv=None):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    s = p.add_subparsers(dest="lenh", required=True)
    t = s.add_parser("tao-excel"); t.add_argument("du_lieu"); t.add_argument("xlsx")
    c = s.add_parser("so-sanh"); c.add_argument("xlsx"); c.add_argument("du_lieu")
    c.add_argument("--nguoi-1"); c.add_argument("--nguoi-2", required=True); c.add_argument("--ra", default="doi_chieu")
    d = s.add_parser("tu-dong"); d.add_argument("du_lieu"); d.add_argument("--nguoi-2", required=True); d.add_argument("--ra", default="doi_chieu")
    a = p.parse_args(argv)
    if a.lenh == "tao-excel": return tao_excel(a.du_lieu, a.xlsx)
    if a.lenh == "tu-dong":
        os.makedirs(a.ra, exist_ok=True); so = os.path.join(a.ra, "so_excel_" + os.path.splitext(os.path.basename(a.du_lieu))[0] + ".xlsx")
        if os.path.exists(so): raise SystemExit(f"Đã có {so}: có thể là bản người khác đã kiểm. Chọn --ra khác hoặc tự chuyển tệp đi.")
        tao_excel(a.du_lieu, so); tinh_excel(so)
        return so_sanh(so, a.du_lieu, None, a.nguoi_2, a.ra)
    return so_sanh(a.xlsx, a.du_lieu, a.nguoi_1, a.nguoi_2, a.ra)


if __name__ == "__main__":
    sys.exit(main())

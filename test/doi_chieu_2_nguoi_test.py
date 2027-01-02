# Sổ Excel "người 1" (công thức) phải khớp công cụ web "người 2" trên dữ liệu TỔNG HỢP. Cần Node và Excel trên Windows.
# Chạy: python test/doi_chieu_2_nguoi_test.py
import json, os, shutil, subprocess, sys, tempfile
GOC = os.path.join(os.path.dirname(os.path.abspath(__file__)), ".."); sys.path.insert(0, os.path.join(GOC, "tools"))
import doi_chieu_2_nguoi as T

NODE = r"""
const A = require('./ahp-core.js'); let s = 7; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, k = (a, b) => a + Math.floor(r() * (b - a + 1));
const crit = [...Array(11)].map((_, i) => ['KN' + String(i + 1).padStart(2, '0'), 'KN']).concat([['HQ01', 'HQ'], ['HQ02', 'HQ'], ['HQ03', 'HQ'], ['DBP01', 'DBP'], ['DBP02', 'DBP']])
  .map(([m, n], i) => ({ ma_tieu_chi: m, ten_tieu_chi: m, nhom: n, thu_tu: i + 1, trang_thai: 'ung_vien' }));
const resp = [];
crit.forEach((c, i) => { for (let e = 1; e <= 12; e++) { const cg = 'CG' + String(e).padStart(2, '0');
  // DBP02: chỉ 5 người trả lời; HQ03: chia rẽ; HQ02: điểm thấp; KN11: chưa có dữ liệu; còn lại đồng thuận (nhóm KN có KN09 luôn dự trữ)
  const v1 = c.ma_tieu_chi === 'HQ03' ? k(1, 5) : c.ma_tieu_chi === 'HQ02' ? 2 : k(4, 5), doi = c.ma_tieu_chi !== 'HQ02' && r() < (i % 3 ? 0.05 : 0.35);
  const o = (v, ct) => ({ ma_chuyen_gia: cg, ma_tieu_chi: c.ma_tieu_chi, vong: v, can_thiet: ct, phu_hop: k(c.ma_tieu_chi === 'KN10' ? 2 : 4, 5), kha_thi: k(3, 5), kha_nang_do: c.ma_tieu_chi === 'KN11' ? 1 : k(2, 3) });
  resp.push(o(1, v1)); if (e === 12) continue; /* CG12 chỉ trả lời vòng 1 */ if (c.ma_tieu_chi !== 'DBP02' || e <= 5) resp.push(o(2, doi ? Math.max(1, v1 - (i % 2 ? 2 : 1)) : v1)); } });
A.phanTichDelphi(crit, resp).forEach((x, i) => { crit[i].trang_thai = x.de_xuat; });
const H = A.buildAhpHierarchy(crit.filter((c) => c.trang_thai === 'giu_lai')), subs = [];
const mt = (e, key, ms, xau) => { const w = ms.map((_, i) => 1 + i); const m = A.buildFullMatrix(ms.length, (i, j) => { const x = w[i] / w[j] * Math.exp((r() - 0.5) * 0.5); return xau ? ((i + j) % 2 ? 9 : 1 / 9) : x >= 1 ? Math.min(9, Math.round(x)) : 1 / Math.min(9, Math.round(1 / x)); });
  const p = ms.map((_, i) => i).reverse(); subs.push({ ma_chuyen_gia: e, ma_tran_key: key, items: p.map((i) => ({ ma_tieu_chi: ms[i] })), matrix: p.map((i) => p.map((j) => m[i][j])) }); };
for (let e = 1; e <= 12; e++) { const cg = 'CG' + String(e).padStart(2, '0');
  if (H.needsGroupMatrix) mt(cg, 'GROUP', H.groups, false);
  H.groups.forEach((g) => { if (H.needsLocalMatrix[g] && !(e === 10 && g === 'KN')) mt(cg, g, H.itemsByGroup[g].map((x) => x.ma_tieu_chi), e === 9 && g === 'KN'); }); }
const s8 = subs.find((s) => s.ma_chuyen_gia === 'CG08' && s.ma_tran_key === 'KN'); s8.lan_nop = 2; mt('CG08', 'KN', H.itemsByGroup.KN.map((x) => x.ma_tieu_chi), true);   // lần 1 mâu thuẫn, xếp sau trong danh sách
console.log(JSON.stringify(A.goiDoiChieu(crit, resp, subs, 'test')));
"""
d = tempfile.mkdtemp(); src, xlsx = os.path.join(d, "d.json"), os.path.join(d, "n1.xlsx")
goi = json.loads(subprocess.run(["node", "-e", NODE], cwd=GOC, capture_output=True, encoding="utf-8", check=True).stdout)
kl = {x["ma_tieu_chi"]: x["de_xuat"] for x in goi["ket_qua"]["kamet"]}
assert set(kl.values()) >= {"giu_lai", "loai", "khong_dong_thuan", "du_tru"}, f"dữ liệu thử phải phủ đủ kết luận: {kl}"
assert goi["ket_qua"]["ahp"]["hop_le"] == [f"CG0{i}" for i in range(1, 9)] + ["CG11"], goi["ket_qua"]["ahp"]["hop_le"]
assert any(x["so_roi_xa"] >= 2 and x["qqi"] <= 0.5 for x in goi["ket_qua"]["kamet"]), "dữ liệu thử phải có tiêu chí mất ổn định do rời xa trung vị"
json.dump(goi, open(src, "w", encoding="utf-8"), ensure_ascii=False)
T.main(["tao-excel", src, xlsx])
try: T.main(["so-sanh", xlsx, src, "--nguoi-1", "A", "--nguoi-2", "B", "--ra", d]); sys.exit("phải từ chối sổ chưa tính")
except SystemExit as e: assert "chưa được tính" in str(e), e
ps = ("$x=New-Object -ComObject Excel.Application;$x.DisplayAlerts=$false;try{$w=$x.Workbooks.Open('%s');$x.CalculateFull();$w.Save();$w.Close($false)}"
      "finally{$x.Quit();[void][Runtime.InteropServices.Marshal]::ReleaseComObject($x)}") % xlsx
subprocess.run(["powershell", "-NoProfile", "-Command", ps], check=True)
rc = T.main(["so-sanh", xlsx, src, "--nguoi-1", "A", "--nguoi-2", "B", "--ra", d])
if rc: print(open(os.path.join(d, "bien_ban_doi_chieu.md"), encoding="utf-8").read())
assert rc == 0, "Excel và công cụ web phải khớp"
try: T.main(["so-sanh", xlsx, src, "--nguoi-1", "a", "--nguoi-2", "A ", "--ra", d]); sys.exit("phải từ chối cùng một người")
except SystemExit as e: assert "hai người khác nhau" in str(e)
# công cụ web sai 0,002 -> phải bị phát hiện (giữ nguyên SHA để chỉ thử phép so sánh)
goi["ket_qua"]["ahp"]["globalWeights"][0]["w_toan_cuc"] += 0.002; sai = os.path.join(d, "s.json"); json.dump(goi, open(sai, "w", encoding="utf-8"), ensure_ascii=False)
sha = T.doc(src)[1]; doc = T.doc; T.doc = lambda p: (doc(p)[0], sha)
assert T.main(["so-sanh", xlsx, sai, "--nguoi-1", "A", "--nguoi-2", "B", "--ra", d]) == 1
T.doc = doc
try: T.main(["so-sanh", xlsx, sai, "--nguoi-1", "A", "--nguoi-2", "B", "--ra", d]); sys.exit("phải từ chối khác dữ liệu")
except SystemExit as e: assert "SHA-256" in str(e)
shutil.rmtree(d); print("✅ doi_chieu_2_nguoi: Excel khớp công cụ web; phát hiện lệch, sai tệp, cùng người")

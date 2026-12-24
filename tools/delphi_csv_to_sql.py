#!/usr/bin/env python3
"""Đổi CSV xuất từ Google Form Delphi (docs/Delphi_V1.pdf) thành file SQL nạp vào delphi_responses.

Dùng:  python tools/delphi_csv_to_sql.py form.csv --vong 1 --out sql/delphi_v1_import.sql
Sau đó xem SQL, rồi chạy:  supabase db query --linked -f sql/delphi_v1_import.sql

Nguyên tắc:
- CHỈ lấy mã chuyên gia + điểm Likert. Họ tên, đơn vị, lĩnh vực, kinh nghiệm bị bỏ qua (ẩn danh) và không in ra.
- Chữ trong lưới -> điểm: Rất không đồng ý=1, Không đồng ý=2, Trung lập=3, Đồng ý=4, Rất đồng ý=5 (hoặc số 1-5).
- Thiếu/ sai bất kỳ ô nào -> báo lỗi và KHÔNG ghi file (không nạp dở dang).
- Chạy lại an toàn: ON CONFLICT (ma_chuyen_gia, vong, ma_tieu_chi) DO UPDATE.
Chỉ dùng thư viện chuẩn của Python.
"""
import argparse, csv, io, re, sys, unicodedata

# Danh mục tiêu chí = bảng delphi_criteria (thứ tự trên form). Sửa ở đây nếu danh mục đổi.
CRITERIA = [
    ("KN01", "KN", "Vị trí cuối mạng"), ("KN02", "KN", "Áp lực nước yếu"),
    ("KN03", "KN", "Thời gian lưu nước dài (nước chết)"), ("KN04", "KN", "Tuổi/vật liệu đường ống cũ"),
    ("KN05", "KN", "Điểm bất lợi thủy lực"), ("KN06", "KN", "Lấy qua bể chứa trung gian"),
    ("KN07", "KN", "Nguồn giếng khoan"), ("KN08", "KN", "Gần nguồn ô nhiễm/xâm nhập mặn"),
    ("KN09", "KN", "Biến động chất lượng theo mùa"), ("KN10", "KN", "Khu vực có khiếu nại/phản ánh của người dân"),
    ("KN11", "KN", "Khu vực mới đấu nối/mở rộng mạng"), ("HQ01", "HQ", "Dân số/mật độ dân cư phục vụ"),
    ("HQ02", "HQ", "Khoảng cách đến cơ sở tập trung nhóm dễ bị tổn thương (y tế, giáo dục)"),
    ("HQ03", "HQ", "Trọng số ca bệnh đường tiêu hóa"), ("DBP01", "DBP", "Vùng mù (khu vực chưa có điểm giám sát)"),
    ("DBP02", "DBP", "Khoảng cách/mật độ điểm giám sát"),
]
# Tên tiêu chí trên Google Form khác danh mục DB (đối chiếu với tiêu đề form dự kiến 12/12/2026).
ALIASES = {"HQ02": ["Khoảng cách đến các cơ sở tập trung nhóm dân số dễ bị tổn thương"]}
ROWS = {"can thiet": "can_thiet", "phu hop": "phu_hop", "kha thi": "kha_thi", "kha nang do luong": "kha_nang_do"}
LIKERT = {"rat khong dong y": 1, "khong dong y": 2, "trung lap": 3, "dong y": 4, "rat dong y": 5}
DO_LUONG = {"co san ngay": 3, "co the thu thap trong ky": 2, "co the thu thap trong ky nghien cuu": 2, "chua co du lieu": 1}  # câu hỏi 3 lựa chọn (SPEC-018)
CODE_RE = re.compile(r"^CG\d{2}$")


def norm(s):
    s = unicodedata.normalize("NFD", (s or "").replace("đ", "d").replace("Đ", "D"))
    s = "".join(c for c in s if unicodedata.category(c) != "Mn").lower()
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\[\] ]+", " ", s)).strip()


def convert(text, vong, allowed, by_order=False):
    """Trả (danh sách bản ghi, danh sách lỗi). Bản ghi: (mã, mã_tc, nhóm, tên_tc, {cột: điểm})."""
    rd = csv.reader(io.StringIO(text.lstrip("﻿")))
    try: header = next(rd)
    except StopIteration: return [], ["File CSV rỗng."]
    errs = []
    nh = [norm(h) for h in header]
    ic = [i for i, h in enumerate(nh) if "ma chuyen gia" in h]
    if len(ic) != 1: return [], [f"Cần đúng 1 cột 'Mã chuyên gia', tìm thấy {len(ic)}."]
    ic = ic[0]
    # cột lưới: tiêu đề kết thúc bằng [Hàng]
    grid = []  # (index, row_key, header_norm_without_bracket)
    for i, h in enumerate(nh):
        m = re.match(r"^(.*)\[([^\]]+)\]$", h)
        if m and m.group(2).strip() in ROWS: grid.append((i, ROWS[m.group(2).strip()], m.group(1).strip()))
    # gom theo câu hỏi, giữ thứ tự xuất hiện
    qs = []
    for i, row, q in grid:
        if not qs or qs[-1][0] != q or row in qs[-1][1]: qs.append([q, {}])
        qs[-1][1][row] = i
    if len(qs) != len(CRITERIA): errs.append(f"Form có {len(qs)} câu lưới, danh mục có {len(CRITERIA)} tiêu chí.")
    for q, cols in qs:
        if len(cols) != 4: errs.append(f"Câu '{q[:50]}' thiếu hàng (có {sorted(cols)}).")
    if errs: return [], errs
    # ghép câu <-> tiêu chí theo TÊN; nếu tên trên form khác danh mục thì dùng --by-order (theo thứ tự câu)
    cmap = {}
    for pos, (q, cols) in enumerate(qs):
        if by_order: cmap[CRITERIA[pos][0]] = cols; continue
        hits = [c for c in CRITERIA if any(norm(n) in q for n in [c[2]] + ALIASES.get(c[0], []))]
        hits = [c for c in hits if not any(o is not c and norm(c[2]) in norm(o[2]) for o in hits)]
        if len(hits) != 1: errs.append(f"Không ghép được câu '{q[-60:]}' với đúng 1 tiêu chí ({[h[0] for h in hits]}). Nếu tên trên form khác danh mục, thêm --by-order.")
        else: cmap[hits[0][0]] = cols
    if errs: return [], errs
    if len(cmap) != len(CRITERIA): return [], ["Có tiêu chí bị ghép trùng/thiếu: " + ",".join(c[0] for c in CRITERIA if c[0] not in cmap)]
    recs, seen = [], {}
    for ln, row in enumerate(rd, start=2):
        if not any(x.strip() for x in row): continue
        code = (row[ic] if ic < len(row) else "").strip().upper()
        if not CODE_RE.match(code): errs.append(f"Dòng {ln}: mã chuyên gia không hợp lệ ('{code[:12]}')."); continue
        if code not in allowed: errs.append(f"Dòng {ln}: mã {code} không thuộc danh sách chuyên gia hợp lệ."); continue
        if code in seen: errs.append(f"Dòng {ln}: mã {code} đã nộp ở dòng {seen[code]} (trùng)."); continue
        seen[code] = ln; bad = False
        for ma, nhom, ten in CRITERIA:
            sc = {}
            for key, idx in cmap[ma].items():
                raw = (row[idx] if idx < len(row) else "").strip()
                la_do = key == "kha_nang_do"
                v = (DO_LUONG if la_do else LIKERT).get(norm(raw)) if raw else None
                if v is None and re.fullmatch(r"[1-3]" if la_do else r"[1-5]", raw): v = int(raw)
                if v is None: errs.append(f"Dòng {ln} ({code}): {ma}/{key} = '{raw[:20]}' không phải {'lựa chọn khả năng đo lường' if la_do else 'mức Likert'}."); bad = True
                else: sc[key] = v
            recs.append((code, ma, nhom, ten, sc))
        if bad: recs = [r for r in recs if r[0] != code]
    if not seen and not errs: errs.append("Không có dòng dữ liệu nào.")
    return recs, errs


def esc(s): return s.replace("'", "''")


def to_sql(recs, vong):
    codes = sorted({r[0] for r in recs})
    vals = ",\n".join(f"  ('{c}', {vong}, '{ma}', '{esc(t)}', '{n}', {s['can_thiet']}, {s['phu_hop']}, {s['kha_thi']}, {s['kha_nang_do']})"
                      for c, ma, n, t, s in recs)
    lst = ", ".join(f"'{c}'" for c in codes)
    return f"""-- Nạp Delphi vòng {vong}: {len(codes)} chuyên gia x {len(CRITERIA)} tiêu chí = {len(recs)} dòng. CHỈ mã + điểm (ẩn danh).
-- Sinh bởi tools/delphi_csv_to_sql.py. Chạy lại an toàn (cập nhật điểm nếu đã có).
begin;
do $$
begin
  if exists (select 1 from unnest(array[{lst}]) c where c not in (select ma_chuyen_gia from public.delphi_experts)) then
    raise exception 'Có mã chuyên gia chưa có trong delphi_experts';
  end if;
end $$;
insert into public.delphi_responses (ma_chuyen_gia, vong, ma_tieu_chi, ten_tieu_chi, nhom, can_thiet, phu_hop, kha_thi, kha_nang_do)
values
{vals}
on conflict (ma_chuyen_gia, vong, ma_tieu_chi) do update
  set can_thiet = excluded.can_thiet, phu_hop = excluded.phu_hop, kha_thi = excluded.kha_thi, kha_nang_do = excluded.kha_nang_do;
-- kiểm tra: phải đúng {len(recs)} dòng vòng {vong} cho các mã trên
do $$
begin
  if (select count(*) from public.delphi_responses where vong = {vong} and ma_chuyen_gia in ({lst})) <> {len(recs)} then
    raise exception 'Số dòng sau khi nạp không khớp';
  end if;
end $$;
commit;
"""


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("csv"); ap.add_argument("--vong", type=int, choices=(1, 2), required=True)
    ap.add_argument("--by-order", action="store_true", help="ghép câu hỏi với tiêu chí theo thứ tự thay vì theo tên")
    ap.add_argument("--out", help="ghi SQL ra file (mặc định: chỉ kiểm tra, không ghi)")
    ap.add_argument("--experts", default=",".join(f"CG{i:02d}" for i in range(1, 11)), help="mã hợp lệ, phân cách bằng dấu phẩy")
    a = ap.parse_args(argv)
    recs, errs = convert(open(a.csv, encoding="utf-8-sig", newline="").read(), a.vong, {x.strip().upper() for x in a.experts.split(",")}, a.by_order)
    if errs:
        print("LỖI — chưa tạo SQL:", *errs, sep="\n  - "); return 1
    codes = sorted({r[0] for r in recs})
    print(f"OK: vòng {a.vong}, {len(codes)} chuyên gia ({', '.join(codes)}), {len(recs)} dòng.")
    if a.out: open(a.out, "w", encoding="utf-8", newline="\n").write(to_sql(recs, a.vong)); print("Đã ghi", a.out)
    else: print("Chưa ghi file (thêm --out để tạo SQL).")
    return 0


if __name__ == "__main__":
    sys.exit(main())

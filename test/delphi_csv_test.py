# Kiểm thử tools/delphi_csv_to_sql.py bằng dữ liệu TỔNG HỢP (không phải chuyên gia thật). Chạy: python test/delphi_csv_test.py
import csv, io, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import delphi_csv_to_sql as T

LAB = {1: "Rất không đồng ý", 2: "Không đồng ý", 3: "Trung lập", 4: "Đồng ý", 5: "Rất đồng ý"}
ROWN = [("can_thiet", "Cần thiết"), ("phu_hop", "Phù hợp"), ("kha_thi", "Khả thi"), ("kha_nang_do", "Khả năng đo lường")]
DO = {1: "Chưa có dữ liệu", 2: "Có thể thu thập trong kỳ", 3: "Có sẵn ngay"}
GRP = {"KN": "Nhóm 1 – Khả năng xảy ra suy giảm chất lượng nước", "HQ": "Nhóm 2 – Hậu quả", "DBP": "Nhóm 3 – Độ bao phủ"}

def make(experts, mutate=None):
    head = ["Timestamp", "Mã chuyên gia", "Họ và tên", "Đơn vị công tác", "Lĩnh vực chuyên môn", "Số năm kinh nghiệm"]
    for ma, nh, ten in T.CRITERIA:
        head += [f"{GRP[nh]}: {ten} [{r}]" for _, r in ROWN]
    out = io.StringIO(); w = csv.writer(out); w.writerow(head)
    for code, base in experts:
        row = ["2026/12/20 9:00:00", code, "TÊN-BÍ-MẬT", "ĐƠN-VỊ-BÍ-MẬT", "Y tế công cộng", "10 -14 năm"]
        for ci in range(len(T.CRITERIA)):
            row += [LAB[((base + ci + k) % 5) + 1] for k in range(3)] + [DO[(base + ci) % 3 + 1]]
        w.writerow(row)
    txt = out.getvalue()
    return mutate(txt) if mutate else txt

ALLOWED = {f"CG{i:02d}" for i in range(1, 11)}
fails = 0
def check(name, cond):
    global fails
    print(("OK  " if cond else "FAIL"), name); fails += (not cond)

# 1) hợp lệ: 3 chuyên gia x 16 tiêu chí = 48 dòng, điểm đúng công thức, không lộ họ tên/đơn vị
recs, errs = T.convert(make([("CG01", 0), ("cg02 ", 1), ("CG10", 2)]), 1, ALLOWED)
check("hợp lệ: không lỗi, 48 bản ghi", not errs and len(recs) == 48)
r = {(c, m): s for c, m, n, t, s in recs}
check("điểm đúng (CG01,KN01)=1,2,3,1", r[("CG01", "KN01")] == dict(can_thiet=1, phu_hop=2, kha_thi=3, kha_nang_do=1))
check("nhãn Likert ở khả năng đo lường bị từ chối", T.convert(make([("CG01", 0)], lambda t: t.replace("Có sẵn ngay", "Đồng ý", 1)), 1, ALLOWED)[1])
check("mã 'cg02 ' được chuẩn hóa", ("CG02", "DBP02") in r)
sql = T.to_sql(recs, 1)
check("SQL không chứa họ tên/đơn vị", "BÍ-MẬT" not in sql and "Y tế" not in sql)
check("SQL có ON CONFLICT + kiểm tra đếm", "on conflict (ma_chuyen_gia, vong, ma_tieu_chi) do update" in sql and "<> 48" in sql)
check("esc() nhân đôi dấu nháy", T.esc("a'b") == "a''b")
# 2) lỗi
check("mã lạ bị từ chối", T.convert(make([("CG99", 0)]), 1, ALLOWED)[1])
check("mã sai định dạng bị từ chối", T.convert(make([("ABC", 0)]), 1, ALLOWED)[1])
check("mã trùng bị từ chối", any("trùng" in e for e in T.convert(make([("CG01", 0), ("CG01", 1)]), 1, ALLOWED)[1]))
check("nhãn Likert lạ bị từ chối", any("Likert" in e for e in T.convert(make([("CG01", 0)], lambda t: t.replace("Trung lập", "Tạm được", 1)), 1, ALLOWED)[1]))
check("ô trống bị từ chối", T.convert(make([("CG01", 0)], lambda t: t.replace("Đồng ý", "", 1)), 1, ALLOWED)[1])
check("thiếu cột (xóa tiêu chí cuối) bị từ chối", T.convert(make([("CG01", 0)], lambda t: t.replace("[Khả năng đo lường]", "[Khác]")), 1, ALLOWED)[1])
check("CSV rỗng bị từ chối", T.convert("", 1, ALLOWED)[1])
# 3) có lỗi -> main() trả mã 1 và KHÔNG ghi file SQL
import tempfile
d = tempfile.mkdtemp(); src = os.path.join(d, "f.csv"); out = os.path.join(d, "o.sql")
open(src, "w", encoding="utf-8").write(make([("CG01", 0), ("CG02", 1)], lambda t: t.replace("Trung lập", "xx", 1)))
check("lỗi: main()=1 và không tạo file", T.main([src, "--vong", "1", "--out", out]) == 1 and not os.path.exists(out))
open(src, "w", encoding="utf-8").write(make([("CG01", 0), ("CG02", 1)]))
check("đúng: main()=0 và tạo file SQL 32 dòng", T.main([src, "--vong", "2", "--out", out]) == 0 and open(out, encoding="utf-8").read().count("('CG0") >= 32)
# 4) --by-order khi tên trên form khác danh mục
alt = make([("CG01", 0)]).replace("Vị trí cuối mạng", "Vị trí ở cuối đường ống")
check("tên khác: ghép theo tên thất bại", T.convert(alt, 1, ALLOWED)[1])
check("tên khác: --by-order thành công", not T.convert(alt, 1, ALLOWED, by_order=True)[1])
# 5) form xuất số 1-5 thay vì chữ
def to_num(t):
    for lab, n in (("Rất không đồng ý", 1), ("Không đồng ý", 2), ("Trung lập", 3), ("Rất đồng ý", 5), ("Đồng ý", 4), *((v, k) for k, v in DO.items())): t = t.replace(lab, str(n))
    return t
rn, en = T.convert(make([("CG01", 0)], to_num), 1, ALLOWED)
check("chấp nhận số 1-5 và cho cùng điểm", not en and {(m): s for c, m, n, t, s in rn}["KN01"] == dict(can_thiet=1, phu_hop=2, kha_thi=3, kha_nang_do=1))
print("\nKẾT QUẢ:", "TẤT CẢ ĐẠT" if not fails else f"{fails} LỖI"); sys.exit(1 if fails else 0)

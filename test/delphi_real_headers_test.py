# Kiểm thử công cụ với ĐÚNG tiêu đề cột dự kiến của Google Sheet Delphi vòng 1 (do tác giả cung cấp 12/12/2026), dữ liệu điểm tổng hợp.
import csv, io, os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "tools"))
import delphi_csv_to_sql as T
G1, G2, G3 = "Nhóm 1 – Khả năng xảy ra suy giảm chất lượng nước:\n", "Nhóm 2 – Hậu quả đối với cộng đồng:  \n", "Nhóm 3 – Độ bao phủ giám sát: \n"
FORM = [  # (tiêu đề câu đúng như form, kèm khoảng trắng thừa như bản dán)
 (G1 + "Vị trí cuối mạng  "), (G1 + " Áp lực nước yếu  "), (G1 + " Thời gian lưu nước dài (nước chết)  "), (G1 + " Tuổi/vật liệu đường ống cũ "),
 (G1 + " Điểm bất lợi thủy lực  "), (G1 + " Lấy qua Bể chứa trung gian  "), (G1 + " Nguồn giếng khoan "), (G1 + " Gần nguồn ô nhiễm/xâm nhập mặn  "),
 (G1 + " Biến động chất lượng theo mùa  "), (G1 + " Khu vực có Khiếu nại/phản ánh của người dân  "), (G1 + " Khu vực mới đấu nối/mở rộng mạng  "),
 (G2 + "Dân số/mật độ dân cư phục vụ  "), (G2 + "Khoảng cách đến các cơ sở tập trung nhóm dân số dễ bị tổn thương (cơ sở y tế, giáo dục)  "),
 (G2 + "Trọng số ca bệnh đường tiêu hóa "), (G3 + "Vùng mù (khu vực chưa có điểm giám sát) "), (G3 + " Khoảng cách/mật độ điểm giám sát "),
]
ROWS = ["Cần thiết", "Phù hợp", "Khả thi", "Khả năng đo lường"]
DO = ["Chưa có dữ liệu", "Có thể thu thập trong kỳ nghiên cứu", "Có sẵn ngay"]
LAB = ["Rất không đồng ý", "Không đồng ý", "Trung lập", "Đồng ý", "Rất đồng ý"]
head = ["Timestamp", "Mã chuyên gia", "Họ và tên", "Đơn vị công tác", "Lĩnh vực chuyên môn", "Số năm kinh nghiệm"]
for i, q in enumerate(FORM):
    # 3 phương diện Likert là một lưới; khả năng đo lường là câu trắc nghiệm riêng, tiêu đề y hệt câu lưới + " [Khả năng đo lường]"
    head += [f"{q}[{r}]" for r in ROWS[:3]] + [f"{q} [{ROWS[3]}]"]
    if i == 10: head.append("Đề xuất bổ sung tiêu chí khác cho Nhóm 1  Khả năng xảy ra suy giảm chất lượng nước  (nếu có)")
    if i == 13: head.append("Đề xuất bổ sung tiêu chí khác cho Nhóm 2 Hậu quả đối với cộng đồng  (nếu có)")
    if i == 15: head.append("Đề xuất bổ sung tiêu chí khác cho Nhóm 3  Độ bao phủ giám sát  (nếu có)")
head.append("Nhận xét chung hoặc đề xuất khác về bộ tiêu chí ")
out = io.StringIO(); w = csv.writer(out); w.writerow(head)
for code, base in (("CG01", 0), ("CG02", 2)):
    row = ["2026/12/20 9:00:00", code, "TÊN", "ĐƠN VỊ", "Y tế công cộng", "10 -14 năm"]
    for i in range(16):
        row += [LAB[(base + i + k) % 5] for k in range(3)] + [DO[(base + i) % 3]]
        if i in (10, 13, 15): row.append("ý kiến tự do có tên người")
    row.append("nhận xét"); w.writerow(row)
recs, errs = T.convert(out.getvalue(), 1, {f"CG{i:02d}" for i in range(1, 11)})
ok = not errs and len(recs) == 32 and {r[1] for r in recs} == {c[0] for c in T.CRITERIA}
print("OK" if ok else "FAIL", errs[:3], len(recs))
sql = T.to_sql(recs, 1) if recs else ""
print("OK" if ("ý kiến tự do" not in sql and "TÊN" not in sql) else "FAIL", "không lộ văn bản tự do/họ tên")
sys.exit(0 if ok else 1)

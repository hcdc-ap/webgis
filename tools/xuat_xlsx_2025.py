"""Gộp kết quả việc 1-5 thành 1 file xlsx. File gốc không bị sửa."""
import csv, openpyxl
from openpyxl.styles import PatternFill, Font, Alignment
from openpyxl.drawing.image import Image as XImg
OUT = 'du_lieu_2025_kiem_dinh'
rd = lambda n: list(csv.reader(open(f'{OUT}/{n}', encoding='utf-8-sig')))
wb = openpyxl.Workbook(); ws = wb.active; ws.title = 'Tom_tat'
txt = ['BỘ DỮ LIỆU THUỘC TÍNH ĐIỂM LẤY MẪU 2025 – KIỂM ĐỊNH VÀ GẮN NHÃN NGUỒN GỐC',
 'Không thay đổi: kết quả giám sát, vị trí/tọa độ điểm, cột A–H. Chỉ xử lý các cột đơn vị cấp nước cung cấp (I–P).',
 'Sheet Du_lieu: cột "dùng" = giá trị đưa vào phân tích; trống = bỏ (suy luận gần như hằng số) hoặc chưa có. Xanh = đơn vị cung cấp/lan truyền cùng điểm; vàng = suy luận (trọng số thấp, chờ xác nhận).',
 'Sheet Loi_kiem_dinh: lỗi cần đơn vị/HCDC xem lại. Danh_gia_suy_luan: cột nào bỏ. Do_nhay: R thay đổi bao nhiêu nếu suy luận sai. Danh sách ưu tiên xác nhận từng đơn vị: file uu_tien_xac_nhan_theo_don_vi.xlsx.',
 'Giới hạn: nhãn nguồn gốc dựa vào màu chữ trong file; độ nhạy chỉ tính trên KN01/02/06/07 (các tiêu chí có trong file); AUC chỉ để kiểm chứng, không dùng để chọn tiêu chí.']
for t in txt: ws.append([t])
ws['A1'].font = Font(bold=True, size=13); ws.column_dimensions['A'].width = 150
for r in range(2, 7): ws.cell(r, 1).alignment = Alignment(wrap_text=True)
for i, p in enumerate(['bieudo_nguon_goc.png', 'bieudo_do_phu_don_vi.png', 'bieudo_do_nhay.png']):
    im = XImg(f'{OUT}/{p}'); im.width, im.height = im.width * .5, im.height * .5; ws.add_image(im, f'A{8 + i * 26}')
GRN = PatternFill('solid', fgColor='DDEBF7'); YEL = PatternFill('solid', fgColor='FFF2CC'); GRY = PatternFill('solid', fgColor='E7E6E6'); HDR = PatternFill('solid', fgColor='1F4E79')
src = openpyxl.load_workbook('VITRILAYMAU_2025_hoanthien.xlsx', read_only=True)['Data']
orig = list(src.iter_rows(min_row=2, max_col=8, values_only=True))
tg = rd('nguon_goc_tung_o.csv'); h = tg[0]
KEYS = ['vitri', 'apluc', 'be', 'nguon', 'tuoi', 'vatlieu', 'wa', 'ghichu']; NAME = ['Vị trí mạng', 'Áp lực yếu', 'Bể chứa', 'Nguồn nước', 'Tuổi ống', 'Vật liệu', 'Water age', 'Ghi chú']
d = wb.create_sheet('Du_lieu')
d.append(['TT', 'Mã điểm HCDC', 'Vĩ độ', 'Kinh độ', 'Khu vực', 'CSCCN/Phường/Xã', 'Địa chỉ', 'Loại mẫu'] + [x for n in NAME for x in (n + ' (dùng)', n + ' (nguồn)')])
for c in d[1]: c.fill = HDR; c.font = Font(color='FFFFFF', bold=True); c.alignment = Alignment(wrap_text=True)
lab = {'don_vi': 'đơn vị', 'lan_truyen': 'lan truyền', 'suy_luan': 'suy luận', 'bo_(suy_luan)': 'bỏ', 'thieu': 'thiếu'}
for o, r in zip(orig, tg[1:]):
    row = list(o); fills = []
    for k in KEYS:
        used = r[h.index(f'{k}_dung_cho_phan_tich')]; nsau = r[h.index(f'{k}_nguon_sau')]
        if k == 'ghichu' and nsau == 'suy_luan': used = ''
        if k in ('tuoi', 'wa'):
            try: used = float(used) if used != '' else None
            except ValueError: pass
        status = 'bỏ' if (used in ('', None) and nsau == 'suy_luan') else lab.get(nsau, nsau)
        row += [used if used != '' else None, status]; fills.append(status)
    d.append(row)
    for j, st in enumerate(fills):
        c = d.cell(d.max_row, 9 + 2 * j); c.fill = YEL if st == 'suy luận' else (GRN if st in ('đơn vị', 'lan truyền') else GRY)
d.freeze_panes = 'C2'
for n, t in (('Loi_kiem_dinh', 'loi_kiem_dinh.csv'), ('Danh_gia_suy_luan', 'danh_gia_gia_tri_suy_luan.csv'), ('Do_nhay', 'do_nhay.csv'), ('Uu_tien_xac_nhan', 'uu_tien_xac_nhan.csv')):
    s = wb.create_sheet(n)
    for r in rd(t): s.append(r)
    for c in s[1]: c.fill = HDR; c.font = Font(color='FFFFFF', bold=True)
wb.save(f'{OUT}/VITRILAYMAU_2025_kiemdinh.xlsx'); print('ok', d.max_row - 1)

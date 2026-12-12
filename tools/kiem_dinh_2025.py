"""Kiểm định + gắn nhãn nguồn gốc dữ liệu thuộc tính 2025 (chỉ đọc file gốc, ghi ra thư mục mới)."""
import openpyxl, csv, collections as C, re, sys, os
SRC = 'VITRILAYMAU_2025_hoanthien.xlsx'
OUT = 'du_lieu_2025_kiem_dinh'
ws = openpyxl.load_workbook(SRC)['Data']
H = ['TT','id','lat','lng','kv','cs','diachi','loai','vitri','apluc','be','nguon','tuoi','vatlieu','wa','ghichu']
def prov(c):
    f = c.font.color
    if f is not None and f.type == 'rgb' and f.rgb == '008B2E2E': return 'suy_luan'
    if c.value in (None, ''): return 'thieu'
    return 'don_vi'   # chữ đen/theme
rows = []
for r in ws.iter_rows(min_row=2):
    d = {h: c.value for h, c in zip(H, r)}
    d['prov'] = {h: prov(c) for h, c in zip(H[8:], r[8:])}
    rows.append(d)
issues = []
def add(r, sev, code, msg): issues.append((r['TT'], r['id'], sev, code, msg))
ids = C.Counter(r['id'] for r in rows)
coords = C.Counter((round(r['lat'] or 0, 6), round(r['lng'] or 0, 6)) for r in rows)
for r in rows:
    if ids[r['id']] > 1: add(r, 'CAO', 'ID_TRUNG', 'Mã điểm trùng')
    la, lo = r['lat'], r['lng']
    if not isinstance(la, (int, float)) or not isinstance(lo, (int, float)): add(r, 'CAO', 'TOADO_THIEU', 'Thiếu tọa độ'); continue
    if not (8.5 <= la <= 11.5 and 106.0 <= lo <= 107.6): add(r, 'CAO', 'TOADO_NGOAI_VUNG', f'{la},{lo} ngoài vùng TP.HCM mới (kiểm tra lại địa chỉ)')
    if r['diachi'] in (None, ''): add(r, 'TB', 'DIACHI_THIEU', 'Thiếu địa chỉ')
    t = r['tuoi']
    if not isinstance(t, (int, float)): add(r, 'CAO', 'TUOI_KHONG_SO', f'Tuổi ống không phải số: {t!r}')
    elif not (0 <= t <= 60): add(r, 'CAO', 'TUOI_PHI_LY', f'Tuổi ống {t}')
    w = r['wa']
    if w not in (None, '') and (not isinstance(w, (int, float)) or w < 0 or w > 500): add(r, 'CAO', 'WA_PHI_LY', f'Water age {w!r}')
    for k, ok in (('vitri', {'Đầu','Giữa','Cuối'}), ('apluc', {'Có','Không'}), ('be', {'Có','Không'}), ('nguon', {'Nước mặt','Nước giếng'}), ('vatlieu', {'uPVC','HDPE','Gang','Thép','PVC','PE','Gang dẻo','Thép mạ kẽm','Khác'})):
        if r[k] not in ok: add(r, 'TB', 'GIATRI_LA_' + k, f'{k} = {r[k]!r}')
    # mâu thuẫn logic
    if r['loai'] and r['loai'].startswith('TCN') and r['vitri'] == 'Cuối': add(r, 'TB', 'TCN_CUOI', 'Trạm cấp nước ghi vị trí Cuối')
    if r['wa'] not in (None, '') and r['prov']['wa'] != 'don_vi': add(r, 'TB', 'WA_NHAN_SAI', 'Water age có giá trị nhưng nhãn không phải đơn vị')
os.makedirs(OUT, exist_ok=True)
import unicodedata
from scipy.stats import chi2_contingency
norm = lambda t: re.sub(r'\s+', ' ', unicodedata.normalize('NFC', str(t or '')).lower().strip())
CORE = H[8:14]
# ---- Việc 2a: lan truyền giá trị đơn vị cung cấp trong cùng điểm (cùng tọa độ + cùng địa chỉ)
grp = C.defaultdict(list)
for r in rows: grp[(round(r['lat'], 6), round(r['lng'], 6), norm(r['diachi']))].append(r)
for r in rows:
    r['final'] = {k: r[k] for k in CORE}; r['fprov'] = dict(r['prov'])
    r['xacnhan'] = []
nprop = C.Counter(); nconf = C.Counter()
for v in grp.values():
    if len(v) < 2: continue
    for k in CORE:
        uv = {x[k] for x in v if x['prov'][k] == 'don_vi'}
        if len(uv) == 1:
            val = next(iter(uv))
            for x in v:
                if x['prov'][k] != 'don_vi' and x[k] != val: nprop[k] += 1
                if x['prov'][k] != 'don_vi': x['final'][k] = val; x['fprov'][k] = 'lan_truyen'
        elif len(uv) > 1:
            nconf[k] += 1
            for x in v: x['xacnhan'].append(k)
            msg = f'{k}: đơn vị cung cấp các giá trị khác nhau cho cùng 1 điểm: {sorted(map(str, uv))}'
            for x in v: add(x, 'CAO', 'DONVI_MAUTHUAN_' + k, msg)
# ---- Việc 2b: giá trị suy luận có mang thông tin không? So với phân bố do đơn vị cung cấp
rep = []
for k in CORE:
    ct = C.defaultdict(lambda: [0, 0])
    for r in rows:
        p = r['prov'][k]
        if p in ('don_vi', 'suy_luan'): ct[r[k]][0 if p == 'don_vi' else 1] += 1
    vals = sorted(ct, key=str)
    nu = sum(ct[a][0] for a in vals); ni = sum(ct[a][1] for a in vals)
    tab = [[ct[a][0] for a in vals], [ct[a][1] for a in vals]]
    p = chi2_contingency(tab)[1] if len(vals) > 1 and nu and ni else float('nan')
    top = max((ct[a][1] for a in vals), default=0) / ni if ni else 0
    ent = len([a for a in vals if ct[a][1]])
    rep.append((k, nu, ni, p, top, ent, {str(a): (ct[a][0], ct[a][1]) for a in vals if k != 'tuoi' or ct[a][1] > 50}))
# khuyến nghị: bỏ giá trị suy luận khi gần như hằng số
def khuyennghi(r):
    k, nu, ni, p, top, ent, _ = r
    if ni == 0: return 'giữ'
    if top >= 0.9 or (k == 'tuoi' and ent <= 2): return 'BỎ: >=90% cùng một giá trị hoặc chỉ <=2 giá trị, không phân biệt được điểm'
    # p_chi2 chỉ để tham khảo: đơn vị trả lời không ngẫu nhiên nên lệch phân bố chưa chứng minh suy luận sai
    return 'giữ nhãn suy luận, trọng số thấp, chờ đơn vị xác nhận'
with open(f'{OUT}/danh_gia_gia_tri_suy_luan.csv', 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f); w.writerow(['cot','n_don_vi','n_suy_luan','p_chi2','ti_le_gia_tri_pho_bien_nhat_suy_luan','khuyen_nghi','phan_bo(gia_tri:don_vi/suy_luan)'])
    for r in rep: w.writerow([r[0], r[1], r[2], '%.3g' % r[3], '%.2f' % r[4], khuyennghi(r), '; '.join(f'{a}:{b}/{c}' for a, (b, c) in r[6].items())])
# ---- ghi file
with open(f'{OUT}/loi_kiem_dinh.csv', 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f); w.writerow(['TT','ma_diem','muc','ma_loi','mo_ta']); w.writerows(issues)
final_prov = lambda r, k: ('bo_(suy_luan)' if r['fprov'][k] == 'suy_luan' and khuyennghi(next(x for x in rep if x[0] == k)).startswith('BỎ') else r['fprov'][k])
with open(f'{OUT}/nguon_goc_tung_o.csv', 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f); w.writerow(['TT','ma_diem','khu_vuc','co_so','loai_mau'] + [f'{k}_{s}' for k in CORE+['wa','ghichu'] for s in ('gia_tri_goc','nguon_goc','gia_tri_sau_lan_truyen','nguon_sau','dung_cho_phan_tich')])
    for r in rows:
        out = [r['TT'], r['id'], r['kv'], r['cs'], r['loai']]
        for k in CORE + ['wa', 'ghichu']:
            fv = r['final'].get(k, r[k]); fp = r['fprov'].get(k, r['prov'][k]); fk = ('bo_(suy_luan)' if (fp == 'suy_luan' and k in CORE and khuyennghi(next(x for x in rep if x[0] == k)).startswith('BỎ')) or (fp == 'suy_luan' and k == 'ghichu') else fp)
            used = '' if fk in ('bo_(suy_luan)', 'thieu') else fv
            out += [r[k], r['prov'][k], fv, fp, used]
        w.writerow(out)
print('rows', len(rows), 'nhom (tọa độ+địa chỉ)', len(grp)); print('lan truyen (ô đổi giá trị):', dict(nprop)); print('nhóm đơn vị mâu thuẫn:', dict(nconf))
print(C.Counter((i[3], i[2]) for i in issues).most_common())
for r in rep: print(r[0], 'nu', r[1], 'ni', r[2], 'p=%.3g' % r[3], 'top=%.2f' % r[4], '->', khuyennghi(r))
cov = {k: (sum(1 for r in rows if r['fprov'][k] in ('don_vi','lan_truyen')), len(rows)) for k in CORE}
print('độ phủ giá trị thật sau lan truyền:', cov)

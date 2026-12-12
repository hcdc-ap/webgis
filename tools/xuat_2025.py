"""Việc 4+5: danh sách ưu tiên xác nhận theo đơn vị, biểu đồ, và file xlsx tổng hợp. Chỉ đọc kết quả việc 1-3; không ghi DB."""
import csv, json, sys, collections as C, re, unicodedata
import numpy as np, openpyxl
from openpyxl.styles import PatternFill, Font, Alignment
from openpyxl.drawing.image import Image as XImg
import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
OUT = 'du_lieu_2025_kiem_dinh'
WR = {r['id']: r['hl_vs'] for r in json.load(open(sys.argv[1], encoding='utf-8'))}
S = list(csv.DictReader(open(f'{OUT}/nguon_goc_tung_o.csv', encoding='utf-8-sig')))
COLS = [('vitri', 'Vị trí mạng', 0.30), ('apluc', 'Áp lực yếu', 0.25), ('be', 'Bể chứa', 0.20), ('nguon', 'Nguồn nước', 0.15), ('tuoi', 'Tuổi ống', 0.0), ('vatlieu', 'Vật liệu', 0.0)]
# w_cuc_bo hiện có trong criteria_weights cho KN01,02,06,07 (tuổi ống/vật liệu chưa có trọng số)
isreal = lambda p: p in ('don_vi', 'lan_truyen')
norm = lambda t: re.sub(r'\s+', ' ', unicodedata.normalize('NFC', str(t or '')).lower().strip())
xl = {r[1]: r for r in openpyxl.load_workbook('VITRILAYMAU_2025_hoanthien.xlsx', read_only=True)['Data'].iter_rows(min_row=2, values_only=True)}
# ---- gộp điểm
pts = C.defaultdict(list)
for r in S:
    x = xl[r['ma_diem']]; pts[(round(x[2], 5), round(x[3], 5), norm(x[6]))].append((r, x))
need = []
for key, lst in pts.items():
    r0, x0 = lst[0]
    kd = any(WR.get(r['ma_diem']) == 'K' for r, _ in lst)
    miss = []
    for c, ten, w in COLS:
        if not any(isreal(r[c + '_nguon_sau']) for r, _ in lst):
            vals = C.Counter(r[c + '_gia_tri_sau_lan_truyen'] for r, _ in lst); miss.append((c, ten, vals.most_common(1)[0][0]))
    ws = sum(w for c, _, w in COLS if c in {m[0] for m in miss})
    need.append(dict(cs=x0[5], kv=x0[4], lat=key[0], lng=key[1], diachi=x0[6], loai=x0[7], n_mau=len(lst), kd=kd, miss=miss, uu_tien=round(ws * (2 if kd else 1) + 0.001 * len(lst), 4), tt=','.join(str(int(r['TT'])) for r, _ in lst[:6]) + ('…' if len(lst) > 6 else ''), ma=r0['ma_diem']))
need.sort(key=lambda d: (d['cs'], -d['uu_tien']))
# ---- bảng theo đơn vị
byu = C.defaultdict(lambda: dict(n=0, thieu=0, kd=0, real=0, tot=0, kv=''))
for d in need:
    u = byu[d['cs']]; u['n'] += 1; u['kv'] = d['kv']; u['kd'] += d['kd']; u['thieu'] += bool(d['miss'])
for r in S:
    u = byu[r['co_so']]
    for c, *_ in COLS[:4]: u['tot'] += 1; u['real'] += isreal(r[c + '_nguon_sau'])
summ = sorted(((k, v) for k, v in byu.items()), key=lambda kv: (-kv[1]['thieu'], kv[0]))
# ---- CSV tổng ưu tiên
with open(f'{OUT}/uu_tien_xac_nhan.csv', 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f); w.writerow(['co_so', 'khu_vuc', 'dia_chi', 'lat', 'lng', 'loai_mau', 'so_mau', 'tung_khong_dat', 'uu_tien', 'cot_can_xac_nhan', 'gia_tri_dang_co(suy_luan)', 'tt_mau', 'ma_diem_dai_dien'])
    for d in sorted(need, key=lambda d: -d['uu_tien']):
        w.writerow([d['cs'], d['kv'], d['diachi'], d['lat'], d['lng'], d['loai'], d['n_mau'], int(d['kd']), d['uu_tien'], '; '.join(m[1] for m in d['miss']), '; '.join(f'{m[1]}={m[2]}' for m in d['miss']), d['tt'], d['ma']])
# ---- xlsx theo đơn vị (mỗi đơn vị 1 sheet, đơn vị chỉ cần điền cột "xác nhận")
HDR = PatternFill('solid', fgColor='1F4E79'); INP = PatternFill('solid', fgColor='FFF2CC'); WH = Font(color='FFFFFF', bold=True)
wb = openpyxl.Workbook(); ix = wb.active; ix.title = 'Tong_quan'
ix.append(['Cơ sở cấp nước', 'Khu vực', 'Số điểm', 'Số điểm cần xác nhận', 'Điểm từng không đạt', 'Tỉ lệ ô do đơn vị cung cấp (4 cột có trọng số)'])
used = set()
def sname(t):
    b = re.sub(r'[\\/*?:\[\]]', '', str(t))[:28] or 'don_vi'; n = b; i = 2
    while n in used: n = f'{b[:26]}_{i}'; i += 1
    used.add(n); return n
byu_pts = C.defaultdict(list)
for d in need: byu_pts[d['cs']].append(d)
for k, v in summ:
    ix.append([k, v['kv'], v['n'], v['thieu'], v['kd'], round(v['real'] / v['tot'], 3) if v['tot'] else 0])
    ws = wb.create_sheet(sname(k))
    heads = ['Địa chỉ lấy mẫu', 'Loại mẫu', 'Số mẫu', 'Từng không đạt', 'Ưu tiên'] + [t for _, t, _ in COLS[:6] for t in (t + ' (đang có – suy luận)', t + ' → XÁC NHẬN')]
    ws.append(heads)
    for c in ws[1]: c.fill = HDR; c.font = WH; c.alignment = Alignment(wrap_text=True, vertical='top')
    for d in byu_pts[k]:
        if not d['miss']: continue
        mm = {m[0]: m[2] for m in d['miss']}
        row = [d['diachi'], d['loai'], d['n_mau'], 'Có' if d['kd'] else '', d['uu_tien']]
        for c, *_ in COLS: row += [mm.get(c, ''), None]
        ws.append(row)
        for j, (c, *_) in enumerate(COLS):
            if c in mm: ws.cell(ws.max_row, 7 + 2 * j).fill = INP
    ws.freeze_panes = 'B2'; ws.column_dimensions['A'].width = 48
    for j in range(2, 18): ws.column_dimensions[openpyxl.utils.get_column_letter(j)].width = 16
for c in ix[1]: c.fill = HDR; c.font = WH
ix.column_dimensions['A'].width = 34
wb.save(f'{OUT}/uu_tien_xac_nhan_theo_don_vi.xlsx')
print('điểm', len(need), 'điểm cần xác nhận', sum(bool(d['miss']) for d in need), 'đơn vị', len(summ))
print('top 10 ưu tiên:', [(d['cs'], d['diachi'][:30], d['uu_tien']) for d in sorted(need, key=lambda d: -d['uu_tien'])[:3]])
# ---- biểu đồ
BL, MD, GR = '#1F4E79', '#6BA3D6', '#B5B5B5'
plt.rcParams.update({'font.family': 'DejaVu Sans', 'axes.spines.top': False, 'axes.spines.right': False})
fig, ax = plt.subplots(figsize=(8, 3.6), dpi=150)
for i, (c, ten, _) in enumerate(COLS):
    cn = C.Counter(r[c + '_nguon_sau'] for r in S); n = len(S)
    a, b = cn['don_vi'] / n * 100, cn['lan_truyen'] / n * 100; rest = 100 - a - b
    ax.barh(i, a, color=BL, height=.6); ax.barh(i, b, left=a, color=MD, height=.6, edgecolor='white'); ax.barh(i, rest, left=a + b, color=GR, height=.6, edgecolor='white')
    ax.text(a / 2, i, f'{a:.0f}%', ha='center', va='center', color='white', fontsize=9)
ax.set_yticks(range(len(COLS))); ax.set_yticklabels([t for _, t, _ in COLS]); ax.invert_yaxis(); ax.set_xlim(0, 100)
ax.set_xlabel('% trong 2.515 mẫu'); ax.set_title('Nguồn gốc giá trị thuộc tính theo cột', loc='left', fontsize=11)
from matplotlib.patches import Patch
ax.legend(handles=[Patch(color=BL, label='Đơn vị cung cấp'), Patch(color=MD, label='Lan truyền (cùng điểm)'), Patch(color=GR, label='Suy luận / bỏ')], ncol=3, frameon=False, loc='upper center', bbox_to_anchor=(.45, -.2), fontsize=8)
fig.tight_layout(); fig.savefig(f'{OUT}/bieudo_nguon_goc.png'); plt.close(fig)
top = sorted(byu.items(), key=lambda kv: -kv[1]['n'])[:15]
fig, ax = plt.subplots(figsize=(8, 4.6), dpi=150)
vals = [v['real'] / v['tot'] * 100 for _, v in top]
ax.barh(range(len(top)), vals, color=BL, height=.6)
for i, v in enumerate(vals): ax.text(v + 1, i, f'{v:.0f}%', va='center', fontsize=8)
ax.set_yticks(range(len(top))); ax.set_yticklabels([k for k, _ in top], fontsize=8); ax.invert_yaxis(); ax.set_xlim(0, 100)
ax.set_xlabel('% ô (4 cột có trọng số) do đơn vị cung cấp'); ax.set_title('Độ phủ giá trị thật: 15 cơ sở có nhiều điểm nhất', loc='left', fontsize=11)
fig.tight_layout(); fig.savefig(f'{OUT}/bieudo_do_phu_don_vi.png'); plt.close(fig)
sim = np.load(f'{OUT}/_sim.npy'); e = np.array([10, 20, 30, 40, 50])
fig, ax = plt.subplots(figsize=(8, 3.6), dpi=150)
ax.plot(e, sim[:, 0], color=BL, marker='o', lw=2, label='Tương quan thứ hạng ρ so với bản gốc'); ax.plot(e, sim[:, 1], color='#C0504D', marker='s', lw=2, label='Tỉ lệ điểm giữ cùng tứ phân vị')
for x, y in zip(e, sim[:, 0]): ax.text(x, y + .03, f'{y:.2f}', ha='center', fontsize=8, color=BL)
for x, y in zip(e, sim[:, 1]): ax.text(x, y - .07, f'{y:.2f}', ha='center', fontsize=8, color='#C0504D')
ax.set_ylim(0, 1); ax.set_xlabel('Xác suất giá trị suy luận bị sai (%)'); ax.set_title('Độ nhạy của điểm R khi giá trị suy luận sai (1.000 lần mô phỏng, 1.329 điểm)', loc='left', fontsize=10)
ax.legend(frameon=False, fontsize=8, loc='upper right'); fig.tight_layout(); fig.savefig(f'{OUT}/bieudo_do_nhay.png'); plt.close(fig)

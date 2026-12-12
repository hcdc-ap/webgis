# Clip dọc 9:16 kiểu TikTok: "Mười và Giọt" (đồng bộ đề cương NCKH 2026). Dùng timeline3.json + audio3/.
# python build_clip3.py preview [cảnh,...]  -> khung PNG;  python build_clip3.py -> MP4 có tiếng
import sys, os, json, math, random, wave, subprocess
from functools import lru_cache
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import anime_char as AC

W, H, FPS = 1080, 1920, 20
D = os.path.dirname(os.path.abspath(__file__))
TL = json.load(open(os.path.join(D, "timeline3.json"), encoding="utf8")); SCN = TL["scenes"]; TOTAL = TL["total"]; SR = TL["sr"]
with wave.open(os.path.join(D, "audio3", "voice.wav")) as w_: VOICE = np.frombuffer(w_.readframes(w_.getnframes()), dtype=np.int16).astype(np.float32) / 32768

TEAL, ORANGE, INK, MUTED = (15, 118, 110), (240, 120, 30), (24, 38, 52), (110, 124, 138)
RED, GREEN, BG, PALE, WATER = (225, 60, 70), (30, 160, 95), (238, 248, 252), (214, 232, 238), (80, 175, 235)
SKIN = (255, 226, 204)

@lru_cache(None)
def F(s, b=True): return ImageFont.truetype(f"C:/Windows/Fonts/{'segoeuib' if b else 'segoeui'}.ttf", s)
def clamp(x): return max(0.0, min(1.0, x))
def ease(x): x = clamp(x); return x * x * (3 - 2 * x)
def back(x):                                        # bật lên có nảy
    x = clamp(x); c1 = 1.70158; c3 = c1 + 1
    return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2
def mix(a, b, k):
    k = clamp(k)
    return tuple(int(a[i] + (b[i] - a[i]) * k) for i in range(3))
def mouth(t):
    a = int((t - 0.03) * SR); b = int((t + 0.05) * SR)
    if a < 0 or b > len(VOICE): return 0.0
    return clamp(float(np.sqrt(np.mean(VOICE[a:b] ** 2))) / 0.11)

class C:
    def __init__(s, im, t, sc):
        s.im, s.d, s.t, s.sc = im, ImageDraw.Draw(im), t, sc
        s.st = [x["t0"] for x in sc["sents"]]; s.cur = max([i for i, a in enumerate(s.st) if t >= a - 0.05] or [-1])
    def k(s, i, delay=0.0, dur=0.45): return 0.0 if i >= len(s.st) or i < 0 else back((s.t - s.st[i] - delay) / dur)
    def e(s, i, delay=0.0, dur=0.5): return 0.0 if i >= len(s.st) or i < 0 else ease((s.t - s.st[i] - delay) / dur)
    def tx(s, xy, st, size, fill=INK, anchor="mm", a=1.0, bold=True, stroke=0, sf=None):
        if a <= 0.02: return
        f = mix(BG, fill, clamp(a)) if a < 1 else fill
        s.d.text(xy, st, font=F(max(8, int(size)), bold), fill=f, anchor=anchor, stroke_width=stroke, stroke_fill=sf)
    def box(s, x0, y0, x1, y1, fill=PALE, out=None, r=34, w=5): s.d.rounded_rectangle((x0, y0, x1, y1), r, fill=fill, outline=out, width=w)

def beaker(c, x, y, w, h, lv, col=WATER):
    d = c.d; lv = clamp(lv)
    if lv > 0.03: d.rectangle((x + 4, y + h * (1 - lv), x + w - 4, y + h - 4), fill=col)
    d.line((x, y, x + 10, y + h, x + w - 10, y + h, x + w, y), fill=INK, width=6, joint="curve")
    for q in (.25, .5, .75, 1.0): d.line((x + w - 30, y + h * (1 - q), x + w - 6, y + h * (1 - q)), fill=MUTED, width=3)
def cross(c, x, y, r, col=RED, w=10): c.d.line((x - r, y - r, x + r, y + r), fill=col, width=w); c.d.line((x - r, y + r, x + r, y - r), fill=col, width=w)
def tick(c, x, y, r, col=GREEN, w=10): c.d.line((x - r, y, x - r * .3, y + r * .8, x + r, y - r * .8), fill=col, width=w, joint="curve")
def person(c, x, y, s=1.0, q=False, col=TEAL, label=None):
    d = c.d; d.ellipse((x - 36 * s, y - 16 * s, x + 36 * s, y + 58 * s), fill=col); d.ellipse((x - 28 * s, y - 78 * s, x + 28 * s, y - 20 * s), fill=SKIN, outline=INK, width=3)
    d.pieslice((x - 32 * s, y - 92 * s, x + 32 * s, y - 34 * s), 180, 360, fill=(255, 196, 40))
    if q: c.tx((x, y - 48 * s), "?", 34 * s, INK)
    elif label: c.tx((x, y + 20 * s), label, 28 * s, (255, 255, 255))
def tag(c, txt, y=46, col=ORANGE, bg=(255, 240, 200)):
    f = F(36); w = f.getlength(txt) + 54; c.box(W / 2 - w / 2, y, W / 2 + w / 2, y + 64, bg, col, 24, 4); c.tx((W / 2, y + 32), txt, 36, col)
def map_(c, y0=250, y1=800, n=180, seed=4, a=1.0, blind_zone=True):
    c.box(70, y0, 1010, y1, mix(BG, PALE, a), TEAL if a > 0.5 else None, 36, 4)
    # vẽ lưới đường ống cấp nước trừu tượng (tỉ lệ theo chiều cao hộp)
    if a > 0.2:
        h = y1 - y0
        for px0, py0, px1, py1 in [(130, y0 + 0.26 * h, 920, y0 + 0.26 * h), (240, y0 + 0.14 * h, 240, y1 - 0.14 * h), (540, y0 + 0.12 * h, 540, y1 - 0.18 * h), (140, y0 + 0.64 * h, 680, y0 + 0.64 * h)]:
            c.d.line((px0, py0, px1, py1), fill=(176, 208, 218), width=10)
    rnd = random.Random(seed)
    for _ in range(int(n * a)):
        x, y = rnd.uniform(105, 975), rnd.uniform(y0 + 30, y1 - 30)
        if blind_zone and 660 < x < 960 and y0 + 220 < y < y1 - 40: continue
        c.d.ellipse((x - 6, y - 6, x + 6, y + 6), fill=(70, 145, 155))
def scale(c, x, y, n1, n2, tilt):
    d = c.d; d.polygon((x - 50, y + 260, x + 50, y + 260, x, y + 30), fill=(120, 140, 150)); dy = 76 * tilt
    d.line((x - 300, y - dy, x + 300, y + dy), fill=INK, width=14)
    for sx, sy, n, lab, col in ((x - 300, y - dy, n1, "A", ORANGE), (x + 300, y + dy, n2, "B", TEAL)):
        d.line((sx, sy, sx - 90, sy + 125), fill=INK, width=4); d.line((sx, sy, sx + 90, sy + 125), fill=INK, width=4); d.line((sx - 100, sy + 125, sx + 100, sy + 125), fill=INK, width=10)
        for q in range(n): d.rounded_rectangle((sx - 80 + (q % 3) * 56, sy + 117 - 52 * (q // 3 + 1), sx - 30 + (q % 3) * 56, sy + 117 - 52 * (q // 3)), 6, fill=col, outline=INK, width=3)
        c.tx((sx, sy + 165), lab, 58, col)

# ---------------------------------------------------------------- 8 cảnh (nội dung nằm ở y 40..1090)
def s1(c):
    cur = c.cur
    c.tx((540, 125), "Mạng lưới nước sạch TP.HCM", 62 * max(c.k(0, 0, 0.45), 0.01), TEAL, a=c.e(0))
    c.tx((540, 195), "Nhân lực ngoại kiểm có hạn", 44, MUTED, a=c.e(0, 0.2))
    map_(c, 250, 770, 200, seed=4, a=c.e(0, 0.25, 0.6), blind_zone=True)
    if cur >= 0:
        # vùng trống chưa giám sát
        c.box(670, 480, 955, 725, (190, 212, 222), MUTED, 28, 4)
        c.tx((812, 602), "Vùng trống\nchưa lấy mẫu", 34, MUTED, a=c.e(0, 0.5))
    if cur >= 1:
        for i, (x, y) in enumerate([(240, 380), (540, 580), (812, 540), (390, 690)]):
            r = 22 + 7 * math.sin(c.t * 7 + i); c.d.ellipse((x - r, y - r, x + r, y + r), fill=RED); c.tx((x + 34, y - 34), "?", 46, RED)
        c.box(120, 820, 960, 960, (255, 255, 255), ORANGE, 32, 6)
        c.tx((540, 890), "Chọn ở đâu để TỐI ƯU NHẤT?", 56 * max(c.k(1, 0, 0.4), 0.01), ORANGE)
    if cur >= 2:
        c.tx((540, 1030), "Thay vì chỉ chọn theo kinh nghiệm!", 48, TEAL, a=c.e(2))
    return ("wave" if cur == 2 else "rest"), ("worry" if cur == 1 else "happy" if cur == 2 else "ok")

def s2(c):
    cur = c.cur
    if cur == 0:
        c.tx((540, 140), "Xây dựng bộ tiêu chí nguy cơ", 60, TEAL, a=c.e(0))
        map_(c, 220, 780, 160, seed=7, a=c.e(0, 0.1, 0.5), blind_zone=False)
        k = c.k(0, 0.2, 0.45); x, y = 540, 470
        for rr in (150, 105): c.d.ellipse((x - rr * k, y - rr * k, x + rr * k, y + rr * k), outline=ORANGE, width=5)
        c.d.ellipse((x - 76 * k, y - 76 * k, x + 76 * k, y + 76 * k), fill=RED); c.d.polygon((x - 58 * k, y + 46 * k, x + 58 * k, y + 46 * k, x, y + 180 * k), fill=RED); c.d.ellipse((x - 28 * k, y - 28 * k, x + 28 * k, y + 28 * k), fill=(255, 255, 255))
        c.box(160, 840, 920, 980, (255, 255, 255), ORANGE, 32, 6)
        c.tx((540, 910), "Chọn vị trí giám sát tối ưu", 52 * max(c.k(0, 0.5, 0.4), 0.01), ORANGE)
    if cur >= 1:
        rows = [("1", "10 chuyên gia lập\nbộ tiêu chí & trọng số", "p"), ("2", "Chấm điểm & lập\nbản đồ ưu tiên GIS", "m"), ("3", "Kiểm định độc lập bằng\ndữ liệu mẫu 2025", "v")]
        for i, (n, lab, ic) in enumerate(rows):
            a = c.e(1, 0.7 * i, 0.4)
            if a <= 0: continue
            y = 110 + i * 325 + (1 - a) * 50
            c.box(70, y, 1010, y + 285, (255, 255, 255), TEAL, 36, 6); c.d.ellipse((100, y + 30, 190, y + 120), fill=TEAL); c.tx((145, y + 75), n, 58, (255, 255, 255))
            cx, cy = 835, y + 142
            if ic == "p":
                for q in range(3): person(c, cx - 105 + q * 105, cy + 28, 1.05)
            elif ic == "m":
                c.box(cx - 120, cy - 85, cx + 120, cy + 85, PALE, TEAL, 20, 4)
                for px, py, pc in [(cx - 55, cy - 25, RED), (cx + 35, cy + 20, ORANGE), (cx + 65, cy - 35, TEAL)]:
                    c.d.ellipse((px - 18, py - 18, px + 18, py + 18), fill=pc)
            else:
                c.box(cx - 115, cy - 80, cx + 115, cy + 80, (245, 252, 248), GREEN, 20, 4)
                c.d.line((cx - 80, cy + 50, cx - 30, cy - 10, cx + 25, cy - 45, cx + 80, cy - 55), fill=GREEN, width=10, joint="curve")
            [c.tx((215, y + 108 + 62 * q), ln, 44, INK, "lm") for q, ln in enumerate(lab.split("\n"))]
    return ("point" if cur >= 1 else "up"), "ok"

def s3(c):
    cur = c.cur
    if cur == 0:
        c.tx((540, 120), "Hội đồng 10 chuyên gia đa ngành", 56, TEAL, a=c.e(0))
        c.tx((540, 190), "Y tế công cộng · Môi trường · Cấp nước · GIS", 38, MUTED, a=c.e(0, 0.15))
        for q in range(10):
            kk = c.k(0, 0.08 * q, 0.35)
            if kk <= 0.05: continue
            px = 170 + (q % 5) * 185; py = 390 + (q // 5) * 260
            c.box(px - 75, py - 110, px + 75, py + 95, (255, 255, 255), TEAL, 24, 4)
            person(c, px, py + 15, 0.95, col=ORANGE if q >= 7 else TEAL, label=str(q + 1))
        c.tx((540, 860), "Độc lập & đại diện đơn vị cấp nước", 42, INK, a=c.e(0, 0.6))
    if cur == 1:
        c.tx((540, 95), "3 nhóm tiêu chí nguy cơ", 58, TEAL, a=c.e(1))
        groups = [
            ("1. Khả năng xảy ra", "Cuối mạng, áp lực thấp, bể chứa, giếng khoan…", ORANGE),
            ("2. Hậu quả", "Mật độ dân số, cơ sở y tế – giáo dục…", TEAL),
            ("3. Độ bao phủ giám sát", "Vùng mù chưa có điểm lấy mẫu, mật độ điểm…", (65, 115, 185)),
        ]
        for i, (ttl, sub, col) in enumerate(groups):
            kk = c.k(1, 0.25 * i, 0.4)
            if kk <= 0.05: continue
            y = 180 + i * 285
            c.box(70, y, 1010, y + 240, (255, 255, 255), col, 34, 6)
            c.box(95, y + 28, 165, y + 98, col, None, 18)
            c.tx((130, y + 63), str(i + 1), 44, (255, 255, 255))
            c.tx((195, y + 63), ttl, 48, col, "lm")
            c.tx((110, y + 165), sub, 38, INK, "lm")
    if cur == 2:
        c.tx((540, 105), "Delphi 2 vòng · Ẩn danh (KAMET)", 56, TEAL, a=c.e(2))
        for q in range(10):
            px = 135 + (q % 5) * 202; py = 250 + (q // 5) * 160
            c.box(px - 72, py - 52, px + 72, py + 52, (255, 255, 255), TEAL, 20, 4)
            c.tx((px, py), f"CG {q + 1}", 34, TEAL)
        for j, nm in enumerate(("Vòng 1", "Vòng 2")):
            a = c.k(2, 0.3 + j * 0.7, 0.4)
            if a > 0.2:
                c.box(120 + j * 440, 560, 520 + j * 440, 685, mix(BG, ORANGE, 0.22), ORANGE, 28, 5)
                c.tx((320 + j * 440, 622), nm + " · ẩn danh", 42 * min(a, 1), INK)
        c.box(140, 760, 940, 960, (255, 255, 255), GREEN, 34, 6)
        c.tx((540, 830), "Chốt bộ tiêu chí đồng thuận", 50, GREEN, a=c.e(2, 1.1))
        c.tx((540, 905), "Không ngồi chung bàn → không bị chi phối", 38, MUTED, a=c.e(2, 1.2))
    return ("point" if cur >= 1 else "up"), "ok"

def s4(c):
    cur = c.cur
    if cur <= 1:
        c.tx((540, 110), "Phương pháp AHP · So sánh cặp", 58, TEAL, a=c.e(0))
        scale(c, 540, 350, 3, 1, 0.55 * c.e(0, 0.4, 1.0))
        if cur == 1:
            c.tx((540, 770), "A = 3 × B", 92 * max(c.k(1, 0.1, 0.4), 0.01), ORANGE)
            c.tx((540, 895), "A = 5 × C", 92 * max(c.k(1, 0.9, 0.4), 0.01), ORANGE)
    if cur == 2:
        c.tx((540, 125), "Kiểm định nhất quán & Trọng số", 54, TEAL)
        for i, (n, v, col) in enumerate((("A", 0.633, ORANGE), ("B", 0.261, TEAL), ("C", 0.106, MUTED))):
            kk = c.e(2, 0.15 * i, 0.7); y = 205 + i * 115
            c.tx((130, y + 40), n, 56, INK)
            c.d.rounded_rectangle((200, y + 6, 200 + 620 * v / 0.7 * kk, y + 76), 18, fill=col)
            c.tx((220 + 620 * v / 0.7 * kk, y + 40), f"{v*100*kk:.0f}%", 48, INK, "lm")
        x0, x1, y = 100, 980, 660
        c.tx((540, 550), "Tỷ số nhất quán (CR)", 44, TEAL)
        c.d.rectangle((x0, y, x1, y + 68), fill=(220, 238, 226))
        c.d.rectangle((x0 + (x1 - x0) * .5, y, x1, y + 68), fill=(252, 218, 220))
        c.d.line((x0 + (x1 - x0) * .5, y - 20, x0 + (x1 - x0) * .5, y + 88), fill=RED, width=8)
        c.tx((x0 + (x1 - x0) * .5, y - 46), "ngưỡng CR ≤ 0,10", 36, RED)
        nx = x0 + (x1 - x0) * (0.033 / 0.2) * c.e(2, 0.2, 0.9)
        c.d.polygon((nx - 22, y - 10, nx + 22, y - 10, nx, y + 52), fill=INK)
        kk = c.k(2, 1.0, 0.4); c.box(260, 785, 820, 930, mix(BG, GREEN, 0.2), GREEN, 36, 7); c.tx((540, 857), "CR ≤ 0,10 · ĐẠT", 68 * max(kk, 0.01), GREEN)
    if cur >= 1: tag(c, "số minh họa cách tính", 995)
    return ("point" if cur in (1, 2) else "rest"), "ok"

def s5(c):
    cur = c.cur
    if cur == 0:
        c.tx((540, 120), "Chấm điểm nguy cơ R cho từng điểm", 54, TEAL, a=c.e(0))
        c.box(90, 220, 990, 420, (255, 255, 255), TEAL, 32, 6)
        c.tx((540, 320), "R = Σ (trọng số × giá trị chuẩn hóa)", 46, INK, a=c.e(0, 0.2))
        bars = [("Cuối mạng · Áp lực yếu", 0.92, RED), ("Mạng giữa · Dân cư đông", 0.56, ORANGE), ("Đầu nguồn · Ổn định", 0.18, GREEN)]
        for i, (lb, val, col) in enumerate(bars):
            y = 485 + i * 175; kk = c.e(0, 0.4 + 0.3 * i, 0.7)
            c.box(90, y, 990, y + 135, (255, 255, 255), col, 26, 4)
            c.tx((130, y + 42), lb, 38, INK, "lm")
            c.d.rounded_rectangle((130, y + 74, 130 + 760 * val * kk, y + 110), 14, fill=col)
            c.tx((955, y + 90), f"#{i + 1}", 42, col, "rm")
    if cur == 1:
        c.tx((540, 115), "Chồng lớp có trọng số trên GIS (WLC)", 50, TEAL)
        layers = [("Lớp 1: Khả năng xảy ra", ORANGE, 220), ("Lớp 2: Hậu quả", TEAL, 360), ("Lớp 3: Độ bao phủ", (65, 115, 185), 500)]
        for i, (lb, col, yy) in enumerate(layers):
            a = c.e(1, 0.2 * i, 0.5)
            c.d.polygon([(220, yy), (910, yy), (840, yy + 95), (150, yy + 95)], fill=mix(BG, col, 0.28 * a), outline=col, width=4)
            c.tx((530, yy + 47), lb, 36, col, a=a)
        c.tx((540, 645), "↓ chồng lớp WLC", 46, INK, a=c.e(1, 0.7))
        map_(c, 695, 1020, 140, seed=11, a=c.e(1, 0.8), blind_zone=False)
        for px, py, col in [(300, 810, RED), (470, 910, ORANGE), (760, 830, RED)]:
            c.d.ellipse((px - 22, py - 22, px + 22, py + 22), fill=col, outline=(255, 255, 255), width=4)
        c.tx((540, 1055), "Bản đồ ưu tiên vị trí giám sát", 44, ORANGE, a=c.e(1, 1.0))
    if cur == 2:
        c.tx((540, 110), "Nội suy không gian IDW", 60, TEAL)
        c.tx((540, 175), "Phát hiện vùng mù chưa có điểm lấy mẫu", 42, MUTED)
        # Vẽ lưới ô màu nội suy IDW giả lập mượt trên bản đồ
        x0, y0, x1, y1 = 90, 230, 990, 890
        c.box(x0, y0, x1, y1, PALE, TEAL, 34, 5)
        cols, rows = 18, 12
        cw, rh = (x1 - x0 - 40) / cols, (y1 - y0 - 40) / rows
        sweep = c.e(2, 0.1, 1.3)
        anchors = [(260, 380, RED), (430, 620, ORANGE), (330, 790, GREEN), (580, 360, TEAL)]
        for r in range(rows):
            for cl in range(cols):
                if cl / cols > sweep: continue
                cx = x0 + 20 + (cl + 0.5) * cw; cy = y0 + 20 + (r + 0.5) * rh
                if 660 < cx < 945 and 470 < cy < 840:
                    fill = (176, 194, 206)  # vùng mù chưa có điểm đo
                else:
                    # nội suy khoảng cách nghịch đảo IDW từ các điểm neo
                    ws = [1.0 / max(((cx - ax) ** 2 + (cy - ay) ** 2), 400.0) for ax, ay, _ in anchors]
                    sw = sum(ws)
                    rgb = tuple(int(sum(ws[j] * anchors[j][2][k] for j in range(len(anchors))) / sw) for k in range(3))
                    fill = mix(BG, rgb, 0.55)
                c.d.rectangle((cx - cw * 0.45, cy - rh * 0.45, cx + cw * 0.45, cy + rh * 0.45), fill=fill)
        for ax, ay, col in anchors:
            c.d.ellipse((ax - 16, ay - 16, ax + 16, ay + 16), fill=col, outline=(255, 255, 255), width=4)
        # Vùng mù nổi bật
        pulse = 0.6 + 0.4 * math.sin(c.t * 6)
        c.box(665, 475, 945, 835, None, mix(ORANGE, RED, pulse), 28, 7)
        c.tx((805, 635), "VÙNG MÙ", 46, RED, a=c.e(2, 1.0))
        c.tx((805, 695), "Chưa có điểm\ngiám sát!", 34, INK, a=c.e(2, 1.1))
        c.box(75, 930, 1005, 1045, (255, 255, 255), ORANGE, 30, 5)
        c.tx((540, 987), "IDW giúp tìm khoảng trống để bổ sung điểm", 37, ORANGE, a=c.e(2, 1.2))
    return ("point" if cur >= 1 else "up"), "ok"

def s6(c):
    cur = c.cur
    if cur == 0:
        k = c.k(0, 0, 0.5); c.tx((540, 310), "?", 420 * max(k, .01), ORANGE)
        c.tx((540, 740), "Bộ tiêu chí mới có đúng", 64, TEAL, a=c.e(0, 0.25))
        c.tx((540, 830), "thực tế không?", 64, TEAL, a=c.e(0, 0.35))
    if cur >= 1:
        tag(c, "DỮ LIỆU 2025 · CHỈ DÙNG KIỂM ĐỊNH", 48, TEAL, (224, 245, 242))
        k1 = c.k(1, 0, 0.45); c.tx((540, 245), f"{int(2515 * clamp(c.e(1, 0, 1.1))):,}".replace(",", "."), 180 * max(k1, 0.01), TEAL)
        c.tx((540, 365), "mẫu ngoại kiểm năm 2025", 52, INK, a=c.e(1, 0.2))
    if cur >= 2:
        k2 = c.k(2, 0, 0.45); c.tx((540, 465), "↓ gộp theo tọa độ", 48, MUTED, a=c.e(2))
        c.tx((540, 575), f"{int(1330 * clamp(c.e(2, 0.2, 1.0))):,}".replace(",", "."), 180 * max(k2, 0.01), ORANGE)
        c.tx((540, 690), "điểm giám sát duy nhất", 50, INK, a=c.e(2, 0.3))
    if cur >= 3:
        g = [("A", [0, 0, 1]), ("B", [0, 0]), ("C", [1])]; n = 0
        for gi, (nm, ss) in enumerate(g):
            x = 90 + gi * 310; a = c.e(3, 0.15 * gi, 0.4)
            c.box(x, 760, x + 290, 1020, (255, 255, 255), TEAL, 28, 5); c.tx((x + 145, 796), f"Điểm {nm}", 42, TEAL, a=a)
            for si, s in enumerate(ss):
                kk = c.k(3, 0.2 + n * 0.2, 0.3); n += 1; cx = x + 60 + si * 85; cy = 880
                c.d.ellipse((cx - 30 * kk, cy - 30 * kk, cx + 30 * kk, cy + 30 * kk), fill=RED if s else GREEN)
                if s and kk > 0.7: cross(c, cx, cy, 11, (255, 255, 255), 6)
            bad = any(ss); col = RED if bad else GREEN; a2 = c.e(3, 1.0)
            if a2 > 0: c.box(x + 25, 938, x + 265, 1002, col, None, 28); c.tx((x + 145, 970), "KHÔNG ĐẠT" if bad else "ĐẠT", 36, (255, 255, 255), a=a2)
        c.tx((540, 1060), "≥ 1 mẫu không đạt → điểm KHÔNG ĐẠT (ví dụ quy tắc)", 34, MUTED, a=c.e(3, 1.1))
    return ("point" if cur >= 2 else "up" if cur == 1 else "rest"), ("surprise" if cur == 0 else "ok")

def s7(c):
    cur = c.cur
    if cur == 0:
        c.tx((540, 115), "Nguyên tắc kiểm định độc lập", 58, TEAL, a=c.e(0))
        c.box(70, 230, 470, 650, (255, 255, 255), TEAL, 34, 6)
        c.tx((270, 350), "BỘ TIÊU CHÍ", 44, TEAL); c.tx((270, 440), "Tính điểm\nnguy cơ R", 42, INK); c.tx((270, 560), "(Delphi + AHP)", 34, MUTED)
        c.box(610, 230, 1010, 650, (255, 255, 255), ORANGE, 34, 6)
        c.tx((810, 350), "KẾT QUẢ 2025", 44, ORANGE); c.tx((810, 440), "Đạt / Không đạt\nthực tế", 40, INK); c.tx((810, 560), "(Đáp án kiểm định)", 34, MUTED)
        c.d.line((540, 210, 540, 680), fill=RED, width=10)
        c.box(75, 740, 1005, 950, (255, 240, 242), RED, 32, 6)
        c.tx((540, 815), "KHÔNG dùng kết quả 2025 để chấm điểm!", 38, RED)
        c.tx((540, 890), "Tránh vòng lặp tự khẳng định", 38, INK)
    if cur == 1:
        c.tx((540, 120), "Mở đáp án 2025 để đối chiếu", 56, ORANGE)
        c.box(90, 230, 990, 520, (255, 255, 255), RED, 32, 6)
        c.tx((135, 310), "Nhóm nguy cơ CAO (R cao)", 44, RED, "lm")
        c.tx((135, 420), "Kỳ vọng tỷ lệ không đạt CAO HƠN", 40, INK, "lm", a=c.e(1, 0.4))
        c.box(90, 580, 990, 870, (255, 255, 255), GREEN, 32, 6)
        c.tx((135, 660), "Nhóm nguy cơ THẤP (R thấp)", 44, GREEN, "lm")
        c.tx((135, 770), "Kỳ vọng tỷ lệ không đạt THẤP HƠN", 40, INK, "lm", a=c.e(1, 0.7))
        c.tx((540, 960), "Đối chiếu 1.330 điểm sau phân tầng nguy cơ", 40, MUTED, a=c.e(1, 0.9))
    if cur == 2:
        c.tx((540, 110), "Kiểm định thống kê & ROC–AUC", 56, TEAL)
        # Vẽ đồ thị đường cong ROC minh họa (không bịa số 83%)
        x0, y0, x1, y1 = 160, 190, 920, 690
        c.box(x0 - 40, y0 - 20, x1 + 40, y1 + 60, (255, 255, 255), TEAL, 32, 5)
        c.d.line((x0, y1, x1, y1), fill=INK, width=5); c.d.line((x0, y0, x0, y1), fill=INK, width=5)
        # đường chéo 0.5
        for q in range(18):
            xa = x0 + (x1 - x0) * q / 18; ya = y1 - (y1 - y0) * q / 18
            xb = x0 + (x1 - x0) * (q + 0.5) / 18; yb = y1 - (y1 - y0) * (q + 0.5) / 18
            c.d.line((xa, ya, xb, yb), fill=MUTED, width=4)
        prog = c.e(2, 0.1, 1.6)
        pts = []
        for s in range(41):
            u = (s / 40) * prog
            v = 1 - (1 - u) ** 3.2
            pts.append((x0 + u * (x1 - x0), y1 - v * (y1 - y0)))
        if len(pts) > 1: c.d.line(pts, fill=ORANGE, width=11, joint="curve")
        c.tx((680, 555), "Đường cong ROC–AUC", 36, ORANGE, a=c.e(2, 0.7))
        c.tx((540, 725), "Độ nhạy · Độ đặc hiệu · Ngẫu nhiên = 0,5", 32, MUTED, bold=False)
        pills = [("χ² / Fisher", 220), ("Logistic (OR)", 540), ("ROC – AUC", 860)]
        for i, (lb, px) in enumerate(pills):
            kk = c.k(2, 0.4 + 0.3 * i, 0.4)
            if kk > 0.1:
                c.box(px - 140, 810, px + 140, 915, (224, 245, 242), TEAL, 26, 5)
                c.tx((px, 862), lb, 36 * min(kk, 1), TEAL)
        c.tx((540, 990), "Đánh giá trên số liệu thực tế khi triển khai đề tài", 36, MUTED, a=c.e(2, 1.2))
    return ("point" if cur == 1 else "wave" if cur == 2 else "up"), ("happy" if cur == 2 else "ok")

def s8(c):
    cur = c.cur
    c.tx((540, 130), "Chọn vị trí giám sát tối ưu nhất", 58 * max(c.k(0, 0, 0.45), 0.01), TEAL)
    map_(c, 220, 790, 260, seed=9, a=1.0, blind_zone=False)
    rnd = random.Random(21)
    for i in range(14):
        x, y = rnd.uniform(130, 950), rnd.uniform(260, 750)
        r = 14 + 6 * math.sin(c.t * 5 + i)
        c.d.ellipse((x - r, y - r, x + r, y + r), fill=RED if i < 6 else ORANGE, outline=(255, 255, 255), width=3)
    c.box(665, 455, 945, 735, (230, 246, 238), GREEN, 26, 6)
    c.tx((805, 595), "Phủ kín\nvùng mù", 40, GREEN)
    c.box(65, 835, 1015, 1055, (255, 255, 255), TEAL, 44, 7)
    c.tx((540, 905), "Bản đồ ưu tiên trên WebGIS", 52, TEAL)
    c.tx((540, 985), "Giám sát đúng chỗ, đúng nguy cơ · Đọc thêm đề tài ▼", 33, ORANGE, a=c.e(1) if cur >= 1 else 0.7)
    return ("wave" if cur == 1 else "up"), "happy"

FN = [s1, s2, s3, s4, s5, s6, s7, s8]

def wrap(s, f, mw):
    out, cur = [], ""
    for w_ in s.split():
        tt = (cur + " " + w_).strip()
        if f.getlength(tt) <= mw: cur = tt
        else: out.append(cur); cur = w_
    return out + [cur]

def caption(c):
    cur = None
    for s in c.sc["sents"]:
        if s["t0"] - 0.04 <= c.t <= s["t1"] + 0.3: cur = s
    if not cur: return
    size = 52; lines = wrap(cur["text"], F(size), 940)
    if len(lines) > 3: size = 44; lines = wrap(cur["text"], F(size), 940)
    y0 = 1215 - (len(lines) * (size + 18)) // 2 + (size + 18) // 2; pop = back((c.t - cur["t0"]) / 0.18)
    for i, ln in enumerate(lines):
        c.d.text((540, y0 + i * (size + 18)), ln, font=F(int(size * min(1.0, 0.8 + 0.2 * pop))), fill=(255, 255, 255), anchor="mm", stroke_width=6, stroke_fill=(20, 32, 46))

def render(t):
    si = max([i for i, s in enumerate(SCN) if t >= s["t0"]] or [0]); sc = SCN[si]
    im = Image.new("RGB", (W, H), BG); c = C(im, t, sc)
    d = c.d
    for yy in range(1300, H, 4): d.rectangle((0, yy, W, yy + 4), fill=mix(BG, (200, 230, 236), (yy - 1300) / 620))
    pose, mood = FN[si](c)
    act = any(s["t0"] <= t <= s["t1"] for s in sc["sents"])
    ch = AC.muoi(t, mouth(t) if act else 0.0, mood, pose); gt = AC.giot(t, "worry" if mood == "worry" else "ok")
    ph = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    ph.alpha_composite(ch.resize((470, 543)), (30, 1377)); ph.alpha_composite(gt.resize((220, 253)), (800, 1620))
    im = Image.alpha_composite(im.convert("RGBA"), ph).convert("RGB"); c = C(im, t, sc); caption(c)
    # nháy trắng khi chuyển cảnh
    dt = t - sc["t0"]
    if 0 <= dt < 0.18 and si > 0: im = Image.blend(im, Image.new("RGB", (W, H), (255, 255, 255)), 0.6 * (1 - dt / 0.18))
    if si == 0 and c.cur == 2:
        c.tx((265, 1360), "Mười", 46, TEAL, stroke=0); c.tx((910, 1590), "Giọt", 46, (30, 130, 200))
    return im

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "preview":
        os.makedirs(os.path.join(D, "preview3"), exist_ok=True); sel = sys.argv[2].split(",") if len(sys.argv) > 2 else None
        for si, sc in enumerate(SCN):
            if sel and str(si + 1) not in sel: continue
            for j, s in enumerate(sc["sents"]):
                render(s["t0"] + min(1.6, (s["t1"] - s["t0"]) * 0.85)).save(os.path.join(D, "preview3", f"s{si+1}_{j}.png"))
        sys.exit()
    import imageio, imageio_ffmpeg
    out = os.path.join(D, "silent3.mp4"); wr = imageio.get_writer(out, fps=FPS, codec="libx264", quality=7, macro_block_size=1)
    n = int(TOTAL * FPS)
    for f in range(n):
        wr.append_data(np.asarray(render(f / FPS)))
        if f % 200 == 0: print("khung", f, "/", n, flush=True)
    wr.close()
    final = os.path.join(D, "MUOI_VA_GIOT_TIKTOK.mp4")
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-i", out, "-i", os.path.join(D, "audio3", "final.wav"), "-c:v", "copy", "-c:a", "aac", "-b:a", "160k", "-shortest", final], check=True)
    os.remove(out); print("xong", final)

# Clip dọc 9:16 kiểu TikTok: "Mười và Giọt" (bản nhanh, nhân vật anime). Dùng timeline3.json + audio3/.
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
def mix(a, b, k): return tuple(int(a[i] + (b[i] - a[i]) * k) for i in range(3))
def fmt(x, d=2): return f"{x:.{d}f}".replace(".", ",")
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
def house(c, x, y, s=1.0, col=(214, 164, 120)):
    d = c.d; d.rectangle((x - 70 * s, y - 70 * s, x + 70 * s, y + 30 * s), fill=col, outline=INK, width=4)
    d.polygon((x - 86 * s, y - 70 * s, x + 86 * s, y - 70 * s, x, y - 150 * s), fill=(205, 85, 75), outline=INK)
    d.rectangle((x - 16 * s, y - 30 * s, x + 16 * s, y + 30 * s), fill=(120, 86, 64))
def cross(c, x, y, r, col=RED, w=10): c.d.line((x - r, y - r, x + r, y + r), fill=col, width=w); c.d.line((x - r, y + r, x + r, y - r), fill=col, width=w)
def tick(c, x, y, r, col=GREEN, w=10): c.d.line((x - r, y, x - r * .3, y + r * .8, x + r, y - r * .8), fill=col, width=w, joint="curve")
def person(c, x, y, s=1.0, q=True):
    d = c.d; d.ellipse((x - 40 * s, y - 20 * s, x + 40 * s, y + 70 * s), fill=TEAL); d.ellipse((x - 32 * s, y - 90 * s, x + 32 * s, y - 24 * s), fill=SKIN, outline=INK, width=3)
    d.pieslice((x - 36 * s, y - 104 * s, x + 36 * s, y - 40 * s), 180, 360, fill=(255, 196, 40))
    if q: c.tx((x, y - 56 * s), "?", 38 * s, INK)
def tag(c, txt, y=70):
    f = F(40); w = f.getlength(txt) + 56; c.box(W / 2 - w / 2, y, W / 2 + w / 2, y + 70, (255, 240, 200), ORANGE, 24, 4); c.tx((W / 2, y + 35), txt, 40, ORANGE)
def map_(c, y0=470, y1=910, n=200, seed=4, a=1.0):
    c.box(70, y0, 1010, y1, mix(BG, PALE, a), None, 36); rnd = random.Random(seed)
    for _ in range(int(n * a)):
        x, y = rnd.uniform(100, 980), rnd.uniform(y0 + 30, y1 - 30); c.d.ellipse((x - 6, y - 6, x + 6, y + 6), fill=(110, 170, 175))
def scale(c, x, y, n1, n2, tilt):
    d = c.d; d.polygon((x - 50, y + 270, x + 50, y + 270, x, y + 30), fill=(120, 140, 150)); dy = 80 * tilt
    d.line((x - 300, y - dy, x + 300, y + dy), fill=INK, width=14)
    for sx, sy, n, lab, col in ((x - 300, y - dy, n1, "A", ORANGE), (x + 300, y + dy, n2, "B", TEAL)):
        d.line((sx, sy, sx - 90, sy + 130), fill=INK, width=4); d.line((sx, sy, sx + 90, sy + 130), fill=INK, width=4); d.line((sx - 100, sy + 130, sx + 100, sy + 130), fill=INK, width=10)
        for q in range(n): d.rounded_rectangle((sx - 80 + (q % 3) * 56, sy + 122 - 54 * (q // 3 + 1), sx - 30 + (q % 3) * 56, sy + 122 - 54 * (q // 3)), 6, fill=col, outline=INK, width=3)
        c.tx((sx, sy + 170), lab, 60, col)

# ---------------------------------------------------------------- 8 cảnh (nội dung nằm ở y 40..1090)
def s1(c):
    cur = c.cur
    k = c.k(0, 0, 0.5); c.tx((540, 240), "1.330", 260 * max(k, 0.01), TEAL, a=min(1, k * 3)); c.tx((540, 410), "điểm cần kiểm tra nước", 62, INK, a=c.e(0, 0.2))
    map_(c, 500, 930, 220, a=c.e(0, 0.3, 0.6))
    if cur >= 1:
        kk = c.k(1, 0, 0.35)
        for hx in (400, 680): c.d.ellipse((hx - 56 * kk, 770 - 56 * kk, hx + 56 * kk, 770 + 56 * kk), fill=SKIN, outline=INK, width=5)
        c.tx((540, 985), "Chỉ có 2 bàn tay!", 64, ORANGE, a=c.e(1))
    if cur >= 2:
        for i, (x, y) in enumerate([(260, 640), (560, 700), (840, 590), (700, 840)]):
            r = 22 + 7 * math.sin(c.t * 7 + i); c.d.ellipse((x - r, y - r, x + r, y + r), fill=RED); c.tx((x + 36, y - 36), "?", 50, RED)
        c.tx((540, 1070), "Đi đâu trước?", 84 * max(c.k(2, 0, 0.4), 0.01), RED)
    return ("wave" if cur == 3 else "rest"), ("worry" if cur == 2 else "happy" if cur == 3 else "ok")

def s2(c):
    cur = c.cur
    if cur == 0:
        k = c.k(0, 0, 0.5); x, y = 540, 520
        c.d.ellipse((x - 120 * k, y - 120 * k, x + 120 * k, y + 120 * k), fill=RED); c.d.polygon((x - 90 * k, y + 70 * k, x + 90 * k, y + 70 * k, x, y + 260 * k), fill=RED); c.d.ellipse((x - 44 * k, y - 44 * k, x + 44 * k, y + 44 * k), fill=(255, 255, 255))
        k2 = c.k(0, 0.5, 0.45); c.box(x + 140, y - 230, x + 470, y - 90, (255, 255, 255), ORANGE, 30, 6) if k2 > 0.3 else None
        c.tx((x + 305, y - 160), "R = 0,87", 66 * max(k2, 0.01), ORANGE, a=min(1, k2 * 2)); c.tx((540, 900), "Mỗi vị trí có một điểm nguy cơ", 54, INK, a=c.e(0, 0.8))
    if cur >= 1:
        rows = [("1", "Chuyên gia\nchọn yếu tố", "p"), ("2", "Chấm điểm\nnguy cơ", "b"), ("3", "Kiểm chứng bằng\nkết quả thật", "v")]
        for i, (n, lab, ic) in enumerate(rows):
            a = c.e(1, 0.7 * i, 0.4)
            if a <= 0: continue
            y = 120 + i * 320 + (1 - a) * 60
            c.box(70, y, 1010, y + 280, (255, 255, 255), TEAL, 36, 6); c.d.ellipse((100, y + 30, 190, y + 120), fill=TEAL); c.tx((145, y + 75), n, 60, (255, 255, 255))
            cx, cy = 850, y + 140
            if ic == "p":
                for q in range(3): person(c, cx - 120 + q * 120, cy + 30, 1.2)
            elif ic == "b": beaker(c, cx - 60, cy - 90, 120, 180, 0.7 * a)
            else:
                for q, hh in enumerate((130, 80, 160, 60)): c.d.rectangle((cx - 120 + q * 64, cy + 90 - hh, cx - 76 + q * 64, cy + 90), fill=[RED, GREEN, RED, GREEN][q])
            [c.tx((220, y + 105 + 62 * q), ln, 46, INK, "lm") for q, ln in enumerate(lab.split("\n"))]
    return ("point" if cur >= 1 else "up"), "ok"

def s3(c):
    cur = c.cur
    k = c.k(0, 0, 0.5); c.tx((540, 190), f"{int(2515 * clamp(c.e(0, 0, 1.2))):,}".replace(",", "."), 190 * max(k, 0.01), TEAL); c.tx((540, 340), "mẫu nước năm 2025", 58, INK, a=c.e(0, 0.2))
    if cur >= 1:
        k = c.k(1, 0, 0.4); c.tx((540, 520), "↓ gộp theo vị trí", 52, MUTED, a=c.e(1)); c.tx((540, 610), f"{int(1330 * clamp(c.e(1, 0.2, 1.0))):,}".replace(",", "."), 190 * max(k, 0.01), ORANGE); c.tx((540, 735), "điểm", 52, INK, a=c.e(1, 0.3))
    if cur >= 2:
        g = [("A", [0, 0, 1]), ("B", [0, 0]), ("C", [1])]; n = 0
        for gi, (nm, ss) in enumerate(g):
            x = 90 + gi * 310; a = c.e(2, 0.15 * gi, 0.4)
            c.box(x, 810, x + 290, 1050, (255, 255, 255), TEAL, 28, 5); c.tx((x + 145, 846), f"Điểm {nm}", 44, TEAL, a=a)
            for si, s in enumerate(ss):
                kk = c.k(2, 0.3 + n * 0.25, 0.3); n += 1; cx = x + 60 + si * 85; cy = 925
                c.d.ellipse((cx - 32 * kk, cy - 32 * kk, cx + 32 * kk, cy + 32 * kk), fill=RED if s else GREEN)
                if s and kk > 0.7: cross(c, cx, cy, 12, (255, 255, 255), 6)
            bad = any(ss); col = RED if bad else GREEN; a2 = c.e(2, 1.3)
            if a2 > 0: c.box(x + 25, 972, x + 265, 1036, col, None, 32); c.tx((x + 145, 1004), "KHÔNG ĐẠT" if bad else "ĐẠT", 40, (255, 255, 255), a=a2)
    return ("point" if cur != 1 else "up"), "ok"

def s4(c):
    cur = c.cur
    if cur == 0:
        k = c.k(0, 0, 0.5); c.d.line((120, 760, 480, 760, 600, 600, 960, 600), fill=(120, 140, 150), width=50)
        c.tx((540, 400), "?", 520 * max(k, 0.01), ORANGE)
    if cur == 1:
        c.box(70, 120, 1010, 560, (255, 255, 255), TEAL, 36, 6)
        for q in range(4): person(c, 190 + q * 233, 380, 1.7)
        c.d.rectangle((120, 440, 960, 480), fill=(190, 150, 110))
        for j, nm in enumerate(("Vòng 1", "Vòng 2")):
            a = c.k(1, 0.4 + j * 0.9, 0.4)
            if a > 0.2: c.box(140 + j * 400, 640, 500 + j * 400, 760, mix(BG, ORANGE, 0.25), ORANGE, 30, 5); c.tx((320 + j * 400, 700), nm + " · ẩn danh", 44 * min(a, 1), INK)
        c.tx((540, 900), "ẩn danh → không bị ảnh hưởng nhau", 48, MUTED, a=c.e(1, 1.6))
    if cur == 2:
        ex = [("Ống ở cuối mạng", 0), ("Áp lực nước yếu", 1), ("Nước qua bể chứa", 2)]
        for i, (lab, ic) in enumerate(ex):
            kk = c.k(2, 0.3 + i * 0.8, 0.4)
            if kk <= 0.05: continue
            y = 150 + i * 310; c.box(70, y, 1010, y + 280, (255, 255, 255), TEAL, 36, 6); cx, cy = 260, y + 140
            if ic == 0: c.d.line((120, cy, 340, cy), fill=(120, 140, 150), width=44); c.d.rectangle((340, cy - 36, 380, cy + 36), fill=INK)
            elif ic == 1: c.d.arc((cx - 110, cy - 110, cx + 110, cy + 110), 180, 360, fill=INK, width=12); c.d.line((cx, cy, cx - 64, cy - 50), fill=RED, width=11)
            else: c.d.rectangle((cx - 90, cy - 80, cx + 90, cy + 70), fill=(190, 215, 230), outline=INK, width=6); c.d.rectangle((cx - 84, cy, cx + 84, cy + 64), fill=WATER)
            c.tx((460, cy), lab, 56 * min(kk, 1), INK, "lm")
        tag(c, "ví dụ", 40)
    return ("up" if cur == 0 else "point"), ("worry" if cur == 0 else "ok")

def s5(c):
    cur = c.cur
    if cur <= 1:
        c.tx((540, 100), "Cái nào quan trọng hơn?", 64, TEAL, a=c.e(0))
        scale(c, 540, 380, 3, 1, 0.55 * c.e(0, 0.5, 1.2))
        if cur == 1:
            c.tx((540, 790), "A = 3 × B", 100 * max(c.k(1, 0.1, 0.4), 0.01), ORANGE); c.tx((540, 920), "A = 5 × C", 100 * max(c.k(1, 1.2, 0.4), 0.01), ORANGE)
        tag(c, "số minh họa", 1100) if False else None
    if cur == 2:
        for i, (n, v, col) in enumerate((("A", 0.633, ORANGE), ("B", 0.261, TEAL), ("C", 0.106, MUTED))):
            kk = c.e(2, 0.35 * i, 0.9); y = 200 + i * 270; c.tx((110, y + 80), n, 100, INK); c.d.rounded_rectangle((200, y, 200 + 700 * v / 0.7 * kk, y + 160), 24, fill=col)
            c.tx((220 + 700 * v / 0.7 * kk, y + 80), f"{v*100*kk:.0f}%".replace(".", ","), 84, INK, "lm")
    if cur == 3:
        x0, x1, y = 100, 980, 420; c.tx((540, 190), "Chỉ số kiểm tra mâu thuẫn", 56, TEAL)
        c.d.rectangle((x0, y, x1, y + 80), fill=(220, 238, 226)); c.d.rectangle((x0 + (x1 - x0) * .5, y, x1, y + 80), fill=(252, 218, 220)); c.d.line((x0 + (x1 - x0) * .5, y - 30, x0 + (x1 - x0) * .5, y + 110), fill=RED, width=8)
        c.tx((x0 + (x1 - x0) * .5, y - 64), "mức cho phép 0,10", 42, RED); nx = x0 + (x1 - x0) * (0.033 / 0.2) * c.e(3, 0, 1.0)
        c.d.polygon((nx - 24, y - 12, nx + 24, y - 12, nx, y + 62), fill=INK); c.tx((nx + 40, y + 190), "0,033", 110 * max(c.k(3, 0.8, 0.4), 0.01), GREEN, "lm")
        kk = c.k(3, 1.8, 0.4); c.box(240, 760, 840, 940, mix(BG, GREEN, 0.2), GREEN, 40, 8); c.tx((540, 850), "ĐẠT", 120 * max(kk, 0.01), GREEN)
    if cur >= 1: tag(c, "số minh họa", 1020)
    return ("point" if cur in (1, 2) else "rest"), "ok"

def s6(c):
    cur = c.cur
    if cur == 0:
        a = c.e(0, 0.2, 3.0); beaker(c, 400, 300, 280, 420, 0.95 * a)
        for i, (col, lab) in enumerate(((ORANGE, "khả năng xảy ra"), (TEAL, "hậu quả"), (MUTED, "độ bao phủ"))):
            ka = c.e(0, 0.3 + 0.5 * i, 0.4); x = 130 + i * 410
            c.tx((x + 20, 190), lab, 44, col, a=ka)
            if ka > 0: c.d.line((x + 20, 220, x + 20, 220 + 120 * ka), fill=col, width=18); c.d.line((x + 20, 340, 540, 300), fill=col, width=6)
    if cur >= 1:
        hs = [(180, 1.0, "Nhà 1", 1), (540, 0.42, "Nhà 2", 99), (900, 0.0, "Nhà 3", 2)]
        for x, lv, nm, si in hs:
            if nm == "Nhà 2" and cur < 2: continue
            if si != 99 and cur < si: continue
            a = c.e(max(si if si != 99 else 2, 0), 0, 1.0) if cur >= (si if si != 99 else 2) else 0
            house(c, x, 560, 1.15); beaker(c, x - 70, 150, 140, 200, lv * a); c.tx((x, 690), nm, 54, INK); c.tx((x, 780), "R = " + fmt(lv * a), 64, ORANGE if lv > .3 else GREEN)
        tag(c, "số minh họa", 960 - 100) if False else None
    if cur == 3:
        for i, x in enumerate((180, 540, 900)):
            kk = c.k(3, 0.2 * i, 0.4); c.d.ellipse((x - 46 * kk, 900 - 46 * kk, x + 46 * kk, 900 + 46 * kk), fill=ORANGE if i == 0 else TEAL); c.tx((x, 900), str(i + 1), 56 * max(kk, .01), (255, 255, 255))
        c.tx((540, 1010), "điểm xếp ưu tiên, không phải xác suất", 42, MUTED, a=c.e(3, 0.8))
    if cur >= 1: tag(c, "số minh họa", 30)
    return ("point" if cur in (1, 2) else "up" if cur == 0 else "rest"), "ok"

def s7(c):
    cur = c.cur; Rv = [.92, .85, .78, .71, .64, .55, .42, .33, .21, .10]; bad = [1, 1, 0, 1, 0, 0, 1, 0, 0, 0]
    if cur == 0:
        k = c.k(0, 0, 0.5); c.tx((540, 330), "?", 420 * max(k, .01), ORANGE); c.tx((540, 760), "Điểm nguy cơ có đúng", 70, TEAL, a=c.e(0, .3)); c.tx((540, 850), "thực tế không?", 70, TEAL, a=c.e(0, .4))
    if cur >= 1:
        x0, base, hmax = 90, 720, 480
        rev = cur >= 2 or c.e(1, 1.6, 0.4) > 0.5
        for i, (r, b) in enumerate(zip(Rv, bad)):
            kk = c.e(1, 0.08 * i, 0.5) if cur == 1 else 1.0; x = x0 + i * 92
            col = (RED if b else GREEN) if rev else (150, 170, 185); c.d.rounded_rectangle((x, base - hmax * r * kk, x + 70, base), 10, fill=col)
            if rev: (cross if b else tick)(c, x + 35, base - 36, 18, (255, 255, 255), 8)
            c.tx((x + 35, base - hmax * r * kk - 28), fmt(r), 30, INK, a=min(1, kk), bold=False)
        c.d.line((70, base, 1010, base), fill=INK, width=5); c.tx((540, base + 40), "điểm nguy cơ giảm dần →", 36, MUTED, bold=False)
        if cur == 1 and not rev:
            kk = c.k(1, 0.4, 0.4); c.box(330, 820, 750, 960, (255, 240, 200), ORANGE, 30, 6); c.tx((540, 890), "đáp án 2025", 56 * min(kk, 1), ORANGE)
        if cur == 1 and rev: c.tx((540, 890), "mở phong bì!", 70 * max(c.k(1, 1.6, 0.4), .01), ORANGE)
    if cur == 2:
        c.box(70, 90, 1010, 990, (250, 252, 253), TEAL, 40, 6); c.tx((540, 170), "Bốc ngẫu nhiên 1 điểm không đạt + 1 điểm đạt", 38, TEAL)
        n = int(100 * c.e(2, 0.6, 3.5))
        for i in range(100):
            x = 140 + (i % 20) * 40; y = 260 + (i // 20) * 70; col = (GREEN if i < 83 else (205, 210, 215)) if i < n else (230, 236, 240); c.d.ellipse((x, y, x + 30, y + 30), fill=col)
        c.tx((540, 650), f"{min(n, 83)} / 100 lần", 120, GREEN, a=c.e(2, 0.5, .5)); c.tx((540, 760), "điểm không đạt có điểm nguy cơ cao hơn", 42, INK, a=c.e(2, 4.0))
        c.tx((540, 880), "≈ 83%", 90 * max(c.k(2, 4.6, 0.4), .01), ORANGE)
    if cur >= 1: tag(c, "số minh họa", 30)
    return ("point" if cur == 1 else "rest" if cur == 0 else "wave"), ("surprise" if cur == 0 else "happy" if cur == 2 else "ok")

def s8(c):
    cur = c.cur; map_(c, 330, 1000, 300, 9, 1.0)
    rnd = random.Random(21)
    for i in range(16):
        x, y = rnd.uniform(110, 970), rnd.uniform(370, 960); r = 12 + 9 * math.sin(c.t * 5 + i) * (1 if cur >= 0 else 0); c.d.ellipse((x - r, y - r, x + r, y + r), fill=RED)
    c.tx((540, 160), "Kiểm tra đúng chỗ hơn", 76 * max(c.k(0, 0, 0.5), .01), TEAL)
    if cur >= 1:
        kk = c.k(1, 0, 0.45); c.box(120, 700, 960, 940, (255, 255, 255), TEAL, 50, 8); c.tx((540, 780), "Chọn vị trí lấy mẫu nước sạch", 56 * min(kk, 1), TEAL); c.tx((540, 880), "Đọc thêm đề tài ▼", 62 * max(kk, .01), ORANGE)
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
    size = 54; lines = wrap(cur["text"], F(size), 940)
    if len(lines) > 3: size = 46; lines = wrap(cur["text"], F(size), 940)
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
    if si == 0 and c.cur == 3:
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

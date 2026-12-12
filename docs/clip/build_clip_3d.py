# Clip 16:9 (1280x720) mô típ 3D phòng điều khiển hologram như gemini_generated_video_5f7cbcc2.mp4
# Dùng 3 plate 3D Pixar sạch + đồ họa hologram chuẩn tiếng Việt + audio3/final.wav + timeline3.json
# python build_clip_3d.py preview [cảnh,...]  -> PNG;  python build_clip_3d.py -> MUOI_VA_GIOT_3D_HOLO.mp4
import sys, os, json, math, random, wave, subprocess
from functools import lru_cache
import numpy as np
from PIL import Image, ImageDraw, ImageFont

W, H, FPS = 1280, 720, 24
D = os.path.dirname(os.path.abspath(__file__))
TL = json.load(open(os.path.join(D, "timeline3.json"), encoding="utf8"))
SCN = TL["scenes"]; TOTAL = TL["total"]; SR = TL["sr"]
with wave.open(os.path.join(D, "audio3", "voice.wav")) as w_:
    VOICE = np.frombuffer(w_.readframes(w_.getnframes()), dtype=np.int16).astype(np.float32) / 32768

# Bảng màu hologram phát sáng (giống gemini_generated_video_5f7cbcc2.mp4)
CYAN, TEAL_GLOW, GOLD, ORANGE = (96, 225, 255), (40, 210, 220), (255, 204, 72), (255, 148, 56)
RED, GREEN, WHITE, MUTED = (255, 92, 102), (72, 232, 152), (244, 250, 255), (175, 218, 234)
GLASS_DARK = (8, 38, 60, 175)
GLASS_MID = (12, 54, 82, 155)

BG_CLEAN = Image.open(os.path.join(D, "gemini", "plates", "bg_focus_clean.png")).convert("RGBA")
BG_ARR = np.asarray(BG_CLEAN.convert("RGB")).astype(np.float32)
GIOT_SPRITE = Image.open(os.path.join(D, "gemini", "plates", "giot_sprite.png")).convert("RGBA")
_LOOPS = np.load(os.path.join(D, "gemini", "plates", "muoi_loops.npz"))
MUOI_LOOPS = {"curious": _LOOPS["curious"], "thumbs": _LOOPS["thumbs"]}
_FEATHER_L = np.clip((456 - np.arange(464)[None, :, None]) / 36.0, 0.0, 1.0).astype(np.float32)

# Tạo sẵn hạt bụi sáng bay lên từ bệ phóng hologram
_RNG = random.Random(42)
PARTICLES = [(_RNG.uniform(520, 1060), _RNG.uniform(140, 560), _RNG.uniform(1.5, 4.0), _RNG.uniform(18, 45), _RNG.uniform(0, 6.28)) for _ in range(36)]

@lru_cache(None)
def F(s, b=True):
    return ImageFont.truetype(f"C:/Windows/Fonts/{'segoeuib' if b else 'segoeui'}.ttf", max(10, int(s)))

def clamp(x): return max(0.0, min(1.0, x))
def ease(x): x = clamp(x); return x * x * (3 - 2 * x)
def back(x):
    x = clamp(x); c1 = 1.70158; c3 = c1 + 1
    return 1 + c3 * (x - 1) ** 3 + c1 * (x - 1) ** 2

def rgba(col, a=1.0):
    al = int(255 * clamp(a)) if len(col) == 3 else int(col[3] * clamp(a))
    return (col[0], col[1], col[2], al)

class Holo:
    """Bề mặt vẽ hologram trong vùng màn hình (x=482..1060, y=108..500; phần trái Giọt x=482..798)."""
    def __init__(s, ov, t, sc):
        s.ov, s.d, s.t, s.sc = ov, ImageDraw.Draw(ov, "RGBA"), t, sc
        s.st = [x["t0"] for x in sc["sents"]]
        s.cur = max([i for i, a in enumerate(s.st) if t >= a - 0.05] or [-1])
    def k(s, i, delay=0.0, dur=0.45): return 0.0 if i >= len(s.st) or i < 0 else back((s.t - s.st[i] - delay) / dur)
    def e(s, i, delay=0.0, dur=0.5): return 0.0 if i >= len(s.st) or i < 0 else ease((s.t - s.st[i] - delay) / dur)
    def tx(s, xy, st, size, fill=WHITE, anchor="mm", a=1.0, bold=True):
        if a <= 0.02: return
        s.d.text(xy, st, font=F(size, bold), fill=rgba(fill, a), anchor=anchor, stroke_width=1, stroke_fill=(4, 24, 40, int(190 * clamp(a))))
    def panel(s, x0, y0, x1, y1, fill=GLASS_DARK, out=CYAN, r=14, w=2, a=1.0):
        if a <= 0.02: return
        s.d.rounded_rectangle((x0, y0, x1, y1), r, fill=rgba(fill, a) if fill else None, outline=rgba(out, a) if out else None, width=w)
    def badge(s, txt, x=642, y=136, col=GOLD, a=1.0):
        w = F(16).getlength(txt) + 28
        s.panel(x - w / 2, y - 14, x + w / 2, y + 14, (20, 46, 68, 210), col, 12, 2, a)
        s.tx((x, y), txt, 16, col, a=a)

def mini_map(h, x0, y0, x1, y1, seed=4, a=1.0, blind=False, pins=None, idw=False, sweep=1.0):
    h.panel(x0, y0, x1, y1, (7, 44, 68, 185), TEAL_GLOW, 16, 2, a)
    if a <= 0.15: return
    # Lưới đường ống sáng
    w, hh = x1 - x0, y1 - y0
    for px0, py0, px1, py1 in [
        (x0 + 0.1 * w, y0 + 0.28 * hh, x1 - 0.1 * w, y0 + 0.28 * hh),
        (x0 + 0.28 * w, y0 + 0.12 * hh, x0 + 0.28 * w, y1 - 0.12 * hh),
        (x0 + 0.58 * w, y0 + 0.14 * hh, x0 + 0.58 * w, y1 - 0.16 * hh),
        (x0 + 0.14 * w, y0 + 0.68 * hh, x0 + 0.72 * w, y0 + 0.68 * hh),
    ]:
        h.d.line((px0, py0, px1, py1), fill=rgba(CYAN, 0.35 * a), width=4)
    if idw:
        cols, rows = 14, 9
        cw, rh = (w - 20) / cols, (hh - 20) / rows
        anchors = [(x0 + 0.24 * w, y0 + 0.28 * hh, RED), (x0 + 0.42 * w, y0 + 0.62 * hh, ORANGE), (x0 + 0.28 * w, y0 + 0.80 * hh, GREEN), (x0 + 0.62 * w, y0 + 0.25 * hh, TEAL_GLOW)]
        for r in range(rows):
            for cl in range(cols):
                if cl / cols > sweep: continue
                cx, cy = x0 + 10 + (cl + 0.5) * cw, y0 + 10 + (r + 0.5) * rh
                if x0 + 0.62 * w < cx < x1 - 12 and y0 + 0.44 * hh < cy < y1 - 12:
                    fill = (40, 68, 92, int(145 * a))
                else:
                    ws = [1.0 / max(((cx - ax) ** 2 + (cy - ay) ** 2), 90.0) for ax, ay, _ in anchors]
                    sw = sum(ws)
                    rgb = tuple(int(sum(ws[j] * anchors[j][2][k] for j in range(len(anchors))) / sw) for k in range(3))
                    fill = (rgb[0], rgb[1], rgb[2], int(125 * a))
                h.d.rectangle((cx - cw * 0.44, cy - rh * 0.44, cx + cw * 0.44, cy + rh * 0.44), fill=fill)
        for ax, ay, col in anchors:
            h.d.ellipse((ax - 6, ay - 6, ax + 6, ay + 6), fill=rgba(col, a), outline=rgba(WHITE, a), width=2)
    else:
        rnd = random.Random(seed)
        for _ in range(int(75 * a)):
            px, py = rnd.uniform(x0 + 14, x1 - 14), rnd.uniform(y0 + 14, y1 - 14)
            if blind and px > x0 + 0.62 * w and py > y0 + 0.46 * hh: continue
            h.d.ellipse((px - 3, py - 3, px + 3, py + 3), fill=rgba(CYAN, 0.85 * a))
    if blind:
        bx0, by0, bx1, by1 = x0 + 0.63 * w, y0 + 0.46 * hh, x1 - 10, y1 - 10
        pulse = 0.65 + 0.35 * math.sin(h.t * 6)
        h.panel(bx0, by0, bx1, by1, (20, 44, 66, 175), GOLD if not idw else RED, 10, 2, a * pulse)
        h.tx(((bx0 + bx1) / 2, (by0 + by1) / 2), "VÙNG MÙ", 15, GOLD if not idw else RED, a=a)
    if pins:
        for rx, ry, col in pins:
            px, py = x0 + rx * w, y0 + ry * hh
            r = 8 + 3 * math.sin(h.t * 5 + rx * 10)
            h.d.ellipse((px - r - 4, py - r - 4, px + r + 4, py + r + 4), outline=rgba(col, 0.65 * a), width=2)
            h.d.ellipse((px - 7, py - 7, px + 7, py + 7), fill=rgba(col, a), outline=rgba(WHITE, a), width=2)

# ---------------------------------------------------------------- 8 cảnh trên màn hình hologram
# Lưu ý vùng an toàn:
# - Dải tiêu đề trên: x = 492..1030, y = 118..195 (phía trên đầu Giọt)
# - Khung đồ họa chính: x = 492..792, y = 200..495 (trái của Giọt, phải của Mười)
def s1(h):
    cur = h.cur
    h.tx((760, 142), "MẠNG LƯỚI NƯỚC SẠCH TP.HCM", 26, GOLD, a=h.e(0))
    h.tx((760, 174), "Nhân lực kiểm tra có hạn · Chọn điểm ở đâu?", 17, MUTED, a=h.e(0, 0.15), bold=False)
    mini_map(h, 495, 200, 795, 420, seed=4, a=h.e(0, 0.2), blind=True, pins=[(0.25, 0.32, RED), (0.55, 0.62, RED)] if cur >= 1 else None)
    if cur >= 1:
        h.panel(495, 434, 795, 494, (45, 25, 30, 190), ORANGE, 12, 2, h.e(1))
        h.tx((645, 464), "Chọn ở đâu để TỐI ƯU NHẤT?", 18, GOLD, a=h.e(1))
    if cur >= 2:
        h.badge("Mười & Giọt sẽ chỉ bạn cách chọn!", 645, 464, GREEN, h.e(2))
    return "thumbs" if cur == 2 else "curious"

def s2(h):
    cur = h.cur
    h.tx((760, 142), "GIẢI PHÁP: BỘ TIÊU CHÍ NGUY CƠ", 25, GOLD, a=h.e(0))
    h.tx((760, 174), "Tìm vị trí giám sát tối ưu trên toàn mạng lưới", 17, MUTED, a=h.e(0, 0.1), bold=False)
    if cur == 0:
        mini_map(h, 495, 205, 795, 435, seed=7, a=h.e(0, 0.15), pins=[(0.30, 0.35, RED), (0.65, 0.55, ORANGE), (0.45, 0.72, RED)])
        h.panel(495, 446, 795, 495, GLASS_MID, CYAN, 12, 2, h.e(0, 0.4))
        h.tx((645, 470), "Ưu tiên nơi có nguy cơ cao", 18, CYAN, a=h.e(0, 0.4))
    else:
        steps = [
            ("1", "10 chuyên gia lập\nbộ tiêu chí & trọng số", GOLD),
            ("2", "Chấm điểm & lập\nbản đồ ưu tiên GIS", CYAN),
            ("3", "Kiểm định độc lập\nbằng dữ liệu mẫu 2025", GREEN),
        ]
        for i, (n, lb, col) in enumerate(steps):
            a = h.e(1, 0.55 * i, 0.4)
            y = 205 + i * 96
            h.panel(495, y, 795, y + 82, GLASS_DARK, col, 14, 2, a)
            h.d.ellipse((510, y + 21, 548, y + 59), fill=rgba(col, a))
            h.tx((529, y + 40), n, 20, (10, 30, 48), a=a)
            ln1, ln2 = lb.split("\n")
            h.tx((562, y + 28), ln1, 16, WHITE, "lm", a=a)
            h.tx((562, y + 53), ln2, 16, MUTED, "lm", a=a, bold=False)
    return "thumbs" if cur == 1 else "curious"

def s3(h):
    cur = h.cur
    h.tx((760, 142), "BƯỚC 1: HỘI ĐỒNG 10 CHUYÊN GIA", 25, GOLD, a=h.e(0))
    h.tx((760, 174), "Đa ngành · Delphi 2 vòng ẩn danh (KAMET)", 17, MUTED, a=h.e(0, 0.1), bold=False)
    if cur == 0:
        for q in range(10):
            a = h.e(0, 0.08 * q, 0.3)
            px = 528 + (q % 5) * 58; py = 250 + (q // 5) * 90
            col = ORANGE if q >= 7 else CYAN
            h.panel(px - 23, py - 30, px + 23, py + 30, GLASS_MID, col, 10, 2, a)
            h.tx((px, py), f"CG{q+1}", 14, col, a=a)
        h.panel(495, 405, 795, 492, GLASS_DARK, TEAL_GLOW, 12, 2, h.e(0, 0.5))
        h.tx((645, 434), "Y tế công cộng · Môi trường", 16, WHITE, a=h.e(0, 0.5))
        h.tx((645, 464), "Cấp nước · GIS · Chuyên gia độc lập", 15, MUTED, a=h.e(0, 0.6), bold=False)
    elif cur == 1:
        grps = [
            ("1. Khả năng xảy ra", "Cuối mạng, áp lực thấp, bể chứa…", ORANGE),
            ("2. Hậu quả", "Mật độ dân cư, cơ sở dễ tổn thương…", CYAN),
            ("3. Độ bao phủ", "Vùng mù chưa có điểm lấy mẫu…", GREEN),
        ]
        for i, (t1, t2, col) in enumerate(grps):
            a = h.e(1, 0.25 * i, 0.4)
            y = 205 + i * 96
            h.panel(495, y, 795, y + 82, GLASS_DARK, col, 14, 2, a)
            h.tx((515, y + 27), t1, 18, col, "lm", a=a)
            h.tx((515, y + 55), t2, 15, WHITE, "lm", a=a, bold=False)
    else:
        for q in range(10):
            px = 524 + (q % 5) * 60; py = 232 + (q // 5) * 54
            h.panel(px - 25, py - 18, px + 25, py + 18, GLASS_MID, CYAN, 8, 1, 0.95)
            h.tx((px, py), f"CG{q+1}", 12, WHITE)
        for j, nm in enumerate(("Vòng 1 · Ẩn danh", "Vòng 2 · Ẩn danh")):
            a = h.e(2, 0.25 + j * 0.5, 0.35)
            x = 500 + j * 150
            h.panel(x, 326, x + 140, 378, (50, 35, 18, 190), GOLD, 10, 2, a)
            h.tx((x + 70, 352), nm, 14, GOLD, a=a)
        h.panel(495, 396, 795, 492, (12, 56, 44, 195), GREEN, 14, 2, h.e(2, 0.9))
        h.tx((645, 428), "Chốt bộ tiêu chí đồng thuận", 18, GREEN, a=h.e(2, 0.9))
        h.tx((645, 460), "Không ngồi chung bàn → tránh chi phối", 14, WHITE, a=h.e(2, 1.0), bold=False)
    return "thumbs" if cur == 2 else "focus"

def s4(h):
    cur = h.cur
    h.tx((760, 142), "BƯỚC 2: GÁN TRỌNG SỐ AHP", 26, GOLD, a=h.e(0))
    h.tx((760, 174), "So sánh cặp & kiểm định nhất quán CR ≤ 0,10", 17, MUTED, a=h.e(0, 0.1), bold=False)
    if cur <= 1:
        # Cân so sánh cặp
        cx, cy = 645, 290; tilt = 0.45 * h.e(0, 0.3, 0.8); dy = 24 * tilt
        h.d.polygon((cx - 18, cy + 75, cx + 18, cy + 75, cx, cy + 10), fill=rgba(CYAN, 0.7))
        h.d.line((cx - 105, cy - dy, cx + 105, cy + dy), fill=rgba(WHITE, 0.95), width=5)
        for sx, sy, lb, col, cnt in ((cx - 105, cy - dy, "A", GOLD, 3), (cx + 105, cy + dy, "B", CYAN, 1)):
            h.d.line((sx - 30, sy + 42, sx + 30, sy + 42), fill=rgba(WHITE, 0.9), width=4)
            h.d.line((sx, sy, sx - 25, sy + 42), fill=rgba(MUTED, 0.8), width=2)
            h.d.line((sx, sy, sx + 25, sy + 42), fill=rgba(MUTED, 0.8), width=2)
            for q in range(cnt):
                h.panel(sx - 24 + q * 17, sy + 22, sx - 10 + q * 17, sy + 38, rgba(col, 0.9), WHITE, 3, 1)
            h.tx((sx, sy + 60), lb, 20, col)
        if cur == 1:
            h.panel(495, 392, 795, 456, GLASS_DARK, GOLD, 12, 2, h.e(1))
            h.tx((645, 412), "A = 3 × B   |   A = 5 × C", 19, GOLD, a=h.e(1))
            h.tx((645, 438), "(Ví dụ minh họa cách tính)", 13, MUTED, a=h.e(1, 0.2), bold=False)
    else:
        for i, (n, v, col) in enumerate((("A", 0.633, GOLD), ("B", 0.261, CYAN), ("C", 0.106, MUTED))):
            kk = h.e(2, 0.12 * i, 0.6); y = 205 + i * 42
            h.tx((512, y + 14), n, 18, WHITE)
            h.d.rounded_rectangle((534, y + 2, 534 + 195 * v / 0.7 * kk, y + 28), 6, fill=rgba(col, 0.9))
            h.tx((544 + 195 * v / 0.7 * kk, y + 14), f"{v*100*kk:.0f}%", 16, WHITE, "lm")
        # Thanh CR
        x0, x1, y = 505, 785, 368
        h.tx((645, 344), "Tỷ số nhất quán · ngưỡng CR ≤ 0,10", 14, MUTED)
        h.d.rectangle((x0, y, x1, y + 26), fill=(30, 120, 85, 190))
        h.d.rectangle((x0 + (x1 - x0) * 0.5, y, x1, y + 26), fill=(150, 45, 55, 190))
        h.d.line((x0 + (x1 - x0) * 0.5, y - 6, x0 + (x1 - x0) * 0.5, y + 32), fill=RED, width=3)
        nx = x0 + (x1 - x0) * (0.033 / 0.2) * h.e(2, 0.2, 0.8)
        h.d.polygon((nx - 8, y - 4, nx + 8, y - 4, nx, y + 20), fill=WHITE)
        h.panel(535, 412, 755, 462, (16, 70, 52, 200), GREEN, 12, 2, h.e(2, 0.7))
        h.tx((645, 437), "CR ≤ 0,10 · ĐẠT", 20, GREEN, a=h.e(2, 0.7))
        h.badge("Số minh họa cách tính", 645, 482, GOLD, 0.9)
    return "thumbs" if cur == 2 else "curious" if cur == 0 else "focus"

def s5(h):
    cur = h.cur
    h.tx((760, 142), "BƯỚC 3: BẢN ĐỒ GIS & NỘI SUY IDW", 24, GOLD, a=h.e(0))
    if cur == 0:
        h.tx((760, 174), "Chấm điểm nguy cơ tổng hợp R cho từng vị trí", 17, MUTED, bold=False)
        h.panel(495, 202, 795, 258, GLASS_MID, CYAN, 12, 2)
        h.tx((645, 230), "R = Σ (trọng số × giá trị chuẩn hóa)", 16, WHITE)
        rows = [("Cuối mạng · Áp lực yếu", 0.92, RED), ("Mạng giữa · Dân đông", 0.58, ORANGE), ("Đầu nguồn · Ổn định", 0.20, GREEN)]
        for i, (lb, val, col) in enumerate(rows):
            y = 272 + i * 74; kk = h.e(0, 0.3 * i, 0.6)
            h.panel(495, y, 795, y + 62, GLASS_DARK, col, 12, 2)
            h.tx((510, y + 20), lb, 15, WHITE, "lm")
            h.d.rounded_rectangle((510, y + 36, 510 + 225 * val * kk, y + 50), 5, fill=rgba(col, 0.95))
            h.tx((780, y + 42), f"#{i+1}", 16, col, "rm")
    elif cur == 1:
        h.tx((760, 174), "Chồng lớp có trọng số trên GIS (WLC)", 17, CYAN, bold=False)
        for i, (lb, col, yy) in enumerate((("Khả năng xảy ra", ORANGE, 202), ("Hậu quả", CYAN, 248), ("Độ bao phủ", GREEN, 294))):
            a = h.e(1, 0.15 * i, 0.4)
            h.d.polygon([(530, yy), (785, yy), (760, yy + 36), (505, yy + 36)], fill=rgba(col, 0.25 * a), outline=rgba(col, a), width=2)
            h.tx((645, yy + 18), lb, 14, WHITE, a=a)
        mini_map(h, 495, 344, 795, 492, seed=11, a=h.e(1, 0.5), pins=[(0.26, 0.35, RED), (0.50, 0.65, ORANGE), (0.74, 0.42, RED)])
    else:
        h.tx((760, 174), "Nội suy IDW phát hiện vùng mù giám sát", 17, GOLD, bold=False)
        mini_map(h, 495, 202, 795, 434, seed=12, a=1.0, blind=True, idw=True, sweep=h.e(2, 0.1, 1.3))
        h.panel(490, 444, 798, 494, (45, 28, 16, 195), GOLD, 12, 2, h.e(2, 0.8))
        h.tx((644, 469), "IDW tìm khoảng trống để bổ sung điểm", 14, GOLD, a=h.e(2, 0.8))
    return "focus"

def s6(h):
    cur = h.cur
    h.tx((760, 142), "DỮ LIỆU MẪU 2025: CHỈ DÙNG KIỂM ĐỊNH", 23, GOLD, a=h.e(0))
    h.tx((760, 174), "Không dùng kết quả xét nghiệm để tính điểm R", 16, MUTED, a=h.e(0, 0.1), bold=False)
    if cur == 0:
        h.panel(495, 210, 795, 485, GLASS_DARK, CYAN, 16, 2)
        h.tx((645, 300), "?", 110 * max(h.k(0, 0, 0.45), 0.01), GOLD)
        h.tx((645, 415), "Bộ tiêu chí mới có thật sự\nhiệu quả ngoài thực tế?", 19, WHITE, a=h.e(0, 0.25))
    else:
        h.panel(495, 202, 795, 294, GLASS_DARK, CYAN, 12, 2)
        h.tx((645, 234), f"{int(2515 * clamp(h.e(1, 0, 0.9))):,}".replace(",", "."), 42, CYAN)
        h.tx((645, 272), "mẫu ngoại kiểm năm 2025", 16, WHITE)
        if cur >= 2:
            h.panel(495, 304, 795, 396, GLASS_DARK, GOLD, 12, 2, h.e(2))
            h.tx((645, 336), f"{int(1330 * clamp(h.e(2, 0.1, 0.9))):,}".replace(",", "."), 42, GOLD, a=h.e(2))
            h.tx((645, 374), "điểm duy nhất (gộp theo tọa độ)", 15, WHITE, a=h.e(2, 0.2))
        if cur >= 3:
            g = [("Điểm A", [0, 0, 1]), ("Điểm B", [0, 0]), ("Điểm C", [1])]
            for gi, (nm, ss) in enumerate(g):
                x = 496 + gi * 101; bad = any(ss); col = RED if bad else GREEN
                h.panel(x, 406, x + 95, 494, GLASS_MID, col, 10, 2, h.e(3, 0.1 * gi))
                h.tx((x + 47, 422), nm, 13, WHITE)
                for si, s in enumerate(ss):
                    cx = x + 22 + si * 24; cy = 448
                    h.d.ellipse((cx - 8, cy - 8, cx + 8, cy + 8), fill=rgba(RED if s else GREEN))
                h.tx((x + 47, 476), "KHÔNG ĐẠT" if bad else "ĐẠT", 12, col)
    return "curious" if cur == 0 else "focus"

def s7(h):
    cur = h.cur
    h.tx((760, 142), "KIỂM ĐỊNH ĐỘC LẬP BẰNG MẪU 2025", 24, GOLD, a=h.e(0))
    if cur == 0:
        h.tx((760, 174), "Tránh vòng lặp tự khẳng định", 17, RED, bold=False)
        h.panel(495, 210, 635, 400, GLASS_DARK, CYAN, 14, 2)
        h.tx((565, 275), "BỘ TIÊU CHÍ", 16, CYAN); h.tx((565, 330), "Tính điểm R\n(Delphi + AHP)", 14, WHITE)
        h.panel(655, 210, 795, 400, GLASS_DARK, GOLD, 14, 2)
        h.tx((725, 275), "MẪU 2025", 16, GOLD); h.tx((725, 330), "Đáp án\nĐạt / KĐ", 14, WHITE)
        h.d.line((645, 205, 645, 405), fill=rgba(RED, 0.95), width=4)
        h.panel(495, 416, 795, 492, (55, 20, 26, 200), RED, 12, 2)
        h.tx((645, 454), "KHÔNG dùng kết quả 2025 để chấm điểm!", 15, RED)
    elif cur == 1:
        h.tx((760, 174), "Đối chiếu 1.330 điểm theo tầng nguy cơ", 17, MUTED, bold=False)
        h.panel(495, 215, 795, 325, (52, 22, 28, 190), RED, 14, 2)
        h.tx((645, 248), "Nhóm nguy cơ CAO (R cao)", 18, RED)
        h.tx((645, 288), "Kỳ vọng tỷ lệ không đạt CAO HƠN", 15, WHITE, a=h.e(1, 0.25))
        h.panel(495, 345, 795, 455, (14, 52, 42, 190), GREEN, 14, 2)
        h.tx((645, 378), "Nhóm nguy cơ THẤP (R thấp)", 18, GREEN)
        h.tx((645, 418), "Kỳ vọng tỷ lệ không đạt THẤP HƠN", 15, WHITE, a=h.e(1, 0.45))
    else:
        h.tx((760, 174), "Thống kê & Đường cong ROC–AUC (chưa chạy số liệu)", 16, MUTED, bold=False)
        x0, y0, x1, y1 = 530, 215, 775, 405
        h.panel(495, 200, 795, 425, GLASS_DARK, CYAN, 14, 2)
        h.d.line((x0, y1, x1, y1), fill=rgba(WHITE, 0.8), width=2); h.d.line((x0, y0, x0, y1), fill=rgba(WHITE, 0.8), width=2)
        for q in range(12):
            h.d.line((x0 + (x1 - x0) * q / 12, y1 - (y1 - y0) * q / 12, x0 + (x1 - x0) * (q + 0.5) / 12, y1 - (y1 - y0) * (q + 0.5) / 12), fill=rgba(MUTED, 0.6), width=2)
        prog = h.e(2, 0.1, 1.4)
        pts = [(x0 + (s / 30) * prog * (x1 - x0), y1 - (1 - (1 - (s / 30) * prog) ** 3.2) * (y1 - y0)) for s in range(31)]
        if len(pts) > 1: h.d.line(pts, fill=rgba(GOLD, 0.98), width=5, joint="curve")
        h.tx((690, 355), "ROC–AUC", 16, GOLD, a=h.e(2, 0.5))
        for i, lb in enumerate(("χ² / Fisher", "Logistic OR", "Nhạy / Đặc hiệu")):
            px = 543 + i * 102
            h.panel(px - 48, 438, px + 48, 488, GLASS_MID, GREEN, 10, 2, h.e(2, 0.3 + 0.2 * i))
            h.tx((px, 463), lb, 11, GREEN, a=h.e(2, 0.3 + 0.2 * i))
    return "thumbs" if cur == 2 else "focus"

def s8(h):
    cur = h.cur
    h.tx((760, 142), "CHỌN VỊ TRÍ GIÁM SÁT TỐI ƯU NHẤT", 25, GOLD)
    h.tx((760, 174), "Bản đồ ưu tiên trên WebGIS · Phủ kín vùng mù", 17, GREEN, bold=False)
    mini_map(h, 495, 202, 795, 412, seed=9, a=1.0, pins=[(0.22, 0.30, RED), (0.50, 0.26, ORANGE), (0.40, 0.68, RED), (0.76, 0.62, GREEN), (0.82, 0.78, GREEN)])
    h.panel(675, 300, 785, 402, (16, 70, 52, 165), GREEN, 10, 2)
    h.tx((730, 351), "Phủ kín\nvùng mù", 13, GREEN)
    h.panel(495, 424, 795, 494, (14, 58, 72, 210), CYAN, 14, 2)
    h.tx((645, 446), "Giám sát đúng chỗ, đúng nguy cơ", 17, WHITE)
    h.tx((645, 474), "Tìm đọc đề tài NCKH 2026 để xem chi tiết!", 14, GOLD, a=h.e(1) if cur >= 1 else 0.75)
    return "thumbs"

FN = [s1, s2, s3, s4, s5, s6, s7, s8]

def wrap(s, f, mw):
    out, cur = [], ""
    for w_ in s.split():
        tt = (cur + " " + w_).strip()
        if f.getlength(tt) <= mw: cur = tt
        else: out.append(cur); cur = w_
    return out + [cur]

def draw_particles(ov, t):
    d = ImageDraw.Draw(ov, "RGBA")
    for x0, y0, r, spd, ph in PARTICLES:
        y = 560 - ((560 - y0 + t * spd) % 420)
        x = x0 + 10 * math.sin(t * 1.4 + ph)
        a = 0.25 + 0.35 * (0.5 + 0.5 * math.sin(t * 2.5 + ph))
        d.ellipse((x - r, y - r, x + r, y + r), fill=(150, 235, 255, int(255 * a)))

def caption(ov, sc, t):
    cur = None
    for s in sc["sents"]:
        if s["t0"] - 0.04 <= t <= s["t1"] + 0.3: cur = s
    if not cur: return
    f = F(26)
    lines = wrap(cur["text"], f, 960)
    if len(lines) > 2:
        f = F(22); lines = wrap(cur["text"], f, 980)
    d = ImageDraw.Draw(ov, "RGBA")
    h_box = len(lines) * 32 + 16
    y_top = 696 - h_box
    max_w = max(f.getlength(ln) for ln in lines) + 46
    d.rounded_rectangle((640 - max_w / 2, y_top, 640 + max_w / 2, 696), 16, fill=(6, 22, 36, 185), outline=(96, 225, 255, 110), width=2)
    for i, ln in enumerate(lines):
        d.text((640, y_top + 24 + i * 32), ln, font=f, fill=(255, 255, 255, 255), anchor="mm", stroke_width=2, stroke_fill=(4, 18, 30, 230))

def pingpong_idx(n_frames, f_pos):
    if n_frames <= 1: return 0
    period = 2 * (n_frames - 1)
    k = int(f_pos) % period
    return k if k < n_frames else period - k

def build_animated_scene(t, pose, talking):
    arr = BG_ARR.copy()
    if pose in MUOI_LOOPS:
        strip = MUOI_LOOPS[pose]
        speed = 24.0 if talking else 12.0
        idx = pingpong_idx(len(strip), t * speed)
        patch = strip[idx].astype(np.float32)
        arr[:, :464, :] = patch * _FEATHER_L + arr[:, :464, :] * (1.0 - _FEATHER_L)
    else:
        dy = int(round(2.5 * math.sin(t * 2.4)))
        if dy != 0:
            src_y0 = max(0, -dy); src_y1 = min(H, H - dy)
            dst_y0 = max(0, dy); dst_y1 = min(H, H + dy)
            patch = BG_ARR[src_y0:src_y1, :464, :]
            arr[dst_y0:dst_y1, :464, :] = patch * _FEATHER_L + arr[dst_y0:dst_y1, :464, :] * (1.0 - _FEATHER_L)
    base = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8), "RGB").convert("RGBA")

    bob = -7.0 * math.sin(t * 2.5)
    ring_ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    rd = ImageDraw.Draw(ring_ov, "RGBA")
    pulse = 0.5 + 0.5 * math.sin(t * 3.8)
    for k, (rx, ry) in enumerate(((105, 16), (72, 11))):
        rr = 1.0 + 0.06 * math.sin(t * 3.8 + k * 1.4)
        rd.ellipse((938 - rx * rr, 540 - ry * rr, 938 + rx * rr, 540 + ry * rr), outline=(140, 240, 255, int(75 + 55 * pulse)), width=2)
    base = Image.alpha_composite(base, ring_ov)

    sx = 1.0 + 0.018 * math.sin(t * 4.2)
    sy = 1.0 / sx
    gw, gh = GIOT_SPRITE.size
    nw, nh = max(10, int(round(gw * sx))), max(10, int(round(gh * sy)))
    giot = GIOT_SPRITE.resize((nw, nh), Image.BILINEAR).rotate(2.2 * math.sin(t * 1.8), resample=Image.BILINEAR, expand=False)
    gx = 780 + (gw - nw) // 2
    gy = int(round(220 + bob + (gh - nh) // 2))
    base.alpha_composite(giot, (gx, gy))
    return base

def render(t):
    si = max([i for i, s in enumerate(SCN) if t >= s["t0"]] or [0]); sc = SCN[si]
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    # Quét ánh sáng hologram nhẹ phía sau lớp chữ/đồ họa
    scan_y = 115 + ((t * 55) % 385)
    ImageDraw.Draw(ov, "RGBA").line((486, scan_y, 800, scan_y), fill=(120, 235, 255, 42), width=2)
    h = Holo(ov, t, sc)
    pose = FN[si](h)
    talking = any(s["t0"] <= t <= s["t1"] for s in sc["sents"])
    base = build_animated_scene(t, pose, talking)
    # Zoom camera nhẹ (Ken Burns 1.00 -> 1.025 theo thời gian trong cảnh)
    dur = max(1.0, sc["t1"] - sc["t0"])
    z = 1.0 + 0.025 * ease((t - sc["t0"]) / dur)
    if z > 1.001:
        nw, nh = int(W * z), int(H * z)
        base = base.resize((nw, nh), Image.BILINEAR)
        x0 = (nw - W) // 2; y0 = (nh - H) // 2
        base = base.crop((x0, y0, x0 + W, y0 + H))
    draw_particles(ov, t)
    out = Image.alpha_composite(base, ov)
    cap_ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    caption(cap_ov, sc, t)
    out = Image.alpha_composite(out, cap_ov).convert("RGB")
    dt = t - sc["t0"]
    if 0 <= dt < 0.2 and si > 0:
        out = Image.blend(out, Image.new("RGB", (W, H), (160, 235, 255)), 0.35 * (1 - dt / 0.2))
    return out

if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "preview":
        pdir = os.path.join(D, "preview_3d"); os.makedirs(pdir, exist_ok=True)
        sel = sys.argv[2].split(",") if len(sys.argv) > 2 else None
        for si, sc in enumerate(SCN):
            if sel and str(si + 1) not in sel: continue
            for j, s in enumerate(sc["sents"]):
                render(s["t0"] + min(1.5, (s["t1"] - s["t0"]) * 0.82)).save(os.path.join(pdir, f"s{si+1}_{j}.png"))
        sys.exit()
    import imageio, imageio_ffmpeg
    out = os.path.join(D, "silent_3d.mp4")
    wr = imageio.get_writer(out, fps=FPS, codec="libx264", quality=8, macro_block_size=1)
    n = int(TOTAL * FPS)
    for f in range(n):
        wr.append_data(np.asarray(render(f / FPS)))
        if f % 200 == 0: print("khung", f, "/", n, flush=True)
    wr.close()
    final = os.path.join(D, "MUOI_VA_GIOT_3D_HOLO.mp4")
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-i", out, "-i", os.path.join(D, "audio3", "final.wav"), "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", final], check=True)
    os.remove(out); print("xong", final)

# Nhân vật phong cách anime (chibi) vẽ bằng PIL, siêu lấy mẫu 3x để mịn: Mười (kỹ sư) và Giọt (giọt nước).
import math
from PIL import Image, ImageDraw

S = 3
HAIR, HAIR_HI = (34, 38, 72), (88, 98, 160)
SKIN, SKIN_SH = (255, 226, 204), (240, 196, 172)
LASH, INK = (44, 30, 52), (40, 40, 60)
TEAL, TEAL_D = (20, 140, 130), (12, 96, 90)
HAT, HAT_D = (255, 196, 40), (235, 150, 20)

def _e(d, cx, cy, rx, ry, **k): d.ellipse(((cx - rx) * S, (cy - ry) * S, (cx + rx) * S, (cy + ry) * S), **k)
def _p(d, pts, **k): d.polygon([(x * S, y * S) for x, y in pts], **k)
def _l(d, pts, w, fill): d.line([(x * S, y * S) for x, y in pts], fill=fill, width=int(w * S), joint="curve")

def _eye(d, cx, cy, kind, look=(0, 0), big=1.0):
    if kind == "happy":                                   # mắt cười ^ ^
        d.arc(((cx - 36) * S, (cy - 18) * S, (cx + 36) * S, (cy + 34) * S), 200, 340, fill=LASH, width=9 * S); return
    if kind == "blink":
        _l(d, [(cx - 38, cy + 4), (cx, cy + 14), (cx + 38, cy + 4)], 8, LASH); return
    rx, ry = 40 * big, 50 * big
    _e(d, cx, cy, rx, ry, fill=(255, 255, 255))
    ix, iy = cx + look[0], cy + 4 + look[1]
    _e(d, ix, iy, 31 * big, 41 * big, fill=(24, 96, 140))
    _e(d, ix, iy + 8 * big, 27 * big, 32 * big, fill=(48, 156, 196))
    _e(d, ix, iy + 16 * big, 20 * big, 18 * big, fill=(110, 210, 225))
    _e(d, ix, iy - 2, 14 * big, 20 * big, fill=(14, 28, 60))
    _e(d, ix - 12 * big, iy - 18 * big, 11 * big, 11 * big, fill=(255, 255, 255))
    _e(d, ix + 12 * big, iy + 16 * big, 5 * big, 5 * big, fill=(255, 255, 255))
    d.arc(((cx - rx - 2) * S, (cy - ry - 2) * S, (cx + rx + 2) * S, (cy + ry + 2) * S), 188, 352, fill=LASH, width=10 * S)
    _l(d, [(cx - rx - 2, cy - 14), (cx - rx - 14, cy - 26)], 7, LASH)       # lông mi vểnh

def muoi(t, talk=0.0, mood="ok", pose="rest"):
    """Trả về ảnh RGBA 520x600."""
    W, H = 520, 600
    im = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    sway = 16 * math.sin(t * 3.2); bob = 5 * math.sin(t * 3.0)
    # đuôi ngựa (sau đầu)
    pts = [(395 + sway * k * 0.4, 130 + k * 190) for k in (0, .25, .5, .75, 1)]
    for i in range(0, 41):
        k = i / 40; px = 372 + 90 * math.sin(k * 1.9) + sway * k * k; py = 130 + k * 230
        _e(d, px, py, 40 * (1 - k * 0.75) + 6, 40 * (1 - k * 0.75) + 6, fill=HAIR)
    _e(d, 260, 245 + bob, 170, 162, fill=HAIR)                                  # tóc sau
    _p(d, [(100, 260 + bob), (110, 440 + bob), (170, 400 + bob), (165, 260 + bob)], fill=HAIR)
    _p(d, [(420, 260 + bob), (410, 440 + bob), (350, 400 + bob), (355, 260 + bob)], fill=HAIR)
    # thân + áo bảo hộ
    _p(d, [(240, 388 + bob), (280, 388 + bob), (284, 440), (236, 440)], fill=SKIN_SH)
    _p(d, [(96, 600), (118, 470), (196, 430), (324, 430), (402, 470), (424, 600)], fill=TEAL)
    _p(d, [(96, 600), (118, 470), (150, 458), (140, 600)], fill=TEAL_D)
    _p(d, [(424, 600), (402, 470), (370, 458), (380, 600)], fill=TEAL_D)
    _p(d, [(212, 430), (260, 500), (308, 430)], fill=(255, 255, 255))
    _p(d, [(126, 548), (394, 548), (396, 568), (124, 568)], fill=(255, 186, 40))          # vạch phản quang
    _l(d, [(260, 500), (260, 600)], 6, TEAL_D)
    _e(d, 330, 505, 34, 16, fill=(255, 255, 255)); _e(d, 330, 505, 34, 16, outline=TEAL_D, width=3 * S)
    # tay
    hand = {"wave": (452 + 12 * math.sin(t * 9), 330), "up": (440, 300), "point": (478, 470)}.get(pose)
    if hand:
        _l(d, [(392, 480), hand], 46, TEAL); _e(d, hand[0], hand[1], 30, 30, fill=SKIN)
    # mặt
    _e(d, 260, 262 + bob, 152, 142, fill=SKIN)
    _e(d, 260, 330 + bob, 120, 62, fill=SKIN_SH) if False else None
    # tóc mái
    _p(d, [(100, 270 + bob), (106, 160 + bob), (170, 92 + bob), (260, 70 + bob), (350, 92 + bob), (414, 160 + bob), (420, 270 + bob),
           (392, 214 + bob), (352, 292 + bob), (318, 210 + bob), (260, 300 + bob), (202, 210 + bob), (168, 292 + bob), (128, 214 + bob)], fill=HAIR)
    _l(d, [(150, 150 + bob), (190, 115 + bob), (240, 102 + bob)], 12, HAIR_HI); _l(d, [(300, 100 + bob), (350, 112 + bob), (392, 152 + bob)], 9, HAIR_HI)
    # mũ bảo hộ
    d.pieslice((150 * S, (25 + bob) * S, 370 * S, (215 + bob) * S), 180, 360, fill=HAT)
    d.pieslice((150 * S, (25 + bob) * S, 370 * S, (215 + bob) * S), 180, 360, outline=HAT_D, width=4 * S)
    d.rounded_rectangle((128 * S, (118 + bob) * S, 392 * S, (146 + bob) * S), 14 * S, fill=HAT_D)
    _p(d, [(247, 28 + bob), (273, 28 + bob), (276, 118 + bob), (244, 118 + bob)], fill=(255, 230, 130))
    # mắt
    blink = int(t * 10) % 41 == 0
    if mood == "happy": kind = "happy"
    else: kind = "blink" if blink else "open"
    big = 1.12 if mood == "surprise" else 1.0
    look = (6 * math.sin(t * 1.3), 0) if mood != "worry" else (0, -6)
    _eye(d, 202, 318 + bob, kind, look, big); _eye(d, 318, 318 + bob, kind, look, big)
    if mood == "worry":
        _l(d, [(160, 262 + bob), (225, 276 + bob)], 7, LASH); _l(d, [(295, 276 + bob), (360, 262 + bob)], 7, LASH)
        _e(d, 410, 250 + bob, 11, 17, fill=(150, 215, 245)); _p(d, [(399, 247 + bob), (421, 247 + bob), (410, 220 + bob)], fill=(150, 215, 245))
    # má hồng, mũi, miệng
    ov = Image.new("RGBA", im.size, (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
    _e(od, 150, 384 + bob, 34, 16, fill=(255, 120, 140, 120)); _e(od, 370, 384 + bob, 34, 16, fill=(255, 120, 140, 120))
    im = Image.alpha_composite(im, ov); d = ImageDraw.Draw(im)
    _l(d, [(258, 368 + bob), (262, 376 + bob)], 4, (210, 150, 130))
    m = max(0.0, min(1.0, talk))
    if m > 0.1:
        _e(d, 260, 398 + bob, 15 + 9 * m, 7 + 20 * m, fill=(150, 44, 62)); _e(d, 260, 408 + bob + 10 * m, 10 + 5 * m, 6 + 6 * m, fill=(238, 110, 120))
    elif mood == "happy": d.arc((236 * S, (380 + bob) * S, 284 * S, (414 + bob) * S), 10, 170, fill=LASH, width=5 * S)
    else: d.arc((240 * S, (386 + bob) * S, 280 * S, (410 + bob) * S), 15, 165, fill=(170, 70, 84), width=5 * S)
    return im.resize((W, H), Image.LANCZOS)

def giot(t, mood="ok", bounce=True):
    """Giọt nước dễ thương, ảnh RGBA 200x230."""
    W, H = 200, 230
    im = Image.new("RGBA", (W * S, H * S), (0, 0, 0, 0)); d = ImageDraw.Draw(im)
    y = (abs(math.sin(t * 4)) * -14 if bounce else 0) + 16
    sq = 1 + 0.04 * math.sin(t * 8)
    _p(d, [(60, 112 + y), (140, 112 + y), (100, 14 + y)], fill=(70, 170, 235))
    _e(d, 100, 138 + y, 80 * sq, 66 / sq, fill=(70, 170, 235))
    _e(d, 100, 150 + y, 70 * sq, 50 / sq, fill=(110, 200, 250))
    _e(d, 58, 112 + y, 14, 22, fill=(205, 238, 255)); _e(d, 70, 90 + y, 6, 6, fill=(255, 255, 255))
    for ex in (-26, 26):
        _e(d, 100 + ex, 138 + y, 17, 23, fill=(20, 40, 80)); _e(d, 100 + ex - 5, 130 + y, 7, 8, fill=(255, 255, 255)); _e(d, 100 + ex + 4, 148 + y, 3, 3, fill=(255, 255, 255))
    ov = Image.new("RGBA", im.size, (0, 0, 0, 0)); od = ImageDraw.Draw(ov)
    _e(od, 58, 158 + y, 13, 8, fill=(255, 130, 150, 150)); _e(od, 142, 158 + y, 13, 8, fill=(255, 130, 150, 150))
    im = Image.alpha_composite(im, ov); d = ImageDraw.Draw(im)
    if mood == "worry": d.arc((88 * S, (164 + y) * S, 112 * S, (180 + y) * S), 200, 340, fill=(20, 40, 80), width=4 * S)
    else: d.arc((86 * S, (156 + y) * S, 114 * S, (176 + y) * S), 15, 165, fill=(20, 40, 80), width=4 * S)
    return im.resize((W, H), Image.LANCZOS)

if __name__ == "__main__":
    bg = Image.new("RGBA", (1100, 640), (240, 248, 252, 255))
    for i, (m, p, tk) in enumerate((("ok", "rest", 0.0), ("happy", "wave", 0.0), ("worry", "up", 0.6), ("surprise", "point", 0.9))):
        bg.alpha_composite(muoi(0.5 + i, tk, m, p).resize((260, 300)), (i * 270, 20))
    bg.alpha_composite(giot(0.4), (100, 380)); bg.alpha_composite(giot(0.9, "worry"), (400, 380))
    bg.convert("RGB").save("chk/char.png")

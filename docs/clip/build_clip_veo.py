# Ghép clip Veo 16:9 (docs/clip/gemini/s1b.mp4..s8b.mp4) + đồ họa hologram chuẩn + audio3/final.wav -> MUOI_VA_GIOT_3D_FINAL.mp4
# Cảnh nào chưa có file Veo .mp4 sẽ tự dùng cảnh 3D chuyển động dự phòng từ build_clip_3d.py.
# python build_clip_veo.py preview [cảnh,...]  -> PNG xem trước;  python build_clip_veo.py -> MP4 hoàn chỉnh
import sys, os, math, subprocess
import numpy as np
from PIL import Image, ImageDraw
import imageio, imageio_ffmpeg
import build_clip_3d as C3D

W, H, FPS = C3D.W, C3D.H, C3D.FPS
D = C3D.D
GDIR = os.path.join(D, "gemini")
SCN, TOTAL = C3D.SCN, C3D.TOTAL

SCENE_LABELS = [
    "01/08 · ĐẶT VẤN ĐỀ",
    "02/08 · TỔNG QUAN 3 BƯỚC",
    "03/08 · HỘI ĐỒNG DELPHI",
    "04/08 · TRỌNG SỐ AHP",
    "05/08 · BẢN ĐỒ GIS & IDW",
    "06/08 · DỮ LIỆU MẪU 2025",
    "07/08 · KIỂM ĐỊNH ĐỘC LẬP",
    "08/08 · TỐI ƯU WEBGIS",
]

CROSSFADE_SEC = 0.35


def fit_cover(im_rgb, tw=W, th=H):
    w, h = im_rgb.size
    if (w, h) == (tw, th):
        return im_rgb
    sc = max(tw / w, th / h)
    nw, nh = int(round(w * sc)), int(round(h * sc))
    im_rgb = im_rgb.resize((nw, nh), Image.LANCZOS)
    x0, y0 = (nw - tw) // 2, (nh - th) // 2
    return im_rgb.crop((x0, y0, x0 + tw, y0 + th))


def _crop_letterbox(arr_rgb):
    """Loại bỏ viền đen letterbox trên/dưới nếu có (ví dụ đầu clip s5b) rồi scale cover về 1280x720."""
    row_mean = arr_rgb.mean(axis=(1, 2))
    nz = np.where(row_mean > 14.0)[0]
    if len(nz) > 200:
        y0, y1 = int(nz[0]), int(nz[-1]) + 1
        if y0 > 2 or y1 < arr_rgb.shape[0] - 2:
            # Giữ crop đối xứng nhẹ và khớp tỉ lệ 16:9 khi đưa qua fit_cover
            arr_rgb = arr_rgb[y0:y1, :, :]
    return np.asarray(fit_cover(Image.fromarray(arr_rgb, "RGB")), dtype=np.uint8)


def load_veo_clip(path, scene_idx):
    rdr = imageio.get_reader(path, "ffmpeg")
    raw_frames = [frm for frm in rdr]
    rdr.close()

    # Các clip extend (s2b=20s, s3b=30s, s4b=40s) -> lấy đúng 10s cuối (240 khung) của cảnh đó
    if len(raw_frames) > 300:
        raw_frames = raw_frames[-240:]

    # s5b: bỏ 36 khung đầu còn đứng yên & viền đen dày; phần còn lại loại bỏ viền đen mượt
    if scene_idx == 4 and len(raw_frames) > 120:
        raw_frames = raw_frames[36:]

    # s8b: cắt trước frame 196 để bỏ đoạn chữ tự sinh "1.330 điểm kiểm tra nước" ở cuối clip
    if scene_idx == 7 and len(raw_frames) > 196:
        raw_frames = raw_frames[:196]

    frames = []
    for frm in raw_frames:
        if scene_idx == 4:
            frames.append(_crop_letterbox(frm[:, :, :3]))
        else:
            im = fit_cover(Image.fromarray(frm).convert("RGB"))
            frames.append(np.asarray(im, dtype=np.uint8))
    return frames


def sample_clip_frame(frames, u):
    """Lấy khung hình tại tiến độ u in [0, 1] theo chiều xuôi với nội suy mượt giữa 2 khung liền kề."""
    u = C3D.clamp(u)
    pos = u * (len(frames) - 1)
    i0 = int(pos)
    i1 = min(len(frames) - 1, i0 + 1)
    alpha = pos - i0
    if alpha <= 0.01 or i0 == i1:
        arr = frames[i0]
    else:
        arr = ((1.0 - alpha) * frames[i0].astype(np.float32) + alpha * frames[i1].astype(np.float32)).astype(np.uint8)
    return Image.fromarray(arr, "RGB").convert("RGBA")


class VeoCache:
    """Nạp tối đa cảnh hiện tại (và giữ khung cuối cảnh trước để crossfade mượt)."""

    def __init__(self):
        self.si = -1
        self.clips = {}
        self.prev_si = -1
        self.prev_clips = {}

    def _load_scene_clips(self, si):
        out = {}
        pa = os.path.join(GDIR, f"s{si+1}a.mp4")
        pb = os.path.join(GDIR, f"s{si+1}b.mp4")
        if os.path.exists(pa):
            out["a"] = load_veo_clip(pa, si)
        if os.path.exists(pb):
            out["b"] = load_veo_clip(pb, si)
        return out

    def _frame_for(self, clips, sc, t, si=0):
        if not clips:
            return None
        if "a" in clips and "b" in clips:
            mid = 0.5 * (sc["t0"] + sc["t1"])
            if t < mid:
                u = (t - sc["t0"]) / max(0.5, mid - sc["t0"])
                return sample_clip_frame(clips["a"], u)
            u = (t - mid) / max(0.5, sc["t1"] - mid)
            return sample_clip_frame(clips["b"], u)
        frames = clips["b"] if "b" in clips else clips["a"]
        if si == 0 and len(frames) >= 200:
            # Khớp động tác s1b với lời thoại:
            # 0..4.72s: nhìn bản đồ (f=0..44); 4.72..8.62s: nhún vai hỏi (f=44..84); 8.62..12.38s: vẫy tay chào đúng câu "Mình là Mười, cùng Giọt..." (f=84..195)
            f0, f1, f2, f3 = 0.0, 44.0 / (len(frames) - 1), 84.0 / (len(frames) - 1), 195.0 / (len(frames) - 1)
            t_q, t_intro = 4.72, 8.62
            if t <= t_q:
                u = f0 + (f1 - f0) * C3D.clamp((t - sc["t0"]) / max(0.5, t_q - sc["t0"]))
            elif t <= t_intro:
                u = f1 + (f2 - f1) * C3D.clamp((t - t_q) / max(0.5, t_intro - t_q))
            else:
                u = f2 + (f3 - f2) * C3D.clamp((t - t_intro) / max(0.5, sc["t1"] - t_intro))
        else:
            u = (t - sc["t0"]) / max(0.5, sc["t1"] - sc["t0"])
        return sample_clip_frame(frames, u)

    def get_frame(self, si, sc, t):
        if si != self.si:
            if si == self.si + 1 and self.clips:
                self.prev_si = self.si
                self.prev_clips = self.clips
            else:
                self.prev_si = -1
                self.prev_clips = {}
            self.si = si
            self.clips = self._load_scene_clips(si)

        cur_im = self._frame_for(self.clips, sc, t, si=si)
        if cur_im is None:
            return None

        # Crossfade mượt với cảnh trước
        dt = t - sc["t0"]
        if 0.0 <= dt < CROSSFADE_SEC and si > 0 and self.prev_si == si - 1 and self.prev_clips:
            prev_sc = SCN[si - 1]
            prev_im = self._frame_for(self.prev_clips, prev_sc, prev_sc["t1"], si=si - 1)
            if prev_im is not None:
                alpha = C3D.ease(dt / CROSSFADE_SEC)
                return Image.blend(prev_im, cur_im, alpha)
        return cur_im


CACHE = VeoCache()


def draw_holo_hud_backing(ov, t):
    """Khung kính HUD tối nhẹ đồng bộ, che nhiễu nền tốt và tôn đồ họa tiếng Việt."""
    d = ImageDraw.Draw(ov, "RGBA")
    # Khung tiêu đề trên (cân tâm x=760, che phủ sạch phía trên đầu Giọt)
    d.rounded_rectangle((479, 108, 1041, 194), 14, fill=(6, 26, 44, 200), outline=(88, 222, 255, 125), width=2)
    # Đường phân tách phát sáng nhẹ dưới tiêu đề
    d.line((496, 193, 1024, 193), fill=(96, 225, 255, 140), width=1)
    # Khung nội dung chính bên trái Giọt (cân đối lề trái/phải 16px quanh x=495..795)
    d.rounded_rectangle((479, 198, 811, 504), 16, fill=(6, 26, 44, 196), outline=(88, 222, 255, 125), width=2)
    # Dấu góc HUD kỹ thuật (tech corner ticks)
    tick_col = (120, 240, 255, 215)
    for (x, y, dx, dy) in [
        (479, 198, 14, 14),
        (811, 198, -14, 14),
        (479, 504, 14, -14),
        (811, 504, -14, -14),
    ]:
        d.line((x, y, x + dx, y), fill=tick_col, width=3)
        d.line((x, y, x, y + dy), fill=tick_col, width=3)


def s1_enhanced(h):
    """Cảnh 1 cải tiến: không bị viền cam chồng lên thẻ xanh và thêm thẻ tên Mười & Giọt đúng lúc giới thiệu."""
    cur = h.cur
    h.tx((760, 142), "MẠNG LƯỚI NƯỚC SẠCH TP.HCM", 26, C3D.GOLD, a=h.e(0))
    h.tx((760, 174), "Nhân lực kiểm tra có hạn · Chọn điểm ở đâu?", 17, C3D.MUTED, a=h.e(0, 0.15), bold=False)
    C3D.mini_map(
        h,
        495,
        200,
        795,
        420,
        seed=4,
        a=h.e(0, 0.2),
        blind=True,
        pins=[(0.25, 0.32, C3D.RED), (0.55, 0.62, C3D.RED)] if cur >= 1 else None,
    )
    if cur == 1:
        h.panel(495, 434, 795, 494, (45, 25, 30, 195), C3D.ORANGE, 12, 2, h.e(1))
        h.tx((645, 464), "Chọn ở đâu để TỐI ƯU NHẤT?", 18, C3D.GOLD, a=h.e(1))
    elif cur >= 2:
        a2 = h.e(2)
        h.panel(495, 434, 795, 494, (14, 62, 52, 215), C3D.GREEN, 12, 2, a2)
        h.tx((645, 464), "Mười & Giọt sẽ chỉ bạn cách chọn!", 16, C3D.GREEN, a=a2)
        # Thẻ tên giới thiệu Mười & Giọt hiện mượt đúng câu "Mình là Mười, cùng Giọt..."
        fade_out = C3D.clamp((12.25 - h.t) / 0.35)
        tag_a = a2 * fade_out
        if tag_a > 0.03:
            h.panel(145, 558, 325, 594, (8, 38, 52, 210), C3D.GOLD, 16, 2, tag_a)
            h.tx((235, 576), "Kỹ sư MƯỜI", 16, C3D.GOLD, a=tag_a)
            h.panel(845, 548, 1025, 584, (8, 38, 58, 210), C3D.CYAN, 16, 2, tag_a)
            h.tx((935, 566), "Trợ lý GIỌT", 16, C3D.CYAN, a=tag_a)
    return "thumbs" if cur == 2 else "curious"


def s8_enhanced(h):
    """Cảnh 8 cải tiến: vẽ vùng 'Phủ kín vùng mù' trước các ghim xanh để không che mất điểm mới."""
    cur = h.cur
    h.tx((760, 142), "CHỌN VỊ TRÍ GIÁM SÁT TỐI ƯU NHẤT", 25, C3D.GOLD)
    h.tx((760, 174), "Bản đồ ưu tiên trên WebGIS · Phủ kín vùng mù", 17, C3D.GREEN, bold=False)
    C3D.mini_map(h, 495, 202, 795, 412, seed=9, a=1.0, pins=None)
    # Vùng phủ kín vùng mù (nằm dưới các ghim xanh)
    h.panel(675, 300, 785, 402, (16, 70, 52, 145), C3D.GREEN, 10, 2)
    h.tx((730, 322), "Phủ kín vùng mù", 12, C3D.GREEN)
    # Vẽ toàn bộ ghim (gồm 2 điểm xanh mới bổ sung vào vùng mù) lên trên cùng
    pins = [(0.22, 0.30, C3D.RED), (0.50, 0.26, C3D.ORANGE), (0.40, 0.68, C3D.RED), (0.71, 0.68, C3D.GREEN), (0.83, 0.80, C3D.GREEN)]
    w_m, h_m = 300, 210
    for rx, ry, col in pins:
        px, py = 495 + rx * w_m, 202 + ry * h_m
        r = 8 + 3 * math.sin(h.t * 5 + rx * 10)
        h.d.ellipse((px - r - 4, py - r - 4, px + r + 4, py + r + 4), outline=C3D.rgba(col, 0.7), width=2)
        h.d.ellipse((px - 7, py - 7, px + 7, py + 7), fill=C3D.rgba(col, 1.0), outline=C3D.rgba(C3D.WHITE, 1.0), width=2)
    h.panel(495, 424, 795, 494, (14, 58, 72, 215), C3D.CYAN, 14, 2)
    h.tx((645, 446), "Giám sát đúng chỗ, đúng nguy cơ", 17, C3D.WHITE)
    h.tx((645, 474), "Tìm đọc đề tài NCKH 2026 để xem chi tiết!", 14, C3D.GOLD, a=h.e(1) if cur >= 1 else 0.75)
    return "thumbs"


def draw_scene_badge_and_progress(ov, si, sc, t):
    """Nhãn phần góc trên phải + thanh tiến độ mảnh dưới đáy."""
    d = ImageDraw.Draw(ov, "RGBA")
    label = SCENE_LABELS[si]
    f = C3D.F(14, True)
    tw = f.getlength(label) + 30
    x1, y0, x0, y1 = 1256, 20, 1256 - tw, 52
    dt = t - sc["t0"]
    a = C3D.clamp(dt / 0.25) if dt < 0.25 else 1.0
    d.rounded_rectangle((x0, y0, x1, y1), 14, fill=(6, 24, 40, int(185 * a)), outline=(96, 225, 255, int(150 * a)), width=2)
    d.ellipse((x0 + 11, y0 + 11, x0 + 19, y0 + 19), fill=(255, 204, 72, int(245 * a)))
    d.text((x0 + 25, (y0 + y1) / 2), label, font=f, fill=(244, 250, 255, int(245 * a)), anchor="lm")

    # Thanh tiến độ tổng thể mảnh 3px ở cạnh dưới
    prog = C3D.clamp(t / TOTAL)
    d.rectangle((0, H - 3, W, H), fill=(10, 30, 48, 160))
    if prog > 0.002:
        d.rectangle((0, H - 3, int(W * prog), H), fill=(80, 225, 255, 220))


def caption_smooth(ov, sc, t):
    """Phụ đề mượt mà với hiệu ứng fade in/out nhẹ 0.12s."""
    cur = None
    for s in sc["sents"]:
        if s["t0"] - 0.06 <= t <= s["t1"] + 0.28:
            cur = s
    if not cur:
        return
    fade_in = C3D.clamp((t - (cur["t0"] - 0.06)) / 0.12)
    fade_out = C3D.clamp(((cur["t1"] + 0.28) - t) / 0.12)
    a = min(fade_in, fade_out)
    if a <= 0.02:
        return

    f = C3D.F(26)
    lines = C3D.wrap(cur["text"], f, 960)
    if len(lines) > 2:
        f = C3D.F(22)
        lines = C3D.wrap(cur["text"], f, 980)
    d = ImageDraw.Draw(ov, "RGBA")
    h_box = len(lines) * 32 + 16
    y_top = 696 - h_box
    max_w = max(f.getlength(ln) for ln in lines) + 46
    d.rounded_rectangle(
        (640 - max_w / 2, y_top, 640 + max_w / 2, 696),
        16,
        fill=(6, 22, 36, int(195 * a)),
        outline=(96, 225, 255, int(130 * a)),
        width=2,
    )
    for i, ln in enumerate(lines):
        d.text(
            (640, y_top + 24 + i * 32),
            ln,
            font=f,
            fill=(255, 255, 255, int(255 * a)),
            anchor="mm",
            stroke_width=2,
            stroke_fill=(4, 18, 30, int(235 * a)),
        )


def render(t):
    si = max([i for i, s in enumerate(SCN) if t >= s["t0"]] or [0])
    sc = SCN[si]
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    veo_bg = CACHE.get_frame(si, sc, t)
    if veo_bg is not None:
        draw_holo_hud_backing(ov, t)
    scan_y = 115 + ((t * 55) % 385)
    ImageDraw.Draw(ov, "RGBA").line((486, scan_y, 800, scan_y), fill=(120, 235, 255, 42), width=2)
    h = C3D.Holo(ov, t, sc)
    if h.cur < 0:
        h.cur = 0
    if si == 0:
        pose = s1_enhanced(h)
    elif si == 7:
        pose = s8_enhanced(h)
    else:
        pose = C3D.FN[si](h)
    if veo_bg is not None:
        base = veo_bg
    else:
        talking = any(s["t0"] <= t <= s["t1"] for s in sc["sents"])
        base = C3D.build_animated_scene(t, pose, talking)
        dur = max(1.0, sc["t1"] - sc["t0"])
        z = 1.0 + 0.025 * C3D.ease((t - sc["t0"]) / dur)
        if z > 1.001:
            nw, nh = int(W * z), int(H * z)
            base = base.resize((nw, nh), Image.LANCZOS)
            x0, y0 = (nw - W) // 2, (nh - H) // 2
            base = base.crop((x0, y0, x0 + W, y0 + H))
    C3D.draw_particles(ov, t)
    draw_scene_badge_and_progress(ov, si, sc, t)
    out = Image.alpha_composite(base, ov)
    cap_ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    caption_smooth(cap_ov, sc, t)
    out = Image.alpha_composite(out, cap_ov).convert("RGB")

    # Intro fade-in mượt 0.35s & Outro fade-out mượt 0.45s
    if t < 0.35:
        out = Image.blend(Image.new("RGB", (W, H), (4, 14, 24)), out, C3D.ease(t / 0.35))
    elif t > TOTAL - 0.45:
        out = Image.blend(Image.new("RGB", (W, H), (4, 14, 24)), out, C3D.ease((TOTAL - t) / 0.45))

    # Ánh sáng chuyển cảnh cực nhẹ cho các cảnh standalone (từ cảnh 5 trở đi)
    dt = t - sc["t0"]
    if 0 <= dt < 0.22 and si >= 4:
        out = Image.blend(out, Image.new("RGB", (W, H), (140, 230, 255)), 0.16 * (1 - dt / 0.22))
    return out


if __name__ == "__main__":
    found = [f"s{i+1}{k}.mp4" for i in range(len(SCN)) for k in ("a", "b") if os.path.exists(os.path.join(GDIR, f"s{i+1}{k}.mp4"))]
    print(f"Đã tìm thấy {len(found)} đoạn Veo trong gemini/: {found if found else '(chưa có, dùng cảnh 3D dự phòng)'}")
    if len(sys.argv) > 1 and sys.argv[1] == "preview":
        pdir = os.path.join(D, "preview_veo")
        os.makedirs(pdir, exist_ok=True)
        sel = sys.argv[2].split(",") if len(sys.argv) > 2 else None
        for si, sc in enumerate(SCN):
            if sel and str(si + 1) not in sel:
                continue
            for j, s in enumerate(sc["sents"]):
                render(s["t0"] + min(1.5, (s["t1"] - s["t0"]) * 0.82)).save(os.path.join(pdir, f"s{si+1}_{j}.png"))
        print("Đã xuất ảnh xem trước vào", pdir)
        sys.exit()
    out = os.path.join(D, "silent_veo.mp4")
    wr = imageio.get_writer(
        out,
        fps=FPS,
        codec="libx264",
        macro_block_size=1,
        ffmpeg_params=["-crf", "17", "-preset", "medium", "-pix_fmt", "yuv420p"],
    )
    n = int(TOTAL * FPS)
    for f in range(n):
        wr.append_data(np.asarray(render(f / FPS)))
        if f % 200 == 0:
            print("khung", f, "/", n, flush=True)
    wr.close()
    final = os.path.join(D, "MUOI_VA_GIOT_3D_FINAL.mp4")
    subprocess.run(
        [
            imageio_ffmpeg.get_ffmpeg_exe(),
            "-y",
            "-loglevel",
            "error",
            "-i",
            out,
            "-i",
            os.path.join(D, "audio3", "final.wav"),
            "-c:v",
            "copy",
            "-c:a",
            "aac",
            "-b:a",
            "192k",
            "-movflags",
            "+faststart",
            "-shortest",
            final,
        ],
        check=True,
    )
    os.remove(out)
    print("xong", final)

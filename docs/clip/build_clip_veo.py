# Ghép clip Veo 16:9 (docs/clip/gemini/s1a.mp4..s8b.mp4) + đồ họa hologram chuẩn + audio3/final.wav -> MUOI_VA_GIOT_3D_FINAL.mp4
# Cảnh nào chưa có file Veo .mp4 sẽ tự dùng cảnh 3D chuyển động dự phòng từ build_clip_3d.py.
# python build_clip_veo.py preview [cảnh,...]  -> PNG xem trước;  python build_clip_veo.py -> MP4 hoàn chỉnh
import sys, os, subprocess
import numpy as np
from PIL import Image, ImageDraw
import imageio, imageio_ffmpeg
import build_clip_3d as C3D

W, H, FPS = C3D.W, C3D.H, C3D.FPS
D = C3D.D
GDIR = os.path.join(D, "gemini")
SCN, TOTAL = C3D.SCN, C3D.TOTAL

def fit_cover(im_rgb, tw=W, th=H):
    w, h = im_rgb.size
    if (w, h) == (tw, th): return im_rgb
    sc = max(tw / w, th / h)
    nw, nh = int(round(w * sc)), int(round(h * sc))
    im_rgb = im_rgb.resize((nw, nh), Image.BILINEAR)
    x0, y0 = (nw - tw) // 2, (nh - th) // 2
    return im_rgb.crop((x0, y0, x0 + tw, y0 + th))

def load_veo_clip(path):
    rdr = imageio.get_reader(path, "ffmpeg")
    meta = rdr.get_meta_data()
    src_fps = float(meta.get("fps", FPS) or FPS)
    frames = []
    for frm in rdr:
        im = fit_cover(Image.fromarray(frm).convert("RGB"))
        frames.append(np.asarray(im, dtype=np.uint8))
    rdr.close()
    return frames, src_fps

class VeoCache:
    """Giữ trong RAM chỉ tối đa 1 cảnh (tối đa 2 clip a/b) để tiết kiệm bộ nhớ khi đủ cả 16 đoạn."""
    def __init__(self):
        self.si = -1
        self.clips = {}
    def get_frame(self, si, sc, t):
        if si != self.si:
            self.clips.clear()
            self.si = si
            pa = os.path.join(GDIR, f"s{si+1}a.mp4")
            pb = os.path.join(GDIR, f"s{si+1}b.mp4")
            if os.path.exists(pa): self.clips["a"] = load_veo_clip(pa)
            if os.path.exists(pb): self.clips["b"] = load_veo_clip(pb)
        if not self.clips: return None
        if "a" in self.clips and "b" in self.clips:
            mid = 0.5 * (sc["t0"] + sc["t1"])
            key, t_start = ("a", sc["t0"]) if t < mid else ("b", mid)
        elif "b" in self.clips:
            key, t_start = "b", sc["t0"]
        else:
            key, t_start = "a", sc["t0"]
        frames, src_fps = self.clips[key]
        idx = C3D.pingpong_idx(len(frames), max(0.0, t - t_start) * src_fps)
        return Image.fromarray(frames[idx], "RGB").convert("RGBA")

CACHE = VeoCache()

def render(t):
    si = max([i for i, s in enumerate(SCN) if t >= s["t0"]] or [0]); sc = SCN[si]
    ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    veo_bg = CACHE.get_frame(si, sc, t)
    if veo_bg is not None:
        # Lớp kính tối nhẹ giúp chữ & biểu đồ nổi bật trên video Veo (không che Mười bên trái & Giọt bên phải)
        d_ov = ImageDraw.Draw(ov, "RGBA")
        d_ov.rounded_rectangle((482, 110, 1045, 196), 14, fill=(6, 30, 48, 125))
        d_ov.rounded_rectangle((482, 196, 804, 502), 16, fill=(6, 30, 48, 130))
    scan_y = 115 + ((t * 55) % 385)
    ImageDraw.Draw(ov, "RGBA").line((486, scan_y, 800, scan_y), fill=(120, 235, 255, 42), width=2)
    h = C3D.Holo(ov, t, sc)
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
            base = base.resize((nw, nh), Image.BILINEAR)
            x0, y0 = (nw - W) // 2, (nh - H) // 2
            base = base.crop((x0, y0, x0 + W, y0 + H))
    C3D.draw_particles(ov, t)
    out = Image.alpha_composite(base, ov)
    cap_ov = Image.new("RGBA", (W, H), (0, 0, 0, 0))
    C3D.caption(cap_ov, sc, t)
    out = Image.alpha_composite(out, cap_ov).convert("RGB")
    dt = t - sc["t0"]
    if 0 <= dt < 0.2 and si > 0:
        out = Image.blend(out, Image.new("RGB", (W, H), (160, 235, 255)), 0.35 * (1 - dt / 0.2))
    return out

if __name__ == "__main__":
    found = [f"s{i+1}{k}.mp4" for i in range(len(SCN)) for k in ("a", "b") if os.path.exists(os.path.join(GDIR, f"s{i+1}{k}.mp4"))]
    print(f"Đã tìm thấy {len(found)} đoạn Veo trong gemini/: {found if found else '(chưa có, dùng cảnh 3D dự phòng)'}")
    if len(sys.argv) > 1 and sys.argv[1] == "preview":
        pdir = os.path.join(D, "preview_veo"); os.makedirs(pdir, exist_ok=True)
        sel = sys.argv[2].split(",") if len(sys.argv) > 2 else None
        for si, sc in enumerate(SCN):
            if sel and str(si + 1) not in sel: continue
            for j, s in enumerate(sc["sents"]):
                render(s["t0"] + min(1.5, (s["t1"] - s["t0"]) * 0.82)).save(os.path.join(pdir, f"s{si+1}_{j}.png"))
        print("Đã xuất ảnh xem trước vào", pdir)
        sys.exit()
    out = os.path.join(D, "silent_veo.mp4")
    wr = imageio.get_writer(out, fps=FPS, codec="libx264", quality=8, macro_block_size=1)
    n = int(TOTAL * FPS)
    for f in range(n):
        wr.append_data(np.asarray(render(f / FPS)))
        if f % 200 == 0: print("khung", f, "/", n, flush=True)
    wr.close()
    final = os.path.join(D, "MUOI_VA_GIOT_3D_FINAL.mp4")
    subprocess.run([imageio_ffmpeg.get_ffmpeg_exe(), "-y", "-loglevel", "error", "-i", out, "-i", os.path.join(D, "audio3", "final.wav"), "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-shortest", final], check=True)
    os.remove(out); print("xong", final)

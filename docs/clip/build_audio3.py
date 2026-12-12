# Giọng đọc bản TikTok (edge-tts Hoài My, nhanh +20%) -> audio3/final.wav, timeline3.json
import asyncio, os, json, hashlib, subprocess, wave
import numpy as np, edge_tts, imageio_ffmpeg
D = os.path.dirname(os.path.abspath(__file__)); A = os.path.join(D, "audio3"); os.makedirs(A, exist_ok=True)
FF = imageio_ffmpeg.get_ffmpeg_exe(); VOICE = "vi-VN-HoaiMyNeural"; RATE = "+20%"; SR = 24000
LEAD, GAP, TAIL = 0.25, 0.12, 0.35
SCENES = [
 ["Hơn một nghìn ba trăm điểm cần kiểm tra nước.", "Mà chỉ có hai bàn tay.", "Đi đâu trước?", "Mình là Mười, cùng Giọt chỉ bạn cách chọn."],
 ["Bí quyết: chấm điểm nguy cơ cho từng vị trí.", "Ba bước: chuyên gia chọn yếu tố, chấm điểm, rồi kiểm chứng bằng kết quả thật."],
 ["Năm hai nghìn không trăm hai mươi lăm lấy hơn hai nghìn năm trăm mẫu.", "Gộp theo vị trí, còn một nghìn ba trăm ba mươi điểm.", "Chỉ cần một mẫu không đạt, điểm đó là không đạt: hai trăm chín mươi sáu điểm."],
 ["Yếu tố nào làm nước dễ gặp chuyện?", "Chuyên gia chấm hai vòng, ẩn danh.", "Ví dụ: ống cuối mạng, áp lực yếu, nước qua bể chứa."],
 ["Yếu tố nào nặng hơn? Chuyên gia so từng cặp, như cái cân.", "Ví dụ: A nặng gấp ba lần B, gấp năm lần C.", "Trọng số ra: sáu mươi ba, hai mươi sáu, mười một phần trăm.", "Chỉ số mâu thuẫn không phẩy không ba ba, dưới mức cho phép: đạt."],
 ["Mỗi yếu tố bất lợi đổ thêm nước vào bình.", "Nhà một đầy bình: điểm một.", "Nhà ba sạch: điểm không.", "Điểm càng cao, càng nên ưu tiên lấy mẫu."],
 ["Điểm có đúng thực tế không?", "Mở phong bì kết quả xét nghiệm thật.", "Bốc ngẫu nhiên một điểm không đạt và một điểm đạt, khoảng tám mươi ba phần trăm số lần, điểm không đạt có điểm cao hơn."],
 ["Kiểm tra không cần nhiều hơn, mà cần đúng chỗ hơn.", "Tìm đề tài này để đọc thêm nhé!"],
]
async def synth(text, path):
    for k in range(8):
        try:
            await asyncio.wait_for(edge_tts.Communicate(text, VOICE, rate=RATE).save(path), 40)
            if os.path.getsize(path) > 2000: return
            os.remove(path)
        except Exception as e:
            print("  thử lại", k + 1, type(e).__name__, flush=True); await asyncio.sleep(6 * (k + 1))
    raise RuntimeError("TTS lỗi: " + text)
def to_wav(mp3, wav):
    subprocess.run([FF, "-y", "-loglevel", "error", "-i", mp3, "-ac", "1", "-ar", str(SR), wav], check=True)
    with wave.open(wav) as w: return np.frombuffer(w.readframes(w.getnframes()), dtype=np.int16).astype(np.float32) / 32768
async def main():
    voice = []; tl = []; t = 0.0
    def add(x):
        nonlocal t; voice.append(x); t += len(x) / SR
    for si, sents in enumerate(SCENES):
        add(np.zeros(int(LEAD * SR))); sc = {"t0": t - LEAD, "sents": []}
        for j, tx in enumerate(sents):
            h = hashlib.md5((RATE + tx).encode()).hexdigest()[:12]; mp3 = os.path.join(A, h + ".mp3"); wav = os.path.join(A, h + ".wav")
            if not os.path.exists(mp3):
                print(f"cảnh {si+1} câu {j+1}/{len(sents)}: {tx[:50]}", flush=True); await synth(tx, mp3); await asyncio.sleep(2.5)
            try: x = to_wav(mp3, wav)
            except subprocess.CalledProcessError:
                os.remove(mp3); await synth(tx, mp3); x = to_wav(mp3, wav)
            s0 = t; add(x); sc["sents"].append({"text": tx, "t0": s0, "t1": t})
            if j < len(sents) - 1: add(np.zeros(int(GAP * SR)))
        add(np.zeros(int(TAIL * SR))); sc["t1"] = t; tl.append(sc)
    v = np.concatenate(voice); rms = np.sqrt(np.mean(v[np.abs(v) > 0.01] ** 2)); v = np.clip(v * (0.12 / rms), -0.95, 0.95)
    n = len(v); tt = np.arange(n) / SR; m = np.zeros(n, np.float32)
    chords = [(220, 261.6, 329.6), (174.6, 220, 261.6), (261.6, 329.6, 392), (196, 246.9, 293.7)]
    for i in range(int(n / SR / 4) + 1):
        a, b = int(i * 4 * SR), min(n, int((i + 1) * 4 * SR))
        if a >= n: break
        tc = tt[a:b] - tt[a]; env = np.minimum(1, np.minimum(tc / 0.6, (4 - tc) / 0.6))
        for f in chords[i % 4]: m[a:b] += (np.sin(2 * np.pi * f * tc) + 0.3 * np.sin(4 * np.pi * f * tc)) * env / 3
    beat = 0.5; ph = (tt % beat)                       # nhịp nhẹ 120 bpm
    m += (np.sin(2 * np.pi * 70 * ph) * np.exp(-ph * 22) * 1.4).astype(np.float32)
    rng = np.random.default_rng(1); hat = ((tt + beat / 2) % beat); m += (rng.standard_normal(n) * np.exp(-hat * 60) * 0.25).astype(np.float32)
    vr = np.sqrt(np.mean(v[np.abs(v) > 0.01] ** 2)); m *= 0.13 * vr / max(np.sqrt(np.mean(m ** 2)), 1e-6)
    fade = np.minimum(1, np.minimum(tt / 1, (tt[-1] - tt) / 2)); final = np.clip(v + m * fade, -0.98, 0.98)
    def save(f, x):
        with wave.open(os.path.join(A, f), "wb") as w: w.setnchannels(1); w.setsampwidth(2); w.setframerate(SR); w.writeframes((x * 32767).astype(np.int16).tobytes())
    save("voice.wav", v); save("final.wav", final)
    json.dump({"sr": SR, "total": t, "scenes": tl}, open(os.path.join(D, "timeline3.json"), "w", encoding="utf8"), ensure_ascii=False, indent=1)
    print("xong: tổng", round(t, 1), "s;", sum(len(s["sents"]) for s in tl), "câu")
asyncio.run(main())

# Giọng đọc bản TikTok (edge-tts Hoài My, nhanh +20%) -> audio3/final.wav, timeline3.json
import asyncio, os, json, hashlib, subprocess, wave
import numpy as np, edge_tts, imageio_ffmpeg
D = os.path.dirname(os.path.abspath(__file__)); A = os.path.join(D, "audio3"); os.makedirs(A, exist_ok=True)
FF = imageio_ffmpeg.get_ffmpeg_exe(); VOICE = "vi-VN-HoaiMyNeural"; RATE = "+20%"; SR = 24000
LEAD, GAP, TAIL = 0.25, 0.12, 0.35
SCENES = [
 [
  "Thành phố rộng lớn, mạng lưới nước sạch chằng chịt, mà nhân lực kiểm tra có hạn.",
  "Lấy mẫu ở đâu để tối ưu nhất, thay vì chỉ chọn theo kinh nghiệm?",
  "Mình là Mười, cùng Giọt chỉ bạn cách giải bài toán này."
 ],
 [
  "Giải pháp là xây dựng bộ tiêu chí nguy cơ để chọn vị trí giám sát tối ưu.",
  "Ba bước nối tiếp: chuyên gia lập tiêu chí, lập bản đồ ưu tiên, rồi kiểm định bằng dữ liệu mẫu."
 ],
 [
  "Bước một: mười chuyên gia đa ngành lọc tiêu chí theo ba nhóm nguy cơ.",
  "Khả năng xảy ra, hậu quả, và độ bao phủ giám sát.",
  "Chấm ẩn danh hai vòng theo Delphi và nguyên tắc KAMET để chốt bộ tiêu chí đồng thuận."
 ],
 [
  "Tiếp theo, chuyên gia so sánh từng cặp tiêu chí theo phương pháp AHP.",
  "Ví dụ minh họa: nhóm A nặng gấp ba lần nhóm B, gấp năm lần nhóm C.",
  "Kiểm tra tỷ số nhất quán dưới không phẩy một không để chốt trọng số chuẩn."
 ],
 [
  "Có trọng số, hệ thống chấm điểm nguy cơ cho từng vị trí.",
  "Chồng lớp có trọng số trên GIS để xếp hạng bản đồ ưu tiên.",
  "Đồng thời dùng nội suy IDW phát hiện các vùng mù chưa từng có điểm lấy mẫu."
 ],
 [
  "Nhưng bộ tiêu chí mới có thật sự hiệu quả ngoài thực tế không?",
  "Nhóm nghiên cứu chỉ dùng dữ liệu ngoại kiểm năm hai nghìn không trăm hai mươi lăm để kiểm định.",
  "Hai nghìn năm trăm mười lăm mẫu gộp theo tọa độ thành một nghìn ba trăm ba mươi điểm duy nhất.",
  "Chỉ cần một mẫu không đạt, điểm đó xếp là không đạt."
 ],
 [
  "Kết quả xét nghiệm năm hai nghìn không trăm hai mươi lăm tuyệt đối không dùng để chấm điểm.",
  "Mà chỉ làm đáp án độc lập để đối chiếu với nhóm nguy cơ cao và thấp.",
  "Dùng kiểm định thống kê và đường cong ROC AUC để xác nhận bộ tiêu chí dự báo đúng."
 ],
 [
  "Nhờ đó, bản đồ WebGIS giúp chọn đúng vị trí giám sát tối ưu nhất và phủ kín vùng mù.",
  "Giám sát đúng chỗ, đúng nguy cơ. Tìm đọc đề tài để xem chi tiết nhé!"
 ],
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
                print(f"cảnh {si+1} câu {j+1}/{len(sents)}: {tx[:50]}", flush=True); await synth(tx, mp3); await asyncio.sleep(1.5)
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

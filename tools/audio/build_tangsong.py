# «Тан, Сүн улс» хичээлийн нэг бичлэгийг (lessons/tangsong/tangsong.mp3) хоёр дүрийн хүний бичлэгээс угсарна.
#   python -I tools/audio/build_tangsong.py <li_align.json> <zhao_align.json> <out.mp3> <timing.json>
# *_align.json = tools/audio/align_voice.py-ийн гаралт (файл бүрийн яриа on/off, өгүүлбэрийн cues, segs).
# Бичлэг бүрийг 70 Гц-ээс доош шүүж, ярианы түвшинг -22 дБ-д тэнцүүлж, оргилыг -1 dBFS-д хязгаарлана.
# Догол мөр хооронд 0.7 сек. Яригч солигдоход (газрын зураг солих) 4.5 сек: Жаогийн эхний хэсгийн clip Ли Юаний төгсгөлөөс эхэлнэ.
# timing.json-ийг tangsong.json-д бичнэ (бүх segment-ийн clip, cues).
# Python: ComfyUI-ийн python_embeded (av, numpy, scipy).
import sys, os, json
sys.stdout.reconfigure(encoding='utf-8')
import av, numpy as np
from scipy.signal import butter, sosfiltfilt
from scipy.ndimage import minimum_filter1d, uniform_filter1d

SR = 44100
TARGET_DB = -22.0      # идэвхтэй ярианы түвшин (хуучин TTS-тэй ойролцоо)
GAP = 0.7              # догол мөр хоорондын чимээгүй (ярианы төгсгөлөөс дараагийн эхлэл хүртэл)
SWITCH = 4.5           # Ли Юань дуусахаас Жао Куанжин эхлэх хүртэл (газрын зураг хуйлагдаж, дахин задарна)
LEAD, TAIL = 0.12, 0.25

def load(path, sr=SR):
    c = av.open(path); st = c.streams.audio[0]
    rs = av.AudioResampler(format='flt', layout='mono', rate=sr); out = []
    for fr in c.decode(st):
        for r in rs.resample(fr): out.append(r.to_ndarray().reshape(-1))
    for r in rs.resample(None): out.append(r.to_ndarray().reshape(-1))
    c.close(); return np.concatenate(out).astype(np.float64)

def speech_db(x):
    n = int(SR * 0.02); m = len(x) // n
    p = (x[:m*n].reshape(m, n) ** 2).mean(1)
    db = 10 * np.log10(p + 1e-12)
    return 10 * np.log10(p[db > np.percentile(db, 98) - 25].mean())

def limit(x, thr=0.89):
    g = np.minimum(1.0, thr / (np.abs(x) + 1e-9))
    g = minimum_filter1d(g, size=int(SR * 0.010))
    return x * uniform_filter1d(g, size=int(SR * 0.005))

li_p, zh_p, out_p, timing_p = sys.argv[1:5]
sos = butter(2, 70, 'highpass', fs=SR, output='sos')
pieces, timing = [], {}
T = 0.2
li_end = None
for part, path in (('li', li_p), ('zhao', zh_p)):
    A = json.load(open(path, encoding='utf8'))
    if part == 'zhao': li_end = T - GAP; T = li_end + SWITCH
    for fi, f in enumerate(A['files']):
        x = sosfiltfilt(sos, load(os.path.join(A['rec_dir'], f['file'])))
        g_db = TARGET_DB - speech_db(x[int(f['on'] * SR):int(f['off'] * SR)])
        x = limit(x * 10 ** (g_db / 20))
        cut = x[int((f['on'] - LEAD) * SR):int((f['off'] + TAIL) * SR)].copy()
        k = int(SR * 0.02); cut[:k] *= np.linspace(0, 1, k); cut[-k:] *= np.linspace(1, 0, k)
        pieces.append((T - LEAD, cut))
        sh = T - f['on']
        for gi, si in enumerate(f['segs']):
            cs = [[round(c[0] + sh, 2), round(c[1] + sh, 2)] for c, o in zip(f['cues'], f['owner']) if o == gi]
            clip = [cs[0][0], cs[-1][1]]
            if part == 'zhao' and fi == 0 and gi == 0: clip[0] = round(li_end, 2)   # солих завсар Жаогийн эхний хэсэгт
            timing[si] = dict(seg=si, clip=clip, cues=cs)
        print(f"{part} {f['file']:<44s} segs {f['segs']}  gain {g_db:+5.1f} dB  {T:7.2f}-{f['off'] + sh:7.2f}")
        T = f['off'] + sh + GAP
total = T - GAP + 0.6
mix = np.zeros(int(total * SR) + 1)
for at, cut in pieces:
    i = int(round(at * SR)); mix[i:i + len(cut)] += cut
print(f'Li end {li_end:.2f}  Zhao from {li_end + SWITCH:.2f}  total {total:.2f}s  peak {np.abs(mix).max():.3f}')
oc = av.open(out_p, 'w', format='mp3')
st = oc.add_stream('libmp3lame', rate=SR); st.layout = 'mono'; st.bit_rate = 96000
pcm = np.clip(mix, -1, 1).astype(np.float32)
for k in range(0, len(pcm), 1152 * 8):
    fr = av.AudioFrame.from_ndarray(pcm[None, k:k + 1152 * 8], format='fltp', layout='mono'); fr.sample_rate = SR
    for p in st.encode(fr): oc.mux(p)
for p in st.encode(None): oc.mux(p)
oc.close()
json.dump(dict(segments=[timing[k] for k in sorted(timing)], li_end=round(li_end, 2), zhao_at=round(li_end + SWITCH, 2), total=round(total, 2)),
          open(timing_p, 'w', encoding='utf8'), indent=1)
print('ok', out_p, os.path.getsize(out_p))

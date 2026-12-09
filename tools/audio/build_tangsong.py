# «Тан, Сүн улс» бичлэгийг шинэчилнэ: Ли Юаний хэсэг = хүний шинэ бичлэг (12 догол мөр), Сүн улсын хэсэг = .cache/song/song.mp3 (хэвээр).
# Ли Юаний хэсгийг 70 Гц-ээс доош шүүж, ярианы түвшинг Сүн улсын хэсэгтэй тэнцүүлж, оргилыг -1 dBFS-д хязгаарлана.
# Догол мөр хооронд 0.7 сек, яригч солигдоход (газрын зураг солих) хуучин шигээ 3.5 сек завсар.
#   python -I tools/audio/build_tangsong.py .cache/liyuan-voice <align_voice-ийн out.json> .cache/song/song.mp3 <ХУУЧИН tangsong.mp3> <out.mp3> <timing.json>
# timing.json-ийг tangsong.json-д бичнэ: Ли Юаний хэсгүүдийн clip/cues солигдож, Сүн улсын бүх цаг delta-аар шилжинэ.
# (OLD_* тогтмолууд нь Bataa TTS-тэй хуучин холимгийнх; дахин ажиллуулахдаа тэр хуучин mp3-ыг өгнө.)
import sys, os, json
sys.stdout.reconfigure(encoding='utf-8')
import av, numpy as np
from scipy.signal import butter, sosfiltfilt
from scipy.ndimage import minimum_filter1d, uniform_filter1d

SR = 44100
OLD_LI_END, OLD_SONG_AT = 173.9, 178.2     # хуучин: Ли Юаний сүүлийн хэсгийн төгсгөл, Сүн улсын бичлэг эхлэх сек
GAP = 0.7                                  # догол мөр хоорондын чимээгүй (ярианы төгсгөлөөс дараагийн эхлэл хүртэл)
LEAD, TAIL = 0.12, 0.25                    # ярианы өмнө/хойно үлдээх чимээгүй

def load(path, sr=SR):
    c = av.open(path); st = c.streams.audio[0]
    rs = av.AudioResampler(format='flt', layout='mono', rate=sr); out = []
    for fr in c.decode(st):
        for r in rs.resample(fr): out.append(r.to_ndarray().reshape(-1))
    for r in rs.resample(None): out.append(r.to_ndarray().reshape(-1))
    c.close(); return np.concatenate(out).astype(np.float64)

def speech_db(x):          # идэвхтэй ярианы (20 мс хүрээ, оргилоос 25 дБ дотор) дундаж түвшин
    n = int(SR * 0.02); m = len(x) // n
    p = (x[:m*n].reshape(m, n) ** 2).mean(1)
    db = 10 * np.log10(p + 1e-12)
    on = db > np.percentile(db, 98) - 25
    return 10 * np.log10(p[on].mean())

def limit(x, thr=0.89):    # оргил хязгаарлагч (-1 dBFS), урьдчилан харах
    g = np.minimum(1.0, thr / (np.abs(x) + 1e-9))
    g = minimum_filter1d(g, size=int(SR * 0.010))
    g = uniform_filter1d(g, size=int(SR * 0.005))
    return x * g

rec_dir, align_p, song_p, old_p, out_p, timing_p = sys.argv[1:7]
A = json.load(open(align_p, encoding='utf8'))
song = load(song_p); old = load(old_p)

# Сүн улсын хэсгийн одоогийн түвшин (хуучин холимог дээр) — Ли Юаний шинэ бичлэгийг үүнтэй тэнцүүлнэ
old_song = old[int(OLD_SONG_AT * SR):]
song_gain = np.sqrt((old_song[:len(song)] ** 2).mean() / (song[:len(old_song)] ** 2).mean())
target_db = speech_db(old_song)
print(f'song gain x{song_gain:.3f}  target speech level {target_db:.1f} dB  (old Tang part {speech_db(old[:int(OLD_LI_END*SR)]):.1f} dB)')

sos = butter(2, 70, 'highpass', fs=SR, output='sos')
pieces, timing, T = [], [], 0.2
for a in A:
    x = load(os.path.join(rec_dir, a['file']))
    x = sosfiltfilt(sos, x)
    g_db = target_db - speech_db(x[int(a['on'] * SR):int(a['off'] * SR)])
    x = limit(x * 10 ** (g_db / 20))
    s0, s1 = a['on'] - LEAD, a['off'] + TAIL
    cut = x[int(s0 * SR):int(s1 * SR)].copy()
    f = int(SR * 0.02); cut[:f] *= np.linspace(0, 1, f); cut[-f:] *= np.linspace(1, 0, f)
    at = T - LEAD                                       # энэ хэсэг холимог дээр эхлэх сек
    pieces.append((at, cut))
    sh = T - a['on']
    timing.append(dict(seg=a['seg'], clip=[round(T, 2), round(a['off'] + sh, 2)],
                       cues=[[round(c[0] + sh, 2), round(c[1] + sh, 2)] for c in a['cues']], gain_db=round(g_db, 1)))
    print(f"seg {a['seg']:2d}: {a['file']:<44s} gain {g_db:+5.1f} dB  clip {T:7.2f}-{a['off']+sh:7.2f}")
    T = a['off'] + sh + GAP

li_end = timing[-1]['clip'][1]
delta = round(li_end - OLD_LI_END, 2)
song_at = OLD_SONG_AT + delta
total = song_at + len(song) / SR + 0.3
mix = np.zeros(int(total * SR) + 1)
for at, cut in pieces:
    i = int(round(at * SR)); mix[i:i + len(cut)] += cut
i = int(round(song_at * SR)); mix[i:i + len(song)] += song * song_gain
print(f'Li end {li_end:.2f} (old {OLD_LI_END})  delta {delta:+.2f}  song at {song_at:.2f}  total {total:.2f}s  peak {np.abs(mix).max():.3f}')

# MP3 (mono, 44.1 kHz, 96 kbps)
oc = av.open(out_p, 'w', format='mp3')
st = oc.add_stream('libmp3lame', rate=SR); st.layout = 'mono'; st.bit_rate = 96000
pcm = np.clip(mix, -1, 1).astype(np.float32)
for k in range(0, len(pcm), 1152 * 8):
    fr = av.AudioFrame.from_ndarray(pcm[None, k:k + 1152 * 8], format='fltp', layout='mono'); fr.sample_rate = SR
    for p in st.encode(fr): oc.mux(p)
for p in st.encode(None): oc.mux(p)
oc.close()
json.dump(dict(segments=timing, delta=delta, li_end=li_end, song_at=song_at, total=total),
          open(timing_p, 'w', encoding='utf8'), indent=1)
print('ok', out_p, os.path.getsize(out_p))

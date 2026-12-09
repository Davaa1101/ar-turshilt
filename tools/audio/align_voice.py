# Ли Юаний шинэ (хүний) бичлэг: догол мөр бүрийн өгүүлбэрийн хил (cues)-ийг олно.
#  1) хуучин TTS догол мөр (өгүүлбэрийн cue мэдэгдэж байгаа) <-> шинэ бичлэгийн DTW замаар хилийг таамаглана (өөр хоолой тул сул жинтэй)
#  2) үсгийн тооны харьцаагаар таамаглана (зөвхөн шалгахад)
#  3) DP: өгүүлбэр бүрийн (шинэ урт / TTS урт) харьцаа жигд, хил нь урт завсар дээр байхаар n-1 завсрыг сонгоно
# Хэвлэсэн «pauses», «ratio»-г нүдээр шалгана. Дараа нь build_tangsong.py.
# Python: ComfyUI-ийн python_embeded (av, torch, torchaudio, numpy).
#   python -I tools/audio/align_voice.py .cache/liyuan-voice <ХУУЧИН tangsong.mp3 (TTS)> lessons/tangsong.json <out.json>
#   (хуучин TTS бичлэг: git show 8766540:lessons/tangsong/tangsong.mp3 > old.mp3; tangsong.json-ийн хуучин cues-тэй хамт)
import sys, os, re, json
sys.stdout.reconfigure(encoding='utf-8')
import av, numpy as np, torch, torchaudio

SR = 16000; HOP = 0.02
def load(path, t0=None, t1=None, sr=SR):
    c = av.open(path); st = c.streams.audio[0]
    rs = av.AudioResampler(format='flt', layout='mono', rate=sr)
    out = []
    for fr in c.decode(st):
        for r in rs.resample(fr): out.append(r.to_ndarray().reshape(-1))
    for r in rs.resample(None): out.append(r.to_ndarray().reshape(-1))
    c.close()
    x = np.concatenate(out)
    if t0 is not None: x = x[int(t0 * sr):int(t1 * sr)]
    return x

def frame_db(x, win=0.01):
    n = int(SR * win); m = len(x) // n
    return 20 * np.log10(np.sqrt((x[:m*n].reshape(m, n) ** 2).mean(1) + 1e-12))

def spans(x, win=0.01, min_gap=0.12, min_on=0.06):
    db = frame_db(x, win)
    peak = np.percentile(db, 98)
    floor = np.percentile(db, 10)
    thr = max(floor + 10, peak - 32)
    on = db > thr
    S, i, m = [], 0, len(on)
    while i < m:
        if on[i]:
            j = i
            while j < m and on[j]: j += 1
            S.append([i * win, j * win]); i = j
        else: i += 1
    S = [s for s in S if s[1] - s[0] >= min_on]
    # амьсгал, хулганы товшилт: сул (оргилоосоо 22 дБ доош) эсвэл ганцаар орших маш богино хэсгийг чимээгүй гэж үзнэ
    def mx(s): return db[int(s[0] / win):int(s[1] / win)].max()
    keep = []
    for i, s in enumerate(S):
        d = s[1] - s[0]
        gl = s[0] - S[i-1][1] if i else 9; gr = S[i+1][0] - s[1] if i + 1 < len(S) else 9
        if mx(s) < peak - 22 and d < 0.4: continue
        if d < 0.15 and gl > 0.3 and gr > 0.3: continue
        keep.append(s)
    S = keep
    # бичлэг эхлүүлэх/зогсоох товшилт: эхний/сүүлийн богино хэсэг урт завсраар тусгаарлагдсан бол хасна
    while len(S) > 1 and S[0][1] - S[0][0] < 0.3 and S[1][0] - S[0][1] > 0.6: S = S[1:]
    while len(S) > 1 and S[-1][1] - S[-1][0] < 0.3 and S[-1][0] - S[-2][1] > 0.6: S = S[:-1]
    M = []
    for s in S:
        if M and s[0] - M[-1][1] < min_gap: M[-1][1] = s[1]
        else: M.append(list(s))
    return M, floor, peak

mfcc_t = torchaudio.transforms.MFCC(sample_rate=SR, n_mfcc=20, melkwargs=dict(n_fft=512, hop_length=int(SR*HOP), n_mels=40))
def feats(x):
    f = mfcc_t(torch.from_numpy(x).float()).numpy().T[:, 1:]
    return (f - f.mean(0)) / (f.std(0) + 1e-6)

def dtw_path(a, b):
    c = np.sqrt(((a[:, None, :] - b[None, :, :]) ** 2).sum(-1))
    n, m = c.shape
    D = np.full((n, m), np.inf); D[0] = np.cumsum(c[0])
    for i in range(1, n):
        A = np.minimum(D[i-1], np.concatenate([[np.inf], D[i-1][:-1]]))
        C = np.cumsum(c[i]); Cp = np.concatenate([[0], C[:-1]])
        D[i] = C + np.minimum.accumulate(A - Cp)
    i, j, P = n - 1, m - 1, [(n - 1, m - 1)]
    while i > 0 or j > 0:
        if i == 0: j -= 1
        elif j == 0: i -= 1
        else:
            k = np.argmin([D[i-1, j-1], D[i-1, j], D[i, j-1]])
            i, j = (i-1, j-1) if k == 0 else (i-1, j) if k == 1 else (i, j-1)
        P.append((i, j))
    P = np.array(P[::-1])
    return P

SENT = re.compile(r'(?<=[.!?…])\s+(?=[«"А-ЯЁӨҮA-Z0-9])')
def sentences(t): return [s.strip() for s in SENT.split(t) if s.strip()]

rec_dir, mix, lesson_path, out_path = sys.argv[1:5]
# файл -> догол мөр: (3) ба (4) нь 4-р догол мөрийн давтан бичлэг; сүүлийнх (4)-ийг авна
# online-voice-recorder.com-ийн нэрс; цаг нь дарааллаа заана. (3) нь 4-р догол мөрийн эхний оролдлого тул хасав.
FILES = ['Record (online-voice-recorder.com).mp3'] + [f'Record (online-voice-recorder.com) ({k}).mp3' for k in [1, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12]]
L = json.load(open(lesson_path, encoding='utf8'))
res = []
for k, fn in enumerate(FILES):
    seg = L['segments'][k]
    sents = sentences(seg['text']); cues = seg['cues']; c0, c1 = seg['clip']
    assert len(sents) == len(cues), (k, len(sents), len(cues))
    x = load(os.path.join(rec_dir, fn))
    S, floor, peak = spans(x)
    t_on, t_off = S[0][0], S[-1][1]
    pauses = [(S[i][1], S[i+1][0]) for i in range(len(S) - 1)]   # (эхлэх, дуусах)
    n = len(sents)
    # 2) үсгийн тоо
    # тоо уншихад урт: цифр бүрийг ~6 үсэгтэй тэнцүүлнэ
    lens = np.array([len(re.sub(r'[\s\d]', '', s)) + 6 * len(re.findall(r'\d', s)) for s in sents], float)
    est_char = t_on + (t_off - t_on) * np.cumsum(lens)[:-1] / lens.sum()
    # 1) DTW: TTS догол мөр (c0..c1) -> шинэ бичлэг (t_on..t_off)
    tts = load(mix, c0, c1)
    xh = x[int(t_on * SR):int(t_off * SR)]
    P = dtw_path(feats(tts), feats(xh))
    def map_t(t_tts):      # TTS-ийн догол мөр дотрох цаг -> шинэ бичлэгийн цаг
        fi = (t_tts - c0) / HOP
        js = P[np.abs(P[:, 0] - fi) < 0.75, 1]
        if not len(js): js = P[[np.argmin(np.abs(P[:, 0] - fi))], 1]
        return t_on + js.mean() * HOP
    est_dtw = np.array([map_t((cues[i][1] + cues[i+1][0]) / 2) for i in range(n - 1)])
    # 3) DP: n-1 завсрыг дарааллаар нь сонгоно. Уншигчийн хэмнэл догол мөр дотроо тогтвортой гэж үзэж,
    #    өгүүлбэр бүрийн (шинэ урт / TTS урт) харьцаа аль болох жигд, хил нь урт завсар дээр байхыг эрхэмлэнэ.
    #    DTW-ийн таамаглал (өөр хүний хоолой тул найдвар сул) бага жинтэй.
    tts_d = np.array([c[1] - c[0] for c in cues])
    m = len(pauses); INF = 1e9
    def run(R):
        def sc(i, a, b):
            d = b - a
            return INF if d < 0.25 else 8 * np.log(d / (R * tts_d[i])) ** 2
        def pc(i, p):
            ln = pauses[p][1] - pauses[p][0]; mid = (pauses[p][0] + pauses[p][1]) / 2
            return -1.5 * min(ln, 1.3) + 0.15 * abs(mid - est_dtw[i])
        if n == 1: return [], 0
        B = np.full((n - 1, m), INF); arg = np.zeros((n - 1, m), int)
        for p in range(m): B[0, p] = sc(0, t_on, pauses[p][0]) + pc(0, p)
        for i in range(1, n - 1):
            for p in range(m):
                best, bi = INF, -1
                for q in range(p):
                    v = B[i-1, q] + sc(i, pauses[q][1], pauses[p][0])
                    if v < best: best, bi = v, q
                B[i, p] = best + pc(i, p); arg[i, p] = bi
        fin = [B[n-2, p] + sc(n - 1, pauses[p][1], t_off) for p in range(m)]
        ch = [int(np.argmin(fin))]
        for i in range(n - 2, 0, -1): ch.append(arg[i, ch[-1]])
        return ch[::-1], min(fin)
    R = (t_off - t_on - 0.8 * (n - 1)) / tts_d.sum()
    for _ in range(3):
        choice, total = run(R)
        b = [t_on] + [x for p in choice for x in pauses[p]] + [t_off]
        R = sum(b[2*i+1] - b[2*i] for i in range(n)) / tts_d.sum()
    bounds = [pauses[p] for p in choice]
    new_cues = []
    for i in range(n):
        a = t_on if i == 0 else bounds[i-1][1]
        b = t_off if i == n - 1 else bounds[i][0]
        new_cues.append([round(a, 3), round(b, 3)])
    print(f'\n#{k} {fn}  speech {t_on:.2f}-{t_off:.2f}  floor {floor:.1f}dB peak {peak:.1f}dB  pauses {len(pauses)}')
    for i in range(n - 1):
        b = bounds[i]
        flag = '  <-- FAR' if abs((b[0]+b[1])/2 - est_dtw[i]) > 1.2 or abs((b[0]+b[1])/2 - est_char[i]) > 2.0 else ''
        print(f'   {i+1}|{i+2}: dtw {est_dtw[i]:6.2f} char {est_char[i]:6.2f} -> pause {b[0]:6.2f}-{b[1]:6.2f} ({b[1]-b[0]:.2f}s){flag}')
    tts_d = [c[1] - c[0] for c in cues]; hum_d = [c[1] - c[0] for c in new_cues]
    print('   ratio hum/tts per sentence:', ' '.join(f'{h/t:.2f}' for h, t in zip(hum_d, tts_d)))
    print('   pauses:', ' '.join(f'{p[0]:.1f}({p[1]-p[0]:.2f})' for p in pauses))
    res.append(dict(seg=k, file=fn, on=t_on, off=t_off, cues=new_cues, floor=floor, peak=peak,
                    pauses=[[round(a, 3), round(b, 3)] for a, b in pauses]))
res = json.loads(json.dumps(res, default=float))
json.dump(res, open(out_path, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print('ok', out_path)

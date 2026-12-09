# Хүний бичлэг (догол мөр бүр тусдаа файл, заримдаа 2 догол мөр нэг файлд): өгүүлбэр бүрийн хил (cues)-ийг олно.
#  - Хил нь ярианы завсар (pause) дээр байна. n-1 завсрыг DP-ээр сонгоно:
#    өгүүлбэр бүрийн (шинэ урт / жишиг урт) харьцаа жигд байх (уншигчийн хэмнэл тогтвортой), урт завсрыг илүүд үзэх.
#  - Жишиг урт: хуучин TTS бичлэгийн cue (ref_lesson-д байвал), эс бөгөөс үсгийн тоо (цифр бүр ~6 үсэг) / 15.
#  - Хуучин TTS байвал DTW (MFCC)-ээр хилийн байрлалыг сул жинтэйгээр таамаглана (өөр хоолой тул).
# Хэвлэсэн «pauses», «ratio»-г нүдээр шалгана. Дараа нь build_tangsong.py.
# Python: ComfyUI-ийн python_embeded (av, torch, torchaudio, numpy).
#   python -I tools/audio/align_voice.py <config.json> <out.json>
# config: {"rec_dir", "lesson" (шинэ бүтэцтэй tangsong.json), "ref_lesson", "ref_mp3" (хуучин TTS-тэй холимог ба түүний json),
#          "files": [{"file": "...mp3", "segs": [16, 17], "ref": [16, 17] | null}]}   segs = шинэ хичээлийн segment индекс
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
    peak = np.percentile(db, 98); floor = np.percentile(db, 10)
    on = db > max(floor + 10, peak - 32)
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
    return np.array(P[::-1])

# ---- Үгийн түвшний тааруулга: Meta MMS forced aligner (torchaudio.pipelines.MMS_FA, ~1.26 GB, torch hub кэшид) ----
# Монгол кирилл -> uroman маягийн латин. Тоо, ром тоог «*» (юуг ч шингээх) болгоно — уншлагын хэлбэр нь тодорхойгүй.
TR = {'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo', 'ж': 'zh', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k',
      'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'ө': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ү': 'u', 'ф': 'f',
      'х': 'kh', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'shch', 'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya'}
ROMAN = re.compile(r'^[IVXLC]+$')
def mms_tokens(sent):
    """[(эх үг, латин)] — тоо, ром тоо = «*»"""
    out = []
    for w in re.split(r'[\s\-–—:;,.!?…«»"()]+', sent):
        if not w: continue
        if re.search(r'\d', w) or ROMAN.match(w): out.append((w, '*')); continue
        r = ''.join(TR.get(ch, '') for ch in w.lower())
        if r: out.append((w, r))
    return out
def mms_words(sent): return [r for _, r in mms_tokens(sent)]
_MMS = None
def mms_align(x, sents):
    """өгүүлбэр бүрийн [эхлэх, дуусах, оноо] ба үг бүрийн цаг (сек)"""
    global _MMS
    if _MMS is None:
        b = torchaudio.pipelines.MMS_FA; dev = 'cuda' if torch.cuda.is_available() else 'cpu'
        _MMS = (b.get_model().to(dev).eval(), b.get_tokenizer(), b.get_aligner(), dev, b.sample_rate)
    model, tok, aligner, dev, sr = _MMS
    assert sr == SR
    W = [mms_words(s) for s in sents]; flat = [w for ws in W for w in ws]
    wav = torch.from_numpy(x).float()
    wav = (wav - wav.mean()) / (wav.std() + 1e-7)
    with torch.inference_mode():
        em, _ = model(wav[None].to(dev))
    em = em[0].float().cpu()
    spans = aligner(em, tok(flat))
    r = len(x) / sr / em.shape[0]
    wt = []
    for sp in spans:
        L_ = sum(t.end - t.start for t in sp)
        wt.append((sp[0].start * r, sp[-1].end * r, sum(t.score * (t.end - t.start) for t in sp) / max(L_, 1)))
    out, words, k = [], [], 0
    for s_, ws in zip(sents, W):
        seg = wt[k:k + len(ws)]; k += len(ws)
        # «*» чимээгүйг шингээж болох ч хил нь дараа нь ярианы завсарт наалддаг (snap) тул засагдана
        out.append([seg[0][0], seg[-1][1], float(np.mean([w[2] for w in seg])), ws[0] == '*', ws[-1] == '*'])
        words.append([(o, round(a, 3), round(b, 3), round(float(sc_), 3)) for (o, _), (a, b, sc_) in zip(mms_tokens(s_), seg)])
    return out, words   # words: өгүүлбэр бүрт [(үг, эхлэх, дуусах, оноо)] — уншаагүй үг оноо багатай, маш богино гарна

def snap(sc, pauses, t_on, t_off):
    """MMS-ийн өгүүлбэрийн хилийг ойрын ярианы завсарт наана (завсар байхгүй бол MMS-ийн цагийг авна)"""
    res = [[a, b] for a, b, *_ in sc]
    for i in range(len(res) - 1):
        e, s = res[i][1], res[i + 1][0]
        lo, hi = min(e, s) - 0.3, max(e, s) + 0.3
        # «*» (тоо)-оор эхэлсэн/төгссөн өгүүлбэрийн тэр талын цаг найдваргүй (чимээгүйг шингээдэг) тул нөгөө талаас нь хайна
        if sc[i + 1][3] and not sc[i][4]: lo, hi = e - 0.3, e + 1.2
        elif sc[i][4] and not sc[i + 1][3]: lo, hi = s - 1.2, s + 0.3
        cand = [p for p in pauses if p[1] >= lo and p[0] <= hi]
        if cand:
            p = max(cand, key=lambda p: min(p[1], hi) - max(p[0], lo) + 0.5 * (p[1] - p[0]))
            res[i][1], res[i + 1][0] = p[0], p[1]
    # эхлэл/төгсгөл: MMS ярианаас өмнө/хойно гарвал («*» чимээгүйг шингээсэн) ярианы ирмэгийг авна
    if res[0][0] < t_on + 0.6: res[0][0] = t_on
    if res[-1][1] > t_off - 0.6: res[-1][1] = t_off
    return res

SENT = re.compile(r'(?<=[.!?…])\s+(?=[«"А-ЯЁӨҮA-Z0-9])')   # js/narrator.js-ийн SENT_SPLIT-тэй ижил
def sentences(t): return [s.strip() for s in SENT.split(t) if s.strip()]
def chars(s): return len(re.sub(r'[\s\d]', '', s)) + 6 * len(re.findall(r'\d', s))

cfg = json.load(open(sys.argv[1], encoding='utf8')); out_path = sys.argv[2]
L = json.load(open(cfg['lesson'], encoding='utf8'))
R_L = json.load(open(cfg['ref_lesson'], encoding='utf8')) if cfg.get('ref_lesson') else None
res = []
for f in cfg['files']:
    sents, refd, owner = [], [], []
    for gi, si in enumerate(f['segs']):
        ss = sentences(L['segments'][si]['text']); sents += ss; owner += [gi] * len(ss)
        rc = R_L['segments'][f['ref'][gi]]['cues'] if f.get('ref') else None
        if rc: assert len(rc) == len(ss), (f['file'], si, len(rc), len(ss)); refd += [c[1] - c[0] for c in rc]
        else: refd += [chars(s) / 15 for s in ss]
    refd = np.array(refd); n = len(sents)
    x = load(os.path.join(cfg['rec_dir'], f['file']))
    S, floor, peak = spans(x)
    t_on, t_off = S[0][0], S[-1][1]
    pauses = [(S[i][1], S[i+1][0]) for i in range(len(S) - 1)]
    lens = np.array([chars(s) for s in sents], float)
    est_char = t_on + (t_off - t_on) * np.cumsum(lens)[:-1] / lens.sum()
    est_dtw, w_dtw = est_char, 0.0
    if f.get('ref'):
        rc = [c for r in f['ref'] for c in R_L['segments'][r]['cues']]
        c0, c1 = rc[0][0], rc[-1][1]
        tts = load(cfg['ref_mp3'], c0, c1)
        P = dtw_path(feats(tts), feats(x[int(t_on * SR):int(t_off * SR)]))
        def map_t(t):
            fi = (t - c0) / HOP
            js = P[np.abs(P[:, 0] - fi) < 0.75, 1]
            if not len(js): js = P[[np.argmin(np.abs(P[:, 0] - fi))], 1]
            return t_on + js.mean() * HOP
        est_dtw = np.array([map_t((rc[i][1] + rc[i+1][0]) / 2) for i in range(n - 1)]); w_dtw = 0.15
    m = len(pauses); INF = 1e9
    def run(R):
        def sc(i, a, b):
            d = b - a
            return INF if d < 0.25 else 8 * np.log(d / (R * refd[i])) ** 2
        def pc(i, p):
            ln = pauses[p][1] - pauses[p][0]; mid = (pauses[p][0] + pauses[p][1]) / 2
            return -1.5 * min(ln, 1.3) + w_dtw * abs(mid - est_dtw[i])
        if n == 1: return []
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
        return ch[::-1]
    R = (t_off - t_on - 0.8 * (n - 1)) / refd.sum()
    for _ in range(3):
        choice = run(R)
        b = [t_on] + [v for p in choice for v in pauses[p]] + [t_off]
        R = sum(b[2*i+1] - b[2*i] for i in range(n)) / refd.sum()
    bounds = [pauses[p] for p in choice]
    dp = [[round(t_on if i == 0 else bounds[i-1][1], 3), round(t_off if i == n - 1 else bounds[i][0], 3)] for i in range(n)]
    cues, sc = dp, None
    if cfg.get('mms', True):   # үгийн түвшний тааруулгыг үндсэн болгоно, DP-тэй харьцуулж хэвлэнэ
        sc, words = mms_align(x, sents)
        cues = [[round(a, 3), round(b, 3)] for a, b in snap(sc, pauses, t_on, t_off)]
    print(f"\n{f['file']} -> segs {f['segs']}  speech {t_on:.2f}-{t_off:.2f}  floor {floor:.1f}dB peak {peak:.1f}dB  R {R:.2f}")
    for i in range(n):
        diff = abs(cues[i][0] - dp[i][0]) > 0.3 or abs(cues[i][1] - dp[i][1]) > 0.3
        m_ = (f'mms {sc[i][0]:6.2f}-{sc[i][1]:6.2f} ({sc[i][2]:.2f})' + ('  <-- LOW SCORE: уншаагүй байж магадгүй' if sc[i][2] < 0.3 else '')) if sc else ''
        print(f"   s{i+1} [seg {f['segs'][owner[i]]}] {cues[i][0]:6.2f}-{cues[i][1]:6.2f}  dp {dp[i][0]:6.2f}-{dp[i][1]:6.2f} {m_}"
              f"{'  <-- DIFF' if diff else ''}  {sents[i][:34]}")
    print('   pauses:', ' '.join(f'{p[0]:.1f}({p[1]-p[0]:.2f})' for p in pauses))
    res.append(dict(file=f['file'], on=cues[0][0], off=cues[-1][1], cues=cues, owner=owner, segs=f['segs'], words=words if sc else None))
res = json.loads(json.dumps(res, default=float))
json.dump(dict(rec_dir=cfg['rec_dir'], files=res), open(out_path, 'w', encoding='utf8'), ensure_ascii=False, indent=1)
print('ok', out_path)

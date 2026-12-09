# Бичлэгт зарим үгийг уншаагүй эсэхийг шалгана: өгүүлбэрийн дууг (MMS загварын CTC магадлалаар) анхны текст ба
# сэжигтэй үгийг хассан хувилбаруудтай тулгаж харьцуулна. Хассан хувилбар илүү таарвал (NLL багасвал) тэр үг уншигдаагүй.
#   python -I tools/audio/check_skips.py <align_voice-ийн words json> <checks.json>
# checks.json: [{"seg": 10, "s": 2, "drop": ["үе"]}, {"seg": 22, "s": 2, "drop": ["хийлгэсэн"], "replace": {"хийлгэсэн": "хийсэн"}}]
import sys, os, json, re
sys.stdout.reconfigure(encoding='utf-8')
import av, numpy as np, torch, torchaudio

SR = 16000
def load(path):
    c = av.open(path); st = c.streams.audio[0]
    rs = av.AudioResampler(format='flt', layout='mono', rate=SR); out = []
    for fr in c.decode(st):
        for r in rs.resample(fr): out.append(r.to_ndarray().reshape(-1))
    for r in rs.resample(None): out.append(r.to_ndarray().reshape(-1))
    c.close(); return np.concatenate(out)
# align_voice.py-тэй ижил: кирилл -> латин, тоо = «*»
TR = {'а': 'a', 'б': 'b', 'в': 'v', 'г': 'g', 'д': 'd', 'е': 'e', 'ё': 'yo', 'ж': 'zh', 'з': 'z', 'и': 'i', 'й': 'y', 'к': 'k',
      'л': 'l', 'м': 'm', 'н': 'n', 'о': 'o', 'ө': 'o', 'п': 'p', 'р': 'r', 'с': 's', 'т': 't', 'у': 'u', 'ү': 'u', 'ф': 'f',
      'х': 'kh', 'ц': 'ts', 'ч': 'ch', 'ш': 'sh', 'щ': 'shch', 'ъ': '', 'ы': 'y', 'ь': '', 'э': 'e', 'ю': 'yu', 'я': 'ya'}
def mms_tokens(sent):
    out = []
    for w in re.split(r'[\s\-–—:;,.!?…«»"()]+', sent):
        if not w: continue
        if re.search(r'\d', w) or re.match(r'^[IVXLC]+$', w): out.append((w, '*')); continue
        r = ''.join(TR.get(ch, '') for ch in w.lower())
        if r: out.append((w, r))
    return out

b = torchaudio.pipelines.MMS_FA; dev = 'cuda' if torch.cuda.is_available() else 'cpu'
model = b.get_model().to(dev).eval(); tok = b.get_tokenizer()

def nll(x, words):
    wav = torch.from_numpy(x).float(); wav = (wav - wav.mean()) / (wav.std() + 1e-7)
    with torch.inference_mode():
        em, _ = model(wav[None].to(dev))
    lp = torch.log_softmax(em[0].float(), -1).cpu()
    ids = [i for w in tok(words) for i in w]
    return float(torch.nn.functional.ctc_loss(lp[:, None], torch.tensor([ids]), torch.tensor([lp.shape[0]]), torch.tensor([len(ids)]),
                                               blank=0, reduction='sum', zero_infinity=True))

if __name__ == '__main__':
    A = json.load(open(sys.argv[1], encoding='utf8')); checks = json.load(open(sys.argv[2], encoding='utf8'))
    for c in checks:
        f = next(f for f in A['files'] if c['seg'] in f['segs'])
        si = [i for i, o in enumerate(f['owner']) if f['segs'][o] == c['seg']][c['s']]
        a, e = f['cues'][si]
        x = load(os.path.join(A['rec_dir'], f['file']))[int(max(0, a - 0.25) * SR):int((e + 0.25) * SR)]
        toks = mms_tokens(' '.join(w[0] for w in f['words'][si]))
        base = [r for _, r in toks]
        n0 = nll(x, base)
        res = []
        variants = [[d] for d in c.get('drop', [])] + ([c['drop']] if len(c.get('drop', [])) > 1 else [])
        for v in variants:
            drop = set(' '.join(v).split())
            res.append(('-' + ' '.join(v), nll(x, [r for o, r in toks if o not in drop])))
        for o, nw in c.get('replace', {}).items():
            for alt in (nw if isinstance(nw, list) else [nw]):   # олон үгтэй орлуулга ч болно
                res.append((f'{o}→{alt}', nll(x, [t for oo, r in toks for t in ([r2 for _, r2 in mms_tokens(alt)] if oo == o else [r])])))
        sent = ' '.join(w[0] for w in f['words'][si])
        print(f"seg {c['seg']} s{c['s']}: base {n0:7.1f} | " + ' | '.join(f'{k} {v - n0:+6.1f}' for k, v in res) + f"   «{sent[:70]}»")

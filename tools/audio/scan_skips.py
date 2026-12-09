# Бүх өгүүлбэрт: 1–4 дараалсан үгийг хассан хувилбар бүрийг дуутай тулгаж (MMS CTC магадлал), анхны текстээс илүү таарвал хэвлэнэ.
# Ингэснээр бичлэгт уншаагүй үг, хэллэгийг олно. Сөрөг Δ = хассан нь илүү таарсан (уншаагүй байх магадлалтай).
#   python -I tools/audio/scan_skips.py <align_voice-ийн words json> [босго=-3]
import sys, os, json
sys.stdout.reconfigure(encoding='utf-8')
import torch, torchaudio
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from check_skips import load, mms_tokens, SR, model, tok, dev   # noqa: E402  (check_skips-ийг ажиллуулахгүйн тулд __main__ шалгана)

A = json.load(open(sys.argv[1], encoding='utf8')); TH = float(sys.argv[2]) if len(sys.argv) > 2 else -3.0
for f in A['files']:
    x_all = load(os.path.join(A['rec_dir'], f['file']))
    for si, ws in enumerate(f['words']):
        a, e = f['cues'][si]
        x = x_all[int(max(0, a - 0.25) * SR):int((e + 0.25) * SR)]
        wav = torch.from_numpy(x).float(); wav = (wav - wav.mean()) / (wav.std() + 1e-7)
        with torch.inference_mode():
            em, _ = model(wav[None].to(dev))
        lp = torch.log_softmax(em[0].float(), -1).cpu()
        toks = mms_tokens(' '.join(w[0] for w in ws)); R = [r for _, r in toks]
        def nll(words):
            ids = [i for w in tok(words) for i in w]
            return float(torch.nn.functional.ctc_loss(lp[:, None], torch.tensor([ids]), torch.tensor([lp.shape[0]]),
                                                       torch.tensor([len(ids)]), blank=0, reduction='sum', zero_infinity=True))
        n0 = nll(R); hits = []
        for L in range(1, 5):
            for i in range(0, len(R) - L + 1):
                if L == len(R): continue
                d = nll(R[:i] + R[i + L:]) - n0
                if d < TH: hits.append((d, i, L))
        hits.sort()
        seg = f['segs'][f['owner'][si]]
        for d, i, L in hits[:3]:
            print(f"seg {seg} s{si}: -«{' '.join(o for o, _ in toks[i:i + L])}» Δ {d:+.1f}   | {' '.join(o for o, _ in toks)[:110]}")

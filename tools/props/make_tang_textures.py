# Тан улсын үзмэрийн (tools/blender/make_tang_props.py) текстур: Кайюань тунбао зоосны нүүр/ар (бодит зоосны
# зураг, Gary Lee Todd, CC0), гурван өнгийн (саньцай) паалан, Алмазан судрын эхлэл (British Library, PD).
#   D:/ComfyUI/ComfyUI_windows_portable/python_embeded/python.exe -I tools/props/make_tang_textures.py  ->  .cache/props/*
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
OUT = os.path.join(ROOT, ".cache", "props")
EV = os.path.join(ROOT, "media", "evidence")
os.makedirs(OUT, exist_ok=True)


def smooth_noise(w, h, cols, rows, seed, blur=0):
    # бага давтамжтай чимээ (0..1); cols/rows = торын нүд — rows < cols бол босоо сунасан толбо
    rng = np.random.default_rng(seed)
    img = Image.fromarray((rng.random((rows, cols)) * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC)
    if blur: img = img.filter(ImageFilter.GaussianBlur(blur))
    return np.asarray(img, np.float32) / 255


# ---------- Кайюань тунбао: зүүн тал = нүүр (開元通寶), баруун тал = ар. Зураг дээрх төв, радиус (px) ----------
def kaiyuan(S=512):
    src = Image.open(os.path.join(EV, "kaiyuan.jpg")).convert("RGB")
    out = Image.new("RGB", (2 * S, S), (120, 92, 58))
    for i, (cx, cy, r) in enumerate([(252, 272, 221), (765, 270, 224)]):
        crop = src.crop((cx - r, cy - r, cx + r, cy + r)).resize((S, S), Image.LANCZOS)
        # тойргоос гадна (даавуу) хүрэл өнгөөр (UV хүрэхгүй ч шүүлтүүрээр нэвчихээс сэргийлнэ)
        m = Image.new("L", (S, S), 0); ImageDraw.Draw(m).ellipse((2, 2, S - 3, S - 3), fill=255)
        bg = Image.new("RGB", (S, S), (128, 98, 62)); bg.paste(crop, (0, 0), m)
        out.paste(bg, (i * S, 0))
    out.save(os.path.join(OUT, "kaiyuan_coin.png"))


# ---------- Гурван өнгийн паалан: u = тойрог, v = өндөр (доод тал = шавар, паалан урсаж дуслана) ----------
def sancai(W=1024, H=512):
    amber = np.array([186, 112, 34], np.float32); dark = np.array([128, 66, 18], np.float32)
    green = np.array([62, 118, 56], np.float32); cream = np.array([236, 224, 184], np.float32)
    clay = np.array([216, 190, 148], np.float32)
    v = (H - 1 - np.arange(H, dtype=np.float32))[:, None] / (H - 1)   # 1 = дээд
    u = np.arange(W, dtype=np.float32)[None, :] / W
    # өнгөний бүс: босоо сунасан толбо (давтагдах тул u-гийн 2 захыг холбоно)
    def wrapn(cols, rows, seed, blur):
        n = smooth_noise(W + 128, H, cols + 8, rows, seed, blur)[:, 64:64 + W]
        return n
    g = wrapn(30, 3, 7, 3); c = wrapn(46, 4, 11, 2); a = wrapn(70, 6, 3, 1)
    col = amber[None, None] * (0.88 + 0.24 * a[..., None])
    dm = np.clip((wrapn(80, 5, 17, 1) - 0.62) * 5, 0, 1)   # бараан шаргал урсгал
    col = col * (1 - 0.7 * dm[..., None]) + dark * 0.7 * dm[..., None]
    gm = np.clip((g - 0.6) * 7, 0, 1); cm = np.clip((c - 0.66) * 8, 0, 1)
    # саньцайн «толбот» цагаан цэгүүд (эгнээгээр, бага зэрэг санамсаргүй), доошоо урсана
    rng = np.random.default_rng(618)
    spots = Image.new("L", (W, H), 0); d = ImageDraw.Draw(spots)
    for row in range(4):
        y = H * (0.14 + row * 0.12)
        for k in range(18):
            if rng.random() < 0.35: continue
            x = (k + 0.5 * (row % 2)) * W / 18 + rng.normal(0, 10); rr = rng.uniform(4, 7)
            for dx in (-W, 0, W): d.ellipse((x + dx - rr, y - rr, x + dx + rr, y + rr * 1.3), fill=220)
    sm = np.asarray(spots.filter(ImageFilter.GaussianBlur(1.5)), np.float32) / 255
    # урсгал: дээрээс доош багана бүр өөр уртаар дуслана
    decay = 0.94 + 0.05 * smooth_noise(W, 1, 90, 2, 5)[0] ** 2
    def run(m):
        m = m.copy()
        for r in range(1, H): m[r] = np.maximum(m[r], m[r - 1] * decay)
        return m
    gm, cm, sm = run(gm), run(cm), run(sm * 0.95)
    col = col * (1 - gm[..., None]) + green * gm[..., None]
    col = col * (1 - cm[..., None]) + cream * cm[..., None]
    col = col * (1 - sm[..., None]) + cream * sm[..., None]
    # паалангийн доод зах: v ≈ 0.30 орчим, зарим багана доошоо дуслана; захдаа паалан зузаан (бараан)
    edge = 0.31 + 0.03 * (smooth_noise(W, 1, 24, 2, 9)[0] - 0.5)
    drip = smooth_noise(W, 1, 140, 2, 13)[0]; edge = edge - np.where(drip > 0.72, (drip - 0.72) * 0.55, 0)
    t = (v - edge[None, :]) / 0.012
    glaze = np.clip(t, 0, 1)[..., None]
    pool = np.exp(-np.clip(t - 1, 0, None) / 2.0)[..., None] * (t > 0)[..., None]
    col = col * (1 - 0.35 * pool) + dark * 0.35 * pool
    speck = 0.94 + 0.12 * smooth_noise(W, H, 300, 150, 21)[..., None]
    col = col * glaze + clay * speck * (1 - glaze)
    # нарийн цуурал (crackle) — маш сул
    cr = smooth_noise(W, H, 90, 45, 33)
    col = col * (1 - 0.05 * (np.abs(cr - 0.5) < 0.01)[..., None])
    Image.fromarray(np.clip(col, 0, 255).astype(np.uint8)).save(os.path.join(OUT, "sancai.png"))


# ---------- Алмазан судар: баруун захын цагаан туузыг тайрна ----------
def diamond():
    im = Image.open(os.path.join(EV, "diamond.jpg")).convert("RGB")
    im = ImageOps.autocontrast(im.crop((0, 0, 994, im.height)), cutoff=1)   # холоос уншигдахуйц
    im.save(os.path.join(OUT, "diamond.jpg"), quality=92)


for f in (kaiyuan, sancai, diamond): f()
print("ok", sorted(os.listdir(OUT)))

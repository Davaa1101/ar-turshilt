# Гурван өнгийн (саньцай) таглаатай ваарыг бодит зургаас бүтээх 1-р алхам: зургаас ваарны хэлбэр (профиль) ба
# гадаргуугийн текстурыг гаргана. Ваар эргэлтийн тэгш хэмтэй тул TRELLIS хэрэггүй: зургийн дүрсний захаас r(y)-г
# хэмжиж (гараар, 1736 өргөнтэй харагдацын координатаар), урд талын зургийг цилиндрээр «задалж» (unwrap), судлын
# үеэр нь давтан бүтэн тойргийг бүтээнэ. 2-р алхам нь tools/blender/make_sancai_jar.py (тор, таг, доторх будаа).
#   Зураг: Honolulu Museum of Art, accession 3009, «Chinese covered jar, Tang dynasty, earthenware with sancai glaze»,
#   Hiart, CC0 (Wikimedia Commons) → .cache/sancai-ref/jar.jpg
#   python -I tools/props/make_sancai_photo.py [--debug]
# Гаралт (.cache/props/): sancai_profile.json, sancai_body.jpg, sancai_lid.jpg (+ --debug үед sancai_debug*.jpg)
import json, math, os, sys
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC = os.path.join(ROOT, ".cache", "sancai-ref", "jar.jpg")
OUT = os.path.join(ROOT, ".cache", "props")
DEBUG = "--debug" in sys.argv
os.makedirs(OUT, exist_ok=True)

im = Image.open(SRC).convert("RGB")
W, H = im.size
S = W / 1736   # харагдацын нэгж → эх пиксел
A = np.asarray(im).astype(np.float32) / 255.0

# (y, зүүн x, баруун x) — харагдацын нэгжээр, зураг дээр торлож хэмжсэн
LID = [(46, 828, 828), (52, 795, 862), (62, 768, 888), (80, 738, 918), (100, 728, 929), (130, 735, 920),
       (160, 755, 902), (184, 760, 898), (190, 690, 990), (196, 620, 1060), (213, 549, 1138), (231, 509, 1177),
       (250, 482, 1205), (300, 436, 1260), (351, 407, 1287), (389, 373, 1306), (413, 349, 1316), (437, 363, 1306),
       (447, 380, 1290)]
BODY = [(452, 387, 1339), (480, 391, 1342), (498, 415, 1327), (547, 421, 1323), (595, 421, 1327),
        (598, 340, 1390), (605, 265, 1465), (625, 205, 1525), (660, 170, 1560), (706, 156, 1574), (802, 78, 1627),
        (906, 49, 1653), (1001, 38, 1661), (1105, 43, 1658), (1210, 57, 1639), (1305, 78, 1614), (1401, 113, 1583),
        (1505, 165, 1540), (1609, 234, 1479), (1704, 304, 1418), (1800, 365, 1366), (1904, 425, 1320),
        (2000, 445, 1310), (2050, 456, 1305), (2066, 458, 1302)]
YMAX = 2080   # суурийн урд ирмэг (доош нь дэвсгэр)
ELEV = 0.045   # камер бага зэрэг дээрээс (тагны ирмэгийн эллипсээс): урд цэг r·ELEV-ээр доош харагдана


def table(rows):
    rows = np.array(rows, dtype=np.float64)
    return rows[:, 0], (rows[:, 1] + rows[:, 2]) / 2, (rows[:, 2] - rows[:, 1]) / 2


def sample(img, x, y):
    """Хоёр шугаман интерполяцтай дээж (x, y = эх пиксел, ижил хэлбэртэй массив)."""
    x = np.clip(x, 0, img.shape[1] - 1.001); y = np.clip(y, 0, img.shape[0] - 1.001)
    x0, y0 = np.floor(x).astype(int), np.floor(y).astype(int); fx, fy = (x - x0)[..., None], (y - y0)[..., None]
    a, b, c, d = img[y0, x0], img[y0, x0 + 1], img[y0 + 1, x0], img[y0 + 1, x0 + 1]
    return (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy


def unwrap(rows, y0, y1, TW, TH, phis):
    """phis: текстурын багана бүрт зургийн өнцөг (радиан, 0 = урд төв). Мөр бүр = y0..y1 (шугаман)."""
    ys, cs, rs = table(rows)
    yy = np.linspace(y0, y1, TH)
    if y0 > 300:   # их бие: мөрний дээд хэсэг (596–618) зурган дээр хүзүүний сүүдэртэй → доорх судлыг дээш үргэлжлүүлнэ
        yy = np.where((yy > 596) & (yy < 618), 618, yy)
    c = np.interp(yy, ys, cs)[:, None]; r = np.interp(yy, ys, rs)[:, None]
    ph = np.asarray(phis)[None, :]
    x = (c + r * np.sin(ph)) * S
    y = np.minimum(yy[:, None] + r * np.cos(ph) * ELEV, YMAX) * S
    return sample(A, x, y)


def period(rows, y0, y1, lo, hi):
    """Судлын үе (радиан): урд талын туузыг өнцгөөр задалж, өнгөний автокорреляцын оргилыг олно."""
    n = 720; ph = np.linspace(-1.15, 1.15, n)
    band = unwrap(rows, y0, y1, n, 40, ph).mean(0)          # (n, 3)
    band = band - band.mean(0)
    step = ph[1] - ph[0]; best, bv = None, -1e9
    for lag in range(int(lo / step), int(hi / step)):
        v = (band[:-lag] * band[lag:]).sum() / (n - lag)
        if v > bv: bv, best = v, lag
    return best * step


def tile(rows, y0, y1, TW, TH, P, count, fade=0.18):
    """Бүтэн тойрог = count хэсэг; хэсэг бүр урд талын 2 үеийг (P) авч 360/count градуст шахна. Заагийг зөөлөн уусгана."""
    span = 2 * P                                             # нэг хэсэгт орох зургийн өнцөг
    u = (np.arange(TW) + 0.5) / TW * count                   # 0..count
    f = u - np.floor(u)                                      # хэсэг доторх байрлал 0..1
    phA = (f - 0.5) * span                                   # урд талын хэсэг (−P..P)
    imgA = unwrap(rows, y0, y1, TW, TH, phA)
    # заагийн орчимд (f < fade эсвэл f > 1 - fade) нэг үеээр шилжсэн дээжтэй уусгана (үе P тул хээ давхцана)
    w = np.clip(np.minimum(f, 1 - f) / fade, 0, 1)            # 0 = зааг, 1 = гол
    alt = np.where(f < 0.5, phA + P, phA - P)                # нэг үеэр шилжүүлсэн (урд тал руу ойртоно)
    imgB = unwrap(rows, y0, y1, TW, TH, alt)
    w = (w * w * (3 - 2 * w))[None, :, None]
    return imgA * w + imgB * (1 - w)


def save(arr, name):
    Image.fromarray(np.clip(arr * 255, 0, 255).astype(np.uint8)).save(os.path.join(OUT, name), quality=92)


# Их бие: нүүрэн дээрх судлын үе (ногоон хавтас + шар, хөх зураас)
Pb = period(BODY, 820, 1300, 0.55, 1.2)
# Таг: урд талдаа цэцэгтэй ногоон хавтас, хажуудаа цацрагийн судал — нэг хэсэг = урд талын ±60° (3 хэсэг)
Pl = math.radians(60)
print("period body %.1f° lid %.1f°" % (math.degrees(Pb), math.degrees(Pl)))
nb = max(3, round(math.tau / (2 * Pb)))   # хэсгийн тоо (хэсэг бүр 2 үе)
nl = 3
print("tiles body", nb, "(%.1f stripes)" % (2 * nb), "lid", nl)
TOPB, BOTB, TOPL, BOTL = BODY[0][0], BODY[-1][0], LID[0][0], LID[-1][0]
body = tile(BODY, TOPB, BOTB, 2048, 1024, Pb, nb)
lid = tile(LID, TOPL, BOTL, 1024, 256, Pl, nl)
save(body, "sancai_body.jpg"); save(lid, "sancai_lid.jpg")

ys, cs, rs = table(BODY); yl, cl, rl = table(LID)
prof = {"source": "Honolulu Museum of Art 3009 (Hiart, CC0)", "units": "photo px (1736 wide view)",
        "body": [[float(y), float(r)] for y, r in zip(ys, rs)], "lid": [[float(y), float(r)] for y, r in zip(yl, rl)],
        "body_v": [TOPB, BOTB], "lid_v": [TOPL, BOTL]}
json.dump(prof, open(os.path.join(OUT, "sancai_profile.json"), "w"), indent=1)
print("wrote profile + textures")

if DEBUG:
    d = im.copy(); dr = ImageDraw.Draw(d)
    for rows, col in ((LID, (255, 0, 0)), (BODY, (0, 80, 255))):
        for y, l, r in rows:
            for x in (l, r): dr.ellipse((x * S - 7, y * S - 7, x * S + 7, y * S + 7), outline=col, width=4)
        pts = [(l * S, y * S) for y, l, r in rows]; dr.line(pts, fill=col, width=3)
        pts = [(r * S, y * S) for y, l, r in rows]; dr.line(pts, fill=col, width=3)
    d.resize((W // 3, H // 3)).save(os.path.join(OUT, "sancai_debug.jpg"), quality=88)
    print("debug written")


# ---------- Будааны дэвсгэрийн текстур (ваарны амсрын дотор, хавтгай UV: 1024 px = амсрын диаметр ~14 см) ----------
def rice_texture(N=1024, count=4200, seed=868):
    rng = np.random.default_rng(seed)
    SS = 2; M = N * SS
    base = Image.new("RGB", (M, M), (176, 164, 140))
    shadow = Image.new("L", (M, M), 0); sd = ImageDraw.Draw(shadow)
    sprites = []
    for k in range(6):   # будааны ширхэг: зууван, дээд тал нь гэрэлтэй, ирмэгтээ бараан
        w, h = 52 * SS, 19 * SS
        yy, xx = np.mgrid[0:h, 0:w]
        u, v = (xx - w / 2 + 0.5) / (w / 2), (yy - h / 2 + 0.5) / (h / 2)
        d = u * u + v * v; a = np.clip((1 - d) * 6, 0, 1)
        shade = 0.82 + 0.18 * np.clip(1 - d, 0, 1) ** 0.5 - 0.08 * v
        tint = np.array([246, 241, 226]) * (0.96 + 0.04 * k / 5)
        rgb = np.clip(tint[None, None, :] * shade[..., None], 0, 255)
        sprites.append(Image.fromarray(np.dstack([rgb, a * 255]).astype(np.uint8), "RGBA"))
    pos = rng.random((count, 2)) * M; ang = rng.random(count) * 360; sc = rng.uniform(0.85, 1.12, count); kk = rng.integers(0, 6, count)
    for (x, y), a, s in zip(pos, ang, sc):   # ширхэг бүрийн сүүдэр
        r = 24 * SS * s; dx, dy = math.cos(math.radians(a)) * r, -math.sin(math.radians(a)) * r
        sd.line((x - dx + 4, y - dy + 5, x + dx + 4, y + dy + 5), fill=150, width=int(17 * SS * s))
    shadow = shadow.filter(ImageFilter.GaussianBlur(5 * SS))
    base = Image.composite(Image.new("RGB", (M, M), (112, 100, 82)), base, shadow)
    for (x, y), a, s, k in zip(pos, ang, sc, kk):
        sp = sprites[k].resize((int(sprites[k].width * s), int(sprites[k].height * s))).rotate(a, expand=True, resample=Image.BICUBIC)
        base.paste(sp, (int(x - sp.width / 2), int(y - sp.height / 2)), sp)
    base.resize((N, N), Image.LANCZOS).save(os.path.join(OUT, "rice_bed.jpg"), quality=90)
    print("rice texture written")


rice_texture()

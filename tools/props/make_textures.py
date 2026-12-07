# Сүн улсын нээлтүүдийн (tools/blender/make_props.py) текстурыг зурна: луужингийн хүрэл хавтан, хөдөлгөөнт үсгийн
# хэвний толгой (толин дүрс), цаасан мөнгө (жяоз). PIL + numpy хэрэгтэй (ж: ComfyUI-ийн python_embeded):
#   python tools/props/make_textures.py  ->  .cache/props/*.png
import math, os, random
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

OUT = os.path.join(os.path.dirname(__file__), "..", "..", ".cache", "props")
os.makedirs(OUT, exist_ok=True)
SONG = "C:/Windows/Fonts/simsun.ttc"   # SimSun: уламжлалт ханз багтсан
random.seed(1088)


def font(px):
    return ImageFont.truetype(SONG, px, index=0)


def noise(w, h, scale, amp, seed):
    # бүдүүн толбот чимээ (patina, хуучин цаас)
    rng = np.random.default_rng(seed)
    small = rng.random((max(2, h // scale), max(2, w // scale)))
    img = Image.fromarray((small * 255).astype(np.uint8)).resize((w, h), Image.BICUBIC).filter(ImageFilter.GaussianBlur(scale / 3))
    return (np.asarray(img, np.float32) / 255 - 0.5) * amp


def char_center(d, xy, ch, f, fill):
    l, t, r, b = d.textbbox((0, 0), ch, font=f)
    d.text((xy[0] - (l + r) / 2, xy[1] - (t + b) / 2), ch, font=f, fill=fill)


# ---------- 1. Луужин (司南): дөрвөлжин хүрэл "газрын хавтан", голд нь дугуй "тэнгэрийн хавтан" ----------
def compass(S=1024):
    base = np.zeros((S, S, 3), np.float32) + np.array([178, 132, 74], np.float32)        # хүрэл
    pat = noise(S, S, 48, 45, 1)[..., None] * np.array([0.6, 1.0, 0.9]) + noise(S, S, 9, 18, 2)[..., None]
    green = np.clip(noise(S, S, 80, 1.6, 3), 0, None)[..., None] * np.array([-40, 25, 20])   # хөх ногоон зэв
    img = Image.fromarray(np.clip(base + pat + green, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img)
    c = S / 2
    ink = (34, 20, 8)
    d.rectangle([18, 18, S - 18, S - 18], outline=ink, width=6)
    d.rectangle([44, 44, S - 44, S - 44], outline=ink, width=3)
    for r in (470, 400, 300, 215):
        d.ellipse([c - r, c - r, c + r, c + r], outline=ink, width=4 if r != 215 else 6)
    # 24 зүг (壬子癸 ... 乾亥): 午 (өмнөд) доор, 子 (умард) дээр
    dirs = "子癸丑艮寅甲卯乙辰巽巳丙午丁未坤申庚酉辛戌乾亥壬"
    f = font(62)
    for i, ch in enumerate(dirs):
        a = math.radians(-90 + i * 15)   # 子 дээд талд, цагийн зүүний дагуу
        char_center(d, (c + math.cos(a) * 350, c + math.sin(a) * 350), ch, f, ink)
        a2 = math.radians(-90 + i * 15 + 7.5)
        d.line([c + math.cos(a2) * 300, c + math.sin(a2) * 300, c + math.cos(a2) * 400, c + math.sin(a2) * 400], fill=ink, width=3)
    # найман тэмдэг (☰ ☷ ...): гурван зураас, тасархай нь шар
    tri = ["111", "110", "101", "100", "011", "010", "001", "000"]
    for i, t in enumerate(tri):
        a = math.radians(-90 + i * 45)
        cx, cy = c + math.cos(a) * 258, c + math.sin(a) * 258
        rot = a + math.pi / 2
        for k, bit in enumerate(t):
            off = (k - 1) * 18
            ox, oy = cx + math.cos(a) * off, cy + math.sin(a) * off
            ux, uy = math.cos(rot) * 34, math.sin(rot) * 34
            if bit == "1":
                d.line([ox - ux, oy - uy, ox + ux, oy + uy], fill=ink, width=9)
            else:
                for s in (-1, 1):
                    d.line([ox + s * ux * 0.18, oy + s * uy * 0.18, ox + s * ux, oy + s * uy], fill=ink, width=9)
    # булангууд: 東 西 南 北 биш, хуучны хавтан шиг дөрвөн мөхлөг хээ
    for sx in (1, -1):
        for sy in (1, -1):
            x, y = c + sx * 440, c + sy * 440
            d.ellipse([x - 22, y - 22, x + 22, y + 22], outline=ink, width=4)
            d.ellipse([x - 8, y - 8, x + 8, y + 8], fill=ink)
    # голын тэнгэрийн хавтан: өнгөлсөн
    arr = np.asarray(img, np.float32)
    yy, xx = np.mgrid[0:S, 0:S]
    rr = np.hypot(xx - c, yy - c)
    shine = np.clip(1 - rr / 205, 0, 1)[..., None]
    arr = np.where((rr < 205)[..., None], arr * 0.55 + np.array([205, 160, 92]) * 0.45 + shine * 25, arr)
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(os.path.join(OUT, "compass_plate.png"))


# ---------- 2. Хөдөлгөөнт үсэг (活字): Шэн Куогийн «Мөнгөн гол»-д Би Шэнийн тухай бичсэн өгүүлбэр, толин дүрсээр ----------
TYPE_TEXT = ("慶曆中有布衣畢昇又為活板其法用膠泥刻字薄如錢唇每字為一印火燒令堅先設一鐵板其上以松脂臘和紙灰之類冒之欲印則以一鐵範置鐵板上乃密布字印")
COLS, ROWS = 10, 7


def type_atlas(cell=128):
    W, H = COLS * cell, ROWS * cell
    img = Image.new("RGB", (W, H))
    d = ImageDraw.Draw(img)
    f = font(int(cell * 0.78))
    clay = noise(W, H, 6, 40, 5)
    for i in range(COLS * ROWS):
        ch = TYPE_TEXT[i % len(TYPE_TEXT)]
        x0, y0 = (i % COLS) * cell, (i // COLS) * cell
        tone = random.uniform(-12, 12)
        d.rectangle([x0, y0, x0 + cell - 1, y0 + cell - 1], fill=(int(176 + tone), int(140 + tone), int(98 + tone)))
        g = Image.new("L", (cell, cell), 0)
        char_center(ImageDraw.Draw(g), (cell / 2, cell / 2), ch, f, 255)
        g = g.transpose(Image.FLIP_LEFT_RIGHT)                       # хэвэнд толин дүрсээр
        inked = Image.new("RGB", (cell, cell), (30, 24, 20))
        img.paste(inked, (x0, y0), g)
    arr = np.asarray(img, np.float32) + clay[..., None]
    Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8)).save(os.path.join(OUT, "type_atlas.png"))


# ---------- 3. Цаасан мөнгө (交子): дээр нь 10 зоос, гол хэсэгт Хойд Сүн улсын хэвлэлийн хавтангийн бичээс, доор нь агуулах ----------
def jiaozi(W=600, H=1000):
    paper = np.zeros((H, W, 3), np.float32) + np.array([214, 196, 160], np.float32)
    paper += noise(W, H, 40, 30, 7)[..., None] + noise(W, H, 4, 12, 8)[..., None]
    img = Image.fromarray(np.clip(paper, 0, 255).astype(np.uint8))
    d = ImageDraw.Draw(img)
    ink = (36, 32, 40)
    d.rectangle([22, 22, W - 22, H - 22], outline=ink, width=10)
    d.rectangle([44, 44, W - 44, H - 44], outline=ink, width=3)
    # хүрээний хээ (үүл маягийн давтамж)
    for x in range(60, W - 50, 34):
        for y in (33, H - 33):
            d.arc([x - 12, y - 9, x + 12, y + 9], 180 if y < H / 2 else 0, 360 if y < H / 2 else 180, fill=ink, width=3)
    for y in range(60, H - 50, 34):
        for x in (33, W - 33):
            d.arc([x - 9, y - 12, x + 9, y + 12], 90 if x < W / 2 else 270, 270 if x < W / 2 else 450, fill=ink, width=3)
    # дээд хэсэг: 10 зоос (дөрвөлжин нүхтэй)
    for i in range(10):
        cx = 75 + i * (W - 150) / 9
        for cy in (98,):
            d.ellipse([cx - 21, cy - 21, cx + 21, cy + 21], outline=ink, width=4)
            d.rectangle([cx - 7, cy - 7, cx + 7, cy + 7], outline=ink, width=3)
    # гарчиг
    d.rectangle([190, 135, W - 190, 215], outline=ink, width=4)
    f = font(64)
    char_center(d, (W / 2 - 42, 176), "交", f, ink)
    char_center(d, (W / 2 + 42, 176), "子", f, ink)
    # бичээс (босоо, баруунаас зүүн): 除四川外許於諸路州縣公私從便主管並同見錢七百七十陌流轉行使
    text = "除四川外許於諸路州縣公私從便主管並同見錢七百七十陌流轉行使"
    f2 = font(40)
    cols = [text[i:i + 6] for i in range(0, len(text), 6)]
    x = W - 112
    for col in cols:
        for j, ch in enumerate(col):
            char_center(d, (x, 270 + j * 48), ch, f2, ink)
        x -= 62
    d.line([60, 245, W - 60, 245], fill=ink, width=3)
    d.line([60, 560, W - 60, 560], fill=ink, width=3)
    # доод хэсэг: агуулах (千斯倉), хүмүүс тээш зөөнө
    gx = W / 2
    d.polygon([(gx - 170, 700), (gx, 620), (gx + 170, 700)], outline=ink, width=4)
    d.line([gx - 190, 700, gx + 190, 700], fill=ink, width=5)
    d.rectangle([gx - 140, 700, gx + 140, 820], outline=ink, width=4)
    d.rectangle([gx - 35, 735, gx + 35, 820], outline=ink, width=3)
    for k in range(-120, 121, 24):
        d.line([gx + k, 704, gx + k * 0.95, 690 - (120 - abs(k)) * 0.55], fill=ink, width=2)
    f3 = font(30)
    for j, ch in enumerate("千斯倉"):
        char_center(d, (gx - 100 + j * 100, 590), ch, f3, ink)
    for sx in (-1, 1):   # тээш үүрсэн хүмүүс
        bx = gx + sx * 205
        d.ellipse([bx - 12, 735, bx + 12, 759], outline=ink, width=3)
        d.line([bx, 759, bx, 815], fill=ink, width=4)
        d.line([bx, 815, bx - 15, 860], fill=ink, width=4); d.line([bx, 815, bx + 15, 860], fill=ink, width=4)
        d.line([bx, 775, bx - sx * 25, 795], fill=ink, width=4)
        d.rectangle([bx + sx * 8 - 18, 762, bx + sx * 8 + 18, 800], outline=ink, width=3)
    d.line([60, 880, W - 60, 880], fill=ink, width=3)
    f4 = font(34)
    for j, ch in enumerate("益州交子務"):
        char_center(d, (W / 2 - 160 + j * 80, 925), ch, f4, ink)
    # улаан тамга (2 ширхэг), хэвлэлийн хар бэх бага зэрэг бүдгэрсэн
    arr = np.asarray(img, np.float32)
    arr = arr * (0.92 + 0.08 * np.clip(noise(W, H, 20, 2.0, 9), -1, 1)[..., None])
    img = Image.fromarray(np.clip(arr, 0, 255).astype(np.uint8))
    for (sx, sy, s) in ((150, 470, 120), (W - 160, 640, 104)):
        seal = Image.new("RGBA", (s, s), (0, 0, 0, 0))
        sd = ImageDraw.Draw(seal)
        sd.rectangle([4, 4, s - 5, s - 5], outline=(178, 34, 30, 210), width=8)
        fs = font(int(s * 0.36))
        for j, ch in enumerate("官印交子"):
            char_center(sd, (s * (0.72 if j < 2 else 0.28), s * (0.3 if j % 2 == 0 else 0.7)), ch, fs, (178, 34, 30, 200))
        seal = seal.rotate(random.uniform(-6, 6), resample=Image.BICUBIC)
        img.paste(seal, (int(sx - s / 2), int(sy - s / 2)), seal)
    img.save(os.path.join(OUT, "jiaozi.png"))


compass(); type_atlas(); jiaozi()
print("textures ->", os.path.abspath(OUT))

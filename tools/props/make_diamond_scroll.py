# Алмазан судрын урт ороомгийн текстур (js/exhibits.js: судар дээр товшиход тайзны дээгүүр задарна).
# Баруун захад жинхэнэ эхлэлийн зураг (British Library, PD; make_tang_textures.py-ийн .cache/props/diamond.jpg),
# зүүн тийш судрын эхний хэсгийн бичвэр (Кумаражива, V зуун) босоо баганаар, хамгийн зүүн захад 868 оны бичээс (colophon).
#   D:/ComfyUI/ComfyUI_windows_portable/python_embeded/python.exe -I tools/props/make_diamond_scroll.py  ->  media/props/diamond_scroll.jpg
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
SRC = os.path.join(ROOT, ".cache", "props", "diamond.jpg")
OUT = os.path.join(ROOT, "media", "props", "diamond_scroll.jpg")
FONT = "C:/Windows/Fonts/simsun.ttc"
H = 512
PER, CH, COL, TOP = 14, 31, 42, 40

TEXT = (
    "爾時世尊食時著衣持鉢入舍衛大城乞食於其城中次第乞已還至本處飯食訖收衣鉢洗足已敷座而坐"
    "時長老須菩提在大眾中即從座起偏袒右肩右膝著地合掌恭敬而白佛言希有世尊如來善護念諸菩薩善付囑諸菩薩"
    "世尊善男子善女人發阿耨多羅三藐三菩提心應云何住云何降伏其心佛言善哉善哉須菩提如汝所說"
    "如來善護念諸菩薩善付囑諸菩薩汝今諦聽當為汝說善男子善女人發阿耨多羅三藐三菩提心應如是住如是降伏其心"
    "唯然世尊願樂欲聞佛告須菩提諸菩薩摩訶薩應如是降伏其心所有一切眾生之類若卵生若胎生若濕生若化生"
    "若有色若無色若有想若無想若非有想非無想我皆令入無餘涅槃而滅度之如是滅度無量無數無邊眾生實無眾生得滅度者"
    "何以故須菩提若菩薩有我相人相眾生相壽者相即非菩薩復次須菩提菩薩於法應無所住行於布施所謂不住色布施"
    "不住聲香味觸法布施須菩提菩薩應如是布施不住於相何以故若菩薩不住相布施其福德不可思量"
    "須菩提於意云何東方虛空可思量不不也世尊須菩提南西北方四維上下虛空可思量不不也世尊"
    "須菩提菩薩無住相布施福德亦復如是不可思量須菩提菩薩但應如所教住須菩提於意云何可以身相見如來不"
    "不也世尊不可以身相得見如來何以故如來所說身相即非身相佛告須菩提凡所有相皆是虛妄若見諸相非相則見如來"
)
COLOPHON = "咸通九年四月十五日王玠為二親敬造普施"   # 868 оны 5-р сарын 11: Ван Жие эцэг эхийнхээ төлөө хэвлүүлж, үнэгүй түгээв

rng = np.random.default_rng(868)
front = Image.open(SRC).convert("RGB")
front = front.resize((round(front.width * H / front.height), H), Image.LANCZOS)
W = front.width + 30 + -(-len(TEXT) // PER) * COL + 2 * COL + 2 * COL + 90   # бичвэрт яг багтах урт

# цаас: эхлэлийн зургийн цайвар хэсгийн өнгө + бага зэрэг толбо, судал
arr = np.asarray(front, np.float32)
paper = np.median(arr[arr.mean(axis=2) > 150], axis=0)
noise = np.asarray(Image.fromarray((rng.random((H // 8, W // 8)) * 255).astype(np.uint8)).resize((W, H), Image.BICUBIC), np.float32) / 255
fine = rng.normal(0, 1, (H, W)).astype(np.float32)
base = (paper + np.array([6, 3, -4]))[None, None, :] * (0.96 + 0.05 * noise[..., None]) + 3 * fine[..., None]
img = Image.fromarray(np.clip(base, 0, 255).astype(np.uint8))

# бичвэр: баруунаас зүүн тийш багана, багана бүрт дээрээс доош
font = ImageFont.truetype(FONT, 30)
ink = Image.new("L", (W, H), 0)
d = ImageDraw.Draw(ink)
x = W - front.width - 30
chars = list(TEXT)
for i in range(0, len(chars), PER):
    for j, c in enumerate(chars[i:i + PER]):
        cell = Image.new("L", (40, 40), 0)
        ImageDraw.Draw(cell).text((5, 3), c, font=font, fill=int(200 + rng.random() * 55))
        cell = cell.rotate(rng.normal(0, 1.2), resample=Image.BICUBIC)
        ink.paste(cell, (int(x - 34 + rng.normal(0, 0.8)), TOP + j * CH), cell)
    x -= COL
x -= COL * 2   # хоосон зай, дараа нь он тооллын бичээс
for j, c in enumerate(COLOPHON):
    col, row = divmod(j, PER + 4)
    ImageDraw.Draw(ink).text((x - 34 - col * COL, 24 + row * 25), c, font=ImageFont.truetype(FONT, 24), fill=235)
ink = ink.filter(ImageFilter.GaussianBlur(0.6))
dark = np.array([28, 26, 24], np.float32)
a = np.asarray(ink, np.float32)[..., None] / 255 * (0.85 + 0.15 * noise[..., None])
out = np.asarray(img, np.float32) * (1 - a) + dark * a
img = Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))

# долоон хуудсыг нааж хийсэн: нийлсэн заагт бүдэг зураас
dd = ImageDraw.Draw(img)
for sx in range(W - front.width - 6, 0, -430):
    dd.line([(sx, 0), (sx, H)], fill=tuple(int(v * 0.82) for v in paper), width=3)
img.paste(front, (W - front.width, 0))
os.makedirs(os.path.dirname(OUT), exist_ok=True)
img.save(OUT, quality=84)
print(OUT, img.size, os.path.getsize(OUT) // 1024, "KB")

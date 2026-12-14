# Газрын зургийн ширээн дээрх армийн тугны үсэг (js/movers.js): 唐 遼 夏 金 宋 — цагаан, тунгалаг дэвсгэртэй атлас.
# Үсгийг хөтөчийн фонтоор зурвал Quest-д хятад фонт байхгүй үед дөрвөлжин гарна, тиймээс урьдчилан зурж хадгална.
#   python -I tools/props/make_flag_glyphs.py  → media/props/flag_glyphs.png (5 нүд × 128 px)
import os
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
CHARS = "唐遼夏金宋"   # js/movers.js-ийн GLYPHS-тэй ижил дараалал
C = 128
font = ImageFont.truetype("C:/Windows/Fonts/msyhbd.ttc", 104)
im = Image.new("RGBA", (C * len(CHARS), C), (0, 0, 0, 0))
d = ImageDraw.Draw(im)
for i, ch in enumerate(CHARS):
    x0, y0, x1, y1 = d.textbbox((0, 0), ch, font=font)
    d.text((i * C + (C - (x1 - x0)) / 2 - x0, (C - (y1 - y0)) / 2 - y0), ch, font=font, fill=(255, 255, 255, 255))
out = os.path.join(ROOT, "media", "props", "flag_glyphs.png")
im.save(out, optimize=True)
print("wrote", out, os.path.getsize(out))

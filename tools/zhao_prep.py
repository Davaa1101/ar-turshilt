# Жао Куанжины дүрийн хуудаснаас (tools/ref/zhao-charsheet.jpg) дүрсний маск + Hunyuan3D-2mv-ийн 4 оролт бэлдэнэ.
# Ажиллуулах (ComfyUI-ийн python-д PIL, numpy, scipy бий):
#   D:/ComfyUI/ComfyUI_windows_portable/python_embeded/python.exe -I tools/zhao_prep.py
# Гаралт: tools/ref/zhao/mask.png (tools/blender/zhao-charsheet.views.json-д), tools/ref/zhao/1_front..4_right.png,
#         .cache/zhao/mv_*.png (цагаан дэвсгэртэй, ComfyUI руу илгээх)
# Жао Куанъинийн дүрийн хуудас: дүрсний маск (дэвсгэр, хэвтээ туслах шугам, малгайны нарийн далавчгүй) + Hunyuan3D-2mv-ийн 4 оролт
import os
from PIL import Image, ImageFilter
import numpy as np, scipy.ndimage as nd
os.makedirs('.cache/zhao', exist_ok=True); os.makedirs('tools/ref/zhao', exist_ok=True)
src = np.array(Image.open('tools/ref/zhao-charsheet.jpg').convert('RGB')).astype(np.int16)
H, W = src.shape[:2]
bg = np.array([205, 205, 205])
views = {   # нэр: (x0, y0, x1, y1) — дүрийн хуудасны хүрээ
    'front': (30, 170, 378, 716), 'three_quarter': (378, 170, 584, 716),
    'left_profile': (584, 170, 758, 716), 'right_profile': (758, 170, 931, 716), 'back': (931, 170, 1236, 716)}
mask = np.zeros((H, W), bool)
for name, (x0, y0, x1, y1) in views.items():
    # дэвсгэр = хүрээний ирмэгээс холбогдсон, дэвсгэрийн өнгөтэй (±7) хэсэг (цагаан дээлийн саарал сүүдэр дэвсгэр болохгүй)
    bgl = np.abs(src[y0:y1, x0:x1] - bg).max(-1) <= 7
    lab0, n0 = nd.label(bgl)
    edge = set(np.unique(np.concatenate([lab0[0], lab0[-1], lab0[:, 0], lab0[:, -1]]))) - {0}
    m = ~np.isin(lab0, list(edge))
    # хэвтээ нимгэн зүйл (туслах шугам, малгайны далавч, заагч шугам) — босоо чиглэлд 13 px-ээс нарийн бол хасна
    m = nd.binary_opening(m, structure=np.ones((13, 1), bool))
    m = nd.binary_fill_holes(m)
    # хөлийн доорх саарал зурвас (шалны шугам) — 690-аас доош дэвсгэртэй ойр өнгийг хасна
    rows = np.arange(y1 - y0)[:, None] + y0
    m &= ~((np.abs(src[y0:y1, x0:x1] - bg).max(-1) <= 22) & (rows >= 688))
    lab, n = nd.label(m)
    sizes = nd.sum(m, lab, range(1, n + 1))
    keep = lab == (1 + int(np.argmax(sizes)))
    keep = nd.binary_fill_holes(nd.binary_closing(keep, structure=np.ones((3, 3), bool)))
    # эцэст нь: хөлийн хоорондох дэвсгэр (шалны шугамаар хүрээлэгдсэн тул дээрх алхмууд дүүргэдэг) ба нимгэн шалны шугамыг хасна
    keep &= ~((np.abs(src[y0:y1, x0:x1] - bg).max(-1) <= 10) & (rows >= 688))
    bot = rows[:, 0] >= 688
    keep[bot] = nd.binary_opening(keep[bot], structure=np.ones((5, 1), bool))
    mask[y0:y1, x0:x1] |= keep
    ys, xs = np.nonzero(keep); print(name, 'bbox', x0 + xs.min(), y0 + ys.min(), x0 + xs.max(), y0 + ys.max(), 'px', int(keep.sum()))
Image.fromarray((mask * 255).astype(np.uint8)).save('tools/ref/zhao/mask.png')
# шалгах: маскаас гадна саарал
chk = src.copy(); chk[~mask] = (chk[~mask] * 0.3 + np.array([255, 0, 255]) * 0.7).astype(np.int16)
Image.fromarray(chk.astype(np.uint8)).save('.cache/zhao/mask_check.jpg', quality=88)
# Hunyuan3D-2mv: left = дүрийн зүүн тал (нүүр нь зурагт зүүн тийш) = RIGHT PROFILE, right = LEFT PROFILE
S, FIG = 1024, 900
outs = []
for name, key in (('1_front', 'front'), ('2_left', 'right_profile'), ('3_back', 'back'), ('4_right', 'left_profile')):
    x0, y0, x1, y1 = views[key]
    rgb = src[y0:y1, x0:x1].astype(np.uint8); m = mask[y0:y1, x0:x1]
    ys, xs = np.nonzero(m); rgb = rgb[ys.min():ys.max() + 1, xs.min():xs.max() + 1]; m = m[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    a = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.6))
    im = Image.fromarray(rgb).convert('RGBA'); im.putalpha(a)
    k = FIG / im.height; im = im.resize((round(im.width * k), FIG), Image.LANCZOS)
    can = Image.new('RGBA', (S, S), (0, 0, 0, 0)); can.paste(im, ((S - im.width) // 2, S - 62 - FIG), im)
    can.save(f'tools/ref/zhao/{name}.png')
    w = Image.new('RGB', (S, S), (255, 255, 255)); w.paste(can, (0, 0), can); w.save(f'.cache/zhao/mv_{name}.png'); outs.append(w)
sheet = Image.new('RGB', (4 * 384, 384), (255, 255, 255))
for i, w in enumerate(outs): sheet.paste(w.resize((384, 384), Image.LANCZOS), (i * 384, 0))
sheet.save('tools/ref/zhao/preview.jpg', quality=90)
print('ok')
